// Náutica Salvamar · presupuestos y facturas (adaptada de Metalsang). Todo se guarda en el propio móvil (localStorage).
"use strict";

const CLAVE = "salvamar_v1";
const $ = (id) => document.getElementById(id);

const ESTADOS = {
  presupuesto: [["pendiente", "Pendiente"], ["aceptado", "Aceptado"], ["rechazado", "Rechazado"]],
  factura: [["pendiente", "Sin cobrar"], ["cobrada", "Cobrada"]],
};

let datos = cargar();
let actual = null;      // documento que se está editando
let filtro = "todos";
let logoDataURL = null;

// ---------- guardar y cargar ----------
function cargar() {
  try {
    const d = JSON.parse(localStorage.getItem(CLAVE));
    if (d && Array.isArray(d.docs)) { if (!Array.isArray(d.barcos)) d.barcos = []; return d; }
  } catch (e) { /* datos rotos: empezamos de cero */ }
  return { docs: [], barcos: [], empresa: { iva: 21, validez: 30 } };
}
function persistir() {
  localStorage.setItem(CLAVE, JSON.stringify(datos));
}
if (navigator.storage && navigator.storage.persist) navigator.storage.persist();

// ---------- utilidades ----------
const euros = (n) => new Intl.NumberFormat("es-ES", { style: "currency", currency: "EUR", useGrouping: "always" }).format(n || 0);
function numero(txt) {
  if (typeof txt === "number") return txt;
  let s = String(txt || "").replace(/[€\s]/g, "");
  if (s.includes(",")) s = s.replace(/\./g, "").replace(",", ".");
  else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, ""); // "1.200" = mil doscientos
  const n = parseFloat(s);
  return isNaN(n) ? 0 : n;
}
const hoy = () => new Date().toISOString().slice(0, 10);
const fechaES = (iso) => (iso ? iso.split("-").reverse().join("/") : "");
function aviso(txt) {
  const a = $("aviso");
  a.textContent = txt;
  a.classList.add("ver");
  clearTimeout(aviso.t);
  aviso.t = setTimeout(() => a.classList.remove("ver"), 2200);
}
function siguienteNumero(tipo, fecha) {
  const pre = (tipo === "factura" ? "F" : "P") + "-" + (fecha || hoy()).slice(0, 4) + "-";
  let max = 0;
  datos.docs.forEach((d) => {
    if (d.numero && d.numero.startsWith(pre)) max = Math.max(max, parseInt(d.numero.slice(pre.length)) || 0);
  });
  return pre + String(max + 1).padStart(3, "0");
}
function cantidad(l) { const c = numero(l.cant); return String(l.cant ?? "").trim() === "" ? 1 : c; }
function totalLinea(l) { return cantidad(l) * numero(l.precio); }
function calcular(d) {
  const base = d.lineas.reduce((s, l) => s + totalLinea(l), 0);
  const conImportes = true;
  const iva = d.conIva ? base * numero(d.iva) / 100 : 0;
  return { base, iva, total: base + iva, conImportes };
}

// ---------- vistas ----------
function mostrar(vista) {
  ["lista", "editor", "ajustes", "barcos", "barco"].forEach((v) => $("vista-" + v).classList.toggle("oculta", v !== vista));
  $("ir-lista").classList.toggle("activo", vista === "lista" || vista === "editor");
  $("ir-barcos").classList.toggle("activo", vista === "barcos" || vista === "barco");
  $("ir-ajustes").classList.toggle("activo", vista === "ajustes");
  if (vista === "barco") crecer($("b-notas"));
  document.body.classList.toggle("editando", vista === "editor");
  window.scrollTo(0, 0);
  if (vista === "editor") document.querySelectorAll(".hoja textarea").forEach(crecer);
}

