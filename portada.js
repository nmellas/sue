/* ==========================================================================
   portada.js — Portada de actividades del inicio (SUE)
   La última actividad ya viene escrita en index.html (la pone
   scripts/generar-actividades.mjs), así su foto empieza a cargar junto con la
   página, sin esperar la hoja de Google. Este archivo:
     1) hace aparecer suavemente la foto con su título cuando la foto está lista,
     2) maneja las flechas hacia las actividades anteriores (no avanza sola),
     3) deja cargada de antemano la foto que sigue.
   ========================================================================== */
(function () {
  "use strict";

  function $(id) { return document.getElementById(id); }
  var stage = $("act-stage"), datos = $("act-datos");
  if (!stage || !datos) return;

  var lista = JSON.parse(datos.textContent);
  if (!lista.length) { $("act-home").hidden = true; return; }

  var cont = $("act-slides"), texto = $("act-texto"), prev = $("act-prev"), next = $("act-next");
  var actual = 0, turno = 0, cargas = [];
  var vistas = lista.map(function (_, i) {
    if (i === 0) return cont.firstElementChild;   // ya viene en la página
    var v = document.createElement("div");
    v.className = "act-slide";
    v.setAttribute("aria-hidden", "true");
    return cont.appendChild(v);
  });

  function espera(ms) { return new Promise(function (ok) { setTimeout(ok, ms); }); }

  // Carga la foto n (una sola vez). La promesa se cumple cuando está lista para mostrarse.
  function cargar(n) {
    if (!lista[n] || !lista[n].src) return Promise.resolve();
    if (cargas[n]) return cargas[n];
    var a = lista[n], img = vistas[n].querySelector("img");
    if (!img) {
      img = new Image();
      img.decoding = "async";
      img.alt = a.titulo;
      if (a.ancho && a.alto) {
        img.width = a.ancho; img.height = a.alto;
        if (a.encuadre) img.style.objectPosition = a.encuadre;   // lo define generar-actividades.mjs
      }
      img.className = "espera";
      // En celular la foto llena un marco vertical (4:5): una horizontal necesita más ancho que la pantalla
      img.sizes = "(max-width: 820px) " + Math.max(100, Math.round(125 * (a.ancho || 1600) / (a.alto || 1000))) + "vw, 100vw";
      img.srcset = a.src800 + " 800w, " + a.src + " 1600w";
      img.src = a.src;
      vistas[n].appendChild(img);
    } else if (!img.complete) {
      img.classList.add("espera");
    }
    cargas[n] = new Promise(function (ok) {
      if (img.complete) return ok();
      img.addEventListener("load", ok);
      img.addEventListener("error", ok);
    }).then(function () { return img.decode ? img.decode().catch(function () {}) : null; })
      .then(function () { img.classList.remove("espera"); });
    return cargas[n];
  }

  function escribir(n) {
    var a = lista[n], tit = $("act-titulo"), f = $("act-fecha"), enlace = document.createElement("a");
    vistas.forEach(function (v, i) {
      v.classList.toggle("is-active", i === n);
      v.setAttribute("aria-hidden", i === n ? "false" : "true");
    });
    $("act-etiqueta").style.visibility = n === 0 ? "" : "hidden";   // "Última actividad" solo en la más reciente
    enlace.href = a.url;
    enlace.textContent = a.titulo;
    tit.textContent = "";
    tit.appendChild(enlace);
    f.textContent = a.fechaTexto;
    f.setAttribute("datetime", a.fecha);
    $("act-centro").href = a.url;
  }

  function flechas() {
    // En los extremos la flecha desaparece; si tenía el foco del teclado, pasa a la foto
    var foco = document.activeElement;
    prev.hidden = actual === 0;
    next.hidden = actual === lista.length - 1;
    if ((foco === prev && prev.hidden) || (foco === next && next.hidden)) stage.focus({ preventScroll: true });
  }

  // Foto y título cambian juntos. Si la foto demora, no se espera más de un segundo.
  function ver(n) {
    if (n < 0 || n >= lista.length) return;
    actual = n;
    flechas();
    var mio = ++turno;
    texto.classList.add("cambiando");
    Promise.all([Promise.race([cargar(n), espera(1000)]), espera(180)]).then(function () {
      if (mio !== turno) return;   // ya se pidió otra
      escribir(n);
      texto.classList.remove("cambiando");
      cargar(n).then(function () { cargar(n + 1); });
    });
  }

  prev.addEventListener("click", function () { ver(actual - 1); });
  next.addEventListener("click", function () { ver(actual + 1); });
  stage.addEventListener("keydown", function (e) {
    if (e.key === "ArrowLeft") ver(actual - 1);
    if (e.key === "ArrowRight") ver(actual + 1);
  });
  // Deslizar con el dedo en celular
  var x0 = null;
  stage.addEventListener("touchstart", function (e) { x0 = e.touches[0].clientX; }, { passive: true });
  stage.addEventListener("touchend", function (e) {
    if (x0 == null) return;
    var dx = e.changedTouches[0].clientX - x0;
    if (Math.abs(dx) > 40) ver(dx < 0 ? actual + 1 : actual - 1);
    x0 = null;
  });

  flechas();
  // Primera aparición: cuando la foto está lista (o a los 3 s, para no dejar el espacio vacío)
  Promise.race([cargar(0), espera(3000)]).then(function () { stage.classList.remove("is-cargando"); });
  // La foto de la segunda actividad se pide recién cuando terminó de cargar lo importante
  function seguir() { cargar(0).then(function () { cargar(1); }); }
  if (document.readyState === "complete") seguir(); else window.addEventListener("load", seguir);
})();
