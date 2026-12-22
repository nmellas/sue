/* actividad.js — páginas de actividades (a/*.html): abre en grande las fotos de la galería.
   Sin JavaScript, cada foto sigue siendo un enlace a la imagen completa. */
(function () {
  "use strict";
  // "Ver más" muestra las fotos que siguen a las 6 primeras; "Plegar" las vuelve a ocultar
  var mas = document.querySelector(".act-ver-mas"), galeria = document.getElementById("act-galeria");
  if (mas && galeria) mas.addEventListener("click", function () {
    var antes = mas.getBoundingClientRect().top;
    var plegada = galeria.classList.toggle("es-plegada");
    mas.textContent = plegada ? "Ver más" : "Plegar";
    mas.setAttribute("aria-expanded", plegada ? "false" : "true");
    // Al plegar, el botón queda donde estaba en la pantalla (si no, la página saltaría hacia abajo)
    if (plegada) window.scrollBy({ top: mas.getBoundingClientRect().top - antes, behavior: "instant" });
  });

  var enlaces = [].slice.call(document.querySelectorAll("a.act-foto"));
  var visor = document.createElement("dialog");
  if (!enlaces.length || typeof visor.showModal !== "function") return;

  visor.className = "act-visor";
  visor.setAttribute("aria-label", "Fotos de la actividad");
  visor.innerHTML =
    '<img alt="">' +
    '<button type="button" class="act-arrow act-prev" aria-label="Foto anterior">&#8249;</button>' +
    '<button type="button" class="act-arrow act-next" aria-label="Foto siguiente">&#8250;</button>' +
    '<button type="button" class="act-arrow act-cerrar" aria-label="Cerrar">&times;</button>' +
    '<p aria-live="polite"></p>';
  document.body.appendChild(visor);
  var img = visor.querySelector("img"), cuenta = visor.querySelector("p"), idx = 0;
  if (enlaces.length < 2) visor.classList.add("es-unica");

  function ver(n) {
    idx = (n + enlaces.length) % enlaces.length;
    img.src = enlaces[idx].href;
    img.alt = enlaces[idx].querySelector("img").alt;
    cuenta.textContent = "Foto " + (idx + 1) + " de " + enlaces.length;
    new Image().src = enlaces[(idx + 1) % enlaces.length].href;   // deja lista la siguiente
  }

  enlaces.forEach(function (a, i) {
    a.addEventListener("click", function (e) {
      if (e.metaKey || e.ctrlKey || e.shiftKey) return;            // abrir en otra pestaña
      e.preventDefault();
      ver(i);
      visor.showModal();
      document.documentElement.style.overflow = "hidden";
    });
  });
  visor.addEventListener("close", function () {
    document.documentElement.style.overflow = "";
    enlaces[idx].focus({ preventScroll: true });
  });
  visor.querySelector(".act-prev").addEventListener("click", function () { ver(idx - 1); });
  visor.querySelector(".act-next").addEventListener("click", function () { ver(idx + 1); });
  visor.querySelector(".act-cerrar").addEventListener("click", function () { visor.close(); });
  visor.addEventListener("click", function (e) { if (e.target === visor) visor.close(); });
  visor.addEventListener("keydown", function (e) {
    if (e.key === "ArrowLeft") ver(idx - 1);
    if (e.key === "ArrowRight") ver(idx + 1);
  });

  // Deslizar con el dedo
  var x0 = null;
  visor.addEventListener("touchstart", function (e) { x0 = e.touches.length === 1 ? e.touches[0].clientX : null; }, { passive: true });
  visor.addEventListener("touchend", function (e) {
    if (x0 == null) return;
    var dx = e.changedTouches[0].clientX - x0;
    if (Math.abs(dx) > 40) ver(dx < 0 ? idx + 1 : idx - 1);
    x0 = null;
  });
})();