function pintarLista() {
  const q = $("buscar").value.trim().toLowerCase();
  const docs = datos.docs
    .filter((d) => filtro === "todos" || d.tipo === filtro)
    .filter((d) => !q || [d.numero, d.cliente.nombre, ...d.lineas.map((l) => l.concepto)].join(" ").toLowerCase().includes(q))
    .sort((a, b) => b.fecha.localeCompare(a.fecha) || b.id.localeCompare(a.id));
  const cont = $("lista");
  cont.innerHTML = "";
  docs.forEach((d) => {
    const { total } = calcular(d);
    const est = ESTADOS[d.tipo].find((e) => e[0] === d.estado);
    const clase = d.estado === "aceptado" || d.estado === "cobrada" ? "ok" : d.estado === "rechazado" ? "no" : "";
    const el = document.createElement("div");
    el.className = "doc" + (d.tipo === "factura" ? " es-factura" : "");
    el.innerHTML = `
      <div class="izq">
        <div class="cli"></div>
        <div class="sub"></div>
      </div>
      <div class="der">
        <div class="imp">${euros(total)}</div>
        <span class="etiqueta ${d.tipo === "factura" ? "factura" : "presu"}">${d.tipo === "factura" ? "Factura" : "Presupuesto"}</span>
        <span class="etiqueta ${clase}">${est ? est[1] : ""}</span>
      </div>`;
    el.querySelector(".cli").textContent = d.cliente.nombre || "(sin cliente)";
    el.querySelector(".sub").textContent = d.numero + " · " + fechaES(d.fecha) + (d.lineas[0] && d.lineas[0].concepto ? " · " + d.lineas[0].concepto : "");
    el.onclick = () => abrir(d.id);
    cont.appendChild(el);
  });
  $("vacio").style.display = docs.length ? "none" : "block";
}

