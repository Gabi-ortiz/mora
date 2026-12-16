/**
 * Archivo "planes vs conv": botón SACAR FOTO en la hoja CONV VS PLAN.
 *
 * Guarda en la hoja OPERACIONES una fila con todos los datos de la cotización (cada etiqueta de la
 * columna A con su valor de la columna B), más la fecha y el usuario que la sacó.
 * Si en CONV VS PLAN se agrega una fila nueva con etiqueta, la próxima foto le suma una columna.
 *
 * OPERACIONES: fila 1 = sector (celda combinada de color), fila 2 = títulos (mismo color, claro),
 * desde la fila 3 una operación por fila. Los sectores se detectan por la etiqueta con la que empieza
 * cada parte del cotizador (SECCIONES). Si una etiqueta se repite en otro sector, el título lleva el
 * sector entre paréntesis. Lo que está arriba de MODELO (CLIENTE) va junto a FECHA y USUARIO.
 *
 * Instalación: Extensiones > Apps Script, pegar este código y guardar. En CONV VS PLAN:
 * Insertar > Dibujo, hacer un botón "SACAR FOTO", ubicarlo arriba y en sus tres puntitos
 * "Asignar secuencia de comandos" > sacarFoto. La primera vez pide autorización.
 * También queda el menú OPERACIONES > Sacar foto.
 */

const HOJA_COTIZADOR = 'CONV VS PLAN ';
const HOJA_FOTOS = 'OPERACIONES';
const FILAS_COTIZADOR = 80; // filas de CONV VS PLAN que se leen
// Sectores, en orden: cada uno empieza en la fila del cotizador con la etiqueta "inicio".
const SECCIONES = [
  { nombre: 'CONVENCIONAL', inicio: 'MODELO', oscuro: '#1f3864', claro: '#cfe2f3' },
  { nombre: 'TOMA PLAN', inicio: 'PLAN A TOMAR', oscuro: '#38761d', claro: '#d9ead3' },
  { nombre: 'PEDIDO PLAN', inicio: 'UNIDAD A PEDIR', oscuro: '#b45f06', claro: '#fce5cd' },
  { nombre: 'RECOMPRA', inicio: 'RECOMPRA', oscuro: '#741b47', claro: '#ead1dc' },
];
// FECHA, USUARIO y lo que está arriba del primer sector del cotizador (CLIENTE).
const SECCION_FIJA = { nombre: '', oscuro: '#434343', claro: '#d9d9d9' };
const SECCION_OTROS = { nombre: 'OTROS', oscuro: '#666666', claro: '#efefef' }; // columnas que ya no están
// Celdas que no están en la columna B y también se guardan, al lado de otro concepto.
// La celda se busca en la misma fila que "despuesDe" (así no importa si se agregan filas arriba).
const EXTRAS = [{ titulo: '% DESCUENTO', columna: 3, despuesDe: 'PRECIO CON DESCUENTO' }];
const FIJAS = ['FECHA', 'USUARIO'];

/** Menú OPERACIONES > Sacar foto (alternativa al botón, que falla con varias cuentas de Google abiertas). */
function onOpen() {
  SpreadsheetApp.getUi().createMenu('OPERACIONES').addItem('Sacar foto', 'sacarFoto').addToUi();
}

const normalizar = (s) => String(s).trim().replace(/\s+/g, ' ');

