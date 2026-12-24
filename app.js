"use strict";
/* Inspecciones Packing. Secciones: utilidades, estado, navegación, pantallas,
   formularios, acciones, informe, arranque. */

/* ---------- Utilidades ---------- */
const $ = s => document.querySelector(s);
const e = v => String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const dos = n => String(n).padStart(2, "0");
const iso = (d = new Date()) => `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}`;
const masDias = (n, base = new Date()) => { const d = new Date(base); d.setDate(d.getDate() + n); return iso(d); };
const dia = s => s ? s.slice(0, 10).split("-").reverse().join("-") : "";
const ahora = () => { const d = new Date(); return `${iso(d)}T${dos(d.getHours())}:${dos(d.getMinutes())}`; };
const diaHora = s => s ? `${dia(s)} ${s.slice(11, 16)}` : "";
const diasEntre = (a, b) => Math.round((new Date(b.slice(0, 10) + "T12:00") - new Date(a.slice(0, 10) + "T12:00")) / 864e5);
const folio = p => `${p}-${iso().slice(2).replace(/-/g, "")}-${nuevoId().slice(0, 4).toUpperCase()}`;
const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;
const ICO = {
  volver: '<path d="M15 5l-7 7 7 7"/>', inicio: '<path d="M4 11l8-7 8 7v9H4z"/>',
  inspecciones: '<path d="M6 4h12v17H6zM9 4V2.5h6V4M9 11l2 2 4-4M9 17h6"/>', hallazgos: '<path d="M12 4l9 16H3zM12 10v5M12 17.5v.1"/>',
  indicadores: '<path d="M4 20h16M7 20v-7M12 20V6M17 20v-10"/>', mas: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  sube: '<path d="M12 19V5M6 11l6-6 6 6"/>', baja: '<path d="M12 5v14M6 13l6 6 6-6"/>', quita: '<path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13"/>',
};
const ico = n => `<svg viewBox="0 0 24 24" aria-hidden="true">${ICO[n]}</svg>`;

/* Riesgo = probabilidad x consecuencia, escala 1, 2, 4 */
const PROB = { 1: "Baja", 2: "Media", 4: "Alta" };
const CONS = { 1: "Leve", 2: "Dañino", 4: "Grave" };
const NIVELES = {
  n4: { t: "Intolerable", plazo: 0, x: "Detener la tarea y corregir de inmediato" },
  n3: { t: "Importante", plazo: 3, x: "Corregir antes de seguir con la tarea" },
  n2: { t: "Moderado", plazo: 15, x: "Programar la corrección" },
  n1: { t: "Tolerable", plazo: 30, x: "Mantener control y mejorar" },
};
const nivelDe = (p, c) => { const v = p * c; return v >= 16 ? "n4" : v >= 8 ? "n3" : v >= 4 ? "n2" : "n1"; };
const ROLES = { admin: "Administrador", prevencionista: "Prevencionista", supervisor: "Supervisor", gerente: "Gerente" };
// Permisos que el administrador puede dar o quitar a cada rol. Si agregas uno, agrégalo también en firestore.rules.
const PERMISOS = {
  inspeccionar: ["Realizar inspecciones", "Llenar checklists, firmar y cerrar"],
  reportar: ["Reportar hallazgos", "Sin necesidad de hacer una inspección"],
  corregir: ["Informar correcciones", "Avisar que un hallazgo quedó corregido"],
  verificar: ["Verificar y editar hallazgos", "Cerrar, rechazar o cambiar plazos y responsables"],
  enviar: ["Enviar informes y alertas", "Generar el PDF y compartirlo"],
  exportar: ["Exportar a Excel", "Descargar los datos desde Panel"],
  checklists: ["Editar checklists", "Crear, cambiar o eliminar puntos"],
  areas: ["Editar áreas", "Crear o desactivar sectores de la planta"],
  eliminar: ["Eliminar registros", "Borrar inspecciones y hallazgos"],
};
const PERMISOS_BASE = {
  prevencionista: ["inspeccionar", "reportar", "corregir", "verificar", "enviar", "exportar", "checklists", "areas"],
  supervisor: ["inspeccionar", "reportar", "corregir", "enviar"],
  gerente: ["enviar", "exportar"],
};
const ESTADOS = { abierto: "Abierto", corregido: "Por verificar", cerrado: "Cerrado" };

/* ---------- Estado ---------- */
let alm;
const S = {
  yo: null, cuenta: undefined, sinPerfil: false, empresa: {},
  areas: [], checklists: [], users: [], inspecciones: [], hallazgos: [],
  pila: [{ v: "inicio" }], filtro: { h: "abierto", area: "", q: "", dias: 90 },
  permisos: PERMISOS_BASE, alertas: {}, rolP: "prevencionista", ck: null,
  confirmado: {}, baseCargada: false, separado: false, separadoCk: false,
  insp: null, marcarFaltas: false, sucio: false,
};
// El administrador siempre puede todo; usuarios, permisos y empresa son solo suyos
const puede = p => !!S.yo && (S.yo.rol === "admin" || (S.permisos[S.yo.rol] || []).includes(p));
const ruta = () => S.pila[S.pila.length - 1];
const activos = l => l.filter(x => x.activo !== false);
const por = (l, id) => l.find(x => x.id === id);
const packingDe = id => por(S.areas, id)?.packing || "";
// El filtro puede ser un área o un packing completo ("p:Cerezas")
const pasaArea = (x, f) => !f || (f.startsWith("p:") ? packingDe(x.areaId) === f.slice(2) : x.areaId === f);
const vencido = h => h.estado === "abierto" && h.plazo < iso();
const quien = () => ({ uid: S.yo.uid, nombre: S.yo.nombre });
const evento = (t, nota) => ({ fecha: ahora(), por: S.yo.nombre, t, nota: nota || "", dispositivo: idDispositivo });
const cuenta = i => {
  const r = Object.values(i.respuestas || {});
  const c = r.filter(x => x.r === "C").length, nc = r.filter(x => x.r === "NC").length;
  return { c, nc, na: r.filter(x => x.r === "NA").length, hechas: r.filter(x => x.r).length, pct: c + nc ? Math.round(100 * c / (c + nc)) : null };
};

let tAviso;
function aviso(t) { const a = $("#aviso"); a.textContent = t; a.classList.add("on"); clearTimeout(tAviso); tAviso = setTimeout(() => a.classList.remove("on"), 3600); }
function alError(err) {
  console.error(err);
  const c = err?.code || "";
  if (c.includes("permission")) aviso("No tienes permiso para esa acción. Revisa tu rol o las reglas de Firestore.");
  else if (c.includes("resource-exhausted")) aviso("Se alcanzó la cuota diaria de Firebase. Los datos se subirán cuando se libere.");
  else aviso("No se pudo guardar: " + (err?.message || err));
}

/* ---------- Navegación ---------- */
const PESTANAS = [["inicio", "Inicio"], ["inspecciones", "Inspección"], ["hallazgos", "Hallazgos"], ["indicadores", "Panel"], ["mas", "Más"]];
function ir(v, extra) { guardarYa(); S.pila.push({ v, ...extra }); pintar(true); }
async function pestana(v) { if (!await soltarEditor()) return; guardarYa(); S.pila = v === "inicio" ? [{ v }] : [{ v: "inicio" }, { v }]; pintar(true); }
async function atras() { if (!await soltarEditor()) return; guardarYa(); if (S.pila.length > 1) S.pila.pop(); pintar(true); }

// Avisa si hay cambios sin guardar en un checklist
async function soltarEditor() {
  if (ruta().v === "checklist" && S.ck?.sucio && !await preguntar("Hay cambios sin guardar en este checklist.", "Salir sin guardar", true)) return false;
  S.ck = null;
  return true;
}

// Botón atrás del teléfono: siempre queda una entrada de resguardo en el historial
let saliendo = false;
addEventListener("popstate", async () => {
  if (saliendo) return;
  history.pushState({ app: 1 }, "");
  if ($("#pregunta").open) return $("#pregunta").close("no");
  if ($("#hoja").open) return cerrarHoja();
  if (S.pila.length > 1) return atras();
  if (await preguntar("¿Quieres cerrar la app?", "Cerrar")) {
    saliendo = true;
    if (history.length > 2) history.go(-2); else history.back();
    setTimeout(() => { saliendo = false; }, 1500);
  }
});

function preguntar(t, si, peligro) {
  const d = $("#pregunta");
  if (d.open) return Promise.resolve(false);
  d.innerHTML = `<form method="dialog"><p>${e(t)}</p><div class="acciones"><button class="btn" value="no">Cancelar</button><button class="btn ${peligro ? "rojo" : "p"}" value="si">${e(si)}</button></div></form>`;
  d.returnValue = "no";
  d.showModal();
  return new Promise(ok => d.addEventListener("close", () => ok(d.returnValue === "si"), { once: true }));
}
let hoja = null; // datos del formulario abierto
function abrirHoja(html, datos) { hoja = datos || {}; const d = $("#hoja"); d.innerHTML = html; if (!d.open) d.showModal(); d.scrollTop = 0; fotosEnPantalla(); }
function cerrarHoja() { hoja = null; const d = $("#hoja"); if (d.open) d.close(); if (S.sucio) pintar(); }
$("#hoja").addEventListener("cancel", ev => { ev.preventDefault(); cerrarHoja(); });

/* ---------- Pintado ---------- */
function pintar(arriba, fuerza) {
  const escribiendo = !arriba && !fuerza && (($("#hoja").open) || (document.activeElement?.matches("main input, main textarea, main select")));
  if (escribiendo) { S.sucio = true; return; }
  S.sucio = false;
  const app = $("#app");
  if (S.cuenta === undefined) return;
  document.body.classList.toggle("con-menu", !!S.yo);
  if (!S.yo) { app.innerHTML = S.cuenta ? vSinPerfil() : vEntrar(); return; }
  const r = ruta(), raiz = PESTANAS.some(p => p[0] === r.v);
  const [titulo, cuerpo, antes] = VISTAS[r.v](r);
  const act = raiz ? r.v : (S.pila.slice().reverse().find(x => PESTANAS.some(p => p[0] === x.v)) || {}).v;
  app.innerHTML = `${alm.modo === "demo" ? '<div class="demo">Demostración: los datos quedan solo en este equipo</div>' : ""}
    <header class="tope"><div class="fila">${raiz ? "" : `<button class="volver" data-a="atras" aria-label="Volver">${ico("volver")}</button>`}<h1>${r.v === "inicio" && S.empresa.logo ? `<img class="logo" src="${e(S.empresa.logo)}" alt="${e(titulo)}">` : e(titulo)}</h1></div></header>
    ${antes || ""}<main>${cuerpo}</main>
    <nav aria-label="Principal">${PESTANAS.map(([v, t]) => `<button data-a="pestana" data-id="${v}" ${v === act ? 'aria-current="page"' : ""}>${ico(v)}<span>${t}</span></button>`).join("")}</nav>`;
  if (arriba) scrollTo(0, 0);
  fotosEnPantalla();
  document.querySelectorAll("canvas.firma").forEach(prepararFirma);
}
document.addEventListener("focusout", () => setTimeout(() => { if (S.sucio && !hoja) pintar(); }, 250));