// ---------- editor ----------
function nuevo(tipo) {
  const e = datos.empresa;
  actual = {
    id: Date.now().toString(36),
    tipo,
    numero: siguienteNumero(tipo),
    fecha: hoy(),
    estado: "pendiente",
    cliente: { nombre: "", embarcacion: "", direccion: "", nif: "", tel: "" },
    lineas: [{ cant: "1", concepto: "", descripcion: "", precio: "" }],
    conIva: true,
    iva: e.iva ?? 21,
    baseManual: "",
    notas: "",
    nuevo: true,
  };
  rellenarEditor();
  mostrar("editor");
}
function abrir(id) {
  actual = JSON.parse(JSON.stringify(datos.docs.find((d) => d.id === id)));
  rellenarEditor();
  mostrar("editor");
}
function rellenarEditor() {
  const d = actual;
  const e = datos.empresa;
  const fac = d.tipo === "factura";
  $("titulo-editor").textContent = (fac ? "Factura " : "Presupuesto ") + (d.nuevo ? "nuevo" : d.numero);
  $("h-tipo").textContent = fac ? "FACTURA" : "PRESUPUESTO";
  $("d-numero").value = d.numero;
  $("d-fecha").value = d.fecha;
  $("d-estado").innerHTML = ESTADOS[d.tipo].map(([v, t]) => `<option value="${v}">${t}</option>`).join("");
  $("d-estado").value = d.estado;
  $("c-nombre").value = d.cliente.nombre;
  $("c-embarcacion").value = d.cliente.embarcacion || "";
  $("c-direccion").value = d.cliente.direccion;
  $("c-nif").value = d.cliente.nif;
  $("c-tel").value = d.cliente.tel;
  $("d-con-iva").checked = d.conIva;
  $("d-iva").value = d.iva;
  $("d-notas").value = d.notas;
  crecer($("d-notas"));
  // datos de la empresa, como salen en el PDF
  const emp = $("h-empresa");
  emp.innerHTML = "";
  const lineasEmp = [e.nombre, e.direccion, e.nif ? "NIF: " + e.nif : "", e.tel ? "TEL.: " + e.tel : "", e.correo].filter(Boolean);
  if (lineasEmp.length) lineasEmp.forEach((t) => { const x = document.createElement("div"); x.textContent = t; emp.appendChild(x); });
  else emp.innerHTML = '<div class="falta">Faltan los datos de tu empresa: ponlos en ⚙ Empresa.</div>';
  const pie = [];
  if (!fac && e.validez) pie.push("Presupuesto válido durante " + e.validez + " días desde la fecha indicada.");
  if (fac && e.iban) pie.push("Forma de pago: transferencia a la cuenta " + e.iban);
  $("h-pie").textContent = pie.join(" ");
  $("a-factura").style.display = fac ? "none" : "";
  $("borrar").style.display = d.nuevo ? "none" : "";
  $("duplicar").style.display = d.nuevo ? "none" : "";
  // clientes ya usados, para autocompletar
  const nombres = [...new Set(datos.docs.map((x) => x.cliente.nombre).filter(Boolean))];
  $("clientes").innerHTML = nombres.map((n) => `<option value="${n.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;")}">`).join("");
  pintarLineas();
}
// las cajas de texto crecen al escribir
function crecer(t) { t.style.height = "auto"; t.style.height = t.scrollHeight + "px"; }
// al salir de un importe, lo dejamos bonito: 1200 -> 1.200,00 €
function ponerBonito(inp) { const n = numero(inp.value); inp.value = n ? euros(n) : ""; }
function pintarLineas(enfocar) {
  const cont = $("lineas");
  cont.innerHTML = "";
  actual.lineas.forEach((l, i) => {
    const el = document.createElement("div");
    el.className = "h-linea";
    el.innerHTML = `
      <div class="h-l-sup">
        <input class="l-cant h-cant" inputmode="decimal" placeholder="1">
        <input class="l-concepto" placeholder="Concepto (ej.: Cambio de aceite motor)">
        <input class="l-precio h-imp" inputmode="decimal" placeholder="0,00 €">
        ${actual.lineas.length > 1 ? '<button class="quitar" title="Quitar">×</button>' : ""}
      </div>
      <textarea class="l-descripcion" rows="1" placeholder="Detalle (opcional): referencia del repuesto, horas…"></textarea>
      <div class="h-l-inf">Total línea <span class="l-total"></span></div>`;
    const c = el.querySelector(".l-concepto"), de = el.querySelector(".l-descripcion"), im = el.querySelector(".l-precio"), ca = el.querySelector(".l-cant"), tl = el.querySelector(".l-total");
    const ponTotal = () => { tl.textContent = euros(totalLinea(l)); };
    ca.value = l.cant ?? "1";
    c.value = l.concepto;
    de.value = l.descripcion;
    im.value = numero(l.precio) ? euros(numero(l.precio)) : (l.precio || "");
    ponTotal();
    ca.oninput = () => { l.cant = ca.value; ponTotal(); pintarTotales(); };
    c.oninput = () => { l.concepto = c.value; };
    de.oninput = () => { l.descripcion = de.value; crecer(de); };
    im.oninput = () => { l.precio = im.value; ponTotal(); pintarTotales(); };
    im.onblur = () => ponerBonito(im);
    const q = el.querySelector(".quitar");
    if (q) q.onclick = () => { actual.lineas.splice(i, 1); pintarLineas(); };
    cont.appendChild(el);
    crecer(de);
    if (enfocar && i === actual.lineas.length - 1) c.focus();
  });
  pintarTotales();
}
function pintarTotales() {
  leerEditor();
  const t = calcular(actual);
  const fac = actual.tipo === "factura";
  $("fila-iva").style.display = actual.conIva ? "" : "none";
  // si no ponen importe en cada trabajo, la base se escribe a mano (como en su modelo)
  $("t-base").textContent = euros(t.base);
  $("t-iva").textContent = euros(t.iva);
  $("t-total-txt").textContent = (fac ? "TOTAL A PAGAR" : "TOTAL PRESUPUESTO") + (actual.conIva ? " (IVA INCL.)" : " (SIN IVA)");
  $("t-total-hoja").textContent = euros(t.total);
  $("t-total").textContent = euros(t.total);
  $("bt-txt").textContent = actual.conIva ? "Total con IVA" : "Total sin IVA";
  document.querySelectorAll(".seg button").forEach((b) => b.classList.toggle("activo", (b.dataset.iva === "1") === actual.conIva));
}
function leerEditor() {
  const d = actual;
  d.numero = $("d-numero").value.trim();
  d.fecha = $("d-fecha").value || hoy();
  d.estado = $("d-estado").value;
  d.cliente = { nombre: $("c-nombre").value.trim(), embarcacion: $("c-embarcacion").value.trim(), direccion: $("c-direccion").value.trim(), nif: $("c-nif").value.trim(), tel: $("c-tel").value.trim() };
  d.conIva = $("d-con-iva").checked;
  d.iva = $("d-iva").value;
  d.notas = $("d-notas").value;
}
function guardarActual() {
  leerEditor();
  const d = actual;
  d.lineas = d.lineas.filter((l, i) => i === 0 || l.concepto || l.descripcion || numero(l.precio));
  const repetido = datos.docs.find((x) => x.numero === d.numero && x.id !== d.id);
  if (repetido) { aviso("Ese número ya existe"); return false; }
  delete d.nuevo;
  const i = datos.docs.findIndex((x) => x.id === d.id);
  if (i >= 0) datos.docs[i] = JSON.parse(JSON.stringify(d));
  else datos.docs.push(JSON.parse(JSON.stringify(d)));
  persistir();
  $("titulo-editor").textContent = (d.tipo === "factura" ? "Factura " : "Presupuesto ") + d.numero;
  $("borrar").style.display = "";
  $("duplicar").style.display = "";
  return true;
}

