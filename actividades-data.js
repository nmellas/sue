/* ==========================================================================
   actividades-data.js — Actividades de la SUE
   Lee las actividades aprobadas desde una hoja de Google Sheets publicada
   como CSV (alimentada por un Google Form) y arma:
     1) un carrusel con las fotos de la actividad más reciente
     2) una grilla con todas las actividades (título, fecha, resumen), cada una
        enlazada a su página (a/titulo.html, ver scripts/generar-actividades.mjs)
   En index.html solo se muestra el carrusel (sin grilla).
   Ver TUTORIAL-actividades.md para la configuración.
   ========================================================================== */
(function () {
  "use strict";

  var CONFIG = {
    // Pega aquí el enlace CSV de la pestaña "Web"
    // (Hoja de cálculo → Archivo → Compartir → Publicar en la web → CSV).
    csvUrl: "https://docs.google.com/spreadsheets/d/e/2PACX-1vQWtoFhLpsUyNgDMd4PHVAYud2oORz608XxJYjiLC_N6o2Q6GWWQOdq5PJvTGKA-prPNpfj5qX6mlUS/pub?gid=962256103&single=true&output=csv",
    intervaloMs: 5500,     // tiempo entre fotos del carrusel
    anchoFoto: 1600,       // resolución de las fotos del carrusel
    anchoMiniatura: 800    // resolución de las miniaturas de la grilla
  };

  var reduceMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var fmtFecha = new Intl.DateTimeFormat("es-CL", { day: "numeric", month: "long", year: "numeric" });

  function $(id) { return document.getElementById(id); }

  /* ---------- Lectura de datos ---------- */

  function normalizar(s) {
    return String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
  }

  // Busca la columna por nombre aproximado ("Título", "titulo", "Título de la actividad"…)
  function campo(fila, clave) {
    var claves = Object.keys(fila);
    for (var i = 0; i < claves.length; i++) {
      if (normalizar(claves[i]).indexOf(clave) !== -1) return String(fila[claves[i]] || "").trim();
    }
    return "";
  }

  function parseFecha(txt) {
    if (!txt) return null;
    var m = txt.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
    if (m) return new Date(+m[1], +m[2] - 1, +m[3]);
    m = txt.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})/);
    if (m) return new Date(+m[3], +m[2] - 1, +m[1]);
    var d = new Date(txt);
    return isNaN(d) ? null : d;
  }

  function idDrive(url) {
    var m = url.match(/[?&]id=([\w-]{10,})/) || url.match(/\/d\/([\w-]{10,})/);
    return m ? m[1] : null;
  }

  // Google Forms guarda las fotos como enlaces de Drive separados por comas.
  // Se piden a lh3.googleusercontent.com (sin redirecciones) y en JPEG
  // comprimido ("-rj-l82"): Drive entrega las fotos subidas en PNG, que pesan
  // hasta 15 veces más. Si falla, se usa la miniatura clásica de Drive.
  // Si la foto ya fue copiada dentro de la web (fotos-drive.js, lo actualiza
  // GitHub Actions cada hora), se usa esa copia: carga desde suecon.cl y Google
  // la indexa como imagen del sitio. Si no, se pide a Drive como antes.
  function leerFotos(txt) {
    return String(txt || "").split(/[\s,]+/).filter(Boolean).map(function (u) {
      var id = idDrive(u);
      var local = id && window.SUE_FOTOS && window.SUE_FOTOS[id];
      var lh3 = function (w) { return "https://lh3.googleusercontent.com/d/" + id + "=w" + w + "-rj-l82"; };
      if (local) {
        return {
          local: local,
          src: function (w) { return w <= 800 ? local.src800 : local.src; },
          respaldo: lh3
        };
      }
      if (id) {
        return {
          drive: true,
          src: lh3,
          respaldo: function (w) { return "https://drive.google.com/thumbnail?id=" + id + "&sz=w" + w; }
        };
      }
      if (/^https?:\/\//i.test(u)) return { src: function () { return u; }, respaldo: null };
      return null;
    }).filter(Boolean);
  }

  function procesar(filas) {
    var lista = filas.map(function (f) {
      var fechaTxt = campo(f, "fecha");
      return {
        titulo: campo(f, "titulo"),
        fecha: parseFecha(fechaTxt),
        descripcion: campo(f, "descripcion"),
        fotos: leerFotos(campo(f, "foto"))
      };
    }).filter(function (a) { return a.titulo; });

    lista.sort(function (a, b) {
      if (!a.fecha) return 1;
      if (!b.fecha) return -1;
      return b.fecha - a.fecha;
    });
    return lista;
  }

  /* ---------- Utilidades de render ---------- */

  // Anchos que se ofrecen al navegador: cada pantalla baja solo el que necesita
  // (un celular no descarga la versión de 1600 px).
  var ANCHOS = [480, 800, 1200, 1600];

  function crearImg(foto, ancho, alt, prioridad, sizes) {
    var img = new Image();
    img.decoding = "async";
    img.loading = prioridad ? "eager" : "lazy";
    if (prioridad === "alta" && "fetchPriority" in img) img.fetchPriority = "high";
    img.alt = alt;
    if (foto.respaldo) {
      img.addEventListener("error", function onErr() {
        img.removeEventListener("error", onErr);
        img.removeAttribute("srcset");
        img.src = foto.respaldo(ancho);
      });
    }
    if (foto.local) {
      // Copia local: dos tamaños (800 y 1600 px) y medidas reales para que no salte el contenido
      if (foto.local.ancho && foto.local.alto) { img.width = foto.local.ancho; img.height = foto.local.alto; }
      if (sizes && ancho > 800) {
        img.sizes = sizes;
        img.srcset = foto.local.src800 + " 800w, " + foto.local.src + " 1600w";
      }
    } else if (foto.drive && sizes) {
      img.sizes = sizes;
      img.srcset = ANCHOS.filter(function (w) { return w <= ancho; })
        .map(function (w) { return foto.src(w) + " " + w + "w"; }).join(", ");
    }
    img.src = foto.src(ancho);
    return img;
  }

  function el(tag, clase, texto) {
    var n = document.createElement(tag);
    if (clase) n.className = clase;
    if (texto != null) n.textContent = texto;
    return n;
  }

  function textoFecha(d) { return d ? fmtFecha.format(d) : ""; }
  function isoFecha(d) {
    if (!d) return "";
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  }

  /* ---------- Carrusel ---------- */

  var slides = [], idx = 0, timer = null;
  var pausaUsuario = reduceMotion, pausaTemporal = false;

  function cargarSlide(i) {
    var s = slides[i];
    if (!s || s.dataset.cargada) return;
    s.dataset.cargada = "1";
    // La primera foto va con prioridad alta; las demás se cargan de a una, justo antes de mostrarse
    var img = crearImg(s._foto, CONFIG.anchoFoto, s._alt, i === 0 ? "alta" : true,
      "(max-width: 860px) 100vw, 700px");
    // Las fotos verticales o casi cuadradas se centran en vez de anclarse abajo
    function encuadre() { if (img.naturalWidth && img.naturalWidth / img.naturalHeight < 1.3) img.style.objectPosition = "50% 50%"; }
    if (img.complete) encuadre(); else img.addEventListener("load", encuadre);
    s.appendChild(img);
  }

  function ir(n) {
    if (!slides.length) return;
    idx = (n + slides.length) % slides.length;
    slides.forEach(function (s, i) {
      var activa = i === idx;
      s.classList.toggle("is-active", activa);
      s.setAttribute("aria-hidden", activa ? "false" : "true");
    });
    cargarSlide(idx);
    cargarSlide((idx + 1) % slides.length);
    var cont = $("act-dots"), dots = cont.children;
    for (var i = 0; i < dots.length; i++) {
      dots[i].setAttribute("aria-current", i === idx ? "true" : "false");
      // Tamaño según la distancia a la foto actual: los lejanos se achican
      var d = Math.abs(i - idx);
      if (d >= 4) dots[i].setAttribute("data-d", "3");
      else if (d === 3) dots[i].setAttribute("data-d", "2");
      else dots[i].removeAttribute("data-d");
    }
    // La fila de puntos se desliza para dejar el actual al centro (16 px por punto)
    if (cont.scrollWidth > cont.clientWidth + 1) {
      var x = idx * 16 + 13 - cont.clientWidth / 2;
      cont.scrollTo({ left: Math.max(0, x), behavior: reduceMotion ? "auto" : "smooth" });
    }
    $("act-contador").textContent = slides.length > 1 ? "Foto " + (idx + 1) + " de " + slides.length : "";
  }

  function programar() {
    clearInterval(timer);
    timer = null;
    if (slides.length > 1 && !pausaUsuario && !pausaTemporal && !document.hidden) {
      timer = setInterval(function () { ir(idx + 1); }, CONFIG.intervaloMs);
    }
  }

  function actualizarBotonPausa() {
    var b = $("act-pausa");
    // Símbolos: ▶ cuando está en pausa (para reanudar), ❚❚ cuando avanza (para pausar)
    b.innerHTML = pausaUsuario
      ? '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2.5 1.2v9.6L10.6 6z"/></svg>'
      : '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2 1.2h2.9v9.6H2zM7.1 1.2H10v9.6H7.1z"/></svg>';
    b.setAttribute("aria-label", pausaUsuario ? "Reanudar las fotos" : "Pausar las fotos");
    b.title = pausaUsuario ? "Reanudar" : "Pausar";
    b.setAttribute("aria-pressed", pausaUsuario ? "true" : "false");
  }

  // Actividades con página propia: si el título nombra el Encuentro, se enlaza a su página
  function paginaPropia(act) {
    return normalizar(act.titulo).indexOf("encuentro") !== -1 ? { href: "encuentro.html", texto: "Ver el 1.er Encuentro" } : null;
  }

  // Página de la actividad (a/titulo.html). La crea scripts/generar-actividades.mjs y la anota en
  // actividades-paginas.js; mientras no exista (los primeros minutos), no se enlaza.
  function paginaActividad(act) {
    return (window.SUE_ACTIVIDADES || {})[act.titulo + "|" + isoFecha(act.fecha)] || "";
  }

  function mostrarActividad(act, esUltima) {
    $("act-etiqueta").textContent = esUltima ? "Última actividad" : "Actividad";
    var url = paginaActividad(act), tit = $("act-titulo");
    tit.textContent = url ? "" : act.titulo;
    if (url) { var at = el("a", null, act.titulo); at.href = url; tit.appendChild(at); }
    var f = $("act-fecha");
    f.textContent = textoFecha(act.fecha);
    f.setAttribute("datetime", isoFecha(act.fecha));
    $("act-desc").textContent = act.descripcion;
    var pag = paginaPropia(act), ev = $("act-evento");
    if (!ev) { ev = el("p"); ev.id = "act-evento"; $("act-desc").parentNode.insertBefore(ev, $("act-desc").nextSibling); }
    ev.textContent = "";
    ev.hidden = !pag && !url;
    if (pag) { var a = el("a", "btn btn-primary", pag.texto); a.href = pag.href; ev.appendChild(a); }
    if (url) { var av = el("a", "act-link", "Ver actividad →"); av.href = url; ev.appendChild(av); }

    var cont = $("act-slides"), dots = $("act-dots");
    cont.textContent = "";
    dots.textContent = "";
    slides = act.fotos.map(function (foto, i) {
      var s = el("div", "act-slide");
      s.setAttribute("role", "group");
      s.setAttribute("aria-roledescription", "diapositiva");
      s.setAttribute("aria-label", (i + 1) + " de " + act.fotos.length);
      s._foto = foto;
      s._alt = act.titulo + ", foto " + (i + 1);
      cont.appendChild(s);

      var d = el("button");
      d.type = "button";
      d.setAttribute("aria-label", "Ir a la foto " + (i + 1));
      d.addEventListener("click", function () { ir(i); programar(); });
      dots.appendChild(d);
      return s;
    });

    var stage = $("act-stage");
    stage.classList.toggle("is-empty", !slides.length);
    stage.classList.toggle("is-single", slides.length === 1);
    if (!slides.length) cont.appendChild(el("p", "act-sin-fotos", "Esta actividad aún no tiene fotos."));

    idx = 0;
    ir(0);
    actualizarBotonPausa();
    programar();
  }

  function iniciarControles() {
    var stage = $("act-stage");
    $("act-prev").addEventListener("click", function () { ir(idx - 1); programar(); });
    $("act-next").addEventListener("click", function () { ir(idx + 1); programar(); });
    $("act-pausa").addEventListener("click", function () {
      pausaUsuario = !pausaUsuario;
      actualizarBotonPausa();
      programar();
    });

    stage.addEventListener("mouseenter", function () { pausaTemporal = true; programar(); });
    stage.addEventListener("mouseleave", function () { pausaTemporal = false; programar(); });
    stage.addEventListener("focusin", function () { pausaTemporal = true; programar(); });
    stage.addEventListener("focusout", function (e) {
      if (!stage.contains(e.relatedTarget)) { pausaTemporal = false; programar(); }
    });
    stage.addEventListener("keydown", function (e) {
      if (e.key === "ArrowLeft") { ir(idx - 1); programar(); }
      if (e.key === "ArrowRight") { ir(idx + 1); programar(); }
    });

    // Deslizar con el dedo en celular
    var x0 = null;
    stage.addEventListener("touchstart", function (e) { x0 = e.touches[0].clientX; }, { passive: true });
    stage.addEventListener("touchend", function (e) {
      if (x0 == null) return;
      var dx = e.changedTouches[0].clientX - x0;
      if (Math.abs(dx) > 40) { ir(dx < 0 ? idx + 1 : idx - 1); programar(); }
      x0 = null;
    });

    document.addEventListener("visibilitychange", programar);
  }

  /* ---------- Grilla ---------- */

  function tarjeta(act, esUltima) {
    var art = el("article", "act-card");

    if (act.fotos.length) {
      var media = el("div", "act-card-media");
      media.appendChild(crearImg(act.fotos[0], CONFIG.anchoMiniatura, act.titulo, false,
        "(max-width: 640px) 100vw, 400px"));
      if (act.fotos.length > 1) media.appendChild(el("span", "act-badge", act.fotos.length + " fotos"));
      art.appendChild(media);
    }

    var body = el("div", "act-card-body");
    if (act.fecha) {
      var t = el("time", null, textoFecha(act.fecha));
      t.setAttribute("datetime", isoFecha(act.fecha));
      body.appendChild(t);
    }
    body.appendChild(el("h3", null, act.titulo));
    var p = el("p", "act-card-desc", act.descripcion);
    body.appendChild(p);

    var acciones = el("div", "act-card-actions");
    var url = paginaActividad(act), leer = null;
    if (url) {
      // Toda la tarjeta abre la página de la actividad (el enlace se estira sobre ella)
      var abrir = el("a", "act-link act-abrir", "Ver actividad →");
      abrir.href = url;
      abrir.setAttribute("aria-label", "Ver actividad: " + act.titulo);
      acciones.appendChild(abrir);
    } else {
      leer = el("button", "act-link", "Leer más");
      leer.type = "button";
      leer.hidden = true;
      leer.addEventListener("click", function () {
        var abierta = art.classList.toggle("is-expanded");
        leer.textContent = abierta ? "Mostrar menos" : "Leer más";
      });
      acciones.appendChild(leer);

      if (act.fotos.length) {
        var ver = el("button", "act-link", act.fotos.length > 1 ? "Ver fotos" : "Ver foto");
        ver.type = "button";
        ver.addEventListener("click", function () {
          mostrarActividad(act, esUltima);
          $("act-showcase").scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "start" });
        });
        acciones.appendChild(ver);
      }
    }
    var pagina = paginaPropia(act);
    if (pagina) { var ir = el("a", "act-link", pagina.texto); ir.href = pagina.href; acciones.appendChild(ir); }
    body.appendChild(acciones);
    art.appendChild(body);

    // Muestra "Leer más" solo si el resumen quedó recortado
    requestAnimationFrame(function () {
      if (leer && p.scrollHeight > p.clientHeight + 2) leer.hidden = false;
    });
    return art;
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

  /* ---------- Estados ---------- */

  // Muestra u oculta un elemento solo si existe en la página actual
  function mostrar(id, visible) {
    var n = $(id);
    if (n) n.hidden = !visible;
  }

  function estado(mensaje) {
    var e = $("act-estado");
    if (!e) return;
    e.textContent = mensaje;
    e.hidden = false;
  }

  function sinActividades() {
    mostrar("act-estado", false);
    mostrar("act-showcase", false);
    mostrar("act-archivo", false);
    mostrar("act-sin-datos", true);   // aviso en actividades.html
    mostrar("act-home", false);       // en el inicio se oculta la sección completa
  }

  function render(lista) {
    mostrar("act-estado", false);
    if (!lista.length) return sinActividades();

    mostrar("act-home", true);
    mostrar("act-showcase", true);
    mostrar("act-archivo", true);
    mostrarActividad(lista[0], true);

    var grid = $("act-grid");
    if (!grid) return;
    grid.textContent = "";
    // Se ven las primeras; el resto se crea y aparece hacia abajo al pulsar "Ver más"
    var primeras = lista.slice(0, POR_PAGINA), resto = lista.slice(POR_PAGINA);
    primeras.forEach(function (a, i) { grid.appendChild(tarjeta(a, i === 0)); });
    verMas(grid, resto.length > 0, function () {
      resto.forEach(function (a) { grid.appendChild(tarjeta(a, false)); });
    });
  }

  function cargar() {
    if (!CONFIG.csvUrl) return sinActividades();
    if (!window.Papa) {
      console.error("Actividades: falta la librería PapaParse.");
      return sinActividades();
    }
    var url = CONFIG.csvUrl + (CONFIG.csvUrl.indexOf("?") === -1 ? "?" : "&") + "t=" + Date.now();
    Papa.parse(url, {
      download: true,
      header: true,
      skipEmptyLines: true,
      complete: function (r) { render(procesar(r.data || [])); },
      error: function (err) {
        console.error("Actividades: no se pudo leer la hoja.", err);
        sinActividades();
      }
    });
  }

  function iniciar() {
    if (!$("act-stage")) return;
    iniciarControles();
    estado("Cargando actividades…");
    cargar();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", iniciar);
  else iniciar();
})();
