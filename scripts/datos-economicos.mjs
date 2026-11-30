/* ==========================================================================
   datos-economicos.mjs — SUE
   Descarga los indicadores de la economía chilena desde mindicador.cl (que
   replica los datos del Banco Central y del INE) y los guarda, ya resumidos
   por mes, en datos/economia.json para la página datos.html.

   Lo ejecuta GitHub Actions junto con las publicaciones. La primera vez
   descarga toda la historia; después solo vuelve a pedir los dos últimos
   años y conserva el resto desde el propio datos/economia.json.

   IPC: mindicador.cl a veces se atrasa en publicar el IPC. Como la UF se
   reajusta exactamente con el IPC (del día 10 de un mes al 9 del siguiente
   acumula el IPC del mes anterior), los meses que falten se calculan desde
   la UF: IPC(m) = UF(9 de m+2) / UF(9 de m+1) − 1. Coincide con el oficial.
   ========================================================================== */
import { readFile, writeFile, mkdir } from "node:fs/promises";

const RAIZ = new URL("../", import.meta.url);
const ARCHIVO = new URL("datos/economia.json", RAIZ);
const HOY = new Date();
const AÑO = HOY.getFullYear();
const hoyISO = new Date(HOY.getTime() - 3 * 3600e3).toISOString().slice(0, 10);   // hora de Chile aprox.

// Desde qué año pedir cada serie la primera vez
const INICIO = { ipc: 1976, uf: 1977, tpm: 2005, dolar: 2000, libra_cobre: 2012, imacec: 2005, tasa_desempleo: 2010,
  utm: AÑO - 1, euro: AÑO - 1 };   // UTM y euro: solo para los conversores

const espera = (ms) => new Promise((r) => setTimeout(r, ms));
// Fuentes con el mismo formato (las dos replican al Banco Central, INE y SII).
// Se usa mindicador.cl; si no responde, findic.cl. Si una fuente falla 3 veces
// seguidas, se deja de consultar en esta ejecución.
const FUENTES = [
  { nombre: "mindicador.cl", url: (i, a) => `https://mindicador.cl/api/${i}/${a}`, fallas: 0 },
  { nombre: "findic.cl", url: (i, a) => `https://findic.cl/api/${i}/${a}`, fallas: 0 },
];
async function serie(indicador, año) {
  for (const f of FUENTES) {
    if (f.fallas >= 3) continue;
    for (let intento = 1; intento <= 2; intento++) {
      try {
        const r = await fetch(f.url(indicador, año), { headers: { "User-Agent": "sue-datos/1.0" }, signal: AbortSignal.timeout(20000) });
        if (!r.ok) throw new Error("HTTP " + r.status);
        const j = await r.json();
        f.fallas = 0;
        return (j.serie || []).map((p) => [p.fecha.slice(0, 10), p.valor]);
      } catch (e) {
        if (intento === 2) { f.fallas++; console.warn(`  ${indicador} ${año} (${f.nombre}): ${e.message}`); }
        else await espera(1500);
      }
    }
  }
  return null;
}

let previo = null;
try { previo = JSON.parse(await readFile(ARCHIVO, "utf8")); } catch { previo = null; }

/* ---------- Descarga: datos diarios agrupados por mes ---------- */
const bruto = {};   // { indicador: { "AAAA-MM": [[fecha, valor], ...] } }
for (const ind of Object.keys(INICIO)) {
  bruto[ind] = {};
  const desde = previo ? Math.max(INICIO[ind], AÑO - 1) : INICIO[ind];
  for (let año = desde; año <= AÑO; año++) {
    // Si ninguna fuente responde, no se insiste (se mantienen los datos anteriores)
    if (FUENTES.every((f) => f.fallas >= 3)) { console.warn(`  ${ind}: ninguna fuente responde, se omite`); break; }
    const s = await serie(ind, año);
    if (s) for (const p of s) (bruto[ind][p[0].slice(0, 7)] = bruto[ind][p[0].slice(0, 7)] || []).push(p);
    await espera(150);
  }
  for (const m of Object.keys(bruto[ind])) bruto[ind][m].sort((a, b) => (a[0] < b[0] ? -1 : 1));
  console.log(`${ind}: ${Object.keys(bruto[ind]).length} meses descargados`);
}