// al elegir un cliente ya usado, rellenamos sus datos
$("c-nombre").addEventListener("change", () => {
  const n = $("c-nombre").value.trim();
  const previo = [...datos.docs].reverse().find((x) => x.cliente.nombre === n);
  if (previo) {
    if (!$("c-embarcacion").value) $("c-embarcacion").value = previo.cliente.embarcacion || "";
    if (!$("c-direccion").value) $("c-direccion").value = previo.cliente.direccion;
    if (!$("c-nif").value) $("c-nif").value = previo.cliente.nif;
    if (!$("c-tel").value) $("c-tel").value = previo.cliente.tel;
  }
});

// ---------- PDF ----------
async function cargarLogo() {
  if (logoDataURL) return logoDataURL;
  const r = await fetch("img/logo.png");
  const b = await r.blob();
  logoDataURL = await new Promise((ok) => { const f = new FileReader(); f.onload = () => ok(f.result); f.readAsDataURL(b); });
  return logoDataURL;
}
async function hacerPDF(d) {
  const { jsPDF } = window.jspdf;
  const pdf = new jsPDF({ unit: "mm", format: "a4" });
  const e = datos.empresa;
  const T = calcular(d);
  const esFactura = d.tipo === "factura";
  const azul = [15, 16, 53];
  const celeste = [26, 115, 181];

  // franjas de sus colores arriba y abajo
  pdf.setFillColor(...azul).rect(0, 0, 210, 4, "F");
  pdf.setFillColor(...celeste).rect(0, 4, 210, 1.2, "F");
  pdf.setFillColor(...celeste).rect(0, 290.8, 210, 1.2, "F");
  pdf.setFillColor(...azul).rect(0, 292, 210, 5, "F");
  // logo
  try { pdf.addImage(await cargarLogo(), "PNG", 15, 10, 38, 30); } catch (err) { /* sin logo */ }

  // tipo, número y fecha a la derecha
  pdf.setTextColor(...azul);
  pdf.setFont("helvetica", "bold").setFontSize(20);
  pdf.text(esFactura ? "FACTURA" : "PRESUPUESTO", 195, 22, { align: "right" });
  pdf.setFont("helvetica", "normal").setFontSize(11);
  pdf.text("Nº " + d.numero, 195, 30, { align: "right" });
  pdf.text("Fecha: " + fechaES(d.fecha), 195, 36, { align: "right" });

  // datos de la empresa
  pdf.setTextColor(0);
  let y = 50;
  pdf.setFont("helvetica", "bold").setFontSize(10);
  [e.nombre, e.direccion, e.nif ? "NIF: " + e.nif : "", e.tel ? "TEL.: " + e.tel : "", e.correo].filter(Boolean).forEach((t) => { pdf.text(t, 15, y); y += 5.5; });

  // cliente
  y = Math.max(y + 4, 62);
  pdf.setDrawColor(200).setFillColor(245, 247, 250);
  const lineasCli = [d.cliente.nombre, d.cliente.nif ? "DNI/NIF: " + d.cliente.nif : "", d.cliente.embarcacion ? "Embarcación: " + d.cliente.embarcacion : "", d.cliente.direccion, d.cliente.tel ? "Tel.: " + d.cliente.tel : ""].filter(Boolean);
  const alto = 9 + lineasCli.length * 5.5;
  pdf.roundedRect(15, y, 180, alto, 2, 2, "FD");
  pdf.setTextColor(...azul).setFont("helvetica", "bold").setFontSize(9);
  pdf.text("CLIENTE", 19, y + 6);
  pdf.setTextColor(0).setFont("helvetica", "normal").setFontSize(10);
  lineasCli.forEach((t, i) => pdf.text(t, 19, y + 11.5 + i * 5.5));
  y += alto + 8;

  // tabla de trabajos
  pdf.setTextColor(...celeste).setFont("helvetica", "bold").setFontSize(10);
  pdf.text("DETALLE DE SERVICIOS Y REPUESTOS", 15, y - 2);
  pdf.setTextColor(0);
  const cab = [["CANT.", "DESCRIPCIÓN DEL CONCEPTO", "PRECIO UNIT.", "TOTAL"]];
  const filas = d.lineas.map((l) => [
    String(cantidad(l)).replace(".", ","),
    (l.concepto || "") + (l.descripcion ? "\n" + l.descripcion : ""),
    numero(l.precio) ? euros(numero(l.precio)) : "",
    numero(l.precio) ? euros(totalLinea(l)) : "",
  ]);
  pdf.autoTable({
    startY: y, head: cab, body: filas, theme: "grid",
    styles: { font: "helvetica", fontSize: 10, cellPadding: 3.5, lineColor: 0, lineWidth: 0.25, textColor: 0, valign: "top" },
    headStyles: { fillColor: azul, textColor: 255, fontStyle: "bold", halign: "center" },
    columnStyles: { 0: { cellWidth: 18, halign: "center" }, 2: { cellWidth: 32, halign: "right" }, 3: { cellWidth: 32, halign: "right", fontStyle: "bold" } },
    margin: { left: 15, right: 15 },
  });
  y = pdf.lastAutoTable.finalY + 12;

  // totales
  const etiqueta = esFactura ? "TOTAL A PAGAR" : "TOTAL PRESUPUESTO";
  if (d.conIva) {
    pdf.setFont("helvetica", "normal").setFontSize(11);
    pdf.text("SUBTOTAL (Base imponible)", 150, y, { align: "right" }); pdf.text(euros(T.base), 195, y, { align: "right" }); y += 7;
    pdf.text("IVA " + numero(d.iva) + " %", 150, y, { align: "right" }); pdf.text(euros(T.iva), 195, y, { align: "right" }); y += 3;
    pdf.setDrawColor(0).line(110, y, 195, y); y += 7;
    pdf.setFont("helvetica", "bold").setFontSize(13);
    pdf.text(etiqueta, 150, y, { align: "right" }); pdf.text(euros(T.total), 195, y, { align: "right" });
  } else {
    pdf.setFont("helvetica", "bold").setFontSize(13);
    pdf.text(etiqueta + " (SIN IVA)  ....  " + euros(T.total), 195, y, { align: "right" });
  }
  y += 14;

  // notas, validez y cuenta
  pdf.setFont("helvetica", "normal").setFontSize(9.5).setTextColor(60);
  const pie = [];
  if (d.notas) pie.push(d.notas);
  if (!esFactura && e.validez) pie.push("Presupuesto válido durante " + e.validez + " días desde la fecha indicada.");
  if (esFactura && e.iban) pie.push("Forma de pago: transferencia a la cuenta " + e.iban);
  pie.forEach((t) => {
    const partes = pdf.splitTextToSize(t, 180);
    if (y + partes.length * 5 > 285) { pdf.addPage(); y = 20; }
    pdf.text(partes, 15, y);
    y += partes.length * 5 + 2;
  });

  const nombre = (esFactura ? "Factura_" : "Presupuesto_") + d.numero + (d.cliente.nombre ? "_" + d.cliente.nombre.replace(/[^\wáéíóúñÁÉÍÓÚÑ]+/g, "_") : "") + ".pdf";
  return { blob: pdf.output("blob"), nombre };
}
async function enviarPDF() {
  if (!guardarActual()) return;
  const { blob, nombre } = await hacerPDF(actual);
  const archivo = new File([blob], nombre, { type: "application/pdf" });
  if (navigator.canShare && navigator.canShare({ files: [archivo] })) {
    try { await navigator.share({ files: [archivo], title: nombre }); return; }
    catch (err) { if (err.name === "AbortError") return; }
  }
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = nombre;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  aviso("PDF descargado");
}

