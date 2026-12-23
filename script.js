document.addEventListener('DOMContentLoaded', function () {
  // Menú móvil
  var toggle = document.querySelector('.nav-toggle');
  var links = document.querySelector('.nav-links');
  if (toggle && links) {
    toggle.addEventListener('click', function () {
      var isOpen = links.classList.toggle('open');
      toggle.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
    });
  }

  // Marca activa en la navegación
  var current = document.body.getAttribute('data-page');
  document.querySelectorAll('.nav-links a').forEach(function (a) {
    if (a.getAttribute('data-page') === current) a.classList.add('active');
  });
});


/* Safari en iPhone solo aplica :active (tarjetas que se levantan al presionarlas) si la página escucha los toques */
document.addEventListener("touchstart", function () {}, { passive: true });

/* Cierra el menú del celular al tocar cualquier parte fuera de él */
(function () {
  var boton = document.querySelector(".nav-toggle");
  var menu = document.querySelector(".nav-links");
  if (!boton || !menu) return;

  function abierto() { return menu.classList.contains("open"); }
  function esDelMenu(el) { return menu.contains(el) || boton.contains(el); }

  var ignorarClick = false;

  // Al tocar fuera: se cierra el menú con el mismo botón de siempre (así se actualiza todo lo suyo)
  document.addEventListener("pointerdown", function (e) {
    if (!abierto() || esDelMenu(e.target)) return;
    boton.click();
    ignorarClick = true;                                   // el toque solo cierra el menú: no activa lo que haya debajo
    setTimeout(function () { ignorarClick = false; }, 500);
  }, true);

  document.addEventListener("click", function (e) {
    if (ignorarClick && !boton.contains(e.target)) {
      e.preventDefault();
      e.stopPropagation();
      ignorarClick = false;
    }
  }, true);

  // También se cierra con la tecla Escape
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && abierto()) boton.click();
  });
})();

/* ==========================================================================
   reveal.js — SUE
   Hace que los bloques de cada página "vayan apareciendo" suavemente al
   bajar con el scroll (igual que en la página del 1.er Encuentro).
   - No hay que tocar el HTML: detecta solo los títulos, tarjetas, filas, etc.
   - También funciona con lo que se carga después (publicaciones y actividades).
   - Si el navegador pide "reducir movimiento" o falla el script, todo se ve normal.
   - No se aplica al simulador, a los artículos ni a la página del encuentro.
   ========================================================================== */
