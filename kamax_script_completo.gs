// ===== Kamax - stock y seguimiento: SCRIPT COMPLETO =====
const SS_ID = '1rpishpcnA8Sv1WcOu1VG6UUUWSaPoM15mBh-UGZDs1o';
const HOJA_BASE = 'Base';
const HOJA_STOCK = 'Stock por ubicacion';
const HOJA_HISTORIAL = 'Historial';
const HOJA_SEG_STOCK = 'Seguimiento stock';
const CELDA_FECHA = 'G1';
const HORA_DESDE = 7;
const HORA_HASTA = 19;

// ---------- Fecha de ultima actualizacion de la Base ----------
function actualizarFecha(manual) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) return;
  try {
    const props = PropertiesService.getScriptProperties();
    const ahora = new Date();
    const h = Number(Utilities.formatDate(ahora, Session.getScriptTimeZone(), 'H'));
    if (manual !== true && (h < HORA_DESDE || h >= HORA_HASTA)) return;
    const ss = SpreadsheetApp.openById(SS_ID);
    const base = ss.getSheetByName(HOJA_BASE);
    const stock = ss.getSheetByName(HOJA_STOCK);
    if (!base || !stock) return;
    const valores = base.getDataRange().getValues();
    const bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, JSON.stringify(valores));
    const hash = bytes.map(b => ('0' + (b & 0xff).toString(16)).slice(-2)).join('');
    props.setProperty('ULTIMO_CHEQUEO', Utilities.formatDate(ahora, Session.getScriptTimeZone(), 'dd/MM/yyyy HH:mm'));
    if (props.getProperty('HASH_BASE') === hash) return;
    props.setProperty('HASH_BASE', hash);
    const celda = stock.getRange(CELDA_FECHA);
    celda.setNumberFormat('dd/MM/yyyy HH:mm');
    celda.setValue(ahora);
  } finally {
    lock.releaseLock();
  }
}

// ---------- Menu ----------
function onOpen() {
  SpreadsheetApp.getUi().createMenu('Stock')
    .addItem('Actualizar fecha ahora', 'actualizarFechaAhora')
    .addItem('Ver estado del chequeo', 'verEstadoChequeo')
    .addToUi();
}
function actualizarFechaAhora() {
  actualizarFecha(true);
  SpreadsheetApp.getActive().toast('Fecha actualizada si la Base cambió.', 'Stock', 5);
}
function verEstadoChequeo() {
  const p = PropertiesService.getScriptProperties();
  SpreadsheetApp.getUi().alert('Último chequeo del script: ' + (p.getProperty('ULTIMO_CHEQUEO') || 'nunca'));
}

// ---------- Comentarios desde Seguimiento stock ----------
function alEditar(e) {
  if (!e || !e.range) return;
  const hoja = e.range.getSheet();
  if (hoja.getName() !== HOJA_SEG_STOCK) return;
  const enc = hoja.getRange(4, 1, 1, hoja.getLastColumn()).getValues()[0].map(x => String(x).trim());
  const cChasis = enc.indexOf('Chasis') + 1;
  const cCom = enc.indexOf('Nuevo comentario') + 1;
  const cEst = enc.indexOf('Nuevo estado') + 1;
  if (cChasis < 1 || cCom < 1 || cEst < 1) return;
  const c1 = e.range.getColumn(), c2 = e.range.getLastColumn();
  const tocaCom = cCom >= c1 && cCom <= c2;
  const tocaEst = cEst >= c1 && cEst <= c2;
  if (!tocaCom && !tocaEst) return;
  const r1 = Math.max(e.range.getRow(), 5), r2 = e.range.getLastRow();
  if (r2 < r1) return;
  const n = r2 - r1 + 1;
  const chasis = hoja.getRange(r1, cChasis, n, 1).getValues();
  const coms = hoja.getRange(r1, cCom, n, 1).getValues();
  const ests = hoja.getRange(r1, cEst, n, 1).getValues();
  const ss = SpreadsheetApp.openById(SS_ID);
  const hist = ss.getSheetByName(HOJA_HISTORIAL);
  if (!hist) throw new Error('No existe la hoja "' + HOJA_HISTORIAL + '". Revisá que no se haya cambiado el nombre.');
  const usuario = (e.user && e.user.getEmail && e.user.getEmail()) || Session.getActiveUser().getEmail() || '';
  const hoy = new Date();
  const filas = [], limpiar = [];
  for (let i = 0; i < n; i++) {
    const ch = String(chasis[i][0]).trim();
    const co = String(coms[i][0]).trim();
    const es = String(ests[i][0]).trim();
    if (ch.length !== 17 || (!co && !es)) continue;
    filas.push([hoy, ch, co, es, usuario]);
    limpiar.push(r1 + i);
  }
  if (!filas.length) return;
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const colB = hist.getRange(1, 2, hist.getMaxRows(), 1).getValues();
    let ult = 4;
    for (let i = colB.length - 1; i >= 4; i--) { if (String(colB[i][0]).trim() !== '') { ult = i + 1; break; } }
    const dest = hist.getRange(ult + 1, 1, filas.length, 5);
    dest.setValues(filas);
    hist.getRange(ult + 1, 1, filas.length, 1).setNumberFormat('dd/MM/yyyy');
  } finally {
    lock.releaseLock();
  }
  limpiar.forEach(r => {
    if (tocaCom) hoja.getRange(r, cCom).clearContent();
    if (tocaEst) hoja.getRange(r, cEst).clearContent();
  });
}

