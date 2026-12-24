/**
 * Diciembre de concursos · Patprimo
 * Lee los correos "Ventas PATPRIMO" de Gmail cada 5 minutos, guarda cada corte
 * en la hoja "Base" (una fila por tienda y corte) y publica los datos para la página.
 *
 * Instalación (una sola vez):
 *  1. Pega este código en Extensiones > Apps Script de la hoja de Google.
 *  2. Ejecuta la función "instalar" y autoriza los permisos.
 *  3. Implementar > Nueva implementación > Aplicación web:
 *     Ejecutar como: Yo · Quién tiene acceso: Cualquier usuario. Copia la URL /exec.
 */

const ASUNTO = 'subject:"Ventas PATPRIMO"';
const DESDE = '2026/12/01';           // primer día del concurso
const DIA_MAX = 25;                   // último día del concurso
const HOJA_BASE = 'Base';
const HOJA_LOG = 'Procesados';
const CACHE_SEG = 300;                // los datos se guardan en memoria 5 min
const HOJA_ID = '1XoxAxrz1lmGIZI3VEJcaPQI7s6gkHcg7GXY0rFlz_JY'; // hoja "Concurso diciembre – Base"
const libro_ = () => SpreadsheetApp.openById(HOJA_ID);

/** Ejecutar una vez: crea las hojas, carga todo lo del 1 de diciembre a hoy y programa la revisión cada 5 min. */
function instalar() {
  const ss = libro_();
  ss.setSpreadsheetTimeZone('America/Bogota');
  hoja_(HOJA_BASE, ['Dia', 'Hora corte', 'Enviado', 'Codigo', 'Tienda', 'Venta dia']);
  hoja_(HOJA_LOG, ['Id correo', 'Enviado', 'Dia', 'Hora corte', 'Tiendas', 'Leido']);
  ScriptApp.getProjectTriggers().forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('revisar').timeBased().everyMinutes(5).create();
  revisar(true);
}

/** Revisa Gmail; solo trabaja si llegó un informe nuevo. */
function revisar(todo) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) return;
  try {
    const q = ASUNTO + (todo === true ? ' after:' + DESDE : ' newer_than:2d');
    const hechos = new Set(leidos_());
    const nuevos = [];
    GmailApp.search(q, 0, todo === true ? 500 : 60).forEach(th =>
      th.getMessages().forEach(m => { if (!hechos.has(m.getId())) nuevos.push(m); }));
    if (!nuevos.length) return;

    const base = libro_().getSheetByName(HOJA_BASE);
    const log = libro_().getSheetByName(HOJA_LOG);
    const ya = cortesExistentes_(base);
    let cambio = false;
    nuevos.sort((a, b) => a.getDate() - b.getDate()).forEach(m => {
      const c = leerInforme_(m.getPlainBody());
      const ahora = new Date();
      if (!c || c.dia < 1 || c.dia > DIA_MAX) { log.appendRow([m.getId(), '', '', '', 0, ahora]); return; }
      const k = c.dia + '|' + c.t.toFixed(2);
      if (!ya.has(k) && c.filas.length) {
        base.getRange(base.getLastRow() + 1, 1, c.filas.length, 6)
          .setValues(c.filas.map(f => [c.dia, c.t, c.enviado, f[0], f[1], f[2]]));
        ya.add(k); cambio = true;
      }
      log.appendRow([m.getId(), c.enviado, c.dia, c.t, c.filas.length, ahora]);
    });
    if (cambio) publicar_();
  } finally { lock.releaseLock(); }
}

