/* ============================================================
   PUBLICACIONES — SUE
   ------------------------------------------------------------
   Cómo funciona (para quien administra el sitio):
   1. Los miembros envían su artículo/paper/policy brief a través
      de un Google Form.
   2. Las respuestas del formulario caen automáticamente en una
      Google Sheet.
   3. La Coordinación de Investigación y Contenidos revisa las filas
      y escribe "Publicado" en la columna "Estado" de las que aprueba.
   4. Esa hoja se publica como CSV (Archivo → Compartir → Publicar
      en la Web → formato CSV) y el enlace se pega abajo en
      CONFIG.CSV_URL.
   5. Desde ese momento, esta página se actualiza sola.

   Encabezados que lee (exactos, sin importar mayúsculas):
   Estado, Tipo, Título, Autor, Fecha, Categoría, Resumen.
   Tipo admite varias categorías separadas por coma (ej.: "Artículo, IPoM").
   Imagen: cualquier columna cuyo nombre contenga "imagen" o "portada".
   Acepta archivos subidos por el formulario (enlaces de Drive) o
   enlaces directos a imágenes.
   ============================================================ */

var CONFIG = {
  // Enlace CSV publicado de la Google Sheet de respuestas.
  // ⚠️ Pega aquí el MISMO enlace que tienes hoy en GitHub.
  CSV_URL: "https://docs.google.com/spreadsheets/d/e/2PACX-1vQjt6eQhpe3H-Xg5KY_TA8BMFXaSWR_JSDsI3Q1WxGESnFJ2ua14ekwptDkDLc2lJDVByhnm8A-uqe_/pub?gid=2048697698&single=true&output=csv",

  // Enlace del Google Form (uso interno; el sitio ya no muestra un botón público).
  FORM_URL: "https://docs.google.com/forms/d/e/1FAIpQLSe7qdoZAF3cw2brBkoNei5-PN8UnXJ4EA_RvGfvmnUh0x-bYg/viewform?usp=dialog"
};

// Sin publicaciones de ejemplo: si no hay nada publicado, la página
// muestra el aviso de "todavía no hay publicaciones".
var FALLBACK_PUBLICATIONS = [];

/* Convierte lo que venga en la columna de imagen en una URL que el
   navegador pueda mostrar. Google Forms guarda los archivos subidos como
   enlaces de Drive ("https://drive.google.com/open?id=…"), que no se
   pueden usar directo en un <img>. Disponible como window.SUE_IMAGEN. */
/* Direcciones legibles para cada publicación: p/el-titulo-en-minusculas.html
   IMPORTANTE: scripts/generar-publicaciones.mjs usa exactamente la misma regla. */
