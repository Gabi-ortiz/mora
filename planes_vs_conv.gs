/**
 * Archivo "planes vs conv": botón SACAR FOTO en la hoja CONV VS PLAN.
 *
 * Guarda en la hoja OPERACIONES una fila con todos los datos de la cotización (cada etiqueta de la
 * columna A con su valor de la columna B), más la fecha y el usuario que la sacó.
 * Si en CONV VS PLAN se agrega una fila nueva con etiqueta, la próxima foto le suma una columna.
 *
 * Instalación: Extensiones > Apps Script, pegar este código y guardar. En CONV VS PLAN:
 * Insertar > Dibujo, hacer un botón "SACAR FOTO", ubicarlo arriba y en sus tres puntitos
 * "Asignar secuencia de comandos" > sacarFoto. La primera vez pide autorización.
 */

const HOJA_COTIZADOR = 'CONV VS PLAN ';
const HOJA_FOTOS = 'OPERACIONES';
const FILAS_COTIZADOR = 80; // filas de CONV VS PLAN que se leen
// Celdas que no están en la columna B y también se guardan: etiqueta -> celda.
const EXTRAS = { '% DESCUENTO': 'C17' };

/** Menú OPERACIONES > Sacar foto (alternativa al botón, que falla con varias cuentas de Google abiertas). */
function onOpen() {
  SpreadsheetApp.getUi().createMenu('OPERACIONES').addItem('Sacar foto', 'sacarFoto').addToUi();
}

function sacarFoto() {
  const ss = SpreadsheetApp.getActive();
  const cot = ss.getSheetByName(HOJA_COTIZADOR) || ss.getSheetByName(HOJA_COTIZADOR.trim());
  if (!cot) throw new Error(`No encuentro la hoja ${HOJA_COTIZADOR.trim()}`);

  // Etiqueta (columna A) -> valor (columna B).
  const datos = cot.getRange(1, 1, FILAS_COTIZADOR, 2).getValues();
  const campos = [];
  const valores = {};
  datos.forEach(([etiqueta, valor]) => {
    const e = String(etiqueta).trim().replace(/\s+/g, ' ');
    if (!e || e in valores) return;
    campos.push(e);
    valores[e] = valor;
  });
  Object.keys(EXTRAS).forEach((e) => {
    campos.push(e);
    valores[e] = cot.getRange(EXTRAS[e]).getValue();
  });

  const usuario = Session.getActiveUser().getEmail() || Session.getEffectiveUser().getEmail() || 'Sin usuario';

  // Hoja FOTOS: encabezados Fecha | Usuario | campos... (se agregan los que falten).
  let fotos = ss.getSheetByName(HOJA_FOTOS);
  if (!fotos) {
    fotos = ss.insertSheet(HOJA_FOTOS);
    fotos.getRange(1, 1, 1, 2).setValues([['FECHA', 'USUARIO']]);
  }
  const ancho = Math.max(fotos.getLastColumn(), 2);
  const enc = fotos.getRange(1, 1, 1, ancho).getValues()[0].map((h) => String(h).trim());
  campos.forEach((c) => {
    if (enc.indexOf(c) < 0) enc.push(c);
  });
  fotos.getRange(1, 1, 1, enc.length).setValues([enc]).setFontWeight('bold').setBackground('#1f3864')
    .setFontColor('white').setWrap(true).setVerticalAlignment('middle');
  fotos.setFrozenRows(1);
  fotos.setFrozenColumns(2);

  const fila = enc.map((h) => {
    if (h === 'FECHA') return new Date();
    if (h === 'USUARIO') return usuario;
    return h in valores ? valores[h] : '';
  });
  const destino = fotos.getLastRow() + 1;
  fotos.getRange(destino, 1, 1, fila.length).setValues([fila]);
  fotos.getRange(destino, 1).setNumberFormat('dd/MM/yyyy HH:mm');
  // Mismo formato que en el cotizador (pesos, %).
  enc.forEach((h, i) => {
    let celda = null;
    if (EXTRAS[h]) celda = EXTRAS[h];
    else {
      const r = datos.findIndex(([e]) => String(e).trim().replace(/\s+/g, ' ') === h);
      if (r >= 0) celda = `B${r + 1}`;
    }
    if (celda) fotos.getRange(destino, i + 1).setNumberFormat(cot.getRange(celda).getNumberFormat());
  });

  ss.toast(`Foto guardada en ${HOJA_FOTOS} (fila ${destino}).`, 'SACAR FOTO', 4);
}
