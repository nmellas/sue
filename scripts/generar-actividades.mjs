/* ==========================================================================
   generar-actividades.mjs — SUE
   Crea una página por actividad (a/el-titulo.html) con su texto, todas sus
   fotos y su propia vista previa al compartirla. Es el equivalente de
   generar-publicaciones.mjs, pero el texto queda escrito en la página.

   Lo ejecuta GitHub Actions (.github/workflows/publicaciones.yml), después de
   guardar-fotos.mjs y ANTES de generar-publicaciones.mjs (que arma el sitemap).
   - Lee la hoja desde actividades-data.js (csvUrl).
   - Usa actividad.html como plantilla.
   - Escribe actividades-paginas.js: qué actividades ya tienen página. Las
     tarjetas solo enlazan a páginas que existen.
   - Escribe en index.html la portada con las últimas actividades (entre
     <!--PORTADA--> y <!--/PORTADA-->), para que la foto cargue de inmediato.
   - Si se corrige un título, la dirección anterior sigue funcionando
     (historial en a/_direcciones.json).
   ========================================================================== */
import { readFile, writeFile, rm, mkdir } from "node:fs/promises";

const RAIZ = new URL("../", import.meta.url);
const leer = (f) => readFile(new URL(f, RAIZ), "utf8");

const CSV_URL = ((await leer("actividades-data.js")).match(/csvUrl:\s*"([^"]+)"/) || [])[1];
const BASE = (((await leer("index.html")).match(/<link rel="canonical" href="([^"]+)"/) || [])[1] || "").replace(/index\.html$/, "");
if (!CSV_URL) throw new Error("No se encontró csvUrl en actividades-data.js");
if (!BASE) throw new Error('No se encontró <link rel="canonical"> en index.html');

let FOTOS = {};
try {
  const js = await leer("fotos-drive.js");
  FOTOS = JSON.parse(js.slice(js.indexOf("{"), js.lastIndexOf("}") + 1));
} catch { FOTOS = {}; }

/* ---------- Lectura de la hoja (mismas reglas que actividades-data.js) ---------- */
function parseCSV(texto) {
  const filas = []; let fila = []; let celda = ""; let q = false;
  for (let i = 0; i < texto.length; i++) {
    const c = texto[i];
    if (q) {
      if (c === '"' && texto[i + 1] === '"') { celda += '"'; i++; }
      else if (c === '"') q = false;
      else celda += c;
    } else if (c === '"') q = true;
    else if (c === ",") { fila.push(celda); celda = ""; }
    else if (c === "\n") { fila.push(celda); filas.push(fila); fila = []; celda = ""; }
    else if (c !== "\r") celda += c;
  }
  if (celda !== "" || fila.length) { fila.push(celda); filas.push(fila); }
  const [enc = [], ...resto] = filas;
  return resto.map((f) => Object.fromEntries(enc.map((h, i) => [h, f[i] ?? ""])));
}
const sinTildes = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
const campo = (fila, clave) => {
  const k = Object.keys(fila).find((c) => sinTildes(c).includes(clave));
  return k ? String(fila[k] || "").trim() : "";
};
function fechaISO(txt) {
  let m = txt.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}`;
  m = txt.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})/);
  if (m) return `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  return "";
}
const fmt = new Intl.DateTimeFormat("es-CL", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const fechaTexto = (iso) => (iso ? fmt.format(new Date(iso + "T12:00:00Z")) : "");

function leerFotos(txt) {
  return txt.split(/[\s,]+/).filter(Boolean).map((u) => {
    const id = (u.match(/[?&]id=([\w-]{10,})/) || u.match(/\/d\/([\w-]{10,})/) || [])[1];
    if (id && FOTOS[id]) return { id, ...FOTOS[id] };
    const lh3 = (w) => `https://lh3.googleusercontent.com/d/${id}=w${w}-rj-l82`;
    if (id) return { id, src: lh3(1600), src800: lh3(800) };
    return /^https?:\/\//i.test(u) ? { src: u, src800: u } : null;
  }).filter(Boolean);
}
function slugify(titulo) {
  let s = sinTildes(titulo).replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  if (s.length > 70) { s = s.slice(0, 70); const i = s.lastIndexOf("-"); if (i > 30) s = s.slice(0, i); }
  return s || "actividad";
}
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const recortar = (s, n) => (s.length > n ? s.slice(0, n - 1).replace(/\s+\S*$/, "") + "…" : s);

let res;
// Google a veces responde un error pasajero: se reintenta hasta 4 veces
for (let intento = 1; ; intento++) {
  res = await fetch(CSV_URL + (CSV_URL.includes("?") ? "&" : "?") + "t=" + Date.now()).catch((e) => ({ ok: false, status: e.message }));
  if (res.ok) break;
  if (intento >= 4) throw new Error("No se pudo leer la hoja: " + res.status);
  console.log(`La hoja respondió ${res.status}; reintento en ${5 * intento} s`);
  await new Promise((ok) => setTimeout(ok, 5000 * intento));
}
const texto = await res.text();
// Si Google devuelve otra cosa en vez de la hoja, no se borra nada
if (!sinTildes(texto.split("\n")[0]).includes("titulo")) throw new Error("La hoja de actividades no tiene la columna Título");

const actividades = parseCSV(texto).map((f) => ({
  titulo: campo(f, "titulo"),
  fecha: fechaISO(campo(f, "fecha")),
  descripcion: campo(f, "descripcion"),
  fotos: leerFotos(campo(f, "foto")),
})).filter((a) => a.titulo).sort((a, b) => b.fecha.localeCompare(a.fecha));

/* ---------- Direcciones ---------- */
let historial = {};
try { historial = JSON.parse(await leer("a/_direcciones.json")); } catch { historial = {}; }

const usados = new Set();
for (const a of actividades) {
  const base = slugify(a.titulo);
  let slug = base, n = 2;
  while (usados.has(slug)) slug = `${base}-${n++}`;
  usados.add(slug);
  a.slug = slug;
  a.url = `a/${slug}.html`;
  // La primera foto identifica a la actividad aunque cambie su título
  a.clave = (a.fotos[0] && a.fotos[0].id) || `${a.titulo}|${a.fecha}`;
}

/* ---------- Piezas de la página ---------- */
// Qué parte de la foto se ve cuando la web la recorta. Las horizontales siguen el
// estilo general (ancladas abajo, por el logo); las verticales se centran. Si en una
// foto alguien queda fuera, se agrega aquí su id de Drive: 0% = arriba, 100% = abajo.
const ENCUADRES = {
  "12PL5tsozjMJF86nHMlK6BfajgkyYi1hc": "50% 64%",   // conversación con Luis Felipe Céspedes
};
const encuadre = (f) => ENCUADRES[f.id] || (f.ancho && f.alto && f.ancho / f.alto < 1.3 ? "50% 50%" : "");

const img = (f, alt, sizes, extra = "") =>
  `<img src="${esc(f.src800)}"${f.src800 !== f.src ? ` srcset="${esc(f.src800)} 800w, ${esc(f.src)} 1600w" sizes="${sizes}"` : ""}` +
  ` alt="${esc(alt)}"${f.ancho && f.alto ? ` width="${f.ancho}" height="${f.alto}"` : ""}${encuadre(f) ? ` style="object-position:${encuadre(f)}"` : ""} decoding="async"${extra}>`;

const foto = (a, i, clase, sizes, extra) =>
  `<a class="act-foto${clase}" href="${esc(a.fotos[i].src)}" aria-label="Ampliar foto ${i + 1} de ${a.fotos.length}">` +
  img(a.fotos[i], `${a.titulo}, foto ${i + 1}`, sizes, extra) + `</a>`;

const parrafos = (t) => t.replace(/\r/g, "").split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean)
  .map((p) => `<p>${esc(p).replace(/\n/g, "<br>")}</p>`).join("");

