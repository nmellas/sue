/* ==========================================================================
   generar-publicaciones.mjs — SUE
   Crea una página estática por publicación (p/el-titulo.html) con su
   título, resumen y portada en las etiquetas Open Graph, para que WhatsApp,
   Instagram y LinkedIn muestren la vista previa de CADA publicación.

   Lo ejecuta GitHub Actions (.github/workflows/publicaciones.yml) cada hora.
   - Lee el enlace CSV desde publicaciones-data.js (CONFIG.CSV_URL).
   - Lee la dirección del sitio desde el <link rel="canonical"> de index.html.
   - Usa articulo.html como plantilla: la página generada muestra el mismo
     artículo, solo que con las etiquetas ya escritas.
   - Si se corrige un título, la dirección anterior se mantiene activa
     (historial en p/_direcciones.json), para no romper enlaces compartidos.
   - También regenera sitemap.xml (páginas fijas del sitio + cada publicación,
     con su dirección canónica y la fecha de "Marca temporal" como lastmod),
     para que Google encuentre las publicaciones nuevas sin esperar a que
     alguien avise. Ver TUTORIAL-seo.md para activarlo en Search Console.
   ========================================================================== */
import { readFile, writeFile, rm, mkdir, readdir } from "node:fs/promises";

const RAIZ = new URL("../", import.meta.url);
const leer = (f) => readFile(new URL(f, RAIZ), "utf8");

/* ---------- Configuración tomada del propio sitio ---------- */
const datosJs = await leer("publicaciones-data.js");
const CSV_URL = process.env.CSV_URL || (datosJs.match(/CSV_URL:\s*"([^"]+)"/) || [])[1];
const index = await leer("index.html");
const BASE = ((index.match(/<link rel="canonical" href="([^"]+)"/) || [])[1] || "").replace(/index\.html$/, "");
if (!CSV_URL) throw new Error("No se encontró CSV_URL en publicaciones-data.js");
if (!BASE) throw new Error('No se encontró <link rel="canonical"> en index.html');

/* ---------- CSV (con comillas, comas y saltos de línea dentro de celdas) ---------- */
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
  const [enc, ...resto] = filas;
  return resto
    .filter((f) => f.some((v) => v.trim() !== ""))           // igual que skipEmptyLines de PapaParse
    .map((f) => Object.fromEntries(enc.map((h, i) => [h, f[i] ?? ""])));
}

/* ---------- Misma lógica de columnas que el sitio ---------- */
const campo = (fila, candidatos) => {
  for (const c of candidatos) for (const k of Object.keys(fila))
    if (k.trim().toLowerCase() === c.toLowerCase() && fila[k].trim()) return fila[k].trim();
  return "";
};
const sinTildes = (s) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
// Grupos de claves en orden de prioridad: se revisan TODAS las columnas
// buscando el primer grupo antes de pasar al siguiente. Así, una columna
// "Imagen de portada" (contiene "portada") siempre gana sobre una "Imagen"
// genérica, sin importar en qué orden aparezcan en la hoja.
const campoParecido = (fila, gruposDeClaves) => {
  for (const claves of gruposDeClaves)
    for (const k of Object.keys(fila))
      for (const c of claves)
        if (sinTildes(k).includes(c) && fila[k].trim()) return fila[k].trim();
  return "";
};
// Fotos de Drive ya copiadas dentro de la web (las guarda scripts/guardar-fotos.mjs)
let FOTOS = {};
try {
  const js = await leer("fotos-drive.js");
  FOTOS = JSON.parse(js.slice(js.indexOf("{"), js.lastIndexOf("}") + 1));
} catch { FOTOS = {}; }
const idDe = (u) => (String(u).match(/[?&]id=([\w-]{10,})/) || String(u).match(/\/d\/([\w-]{10,})/) || [])[1];