// ---------- Preventas nuevas (version del usuario, por encabezado) ----------
function agregarPreventasNuevas() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) return;
  try {
    const ss = SpreadsheetApp.openById(SS_ID);
    const pv = ss.getSheetByName('PV importada');
    const seg = ss.getSheetByName('Seguimiento de preventas');
    if (!pv || !seg) return;

    // 1) Preventas vigentes en FBS (PV importada: B..H = Preventa..Modelo)
    const patron = /^PV \d{5}\/\d+$/;
    const datos = pv.getDataRange().getValues();
    const vigentes = new Set();
    for (let i = 1; i < datos.length; i++) {
      const k = String(datos[i][1]).trim();
      if (!patron.test(k)) continue;
      if (/CERRO/i.test(datos[i].slice(1, 8).join(' '))) continue;
      vigentes.add(k);
    }
    if (vigentes.size < 300) return;

    // 2) Columnas de Seguimiento de preventas, por encabezado
    const enc = seg.getRange(1, 1, 1, seg.getLastColumn()).getValues()[0].map(h => String(h).trim());
    const cClave = enc.indexOf('Preventa') + 1;
    const cPago = enc.indexOf('Pago realizado') + 1;
    if (cClave < 1 || cPago < 1) {
      throw new Error('Faltan los encabezados "Preventa" o "Pago realizado" en Seguimiento de preventas.');
    }
    const letraClave = seg.getRange(1, cClave).getA1Notation().replace(/\d+/g, '');

    const leerClaves = () => {
      const v = seg.getRange(1, cClave, seg.getMaxRows(), 1).getValues();
      let ultima = 1;
      const claves = [];
      for (let i = 1; i < v.length; i++) {
        const k = String(v[i][0]).trim();
        if (k !== '') { ultima = i + 1; claves.push([i + 1, k]); }
      }
      return { ultima: ultima, claves: claves };
    };
    let est = leerClaves();

    // 3) Quita las que ya no están en FBS (nunca la fila 2; si son más de 10, no toca nada)
    const sobran = est.claves
      .filter(c => c[0] > 2 && patron.test(c[1]) && !vigentes.has(c[1]))
      .map(c => c[0]);
    if (sobran.length > 0 && sobran.length <= 10) {
      sobran.sort((a, b) => b - a).forEach(r => seg.deleteRow(r));
      SpreadsheetApp.flush();
      est = leerClaves();
    }

    // 4) Agrega las nuevas al final, ordenadas
    const existentes = new Set(est.claves.map(c => c[1]));
    const nuevas = Array.from(vigentes).filter(k => !existentes.has(k)).sort();
    if (nuevas.length === 0) return;
    const primera = est.ultima + 1;
    const faltan = primera + nuevas.length - 1 - seg.getMaxRows();
    if (faltan > 0) seg.insertRowsAfter(seg.getMaxRows(), faltan);
    seg.getRange(primera, cClave, nuevas.length, 1).setValues(nuevas.map(k => [k]));
    const formulas = nuevas.map((k, i) => [
      '=IF(\'PV importada\'!$K$1<>"Pago_Realizado","",IFERROR(VALUE(XLOOKUP($' +
      letraClave + (primera + i) +
      ',\'PV importada\'!$B$2:$B,\'PV importada\'!$K$2:$K)),0))'
    ]);
    seg.getRange(primera, cPago, nuevas.length, 1).setFormulas(formulas);
  } finally {
    lock.releaseLock();
  }
}

// ---------- Instalar activadores (ejecutar una sola vez) ----------
function instalar() {
  const ss = SpreadsheetApp.openById(SS_ID);
  const nombres = ['actualizarFecha', 'alEditar', 'agregarPreventasNuevas'];
  ScriptApp.getProjectTriggers().forEach(t => {
    if (nombres.indexOf(t.getHandlerFunction()) >= 0) ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('actualizarFecha').forSpreadsheet(ss).onChange().create();
  ScriptApp.newTrigger('actualizarFecha').timeBased().everyMinutes(1).create();
  ScriptApp.newTrigger('alEditar').forSpreadsheet(ss).onEdit().create();
  ScriptApp.newTrigger('agregarPreventasNuevas').timeBased().everyMinutes(10).create();
  actualizarFecha(true);
  agregarPreventasNuevas();
}