const cacheFotos = new Map();
async function fotosEnPantalla() {
  for (const img of document.querySelectorAll("img[data-foto]:not([src])")) {
    const id = img.dataset.foto;
    try {
      if (!cacheFotos.has(id)) { const f = await alm.foto(id); if (f) cacheFotos.set(id, f); }
      if (cacheFotos.has(id)) img.src = cacheFotos.get(id); else img.alt = "Foto no disponible";
    } catch { img.alt = "Sin señal para cargar la foto"; }
  }
}
const galeria = (ids, borrable) => (ids || []).map(id => `<figure><img data-foto="${e(id)}" data-a="verFoto" data-id="${e(id)}" alt="Evidencia" tabindex="0">${borrable ? `<button type="button" data-a="quitarFoto" data-id="${e(id)}" aria-label="Quitar foto"><span>×</span></button>` : ""}</figure>`).join("");
const etNivel = n => `<span class="et ${e(n)}">${e(NIVELES[n]?.t)}</span>`;
const etEstado = h => vencido(h) ? '<span class="et n4">Vencido</span>' : `<span class="et gris">${ESTADOS[h.estado]}</span>`;
const vacio = (t, b) => `<div class="vacio"><p>${t}</p>${b || ""}</div>`;

const filaHallazgo = h => `<button data-a="verHallazgo" data-id="${e(h.id)}"><b>${e(h.descripcion)}</b>${etNivel(h.nivel)}
  <span class="suave">${e(h.areaNombre)} · ${e(h.responsable || "Sin responsable")} · ${h.estado === "abierto" ? `<span class="fecha ${vencido(h) ? "venc" : ""}">${vencido(h) ? "venció" : "plazo"} ${dia(h.plazo)}</span>` : ESTADOS[h.estado].toLowerCase()}</span></button>`;
const filaInsp = i => { const c = cuenta(i); return `<button data-a="verInspeccion" data-id="${e(i.id)}"><b>${e(i.checklistNombre)}</b>
  ${i.estado === "borrador" ? '<span class="et gris">En curso</span>' : `<b>${c.pct ?? "–"}%</b>`}
  <span class="suave">${e(i.areaNombre)} · ${dia(i.fecha)} · ${e(i.inspectorNombre)}${c.nc ? ` · ${plural(c.nc, "hallazgo", "hallazgos")}` : ""}</span></button>`; };

/* ---------- Pantallas ---------- */
const logo = () => S.empresa.logo ? `<img src="${e(S.empresa.logo)}" alt="" style="max-height:72px;justify-self:start">` : "";
const vEntrar = () => `<header class="tope"><div class="fila"><h1>${e(S.empresa.nombre || "Inspecciones Packing")}</h1></div></header>
  <main style="max-width:460px"><form class="pila" data-f="entrar">${logo()}<h2>Inicia sesión</h2>
  <label class="campo">Correo<input id="en-correo" name="email" type="email" autocomplete="username" required></label>
  <label class="campo">Contraseña<input id="en-clave" name="clave" type="password" autocomplete="current-password" required></label>
  <button class="btn p">Entrar</button><button type="button" class="enlace" data-a="recuperar">Olvidé mi contraseña o es mi primer ingreso</button></form></main>`;
const vSinPerfil = () => `<header class="tope"><div class="fila"><h1>Cuenta sin acceso</h1></div></header>
  <main style="max-width:520px"><p>${S.sinPerfil === "inactivo" ? "Tu usuario está desactivado. Pide al administrador que lo active." : "Tu cuenta existe, pero aún no tiene un perfil. Pide al administrador que lo cree con este identificador:"}</p>
  <p class="vacio" style="user-select:all;overflow-wrap:anywhere"><b>${e(S.cuenta.uid)}</b></p><button class="btn" data-a="salir">Cerrar sesión</button></main>`;