// ---------- botones ----------
document.querySelectorAll(".chip").forEach((c) => c.onclick = () => {
  document.querySelectorAll(".chip").forEach((x) => x.classList.remove("activo"));
  c.classList.add("activo");
  filtro = c.dataset.filtro;
  pintarLista();
});
$("buscar").oninput = pintarLista;
$("nuevo-presupuesto").onclick = () => nuevo("presupuesto");
$("nueva-factura").onclick = () => nuevo("factura");
$("volver2").onclick = $("ir-lista").onclick = () => { pintarLista(); mostrar("lista"); };
$("volver").onclick = () => {
  if (actual && actual.barco && datos.barcos.some((b) => b.id === actual.barco)) abrirBarco(actual.barco);
  else { pintarLista(); mostrar("lista"); }
};
$("ir-ajustes").onclick = () => { rellenarAjustes(); mostrar("ajustes"); };
$("ir-barcos").onclick = $("volver3").onclick = () => { pintarBarcos(); mostrar("barcos"); };
$("anadir-linea").onclick = () => { actual.lineas.push({ cant: "1", concepto: "", descripcion: "", precio: "" }); pintarLineas(true); };
document.querySelectorAll(".seg button").forEach((b) => b.onclick = () => { $("d-con-iva").checked = b.dataset.iva === "1"; pintarTotales(); });
$("d-iva").oninput = pintarTotales;
$("d-notas").oninput = () => crecer($("d-notas"));
$("d-fecha").onchange = () => { if (actual.nuevo) $("d-numero").value = siguienteNumero(actual.tipo, $("d-fecha").value); };
$("guardar").onclick = () => { if (guardarActual()) aviso("Guardado"); };
$("pdf").onclick = enviarPDF;
$("a-factura").onclick = () => {
  $("d-estado").value = "aceptado";
  if (!guardarActual()) return;
  const p = actual;
  actual = JSON.parse(JSON.stringify(p));
  actual.id = Date.now().toString(36);
  actual.tipo = "factura";
  actual.fecha = hoy();
  actual.numero = siguienteNumero("factura");
  actual.estado = "pendiente";
  actual.notas = p.notas ? p.notas : "";
  actual.desde = p.numero;
  actual.nuevo = true;
  rellenarEditor();
  aviso("Factura creada desde " + p.numero + ". Revisa y guarda.");
};
$("duplicar").onclick = () => {
  if (!guardarActual()) return;
  actual = JSON.parse(JSON.stringify(actual));
  actual.id = Date.now().toString(36);
  actual.fecha = hoy();
  actual.numero = siguienteNumero(actual.tipo);
  actual.estado = "pendiente";
  actual.nuevo = true;
  rellenarEditor();
  aviso("Copia lista. Cambia lo que haga falta.");
};
$("borrar").onclick = () => {
  if (!confirm("¿Borrar " + actual.numero + "? No se puede deshacer.")) return;
  datos.docs = datos.docs.filter((x) => x.id !== actual.id);
  persistir();
  pintarLista();
  mostrar("lista");
  aviso("Borrado");
};