/** Convierte el cuerpo del correo en {dia, t, enviado, filas:[[codigo, tienda, venta]]}. */
function leerInforme_(txt) {
  const env = txt.match(/Enviad[oa]s?:\s*[^\n]*?(\d{1,2}) de (\w+) de (\d{4})\s+(\d{1,2}):(\d{2})/i);
  const rep = txt.match(/\n\s*Diciembre\s+(\d{1,2})\s+de\s+2026\s*\n/i);
  if (!env || !rep) return null;
  const dia = +rep[1];
  let t = +env[4] + (+env[5]) / 60;
  if (+env[1] !== dia) t += 24;               // informe de cierre enviado pasada la medianoche
  t = Math.round(Math.min(t, 24) * 1000) / 1000;
  const filas = [], vistos = {};
  // La venta del mes siempre lleva separador de miles (o es 0): así un nombre que termina en número
  // ("armenia no 16", "av chile cll 72") no se confunde con la venta cuando la tienda va en $0.
  const re = /^(\d{3})-([^\n]*?)\s(-?\d{1,3}(?:,\d{3})+|0)\s+(-?\d{1,3}(?:,\d{3})*)(?:\s+\d+)?\s*$/gm;
  let m;
  while ((m = re.exec(txt))) {
    if (vistos[m[1]]) continue; vistos[m[1]] = 1;
    filas.push([m[1], m[2].trim(), +m[4].replace(/,/g, '')]);
  }
  const hh = ('0' + env[4]).slice(-2) + ':' + env[5];
  return { dia, t, enviado: env[3] + '-12-' + ('0' + env[1]).slice(-2) + ' ' + hh, filas };
}

/** Arma el JSON que lee la página: {upd, days:{dia:{cuts:[{t, s:{codigo:venta}}]}}} y lo deja guardado. */
function publicar_() {
  const base = libro_().getSheetByName(HOJA_BASE);
  const n = base.getLastRow() - 1;
  const days = {};
  if (n > 0) {
    const v = base.getRange(2, 1, n, 6).getValues();
    const idx = {};
    v.forEach(r => {
      const d = String(r[0]), t = Math.round(+r[1] * 1000) / 1000, k = d + '|' + t;
      if (!idx[k]) {
        const day = days[d] || (days[d] = { cuts: [] });
        idx[k] = { t: t, s: {} }; day.cuts.push(idx[k]);
      }
      idx[k].s[String(r[3]).padStart(3, '0')] = +r[5];
    });
    Object.keys(days).forEach(d => days[d].cuts.sort((a, b) => a.t - b.t));
  }
  const json = JSON.stringify({ upd: new Date().toISOString(), days: days });
  const props = PropertiesService.getScriptProperties();
  let id = props.getProperty('archivo');
  let f = null;
  try { if (id) f = DriveApp.getFileById(id); } catch (e) { f = null; }
  if (f) f.setContent(json);
  else { f = DriveApp.createFile('concurso_live.json', json, 'application/json'); props.setProperty('archivo', f.getId()); }
  guardarCache_(json);
}

/** La página pide aquí los datos. */
function doGet() {
  let json = leerCache_();
  if (!json) {
    const id = PropertiesService.getScriptProperties().getProperty('archivo');
    json = id ? DriveApp.getFileById(id).getBlob().getDataAsString() : '{"days":{}}';
    guardarCache_(json);
  }
  return ContentService.createTextOutput(json).setMimeType(ContentService.MimeType.JSON);
}

// ---- utilidades ----
function hoja_(nombre, enc) {
  const ss = libro_();
  let h = ss.getSheetByName(nombre);
  if (!h) { h = ss.insertSheet(nombre); h.appendRow(enc); h.setFrozenRows(1); h.getRange(1, 1, 1, enc.length).setFontWeight('bold'); }
  return h;
}
function leidos_() {
  const h = libro_().getSheetByName(HOJA_LOG);
  const n = h.getLastRow() - 1;
  return n > 0 ? h.getRange(2, 1, n, 1).getValues().map(r => String(r[0])) : [];
}
function cortesExistentes_(base) {
  const n = base.getLastRow() - 1, s = new Set();
  if (n > 0) base.getRange(2, 1, n, 2).getValues().forEach(r => s.add(r[0] + '|' + (+r[1]).toFixed(2)));
  return s;
}
function guardarCache_(json) {               // CacheService guarda máx. 100 KB por clave: se parte en trozos
  const c = CacheService.getScriptCache(), P = 90000, obj = {};
  const n = Math.ceil(json.length / P);
  for (let i = 0; i < n; i++) obj['p' + i] = json.substr(i * P, P);
  obj.n = String(n);
  c.putAll(obj, CACHE_SEG);
}
function leerCache_() {
  const c = CacheService.getScriptCache(), n = +c.get('n');
  if (!n) return null;
  const keys = []; for (let i = 0; i < n; i++) keys.push('p' + i);
  const m = c.getAll(keys);
  if (keys.some(k => m[k] == null)) return null;
  return keys.map(k => m[k]).join('');
}