const VISTAS = {
  inicio() {
    const ab = S.hallazgos.filter(h => h.estado === "abierto"), venc = ab.filter(vencido), ver = S.hallazgos.filter(h => h.estado === "corregido");
    const mes = S.inspecciones.filter(i => i.estado === "cerrada" && i.fecha >= masDias(-30));
    const pct = mes.length ? Math.round(mes.reduce((s, i) => s + (cuenta(i).pct ?? 100), 0) / mes.length) : null;
    const borr = S.inspecciones.filter(i => i.estado === "borrador" && i.inspectorUid === S.yo.uid);
    const niveles = Object.keys(NIVELES).map(n => [n, ab.filter(h => h.nivel === n).length]);
    const frase = venc.length ? `${plural(venc.length, "vencido", "vencidos")} sin corregir` : ab.length ? "todos dentro de plazo" : "planta al día";
    const urg = ab.slice().sort((a, b) => a.plazo.localeCompare(b.plazo)).slice(0, 6);
    const sinDatos = !S.areas.length || !S.checklists.length;
    return [S.empresa.nombre || "Inspecciones Packing", `
      ${sinDatos ? vacio(S.confirmado.areas && S.confirmado.checklists ? "Faltan las áreas y checklists para empezar a inspeccionar." : "Cargando áreas y checklists…", baseVacia() && puede("checklists") && puede("areas") ? '<button class="btn p" data-a="cargarBase">Cargar áreas y checklists base</button>' : "") : ""}
      ${borr.length ? `<section class="pila"><h2>Continuar inspección</h2><div class="lista">${borr.map(filaInsp).join("")}</div></section>` : ""}
      <div class="cifras"><button data-a="filtroIr" data-id="corregido"><b>${ver.length}</b><span>correcciones por verificar</span></button>
        <button data-a="pestana" data-id="inspecciones"><b>${mes.length}</b><span>inspecciones en 30 días</span></button>
        <button data-a="pestana" data-id="indicadores"><b>${pct == null ? "–" : pct + "%"}</b><span>cumplimiento en 30 días</span></button></div>
      <section class="pila"><h2>Lo próximo a vencer</h2>${urg.length ? `<div class="lista">${urg.map(filaHallazgo).join("")}</div>` : vacio("No hay hallazgos abiertos.")}</section>`,
      `<div class="estado"><div><div class="fila"><span class="grande">${ab.length}</span><span class="frase">${ab.length === 1 ? "hallazgo abierto" : "hallazgos abiertos"}, ${frase}</span></div>
      ${ab.length ? `<div class="apretada"><div class="barra">${niveles.filter(x => x[1]).map(([n, c]) => `<span class="${n}" style="flex:${c}">${c}</span>`).join("")}</div><div class="nota">${niveles.map(([n, c]) => `<span><i class="${n}"></i>${NIVELES[n].t} ${c}</span>`).join("")}</div></div>` : ""}
      ${sinDatos ? "" : `<div class="acciones" style="grid-template-columns:repeat(auto-fit,minmax(130px,1fr))">${puede("inspeccionar") ? '<button class="btn a" data-a="nueva">Nueva inspección</button>' : ""}${puede("reportar") ? '<button class="btn" data-a="nuevoHallazgo">Reportar hallazgo</button>' : ""}</div>`}</div></div>`];
  },

  inspecciones() {
    const f = S.filtro, l = S.inspecciones.filter(i => pasaArea(i, f.area)).sort((a, b) => b.fecha.localeCompare(a.fecha));
    return ["Inspecciones", `${puede("inspeccionar") ? '<button class="flota" data-a="nueva" aria-label="Nueva inspección" title="Nueva inspección"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg></button>' : ""}
      ${selArea("fi-area", f.area)}
      ${l.length ? `<div class="lista">${l.slice(0, 150).map(filaInsp).join("")}</div>` : vacio("Aún no hay inspecciones con este filtro.")}`];
  },

  nueva() {
    return ["Elige el checklist", `${porPacking(activos(S.checklists), "Para toda la planta", l => `<div class="elegir">${l.map(c => `<button data-a="elegirChecklist" data-id="${e(c.id)}">${e(c.nombre)}<span class="suave">${c.items.length} puntos</span></button>`).join("")}</div>`)}${puede("checklists") ? '<button class="btn ancho" data-a="ir" data-id="checklists">Editar checklists</button>' : ""}`];
  },

  llenar() {
    const i = S.insp, c = cuenta(i), n = i.items.length;
    return [i.checklistNombre, `<p class="suave">${e(i.areaNombre)} · ${dia(i.fecha)} · ${e(i.folio)}. Se guarda sola a medida que avanzas.</p>
      ${i.items.map((it, k) => itemHtml(i, it, k)).join("")}
      <section class="item"><label class="campo">Observaciones de la inspección<small>Opcional. Aparecen en el informe PDF</small><textarea id="in-obs" rows="4" placeholder="Comentarios generales, acuerdos o detalles a considerar">${e(i.observaciones)}</textarea></label></section>
      <button class="btn p ancho" data-a="terminar">Terminar y firmar</button>
      <button class="btn rojo ancho" data-a="descartar">Descartar inspección</button>`,
      `<div class="avance"><div><span id="av-t">${c.hechas} de ${n} puntos</span><div class="riel"><i id="av-b" style="width:${100 * c.hechas / n}%"></i></div></div></div>`];
  },

  firmar() {
    const i = S.insp, c = cuenta(i);
    return ["Cerrar inspección", `<div class="cifras"><div><b>${c.pct ?? "–"}%</b><span>cumplimiento</span></div><div><b>${c.nc}</b><span>${c.nc === 1 ? "hallazgo" : "hallazgos"}</span></div><div><b>${c.na}</b><span>no aplica</span></div></div>
      ${i.observaciones.trim() ? `<div class="detalle"><h3>Observaciones</h3><p style="white-space:pre-line">${e(i.observaciones.trim())}</p></div>` : ""}
      <div class="pila"><div class="fila"><h3>Firma de ${e(S.yo.nombre)}</h3><button class="enlace der" data-a="limpiarFirma" data-id="f1">Borrar</button></div><canvas class="firma" id="f1" aria-label="Firma del inspector"></canvas></div>
      <label class="campo">Responsable del área<small>Opcional: quien recibe la inspección</small><input id="fr-resp" list="personas" value="${e(i.receptor)}" autocomplete="off"></label>${personas()}
      <div class="pila"><div class="fila"><h3>Firma del responsable</h3><button class="enlace der" data-a="limpiarFirma" data-id="f2">Borrar</button></div><canvas class="firma" id="f2" aria-label="Firma del responsable"></canvas></div>
      <p class="suave">Al cerrar, la inspección ya no se puede modificar.</p><button class="btn p ancho" data-a="cerrarInspeccion">Cerrar inspección</button>`];
  },

  inspeccion(r) {
    const i = por(S.inspecciones, r.id);
    if (!i) return ["Inspección", vacio("Esta inspección ya no está disponible.")];
    const hs = S.hallazgos.filter(h => h.inspeccionId === i.id);
    return [i.folio, `${i.estado === "cerrada" ? `${puede("enviar") ? `<button class="btn p ancho" data-a="enviar" data-id="${e(i.id)}">Generar PDF y enviar</button>` : ""}${informe(i, hs)}` : vacio(`Inspección en curso de ${e(i.inspectorNombre)}. El informe aparece al cerrarla.`)}
      ${hs.length ? `<section class="pila"><h2>Seguimiento de hallazgos</h2><div class="lista">${hs.map(filaHallazgo).join("")}</div></section>` : ""}
      ${puede("eliminar") ? '<button class="btn rojo ancho" data-a="borrarInspeccion" data-id="' + e(i.id) + '">Eliminar inspección</button>' : ""}`];
  },

  hallazgos() {
    const f = S.filtro, q = f.q.toLowerCase();
    const ops = [["abierto", "Abiertos"], ["vencido", "Vencidos"], ["corregido", "Por verificar"], ["cerrado", "Cerrados"], ["", "Todos"]];
    const pasa = (h, k) => !k || (k === "vencido" ? vencido(h) : h.estado === k);
    const base = S.hallazgos.filter(h => pasaArea(h, f.area) && (!q || [h.descripcion, h.responsable, h.folio, h.areaNombre].join(" ").toLowerCase().includes(q)));
    const l = base.filter(h => pasa(h, f.h)).sort((a, b) => f.h === "cerrado" ? b.fecha.localeCompare(a.fecha) : a.plazo.localeCompare(b.plazo));
    return ["Hallazgos", `${puede("reportar") ? '<button class="btn a ancho" data-a="nuevoHallazgo">Reportar hallazgo</button>' : ""}
      <div class="filtros" role="group" aria-label="Estado">${ops.map(([k, t]) => `<button data-a="filtro" data-id="${k}" aria-pressed="${f.h === k}">${t} ${base.filter(h => pasa(h, k)).length}</button>`).join("")}</div>
      ${selArea("fi-area", f.area)}
      <label class="campo">Buscar<input id="fi-q" type="search" value="${e(f.q)}" placeholder="Descripción, responsable o folio"></label>
      ${l.length ? `<div class="lista">${l.slice(0, 200).map(filaHallazgo).join("")}</div>` : vacio("No hay hallazgos con este filtro.")}`];
  },

  hallazgo(r) {
    const h = por(S.hallazgos, r.id);
    if (!h) return ["Hallazgo", vacio("Este hallazgo ya no está disponible.")];
    const c = h.correccion;
    return [h.folio, `<div class="pila"><div class="fila env">${etNivel(h.nivel)}${etEstado(h)}</div><h2>${e(h.descripcion)}</h2>${h.fotos?.length ? `<div class="fotos">${galeria(h.fotos)}</div>` : ""}</div>
      <dl class="ficha"><dt>Área</dt><dd>${e(h.areaNombre)}</dd>${h.item ? `<dt>Punto</dt><dd>${e(h.item)}</dd>` : ""}<dt>Medida</dt><dd>${e(h.medida || "Sin definir")}</dd><dt>Responsable</dt><dd>${e(h.responsable || "Sin asignar")}</dd><dt>Plazo</dt><dd class="${vencido(h) ? "venc" : ""}">${dia(h.plazo)}</dd><dt>Riesgo</dt><dd>Probabilidad ${PROB[h.prob].toLowerCase()}, consecuencia ${CONS[h.cons].toLowerCase()}</dd><dt>Reportó</dt><dd>${e(h.creadoPorNombre)}, ${diaHora(h.fecha)}</dd></dl>
      ${c ? `<section class="detalle"><h3>Corrección informada</h3><p>${e(c.nota)}</p><p class="suave">${e(c.por)}, ${diaHora(c.fecha)}</p>${c.fotos?.length ? `<div class="fotos">${galeria(c.fotos)}</div>` : ""}</section>` : ""}
      ${puede("enviar") ? `<button class="btn ancho" data-a="enviarHallazgo" data-id="${e(h.id)}">Enviar alerta en PDF</button>` : ""}
      ${h.estado === "abierto" && puede("corregir") ? '<button class="btn p ancho" data-a="corregir">Informar corrección</button>' : ""}
      ${h.estado === "corregido" && puede("verificar") ? '<div class="acciones"><button class="btn rojo" data-a="rechazar">Rechazar</button><button class="btn p" data-a="aprobar">Verificar y cerrar</button></div>' : ""}
      ${h.estado === "corregido" && !puede("verificar") ? '<p class="suave">En espera de verificación del prevencionista.</p>' : ""}
      ${h.estado !== "cerrado" && puede("verificar") ? '<button class="btn ancho" data-a="editarHallazgo">Editar hallazgo</button>' : ""}
      ${h.inspeccionId && por(S.inspecciones, h.inspeccionId) ? `<button class="enlace" style="justify-self:start" data-a="verInspeccion" data-id="${e(h.inspeccionId)}">Ver inspección de origen</button>` : ""}
      <section class="pila"><h2>Historial</h2><div class="lista">${(h.historial || []).slice().reverse().map(x => `<div><b>${e(x.t)}</b><span class="suave">${diaHora(x.fecha)} · ${e(x.por)}${x.nota ? `. ${e(x.nota)}` : ""}</span></div>`).join("")}</div></section>
      ${puede("eliminar") ? '<button class="btn rojo ancho" data-a="borrarHallazgo">Eliminar hallazgo</button>' : ""}`];
  },

  indicadores() {
    const d = S.filtro.dias, desde = d ? masDias(-d) : "0";
    const ins = S.inspecciones.filter(i => i.estado === "cerrada" && i.fecha >= desde && pasaArea(i, S.filtro.area)), hs = S.hallazgos.filter(h => h.fecha >= desde && pasaArea(h, S.filtro.area));
    const cerr = hs.filter(h => h.estado === "cerrado" && h.correccion), aTiempo = cerr.filter(h => h.correccion.fecha.slice(0, 10) <= h.plazo).length;
    const prom = cerr.length ? Math.round(cerr.reduce((s, h) => s + diasEntre(h.fecha, h.correccion.fecha), 0) / cerr.length) : null;
    const grupo = (l, k) => { const m = {}; l.forEach(x => (m[x[k]] ||= []).push(x)); return Object.entries(m); };
    const barras = (f, max, fin) => f.length ? `<div class="barras">${f.map(([t, v, cl]) => `<div><span>${e(t)}</span><b>${v}${fin || ""}</b><div class="riel"><i class="${cl || ""}" style="width:${max ? 100 * v / max : 0}%"></i></div></div>`).join("")}</div>` : '<p class="suave">Sin datos en este período.</p>';
    const pct = l => { let c = 0, n = 0; l.forEach(i => { const x = cuenta(i); c += x.c; n += x.c + x.nc; }); return n ? Math.round(100 * c / n) : 100; };
    const cump = grupo(ins, "checklistNombre").map(([t, l]) => [t, pct(l)]).sort((a, b) => a[1] - b[1]);
    const cumpArea = grupo(ins, "areaNombre").map(([t, l]) => [t, pct(l)]).sort((a, b) => a[1] - b[1]);
    const pack = [...PACKINGS, ""].map(p => { const l = ins.filter(i => packingDe(i.areaId) === p), a = hs.filter(h => packingDe(h.areaId) === p && h.estado === "abierto").length; return { p: p || "Áreas comunes", n: l.length, v: l.length ? pct(l) + "%" : "–", a }; });
    const areas = grupo(hs, "areaNombre").map(([t, l]) => [t, l.length]).sort((a, b) => b[1] - a[1]);
    const nivs = Object.entries(NIVELES).map(([n, x]) => [x.t, hs.filter(h => h.nivel === n).length, n]);
    const rep = grupo(hs.filter(h => h.item), "item").map(([t, l]) => [t, l.length]).filter(x => x[1] > 1).sort((a, b) => b[1] - a[1]).slice(0, 5);
    return ["Indicadores", `<div class="filtros" role="group" aria-label="Período">${[[30, "30 días"], [90, "90 días"], [365, "1 año"], [0, "Todo"]].map(([n, t]) => `<button data-a="dias" data-id="${n}" aria-pressed="${d === n}">${t}</button>`).join("")}</div>
      ${selArea("fi-area", S.filtro.area)}
      <div class="cifras"><div><b>${ins.length}</b><span>inspecciones cerradas</span></div><div><b>${cerr.length ? Math.round(100 * aTiempo / cerr.length) + "%" : "–"}</b><span>corregidos en plazo</span></div><div><b>${prom ?? "–"}</b><span>días promedio en corregir</span></div></div>
      ${S.filtro.area ? "" : `<section class="pila"><h2>Comparación por packing</h2><div class="lista">${pack.map(x => `<div><b>${x.p}</b><b>${x.v}</b><span class="suave">${plural(x.n, "inspección", "inspecciones")} · ${plural(x.a, "hallazgo abierto", "hallazgos abiertos")}</span></div>`).join("")}</div></section>`}
      <section class="pila"><h2>Cumplimiento por área, de menor a mayor</h2>${barras(cumpArea, 100, "%")}</section>
      <section class="pila"><h2>Cumplimiento por checklist, de menor a mayor</h2>${barras(cump, 100, "%")}</section>
      <section class="pila"><h2>Hallazgos por área</h2>${barras(areas, areas[0]?.[1])}</section>
      <section class="pila"><h2>Hallazgos por nivel de riesgo</h2>${barras(nivs, Math.max(...nivs.map(x => x[1])))}</section>
      ${rep.length ? `<section class="pila"><h2>Puntos que más se repiten</h2>${barras(rep, rep[0][1])}</section>` : ""}
      ${puede("exportar") ? '<section class="pila"><h2>Exportar a Excel</h2><div class="acciones"><button class="btn" data-a="csv" data-id="hallazgos">Hallazgos</button><button class="btn" data-a="csv" data-id="inspecciones">Inspecciones</button></div></section>' : ""}`];
  },

  mas() {
    const op = (v, t, s) => `<button data-a="ir" data-id="${v}"><b>${t}</b><span class="suave">${s}</span></button>`;
    return ["Más", `<div><h2>${e(S.yo.nombre)}</h2><p class="suave">${ROLES[S.yo.rol]}${S.yo.email && alm.modo !== "demo" ? " · " + e(S.yo.email) : ""} · Equipo ${idDispositivo}</p></div>
      ${alm.modo === "demo" ? `<fieldset><legend>Probar la app como</legend><div class="acciones seg" style="grid-auto-flow:row">${Object.entries(ROLES).map(([k, t]) => `<button data-a="rolDemo" data-id="${k}" aria-pressed="${S.yo.rol === k}">${t}</button>`).join("")}</div></fieldset>` : ""}
      ${(m => m && `<div class="lista">${m}</div>`)((puede("checklists") ? op("checklists", "Checklists", plural(activos(S.checklists).length, "activo", "activos")) : "") + (puede("areas") ? op("areas", "Áreas de la planta", plural(activos(S.areas).length, "activa", "activas")) : "")
        + (S.yo.rol === "admin" ? op("usuarios", "Usuarios", plural(S.users.length, "usuario", "usuarios")) + op("permisos", "Permisos por tipo de usuario", "Qué puede hacer cada rol") + op("empresa", "Empresa, logo y alertas", e(S.empresa.nombre || "Sin configurar")) : ""))}
      ${alm.modo === "demo" ? '<button class="btn rojo ancho" data-a="vaciarDemo">Borrar datos de ejemplo</button>' : '<button class="btn ancho" data-a="salir">Cerrar sesión</button>'}`];
  },

  checklists: () => ["Checklists", `<button class="btn p ancho" data-a="abrirChecklist">Agregar checklist</button>${porPacking(S.checklists, "Para toda la planta", l => `<div class="lista">${l.map(c => `<button data-a="abrirChecklist" data-id="${e(c.id)}"><b>${e(c.nombre)}</b>${c.activo === false ? '<span class="et gris">Inactivo</span>' : "<span></span>"}<span class="suave">${c.items.length} puntos</span></button>`).join("")}</div>`)}`],
  areas: () => ["Áreas de la planta", `<button class="btn p ancho" data-a="editarArea">Agregar área</button>${porPacking(S.areas, "Áreas comunes", l => `<div class="lista">${l.map(c => `<button data-a="editarArea" data-id="${e(c.id)}"><b>${e(c.nombre)}</b>${c.activo === false ? '<span class="et gris">Inactiva</span>' : ""}</button>`).join("")}</div>`)}`],
  usuarios: () => ["Usuarios", `<button class="btn p ancho" data-a="editarUsuario">Agregar usuario</button>${S.users.length ? `<div class="lista">${S.users.map(u => `<button data-a="editarUsuario" data-id="${e(u.id)}"><b>${e(u.nombre)}</b><span class="et gris">${u.activo === false ? "Inactivo" : ROLES[u.rol]}</span><span class="suave">${e(u.email)}</span></button>`).join("")}</div>` : ""}`],
  checklist() {
    const c = S.ck, n = c.items.length;
    return [c.nuevo ? "Nuevo checklist" : "Editar checklist", `<label class="campo">Nombre<input id="ck-n" data-ck="nombre" value="${e(c.nombre)}"></label>
      <label class="campo">Packing<select id="ck-p" data-ck="packing"><option value="">Toda la planta</option>${PACKINGS.map(p => `<option ${c.packing === p ? "selected" : ""}>${p}</option>`).join("")}</select></label>
      <label class="campo">Área sugerida<select id="ck-a" data-ck="area"><option value="">Ninguna</option>${activos(S.areas).map(a => `<option ${a.nombre === c.area ? "selected" : ""}>${e(a.nombre)}</option>`).join("")}</select></label>
      <label class="fila"><input type="checkbox" data-ck="activo" ${c.activo ? "checked" : ""} style="width:26px;height:26px"> Disponible para inspeccionar</label>
      <h2>Puntos a revisar</h2>
      ${c.items.map((it, k) => `<div class="punto"><textarea id="ck-${e(it.id)}" data-cki="${k}" rows="2" aria-label="Punto ${k + 1}" placeholder="Ej: Pasillos despejados">${e(it.t)}</textarea><div class="fila"><b>${k + 1}</b>
        <button class="icono" data-a="ckMover" data-k="${k}" data-v="-1" aria-label="Subir punto ${k + 1}" ${k ? "" : "disabled"}>${ico("sube")}</button><button class="icono" data-a="ckMover" data-k="${k}" data-v="1" aria-label="Bajar punto ${k + 1}" ${k < n - 1 ? "" : "disabled"}>${ico("baja")}</button><button class="icono rojo" data-a="ckQuitar" data-k="${k}" aria-label="Quitar punto ${k + 1}">${ico("quita")}</button></div></div>`).join("")}
      <button class="btn ancho" data-a="ckAgregar">Agregar punto</button>
      <button class="btn p ancho" data-a="ckGuardar">Guardar checklist</button>
      ${c.nuevo ? "" : '<div class="acciones"><button class="btn" data-a="ckDuplicar">Duplicar</button><button class="btn rojo" data-a="ckEliminar">Eliminar</button></div>'}
      <p class="suave">Escribe cada punto como la condición correcta. Los cambios valen para las próximas inspecciones; las ya realizadas no se modifican.</p>`];
  },
  permisos() {
    const r = S.rolP, l = S.permisos[r] || [];
    return ["Permisos por tipo de usuario", `<div class="seg" role="group" aria-label="Tipo de usuario">${Object.keys(PERMISOS_BASE).map(k => `<button data-a="rolPermisos" data-id="${k}" aria-pressed="${k === r}">${ROLES[k]}</button>`).join("")}</div>
      <div class="lista">${Object.entries(PERMISOS).map(([k, [t, x]]) => `<label class="permiso" style="padding:13px 0;border-bottom:1px solid var(--linea)"><b>${t}</b><span class="suave">${x}</span><input type="checkbox" data-permiso="${k}" ${l.includes(k) ? "checked" : ""}></label>`).join("")}</div>
      <p class="suave">Todos pueden ver inspecciones, hallazgos e indicadores. El administrador tiene todos los permisos, y solo él maneja usuarios, permisos y datos de la empresa.</p>
      <button class="btn ancho" data-a="permisosBase">Volver a los permisos iniciales</button>`];
  },
  empresa: () => ["Empresa, logo y alertas", `<form class="pila" data-f="empresa"><label class="campo">Nombre en la app y los informes<input id="em-n" name="nombre" value="${e(S.empresa.nombre)}" required></label><label class="campo">Planta<input id="em-p" name="planta" value="${e(S.empresa.planta)}" placeholder="Ej: Packing"></label>
    <div class="fila env">${logo()}<label class="masfoto">${S.empresa.logo ? "Cambiar" : "Subir"} logo<input type="file" accept="image/*" data-logo></label></div>
    <h2>Destino habitual de las alertas</h2><label class="campo">Correos<small>Separados por coma</small><input id="em-c" name="correos" inputmode="email" autocapitalize="none" value="${e(S.alertas.correos)}"></label>
    <label class="campo">WhatsApp<small>Número de una persona, con 9 dígitos</small><input id="em-w" name="telefono" type="tel" value="${e(S.alertas.telefono)}"></label><button class="btn p">Guardar</button></form>`],
};

