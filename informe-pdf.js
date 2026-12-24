"use strict";
// Genera el PDF de una inspección o de un hallazgo suelto, en el mismo equipo y sin internet.
// Usa jsPDF (jspdf.umd.min.js), que se carga recién la primera vez que se necesita.

let cargaJsPdf = null;
function cargarJsPdf() {
  cargaJsPdf ||= new Promise((ok, mal) => {
    const s = document.createElement("script");
    s.src = "jspdf.umd.min.js";
    s.onload = () => ok(window.jspdf.jsPDF);
    s.onerror = () => { cargaJsPdf = null; mal(new Error("No se pudo cargar el generador de PDF")); };
    document.head.append(s);
  });
  return cargaJsPdf;
}

// La tipografía del PDF no trae emojis ni comillas tipográficas
const paraPdf = t => String(t ?? "").replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/[\u2013\u2014]/g, "-")
  .replace(/\u2026/g, "...").replace(/[^\n\x20-\x7e\xa0-\xff]/g, "");

// i: inspección o null. hs: hallazgos. foto(id): entrega la imagen como data URL o null.
async function crearPdf({ empresa, i, hs, foto }) {
  const JsPDF = await cargarJsPdf();
  const d = new JsPDF({ unit: "mm", format: "a4", compress: true });
  const X = 15, W = 180, FIN = 280, AZUL = "#0064d9", TINTA = "#131e29", GRIS = "#556b82";
  const COLOR = { n4: "#d20a0a", n3: "#f07800", n2: "#ffd500", n1: "#256f3a" };
  let y = 16;
  const salto = alto => { if (y + alto > FIN) { d.addPage(); y = 18; } };
  const letra = (t, neg, color) => { d.setFontSize(t); d.setFont("helvetica", neg ? "bold" : "normal"); d.setTextColor(color || TINTA); };
  const lineas = (t, ancho) => d.splitTextToSize(paraPdf(t), ancho);
  // Escribe un párrafo y baja el cursor
  const parrafo = (t, { x = X, ancho = W, tam = 10, neg, color } = {}) => {
    for (const l of (letra(tam, neg, color), lineas(t, ancho))) { salto(tam * .5); letra(tam, neg, color); d.text(l, x, y); y += tam * .46; }
  };
  const titulo = t => { salto(26); y += 5; parrafo(t, { tam: 13, neg: true }); y += 1.5; };
  const dato = (t, v, x = X, ancho = W) => {
    letra(10); const ls = lineas(v || "-", ancho - 32); salto(ls.length * 4.6);
    letra(10, false, GRIS); d.text(paraPdf(t), x, y); letra(10); d.text(ls, x + 32, y); y += ls.length * 4.6 + .8;
  };
  const imagen = (src, x, yy, w, h) => {
    const p = d.getImageProperties(src), f = Math.min(w / p.width, h / p.height);
    d.addImage(src, p.fileType, x, yy, p.width * f, p.height * f, undefined, "FAST");
    return p.width * f;
  };
  const leer = async id => { try { return id ? await foto(id) : null; } catch { return null; } };

  /* Encabezado */
  if (empresa.logo) { try { imagen(empresa.logo, X + W - 38, 10, 38, 17); } catch { /* logo no compatible */ } }
  parrafo(i ? i.checklistNombre : "Alerta de seguridad", { tam: 17, neg: true, ancho: 138 }); y += 1;
  parrafo([empresa.nombre, empresa.planta].filter(Boolean).join(", "), { color: GRIS, ancho: 138 });
  y = Math.max(y, 29);
  d.setDrawColor(AZUL); d.setLineWidth(.8); d.line(X, y, X + W, y); y += 8;

  if (i) {
    const c = cuenta(i);
    dato("Folio", i.folio); dato("Área", i.areaNombre); dato("Fecha", `${diaHora(i.fecha)}, cerrada ${diaHora(i.cerradaEl)}`); dato("Inspector", i.inspectorNombre);
    dato("Cumplimiento", `${c.pct ?? "-"}% (${c.c} cumple, ${c.nc} no cumple, ${c.na} no aplica)`);
  }

  /* Alertas primero, de mayor a menor riesgo */
  const orden = hs.slice().sort((a, b) => b.prob * b.cons - a.prob * a.cons);
  if (orden.length) titulo(i ? `Hallazgos detectados: ${orden.length}` : "Hallazgo");
  else if (i) { y += 3; parrafo("Sin hallazgos.", { neg: true, color: COLOR.n1 }); }
  for (const h of orden) {
    letra(11, true);
    salto(30 + lineas(h.descripcion, W).length * 5);
    const et = paraPdf(NIVELES[h.nivel].t); letra(9, true);
    const w = d.getTextWidth(et) + 6;
    d.setFillColor(COLOR[h.nivel]); d.roundedRect(X, y - 4, w, 6, 1, 1, "F");
    d.setTextColor(h.nivel === "n2" || h.nivel === "n3" ? TINTA : "#ffffff"); d.text(et, X + 3, y);
    letra(9, false, GRIS); d.text(`${h.folio}   ${ESTADOS[h.estado]}`, X + w + 3, y); y += 7;
    parrafo(h.descripcion, { tam: 11, neg: true }); y += 1;
    if (!i) { dato("Área", h.areaNombre); dato("Reportó", `${h.creadoPorNombre}, ${diaHora(h.fecha)}`); }
    if (h.item) dato("Punto", h.item);
    dato("Medida", h.medida || "Sin definir"); dato("Responsable", h.responsable || "Sin asignar"); dato("Plazo", dia(h.plazo));
    if (h.correccion) dato("Corrección", `${h.correccion.nota} (${h.correccion.por}, ${diaHora(h.correccion.fecha)})`);
    const fotos = [...(h.fotos || []), ...(h.correccion?.fotos || [])];
    let col = 0, faltan = 0;
    for (const id of fotos) {
      const f = await leer(id);
      if (!f) { faltan++; continue; }
      if (col === 0) salto(46);
      try { imagen(f, X + col * 61, y, 58, 43); col++; } catch { faltan++; }
      if (col === 3) { col = 0; y += 46; }
    }
    if (col) y += 46;
    if (faltan) parrafo(`${faltan} ${faltan === 1 ? "foto no disponible" : "fotos no disponibles"} sin conexión.`, { color: GRIS, tam: 9 });
    d.setDrawColor("#d9d9d9"); d.setLineWidth(.2); d.line(X, y, X + W, y); y += 7;
  }

  if (i) {
    titulo("Puntos revisados");
    const T = { C: "Cumple", NC: "No cumple", NA: "No aplica" };
    i.items.forEach((it, k) => {
      const r = i.respuestas[it.id]?.r; letra(10); const ls = lineas(`${k + 1}. ${it.t}`, W - 32);
      salto(ls.length * 4.6 + 3); letra(10); d.text(ls, X, y);
      letra(10, r === "NC", r === "NC" ? COLOR.n4 : r === "C" ? COLOR.n1 : GRIS); d.text(T[r] || "", X + W, y, { align: "right" });
      y += ls.length * 4.6; d.setDrawColor("#e5e5e5"); d.setLineWidth(.2); d.line(X, y - 1.8, X + W, y - 1.8); y += 2.6;
    });
    if (i.observaciones) { titulo("Observaciones"); parrafo(i.observaciones); }
    salto(46); y += 8;
    const firmas = [[i.firmaInspector, i.inspectorNombre, "Inspector"], [i.firmaReceptor, i.receptor, "Responsable del área"]];
    for (const [k, [id, nombre, rol]] of firmas.entries()) {
      const x = X + k * 95, f = await leer(id);
      if (f) { try { imagen(f, x, y, 80, 20); } catch { /* firma no legible */ } }
      d.setDrawColor(TINTA); d.setLineWidth(.3); d.line(x, y + 22, x + 85, y + 22);
      letra(10, true); d.text(lineas(nombre || "Sin firma", 85)[0], x, y + 27); letra(9, false, GRIS); d.text(rol, x, y + 31.5);
    }
  }

  const n = d.getNumberOfPages(), pie = paraPdf(`${i ? i.folio : hs[0].folio}. Generado el ${diaHora(ahora())}`);
  for (let p = 1; p <= n; p++) { d.setPage(p); letra(8, false, GRIS); d.text(pie, X, 290); d.text(`Página ${p} de ${n}`, X + W, 290, { align: "right" }); }
  return d.output("blob");
}
