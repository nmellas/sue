/* ==========================================================================
   calculadora.js — SUE
   Calculadora de inflación (IPC) que usan datos.html y
   calculadora-inflacion.html. Lee datos/economia.json, que GitHub Actions
   actualiza cada día (scripts/datos-economicos.mjs).

   En calculadora-inflacion.html (body con data-calc-enlace) la dirección
   guarda lo que se calculó (?monto=…&desde=AAAA-MM&hasta=AAAA-MM), para que
   el resultado se pueda compartir con un enlace.
   ========================================================================== */
(function () {
  "use strict";

  var form = document.getElementById("dt-calc");
  if (!form) return;

  var MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
  function $(id) { return document.getElementById(id); }
  function num(x, dec) { return x.toLocaleString("es-CL", { minimumFractionDigits: dec, maximumFractionDigits: dec }); }
  function nombreMes(m) { var p = m.split("-"); return MESES[+p[1] - 1] + " " + p[0]; }
  var conEnlace = document.body.hasAttribute("data-calc-enlace");

  function iniciar(ipc) {
    // Índice de precios mensual (enero 1976 = 1). El índice de un mes incluye
    // su propia inflación: "pesos de enero" = nivel de precios de enero.
    var indice = {}, f = 1, meses = [];
    ipc.forEach(function (p) {
      if (p[0] < "1976-01") return;
      f *= 1 + p[1] / 100;
      indice[p[0]] = f; meses.push(p[0]);
    });
    var primero = meses[0], ultimo = meses[meses.length - 1];
    var añoIni = +primero.slice(0, 4), añoFin = +ultimo.slice(0, 4);
    var valido = function (m) { return /^\d{4}-\d{2}$/.test(m || "") && indice[m]; };

    // Valores iniciales: los del enlace, si vienen; si no, hace 10 años → último mes
    var q = new URLSearchParams(conEnlace ? location.search : "");
    var inicioDesde = valido(q.get("desde")) ? q.get("desde") : ((añoFin - 10) + ultimo.slice(4));
    if (!indice[inicioDesde]) inicioDesde = primero;
    var inicioHasta = valido(q.get("hasta")) ? q.get("hasta") : ultimo;

    function llenar(selMes, selAño, valor) {
      MESES.forEach(function (n, i) { selMes.add(new Option(n.charAt(0).toUpperCase() + n.slice(1), String(i + 1).padStart(2, "0"))); });
      for (var a = añoFin; a >= añoIni; a--) selAño.add(new Option(a, a));
      selMes.value = valor.slice(5); selAño.value = valor.slice(0, 4);
    }
    var dm = $("calc-desde-mes"), da = $("calc-desde-anio"), hm = $("calc-hasta-mes"), ha = $("calc-hasta-anio");
    llenar(dm, da, inicioDesde);
    llenar(hm, ha, inicioHasta);
    var monto = $("calc-monto");
    var montoEnlace = parseInt(q.get("monto"), 10);
    if (montoEnlace > 0 && montoEnlace < 1e13) monto.value = num(montoEnlace, 0);

    function leerMonto() { return parseInt(String(monto.value).replace(/[^\d]/g, ""), 10) || 0; }
    function acotar(m) { return m < primero ? primero : (m > ultimo ? ultimo : m); }
    function calcular() {
      var v = leerMonto();
      var pedidoDesde = da.value + "-" + dm.value, pedidoHasta = ha.value + "-" + hm.value;
      var desde = acotar(pedidoDesde), hasta = acotar(pedidoHasta);
      var factor = indice[hasta] / indice[desde];
      var res = Math.round(v * factor);
      var cambio = (factor - 1) * 100;
      $("calc-resultado").querySelector(".dt-calc-num").textContent = "$" + num(res, 0);
      var txt = "$" + num(v, 0) + " de " + nombreMes(desde) + " equivalen a $" + num(res, 0) + " de " + nombreMes(hasta) + ". ";
      if (desde === hasta) txt = "Elige dos meses distintos para comparar.";
      else if (hasta > desde) txt += "Los precios subieron " + num(cambio, 1) + " % en ese período.";
      else txt += "Los precios eran " + num(Math.abs(cambio), 1) + " % más bajos.";
      var aviso = (pedidoDesde > ultimo || pedidoHasta > ultimo)
        ? " Como aún no hay datos después de " + nombreMes(ultimo) + ", se usó ese mes."
        : (pedidoDesde < primero || pedidoHasta < primero ? " Los datos parten en " + nombreMes(primero) + "." : "");
      $("calc-resultado").querySelector(".dt-calc-texto").textContent = txt + aviso;
      if (conEnlace && history.replaceState) {
        history.replaceState(null, "", location.pathname + "?monto=" + v + "&desde=" + desde + "&hasta=" + hasta);
      }
    }
    monto.addEventListener("input", function () {
      var v = leerMonto();
      var pos = monto.value.length - monto.selectionStart;
      monto.value = v ? num(v, 0) : "";
      monto.setSelectionRange(Math.max(0, monto.value.length - pos), Math.max(0, monto.value.length - pos));
      calcular();
    });
    [dm, da, hm, ha].forEach(function (s) { s.addEventListener("change", calcular); });
    form.addEventListener("submit", function (e) { e.preventDefault(); });
    calcular();

    // Botón "Copiar enlace" (solo en la página de la calculadora)
    var copiar = $("calc-copiar");
    if (copiar) copiar.addEventListener("click", function () {
      var hecho = function () { copiar.textContent = "Enlace copiado ✓"; setTimeout(function () { copiar.textContent = "Copiar enlace al resultado"; }, 2200); };
      if (navigator.clipboard) navigator.clipboard.writeText(location.href).then(hecho, function () {});
      else { prompt("Copia este enlace:", location.href); }
    });
  }

  fetch("datos/economia.json", { credentials: "same-origin" })
    .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then(function (D) { iniciar(D.ipc); })
    .catch(function (e) {
      console.warn("No se pudieron cargar los datos:", e);
      var t = document.querySelector("#calc-resultado .dt-calc-texto");
      if (t) t.textContent = "No se pudieron cargar los datos. Intenta recargar la página.";
    });
})();