// Lista separada por packing, con su título
const porPacking = (l, comun, html) => [...PACKINGS, ""].map(p => { const x = l.filter(a => (a.packing || "") === p); return x.length ? `<section class="pila"><h2>${p ? "Packing " + p.toLowerCase() : comun}</h2>${html(x)}</section>` : ""; }).join("");
const selArea = (id, v) => `<label class="campo">Área<select id="${id}"><option value="">Todas</option>${PACKINGS.map(p => `<option value="p:${p}" ${v === "p:" + p ? "selected" : ""}>Todo packing ${p.toLowerCase()}</option>`).join("")}${grupoAreas(S.areas, v)}</select></label>`;
const grupoAreas = (l, v) => [...PACKINGS, ""].map(p => { const x = l.filter(a => (a.packing || "") === p); return x.length ? `<optgroup label="${p || "Áreas comunes"}">${x.map(a => `<option value="${e(a.id)}" ${a.id === v ? "selected" : ""}>${e(a.nombre)}</option>`).join("")}</optgroup>` : ""; }).join("");
// Un checklist de una especie solo ofrece áreas de ese packing
const opArea = (v, packing) => { const l = activos(S.areas), x = l.filter(a => packing && a.packing === packing); return grupoAreas(x.length ? x : l, v); };
const personas = () => `<datalist id="personas">${[...new Set([...activos(S.users).map(u => u.nombre), ...S.hallazgos.map(h => h.responsable)].filter(Boolean))].map(n => `<option value="${e(n)}">`).join("")}</datalist>`;

function itemHtml(i, it, k) {
  const r = i.respuestas[it.id] || {}, b = (v, c, t) => `<button class="${c}" data-a="responder" data-id="${e(it.id)}" data-v="${v}" aria-pressed="${r.r === v}">${t}</button>`;
  const falta = S.marcarFaltas && (!r.r || (r.r === "NC" && !r.h));
  return `<section class="item ${falta ? "falta" : ""}" id="it-${e(it.id)}"><h3>${k + 1}. ${e(it.t)}</h3><div class="seg" role="group">${b("C", "c", "Cumple")}${b("NC", "nc", "No cumple")}${b("NA", "na", "No aplica")}</div>
    ${r.r === "NC" ? (r.h ? `<div class="detalle"><div class="fila env">${etNivel(r.h.nivel)}<span class="suave">${e(r.h.responsable || "Sin responsable")} · plazo ${dia(r.h.plazo)}</span></div><p>${e(r.h.descripcion)}</p>${r.h.fotos?.length ? `<div class="fotos">${galeria(r.h.fotos)}</div>` : ""}<button class="enlace" style="justify-self:start" data-a="detallar" data-id="${e(it.id)}">Editar hallazgo</button></div>` : `<button class="btn rojo" data-a="detallar" data-id="${e(it.id)}">Falta describir el hallazgo</button>`) : ""}</section>`;
}
function pintarItem(id) {
  const i = S.insp, k = i.items.findIndex(x => x.id === id), c = cuenta(i);
  if (ruta().v !== "llenar") return;
  $("#it-" + CSS.escape(id)).outerHTML = itemHtml(i, i.items[k], k);
  $("#av-t").textContent = `${c.hechas} de ${i.items.length} puntos`;
  $("#av-b").style.width = 100 * c.hechas / i.items.length + "%";
  fotosEnPantalla();
}

/* ---------- Formulario de hallazgo ---------- */
const segmento = (campo, op, v) => `<div class="seg" role="group">${Object.entries(op).map(([k, t]) => `<button type="button" data-a="seg" data-campo="${campo}" data-id="${k}" aria-pressed="${+k === v}">${t}</button>`).join("")}</div>`;
function hojaHallazgo(h, datos) {
  const x = { prob: 2, cons: 2, fotos: [], ...h };
  x.nivel = nivelDe(x.prob, x.cons);
  x.plazo ||= masDias(NIVELES[x.nivel].plazo);
  abrirHoja(`<form data-f="hallazgo"><h2>${datos.titulo}</h2>${datos.item ? `<p class="suave">${e(datos.item)}</p>` : ""}
    ${datos.conArea ? `<label class="campo">Área<select id="ha-area" name="areaId" required><option value="">Elige un área</option>${opArea(x.areaId)}</select></label>` : ""}
    <label class="campo">Qué se observó<textarea id="ha-desc" name="descripcion" required placeholder="Ej: gotera sobre tablero de la línea 2">${e(x.descripcion)}</textarea></label>
    <div class="fotos" id="ha-fotos">${fotosForm(x.fotos)}</div>
    <fieldset><legend>Probabilidad de que ocurra un accidente</legend>${segmento("prob", PROB, x.prob)}</fieldset>
    <fieldset><legend>Consecuencia si ocurre</legend>${segmento("cons", CONS, x.cons)}</fieldset>
    <p class="nivel ${x.nivel}" id="ha-nivel">${textoNivel(x.nivel)}</p>
    <label class="campo">Medida correctiva<textarea id="ha-med" name="medida" placeholder="Qué hay que hacer">${e(x.medida)}</textarea></label>
    <label class="campo">Responsable<input id="ha-resp" name="responsable" list="personas" value="${e(x.responsable)}" autocomplete="off"></label>${personas()}
    <label class="campo">Plazo<small>Se sugiere según el nivel de riesgo</small><input id="ha-plazo" name="plazo" type="date" value="${e(x.plazo)}" required></label>
    <div class="acciones"><button type="button" class="btn" data-a="cerrarHoja">Cancelar</button><button class="btn p">Guardar</button></div></form>`,
    { ...datos, h: x, plazoManual: !!h?.plazo, nuevas: [], quitadas: [] });
}
const textoNivel = n => `${NIVELES[n].t}. ${NIVELES[n].x}`;
const fotosForm = ids => galeria(ids, true) + '<label class="masfoto">Agregar foto<input type="file" accept="image/*" multiple data-subir></label>';

async function comprimir(archivo, lado, maximo, tipo = "image/jpeg") {
  const url = URL.createObjectURL(archivo);
  try {
    const img = new Image();
    await new Promise((ok, mal) => { img.onload = ok; img.onerror = () => mal(new Error("No se pudo leer la imagen")); img.src = url; });
    for (let l = lado, q = .68; ; l *= .8, q -= .06) {
      const f = Math.min(1, l / Math.max(img.naturalWidth, img.naturalHeight)), c = document.createElement("canvas");
      c.width = Math.max(1, Math.round(img.naturalWidth * f)); c.height = Math.max(1, Math.round(img.naturalHeight * f));
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      const d = c.toDataURL(tipo, Math.max(q, .4));
      if (d.length < maximo || l < 200) return d;
    }
  } finally { URL.revokeObjectURL(url); }
}
function guardarImagen(data, tipo) {
  const id = nuevoId();
  cacheFotos.set(id, data);
  alm.guardar([{ col: "fotos", id, data: { data, tipo, uid: S.yo.uid, fecha: ahora(), dispositivo: idDispositivo } }]);
  return id;
}

/* ---------- Inspección en curso ---------- */
let tGuardar = null;
function guardarPronto() { clearTimeout(tGuardar); tGuardar = setTimeout(guardarYa, 700); }
function guardarYa() {
  if (!tGuardar) return;
  clearTimeout(tGuardar); tGuardar = null;
  if (S.insp?.estado === "borrador") alm.guardar([{ col: "inspecciones", id: S.insp.id, data: S.insp }]);
}
addEventListener("visibilitychange", () => { if (document.hidden) guardarYa(); });
addEventListener("pagehide", guardarYa);