// ---------- ajustes ----------
const CAMPOS_EMPRESA = ["nombre", "direccion", "nif", "tel", "correo", "iban", "iva", "validez"];
function rellenarAjustes() {
  CAMPOS_EMPRESA.forEach((c) => { $("e-" + c).value = datos.empresa[c] ?? ""; });
}
$("guardar-ajustes").onclick = () => {
  CAMPOS_EMPRESA.forEach((c) => { datos.empresa[c] = $("e-" + c).value.trim(); });
  persistir();
  aviso("Datos guardados");
};
$("exportar").onclick = async () => {
  const nombre = "copia_salvamar_" + hoy() + ".json";
  const archivo = new File([JSON.stringify(datos, null, 1)], nombre, { type: "application/json" });
  if (navigator.canShare && navigator.canShare({ files: [archivo] })) {
    try { await navigator.share({ files: [archivo], title: nombre }); return; } catch (err) { if (err.name === "AbortError") return; }
  }
  const a = document.createElement("a");
  a.href = URL.createObjectURL(archivo);
  a.download = nombre;
  a.click();
};
$("importar").onchange = async (ev) => {
  const f = ev.target.files[0];
  if (!f) return;
  try {
    const d = JSON.parse(await f.text());
    if (!Array.isArray(d.docs)) throw new Error();
    if (!Array.isArray(d.barcos)) d.barcos = [];
    if (!confirm("Se cambiará lo que hay ahora por la copia (" + d.docs.length + " documentos y " + d.barcos.length + " barcos). ¿Seguir?")) return;
    datos = d;
    persistir();
    pintarLista();
    pintarContador();
    rellenarAjustes();
    aviso("Copia recuperada");
  } catch (err) {
    aviso("Ese archivo no es una copia válida");
  }
  ev.target.value = "";
};