const hora = (a) => (a.fecha ? `<time datetime="${a.fecha}">${fechaTexto(a.fecha)}</time>` : "");

const tarjeta = (a) => `<article class="act-card">` +
  (a.fotos.length ? `<div class="act-card-media">${img(a.fotos[0], "", "(max-width: 640px) 100vw, 400px", ' loading="lazy"')}</div>` : "") +
  `<div class="act-card-body">${hora(a)}<h3>${esc(a.titulo)}</h3>` +
  `<div class="act-card-actions"><a class="act-link act-abrir" href="${a.url}" aria-label="Ver actividad: ${esc(a.titulo)}">Ver actividad →</a></div></div></article>`;

/* ---------- Generación ---------- */
const plantilla = (await leer("actividad.html")).replace(/<!--SOLO-PLANTILLA-->[\s\S]*?<!--\/SOLO-PLANTILLA-->\n?/g, "");

await rm(new URL("a/", RAIZ), { recursive: true, force: true });
await mkdir(new URL("a/", RAIZ), { recursive: true });

const nuevoHistorial = {}, paginas = {};
for (const a of actividades) {
  const resumen = recortar(a.descripcion.replace(/\s+/g, " ") || "Actividad de la Sociedad Universitaria de Economía.", 200);
  const portada = a.fotos[0] ? new URL(a.fotos[0].src, BASE).href : BASE + "og-image.jpg";
  const otras = actividades.filter((o) => o !== a).slice(0, 3);
  // La actividad del 1.er Encuentro enlaza a los videos, que están en el programa de encuentro.html
  const encuentro = sinTildes(a.titulo).includes("encuentro");

  const datos = {
    TITULO: esc(a.titulo),
    RESUMEN: esc(resumen),
    URL: BASE + a.url,
    IMAGEN: esc(portada),
    FECHA: hora(a),
    PORTADA: a.fotos.length ? `<div class="act-foto act-foto-portada">` +
      img(a.fotos[0], a.titulo, "(max-width: 900px) 100vw, 840px", ' fetchpriority="high"') + `</div>` : "",
    TEXTO: parrafos(a.descripcion),
    ENLACE: encuentro ? `<p class="act-pag-enlace"><a class="btn btn-primary" href="encuentro.html#programa">Ver repeticiones</a></p>` : "",
    // La galería incluye también la foto principal: ahí es donde se amplían
    GALERIA: a.fotos.length
      ? `<section class="act-pag-seccion"><h2>Fotos</h2><div class="act-galeria${a.fotos.length > 6 ? " es-plegada" : ""}" id="act-galeria">` +
        a.fotos.map((_, i) => foto(a, i, "", "(max-width: 640px) 50vw, 270px", ' loading="lazy"')).join("\n") + `</div>` +
        // Se ven 6 fotos (styles.css); este botón muestra el resto y lo vuelve a plegar
        (a.fotos.length > 6 ? `<button type="button" class="act-link act-ver-mas" aria-controls="act-galeria" aria-expanded="false">Ver más</button>` : "") + `</section>`
      : "",
    OTRAS: otras.length
      ? `<section class="act-pag-seccion"><h2>Otras actividades</h2><div class="act-grid">${otras.map(tarjeta).join("\n")}</div>` +
        `<p class="act-ver-todas"><a class="btn btn-ghost" href="actividades.html">Ver todas las actividades</a></p></section>`
      : "",
  };
  const html = plantilla.replace(/\{\{(\w+)\}\}/g, (_, k) => datos[k] ?? "");

  // Dirección actual + anteriores (salvo que hoy las use otra actividad)
  const anteriores = ((historial[a.clave] || {}).direcciones || []).filter((d) => !usados.has(d));
  for (const d of [a.slug, ...anteriores]) await writeFile(new URL(`a/${d}.html`, RAIZ), html);
  nuevoHistorial[a.clave] = {
    direcciones: [a.slug, ...anteriores],
    imagenes: a.fotos.map((f) => new URL(f.src, BASE).href),   // para sitemap.xml
  };
  paginas[`${a.titulo}|${a.fecha}`] = a.url;
}
await writeFile(new URL("a/_direcciones.json", RAIZ), JSON.stringify(nuevoHistorial, null, 2) + "\n");
await writeFile(new URL("actividades-paginas.js", RAIZ),
  "/* Generado por scripts/generar-actividades.mjs: no editar a mano.\n" +
  "   Actividades que ya tienen página propia (título|fecha → dirección). */\n" +
  "window.SUE_ACTIVIDADES = " + JSON.stringify(paginas, null, 1) + ";\n");