/** Conceptos del cotizador, en orden: { titulo, seccion, valor, formato }. */
function leerCotizador(cot) {
  const rango = cot.getRange(1, 1, FILAS_COTIZADOR, 2);
  const datos = rango.getValues();
  const formatos = rango.getNumberFormats();
  const campos = [];
  let seccion = SECCION_FIJA; // hasta la fila MODELO (ej. CLIENTE) va con FECHA y USUARIO
  datos.forEach(([etiqueta, valor], i) => {
    const e = normalizar(etiqueta);
    if (!e) return;
    const s = SECCIONES.find((x) => x.inicio === e);
    if (s) seccion = s;
    if (campos.some((c) => c.etiqueta === e && c.seccion === seccion)) return; // repetida en el mismo sector
    const titulo = campos.some((c) => c.titulo === e) ? `${e} (${seccion.nombre})` : e;
    campos.push({ etiqueta: e, titulo, seccion, valor, formato: formatos[i][1], fila: i + 1 });
  });
  EXTRAS.forEach((x) => {
    const i = campos.findIndex((c) => c.etiqueta === x.despuesDe);
    if (i < 0) return; // no está la fila de referencia
    const celda = cot.getRange(campos[i].fila, x.columna);
    const campo = { etiqueta: x.titulo, titulo: x.titulo, seccion: i >= 0 ? campos[i].seccion : SECCIONES[0],
      valor: celda.getValue(), formato: celda.getNumberFormat() };
    campos.splice(i >= 0 ? i + 1 : campos.length, 0, campo);
  });
  return campos;
}

function sacarFoto() {
  const ss = SpreadsheetApp.getActive();
  const cot = ss.getSheetByName(HOJA_COTIZADOR) || ss.getSheetByName(HOJA_COTIZADOR.trim());
  if (!cot) throw new Error(`No encuentro la hoja ${HOJA_COTIZADOR.trim()}`);
  const campos = leerCotizador(cot);
  const usuario = Session.getActiveUser().getEmail() || Session.getEffectiveUser().getEmail() || 'Sin usuario';

  const ops = ss.getSheetByName(HOJA_FOTOS) || ss.insertSheet(HOJA_FOTOS);

  // Lo que ya hay: títulos en la fila 2 (formato nuevo) o en la 1 (formato anterior).
  const ancho = ops.getLastColumn();
  const alto = ops.getLastRow();
  let filaTitulos = 0;
  if (ancho && alto) {
    if (normalizar(ops.getRange(2, 1).getValue()) === 'FECHA') filaTitulos = 2;
    else if (normalizar(ops.getRange(1, 1).getValue()) === 'FECHA') filaTitulos = 1;
  }
  const titulosViejos = filaTitulos ? ops.getRange(filaTitulos, 1, 1, ancho).getValues()[0].map(normalizar) : [];
  const seccionesViejas = filaTitulos === 2 ? ops.getRange(1, 1, 1, ancho).getValues()[0].map(normalizar) : [];
  const hayDatos = filaTitulos && alto > filaTitulos;
  const datosViejos = hayDatos ? ops.getRange(filaTitulos + 1, 1, alto - filaTitulos, ancho).getValues() : [];
  const formatosViejos = hayDatos ? ops.getRange(filaTitulos + 1, 1, alto - filaTitulos, ancho).getNumberFormats() : [];

  // Columnas: FECHA, USUARIO, conceptos del cotizador y, al final, las viejas que ya no están.
  const cols = FIJAS.map((t) => ({ titulo: t, seccion: SECCION_FIJA }))
    .concat(campos.map((c) => ({ titulo: c.titulo, seccion: c.seccion })));
  titulosViejos.forEach((t) => {
    if (t && !cols.some((c) => c.titulo === t)) cols.push({ titulo: t, seccion: SECCION_OTROS });
  });
  const titulos = cols.map((c) => c.titulo);
  // Fila 1 tal como queda escrita: el nombre del sector solo en su primera columna (celda combinada).
  const nombres = cols.map((c, i) => (i && c.seccion === cols[i - 1].seccion ? '' : c.seccion.nombre));

  // Si cambiaron las columnas (o es el formato anterior), se reacomodan las operaciones guardadas.
  const igual = filaTitulos === 2 && titulos.join('|') === titulosViejos.slice(0, titulos.length).join('|') &&
    nombres.join('|') === seccionesViejas.slice(0, nombres.length).join('|');
  if (!igual) {
    const indice = titulos.map((t) => titulosViejos.indexOf(t));
    const datos = datosViejos.filter((f) => f.some((v) => v !== ''))
      .map((f) => indice.map((i) => (i >= 0 ? f[i] : '')));
    const formatos = datosViejos.map((f, r) => ({ f, r })).filter(({ f }) => f.some((v) => v !== ''))
      .map(({ r }) => indice.map((i) => (i >= 0 ? formatosViejos[r][i] : 'General')));
    ops.getRange(1, 1, ops.getMaxRows(), ops.getMaxColumns()).breakApart();
    ops.clear();
    if (ops.getMaxColumns() < titulos.length) ops.insertColumnsAfter(ops.getMaxColumns(), titulos.length - ops.getMaxColumns());
    if (datos.length) {
      ops.getRange(3, 1, datos.length, titulos.length).setValues(datos).setNumberFormats(formatos);
    }
    armarEncabezado(ops, cols);
  }

  // Nueva operación.
  const valor = {};
  campos.forEach((c) => (valor[c.titulo] = c));
  const fila = titulos.map((t) => (t === 'FECHA' ? new Date() : t === 'USUARIO' ? usuario :
    valor[t] ? valor[t].valor : ''));
  const formato = titulos.map((t) => (t === 'FECHA' ? 'dd/MM/yyyy HH:mm' : valor[t] ? valor[t].formato : 'General'));
  const destino = Math.max(ops.getLastRow(), 2) + 1;
  ops.getRange(destino, 1, 1, fila.length).setValues([fila]).setNumberFormats([formato])
    .setHorizontalAlignment('center');

  ss.toast(`Operación guardada en ${HOJA_FOTOS} (fila ${destino}).`, 'SACAR FOTO', 4);
}