function nuevoHallazgoDoc(h, extra) {
  return { folio: folio("H"), fecha: ahora(), estado: "abierto", descripcion: h.descripcion, medida: h.medida || "", responsable: h.responsable || "",
    plazo: h.plazo, prob: h.prob, cons: h.cons, nivel: h.nivel, fotos: h.fotos || [], creadoPorUid: S.yo.uid, creadoPorNombre: S.yo.nombre,
    dispositivo: idDispositivo, historial: [evento("Hallazgo reportado")], ...extra };
}

/* ---------- Firma ---------- */
function prepararFirma(c) {
  if (c.listo) return;
  c.listo = true;
  const r = c.getBoundingClientRect(), x = c.getContext("2d");
  c.width = r.width * 2; c.height = r.height * 2;
  x.scale(2, 2); x.lineWidth = 2.4; x.lineCap = x.lineJoin = "round"; x.strokeStyle = "#15191f";
  let ult = null;
  const p = ev => { const q = c.getBoundingClientRect(); return [ev.clientX - q.left, ev.clientY - q.top]; };
  c.onpointerdown = ev => { try { c.setPointerCapture(ev.pointerId); } catch { /* sin captura */ } ult = p(ev); };
  c.onpointermove = ev => { if (!ult) return; const n = p(ev); x.beginPath(); x.moveTo(...ult); x.lineTo(...n); x.stroke(); ult = n; c.firmado = true; };
  c.onpointerup = c.onpointercancel = () => { ult = null; };
}
function firmaDe(c) {
  if (!c.firmado) return null;
  const m = document.createElement("canvas");
  m.width = 600; m.height = Math.round(600 * c.height / c.width);
  m.getContext("2d").drawImage(c, 0, 0, m.width, m.height);
  return guardarImagen(m.toDataURL("image/png"), "firma");
}

/* ---------- Informe ---------- */
function informe(i, hs) {
  const c = cuenta(i), T = { C: "Cumple", NC: "No cumple", NA: "No aplica" };
  const firma = (id, n, r) => `<div>${id ? `<img data-foto="${e(id)}" alt="Firma de ${e(n)}">` : '<div style="height:80px"></div>'}<p>${e(n || "Sin firma")}<br><span class="suave">${r}</span></p></div>`;
  return `<article class="informe"><header>${S.empresa.logo ? `<img src="${e(S.empresa.logo)}" alt="">` : ""}<div><h2>${e(i.checklistNombre)}</h2><p>${e([S.empresa.nombre, S.empresa.planta].filter(Boolean).join(", "))}</p></div></header>
    <dl class="ficha"><dt>Folio</dt><dd>${e(i.folio)}</dd><dt>Área</dt><dd>${e(i.areaNombre)}</dd><dt>Inicio</dt><dd>${diaHora(i.fecha)}</dd><dt>Cierre</dt><dd>${diaHora(i.cerradaEl)}</dd><dt>Inspector</dt><dd>${e(i.inspectorNombre)}</dd><dt>Cumplimiento</dt><dd><b>${c.pct ?? "–"}%</b> (${c.c} cumple, ${c.nc} no cumple, ${c.na} no aplica)</dd></dl>
    <table><thead><tr><th>Punto revisado</th><th>Resultado</th></tr></thead><tbody>${i.items.map(it => { const r = i.respuestas[it.id]?.r; return `<tr><td>${e(it.t)}</td><td>${r === "NC" ? `<b>${T[r]}</b>` : T[r] || ""}</td></tr>`; }).join("")}</tbody></table>
    ${hs.length ? `<h2>Hallazgos y medidas correctivas</h2>${hs.map(h => `<div class="h"><div class="fila env">${etNivel(h.nivel)}<b>${e(h.folio)}</b><span>${ESTADOS[h.estado]}</span></div><p>${e(h.descripcion)}</p><p><b>Medida:</b> ${e(h.medida || "Sin definir")}</p><p><b>Responsable:</b> ${e(h.responsable || "Sin asignar")}. <b>Plazo:</b> ${dia(h.plazo)}</p>${h.fotos?.length ? `<div class="fotos">${galeria(h.fotos)}</div>` : ""}</div>`).join("")}` : ""}
    ${i.observaciones ? `<div><h3>Observaciones</h3><p style="white-space:pre-line">${e(i.observaciones)}</p></div>` : ""}
    <div class="firmas">${firma(i.firmaInspector, i.inspectorNombre, "Inspector")}${firma(i.firmaReceptor, i.receptor, "Responsable del área")}</div></article>`;
}

/* ---------- Exportar ---------- */
function csv(tipo) {
  const q = v => { let s = String(v ?? ""); if (/^[=+\-@\t]/.test(s)) s = "'" + s; return `"${s.replace(/"/g, '""')}"`; };
  const desde = S.filtro.dias ? masDias(-S.filtro.dias) : "0";
  const filas = tipo === "hallazgos"
    ? [["Folio", "Fecha", "Packing", "Área", "Punto", "Descripción", "Nivel", "Medida", "Responsable", "Plazo", "Estado", "Vencido", "Corregido el", "Corregido por", "Reportó"],
      ...S.hallazgos.filter(h => h.fecha >= desde && pasaArea(h, S.filtro.area)).map(h => [h.folio, diaHora(h.fecha), packingDe(h.areaId) || "Común", h.areaNombre, h.item, h.descripcion, NIVELES[h.nivel].t, h.medida, h.responsable, dia(h.plazo), ESTADOS[h.estado], vencido(h) ? "Sí" : "No", diaHora(h.correccion?.fecha), h.correccion?.por, h.creadoPorNombre])]
    : [["Folio", "Fecha", "Checklist", "Packing", "Área", "Inspector", "Cumple", "No cumple", "No aplica", "Cumplimiento %"],
      ...S.inspecciones.filter(i => i.estado === "cerrada" && i.fecha >= desde && pasaArea(i, S.filtro.area)).map(i => { const c = cuenta(i); return [i.folio, diaHora(i.fecha), i.checklistNombre, packingDe(i.areaId) || "Común", i.areaNombre, i.inspectorNombre, c.c, c.nc, c.na, c.pct]; })];
  if (filas.length < 2) return aviso("No hay datos para exportar en este período.");
  bajarArchivo(new Blob(["\ufeff" + filas.map(f => f.map(q).join(";")).join("\r\n")], { type: "text/csv;charset=utf-8" }), `${tipo}-${iso()}.csv`);
}

/* ---------- Acciones ---------- */
const hAct = () => por(S.hallazgos, ruta().id);
const hojaNota = (titulo, etiqueta, accion, boton, fotos) => abrirHoja(`<form data-f="${accion}"><h2>${titulo}</h2><label class="campo">${etiqueta}<textarea id="no-t" name="nota" required></textarea></label>
  ${fotos ? `<div class="fotos" id="ha-fotos">${fotosForm([])}</div>` : ""}<div class="acciones"><button type="button" class="btn" data-a="cerrarHoja">Cancelar</button><button class="btn p">${boton}</button></div></form>`, { h: { fotos: [] }, nuevas: [], quitadas: [] });