/* ---------- Portada del inicio ---------- */
const MAX_PORTADA = 5;   // cuántas actividades se recorren con las flechas
const ultimas = actividades.slice(0, MAX_PORTADA).map((a) => {
  const f = a.fotos[0] || {};
  return { titulo: a.titulo, fecha: a.fecha, fechaTexto: fechaTexto(a.fecha), url: a.url,
    src: f.src || "", src800: f.src800 || "", ancho: f.ancho || null, alto: f.alto || null, encuadre: encuadre(f) };
});
const u = ultimas[0];
const portada = (u ? `        <div class="act-slides" id="act-slides"><div class="act-slide is-active">` +
  (u.src ? img(actividades[0].fotos[0], u.titulo, `(max-width: 820px) ${Math.max(100, Math.round(125 * (actividades[0].fotos[0].ancho || 1600) / (actividades[0].fotos[0].alto || 1000)))}vw, 100vw`   /* en celular el marco es 4:5 */,
    ' fetchpriority="high"') : "") + `</div></div>
        <a class="act-centro" id="act-centro" href="${u.url}" tabindex="-1" aria-hidden="true" draggable="false"></a>
        <div class="act-plena-texto" id="act-texto" aria-live="polite">
          <div class="container">
            <span class="eyebrow" id="act-etiqueta">Última actividad</span>
            <h2 id="act-titulo"><a href="${u.url}">${esc(u.titulo)}</a></h2>
            <time class="act-fecha" id="act-fecha" datetime="${u.fecha}">${u.fechaTexto}</time>
          </div>
        </div>
` : "") + `        <script type="application/json" id="act-datos">${JSON.stringify(ultimas).replace(/</g, "\\u003c")}</script>
`;
const inicio = await leer("index.html");
const MARCAS = /(<!--PORTADA-->\n)[\s\S]*?(<!--\/PORTADA-->)/;
if (!MARCAS.test(inicio)) throw new Error("index.html no tiene las marcas <!--PORTADA--> y <!--/PORTADA-->");
await writeFile(new URL("index.html", RAIZ), inicio.replace(MARCAS, (_, a, b) => a + portada + b));

console.log(`Actividades generadas: ${actividades.length}`);