/** Fila 1: sector combinado (color fuerte). Fila 2: títulos (color claro). */
function armarEncabezado(ops, cols) {
  const n = cols.length;
  // Sin columnas fijas mientras se combinan las celdas (no se puede combinar entre fijas y móviles).
  ops.setFrozenColumns(0);
  // Primero los títulos: si algo falla después, las operaciones no quedan sin encabezado.
  ops.getRange(2, 1, 1, n).setValues([cols.map((c) => c.titulo)]).setFontWeight('bold').setFontSize(9)
    .setWrap(true).setHorizontalAlignment('center').setVerticalAlignment('middle');
  ops.getRange(1, 1, 1, n).setValues([cols.map(() => '')]);
  let desde = 0;
  for (let i = 1; i <= n; i++) {
    if (i < n && cols[i].seccion === cols[desde].seccion) continue;
    const s = cols[desde].seccion;
    const r = ops.getRange(1, desde + 1, 1, i - desde);
    if (i - desde > 1) r.merge();
    r.getCell(1, 1).setValue(s.nombre);
    r.setBackground(s.oscuro).setFontColor('white').setFontWeight('bold').setFontSize(12)
      .setHorizontalAlignment('center').setVerticalAlignment('middle');
    ops.getRange(2, desde + 1, 1, i - desde).setBackground(s.claro);
    desde = i;
  }
  ops.getRange(1, 1, 2, n).setBorder(true, true, true, true, true, true, '#999999',
    SpreadsheetApp.BorderStyle.SOLID);
  ops.setRowHeight(1, 28);
  ops.setRowHeight(2, 48);
  ops.setColumnWidths(1, n, 120);
  ops.setColumnWidth(2, 190);
  ops.setFrozenRows(2);
  // Quedan fijas FECHA, USUARIO y CLIENTE (las columnas grises del principio).
  ops.setFrozenColumns(Math.max(1, cols.findIndex((c) => c.seccion !== SECCION_FIJA)));
  if (ops.getLastRow() > 2) ops.getRange(3, 1, ops.getLastRow() - 2, n).setHorizontalAlignment('center');
}