const ACCIONES = {
  atras, pestana: d => pestana(d.id), ir: d => ir(d.id),
  cerrarHoja() { borrarFotos(hoja?.nuevas); cerrarHoja(); },
  nueva: () => ir("nueva"),
  verHallazgo: d => ir("hallazgo", { id: d.id }),
  verInspeccion(d) {
    const i = por(S.inspecciones, d.id);
    if (i?.estado === "borrador" && i.inspectorUid === S.yo.uid) { S.insp = structuredClone(i); S.marcarFaltas = false; ir("llenar"); } else ir("inspeccion", { id: d.id });
  },
  filtro(d) { S.filtro.h = d.id; pintar(); }, filtroIr(d) { S.filtro.h = d.id; pestana("hallazgos"); }, dias(d) { S.filtro.dias = +d.id; pintar(); },
  csv: d => csv(d.id),
  enviar(d) { const i = por(S.inspecciones, d.id); hojaEnviar(i, S.hallazgos.filter(h => h.inspeccionId === i.id)); },
  enviarHallazgo(d) { hojaEnviar(null, [por(S.hallazgos, d.id)]); },
  async compartirPdf() {
    try { await navigator.share({ files: [hoja.archivo], title: hoja.asunto, text: $("#en-msj").value }); }
    catch (x) { if (x.name !== "AbortError") aviso("Este equipo no permitió compartir. Descarga el PDF y adjúntalo."); }
  },
  async bajarPdf() { await bajarArchivo(hoja.archivo, hoja.archivo.name); },
  verFoto(d) { if (hoja) return; abrirHoja(`<div class="cuerpo"><img class="ver" src="${e(cacheFotos.get(d.id) || "")}" alt="Evidencia"><button class="btn" data-a="cerrarHoja">Cerrar</button></div>`); },

  elegirChecklist(d) {
    const c = por(S.checklists, d.id), a = S.areas.find(x => x.nombre === c.area);
    abrirHoja(`<form data-f="empezar"><h2>${e(c.nombre)}</h2><label class="campo">Área a inspeccionar<select id="em-area" name="areaId" required><option value="">Elige un área</option>${opArea(a?.id, c.packing)}</select></label><button class="btn a">Empezar</button><button type="button" class="btn" data-a="cerrarHoja">Cancelar</button></form>`, { c });
  },
  responder(d) {
    const i = S.insp, r = i.respuestas[d.id] || {};
    if (d.v !== "NC" && r.h) {
      preguntar("Se borrará el hallazgo descrito en este punto.", "Cambiar", true).then(si => { if (si) { borrarFotos(r.h.fotos); i.respuestas[d.id] = { r: d.v }; guardarPronto(); pintarItem(d.id); } });
      return;
    }
    i.respuestas[d.id] = { ...r, r: d.v };
    guardarPronto(); pintarItem(d.id);
    if (d.v === "NC" && !r.h) ACCIONES.detallar(d);
  },
  detallar(d) { const it = por(S.insp.items, d.id); hojaHallazgo(S.insp.respuestas[d.id].h, { titulo: "Describe el hallazgo", item: it.t, itemId: it.id }); },
  terminar() {
    const i = S.insp, falta = i.items.find(it => { const r = i.respuestas[it.id]; return !r?.r || (r.r === "NC" && !r.h); });
    if (falta) { S.marcarFaltas = true; pintar(true); $("#it-" + CSS.escape(falta.id)).scrollIntoView({ block: "center" }); return aviso("Faltan puntos por responder o describir. Quedaron en rojo."); }
    ir("firmar");
  },
  async descartar() {
    if (!await preguntar("¿Descartar esta inspección? Se pierden las respuestas y fotos.", "Descartar", true)) return;
    clearTimeout(tGuardar); tGuardar = null;
    const i = S.insp; S.insp = null;
    borrarFotos(Object.values(i.respuestas).flatMap(r => r.h?.fotos || []));
    alm.guardar([{ col: "inspecciones", id: i.id, borrar: true }]);
    pestana("inicio");
  },
  limpiarFirma(d) { const c = $("#" + d.id); c.getContext("2d").clearRect(0, 0, c.width, c.height); c.firmado = false; },
  cerrarInspeccion() {
    const i = S.insp, f1 = $("#f1"), f2 = $("#f2"), receptor = $("#fr-resp").value.trim();
    if (!f1.firmado) return aviso("Falta tu firma.");
    if (f2.firmado && !receptor) return aviso("Escribe el nombre de quien firma como responsable.");
    clearTimeout(tGuardar); tGuardar = null;
    Object.assign(i, { estado: "cerrada", cerradaEl: ahora(), observaciones: i.observaciones.trim(), receptor, firmaInspector: firmaDe(f1), firmaReceptor: firmaDe(f2) });
    const ops = [];
    for (const it of i.items) {
      const r = i.respuestas[it.id];
      if (r.r !== "NC") continue;
      ops.push({ col: "hallazgos", id: nuevoId(), data: nuevoHallazgoDoc(r.h, { inspeccionId: i.id, item: it.t, areaId: i.areaId, areaNombre: i.areaNombre }) });
      i.respuestas[it.id] = { r: "NC" };
    }
    alm.guardar([{ col: "inspecciones", id: i.id, data: i }, ...ops]);
    S.insp = null;
    S.pila = [{ v: "inicio" }, { v: "inspecciones" }, { v: "inspeccion", id: i.id }];
    pintar(true);
    if (ops.length && puede("enviar")) hojaEnviar(i, ops.map(o => ({ ...o.data, id: o.id })));
    aviso(ops.length ? `Inspección cerrada con ${plural(ops.length, "hallazgo", "hallazgos")}.` : "Inspección cerrada sin hallazgos.");
  },
  async borrarInspeccion(d) {
    const i = por(S.inspecciones, d.id), hs = S.hallazgos.filter(h => h.inspeccionId === i.id);
    if (!await preguntar(`¿Eliminar ${i.folio}${hs.length ? ` y sus ${plural(hs.length, "hallazgo", "hallazgos")}` : ""}? No se puede deshacer.`, "Eliminar", true)) return;
    borrarFotos([i.firmaInspector, i.firmaReceptor, ...Object.values(i.respuestas).flatMap(r => r.h?.fotos || []), ...hs.flatMap(h => [...(h.fotos || []), ...(h.correccion?.fotos || [])])]);
    S.pila.pop();
    alm.guardar([{ col: "inspecciones", id: i.id, borrar: true }, ...hs.map(h => ({ col: "hallazgos", id: h.id, borrar: true }))]);
    pintar(true);
  },

  nuevoHallazgo: () => hojaHallazgo(null, { titulo: "Reportar hallazgo", conArea: true, suelto: true }),
  editarHallazgo: () => { const h = hAct(); hojaHallazgo(structuredClone(h), { titulo: "Editar hallazgo", conArea: true, id: h.id }); },
  corregir: () => hojaNota("Informar corrección", "Qué se hizo", "corregir", "Enviar a verificación", true),
  rechazar: () => hojaNota("Rechazar corrección", "Qué falta por corregir", "rechazar", "Devolver"),
  async aprobar() {
    const h = hAct();
    if (await preguntar("¿Confirmas en terreno que quedó corregido?", "Cerrar hallazgo"))
      alm.guardar([{ col: "hallazgos", id: h.id, parcial: { estado: "cerrado", cerradoEl: ahora(), cerradoPor: S.yo.nombre }, evento: evento("Verificado y cerrado") }]);
  },
  async borrarHallazgo() {
    const h = hAct();
    if (!await preguntar(`¿Eliminar ${h.folio}? No se puede deshacer.`, "Eliminar", true)) return;
    borrarFotos([...(h.fotos || []), ...(h.correccion?.fotos || [])]);
    S.pila.pop();
    alm.guardar([{ col: "hallazgos", id: h.id, borrar: true }]);
    pintar(true);
  },
  seg(d, b) {
    hoja.h[d.campo] = +d.id;
    b.parentNode.querySelectorAll("button").forEach(x => x.setAttribute("aria-pressed", x === b));
    const n = hoja.h.nivel = nivelDe(hoja.h.prob, hoja.h.cons), p = $("#ha-nivel");
    p.className = "nivel " + n; p.textContent = textoNivel(n);
    if (!hoja.plazoManual) $("#ha-plazo").value = masDias(NIVELES[n].plazo);
  },
  // Las fotos quitadas se borran recién al guardar, por si se cancela la edición
  quitarFoto(d) { hoja.h.fotos = hoja.h.fotos.filter(x => x !== d.id); hoja.quitadas.push(d.id); pintarFotosForm(); },

  abrirChecklist(d) {
    const c = por(S.checklists, d.id);
    S.ck = c ? { activo: true, ...structuredClone(c) } : { id: nuevoId(), nuevo: true, nombre: "", area: "", packing: "", activo: true, orden: S.checklists.length, items: [{ id: nuevoId().slice(0, 8), t: "" }] };
    ir("checklist");
  },
  ckAgregar() {
    const it = { id: nuevoId().slice(0, 8), t: "" };
    S.ck.items.push(it); S.ck.sucio = true; pintar(false, true); $("#ck-" + it.id).focus();
  },
  ckMover(d) { const l = S.ck.items, k = +d.k, j = k + +d.v; [l[k], l[j]] = [l[j], l[k]]; S.ck.sucio = true; pintar(false, true); },
  ckQuitar(d) { S.ck.items.splice(+d.k, 1); S.ck.sucio = true; pintar(false, true); },
  ckGuardar() {
    const { id, nombre, area, packing, activo, orden } = S.ck, items = S.ck.items.map(x => ({ id: x.id, t: x.t.trim() })).filter(x => x.t);
    if (!nombre.trim()) return aviso("Falta el nombre del checklist.");
    if (!items.length) return aviso("Agrega al menos un punto.");
    S.ck.sucio = false;
    alm.guardar([{ col: "checklists", id, data: { nombre: nombre.trim(), area: area || "", packing: packing || "", activo, orden: orden ?? 0, items } }]);
    atras(); aviso("Checklist guardado.");
  },
  ckDuplicar() {
    const c = S.ck;
    S.ck = { ...structuredClone(c), id: nuevoId(), nuevo: true, nombre: c.nombre + " (copia)", orden: S.checklists.length, sucio: true };
    pintar(true); aviso("Copia creada. Ajústala y guárdala.");
  },
  async ckEliminar() {
    if (!await preguntar(`¿Eliminar "${S.ck.nombre}"? Las inspecciones ya hechas se conservan.`, "Eliminar", true)) return;
    const id = S.ck.id; S.ck.sucio = false;
    alm.guardar([{ col: "checklists", id, borrar: true }]);
    atras(); aviso("Checklist eliminado.");
  },
  rolPermisos(d) { S.rolP = d.id; pintar(false, true); },
  async permisosBase() { if (await preguntar("¿Volver a los permisos iniciales de todos los roles?", "Restablecer")) guardarPermisos(PERMISOS_BASE); },
  editarArea(d) { const a = por(S.areas, d.id); abrirHoja(`<form data-f="area"><h2>${a ? "Editar" : "Nueva"} área</h2><label class="campo">Nombre<input id="ar-n" name="nombre" value="${e(a?.nombre)}" required></label><label class="campo">Packing<select id="ar-p" name="packing"><option value="">Común a ambos</option>${PACKINGS.map(p => `<option ${a?.packing === p ? "selected" : ""}>${p}</option>`).join("")}</select></label>${chkActivo(a)}${botones()}</form>`, { id: a?.id, a }); },
  editarUsuario(d) {
    const u = por(S.users, d.id);
    if (!u && alm.modo === "demo") return aviso("Los usuarios se crean con Firebase conectado. Aquí puedes cambiar de rol en Más.");
    abrirHoja(`<form data-f="usuario"><h2>${u ? "Editar" : "Nuevo"} usuario</h2><label class="campo">Nombre<input id="us-n" name="nombre" value="${e(u?.nombre)}" required></label>
      <label class="campo">Correo<small>${u ? "No se puede cambiar" : "Recibirá un enlace para crear su contraseña"}</small><input id="us-c" name="email" type="email" value="${e(u?.email)}" ${u ? "readonly" : "required"}></label>
      <label class="campo">WhatsApp<small>Opcional, para enviarle alertas</small><input id="us-t" name="telefono" type="tel" value="${e(u?.telefono)}"></label>
      <label class="campo">Rol<select id="us-r" name="rol">${Object.entries(ROLES).map(([k, t]) => `<option value="${k}" ${k === (u?.rol || "supervisor") ? "selected" : ""}>${t}</option>`).join("")}</select></label>${chkActivo(u)}${botones()}</form>`, { id: u?.id, u });
  },
  cargarBase() {
    alm.guardar([...AREAS_BASE.map(({ id, nombre, packing }, k) => ({ col: "areas", id, data: { nombre, packing, orden: k, activo: true } })),
      ...CHECKLISTS_BASE.map((c, k) => ({ col: "checklists", id: c.id, data: { nombre: c.nombre, area: c.area, packing: c.packing || "", orden: k, activo: true, items: c.items.map((t, n) => ({ id: "p" + (n + 1), t })) } }))]);
    aviso("Áreas y checklists cargados. Puedes ajustarlos en Más.");
  },
  rolDemo(d) { S.yo.rol = d.id; pintar(); aviso("Ahora ves la app como " + ROLES[d.id].toLowerCase() + "."); },
  async vaciarDemo() { if (await preguntar("¿Borrar inspecciones y hallazgos de ejemplo?", "Borrar", true)) { alm.guardar([...S.inspecciones.map(x => ["inspecciones", x.id]), ...S.hallazgos.map(x => ["hallazgos", x.id])].map(([col, id]) => ({ col, id, borrar: true }))); pestana("inicio"); } },
  async salir() { guardarYa(); if (await preguntar("¿Cerrar sesión en este equipo?", "Cerrar sesión")) alm.salir(); },
  async recuperar() {
    const m = $("#en-correo").value.trim();
    if (!m) return aviso("Escribe tu correo y vuelve a tocar el enlace.");
    try { await alm.recuperar(m); aviso("Si el correo está registrado, llegará un enlace para crear tu contraseña."); } catch (x) { aviso(x.code === "auth/network-request-failed" ? "Sin conexión." : "No se pudo enviar el correo. Revisa la dirección."); }
  },
};
const chkActivo = x => x ? `<label class="fila"><input type="checkbox" name="activo" ${x.activo !== false ? "checked" : ""} style="width:24px;height:24px"> Activo</label>` : "";
const botones = () => '<div class="acciones"><button type="button" class="btn" data-a="cerrarHoja">Cancelar</button><button class="btn p">Guardar</button></div>';
function borrarFotos(ids) { const l = (ids || []).filter(Boolean); if (l.length) alm.guardar(l.map(id => ({ col: "fotos", id, borrar: true }))); }
function pintarFotosForm() { $("#ha-fotos").innerHTML = fotosForm(hoja.h.fotos); fotosEnPantalla(); }