function SUE_SLUGIFY(titulo) {
  var s = String(titulo || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  if (s.length > 70) { s = s.slice(0, 70); var i = s.lastIndexOf("-"); if (i > 30) s = s.slice(0, i); }
  return s || "publicacion";
}
// Recorre las publicaciones en el orden de la hoja; si dos títulos coinciden, agrega -2, -3…
function SUE_ASIGNAR_SLUGS(items) {
  var usados = {};
  items.forEach(function (it) {
    var base = SUE_SLUGIFY(it.tituloBruto), slug = base, n = 2;
    while (usados[slug]) slug = base + "-" + (n++);
    usados[slug] = true;
    it.slug = slug;
  });
  return items;
}

var SUE_IMAGEN = (function () {
  function idDrive(url) {
    var m = String(url || "").match(/[?&]id=([\w-]{10,})/) || String(url || "").match(/\/d\/([\w-]{10,})/);
    return m ? m[1] : null;
  }
  function primera(raw) {
    // Si subieron varias imágenes, se usa la primera
    return String(raw || "").split(/[\s,]+/).filter(Boolean)[0] || "";
  }
  return {
    url: function (raw, ancho) {
      var u = primera(raw), id = idDrive(u);
      // Copia dentro de la web (fotos-drive.js), si ya existe
      var local = id && window.SUE_FOTOS && window.SUE_FOTOS[id];
      if (local) return (ancho || 1600) <= 900 ? local.src800 : local.src;
      if (id) return "https://lh3.googleusercontent.com/d/" + id + "=w" + (ancho || 1600) + "-rw-l82";
      return /^https?:\/\//i.test(u) ? u : "";
    },
    respaldo: function (raw, ancho) {
      var id = idDrive(primera(raw));
      if (id && window.SUE_FOTOS && window.SUE_FOTOS[id])
        return "https://lh3.googleusercontent.com/d/" + id + "=w" + (ancho || 1600) + "-rw-l82";
      return id ? "https://drive.google.com/thumbnail?id=" + id + "&sz=w" + (ancho || 1600) : "";
    }
  };
})();

(function () {
  function escapeHtml(str) {
    return (str || "").replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  // "Artículo, IPoM" → ["Artículo", "IPoM"]
  function tipos(txt) { return String(txt).split(",").map(function (t) { return t.trim(); }).filter(Boolean); }

  // En las miniaturas va solo el día; la hora aparece al abrir la publicación
  function soloDia(txt) { return String(txt).replace(/[\sT,]+\d{1,2}:\d{2}(:\d{2})?.*$/, ""); }

  function miniatura(pub, i) {
    var src = SUE_IMAGEN.url(pub.imagen, 900);
    if (!src) return "";
    var resp = SUE_IMAGEN.respaldo(pub.imagen, 900);
    // Las 3 primeras se piden de inmediato (se ven al abrir la página); el resto, al bajar.
    // Si Drive falla, prueba la URL de respaldo; si también falla, oculta la miniatura
    return '<div class="pub-thumb"><img src="' + escapeHtml(src) + '" alt="' + escapeHtml(pub.titulo || "") + '"' +
      (i < 3 ? ' loading="eager" fetchpriority="high"' : ' loading="lazy"') + ' decoding="async"' +
      ' data-r="' + escapeHtml(resp) + '"' +
      ' onerror="if(this.dataset.r){var r=this.dataset.r;this.dataset.r=\'\';this.src=r;}else{this.parentNode.style.display=\'none\';}"></div>';
  }

  /* ---------- Botón "Ver más" ---------- */
  var POR_PAGINA = 6;   // cuántas tarjetas se ven al principio

  // Estilo simple: texto rojo, sin borde ni marco. Se agrega una sola vez a la página.
  function estiloVerMas() {
    if (document.getElementById("sue-ver-mas-css")) return;
    var st = document.createElement("style");
    st.id = "sue-ver-mas-css";
    st.textContent =
      ".ver-mas-fila{text-align:center;margin:32px 0 8px;}" +
      ".ver-mas{-webkit-appearance:none;appearance:none;background:none;border:0;border-radius:0;box-shadow:none;" +
        "margin:0;padding:10px 20px;min-height:44px;font:inherit;font-weight:600;font-size:15px;letter-spacing:.02em;" +
        "color:var(--brick,#CD1729);cursor:pointer;-webkit-tap-highlight-color:transparent;}" +
      ".ver-mas:hover{text-decoration:underline;text-underline-offset:4px;}" +
      ".ver-mas:focus-visible{outline:2px solid var(--brick,#CD1729);outline-offset:2px;}";
    document.head.appendChild(st);
  }

  // Muestra (u oculta) el botón bajo la lista `contenedor`. Al pulsarlo se ejecuta alPulsar() y el botón desaparece.
  function verMas(contenedor, hayMas, alPulsar) {
    estiloVerMas();
    var id = "ver-mas-" + contenedor.id;
    var fila = document.getElementById(id);
    if (!fila) {
      fila = document.createElement("div");
      fila.id = id;
      fila.className = "ver-mas-fila";
      var b = document.createElement("button");
      b.type = "button";
      b.className = "ver-mas";
      b.textContent = "Ver más";
      fila.appendChild(b);
      contenedor.parentNode.insertBefore(fila, contenedor.nextSibling);
    }
    fila.hidden = !hayMas;
    fila.firstChild.onclick = function () { alPulsar(); fila.hidden = true; };
  }

  function renderList(items) {
    var list = document.getElementById("pub-list");
    var empty = document.getElementById("pub-empty");
    if (!list) return;
    list.style.minHeight = "0";   // ya llegaron los datos: no hace falta reservar espacio (styles.css)

    if (!items.length) {
      list.innerHTML = "";
      verMas(list, false, function () {});
      if (empty) empty.style.display = "block";
      return;
    }
    if (empty) empty.style.display = "none";

    var filas = items
      .map(function (pub, i) {
        return (
          '<div class="pub-row' + (pub.imagen ? " has-thumb" : "") + '" data-tipo="' + escapeHtml(pub.tipo) + '">' +
            miniatura(pub, i) +
            "<div>" +
              '<span class="meta">' + escapeHtml(tipos(pub.tipo).join(" · ").toUpperCase().replace(/\bIPOM\b/g, "IPoM")) +
                (pub.autor ? " · " + escapeHtml(pub.autor) : "") +
                (pub.fecha ? " · " + escapeHtml(soloDia(pub.fecha)) : "") +
              "</span>" +
              "<h3>" + escapeHtml(pub.titulo) + "</h3>" +
              "<p>" + escapeHtml(pub.resumen) + "</p>" +
            "</div>" +
            '<a class="read" href="' + escapeHtml(pub.link || "#") + '" aria-label="Leer: ' + escapeHtml(pub.titulo) + '">Leer →</a>' +
          "</div>"
        );
      });

    // Se ven las primeras; el resto aparece hacia abajo al pulsar "Ver más"
    list.innerHTML = filas.slice(0, POR_PAGINA).join("");
    verMas(list, filas.length > POR_PAGINA, function () {
      list.insertAdjacentHTML("beforeend", filas.slice(POR_PAGINA).join(""));
    });
  }

  function renderFilters(items) {
    var row = document.getElementById("filter-row");
    if (!row) return;
    if (!items.length) { row.innerHTML = ""; return; }

    var botones = ["Todos"].concat(
      Array.from(new Set(items.reduce(function (todos, p) { return todos.concat(tipos(p.tipo)); }, [])))
    );

    row.innerHTML = botones
      .map(function (t, i) {
        return '<button type="button" class="filter-btn' + (i === 0 ? " active" : "") + '" data-tipo="' + escapeHtml(t) + '">' + escapeHtml(t) + "</button>";
      })
      .join("");

    row.querySelectorAll(".filter-btn").forEach(function (btn) {
      btn.addEventListener("click", function () {
        row.querySelectorAll(".filter-btn").forEach(function (b) { b.classList.remove("active"); });
        btn.classList.add("active");
        var tipo = btn.getAttribute("data-tipo");
        var filtered = tipo === "Todos" ? items : items.filter(function (p) { return tipos(p.tipo).indexOf(tipo) !== -1; });
        renderList(filtered);
      });
    });
  }

  function setup(items) {
    renderFilters(items);
    renderList(items);
  }

  // Busca una columna sin importar mayúsculas/minúsculas ni espacios
  // extra en el encabezado (misma lógica que usa articulo.html).
  function getField(row, candidates) {
    var keys = Object.keys(row);
    for (var i = 0; i < candidates.length; i++) {
      var target = candidates[i].trim().toLowerCase();
      for (var j = 0; j < keys.length; j++) {
        if (keys[j].trim().toLowerCase() === target) {
          var val = row[keys[j]];
          if (val && val.trim() !== "") return val.trim();
        }
      }
    }
    return "";
  }

  // Busca una columna cuyo encabezado contenga alguna de las claves. Recibe
  // GRUPOS de claves en orden de prioridad: se revisan todas las columnas
  // buscando el primer grupo primero, y solo si ninguna tiene valor se pasa
  // al siguiente. Así, una columna "Imagen de portada" (contiene "portada")
  // siempre gana sobre una "Imagen" genérica, sin importar su orden en la hoja.
  function getFieldLike(row, gruposDeClaves) {
    var keys = Object.keys(row);
    for (var g = 0; g < gruposDeClaves.length; g++) {
      var claves = gruposDeClaves[g];
      for (var j = 0; j < keys.length; j++) {
        var k = keys[j].normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
        for (var i = 0; i < claves.length; i++) {
          if (k.indexOf(claves[i]) !== -1) {
            var val = row[keys[j]];
            if (val && val.trim() !== "") return val.trim();
          }
        }
      }
    }
    return "";
  }

  // Convierte "Marca temporal" o "Fecha" en un objeto Date para poder ordenar
  // publicaciones de la más nueva a la más antigua. Soporta ISO (2026-10-01)
  // y el formato D/M/AAAA [hora] que usan los formularios de Google con
  // configuración regional de Chile (misma regla que usa actividades-data.js
  // para sus fechas, con hora opcional para desempatar publicaciones del
  // mismo día).
  function parseFechaHora(txt) {
    if (!txt) return null;
    txt = String(txt).trim();
    var m = txt.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?/);
    if (m) return new Date(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0), +(m[6] || 0));
    m = txt.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})(?:[ ,]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?/);
    if (m) return new Date(+m[3], +m[2] - 1, +m[1], +(m[4] || 0), +(m[5] || 0), +(m[6] || 0));
    var d = new Date(txt);
    return isNaN(d) ? null : d;
  }

  function parseCsvRows(csvText) {
    var parsed = window.Papa
      ? Papa.parse(csvText, { header: true, skipEmptyLines: true })
      : { data: [] };

    // Guardamos la posición original de cada fila (antes de filtrar)
    // porque articulo.html usa esa misma posición como su "id" en la URL.
    var items = parsed.data
      .map(function (row, originalIndex) {
        return { row: row, originalIndex: originalIndex };
      })
      .filter(function (entry) {
        return getField(entry.row, ["Estado"]).toLowerCase() === "publicado";
      })
      .map(function (entry) {
        var row = entry.row;
        return {
          originalIndex: entry.originalIndex,
          tituloBruto: getField(row, ["Título", "Titulo"]),
          tipo: getField(row, ["Tipo"]) || "Artículo",
          titulo: getField(row, ["Título", "Titulo"]) || "Sin título",
          autor: getField(row, ["Autor", "Autor(es)"]),
          fecha: getField(row, ["Fecha", "Marca temporal"]),
          categoria: getField(row, ["Categoría", "Categoria"]),
          resumen: getField(row, ["Resumen"]),
          imagen: getFieldLike(row, [["portada"], ["imagen"]]),
          _ts: parseFechaHora(getField(row, ["Fecha", "Marca temporal"])),
          link: ""
        };
      });

    // Dirección legible (misma regla que el generador, que procesa las filas en
    // su orden original de la hoja) — se asigna ANTES de reordenar por fecha.
    SUE_ASIGNAR_SLUGS(items).forEach(function (it) { it.link = "p/" + it.slug + ".html"; });

    // Las más nuevas primero, sin importar el orden en que aparezcan en la hoja.
    // Las publicaciones sin fecha reconocible quedan al final.
    items.sort(function (a, b) {
      if (!a._ts) return 1;
      if (!b._ts) return -1;
      return b._ts - a._ts;
    });
    return items;
  }

  function init() {
    if (!CONFIG.CSV_URL) {
      setup(FALLBACK_PUBLICATIONS);
      return;
    }

    fetch(CONFIG.CSV_URL + (CONFIG.CSV_URL.indexOf("?") > -1 ? "&" : "?") + "cachebust=" + Date.now())
      .then(function (res) {
        if (!res.ok) throw new Error("No se pudo leer la hoja de cálculo");
        return res.text();
      })
      .then(function (csvText) {
        setup(parseCsvRows(csvText));
      })
      .catch(function (err) {
        console.error("Publicaciones:", err);
        setup(FALLBACK_PUBLICATIONS);
      });
  }

  document.addEventListener("DOMContentLoaded", init);
  window.SUE_IMAGEN = SUE_IMAGEN;
  window.SUE_SLUGIFY = SUE_SLUGIFY;
  window.SUE_ASIGNAR_SLUGS = SUE_ASIGNAR_SLUGS;
  window.SUE_PARSE_FECHA = parseFechaHora;
})();
