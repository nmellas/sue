/* ==========================================================================
   conversor.js — SUE
   Conversor de pesos chilenos, UF, UTM, UTA y divisas. Lo usan
   conversor-divisas.html y conversor-uf-utm.html; cada página elige el par
   inicial y el orden de la lista con atributos en <body>:
     data-conv-de="USD" data-conv-a="CLP" data-conv-orden="divisas|unidades"
   Lee datos/conversion.json (lo actualiza GitHub Actions cada día con
   scripts/datos-economicos.mjs). La dirección guarda la conversión
   (?monto=&de=&a=&fecha=) para poder compartirla.
   ========================================================================== */
(function () {
  "use strict";

  var form = document.getElementById("conv");
  if (!form) return;

  var MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
  function $(id) { return document.getElementById(id); }
  function num(x, dec) { return x.toLocaleString("es-CL", { minimumFractionDigits: dec, maximumFractionDigits: dec }); }
  function fechaLarga(iso) { return +iso.slice(8, 10) + " de " + MESES[+iso.slice(5, 7) - 1] + " de " + iso.slice(0, 4); }

  var B = document.body;
  var orden = B.getAttribute("data-conv-orden") || "divisas";

  function iniciar(D) {
    var ufs = D.uf || [], utms = D.utm || [];
    var hoy = D.hoy;
    var fechaInput = $("conv-fecha");

    // Último valor con fecha <= f (lista ordenada de [fecha, valor])
    function hasta(lista, f) {
      var v = null;
      for (var i = 0; i < lista.length && lista[i][0] <= f; i++) v = lista[i];
      return v || lista[0] || null;
    }
    function fecha() { return (fechaInput && fechaInput.value) || hoy; }

    var UNIDADES = {
      CLP: { nombre: "Peso chileno", plural: "pesos chilenos", valor: function () { return 1; } },
      UF:  { nombre: "Unidad de Fomento", plural: "UF", valor: function (f) { var x = hasta(ufs, f); return x && x[1]; } },
      UTM: { nombre: "Unidad Tributaria Mensual", plural: "UTM", valor: function (f) { var x = hasta(utms, f.slice(0, 7)); return x && x[1]; } },
      UTA: { nombre: "Unidad Tributaria Anual", plural: "UTA", valor: function (f) { var x = hasta(utms, f.slice(0, 7)); return x && x[1] * 12; } }
    };
    var DIV = D.divisas || {};
    Object.keys(DIV).forEach(function (c) {
      UNIDADES[c] = { nombre: DIV[c].nombre, plural: DIV[c].nombre, divisa: true, valor: function () { return DIV[c].clp; } };
    });

    // Listas desplegables, agrupadas
    var grupos = [
      ["Peso chileno y unidades", ["CLP", "UF", "UTM", "UTA"]],
      ["Divisas", Object.keys(DIV)]
    ];
    if (orden === "divisas") grupos.reverse();
    [$("conv-de"), $("conv-a")].forEach(function (sel) {
      grupos.forEach(function (g) {
        var og = document.createElement("optgroup"); og.label = g[0];
        g[1].forEach(function (c) { og.appendChild(new Option(c + " — " + UNIDADES[c].nombre, c)); });
        sel.appendChild(og);
      });
    });

    // Valores iniciales (del enlace, si viene)
    var q = new URLSearchParams(location.search);
    var de = UNIDADES[q.get("de")] ? q.get("de") : (B.getAttribute("data-conv-de") || "USD");
    var a = UNIDADES[q.get("a")] ? q.get("a") : (B.getAttribute("data-conv-a") || "CLP");
    $("conv-de").value = de; $("conv-a").value = a;
    var monto = $("conv-monto");
    var mq = parseFloat(String(q.get("monto") || "").replace(",", "."));
    if (mq > 0 && mq < 1e15) monto.value = num(mq, mq % 1 ? 2 : 0);
    if (fechaInput) {
      fechaInput.min = ufs.length ? ufs[0][0] : hoy;
      fechaInput.max = ufs.length ? ufs[ufs.length - 1][0] : hoy;
      var fq = q.get("fecha");
      fechaInput.value = /^\d{4}-\d{2}-\d{2}$/.test(fq || "") && fq >= fechaInput.min && fq <= fechaInput.max ? fq : hoy;
    }

    // Lee "1.234,5" o "1234.5"
    function leerMonto() {
      var t = String(monto.value).trim();
      if (/,/.test(t)) t = t.replace(/\./g, "").replace(",", ".");
      else if (/^\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, "");
      return parseFloat(t) || 0;
    }
    function decimales(cod, v) {
      if (cod === "CLP") return v >= 1e6 ? 0 : 2;   // $41.426,11 · $1.033.620
      if (cod === "UF" || cod === "UTM" || cod === "UTA") return v >= 1000 ? 2 : 4;
      return v >= 1 ? 2 : 4;
    }
    // exacto: muestra el monto tal como se escribió (sin agregar ",00")
    function escribir(cod, v, exacto) {
      var a = Math.abs(v), t;
      if (exacto && v % 1 === 0) t = num(v, 0);
      else if (a > 0 && a < 1) t = v.toLocaleString("es-CL", { maximumSignificantDigits: 4 });
      else t = num(v, decimales(cod, a));
      return cod === "CLP" ? "$" + t : t + " " + cod;
    }
    // Para la equivalencia "1 USD = …": más precisión que el resultado
    function tasaTexto(cod, v) {
      var a = Math.abs(v);
      var t = a >= 1 ? num(v, a >= 1000 ? 2 : 4) : v.toLocaleString("es-CL", { maximumSignificantDigits: 4 });
      return cod === "CLP" ? "$" + t : t + " " + cod;
    }

    // Nombre entre paréntesis solo cuando aporta (no para UF, UTM, UTA)
    function etiqueta(cod) { return UNIDADES[cod].plural === cod ? "" : " (" + UNIDADES[cod].plural + ")"; }

    function convertir() {
      var f = fecha(), cDe = $("conv-de").value, cA = $("conv-a").value;
      var vDe = UNIDADES[cDe].valor(f), vA = UNIDADES[cA].valor(f);
      var m = leerMonto();
      var caja = $("conv-resultado");
      if (!vDe || !vA) {
        caja.querySelector(".dt-calc-num").textContent = "—";
        caja.querySelector(".dt-calc-texto").textContent = "No hay datos para esa fecha.";
        return;
      }
      var res = m * vDe / vA;
      caja.querySelector(".dt-calc-num").textContent = escribir(cA, res);
      caja.querySelector(".dt-calc-texto").textContent =
        escribir(cDe, m, true) + etiqueta(cDe) + " equivalen a " + escribir(cA, res) + etiqueta(cA) + ".";
      var tasa = vDe / vA;
      // Las divisas usan el último valor publicado; UF y UTM, el de la fecha elegida
      var conDivisa = UNIDADES[cDe].divisa || UNIDADES[cA].divisa;
      var cuando = !conDivisa ? "Valores al " + fechaLarga(f)
        : "Divisas al último valor publicado" + (D.dolar ? " (dólar observado del " + fechaLarga(D.dolar.fecha) + ")" : "");
      $("conv-tasa").textContent = "1 " + cDe + " = " + tasaTexto(cA, tasa) + " · 1 " + cA + " = " + tasaTexto(cDe, 1 / tasa) + " · " + cuando + ".";
      if (history.replaceState) {
        history.replaceState(null, "", location.pathname + "?monto=" + m + "&de=" + cDe + "&a=" + cA + (fechaInput && f !== hoy ? "&fecha=" + f : ""));
      }
    }

    monto.addEventListener("input", function () {
      // Formatea con puntos de miles mientras se escribe (sin tocar los decimales)
      var t = monto.value.replace(/[^\d,]/g, "");
      var partes = t.split(",");
      var entero = partes[0].replace(/^0+(?=\d)/, "");
      var conMiles = entero.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
      var nuevo = conMiles + (partes.length > 1 ? "," + partes.slice(1).join("").slice(0, 4) : "");
      var pos = monto.value.length - monto.selectionStart;
      monto.value = nuevo;
      monto.setSelectionRange(Math.max(0, nuevo.length - pos), Math.max(0, nuevo.length - pos));
      convertir();
    });
    ["conv-de", "conv-a"].forEach(function (id) { $(id).addEventListener("change", convertir); });
    if (fechaInput) fechaInput.addEventListener("change", convertir);
    $("conv-swap").addEventListener("click", function () {
      var t = $("conv-de").value; $("conv-de").value = $("conv-a").value; $("conv-a").value = t; convertir();
    });
    form.addEventListener("submit", function (e) { e.preventDefault(); });
    convertir();

    // Valores de hoy en el encabezado (el script diario ya los escribe en el
    // HTML para Google; aquí se actualizan por si el archivo es más nuevo)
    var ufHoy = hasta(ufs, hoy), utmHoy = hasta(utms, hoy.slice(0, 7));
    var hoyTxt = {
      USD: DIV.USD && "$" + num(DIV.USD.clp, 2), EUR: DIV.EUR && "$" + num(DIV.EUR.clp, 2),
      UF: ufHoy && "$" + num(ufHoy[1], 2), UTM: utmHoy && "$" + num(utmHoy[1], 0), UTA: utmHoy && "$" + num(utmHoy[1] * 12, 0),
      "UF-FECHA": ufHoy && fechaLarga(ufHoy[0]),
      "UTM-MES": utmHoy && MESES[+utmHoy[0].slice(5, 7) - 1] + " de " + utmHoy[0].slice(0, 4),
      FECHA: D.dolar && fechaLarga(D.dolar.fecha)
    };
    [].forEach.call(document.querySelectorAll("[data-hoy]"), function (el) {
      var t = hoyTxt[el.getAttribute("data-hoy")];
      if (t) el.textContent = t;
    });

    var copiar = $("calc-copiar");
    if (copiar) copiar.addEventListener("click", function () {
      var hecho = function () { copiar.textContent = "Enlace copiado ✓"; setTimeout(function () { copiar.textContent = "Copiar enlace al resultado"; }, 2200); };
      if (navigator.clipboard) navigator.clipboard.writeText(location.href).then(hecho, function () {});
      else prompt("Copia este enlace:", location.href);
    });
  }

  fetch("datos/conversion.json", { credentials: "same-origin" })
    .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then(iniciar)
    .catch(function (e) {
      console.warn("No se pudieron cargar los datos:", e);
      var t = document.querySelector("#conv-resultado .dt-calc-texto");
      if (t) t.textContent = "No se pudieron cargar los datos. Intenta recargar la página.";
    });
})();