const r = (x, d) => Math.round(x * 10 ** d) / 10 ** d;
const mesSig = (m, n = 1) => {
  let [y, mm] = m.split("-").map(Number);
  mm += n; while (mm > 12) { mm -= 12; y++; } while (mm < 1) { mm += 12; y--; }
  return `${y}-${String(mm).padStart(2, "0")}`;
};
// Junta lo anterior con lo recién calculado (lo nuevo manda) y ordena por mes
function unir(anterior, nuevo) {
  const mapa = new Map((anterior || []).map((x) => [x[0], x]));
  for (const x of nuevo) mapa.set(x[0], x);
  return [...mapa.values()].sort((a, b) => (a[0] < b[0] ? -1 : 1));
}
const porMes = (ind, f) => Object.keys(bruto[ind]).sort().map((m) => [m, f(bruto[ind][m])]);

/* ---------- IPC mensual (oficial + calculado desde la UF) ---------- */
const oficial = new Map((previo?.ipc || []).filter((x) => x[2] === "oficial").map((x) => [x[0], x[1]]));
for (const [m, v] of porMes("ipc", (d) => d[0][1])) oficial.set(m, v);
const uf9 = {};
for (const [m, d] of Object.entries(bruto.uf)) { const p = d.find((x) => x[0].endsWith("-09")); if (p) uf9[m] = p[1]; }

const ipcNuevo = [...oficial].map(([m, v]) => [m, v, "oficial"]);
let m = mesSig([...oficial.keys()].sort().at(-1));
while (uf9[mesSig(m, 2)] && uf9[mesSig(m, 1)]) {
  ipcNuevo.push([m, r((uf9[mesSig(m, 2)] / uf9[mesSig(m, 1)] - 1) * 100, 2), "uf"]);
  m = mesSig(m);
}
// Los meses calculados que ahora tienen dato oficial se reemplazan
const ipc = unir((previo?.ipc || []).filter((x) => !oficial.has(x[0])), ipcNuevo);

/* ---------- Último valor con fecha hasta hoy (la UF se publica por adelantado) ---------- */
function ultimoDia(ind, anterior) {
  const todos = Object.values(bruto[ind]).flat().sort((a, b) => (a[0] < b[0] ? -1 : 1));
  const p = todos.filter((x) => x[0] <= hoyISO).at(-1) || todos.at(-1);
  return p ? { fecha: p[0], valor: p[1] } : anterior;
}

const prom = (dec) => (d) => r(d.reduce((s, p) => s + p[1], 0) / d.length, dec);
const salida = {
  actualizado: HOY.toISOString(),
  fuente: "Banco Central de Chile e INE, vía mindicador.cl y findic.cl",
  ipc,                                                                     // [mes, variación % mensual, "oficial" | "uf"]
  tpm: unir(previo?.tpm, porMes("tpm", (d) => r(d.at(-1)[1], 2))),         // % al cierre de cada mes
  dolar: unir(previo?.dolar, porMes("dolar", prom(2))),                    // $ promedio mensual
  cobre: unir(previo?.cobre, porMes("libra_cobre", prom(3))),              // US$/lb promedio mensual
  imacec: unir(previo?.imacec, porMes("imacec", (d) => r(d[0][1], 1))),    // variación % a 12 meses
  desempleo: unir(previo?.desempleo, porMes("tasa_desempleo", (d) => r(d[0][1], 2))), // % trimestre móvil
  ultimo: {
    uf: ultimoDia("uf", previo?.ultimo?.uf),
    dolar: ultimoDia("dolar", previo?.ultimo?.dolar),
    tpm: ultimoDia("tpm", previo?.ultimo?.tpm),
    cobre: ultimoDia("libra_cobre", previo?.ultimo?.cobre),
  },
};

await mkdir(new URL("datos/", RAIZ), { recursive: true });
await writeFile(ARCHIVO, JSON.stringify(salida));

/* ---------- Calculadora de inflación: números escritos en la página ----------
   Para que Google lea la tabla de ejemplos y el último mes sin ejecutar
   JavaScript, se escriben directo en calculadora-inflacion.html. */
