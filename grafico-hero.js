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
     Un solo color, como los logos de "Quiénes somos", con trazo fino: el área
     clave va maciza y las demás con una trama de líneas. Los cortes son una máscara: todo lo que va en
     "cortes" se dibuja en negro y abre un espacio en el área rellena. */
  var TINTA = "#111111", PAPEL = "#FFFAF2";
  function txt(x, y, t, extra, color) { return '<text x="' + x + '" y="' + y + '" font-family="Montserrat" font-weight="500" font-size="11.5" fill="' + (color || TINTA) + '"' + (extra || "") + ">" + t + "</text>"; }
  function letra(x, y, t, color) { return '<text x="' + x + '" y="' + y + '" font-family="Fraunces" font-weight="500" font-size="18" fill="' + (color || TINTA) + '">' + t + "</text>"; }
  function f(n) { return n.toFixed(1); }
  function punto(x, y) { return '<circle cx="' + f(x) + '" cy="' + f(y) + '" r="4.5" fill="' + TINTA + '"/>'; }
  function hoyo(x, y, r) { return '<circle cx="' + f(x) + '" cy="' + f(y) + '" r="' + (r || 9) + '" fill="#000"/>'; }
  function curva(d) { // pathLength=420 hace que la animación de trazado funcione con cualquier largo
    return '<path class="curve" pathLength="420" d="' + d + '" fill="none" stroke="' + TINTA + '" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>';
  }
  function corte(d, ancho) { return '<path d="' + d + '" fill="none" stroke="#000" stroke-width="' + (ancho || 10) + '" stroke-linejoin="round"/>'; }
  function trazo(d) { return '<path d="' + d + '" fill="none" stroke="' + TINTA + '" stroke-width="1.25" stroke-dasharray="5 4"/>'; }
  function area(d, trama) { return '<path d="' + d + '" fill="' + (trama ? "url(#hgTrama)" : TINTA) + '" mask="url(#hgCortes)"/>'; }
  function fina(d) { return '<path d="' + d + '" fill="none" stroke="' + TINTA + '" stroke-width="1.5"/>'; }
  function despeje(x, y, w) { return '<rect x="' + f(x) + '" y="' + f(y) + '" width="' + w + '" height="18" fill="#000"/>'; } // hueco en la trama para una etiqueta
  function poli(pts) { return pts.map(function (p, i) { return (i ? "L" : "M") + f(p[0]) + " " + f(p[1]); }).join(" "); }
  // o = { titulo, ejeY, ejeX, cortes (en el área), hoyos (en las curvas), areas, curvas, encima }
  function marco(o) {
    var blanco = '<rect width="380" height="300" fill="#fff"/>';
    return '<svg viewBox="0 0 380 300" xmlns="http://www.w3.org/2000/svg" role="img" aria-labelledby="chartTitle"><title id="chartTitle">' + o.titulo + "</title>" +
      '<defs><pattern id="hgTrama" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><path d="M 0 0 V 5" stroke="' + TINTA + '" stroke-width="1.5"/></pattern><mask id="hgCortes" maskUnits="userSpaceOnUse" x="0" y="0" width="380" height="300">' + blanco + corte("M 40 20 V 260 H 360", 9) + o.cortes + (o.hoyos || "") + "</mask>" +
      '<mask id="hgHoyos" maskUnits="userSpaceOnUse" x="0" y="0" width="380" height="300">' + blanco + (o.hoyos || "") + "</mask></defs>" +
      o.areas + '<g mask="url(#hgHoyos)">' + o.curvas + "</g>" +
      '<path d="M 40 20 V 260 H 360" fill="none" stroke="' + TINTA + '" stroke-width="1.5"/>' +
      txt(39, 12, o.ejeY) + txt(360, 281, o.ejeX, ' text-anchor="end"') + o.encima + "</svg>";
  }

  /* ---------- 1) Curva de Phillips ---------- */
  function phillips() {
    var v = function (u) { return 0.05 + 0.062 / (u - 0.08); };           // inflación (0–1) según desempleo (0–1)
    var X = function (u) { return 40 + 320 * u; }, Y = function (vv) { return 260 - 240 * vv; };
    var pts = []; for (var u = 0.15; u <= 0.951; u += 0.02) pts.push([X(u), Y(v(u))]);
    var ex = X(0.5), ey = Y(v(0.5)), d = poli(pts), lp = "M " + ex + " 20 V 260";
    return marco({ titulo: "Curva de Phillips: relación entre inflación y desempleo, con el desempleo natural de largo plazo", ejeY: "Inflación", ejeX: "Desempleo",
      areas: area("M 40 " + f(ey) + " H " + ex + " V 260 H 40 Z") + area(d + " L" + f(X(0.95)) + " 260 L" + ex + " 260 L" + ex + " " + f(ey) + " L40 " + f(ey) + " L40 " + f(pts[0][1]) + " Z", true),
      cortes: corte(d) + corte(lp, 9) + corte("M 40 " + f(ey) + " H " + ex, 5), hoyos: hoyo(ex, ey),
      curvas: curva(d) + fina(lp),
      encima: punto(ex, ey) + letra(ex + 10, ey - 10, "E") + txt(106, 84, "Corto plazo") + txt(ex + 9, 30, "Largo plazo") + txt(ex, 281, "u*", ' text-anchor="middle"') });
  }

  /* ---------- 2) Frontera de posibilidades de producción ---------- */
  function fpp() {
    var th = 48 * Math.PI / 180, ex = 40 + 290 * Math.cos(th), ey = 260 - 210 * Math.sin(th);
    var d = "M 40 50 A 290 210 0 0 1 330 260";
    return marco({ titulo: "Frontera de posibilidades de producción, con un punto eficiente, uno ineficiente y su desplazamiento por crecimiento", ejeY: "Bien A", ejeX: "Bien B",
      areas: area("M 40 22 A 318 238 0 0 1 358 260 L 330 260 A 290 210 0 0 0 40 50 Z") + area(d + " L40 260 Z", true),
      cortes: corte(d) + hoyo(112, 190, 9) + despeje(122, 181, 72) + despeje(ex - 78, ey + 10, 62), hoyos: hoyo(ex, ey),
      curvas: curva(d),
      encima: punto(ex, ey) + txt(ex - 20, ey + 23, "Eficiente", ' text-anchor="end"') + punto(112, 190) + txt(124, 194, "Ineficiente") + txt(262, 54, "Crecimiento") });
  }

  /* ---------- 3) Curva de Lorenz ---------- */
  function lorenz() {
    var pts = []; for (var t = 0; t <= 1.0001; t += 0.025) pts.push([40 + 320 * t, 260 - 240 * Math.pow(t, 2.3)]);
    var d = poli(pts), recta = "M 40 260 L 360 20";
    return marco({ titulo: "Curva de Lorenz: desigualdad del ingreso frente a la línea de igualdad perfecta", ejeY: "% del ingreso", ejeX: "% de la población",
      areas: area(d + " Z") + area(d + " L360 260 Z", true), cortes: corte(d) + corte(recta, 9) + hoyo(305, 215, 15), curvas: fina(recta) + curva(d),
      encima: letra(210, 164, "A", PAPEL) + letra(299, 221, "B") +
        txt(140, 170, "Igualdad perfecta", ' text-anchor="middle" transform="rotate(-36.87 140 170)"') + txt(58, 46, "Gini = A / (A + B)") });
  }

  /* ---------- 4) Elección del consumidor ---------- */
  function consumidor() {
    var X = function (u) { return 40 + u; }, Y = function (vv) { return 260 - vv; };
    var ind = function (K, u0, u1) { var p = []; for (var u = u0; u <= u1; u += 6) p.push([X(u), Y(K / u)]); p.push([X(u1), Y(K / u1)]); return p; };
    var ex = X(140), ey = Y(100), d = poli(ind(14000, 62, 280)), recta = "M 40 60 L 320 260";
    return marco({ titulo: "Elección del consumidor: restricción presupuestaria y curva de indiferencia tangentes en el punto óptimo", ejeY: "Bien Y", ejeX: "Bien X",
      areas: area("M 40 " + ey + " H " + ex + " V 260 H 40 Z") + area("M 40 60 L " + ex + " " + ey + " H 40 Z M " + ex + " " + ey + " L 320 260 H " + ex + " Z", true),
      cortes: corte(d) + corte(recta, 9) + corte("M 40 " + ey + " H " + ex + " V 260", 5), hoyos: hoyo(ex, ey),
      curvas: trazo(poli(ind(22000, 105, 290))) + fina(recta) + curva(d),
      encima: punto(ex, ey) + letra(ex + 10, ey - 14, "E") + txt(120, 34, "Indiferencia") + txt(56, 215, "Elección óptima", "", PAPEL) + txt(296, 236, "Presupuesto") + txt(262, 140, "Inalcanzable") });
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
