/**
 * BaDriveAPI.gs — unggah Berita Acara (BA Drop / BA Lapangan / BA Tambah Kurang) dari dashboard ke Google Drive.
 * ---------------------------------------------------------------
 *  - File disimpan di Drive: "BA LoP - ED REG Sumbagut" / <jenis BA> / <ID LoP> / <file>  (folder dibuat otomatis).
 *  - Tiap unggahan dicatat di tab LOG_BA (spreadsheet utama): waktu, jenis, program, id, nama, nomor, tanggal, catatan, pengunggah, link file.
 *  - Folder Drive dibuat privat (hanya akun yang deploy). Bagikan folder induknya di Drive kalau tim perlu membuka file.
 *  - (Opsional) Script property BA_FOLDER_ID = ID folder Drive yang sudah ada, untuk dipakai sebagai induk.
 *  - PIN sama dengan modul lain (Script property PIN).
 * Dipanggil lewat DashboardAPI (mod "ba"): action ba_upload, ba_list.
 */
const BA_SS_ID = '1PGH5LCx2zyFn2ps8J9kJ93tc6KjnLc1Hof1F2SB8DBM';
const BA_TAB = 'LOG_BA';
const BA_HDR = ['waktu', 'jenis', 'program', 'id', 'nama', 'nomor_ba', 'tanggal_ba', 'catatan', 'pengunggah', 'file_nama', 'file_id', 'file_url'];
const BA_JENIS = { DROP: 'BA Drop', LAPANGAN: 'BA Lapangan', TAMBAH_KURANG: 'BA Tambah Kurang' };
const BA_ROOT_NAME = 'BA LoP - ED REG Sumbagut';
const BA_MAX_BYTES = 25 * 1024 * 1024;

function json_(o){ return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
function aman_(s){ return String(s == null ? '' : s).replace(/[\\\/:*?"<>|\r\n\t]+/g, '-').replace(/\s+/g, ' ').trim().slice(0, 90); }

function subFolder_(parent, name){
  const it = parent.getFoldersByName(name);
  return it.hasNext() ? it.next() : parent.createFolder(name);
}
function rootFolder_(){
  const props = PropertiesService.getScriptProperties(), fid = props.getProperty('BA_FOLDER_ID');
  if(fid) return DriveApp.getFolderById(fid);
  const it = DriveApp.getFoldersByName(BA_ROOT_NAME);
  return it.hasNext() ? it.next() : DriveApp.createFolder(BA_ROOT_NAME);
}
function logSheet_(){
  const ss = SpreadsheetApp.openById(BA_SS_ID);
  let sh = ss.getSheetByName(BA_TAB);
  if(!sh){ sh = ss.insertSheet(BA_TAB); sh.appendRow(BA_HDR); sh.setFrozenRows(1); }
  return sh;
}

function unggah_(p){
  const jenis = String(p.jenis || '').toUpperCase();
  if(!BA_JENIS[jenis]) throw new Error('Jenis BA tidak dikenal');
  const id = aman_(p.id); if(!id) throw new Error('ID LoP kosong');
  const f = p.file || {}; if(!f.b64 || !f.name) throw new Error('File kosong');
  const bytes = Utilities.base64Decode(f.b64);
  if(bytes.length > BA_MAX_BYTES) throw new Error('File terlalu besar (maks 25 MB)');
  if(!/\.(pdf|jpe?g|png|docx?|xlsx?|zip)$/i.test(f.name)) throw new Error('Format file tidak didukung (pdf, jpg, png, doc, xls, zip)');
  const tgl = /^\d{4}-\d{2}-\d{2}$/.test(p.tanggal || '') ? p.tanggal : Utilities.formatDate(new Date(), 'Asia/Jakarta', 'yyyy-MM-dd');
  const lock = LockService.getScriptLock(); if(!lock.tryLock(20000)) throw new Error('server sibuk, coba lagi');
  try{
    const dir = subFolder_(subFolder_(rootFolder_(), BA_JENIS[jenis]), id);
    const nama = id + ' - ' + BA_JENIS[jenis] + ' - ' + tgl + ' - ' + aman_(f.name);
    const file = dir.createFile(Utilities.newBlob(bytes, f.mime || 'application/octet-stream', nama));
    logSheet_().appendRow([new Date(), BA_JENIS[jenis], String(p.program || ''), id, String(p.nama || ''), String(p.nomor || ''), tgl, String(p.catatan || ''), String(p.pengunggah || ''), nama, file.getId(), file.getUrl()]);
    return { ok: true, item: { waktu: Utilities.formatDate(new Date(), 'Asia/Jakarta', 'yyyy-MM-dd HH:mm'), jenis: BA_JENIS[jenis], id: id, nomor: String(p.nomor || ''), tanggal: tgl, catatan: String(p.catatan || ''), pengunggah: String(p.pengunggah || ''), file_nama: nama, file_url: file.getUrl() } };
  } finally { lock.releaseLock(); }
}

function daftar_(){
  const sh = logSheet_(); if(sh.getLastRow() < 2) return { ok: true, items: [] };
  const rows = sh.getRange(2, 1, sh.getLastRow() - 1, BA_HDR.length).getValues(), items = [];
  rows.forEach(function(r){
    if(!r[3]) return;
    const w = r[0] instanceof Date ? Utilities.formatDate(r[0], 'Asia/Jakarta', 'yyyy-MM-dd HH:mm') : String(r[0]);
    const t = r[6] instanceof Date ? Utilities.formatDate(r[6], 'Asia/Jakarta', 'yyyy-MM-dd') : String(r[6]);
    items.push({ waktu: w, jenis: r[1], program: r[2], id: String(r[3]), nama: r[4], nomor: r[5], tanggal: t, catatan: r[7], pengunggah: r[8], file_nama: r[9], file_url: r[11] });
  });
  return { ok: true, items: items };
}

function doPost(e){
  try{
    const p = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    const pin = PropertiesService.getScriptProperties().getProperty('PIN');
    if(pin && p.pin !== pin) return json_({ ok: false, error: 'PIN salah' });
    if(p.action === 'ba_list') return json_(daftar_());
    if(p.action === 'ba_upload') return json_(unggah_(p));
    return json_({ ok: false, error: 'action BA tidak dikenal' });
  }catch(err){ return json_({ ok: false, error: String(err && err.message || err) }); }
}
function doGet(e){ return json_({ ok: true, info: 'BA Drive API', actions: ['ba_list', 'ba_upload'] }); }

/** Uji sekali dari editor: memberi izin Drive + Sheets, membuat folder induk dan tab LOG_BA. */
function uji(){
  Logger.log('Folder induk: ' + rootFolder_().getUrl());
  Logger.log('Tab ' + BA_TAB + ': ' + logSheet_().getLastRow() + ' baris');
}