function imagenUrl(raw) {
  const u = String(raw).split(/[\s,]+/).filter(Boolean)[0] || "";
  const id = idDe(u);
  if (id && FOTOS[id]) return BASE + FOTOS[id].src;
  // JPEG comprimido: WhatsApp y otras redes no muestran vistas previas muy pesadas
  if (id) return `https://lh3.googleusercontent.com/d/${id}=w1200-rj-l82`;
  return /^https?:\/\//i.test(u) ? u : "";
}
function slugify(titulo) {
  let s = String(titulo || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  if (s.length > 70) { s = s.slice(0, 70); const i = s.lastIndexOf("-"); if (i > 30) s = s.slice(0, i); }
  return s || "publicacion";
}
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const recortar = (s, n) => (s.length > n ? s.slice(0, n - 1).replace(/\s+\S*$/, "") + "…" : s);

// Convierte "Marca temporal" (D/M/AAAA [hora], misma convención que el resto
// del sitio) o una fecha ISO en "AAAA-MM-DD" para el lastmod del sitemap.
function fechaISO(txt) {
  if (!txt) return null;
  let m = txt.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}`;
  m = txt.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})/);
  if (m) return `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  const d = new Date(txt);
  return isNaN(d) ? null : d.toISOString().slice(0, 10);
}

const escXml = (s) => String(s).replace(/&/g, "&amp;");

// Fotos de los invitados del 1.er Encuentro (carpeta img/invitados)
const fotosEncuentro = (await readdir(new URL("img/invitados/", RAIZ)).catch(() => []))
  .filter((f) => /\.(webp|jpe?g|png)$/i.test(f)).sort()
  .map((f) => BASE + "img/invitados/" + f);

function construirSitemap(base, articulos) {
  const hoy = new Date().toISOString().slice(0, 10);
  // Páginas fijas del sitio (no incluye articulo.html ni 404.html: la primera
  // es solo la plantilla que usan las páginas de publicaciones, y no se
  // visita directamente; la segunda no debe indexarse).
  const fijas = [
    { loc: base, changefreq: "daily", priority: "1.0" },
    { loc: base + "publicaciones.html", changefreq: "daily", priority: "0.8" },
    { loc: base + "actividades.html", changefreq: "weekly", priority: "0.7" },
    { loc: base + "quienes-somos.html", changefreq: "monthly", priority: "0.6",
      imagenes: [base + "img/sue/equipo-sue.webp"] },
    { loc: base + "simulador.html", changefreq: "monthly", priority: "0.6" },
    { loc: base + "contacto.html", changefreq: "yearly", priority: "0.4" },
    { loc: base + "encuentro.html", changefreq: "monthly", priority: "0.7", imagenes: fotosEncuentro },
  ].map((p) => ({ ...p, lastmod: hoy }));

  const entradas = [...fijas, ...articulos].map((u) =>
    `  <url>\n    <loc>${escXml(u.loc)}</loc>\n` +
    (u.lastmod ? `    <lastmod>${u.lastmod}</lastmod>\n` : "") +
    `    <changefreq>${u.changefreq}</changefreq>\n    <priority>${u.priority}</priority>\n` +
    // Imágenes de la página: ayuda a que aparezcan en Google Imágenes
    (u.imagenes || []).map((img) => `    <image:image><image:loc>${escXml(img)}</image:loc></image:image>\n`).join("") +
    `  </url>`
  ).join("\n");

  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">\n${entradas}\n</urlset>\n`;
}

/* ---------- Generación ---------- */
// Google a veces responde un error pasajero (400/429/5xx): se reintenta hasta 4 veces
let res;
for (let intento = 1; ; intento++) {
  res = await fetch(CSV_URL + (CSV_URL.includes("?") ? "&" : "?") + "t=" + Date.now()).catch((e) => ({ ok: false, status: e.message }));
  if (res.ok) break;
  if (intento >= 4) throw new Error("No se pudo leer la hoja: " + res.status);
  console.log(`La hoja respondió ${res.status}; reintento en ${5 * intento} s`);
  await new Promise((ok) => setTimeout(ok, 5000 * intento));
}
const filas = parseCSV(await res.text());
const plantilla = await leer("articulo.html");

// Historial de direcciones: clave estable (Marca temporal) → direcciones que ha tenido
let historial = {};
try { historial = JSON.parse(await leer("p/_direcciones.json")); } catch { historial = {}; }

await rm(new URL("p/", RAIZ), { recursive: true, force: true });
await mkdir(new URL("p/", RAIZ), { recursive: true });