(function () {
  "use strict";

  var pagina = document.body && document.body.getAttribute("data-page");
  if (pagina === "simulador" || pagina === "encuentro") return;
  if (!("IntersectionObserver" in window)) return;
  if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

  // Bloques que aparecen (solo "hojas": nunca uno dentro de otro)
  var SELECTORES = [
    ".page-head .container > *", ".section-head > *", ".hero-grid > *",
    ".stat-strip", ".card", ".team-card", ".grupo-nombre", ".values-list > *",
    ".act-showcase", ".act-card", ".pub-row", ".pub-teaser", ".doc-teaser",
    ".pub-archive-head", ".filter-row", ".org-logos", ".info-block",
    ".contact-form", ".band .container > *", ".lede"
  ].join(",");

  var estilo = document.createElement("style");
  estilo.textContent =
    "html{scroll-padding-top:110px;}" +
    // !important: algunas tarjetas (p. ej. las de publicaciones) tienen su propia
    // transición para el hover, que si no anularía el fade mientras aparecen.
    ".sue-rv{opacity:0;transform:translateY(26px);transition:opacity .7s ease,transform .7s ease !important;transition-delay:var(--rv-d,0ms) !important;will-change:opacity,transform;}" +
    ".sue-rv.sue-rv-in{opacity:1;transform:none;}";
  document.head.appendChild(estilo);

  var visto = typeof WeakSet === "function" ? new WeakSet() : null;

  var io = new IntersectionObserver(function (entradas) {
    entradas.forEach(function (en) {
      if (!en.isIntersecting) return;
      var el = en.target;
      io.unobserve(el);
      el.classList.add("sue-rv-in");
      // Al terminar, se quitan las clases para que los efectos propios
      // de cada elemento (hover, etc.) vuelvan a funcionar como siempre.
      setTimeout(function () {
        el.classList.remove("sue-rv", "sue-rv-in");
        el.style.removeProperty("--rv-d");
        el.style.removeProperty("will-change");
      }, 1000 + (parseInt(el.style.getPropertyValue("--rv-d"), 10) || 0));
    });
  }, { threshold: 0.1, rootMargin: "0px 0px -5% 0px" });

  function preparar(raiz) {
    var lista = (raiz || document).querySelectorAll(SELECTORES);
    var porPadre = new Map();
    Array.prototype.forEach.call(lista, function (el) {
      if (visto && visto.has(el)) return;
      if (/^(SCRIPT|STYLE|LINK|TEMPLATE)$/.test(el.tagName)) return;
      // Si un ancestro ya aparece como bloque, este no se anima por separado
      var p = el.parentElement, dentro = false;
      while (p && p !== document.body) { if (p.classList && p.classList.contains("sue-rv")) { dentro = true; break; } p = p.parentElement; }
      if (dentro) return;
      if (visto) visto.add(el);
      var n = porPadre.get(el.parentElement) || 0;
      porPadre.set(el.parentElement, n + 1);
      el.style.setProperty("--rv-d", Math.min(n, 5) * 70 + "ms");
      el.classList.add("sue-rv");
      io.observe(el);
    });
  }

  function iniciar() {
    preparar(document);
    // Contenido que llega después (publicaciones, actividades, etc.)
    var pendiente = false;
    new MutationObserver(function () {
      if (pendiente) return;
      pendiente = true;
      requestAnimationFrame(function () { pendiente = false; preparar(document); });
    }).observe(document.body, { childList: true, subtree: true });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", iniciar);
  else iniciar();
})();

/* ==========================================================================
   Línea de avance — SUE
   Línea fina a la izquierda de todas las páginas (en celular no se muestra): se llena de rojo de
   arriba hacia abajo según cuánto se ha bajado. En el final queda toda roja
   (también en las páginas tan cortas que no se desplazan).
   ========================================================================== */
(function () {
  "use strict";
  var CELULAR = "(max-width:700px),(max-height:500px) and (pointer:coarse)";   // vertical u horizontal
  var estilo = document.createElement("style");
  // Una sola pieza en dos colores (sin una capa debajo de otra), para que no asome un filo claro
  estilo.textContent =
    // Separada del borde y con tope: empieza bajo la barra superior y termina antes del borde inferior.
    ".avance{position:fixed;left:14px;top:150px;bottom:56px;width:1px;z-index:40;pointer-events:none;border-radius:2px;background:linear-gradient(#CD1729 var(--avance,0%),#E6DBC8 0);}" +
    "@media (min-width:1300px){.avance{left:28px;}}" +
    "@media " + CELULAR + "{.avance{display:none;}}" +
    "@media print{.avance{display:none;}}";
  document.head.appendChild(estilo);

  var linea = document.createElement("div");
  linea.className = "avance";
  linea.setAttribute("aria-hidden", "true");
  document.body.appendChild(linea);

  // Siempre a la misma distancia de la barra superior, que al inicio de la página está más abajo por la cinta de cifras
  var barra = document.querySelector(".site-header"), celular = window.matchMedia(CELULAR);
  var pendiente = false;
  function pintar() {
    pendiente = false;
    if (celular.matches) return;
    if (barra) linea.style.top = Math.round(Math.max(0, barra.getBoundingClientRect().bottom) + 48) + "px";
    var total = document.documentElement.scrollHeight - window.innerHeight;
    var parte = total > 1 ? window.pageYOffset / total : 1;
    if (total - window.pageYOffset < 2) parte = 1;   // redondeos del navegador: al final, llena
    linea.style.setProperty("--avance", (Math.max(0, Math.min(1, parte)) * 100).toFixed(2) + "%");
  }
  function pedir() { if (!pendiente) { pendiente = true; requestAnimationFrame(pintar); } }

  window.addEventListener("scroll", pintar, { passive: true });   // directo: el navegador ya avisa una vez por cuadro
  window.addEventListener("resize", pedir);
  window.addEventListener("load", pedir);
  // El largo de la página cambia al llegar publicaciones o desplegar fotos
  if ("ResizeObserver" in window) new ResizeObserver(pedir).observe(document.body);
  pintar();
})();