try {
  const PAGINA = new URL("calculadora-inflacion.html", RAIZ);
  let html = await readFile(PAGINA, "utf8");
  const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
  const nombre = (mm) => MESES[+mm.slice(5) - 1] + " " + mm.slice(0, 4);
  const indice = {}; let f = 1;
  for (const [mm, v] of ipc) { if (mm < "1976-01") continue; f *= 1 + v / 100; indice[mm] = f; }
  const ultimoMes = Object.keys(indice).sort().at(-1);
  const pesos = (x) => "$" + Math.round(x).toLocaleString("es-CL");
  const pct = (x) => x.toLocaleString("es-CL", { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + " %";
  const años = [1980, 1990, 2000, 2005, 2010, 2015, 2018, 2020, 2022, 2024, +ultimoMes.slice(0, 4)]
    .filter((a, i, arr) => arr.indexOf(a) === i && indice[`${a}-01`] && `${a}-01` < ultimoMes);
  const filas = años.map((a) => {
    const factor = indice[ultimoMes] / indice[`${a}-01`];
    return `              <tr><td><a href="calculadora-inflacion.html?monto=100000&amp;desde=${a}-01&amp;hasta=${ultimoMes}">enero ${a}</a></td><td>${pesos(100000 * factor)}</td><td>${pct((factor - 1) * 100)}</td></tr>`;
  }).join("\n");
  const poner = (marca, texto) => {
    const re = new RegExp(`(<!-- ${marca} -->)[\\s\\S]*?(<!-- /${marca} -->)`);
    html = html.replace(re, (_, abre, cierra) => abre + texto + cierra);   // función: los "$" del texto no se interpretan
  };
  poner("ULTIMO-MES", nombre(ultimoMes));
  poner("ULTIMO-MES-2", nombre(ultimoMes));
  poner("TABLA-EJEMPLOS", "\n" + filas + "\n");
  await writeFile(PAGINA, html);
  console.log(`Calculadora: tabla actualizada a ${nombre(ultimoMes)}`);
} catch (e) {
  console.warn("No se pudo actualizar la página de la calculadora:", e.message);
}
const calc = ipc.filter((x) => x[2] === "uf").map((x) => x[0]);
console.log(`IPC hasta ${ipc.at(-1)[0]}${calc.length ? ` (calculado desde la UF: ${calc[0]} a ${calc.at(-1)})` : ""}`);

/* ==========================================================================
   Conversores (conversor-divisas.html y conversor-uf-utm.html)
   datos/conversion.json: UF diaria (último año y los días ya publicados),
   UTM mensual, dólar y euro observados, y otras divisas cruzadas con el dólar
   observado (tipos de cambio de ExchangeRate-API, gratis, con atribución).
   Si alguna fuente falla, se mantiene lo que había.
   ========================================================================== */
const CONV = new URL("datos/conversion.json", RAIZ);
let convPrevio = {};
try { convPrevio = JSON.parse(await readFile(CONV, "utf8")); } catch { convPrevio = {}; }

const DIVISAS = {
  USD: "Dólar estadounidense", EUR: "Euro", ARS: "Peso argentino", BRL: "Real brasileño",
  PEN: "Sol peruano", COP: "Peso colombiano", MXN: "Peso mexicano", BOB: "Boliviano",
  UYU: "Peso uruguayo", PYG: "Guaraní paraguayo", GBP: "Libra esterlina", CHF: "Franco suizo",
  CAD: "Dólar canadiense", AUD: "Dólar australiano", CNY: "Yuan chino", JPY: "Yen japonés",
  KRW: "Won surcoreano", INR: "Rupia india",
};

const diaMenos = (iso, n) => new Date(Date.parse(iso) - n * 864e5).toISOString().slice(0, 10);
const desdeUF = diaMenos(hoyISO, 400);
const ufMapa = new Map((convPrevio.uf || []).filter((x) => x[0] >= desdeUF));
for (const p of Object.values(bruto.uf).flat()) if (p[0] >= desdeUF) ufMapa.set(p[0], p[1]);
if (!ufMapa.size && salida.ultimo.uf) ufMapa.set(salida.ultimo.uf.fecha, salida.ultimo.uf.valor);   // respaldo mínimo

// UF de los próximos días: si la fuente no trae los valores ya publicados
// por el Banco Central (hasta el 9 del mes siguiente), se calculan con la
// fórmula oficial: del día 10 de un mes al 9 del siguiente, la UF crece cada
// día en (1 + IPC del mes anterior)^(1/días del período). Verificado: coincide
// al centavo con los valores publicados.
{
  const ipcMapa = new Map(ipc.map((x) => [x[0], x[1]]));
  const fechas = [...ufMapa.keys()].sort();
  const ultima = fechas.at(-1);
  if (ultima) {
    const mesBase = +ultima.slice(8, 10) >= 9 ? ultima.slice(0, 7) : mesSig(ultima.slice(0, 7), -1);
    const base = `${mesBase}-09`, fin = `${mesSig(mesBase, 1)}-09`;
    const ipcMes = ipcMapa.get(mesSig(mesBase, -1));
    if (ufMapa.has(base) && ipcMes != null) {
      const D = Math.round((Date.parse(fin) - Date.parse(base)) / 864e5);
      const f = Math.pow(1 + ipcMes / 100, 1 / D);
      for (let k = 1; k <= D; k++) {
        const dia = new Date(Date.parse(base) + k * 864e5).toISOString().slice(0, 10);
        if (!ufMapa.has(dia)) ufMapa.set(dia, Math.round(ufMapa.get(base) * Math.pow(f, k) * 100) / 100);
      }
    }
  }
}
const utmMapa = new Map(convPrevio.utm || []);
for (const [mm, d] of Object.entries(bruto.utm)) utmMapa.set(mm, d[0][1]);

const ultimoReal = (ind, ant) => ultimoDia(ind, ant);
const dolarHoy = ultimoReal("dolar", convPrevio.dolar || salida.ultimo.dolar);
const euroHoy = ultimoReal("euro", convPrevio.euro);

let divisas = convPrevio.divisas || {}, divisasFecha = convPrevio.divisasFecha || null;
try {
  const r = await fetch("https://open.er-api.com/v6/latest/USD", { signal: AbortSignal.timeout(20000) });
  const j = await r.json();
  if (j.result !== "success") throw new Error(j["error-type"] || "sin datos");
  const nuevas = {};
  for (const [cod, nombre] of Object.entries(DIVISAS)) {
    let clp = null, fuente = "ExchangeRate-API, cruzado con el dólar observado";
    if (cod === "USD" && dolarHoy) { clp = dolarHoy.valor; fuente = "Dólar observado, Banco Central de Chile"; }
    else if (cod === "EUR" && euroHoy) { clp = euroHoy.valor; fuente = "Euro, Banco Central de Chile"; }
    else if (j.rates[cod] && dolarHoy) clp = dolarHoy.valor / j.rates[cod];
    if (clp) nuevas[cod] = { nombre, clp: Number(clp.toPrecision(8)), fuente };
  }
  divisas = nuevas;
  divisasFecha = new Date(j.time_last_update_unix * 1000).toISOString().slice(0, 10);
} catch (e) {
  console.warn("Divisas internacionales: se mantienen las anteriores (" + e.message + ")");
}

const conversion = {
  actualizado: HOY.toISOString(),
  hoy: hoyISO,
  uf: [...ufMapa].sort((a, b) => (a[0] < b[0] ? -1 : 1)),
  utm: [...utmMapa].sort((a, b) => (a[0] < b[0] ? -1 : 1)).slice(-36),
  dolar: dolarHoy, euro: euroHoy,
  divisas, divisasFecha,
  fuentes: "UF, UTM, dólar y euro: Banco Central de Chile y SII vía mindicador.cl. Otras divisas: ExchangeRate-API (exchangerate-api.com), cruzadas con el dólar observado.",
};
await writeFile(CONV, JSON.stringify(conversion));
console.log(`Conversión: UF ${conversion.uf.length} días, UTM ${conversion.utm.length} meses, ${Object.keys(divisas).length} divisas`);

/* ---------- Valores escritos en las páginas de los conversores (para Google) ---------- */
{
  const MESES_N = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
  const fechaLarga = (iso) => `${+iso.slice(8, 10)} de ${MESES_N[+iso.slice(5, 7) - 1]} de ${iso.slice(0, 4)}`;
  const mesLargo = (mm) => `${MESES_N[+mm.slice(5, 7) - 1]} de ${mm.slice(0, 4)}`;
  const clp = (x, d = 2) => "$" + x.toLocaleString("es-CL", { minimumFractionDigits: d, maximumFractionDigits: d });
  const numF = (x, d) => x.toLocaleString("es-CL", { minimumFractionDigits: d, maximumFractionDigits: d });
  const esc = (t) => String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;");
  async function rellenar(archivo, marcas, descripcion) {
    const url = new URL(archivo, RAIZ);
    let html;
    try { html = await readFile(url, "utf8"); } catch { return; }
    for (const [marca, texto] of Object.entries(marcas)) {
      const re = new RegExp(`(<!-- ${marca} -->)[\\s\\S]*?(<!-- /${marca} -->)`, "g");
      html = html.replace(re, (_, a, b) => a + texto + b);
    }
    if (descripcion) html = html.replace(/(<meta name="description" content=")[^"]*(")/, (_, a, b) => a + esc(descripcion).replace(/"/g, "&quot;") + b);
    await writeFile(url, html);
  }

  const ufHoy = conversion.uf.filter((x) => x[0] <= hoyISO).at(-1);
  const mesHoy = hoyISO.slice(0, 7);
  const utmHoy = conversion.utm.filter((x) => x[0] <= mesHoy).at(-1);
  const d = conversion.divisas;

  if (ufHoy && utmHoy) {
    const proximos = conversion.uf.filter((x) => x[0] >= hoyISO).slice(0, 40);
    const filasUF = proximos.map((x) => `              <tr><td>${fechaLarga(x[0])}</td><td>${clp(x[1])}</td></tr>`).join("\n");
    const filasUTM = conversion.utm.slice(-12).reverse().map((x) =>
      `              <tr><td>${mesLargo(x[0])}</td><td>${clp(x[1], 0)}</td><td>${clp(x[1] * 12, 0)}</td></tr>`).join("\n");
    await rellenar("conversor-uf-utm.html", {
      "UF-HOY": clp(ufHoy[1]), "UF-FECHA": fechaLarga(ufHoy[0]),
      "UTM-HOY": clp(utmHoy[1], 0), "UTA-HOY": clp(utmHoy[1] * 12, 0), "UTM-MES": mesLargo(utmHoy[0]),
      "DOLAR-HOY": d.USD ? clp(d.USD.clp) : "—",
      "TABLA-UF": "\n" + filasUF + "\n", "TABLA-UTM": "\n" + filasUTM + "\n",
    }, `Valor UF hoy (${fechaLarga(ufHoy[0])}): ${clp(ufHoy[1])}. UTM ${mesLargo(utmHoy[0])}: ${clp(utmHoy[1], 0)}. Convierte UF, UTM y UTA a pesos y a dólares, con los valores oficiales actualizados cada día.`);
  }
  if (d.USD) {
    const filasDiv = Object.entries(d).map(([cod, x]) =>
      `              <tr><td><span class="conv-cod">${cod}</span> ${esc(x.nombre)}</td><td>${clp(x.clp, x.clp < 1 ? 4 : 2)}</td><td>${numF(1000 / x.clp, 1000 / x.clp < 1 ? 4 : 2)}</td></tr>`).join("\n");
    await rellenar("conversor-divisas.html", {
      "DOLAR-HOY": clp(d.USD.clp), "EURO-HOY": d.EUR ? clp(d.EUR.clp) : "—",
      "DIVISAS-FECHA": fechaLarga(conversion.dolar?.fecha || hoyISO),
      "UF-HOY": ufHoy ? clp(ufHoy[1]) : "—",
      "TABLA-DIVISAS": "\n" + filasDiv + "\n",
    }, `Conversor de divisas a peso chileno: dólar hoy ${clp(d.USD.clp)}${d.EUR ? `, euro ${clp(d.EUR.clp)}` : ""}. Convierte dólares, euros, pesos argentinos, reales y más a pesos chilenos, y también a UF y UTM.`);
  }
  console.log("Conversores: valores escritos en las páginas");
}