const FORMULARIOS = {
  async entrar(d) {
    try { await alm.entrar(d.email.trim(), d.clave); }
    catch (x) { aviso(x.code === "auth/network-request-failed" ? "Sin conexión. El primer ingreso necesita internet." : x.code === "auth/too-many-requests" ? "Demasiados intentos. Espera unos minutos." : "Correo o contraseña incorrectos."); }
  },
  empezar(d) {
    const c = hoja.c, a = por(S.areas, d.areaId);
    S.insp = { id: nuevoId(), folio: folio("I"), estado: "borrador", fecha: ahora(), checklistId: c.id, checklistNombre: c.nombre, items: structuredClone(c.items), respuestas: {},
      areaId: a.id, areaNombre: a.nombre, inspectorUid: S.yo.uid, inspectorNombre: S.yo.nombre, observaciones: "", receptor: "", dispositivo: idDispositivo };
    S.marcarFaltas = false;
    cerrarHoja();
    S.pila = [{ v: "inicio" }];
    ir("llenar");
  },
  hallazgo(d) {
    const x = hoja, h = { ...x.h, descripcion: d.descripcion.trim(), medida: d.medida.trim(), responsable: d.responsable.trim(), plazo: d.plazo };
    if (!h.descripcion) return aviso("Describe lo observado.");
    borrarFotos(x.quitadas);
    if (x.itemId) {
      const { descripcion, medida, responsable, plazo, prob, cons, nivel, fotos } = h;
      S.insp.respuestas[x.itemId] = { r: "NC", h: { descripcion, medida, responsable, plazo, prob, cons, nivel, fotos } };
      cerrarHoja(); guardarPronto(); return pintarItem(x.itemId);
    }
    const area = { areaId: d.areaId, areaNombre: por(S.areas, d.areaId).nombre };
    if (x.id) {
      const { descripcion, medida, responsable, plazo, prob, cons, nivel, fotos } = h;
      alm.guardar([{ col: "hallazgos", id: x.id, parcial: { descripcion, medida, responsable, plazo, prob, cons, nivel, fotos, ...area }, evento: evento("Hallazgo editado", `Nivel ${NIVELES[nivel].t.toLowerCase()}, plazo ${dia(plazo)}`) }]);
      S.sucio = true; cerrarHoja(); return aviso("Cambios guardados.");
    }
    const id = nuevoId();
    alm.guardar([{ col: "hallazgos", id, data: nuevoHallazgoDoc(h, area) }]);
    cerrarHoja(); ir("hallazgo", { id }); aviso("Hallazgo reportado.");
  },
  corregir(d) {
    borrarFotos(hoja.quitadas);
    alm.guardar([{ col: "hallazgos", id: hAct().id, parcial: { estado: "corregido", correccion: { nota: d.nota.trim(), fotos: hoja.h.fotos, fecha: ahora(), por: S.yo.nombre, uid: S.yo.uid } }, evento: evento("Corrección informada", d.nota.trim()) }]);
    S.sucio = true; cerrarHoja(); aviso("Enviado a verificación.");
  },
  rechazar(d) {
    alm.guardar([{ col: "hallazgos", id: hAct().id, parcial: { estado: "abierto" }, evento: evento("Corrección rechazada", d.nota.trim()) }]);
    S.sucio = true; cerrarHoja(); aviso("Devuelto al responsable.");
  },
  area(d) { alm.guardar([{ col: "areas", id: hoja.id || nuevoId(), data: { nombre: d.nombre.trim(), packing: d.packing, orden: hoja.a?.orden ?? S.areas.length, activo: hoja.a ? !!d.activo : true } }]); S.sucio = true; cerrarHoja(); },
  async usuario(d, f) {
    const u = hoja.u, b = f.querySelector(".btn.p");
    if (u) {
      if (u.id === S.yo.uid && (!d.activo || d.rol !== "admin")) return aviso("No puedes quitarte a ti mismo el acceso de administrador.");
      alm.guardar([{ col: "users", id: u.id, parcial: { nombre: d.nombre.trim(), telefono: d.telefono.trim(), rol: d.rol, activo: !!d.activo } }]);
      S.sucio = true; return cerrarHoja();
    }
    b.disabled = true;
    try {
      const email = d.email.trim().toLowerCase(), uid = await alm.crearCuenta(email);
      alm.guardar([{ col: "users", id: uid, data: { nombre: d.nombre.trim(), email, telefono: d.telefono.trim(), rol: d.rol, activo: true } }]);
      S.sucio = true; cerrarHoja();
      try { await alm.recuperar(email); aviso("Usuario creado. Le llegará un correo para definir su contraseña."); }
      catch { aviso("Usuario creado, pero no se pudo enviar el correo. Puede pedirlo desde el inicio de sesión."); }
    } catch (x) { b.disabled = false; aviso(x.code === "auth/email-already-in-use" ? "Ese correo ya tiene una cuenta." : "No se pudo crear: " + (x.code || x.message)); }
  },
  empresa(d) { guardarEmpresa({ nombre: d.nombre.trim(), planta: d.planta.trim() }); S.alertas = { correos: d.correos.trim(), telefono: d.telefono.trim() }; alm.guardar([{ col: "config", id: "alertas", data: S.alertas }]); aviso("Datos guardados."); },
};
function guardarEmpresa(x) { S.empresa = { ...S.empresa, ...x }; const { id, ...data } = S.empresa; alm.guardar([{ col: "config", id: "empresa", data }]); }

function guardarPermisos(p) { S.permisos = structuredClone(p); alm.guardar([{ col: "config", id: "permisos", data: S.permisos }]); pintar(false, true); }

/* ---------- Envío de informes y alertas ---------- */
const numeroWa = t => { const n = String(t || "").replace(/\D/g, ""); return n.length === 9 ? "56" + n : n; };
const correosDe = t => String(t || "").split(/[\s,;]+/).filter(x => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(x));
function mensajeAlerta(i, hs) {
  const l = hs.slice().sort((a, b) => b.prob * b.cons - a.prob * a.cons), emp = [S.empresa.nombre, S.empresa.planta].filter(Boolean).join(", ");
  const det = l.map((h, k) => `${l.length > 1 ? k + 1 + ". " : ""}${NIVELES[h.nivel].t.toUpperCase()}: ${h.descripcion}\nMedida: ${h.medida || "por definir"}\nResponsable: ${h.responsable || "por asignar"}. Plazo: ${dia(h.plazo)}`).join("\n\n");
  if (!i) return `Alerta de seguridad ${l[0].folio}\n${emp}\nÁrea: ${l[0].areaNombre}\n\n${det}`;
  return `Inspección ${i.folio}: ${i.checklistNombre}\n${emp}\nÁrea: ${i.areaNombre}. Fecha: ${diaHora(i.fecha)}\nInspector: ${i.inspectorNombre}\nCumplimiento: ${cuenta(i).pct ?? "-"}%\n\n${l.length ? `${plural(l.length, "hallazgo", "hallazgos")} por corregir:\n\n${det}` : "Sin hallazgos."}`;
}
async function hojaEnviar(i, hs) {
  const resp = activos(S.users).filter(u => hs.some(h => h.responsable && h.responsable === u.nombre));
  const correos = [...new Set([...correosDe(S.alertas.correos), ...resp.map(u => u.email)])].join(", ");
  const tel = S.alertas.telefono || resp.find(u => u.telefono)?.telefono || "";
  const peor = hs.slice().sort((a, b) => b.prob * b.cons - a.prob * a.cons)[0];
  const asunto = i ? `Inspección ${i.folio}, ${i.areaNombre}: ${hs.length ? plural(hs.length, "hallazgo", "hallazgos") : "sin hallazgos"}` : `Alerta ${peor.folio}, ${peor.areaNombre}: riesgo ${NIVELES[peor.nivel].t.toLowerCase()}`;
  abrirHoja(`<div class="cuerpo"><h2>${i ? "Enviar informe" : "Enviar alerta"}</h2>
    <label class="campo">Mensaje<textarea id="en-msj" rows="7">${e(mensajeAlerta(i, hs))}</textarea></label>
    <p class="suave" id="en-est" role="status">Preparando el PDF…</p>
    <button class="btn p" data-a="compartirPdf" id="en-comp" hidden>Compartir PDF por WhatsApp o correo</button>
    <button class="btn" data-a="bajarPdf" id="en-baja" disabled>Descargar PDF</button>
    <section class="separa"><h3>Enviar solo el mensaje, sin PDF</h3>
    <label class="campo">WhatsApp<small>Vacío: eliges el contacto o grupo en WhatsApp</small><input id="en-tel" type="tel" list="tels" value="${e(tel)}" autocomplete="off"></label><datalist id="tels">${activos(S.users).filter(u => u.telefono).map(u => `<option value="${e(u.telefono)}">${e(u.nombre)}</option>`).join("")}</datalist>
    <a class="btn" id="en-wa" target="_blank" rel="noopener">Abrir WhatsApp</a>
    <label class="campo">Correos<input id="en-cor" inputmode="email" autocapitalize="none" value="${e(correos)}" autocomplete="off"></label>
    <a class="btn" id="en-mail">Abrir correo</a></section>
    <button class="btn" data-a="cerrarHoja">Cerrar</button></div>`, { asunto });
  enlacesEnvio();
  const ctx = hoja;
  try {
    const blob = await crearPdf({ empresa: S.empresa, i, hs, foto: async id => cacheFotos.get(id) || alm.foto(id) });
    if (hoja !== ctx) return;
    ctx.archivo = new File([blob], `${i ? "Inspeccion" : "Alerta"}-${(i || peor).folio}.pdf`, { type: "application/pdf" });
    let comparte = false;
    try { comparte = !window.DEMO_PUBLICADA && !!navigator.canShare?.({ files: [ctx.archivo] }); } catch { /* no disponible */ }
    $("#en-comp").hidden = !comparte; $("#en-baja").disabled = false;
    if (!comparte) $("#en-baja").classList.add("p");
    $("#en-est").textContent = comparte ? "PDF listo. Al compartir eliges WhatsApp, Gmail u otra app y va adjunto."
      : window.DEMO_PUBLICADA ? "PDF listo. En la app instalada aparece además el botón para compartirlo directo por WhatsApp o correo." : "PDF listo. Descárgalo y adjúntalo a tu mensaje.";
  } catch (x) { console.error(x); if (hoja === ctx) $("#en-est").textContent = "No se pudo generar el PDF: " + x.message; }
}
function enlacesEnvio() {
  const m = $("#en-msj").value, q = encodeURIComponent;
  $("#en-wa").href = `https://wa.me/${numeroWa($("#en-tel").value)}?text=${q(m)}`;
  $("#en-mail").href = `mailto:${correosDe($("#en-cor").value).map(q).join(",")}?subject=${q(hoja.asunto)}&body=${q(m.replace(/\n/g, "\r\n"))}`;
}
const descargasDemo = window.DEMO_PUBLICADA ? Promise.resolve(window.claude?.use?.("downloads")).catch(() => null) : null;
async function bajarArchivo(blob, nombre) {
  if (window.DEMO_PUBLICADA) {
    const d = await descargasDemo;
    if (!d) return aviso("Esta vista no permite descargas. En la app instalada sí funciona.");
    try { await d.save({ filename: nombre, data: blob }); } catch { aviso("No se descargó el archivo."); }
    return;
  }
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob); a.download = nombre; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}

/* ---------- Eventos ---------- */
document.addEventListener("click", ev => {
  const b = ev.target.closest("[data-a]");
  if (b) ACCIONES[b.dataset.a]?.(b.dataset, b);
});
document.addEventListener("keydown", ev => { if (ev.key === "Enter" && ev.target.matches("img[data-a]")) ev.target.click(); });
document.addEventListener("submit", ev => {
  const f = ev.target.dataset.f;
  if (!f) return;
  ev.preventDefault();
  FORMULARIOS[f](Object.fromEntries(new FormData(ev.target)), ev.target);
});
document.addEventListener("change", async ev => {
  const t = ev.target;
  if (t.dataset.permiso) { const l = new Set(S.permisos[S.rolP]); t.checked ? l.add(t.dataset.permiso) : l.delete(t.dataset.permiso); guardarPermisos({ ...S.permisos, [S.rolP]: [...l] }); }
  if (t.id === "fi-area") { S.filtro.area = t.value; t.blur(); pintar(); }
  if (t.id === "ha-plazo") hoja.plazoManual = true;
  if (t.matches("[data-subir]")) {
    const ctx = hoja;
    for (const a of [...t.files]) {
      try {
        const data = await comprimir(a, 1200, 330000);
        if (hoja !== ctx) return;
        const id = guardarImagen(data, "evidencia"); ctx.h.fotos.push(id); ctx.nuevas.push(id);
      } catch (x) { aviso(x.message); }
    }
    if (hoja === ctx) pintarFotosForm();
  }
  if (t.matches("[data-logo]") && t.files[0]) {
    try { guardarEmpresa({ logo: await comprimir(t.files[0], 400, 200000, "image/png") }); t.blur(); pintar(); } catch (x) { aviso(x.message); }
  }
});
document.addEventListener("input", ev => {
  const t = ev.target, c = S.ck;
  if (c && t.dataset.ck) { c[t.dataset.ck] = t.type === "checkbox" ? t.checked : t.value; c.sucio = true; }
  if (c && t.dataset.cki) { c.items[+t.dataset.cki].t = t.value; c.sucio = true; }
  if (t.id === "in-obs" && S.insp) { S.insp.observaciones = t.value; guardarPronto(); }
  if (/^en-(msj|tel|cor)$/.test(t.id)) enlacesEnvio();
  if (ev.target.id !== "fi-q") return;
  S.filtro.q = ev.target.value;
  const n = document.createElement("div");
  n.innerHTML = VISTAS.hallazgos()[1];
  $("main").lastElementChild.replaceWith(n.lastElementChild);
});

