/* ==========================================================================
   grafico-hero.js — Gráfico económico del inicio (cambia en cada visita)
   --------------------------------------------------------------------------
   El HTML ya trae el gráfico de oferta y demanda. Este script lo reemplaza,
   al cargar la página, por otro gráfico con esta probabilidad:

       Oferta y demanda ............ 80 %
       Curva de Phillips ........... 5 %
       Frontera de producción ...... 5 %
       Curva de Lorenz ............. 5 %
       Elección del consumidor ..... 5 %

   Para ver uno en particular: index.html?grafico=phillips
   (oferta · phillips · fpp · lorenz · consumidor)

   Para cambiar las probabilidades, edita la lista PESOS (deben sumar 1).
   ========================================================================== */
(function () {
  "use strict";

  var PESOS = [["oferta", 0.80], ["phillips", 0.05], ["fpp", 0.05], ["lorenz", 0.05], ["consumidor", 0.05]];

  function elegirId(r) {
    var acum = 0;
    for (var i = 0; i < PESOS.length; i++) { acum += PESOS[i][1]; if (r < acum) return PESOS[i][0]; }
    return "oferta";
  }
  if (typeof document === "undefined") { if (typeof module !== "undefined") module.exports = { elegirId: elegirId, PESOS: PESOS }; return; }

  /* ---------- Piezas comunes (mismo estilo del gráfico de oferta y demanda) ----------
     Estilo de los logos de "Quiénes somos": un solo color, formas macizas y
     cortes transparentes. Los cortes son una máscara: todo lo que va en
     "cortes" se dibuja en negro y abre un espacio en el área rellena. */
  var TINTA = "#111111", PAPEL = "#FFFAF2";
  function txt(x, y, t, extra, color) { return '<text x="' + x + '" y="' + y + '" font-family="Montserrat" font-weight="600" font-size="12" fill="' + (color || TINTA) + '"' + (extra || "") + ">" + t + "</text>"; }
  function letra(x, y, t, color) { return '<text x="' + x + '" y="' + y + '" font-family="Fraunces" font-weight="600" font-size="20" fill="' + (color || TINTA) + '">' + t + "</text>"; }
  function f(n) { return n.toFixed(1); }
  function punto(x, y) { return '<circle cx="' + f(x) + '" cy="' + f(y) + '" r="8" fill="' + TINTA + '"/>'; }
  function hoyo(x, y, r) { return '<circle cx="' + f(x) + '" cy="' + f(y) + '" r="' + (r || 13) + '" fill="#000"/>'; }
  function curva(d) { // pathLength=420 hace que la animación de trazado funcione con cualquier largo
    return '<path class="curve" pathLength="420" d="' + d + '" fill="none" stroke="' + TINTA + '" stroke-width="7" stroke-linejoin="round"/>';
  }
  function corte(d, ancho) { return '<path d="' + d + '" fill="none" stroke="#000" stroke-width="' + (ancho || 17) + '" stroke-linejoin="round"/>'; }
  function trazo(d) { return '<path d="' + d + '" fill="none" stroke="' + TINTA + '" stroke-width="3" stroke-dasharray="9 6"/>'; }
  function area(d) { return '<path d="' + d + '" fill="' + TINTA + '" mask="url(#hgCortes)"/>'; }
  function poli(pts) { return pts.map(function (p, i) { return (i ? "L" : "M") + f(p[0]) + " " + f(p[1]); }).join(" "); }
  // o = { titulo, ejeY, ejeX, cortes (en el área), hoyos (en las curvas), areas, curvas, encima }
  function marco(o) {
    var blanco = '<rect width="380" height="300" fill="#fff"/>';
    return '<svg viewBox="0 0 380 300" xmlns="http://www.w3.org/2000/svg" role="img" aria-labelledby="chartTitle"><title id="chartTitle">' + o.titulo + "</title>" +
      '<defs><mask id="hgCortes" maskUnits="userSpaceOnUse" x="0" y="0" width="380" height="300">' + blanco + corte("M 40 20 V 260 H 360", 15) + o.cortes + (o.hoyos || "") + "</mask>" +
      '<mask id="hgHoyos" maskUnits="userSpaceOnUse" x="0" y="0" width="380" height="300">' + blanco + (o.hoyos || "") + "</mask></defs>" +
      area(o.areas) + '<g mask="url(#hgHoyos)">' + o.curvas + "</g>" +
      '<path d="M 40 20 V 260 H 360" fill="none" stroke="' + TINTA + '" stroke-width="5"/>' +
      txt(37, 12, o.ejeY) + txt(360, 281, o.ejeX, ' text-anchor="end"') + o.encima + "</svg>";
  }

  /* ---------- 1) Curva de Phillips ---------- */
  function phillips() {
    var v = function (u) { return 0.05 + 0.062 / (u - 0.08); };           // inflación (0–1) según desempleo (0–1)
    var X = function (u) { return 40 + 320 * u; }, Y = function (vv) { return 260 - 240 * vv; };
    var pts = []; for (var u = 0.15; u <= 0.951; u += 0.02) pts.push([X(u), Y(v(u))]);
    var ex = X(0.5), ey = Y(v(0.5)), d = poli(pts), lp = "M " + ex + " 20 V 260";
    return marco({ titulo: "Curva de Phillips: relación entre inflación y desempleo, con el desempleo natural de largo plazo", ejeY: "Inflación", ejeX: "Desempleo",
      areas: d + " L" + f(X(0.95)) + " 260 L40 260 L40 " + f(pts[0][1]) + " Z",
      cortes: corte(d) + corte(lp, 15) + corte("M 40 " + f(ey) + " H " + ex, 4), hoyos: hoyo(ex, ey),
      curvas: curva(d) + '<path d="' + lp + '" fill="none" stroke="' + TINTA + '" stroke-width="5"/>',
      encima: punto(ex, ey) + letra(ex + 14, ey - 13, "E") + txt(112, 84, "Corto plazo") + txt(ex + 11, 32, "Largo plazo") + txt(ex, 281, "u*", ' text-anchor="middle"') });
  }

  /* ---------- 2) Frontera de posibilidades de producción ---------- */
  function fpp() {
    var th = 48 * Math.PI / 180, ex = 40 + 290 * Math.cos(th), ey = 260 - 210 * Math.sin(th);
    var d = "M 40 50 A 290 210 0 0 1 330 260";
    return marco({ titulo: "Frontera de posibilidades de producción, con un punto eficiente, uno ineficiente y su desplazamiento por crecimiento", ejeY: "Bien A", ejeX: "Bien B",
      areas: d + " L40 260 Z", cortes: corte(d) + hoyo(120, 190, 8), hoyos: hoyo(ex, ey),
      curvas: trazo("M 40 22 A 318 238 0 0 1 358 260") + curva(d),
      encima: punto(ex, ey) + txt(ex - 18, ey + 22, "Eficiente", ' text-anchor="end"', PAPEL) + txt(136, 194, "Ineficiente", "", PAPEL) + txt(268, 58, "Crecimiento") });
  }

  /* ---------- 3) Curva de Lorenz ---------- */
  function lorenz() {
    var pts = []; for (var t = 0; t <= 1.0001; t += 0.025) pts.push([40 + 320 * t, 260 - 240 * Math.pow(t, 2.3)]);
    var d = poli(pts), recta = "M 40 260 L 360 20";
    return marco({ titulo: "Curva de Lorenz: desigualdad del ingreso frente a la línea de igualdad perfecta", ejeY: "% del ingreso", ejeX: "% de la población",
      areas: d + " Z", cortes: corte(d) + corte(recta, 15), curvas: '<path d="' + recta + '" stroke="' + TINTA + '" stroke-width="5"/>' + curva(d),
      encima: letra(210, 164, "A", PAPEL) + letra(300, 222, "B") +
        txt(140, 170, "Igualdad perfecta", ' text-anchor="middle" transform="rotate(-36.87 140 170)"') + txt(58, 46, "Gini = A / (A + B)") });
  }

  /* ---------- 4) Elección del consumidor ---------- */
  function consumidor() {
    var X = function (u) { return 40 + u; }, Y = function (vv) { return 260 - vv; };
    var ind = function (K, u0, u1) { var p = []; for (var u = u0; u <= u1; u += 6) p.push([X(u), Y(K / u)]); p.push([X(u1), Y(K / u1)]); return p; };
    var ex = X(140), ey = Y(100), d = poli(ind(14000, 62, 280)), recta = "M 40 60 L 320 260";
    return marco({ titulo: "Elección del consumidor: restricción presupuestaria y curva de indiferencia tangentes en el punto óptimo", ejeY: "Bien Y", ejeX: "Bien X",
      areas: recta + " L40 260 Z", cortes: corte(d) + corte(recta, 15) + corte("M 40 " + ey + " H " + ex + " V 260", 4), hoyos: hoyo(ex, ey),
      curvas: trazo(poli(ind(22000, 105, 290))) + '<path d="' + recta + '" stroke="' + TINTA + '" stroke-width="5"/>' + curva(d),
      encima: punto(ex, ey) + letra(ex + 10, ey - 14, "E") + txt(120, 34, "Indiferencia") + txt(56, 215, "Presupuesto", "", PAPEL) + txt(262, 140, "Inalcanzable") });
  }

  var GRAFICOS = {
    oferta: null, // ya está en el HTML
    phillips: { cap: "FIG. 02 — CURVA DE PHILLIPS", svg: phillips },
    fpp: { cap: "FIG. 03 — FRONTERA DE PRODUCCIÓN", svg: fpp },
    lorenz: { cap: "FIG. 04 — CURVA DE LORENZ", svg: lorenz },
    consumidor: { cap: "FIG. 05 — ELECCIÓN DEL CONSUMIDOR", svg: consumidor }
  };

  /* ---------- Selección y reemplazo ---------- */
  var cont = document.getElementById("hero-grafico");
  if (!cont) return;
  var forzado = (location.search.match(/[?&]grafico=([a-z]+)/) || [])[1];
  var id = (forzado && GRAFICOS.hasOwnProperty(forzado)) ? forzado : elegirId(Math.random());
  var g = GRAFICOS[id];
  if (!g) return; // oferta y demanda: se deja el HTML tal cual

  var tmp = document.createElement("div");
  tmp.innerHTML = g.svg();
  var viejo = cont.querySelector("svg");
  if (viejo && tmp.firstElementChild) cont.replaceChild(tmp.firstElementChild, viejo);
  var cap = document.getElementById("hero-grafico-cap");
  if (cap) cap.textContent = g.cap;
})();
