/**
 * CATATAN QE API — simpan kolom "Catatan" dari halaman QE Dashboard (BRT Medan, QE Lubuk Pakam, Dusem) ke Google Sheet.
 * ---------------------------------------------------------------
 *  - Tab CATATAN_QE  : 1 baris per item (kunci unik). Catatan terbaru menimpa yang lama.
 *  - Tab LOG_CATATAN_QE : riwayat semua perubahan (hanya tambah baris).
 *  - Membaca catatan (action=list) tidak perlu PIN. Menyimpan (POST) wajib PIN bila Script Property PIN diisi.
 *
 * CARA PASANG
 * 1. script.google.com -> New project (standalone) -> tempel file ini.
 * 2. Project Settings > Script properties > tambah  PIN = <angka/kata bebas>.
 * 3. Run "uji" sekali (izinkan akses Sheets).
 * 4. Deploy > New deployment > Web app: Execute as = Me, Who has access = Anyone. Salin URL /exec.
 * 5. Di dashboard, klik tombol ✎ pada kolom Catatan, tempel URL + PIN (disimpan di browser) — atau kirim URL ke Claude agar ditanam di kode.
 * ---------------------------------------------------------------
 */
const SS_ID = '1PGH5LCx2zyFn2ps8J9kJ93tc6KjnLc1Hof1F2SB8DBM';   // spreadsheet utama
const TAB = 'CATATAN_QE', TAB_LOG = 'LOG_CATATAN_QE';
const HDR = ['KUNCI', 'MODUL', 'LOP / SEGMEN', 'ITEM', 'CATATAN', 'OLEH', 'WAKTU'];
const HDR_LOG = ['WAKTU', 'KUNCI', 'MODUL', 'LOP / SEGMEN', 'ITEM', 'CATATAN', 'OLEH'];

function json_(o){ return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
function open_(){
  let last; for(let i = 0; i < 4; i++){ try{ return SpreadsheetApp.openById(SS_ID); }catch(e){ last = e; Utilities.sleep(800 * (i + 1)); } }
  throw last;
}
function sheet_(ss, name, hdr){
  let sh = ss.getSheetByName(name);
  if(!sh){ sh = ss.insertSheet(name); sh.setFrozenRows(1); sh.getRange(1, 1, 1, hdr.length).setValues([hdr]).setFontWeight('bold'); }
  return sh;
}
function daftar_(){
  const sh = sheet_(open_(), TAB, HDR), n = sh.getLastRow();
  const out = {}; if(n < 2) return out;
  sh.getRange(2, 1, n - 1, HDR.length).getValues().forEach(function(r){
    if(!r[0]) return;
    out[String(r[0])] = { t: String(r[4] || ''), by: String(r[5] || ''), at: r[6] instanceof Date ? r[6].toISOString() : String(r[6] || '') };
  });
  return out;
}
function simpan_(p){
  const key = String(p.key || '').trim().slice(0, 300), teks = String(p.teks == null ? '' : p.teks).slice(0, 2000), oleh = String(p.oleh || '').trim().slice(0, 60) || '—';
  if(!key) return { ok: false, error: 'kunci kosong' };
  const lock = LockService.getScriptLock(); lock.waitLock(30000);
  try{
    const ss = open_(), sh = sheet_(ss, TAB, HDR), now = new Date(), n = sh.getLastRow();
    const row = [key, String(p.modul || '').slice(0, 20), String(p.lop || '').slice(0, 200), String(p.item || '').slice(0, 200), teks, oleh, now];
    let r = 0;
    if(n >= 2){ const ks = sh.getRange(2, 1, n - 1, 1).getValues(); for(let i = 0; i < ks.length; i++){ if(String(ks[i][0]) === key){ r = i + 2; break; } } }
    if(r) sh.getRange(r, 1, 1, HDR.length).setValues([row]); else sh.appendRow(row);
    sheet_(ss, TAB_LOG, HDR_LOG).appendRow([now, key, row[1], row[2], row[3], teks, oleh]);
    return { ok: true, at: now.toISOString() };
  } finally { lock.releaseLock(); }
}
function doGet(e){
  try{
    const p = (e && e.parameter) || {};
    if(p.action === 'list') return json_({ ok: true, notes: daftar_() });
    return json_({ ok: true, info: 'CatatanQeAPI siap' });
  }catch(err){ return json_({ ok: false, error: String(err && err.message || err) }); }
}
function doPost(e){
  try{
    const p = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    const pin = PropertiesService.getScriptProperties().getProperty('PIN');
    if(pin && String(p.pin) !== String(pin)) return json_({ ok: false, error: 'PIN salah' });
    if(p.action === 'put') return json_(simpan_(p));
    return json_({ ok: false, error: 'action tidak dikenal' });
  }catch(err){ return json_({ ok: false, error: String(err && err.message || err) }); }
}
function uji(){ Logger.log('catatan tersimpan: ' + Object.keys(daftar_()).length); }