/* ---------- Ejemplos de la demostración ---------- */
function ejemplos() {
  ACCIONES.cargarBase();
  const area = n => ({ areaId: AREAS_BASE.find(a => a.nombre === n).id, areaNombre: n });
  const defs = [["camaras", 3, { 2: [2, 4, "Alarma de persona encerrada no suena en cámara 2", "Reparar pulsador y probar con mantención", "Jefe de mantención", 0] }],
    ["goteras", 6, { 0: [4, 4, "Gotera cae sobre tablero eléctrico de la línea", "Cortar energía, cubrir tablero y sellar cubierta", "Jefe de mantención", -5], 4: [2, 2, "Canaleta tapada con hojas en sector norte", "Limpiar canaletas", "Encargado de patio", 9] }],
    ["presizer", 12, { 1: [2, 4, "Falta tapa de cadena en costado derecho", "Fabricar e instalar protección", "Jefe de mantención", -9, "corregido"] }],
    ["caminos", 20, { 0: [2, 2, "Hoyo en acceso a romana", "Rellenar y compactar", "Encargado de patio", -8, "cerrado"], 2: [2, 2, "Cruce peatonal sin demarcación visible", "Repintar cruce", "Encargado de patio", 4] }],
    ["linea-manzanas", 2, { 11: [2, 2, "Agua y fruta en el piso junto a la calibradora", "Limpiar y reparar fuga de canal", "Jefe de línea", 6] }, "Línea 2 de manzanas"],
    ["linea-cerezas", 9, {}, "Línea de cerezas"],
    ["bodegas", 27, { 3: [1, 2, "Pasillo con pallets vacíos", "Retirar pallets", "Encargado de bodega", -14, "cerrado"] }]];
  const ops = [];
  for (const [ck, hace, malos, sector] of defs) {
    const c = CHECKLISTS_BASE.find(x => x.id === ck), f = masDias(-hace) + "T10:15", id = "ej-" + ck + (sector ? hace : "");
    const items = c.items.map((t, n) => ({ id: "p" + (n + 1), t }));
    ops.push({ col: "inspecciones", id, data: { folio: `I-${f.slice(2, 10).replace(/-/g, "")}-EJ`, estado: "cerrada", fecha: f, cerradaEl: masDias(-hace) + "T10:50", checklistId: ck, checklistNombre: c.nombre, items, respuestas: Object.fromEntries(items.map((it, n) => [it.id, { r: malos[n] ? "NC" : "C" }])), ...area(sector || c.area), inspectorUid: "ej", inspectorNombre: "Prevencionista (ejemplo)", observaciones: "", receptor: "" } });
    for (const [n, [prob, cons, descripcion, medida, responsable, plazo, estado = "abierto"]] of Object.entries(malos)) {
      const cf = masDias(-hace + 4) + "T16:00", corr = estado !== "abierto" ? { nota: "Trabajo realizado y zona despejada", fecha: cf, por: responsable, fotos: [] } : undefined;
      ops.push({ col: "hallazgos", id: `${id}-${n}`, data: { folio: `H-${f.slice(2, 10).replace(/-/g, "")}-E${n}`, fecha: f, estado, prob, cons, nivel: nivelDe(prob, cons), descripcion, medida, responsable, plazo: masDias(plazo), fotos: [], correccion: corr, inspeccionId: id, item: c.items[n], ...area(sector || c.area), creadoPorUid: "ej", creadoPorNombre: "Prevencionista (ejemplo)",
        historial: [{ fecha: f, por: "Prevencionista (ejemplo)", t: "Hallazgo reportado" }, ...(corr ? [{ fecha: cf, por: responsable, t: "Corrección informada", nota: corr.nota }] : []), ...(estado === "cerrado" ? [{ fecha: masDias(-hace + 5) + "T09:00", por: "Prevencionista (ejemplo)", t: "Verificado y cerrado" }] : [])] } });
    }
  }
  alm.guardar([...ops, { col: "config", id: "empresa", data: EMPRESA_BASE }]);
}

/* ---------- Arranque ---------- */
let bajas = [], oyendo = false;
function escuchar() {
  if (oyendo) return;
  oyendo = true;
  bajas.push(alm.oirDoc("config", "permisos", d => { S.permisos = d || PERMISOS_BASE; if (S.yo && ruta().v === "inicio") pintar(); }),
    alm.oirDoc("config", "alertas", d => { S.alertas = d || {}; }));
  const orden = (a, b) => (a.orden ?? 0) - (b.orden ?? 0);
  for (const col of ["areas", "checklists", "users", "inspecciones", "hallazgos"])
    bajas.push(alm.oir(col, (l, deCache) => { if (!deCache) S.confirmado[col] = true; S[col] = col === "areas" || col === "checklists" ? l.sort(orden) : l; if (!["llenar", "firmar", "nueva", "empresa", "checklist"].includes(ruta().v)) pintar(); cargarBaseSiFalta(); }));
}
// Primer ingreso de un administrador: deja los checklists y áreas iniciales para todos los usuarios.
// Solo si el servidor confirmó que ambos están vacíos, para no pisar cambios ya hechos.
const baseVacia = () => S.confirmado.areas && S.confirmado.checklists && !S.areas.length && !S.checklists.length;
function cargarBaseSiFalta() {
  separarPackings();
  separarChecklists();
  if (alm.modo !== "firebase" || S.yo?.rol !== "admin" || S.baseCargada || !baseVacia()) return;
  S.baseCargada = true;
  ACCIONES.cargarBase();
}
// Plantas cargadas antes de separar cerezas y manzanas: agrega las líneas y clasifica las áreas una vez.
// No borra nada: "Líneas de proceso" queda inactiva y conserva su historial.
function separarPackings() {
  if (S.yo?.rol !== "admin" || S.separado || !S.confirmado.areas || !S.areas.length || S.areas.some(a => a.packing !== undefined)) return;
  S.separado = true;
  const ops = S.areas.map(a => { const b = AREAS_BASE.find(x => x.id === a.id && x.nombre === a.nombre); return { col: "areas", id: a.id, parcial: { packing: b?.packing || "", ...(b ? { orden: AREAS_BASE.indexOf(b) } : {}), ...(a.id === "area-04" && a.nombre === "Líneas de proceso" ? { activo: false } : {}) } }; });
  AREAS_BASE.forEach(({ id, nombre, packing }, orden) => { if (id.startsWith("linea-") && !por(S.areas, id)) ops.push({ col: "areas", id, data: { nombre, packing, orden, activo: true } }); });
  alm.guardar(ops);
}
// Lo mismo con los checklists: agrega uno de línea por especie y deja el presizer en manzanas.
// "Líneas de proceso" se desactiva solo si nadie le cambió los puntos.
function separarChecklists() {
  if (S.yo?.rol !== "admin" || S.separadoCk || !S.confirmado.areas || !S.confirmado.checklists || !S.checklists.length || S.checklists.some(c => c.packing !== undefined)) return;
  S.separadoCk = true;
  const ops = S.checklists.map(c => {
    const k = CHECKLISTS_BASE.findIndex(x => x.id === c.id && x.nombre === c.nombre), deFabrica = c.id === "lineas" && c.items.length === 9 && c.items[0].t.startsWith("Paradas de emergencia") && c.items[8].t.startsWith("Limpieza y desatasco");
    return { col: "checklists", id: c.id, parcial: { packing: CHECKLISTS_BASE[k]?.packing || "", ...(k >= 0 ? { orden: k } : {}), ...(deFabrica ? { activo: false } : {}) } };
  });
  CHECKLISTS_BASE.forEach((c, orden) => { if (c.id.startsWith("linea-") && !por(S.checklists, c.id)) ops.push({ col: "checklists", id: c.id, data: { nombre: c.nombre, area: c.area, packing: c.packing, orden, activo: true, items: c.items.map((t, n) => ({ id: "p" + (n + 1), t })) } }); });
  const pz = por(S.areas, "area-03");
  if (pz?.nombre === "Presizer" && !pz.packing) ops.push({ col: "areas", id: pz.id, parcial: { packing: "Manzanas" } });
  alm.guardar(ops);
}
function dejarDeEscuchar() { bajas.forEach(f => f?.()); bajas = []; oyendo = false; Object.assign(S, { confirmado: {}, baseCargada: false, separado: false, separadoCk: false, areas: [], checklists: [], users: [], inspecciones: [], hallazgos: [] }); }

(async () => {
  try { history.pushState({ app: 1 }, ""); } catch { /* vista previa sin historial */ }
  const conFirebase = !!FIREBASE_CONFIG.apiKey;
  try { alm = conFirebase ? await almacenFirebase(FIREBASE_CONFIG, alError) : await almacenDemo(); }
  catch (x) { console.error(x); $("#app").innerHTML = `<main><h1>No se pudo conectar</h1><p>Revisa la conexión y los datos de firebase-config.js. El primer ingreso necesita internet.</p></main>`; return; }
  if (alm.modo === "demo") {
    S.cuenta = { uid: "demo" };
    S.yo = { uid: "demo", nombre: "Usuario de prueba", rol: "admin" };
    if (alm.nuevo) ejemplos();
    alm.oirDoc("config", "empresa", d => {
      // Demos abiertas antes del cambio de empresa: actualiza el nombre inicial y conserva lo demás
      if (d?.planta === "Planta de packing") { d = { ...d, ...EMPRESA_BASE }; alm.guardar([{ col: "config", id: "empresa", data: d }]); }
      S.empresa = d || EMPRESA_BASE; });
    escuchar(); pintar(true); $("#aviso").classList.remove("on");
    return;
  }
  alm.oirDoc("config", "empresa", d => { S.empresa = d || EMPRESA_BASE; if (S.cuenta !== undefined) pintar(); });
  let bajaPerfil;
  alm.sesion(u => {
    bajaPerfil?.(); S.cuenta = u;
    if (!u) { S.yo = null; S.insp = null; dejarDeEscuchar(); S.pila = [{ v: "inicio" }]; return pintar(true); }
    bajaPerfil = alm.oirDoc("users", u.uid, (d, deCache) => {
      if (!d && deCache) return; // aún sin respuesta del servidor
      if (!d || d.activo !== true || !ROLES[d.rol]) { S.sinPerfil = d ? "inactivo" : "falta"; S.yo = null; dejarDeEscuchar(); return pintar(true); }
      const primera = !S.yo;
      S.yo = { ...d, uid: u.uid };
      escuchar();
      if (primera || !["llenar", "firmar"].includes(ruta().v)) pintar(primera);
    });
  });
  if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("sw.js").catch(console.error);
})();