// ---------- barcos: ficha con horas de motor y próxima revisión ----------
let barcoActual = null;
const DIAS_AVISO = 30;
function diasHasta(iso) {
  if (!iso) return null;
  const a = new Date(hoy() + "T00:00:00"), b = new Date(iso + "T00:00:00");
  return Math.round((b - a) / 86400000);
}
function tocaRevision(b) {
  const dias = diasHasta(b.proxima);
  const porHoras = numero(b.proximaHoras) > 0 && numero(b.horas) >= numero(b.proximaHoras) - 10;
  return (dias !== null && dias <= DIAS_AVISO) || porHoras;
}
function textoCuando(b) {
  const dias = diasHasta(b.proxima);
  const porHoras = numero(b.proximaHoras) > 0 && numero(b.horas) >= numero(b.proximaHoras) - 10;
  if (dias !== null && dias < 0) return { t: "Pasada hace " + (-dias) + (dias === -1 ? " día" : " días"), pasada: true };
  if (dias === 0) return { t: "Hoy", pasada: true };
  if (dias !== null && dias <= DIAS_AVISO) return { t: "En " + dias + (dias === 1 ? " día" : " días") + " · " + fechaES(b.proxima), pasada: false };
  if (porHoras) return { t: "Por horas (" + b.horas + " de " + b.proximaHoras + " h)", pasada: numero(b.horas) >= numero(b.proximaHoras) };
  return null;
}
const nombreBarco = (b) => [b.nombre, b.modelo, b.matricula].filter(Boolean).join(" · ");
function pintarContador() {
  const n = datos.barcos.filter(tocaRevision).length;
  $("contador-avisos").textContent = n;
  $("contador-avisos").classList.toggle("ver", n > 0);
}
function pintarBarcos() {
  pintarContador();
  // avisos arriba: los que tienen la revisión pasada o en los próximos 30 días
  const pend = datos.barcos.filter(tocaRevision).sort((a, b) => (a.proxima || "9999").localeCompare(b.proxima || "9999"));
  const av = $("avisos-revision");
  av.innerHTML = "";
  if (pend.length) {
    av.className = "avisos";
    av.innerHTML = "<h3>Toca revisión</h3>";
    pend.forEach((b) => {
      const c = textoCuando(b);
      const f = document.createElement("div");
      f.className = "fila";
      f.innerHTML = '<span></span><span class="cuando"></span>';
      f.children[0].textContent = (b.nombre || "(sin nombre)") + (b.dueno ? " · " + b.dueno : "");
      f.children[1].textContent = c ? c.t : "";
      if (c && c.pasada) f.children[1].classList.add("pasada");
      f.onclick = () => abrirBarco(b.id);
      av.appendChild(f);
    });
  } else av.className = "";
  const q = $("buscar-barco").value.trim().toLowerCase();
  const lista = datos.barcos
    .filter((b) => !q || [b.nombre, b.modelo, b.matricula, b.dueno, b.motor].join(" ").toLowerCase().includes(q))
    .sort((a, b) => (a.nombre || "").localeCompare(b.nombre || "", "es"));
  const cont = $("lista-barcos");
  cont.innerHTML = "";
  lista.forEach((b) => {
    const el = document.createElement("div");
    el.className = "doc barco";
    el.innerHTML = '<div class="izq"><div class="cli"></div><div class="sub"></div></div><div class="der"><div class="imp"></div></div>';
    el.querySelector(".cli").textContent = b.nombre || "(sin nombre)";
    el.querySelector(".sub").textContent = [b.dueno, b.modelo, b.matricula].filter(Boolean).join(" · ") || "Sin datos";
    el.querySelector(".imp").textContent = b.horas ? b.horas + " h" : "";
    const c = textoCuando(b);
    const der = el.querySelector(".der");
    const e = document.createElement("span");
    e.className = "etiqueta" + (c ? (c.pasada ? " pasada" : " revision") : "");
    e.textContent = c ? (c.pasada ? "Revisión pasada" : "Revisión pronto") : (b.proxima ? "Próx. " + fechaES(b.proxima) : "Sin fecha");
    der.appendChild(e);
    el.onclick = () => abrirBarco(b.id);
    cont.appendChild(el);
  });
  $("vacio-barcos").style.display = datos.barcos.length ? "none" : "block";
}
$("buscar-barco").oninput = pintarBarcos;
const CAMPOS_BARCO = ["nombre", "modelo", "matricula", "motor", "dueno", "tel", "horas", "ultima", "proxima", "proxima-horas", "notas"];
const clave = (c) => c === "proxima-horas" ? "proximaHoras" : c;
function rellenarBarco() {
  const b = barcoActual;
  CAMPOS_BARCO.forEach((c) => { $("b-" + c).value = b[clave(c)] ?? ""; });
  $("titulo-barco").textContent = b.nuevo ? "Barco nuevo" : (b.nombre || "Barco");
  ["borrar-barco", "barco-factura", "barco-presupuesto"].forEach((id) => { $(id).style.display = b.nuevo ? "none" : ""; });
  $("barco-whatsapp").style.display = !b.nuevo && b.tel ? "" : "none";
  const nombres = [...new Set([...datos.docs.map((x) => x.cliente.nombre), ...datos.barcos.map((x) => x.dueno)].filter(Boolean))];
  $("clientes-barco").innerHTML = nombres.map((n) => `<option value="${n.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;")}">`).join("");
  // documentos hechos a este barco
  const h = $("historial-barco");
  h.innerHTML = "";
  const docs = b.nuevo ? [] : datos.docs.filter((d) => d.barco === b.id).sort((x, y) => y.fecha.localeCompare(x.fecha));
  if (docs.length) {
    h.innerHTML = "<h3>Trabajos hechos</h3>";
    docs.forEach((d) => {
      const f = document.createElement("div");
      f.className = "h-doc";
      f.innerHTML = "<span></span><b></b>";
      f.children[0].textContent = fechaES(d.fecha) + " · " + d.numero + (d.lineas[0] && d.lineas[0].concepto ? " · " + d.lineas[0].concepto : "");
      f.children[1].textContent = euros(calcular(d).total);
      f.onclick = () => abrir(d.id);
      h.appendChild(f);
    });
  }
}
function abrirBarco(id) {
  barcoActual = JSON.parse(JSON.stringify(datos.barcos.find((b) => b.id === id)));
  rellenarBarco();
  mostrar("barco");
}
function leerBarco() {
  CAMPOS_BARCO.forEach((c) => { barcoActual[clave(c)] = $("b-" + c).value.trim(); });
}
function guardarBarco() {
  leerBarco();
  const b = barcoActual;
  if (!b.nombre && !b.dueno) { aviso("Pon al menos el nombre del barco o del dueño"); return false; }
  delete b.nuevo;
  const i = datos.barcos.findIndex((x) => x.id === b.id);
  if (i >= 0) datos.barcos[i] = JSON.parse(JSON.stringify(b));
  else datos.barcos.push(JSON.parse(JSON.stringify(b)));
  persistir();
  rellenarBarco();
  pintarContador();
  return true;
}
$("nuevo-barco").onclick = () => {
  barcoActual = { id: "b" + Date.now().toString(36), nuevo: true };
  rellenarBarco();
  mostrar("barco");
};
$("b-notas").oninput = () => crecer($("b-notas"));
$("b-dueno").addEventListener("change", () => {
  const n = $("b-dueno").value.trim();
  const previo = [...datos.docs].reverse().find((x) => x.cliente.nombre === n);
  if (previo && !$("b-tel").value) $("b-tel").value = previo.cliente.tel || "";
});
document.querySelectorAll(".atajos-fecha button").forEach((bt) => bt.onclick = () => {
  const base = $("b-ultima").value || hoy();
  const f = new Date(base + "T12:00:00");
  f.setMonth(f.getMonth() + Number(bt.dataset.meses));
  $("b-proxima").value = f.toISOString().slice(0, 10);
});
$("guardar-barco").onclick = () => { if (guardarBarco()) aviso("Ficha guardada"); };
$("borrar-barco").onclick = () => {
  if (!confirm("¿Borrar la ficha de " + (barcoActual.nombre || "este barco") + "? Las facturas hechas no se borran.")) return;
  datos.barcos = datos.barcos.filter((x) => x.id !== barcoActual.id);
  persistir();
  pintarBarcos();
  mostrar("barcos");
  aviso("Ficha borrada");
};
function documentoDesdeBarco(tipo) {
  if (!guardarBarco()) return;
  const b = barcoActual;
  nuevo(tipo);
  const previo = [...datos.docs].reverse().find((x) => x.cliente.nombre === b.dueno);
  actual.barco = b.id;
  actual.cliente = {
    nombre: b.dueno || "",
    embarcacion: nombreBarco(b),
    direccion: previo ? previo.cliente.direccion || "" : "",
    nif: previo ? previo.cliente.nif || "" : "",
    tel: b.tel || (previo ? previo.cliente.tel || "" : ""),
  };
  if (b.horas) actual.notas = "Horas de motor: " + b.horas + ".";
  rellenarEditor();
}
$("barco-factura").onclick = () => documentoDesdeBarco("factura");
$("barco-presupuesto").onclick = () => documentoDesdeBarco("presupuesto");
$("barco-whatsapp").onclick = () => {
  if (!guardarBarco()) return;
  const b = barcoActual;
  let tel = (b.tel || "").replace(/[^0-9+]/g, "").replace(/^\+/, "").replace(/^00/, "");
  if (tel.length === 9) tel = "34" + tel;
  const empresa = datos.empresa.nombre || "Náutica Salvamar";
  const cuando = b.proxima ? " (" + (diasHasta(b.proxima) < 0 ? "tocaba el " : "toca el ") + fechaES(b.proxima) + ")" : "";
  const txt = "Hola" + (b.dueno ? " " + b.dueno.split(" ")[0] : "") + ", soy de " + empresa + ". Te escribo porque a " + (b.nombre ? "tu barco " + b.nombre : "tu barco") + " le toca la revisión" + cuando + ". ¿Te viene bien que quedemos un día para hacerla?";
  window.open("https://wa.me/" + tel + "?text=" + encodeURIComponent(txt), "_blank");
};

// ---------- arranque ----------
pintarLista();
pintarContador();
if (!datos.empresa.nombre) { rellenarAjustes(); mostrar("ajustes"); aviso("Primero, los datos de la empresa"); }
if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("sw.js");