let total = 0;
const usados = new Set();
const nuevoHistorial = {};
const articulosParaSitemap = [];
for (const [id, fila] of filas.entries()) {
  if (campo(fila, ["Estado"]).toLowerCase() !== "publicado") continue;

  const tituloBruto = campo(fila, ["Título", "Titulo"]);
  const titulo = tituloBruto || "Publicación";
  // Dirección legible, única (misma regla que el sitio)
  const base = slugify(tituloBruto);
  let slug = base, n = 2;
  while (usados.has(slug)) slug = `${base}-${n++}`;
  usados.add(slug);
  // Clave estable para reconocer la publicación aunque cambie su título o su fila
  const clave = campo(fila, ["Marca temporal", "Timestamp"]) || `fila-${id}`;
  const resumen = recortar(campo(fila, ["Resumen"]) || "Publicación de la Sociedad Universitaria de Economía.", 200);
  const tipo = campo(fila, ["Tipo"]) || "Artículo";
  const autor = campo(fila, ["Autor", "Autor(es)"]);
  const imagen = imagenUrl(campoParecido(fila, [["portada"], ["imagen"], ["grafico"]])) || BASE + "og-image.jpg";
  const url = `${BASE}p/${slug}.html`;

  const etiquetas = [
    `<link rel="canonical" href="${url}">`,
    `<meta property="og:url" content="${url}">`,
    `<meta property="og:type" content="article">`,
    `<meta property="og:site_name" content="Sociedad Universitaria de Economía">`,
    `<meta property="og:locale" content="es_CL">`,
    `<meta property="og:title" content="${esc(titulo)}">`,
    `<meta property="og:description" content="${esc(resumen)}">`,
    `<meta property="og:image" content="${esc(imagen)}">`,
    `<meta property="og:image:alt" content="${esc(titulo)}">`,
    autor ? `<meta property="article:author" content="${esc(autor)}">` : "",
    `<meta property="article:section" content="${esc(tipo.split(",")[0].trim())}">`,
    `<meta name="twitter:card" content="summary_large_image">`,
  ].filter(Boolean).join("\n");

  let html = plantilla
    // rutas relativas funcionan desde la carpeta p/
    .replace(/<meta charset="UTF-8">/i, '<meta charset="UTF-8">\n<base href="../">')
    .replace(/<title>[\s\S]*?<\/title>/i, `<title>${esc(titulo)} — SUE</title>`)
    .replace(/<meta name="description" content="[^"]*">/i, `<meta name="description" content="${esc(resumen)}">`)
    // quita las etiquetas genéricas de la plantilla
    .replace(/^.*(og:|twitter:|rel="canonical"|Vista previa al compartir).*\n/gim, "")
    .replace("</head>", `${etiquetas}\n<script>window.ARTICULO_ID = ${id}; window.ARTICULO_CLAVE = ${JSON.stringify(clave)};</script>\n</head>`);

  // Dirección actual + direcciones anteriores de esta misma publicación (mismo contenido,
  // con la dirección actual como canónica)
  const direcciones = [slug, ...((historial[clave] || []).filter((d) => d !== slug))];
  for (const d of direcciones) await writeFile(new URL(`p/${d}.html`, RAIZ), html);
  nuevoHistorial[clave] = direcciones;
  total++;

  // Solo la dirección canónica va al sitemap (las direcciones antiguas llevan
  // su <link rel="canonical"> apuntando a esta, así que no deben indexarse aparte).
  articulosParaSitemap.push({ loc: url, lastmod: fechaISO(clave), changefreq: "monthly", priority: "0.6",
    imagenes: [
      ...(imagen.startsWith(BASE + "og-image") ? [] : [imagen]),
      // Fotos dentro del artículo que ya están copiadas en la web
      ...[...campo(fila, ["Contenido"]).matchAll(/(?:[?&]id=|\/d\/)([\w-]{20,})/g)]
        .map((m) => FOTOS[m[1]] && BASE + FOTOS[m[1]].src).filter(Boolean),
    ] });
}
await writeFile(new URL("p/_direcciones.json", RAIZ), JSON.stringify(nuevoHistorial, null, 2) + "\n");
// Páginas de actividades (las crea antes scripts/generar-actividades.mjs)
let actividades = {};
try { actividades = JSON.parse(await leer("a/_direcciones.json")); } catch { actividades = {}; }
const actividadesParaSitemap = Object.values(actividades).map((a) => ({
  loc: `${BASE}a/${a.direcciones[0]}.html`, changefreq: "monthly", priority: "0.6", imagenes: a.imagenes }));
await writeFile(new URL("sitemap.xml", RAIZ), construirSitemap(BASE, [...articulosParaSitemap, ...actividadesParaSitemap]));
console.log(`Publicaciones generadas: ${total}`);
console.log("sitemap.xml actualizado.");
