/**
 * DashboardAPI.gs  -  SATU Apps Script untuk semua kebutuhan dashboard (digenerate oleh build-api.py, jangan diedit manual).
 * Modul : progress | plan | catatan | kml | rekap (rekap harian ke Telegram) | ba (unggah Berita Acara ke Drive)
 * Panggil: GET  ?mod=<modul>&action=...     POST {"mod":"<modul>","action":"..."}   (mod boleh dikosongkan kalau action-nya unik)
 * Deploy : Deploy > New deployment > Web app > Execute as: Me, Who has access: Anyone.  Ubah kode -> Manage deployments > pensil > New version (URL tetap).
 * PIN    : Project Settings > Script properties > PIN (berlaku untuk modul progress & plan; catatan & kml terbuka).
 * Izin   : jalankan ujiSemua() sekali dari editor.
 */

/* ================= MODUL Progress (dari ProgressAPI.gs) ================= */
const ModProgress = (function(){
/**
 * PROGRESS API — terima "Update Progress" dari Dashboard / Mini Web, tulis ke sheet.
 * ---------------------------------------------------------------
 *  - Tiap update dicatat (hanya tambah baris) di tab LOG_PROGRESS pada spreadsheet utama.
 *  - MAI (data biasa): baris LoP di sheet ikut diperbarui (Status, Sub Status, Komitmen, Detail).
 *  - TA & FH: tab "PT3 UNDER TA/FH" berisi IMPORTRANGE (formula spill) — MENULIS ke sel-selnya akan MERUSAK impor (#REF!).
 *    Karena itu untuk TA/FH update hanya dicatat di LOG_PROGRESS (tulis:false), dan dashboard menampilkannya sebagai overlay.
 *    Detail Status diisi format "d/m teks" (TA/MAI: ditaruh di DEPAN, FH: ditaruh di BELAKANG — sesuai kebiasaan tiap sheet).
 *    Perubahan ini otomatis terdeteksi bot "PERUBAHAN LoP" dan halaman Update Terbaru.
 *
 * ================= CARA PASANG =================
 * 1. https://script.google.com -> New project (standalone). Paste file ini.
 * 2. (Disarankan) Project Settings > Script properties > tambah  PIN = <angka/kata bebas>.
 *    PIN itu dimasukkan sekali di halaman Update Progress (disimpan di browser).
 * 3. Run "uji" sekali (izinkan akses Sheets). Cek log: harus tampil nama tab & jumlah baris tiap program.
 * 4. Deploy > New deployment > Web app: Execute as = Me, Who has access = Anyone. Salin URL /exec.
 * 5. Tempel URL itu ke PROGRESS_API_URL di file progress.js (atau kirim ke Claude).
 * 6. Akun yang deploy harus punya akses EDIT ke spreadsheet utama dan spreadsheet MAI.
 * ---------------------------------------------------------------
 */
const LOG_SS_ID = '1PGH5LCx2zyFn2ps8J9kJ93tc6KjnLc1Hof1F2SB8DBM';
const TAB_LOG_PROGRESS = 'LOG_PROGRESS';
const HDR_LOG_PROGRESS = ['waktu', 'program', 'id', 'nama', 'pengupdate', 'status', 'sub_status', 'komitmen', 'detail', 'catatan_sistem', 'awal_status', 'awal_sub', 'awal_komit', 'material'];

const MATERIAL = { adss12: 'ADSS 12 (m)', adss24: 'ADSS 24 (m)', kabel48: 'Kabel 48 (m)', kabel96: 'Kabel 96 (m)', kabel288: 'Kabel 288 (m)', tiang7: 'Tiang 7m (btg)', hdpe: 'HDPE 40/33 (m)', kt12: 'KT 12 (m)',
  odpPL8: 'ODP Solid PL-8 (unit)', odpPL16: 'ODP Solid PL-16 (unit)', odpPB8: 'ODP Solid PB-8 AS (unit)', odpPB16: 'ODP Solid PB-16 AS (unit)',
  pu7140: 'PU-S7.0-140 (btg)', pu9140: 'PU-S9.0-140 (btg)', pu7400: 'PU-S7.0-400NM (btg)', adss48: 'ADSS 48D (m)', adss96: 'ADSS 96D (m)' };
function matLabel_(k){ return MATERIAL[k] || (k + ' (' + (/^ODP/i.test(k) ? 'unit' : (/^PU-S/i.test(k) ? 'btg' : 'm')) + ')'); }
function matKeyOk_(k){ return !!MATERIAL[k] || /^[A-Za-z0-9._\/ +-]{1,48}$/.test(k); }   /* kunci dinamis = designator iHLD */
function matText_(m){ return Object.keys(m || {}).filter(function(k){ return Number(m[k]); }).map(function(k){ const l = matLabel_(k); return l.replace(/ \(.*\)/, '') + ' ' + (m[k] > 0 ? '+' : '') + m[k] + (l.match(/\((.*)\)/) || ['', ''])[1]; }).join(', '); }
function matClean_(m){ const o = {}; Object.keys(m || {}).forEach(function(k){ if(!matKeyOk_(k)) return; const v = Number(m[k]); if(v && isFinite(v)) o[k] = v; }); return o; }

const PROGRAMS = {
  TA:  { ss: '1PGH5LCx2zyFn2ps8J9kJ93tc6KjnLc1Hof1F2SB8DBM', gid: 1041674095, id: 'ID-IHLD', nama: 'NAMA LOP', status: 'Status', sub: 'SUB STATUS KONS', detail: 'DETAIL STATUS', komit: 'KOMITMEN GOLIVE', mode: 'prepend', tulis: false },
  FH:  { ss: '1PGH5LCx2zyFn2ps8J9kJ93tc6KjnLc1Hof1F2SB8DBM', gid: 745436831,  id: 'ID-IHLD', nama: 'NAMA LOP', status: 'Status', sub: 'SUB STATUS KONS', detail: 'DETAIL STATUS', komit: 'KOMITMEN GOLIVE', mode: 'append', tulis: false },
  HEM: { ss: '1PGH5LCx2zyFn2ps8J9kJ93tc6KjnLc1Hof1F2SB8DBM', gid: 1903950826, id: 'IHLD', nama: 'NAMA LOP', status: 'Progress Lapangan', sub: 'Sub Status', detail: 'Detail Progres', komit: 'Komitmen Golive', mode: 'prepend', tulis: true },
  OLO: { ss: '1PGH5LCx2zyFn2ps8J9kJ93tc6KjnLc1Hof1F2SB8DBM', gid: 595945143,  id: 'IHLD', nama: 'NAMA PROYEK', status: 'Progress Lapangan', sub: 'Sub Status', detail: 'Detail Progres', komit: 'Komitmen Golive', mode: 'prepend', tulis: true },
  MAI: { ss: '1IjQlgcalNYnGP1AtoVCD8hwa9Sx7TmF-hFuHJyCez8k', gid: 0,           id: 'ID-IHLD', nama: 'NAMA LOP', status: 'Status', sub: 'SUB STATUS KONS', detail: 'DETAIL STATUS', komit: 'KOMITMEN GOLIVE', mode: 'prepend', tulis: true }
};

function norm_(s){ return String(s == null ? '' : s).replace(/\s+/g, ' ').trim().toUpperCase(); }
function json_(o){ return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
function tz_(){ return Session.getScriptTimeZone() || 'Asia/Jakarta'; }

function sheetOf_(cfg){
  const ss = SpreadsheetApp.openById(cfg.ss);
  const sh = ss.getSheets().filter(function(s){ return s.getSheetId() === cfg.gid; })[0];
  if(!sh) throw new Error('Tab gid ' + cfg.gid + ' tidak ditemukan');
  return sh;
}
/** Cari baris header (mengandung kolom ID) dan peta nama-kolom -> nomor kolom (1-based). */
function petaHeader_(sh, cfg){
  const maxScan = Math.min(sh.getLastRow(), 15);
  const vals = sh.getRange(1, 1, maxScan, sh.getLastColumn()).getValues();
  for(let r = 0; r < vals.length; r++){
    if(vals[r].some(function(c){ return norm_(c) === norm_(cfg.id); })){
      const map = {}; vals[r].forEach(function(h, i){ const k = norm_(h); if(k && !(k in map)) map[k] = i + 1; });
      return { row: r + 1, map: map };
    }
  }
  throw new Error('Header ' + cfg.id + ' tidak ditemukan');
}
function ambilLog_(){
  const ss = SpreadsheetApp.openById(LOG_SS_ID);
  let sh = ss.getSheetByName(TAB_LOG_PROGRESS);
  if(!sh){ sh = ss.insertSheet(TAB_LOG_PROGRESS); sh.setFrozenRows(1); sh.getRange(1, 1, 1, HDR_LOG_PROGRESS.length).setValues([HDR_LOG_PROGRESS]).setFontWeight('bold'); }
  return sh;
}

function doGet(e){
  try{
    const p = (e && e.parameter) || {};
    const pin = PropertiesService.getScriptProperties().getProperty('PIN');
    if(pin && p.pin !== pin) return json_({ ok: false, error: 'PIN salah' });
    if(p.action === 'ping') return json_({ ok: true, programs: Object.keys(PROGRAMS) });
    if(p.action === 'log') return json_(riwayat_(p.program, p.id));
    if(p.action === 'latest') return json_(terbaru_(p.program));
    if(p.action === 'update') return json_(update_(p));
    return json_({ ok: false, error: 'action tidak dikenal' });
  }catch(err){ return json_({ ok: false, error: String(err && err.message || err) }); }
}
function doPost(e){
  try{
    const p = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    const pin = PropertiesService.getScriptProperties().getProperty('PIN');
    if(pin && p.pin !== pin) return json_({ ok: false, error: 'PIN salah' });
    return json_(p.action === 'log' ? riwayat_(p.program, p.id) : (p.action === 'latest' ? terbaru_(p.program) : update_(p)));
  }catch(err){ return json_({ ok: false, error: String(err && err.message || err) }); }
}

function riwayat_(program, id){
  const sh = ambilLog_(); if(sh.getLastRow() < 2) return { ok: true, log: [] };
  const rows = sh.getRange(2, 1, sh.getLastRow() - 1, HDR_LOG_PROGRESS.length).getDisplayValues()
    .filter(function(r){ return r[1] === program && String(r[2]) === String(id); }).reverse().slice(0, 30)
    .map(function(r){ let mt = ''; try{ mt = matText_(JSON.parse(r[13] || '{}')); }catch(e){} return { waktu: r[0], pengupdate: r[4], status: r[5], sub: r[6], komit: r[7], detail: r[8], material: mt }; });
  return { ok: true, log: rows };
}

/** Update terakhir per LoP (status/sub/komitmen terbaru + nilai sheet saat itu), untuk overlay di dashboard. */
function terbaru_(program){
  const sh = ambilLog_(); if(sh.getLastRow() < 2) return { ok: true, items: {}, akum: {} };
  const rows = sh.getRange(2, 1, sh.getLastRow() - 1, HDR_LOG_PROGRESS.length).getValues(), out = {}, akum = {};
  rows.forEach(function(r){
    r = r.map(function(x, i){ return i === 0 && x instanceof Date ? x.toISOString() : String(x == null ? '' : x); });
    if(r[1] !== program) return; const id = String(r[2]); const o = out[id] = out[id] || {};
    if(r[5]){ o.status = r[5]; o.awalStatus = r[10]; }
    if(r[6]){ o.sub = r[6]; o.awalSub = r[11]; }
    if(r[7]){ o.komit = r[7]; o.awalKomit = r[12]; }
    o.waktu = r[0]; o.pengupdate = r[4]; if(r[8]) o.detail = r[8];
    try{ const m = JSON.parse(r[13] || '{}'); const a = akum[id] = akum[id] || {}; Object.keys(m).forEach(function(k){ a[k] = (a[k] || 0) + Number(m[k] || 0); }); }catch(e){}
  });
  return { ok: true, items: out, akum: akum };
}

function update_(p){
  const cfg = PROGRAMS[p.program]; if(!cfg) throw new Error('program tidak dikenal: ' + p.program);
  const id = String(p.id || '').trim(); if(!id) throw new Error('id kosong');
  const material = matClean_(p.material), matTxt = matText_(material);
  const detail = [matTxt, String(p.detail || '').replace(/\s+/g, ' ').trim()].filter(Boolean).join(' — ').slice(0, 2000);
  const status = String(p.status || '').trim(), sub = String(p.sub || '').trim(), komit = String(p.komit || '').trim();
  if(!detail && !status && !sub && !komit && !matTxt) throw new Error('tidak ada yang diubah');

  const lock = LockService.getScriptLock(); if(!lock.tryLock(20000)) throw new Error('server sibuk, coba lagi');
  try{
    if(!cfg.tulis){
      ambilLog_().appendRow([new Date(), p.program, id, String(p.nama || ''), p.pengupdate || '', status, sub, komit, detail, 'hanya dicatat (sheet sumber berisi IMPORTRANGE)', String(p.awal_status || ''), String(p.awal_sub || ''), String(p.awal_komit || ''), JSON.stringify(material)]);
      return { ok: true, logOnly: true, catatan: [] };
    }
    const sh = sheetOf_(cfg), h = petaHeader_(sh, cfg);
    const cId = h.map[norm_(cfg.id)];
    const ids = sh.getRange(h.row + 1, cId, Math.max(sh.getLastRow() - h.row, 1), 1).getDisplayValues();
    let idx = -1; for(let i = 0; i < ids.length; i++){ if(String(ids[i][0]).trim() === id){ idx = i; break; } }
    if(idx < 0) throw new Error('ID ' + id + ' tidak ditemukan di sheet ' + p.program);
    const row = h.row + 1 + idx;
    const nama = h.map[norm_(cfg.nama)] ? String(sh.getRange(row, h.map[norm_(cfg.nama)]).getDisplayValue()) : '';
    const catatan = [];

    const tulis = function(kunci, nilai, label){
      const col = h.map[norm_(cfg[kunci])]; if(!col){ catatan.push('kolom ' + label + ' tidak ada'); return; }
      sh.getRange(row, col).setValue(nilai);
    };
    if(status) tulis('status', status, 'Status');
    if(sub) tulis('sub', sub, 'Sub Status');
    if(komit){
      const col = h.map[norm_(cfg.komit)];
      if(!col) catatan.push('kolom Komitmen tidak ada');
      else{
        const m = komit.match(/^(\d{4})-(\d{2})-(\d{2})$/); const cell = sh.getRange(row, col);
        const isDate = cell.getValue() instanceof Date || cell.getNumberFormat().toLowerCase().indexOf('d') >= 0 || cell.getNumberFormat().toLowerCase().indexOf('y') >= 0;
        if(m) cell.setValue(isDate ? new Date(+m[1], +m[2] - 1, +m[3]) : (+m[3]) + '/' + (+m[2]) + '/' + m[1]); else cell.setValue(komit);
      }
    }
    if(detail){
      const col = h.map[norm_(cfg.detail)];
      if(!col) catatan.push('kolom Detail tidak ada');
      else{
        const now = new Date(), tgl = Utilities.formatDate(now, tz_(), 'd/M');
        const entri = tgl + ' ' + detail + (p.pengupdate ? ' (' + String(p.pengupdate).slice(0, 20) + ')' : '');
        const cell = sh.getRange(row, col), lama = String(cell.getValue() || '').trim();
        cell.setValue(!lama ? entri : (cfg.mode === 'append' ? lama + ', ' + entri : entri + ', ' + lama));
      }
    }
    ambilLog_().appendRow([new Date(), p.program, id, nama, p.pengupdate || '', status, sub, komit, detail, catatan.join('; '), String(p.awal_status || ''), String(p.awal_sub || ''), String(p.awal_komit || ''), JSON.stringify(material)]);
    return { ok: true, row: row, nama: nama, catatan: catatan };
  } finally { lock.releaseLock(); }
}

/** Uji sekali dari editor: cek akses & kolom tiap program (tidak menulis apa pun). */
function uji(){
  Object.keys(PROGRAMS).forEach(function(k){
    const cfg = PROGRAMS[k];
    if(!cfg.tulis){ Logger.log(k + ' → mode catat-saja (tidak menulis ke sheet sumber)'); return; }
    try{ const sh = sheetOf_(cfg), h = petaHeader_(sh, cfg);
      const kolom = ['id', 'nama', 'status', 'sub', 'detail', 'komit'].map(function(x){ return cfg[x] + ':' + (h.map[norm_(cfg[x])] ? 'ok' : 'TIDAK ADA'); }).join(', ');
      Logger.log(k + ' → tab "' + sh.getName() + '", header baris ' + h.row + ', ' + (sh.getLastRow() - h.row) + ' baris | ' + kolom);
    }catch(e){ Logger.log(k + ' GAGAL: ' + e.message); }
  });
}

return { doGet: (typeof doGet === 'function' ? doGet : null), doPost: (typeof doPost === 'function' ? doPost : null), uji: (typeof uji === 'function' ? uji : function(){}), ext: (typeof ext_ !== 'undefined' ? ext_ : null) };
})();

/* ================= MODUL Plan (dari PlanIhldAPI.gs) ================= */
const ModPlan = (function(){
/**
 * PlanIhldAPI.gs  —  Penerima BoQ + KML dari iHLD (Web app)
 * Tab "PLAN_IHLD"  : satu baris per LoP x designator (volume > 0)  -> dibaca dashboard (plan material)
 * Tab "IHLD_FILES" : satu baris per LoP (status BoQ, link KML di Drive)
 * Drive            : folder "KML_IHLD" berisi <ID>.kml
 *
 * Deploy: Deploy > New deployment > Web app > Execute as: Me, Who has access: Anyone.
 * PIN (opsional): Project Settings > Script properties > PIN
 */
const MAIN_SS = '1PGH5LCx2zyFn2ps8J9kJ93tc6KjnLc1Hof1F2SB8DBM';
/* Sumber daftar ID-IHLD. Tambah baris baru kalau ada sheet LoP lain: [spreadsheetId, gid] */
const ID_SOURCES = [
  [MAIN_SS, 1041674095],                                   // PT3 UNDER TA
  [MAIN_SS, 745436831],                                    // PT3 UNDER FH
  ['1IjQlgcalNYnGP1AtoVCD8hwa9Sx7TmF-hFuHJyCez8k', 0],     // MAI
  [MAIN_SS, 1903950826],                                   // HEM (kolom IHLD)
  [MAIN_SS, 595945143]                                     // OLO (kolom IHLD)
];
/* Kosongkan = tab hasil ditulis di spreadsheet utama. Kalau sering timeout, buat spreadsheet kosong baru dan isi ID-nya di sini. */
const OUT_SS = '';
/* BoQ lebih tua dari ini (hari) diambil ulang otomatis oleh sinkron berikutnya (menangkap revisi desain). */
const REFRESH_DAYS = 14;
const TAB_PLAN = 'PLAN_IHLD', KML_FOLDER = 'KML_IHLD', TAB_MANUAL = 'PLAN_MANUAL', TAB_PRIO = 'PLAN_PRIORITAS', TAB_KAT = 'PLAN_KATALOG';
/* Satu LoP = satu baris. Kolom tetap di kiri, lalu satu kolom per designator (volume): ODP, TIANG, KABEL. */
const FIXED = ['ID-IHLD', 'NAMA PROYEK', 'DIAMBIL', 'BOQ', 'TOTAL BOQ (Rp)', 'TOTAL TIANG (unit)', 'TOTAL KABEL (m)', 'TOTAL ODP (unit)', 'KML', 'KML LINK'];

function json_(o){ return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
function pinOk_(p){ const pin = PropertiesService.getScriptProperties().getProperty('PIN'); return !pin || String(p || '') === pin; }

/* ---------- parser XLSX (tanpa library) ---------- */
function xmlDecode_(s){ return String(s).replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&apos;/g,"'").replace(/&#(\d+);/g,function(_, n){ return String.fromCharCode(+n); }).replace(/&amp;/g,'&'); }
function colNum_(ref){ const m = /^([A-Z]+)/.exec(ref); let n = 0; for(const c of m[1]) n = n * 26 + (c.charCodeAt(0) - 64); return n; }
function sharedStrings_(xml){
  const out = [], re = /<si>([\s\S]*?)<\/si>/g; let m;
  while((m = re.exec(xml)) !== null){ let t = '', r2 = /<t[^>]*>([\s\S]*?)<\/t>/g, x; while((x = r2.exec(m[1])) !== null) t += x[1]; out.push(xmlDecode_(t)); }
  return out;
}
function sheetRows_(xml, ss){
  const rows = {}, reRow = /<row [^>]*?r="(\d+)"[^>]*?(?:\/>|>([\s\S]*?)<\/row>)/g; let m;
  while((m = reRow.exec(xml)) !== null){
    const rn = +m[1], body = m[2] || '', cells = {}, reC = /<c ([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g; let c;
    while((c = reC.exec(body)) !== null){
      const at = c[1], inner = c[2] || '', ref = /r="([A-Z]+\d+)"/.exec(at); if(!ref) continue;
      const t = (/t="(\w+)"/.exec(at) || [])[1], v = (/<v>([\s\S]*?)<\/v>/.exec(inner) || [])[1];
      let val = null;
      if(t === 's' && v !== undefined) val = ss[+v];
      else if(t === 'inlineStr'){ const tt = /<t[^>]*>([\s\S]*?)<\/t>/.exec(inner); val = tt ? xmlDecode_(tt[1]) : null; }
      else if(v !== undefined){ const n = Number(v); val = isNaN(n) ? xmlDecode_(v) : n; }
      if(val !== null && val !== '') cells[colNum_(ref[1])] = val;
    }
    rows[rn] = cells;
  }
  return rows;
}
/* Hanya simpan: TIANG, KABEL (semua tipe), ODP. Selain itu dibuang supaya ringan. */
function kategori_(des, ura){
  const d = String(des).trim();
  if(/^ODP[\s-]/i.test(d)) return 'ODP';        // ODP Solid-PB-8 AS, ODP-SOLID-PL-8, dst
  if(/^PU-S\d/i.test(d)) return 'TIANG';        // tiang besi (aksesoris PU-AS-* tidak ikut)
  if(/^(AC|DC)-OF-/i.test(d)) return 'KABEL';    // kabel udara/duct semua tipe (baris M-/J- tidak ikut)
  return '';
}
/* hasil: {nama, items:[{des,uraian,satuan,vol,mat,jasa}], totalMat, totalJasa} */
function parseBoq_(ssXml, sheetXml){
  const rows = sheetRows_(sheetXml, sharedStrings_(ssXml)), keys = Object.keys(rows).map(Number).sort(function(a, b){ return a - b; });
  let nama = '', volCol = 7, hdr = 0;
  keys.forEach(function(r){ Object.keys(rows[r]).forEach(function(c){ const v = rows[r][c]; if(typeof v === 'string'){
    if(!nama && /^PROJECT\s*:/i.test(v)) nama = v.replace(/^PROJECT\s*:\s*/i, '').trim();
    if(!hdr && v.trim().toUpperCase() === 'VOL'){ volCol = +c; hdr = r; } } }); });
  const plain = {}, mat = {}; let tm = 0, tj = 0;
  keys.forEach(function(r){
    if(r <= hdr + 1) return; const row = rows[r], des = row[2], vol = row[volCol];
    if(typeof des !== 'string' || typeof vol !== 'number' || !(vol > 0)) return;
    const m = Number(row[volCol + 1]) || 0, jasa = Number(row[volCol + 2]) || 0; tm += m; tj += jasa;
    let dn = des.trim(); if(/^J-/i.test(dn)) return;                     /* baris jasa: volume sama dengan materialnya, jangan dobel */
    const isM = /^M-/i.test(dn); dn = dn.replace(/^M-/i, '');
    const it = { kat: kategori_(dn, '') || 'LAIN', des: dn, uraian: String(row[3] || '').replace(/^(Pengadaan|Pemasangan)\s+/i, '').trim(), satuan: String(row[4] || '').trim(), vol: vol, mat: m, jasa: jasa };
    (isM ? mat : plain)[desKey_(dn)] = it;                                 /* kunci sama: volume ditambah */
  });
  const items = []; Object.keys(plain).forEach(function(k){ items.push(plain[k]); }); Object.keys(mat).forEach(function(k){ if(!plain[k]) items.push(mat[k]); });   /* kode polos menang atas M- */
  return { nama: nama, items: items, totalMat: tm, totalJasa: tj };
}
function parseBoqBase64_(b64){
  const blobs = Utilities.unzip(Utilities.newBlob(Utilities.base64Decode(b64), 'application/zip', 'boq.zip')), byName = {};
  blobs.forEach(function(b){ byName[b.getName()] = b; });
  const ss = byName['xl/sharedStrings.xml'], sh = byName['xl/worksheets/sheet1.xml'];
  if(!sh) throw new Error('sheet1.xml tidak ada (bukan xlsx BoQ iHLD?)');
  return parseBoq_(ss ? ss.getDataAsString('UTF-8') : '', sh.getDataAsString('UTF-8'));
}

/* ---------- sheet & drive ---------- */
function open_(id){
  let err; for(let i = 0; i < 5; i++){ try{ return SpreadsheetApp.openById(id); }catch(e){ err = e; Utilities.sleep(2000 * (i + 1)); } }
  throw err;
}
function kmlFolder_(){ const it = DriveApp.getFoldersByName(KML_FOLDER); return it.hasNext() ? it.next() : DriveApp.createFolder(KML_FOLDER); }
function saveKml_(id, b64){
  const folder = kmlFolder_(), name = id + '.kml', blob = Utilities.newBlob(Utilities.base64Decode(b64), 'application/vnd.google-earth.kml+xml', name), it = folder.getFilesByName(name);
  let f; if(it.hasNext()){ f = it.next(); f.setContent(blob.getDataAsString('UTF-8')); } else f = folder.createFile(blob);
  return { fileId: f.getId(), url: f.getUrl() };
}
function readIds_(only){
  const out = {}; ID_SOURCES.forEach(function(s){
    if(only && only.length && only.indexOf(String(s[1])) < 0) return;
    try{
      const ss = open_(s[0]), sh = ss.getSheets().filter(function(x){ return x.getSheetId() === s[1]; })[0]; if(!sh) return;
      const v = sh.getDataRange().getValues(); let hr = -1, col = -1;
      for(let i = 0; i < Math.min(v.length, 15) && hr < 0; i++) for(let j = 0; j < v[i].length; j++) if(/^(ID-)?IHLD$/.test(String(v[i][j]).trim().toUpperCase())){ hr = i; col = j; break; }
      if(hr < 0) return; for(let i = hr + 1; i < v.length; i++){ const id = String(v[i][col]).trim(); if(/^\d{6,}$/.test(id)) out[id] = 1; }
    }catch(e){}
  });
  return Object.keys(out);
}

/* ---------- tabel lebar: 1 LoP = 1 baris ---------- */
function desKey_(d){ return String(d).replace(/\s+/g, ' ').trim().toUpperCase(); }
function katRank_(name){ const k = kategori_(name, ''); return k === 'ODP' ? 0 : (k === 'TIANG' ? 1 : (k === 'KABEL' ? 2 : 3)); }
function cmpDes_(a, b){ return katRank_(a) - katRank_(b) || a.localeCompare(b, 'en', { numeric: true }); }
/* rows: [{id,nama,diambil,boq,totalBoq,kml,kmlLink,des:{KEY:vol}}] -> matriks 2D (header + baris) */
function buildMatrix_(rows){
  const set = {}; rows.forEach(function(r){ Object.keys(r.des).forEach(function(k){ set[k] = 1; }); });
  const names = Object.keys(set).sort(cmpDes_), head = FIXED.concat(names), out = [head];
  rows.forEach(function(r){
    let t = 0, k = 0, o = 0; Object.keys(r.des).forEach(function(n){ const c = kategori_(n, ''), v = Number(r.des[n]) || 0; if(c === 'TIANG') t += v; else if(c === 'KABEL') k += v; else if(c === 'ODP') o += v; });
    const row = [r.id, r.nama, r.diambil, r.boq, r.totalBoq, t || '', k || '', o || '', r.kml, r.kmlLink];
    names.forEach(function(n){ row.push(r.des[n] !== undefined ? r.des[n] : ''); }); out.push(row);
  });
  return out;
}
function readTable_(sh){
  const n = sh.getLastRow(), m = sh.getLastColumn(); if(n < 2 || m < FIXED.length) return [];
  const v = sh.getRange(1, 1, n, m).getValues(), head = v[0].map(String), rows = [];
  for(let i = 1; i < n; i++){
    const r = v[i]; if(!String(r[0]).trim()) continue; const des = {};
    for(let j = FIXED.length; j < m; j++){ if(head[j] && r[j] !== '' && r[j] !== null) des[head[j]] = r[j]; }
    rows.push({ id: String(r[0]).trim(), nama: r[1], diambil: r[2], boq: r[3], totalBoq: r[4], kml: r[8], kmlLink: r[9], des: des });
  }
  return rows;
}
function planSheet_(){
  const ss = open_(OUT_SS || MAIN_SS); let sh = ss.getSheetByName(TAB_PLAN); if(!sh) sh = ss.insertSheet(TAB_PLAN);
  if(sh.getLastRow() < 1){ sh.getRange(1, 1, 1, FIXED.length).setValues([FIXED]); sh.setFrozenRows(1); sh.setFrozenColumns(2); }
  return sh;
}
function writeTable_(sh, rows){
  const mat = buildMatrix_(rows), w = mat[0].length, h = mat.length;
  if(sh.getMaxColumns() < w) sh.insertColumnsAfter(sh.getMaxColumns(), w - sh.getMaxColumns());
  if(sh.getMaxRows() < h + 5) sh.insertRowsAfter(sh.getMaxRows(), h + 5 - sh.getMaxRows());
  sh.clearContents(); sh.getRange(1, 1, h, w).setValues(mat); sh.getRange(1, 1, 1, w).setFontWeight('bold'); sh.setFrozenRows(1); sh.setFrozenColumns(2);
}
/* terapkan hasil unduhan: items [{id, nama, totalBoq, des, boqOk, kmlOk, kmlLink}] ke daftar baris */
function applyUpdates_(rows, ups, now){
  const byId = {}, man = manualIds_(); rows.forEach(function(r){ byId[r.id] = r; });
  ups.forEach(function(u){
    if(man[u.id] && byId[u.id]){ const m = byId[u.id]; if(u.kmlStat === 'OK'){ m.kml = 'OK'; m.kmlLink = u.kmlLink; } return; }   /* plan diedit manual: jangan ditimpa BoQ iHLD */
    const r = byId[u.id] || (byId[u.id] = { id: u.id, nama: '', diambil: '', boq: '', totalBoq: '', kml: '', kmlLink: '', des: {} });
    if(u.boqStat === 'OK' || r.boq !== 'OK') r.diambil = now;
    if(u.boqStat === 'OK'){ r.boq = 'OK'; r.nama = u.nama || r.nama; r.totalBoq = u.totalBoq; r.des = u.des; } else if(!r.boq || r.boq !== 'OK') r.boq = u.boqStat;
    if(u.kmlStat === 'OK'){ r.kml = 'OK'; r.kmlLink = u.kmlLink; } else if(r.kml !== 'OK') r.kml = u.kmlStat;
  });
  return Object.keys(byId).map(function(k){ return byId[k]; });
}


/* ---------- edit plan manual dari dashboard ---------- */
function manualSheet_(){
  const ss = open_(OUT_SS || MAIN_SS); let sh = ss.getSheetByName(TAB_MANUAL);
  if(!sh){ sh = ss.insertSheet(TAB_MANUAL); sh.getRange(1, 1, 1, 4).setValues([['ID-IHLD', 'OLEH', 'WAKTU', 'PLAN (JSON)']]); sh.setFrozenRows(1); }
  return sh;
}
function manualIds_(){ const sh = manualSheet_(), n = sh.getLastRow(), o = {}; if(n < 2) return o; sh.getRange(2, 1, n - 1, 1).getValues().forEach(function(r){ const id = String(r[0]).trim(); if(id) o[id] = 1; }); return o; }
function manualLog_(id, oleh, des){
  const sh = manualSheet_(), n = sh.getLastRow(), row = [id, oleh || '', new Date(), JSON.stringify(des)];
  if(n >= 2){ const ids = sh.getRange(2, 1, n - 1, 1).getValues(); for(let i = 0; i < ids.length; i++) if(String(ids[i][0]).trim() === id){ sh.getRange(i + 2, 1, 1, 4).setValues([row]); return; } }
  sh.appendRow(row);
}
/* b: {id, nama, oleh, des:{DESIGNATOR: volume}} -> tulis ke baris LoP di PLAN_IHLD (tambah baris/kolom kalau belum ada) */
function planSet_(b){
  const id = String(b.id || '').trim(); if(!/^\d{6,}$/.test(id)) return { ok: false, err: 'ID-IHLD tidak valid' };
  const des = {}; Object.keys(b.des || {}).forEach(function(k){ const v = Number(b.des[k]); if(k && isFinite(v) && v > 0) des[desKey_(k)] = v; });
  const sh = planSheet_(), rows = readTable_(sh); let r = rows.filter(function(x){ return x.id === id; })[0];
  if(!r){ r = { id: id, nama: String(b.nama || ''), diambil: new Date(), boq: 'MANUAL', totalBoq: '', kml: '', kmlLink: '', des: {} }; rows.push(r); }
  r.des = des; if(r.boq !== 'OK') r.boq = 'MANUAL'; if(!r.nama && b.nama) r.nama = String(b.nama);
  writeTable_(sh, rows); manualLog_(id, String(b.oleh || ''), des);
  return { ok: true, id: id, des: des };
}

/* ---------- prioritas ambil ulang (diminta dashboard untuk LoP aktif / tombol "Ambil ulang") ---------- */
function prioSheet_(){
  const ss = open_(OUT_SS || MAIN_SS); let sh = ss.getSheetByName(TAB_PRIO);
  if(!sh){ sh = ss.insertSheet(TAB_PRIO); sh.getRange(1, 1, 1, 2).setValues([['ID-IHLD', 'DIMINTA']]); sh.setFrozenRows(1); }
  return sh;
}
function prioMap_(){ const sh = prioSheet_(), n = sh.getLastRow(), o = {}; if(n < 2) return o; sh.getRange(2, 1, n - 1, 2).getValues().forEach(function(r){ const id = String(r[0]).trim(), t = r[1] instanceof Date ? r[1].getTime() : Date.parse(r[1]); if(id && t) o[id] = t; }); return o; }
/* b.ids: LoP yang BoQ-nya perlu diambil ulang pada sinkron berikutnya (hanya jika data di sheet lebih tua dari permintaan). Entri > 7 hari dibuang. */
function planPrio_(b){
  const ids = (b.ids || []).map(function(x){ return String(x).trim(); }).filter(function(x){ return /^\d{6,}$/.test(x); }).slice(0, 600);
  const m = prioMap_(), now = Date.now(), lim = now - 7 * 86400000, out = [];
  ids.forEach(function(id){ if(!m[id] || m[id] < now - 6 * 3600000) m[id] = now; });   /* permintaan berulang dalam 6 jam tidak menggeser waktu */
  Object.keys(m).forEach(function(id){ if(m[id] > lim) out.push([id, new Date(m[id])]); });
  const sh = prioSheet_(); sh.clearContents(); sh.getRange(1, 1, 1, 2).setValues([['ID-IHLD', 'DIMINTA']]);
  if(out.length) sh.getRange(2, 1, out.length, 2).setValues(out);
  return { ok: true, diminta: ids.length, antrean: out.length };
}

/* ---------- katalog designator: uraian + satuan (dibaca dashboard untuk label material) ---------- */
function katalogUpdate_(items){
  if(!items.length) return; const ss = open_(OUT_SS || MAIN_SS); let sh = ss.getSheetByName(TAB_KAT);
  if(!sh){ sh = ss.insertSheet(TAB_KAT); sh.getRange(1, 1, 1, 3).setValues([['DESIGNATOR', 'URAIAN', 'SATUAN']]); sh.setFrozenRows(1); }
  const n = sh.getLastRow(), cur = {}; if(n >= 2) sh.getRange(2, 1, n - 1, 3).getValues().forEach(function(r){ cur[desKey_(r[0])] = [r[0], r[1], r[2]]; });
  let ch = false; items.forEach(function(x){ const k = desKey_(x.des); if(!cur[k] || (!cur[k][1] && x.uraian)){ cur[k] = [x.des, String(x.uraian || '').slice(0, 90), x.satuan || '']; ch = true; } });
  if(!ch) return; const rows = Object.keys(cur).sort().map(function(k){ return cur[k]; });
  sh.getRange(2, 1, Math.max(sh.getMaxRows() - 1, rows.length), 3).clearContent(); sh.getRange(2, 1, rows.length, 3).setValues(rows);
}

function doGet(e){
  const p = (e && e.parameter) || {}; if(!pinOk_(p.pin)) return json_({ ok: false, err: 'PIN salah' });
  if(p.action === 'ids'){
    const lim = Date.now() - REFRESH_DAYS * 86400000, rows = readTable_(planSheet_()), done = [], pr = prioMap_();
    rows.forEach(function(r){ const t = r.diambil instanceof Date ? r.diambil.getTime() : Date.parse(r.diambil); if(!t) return; if(pr[r.id] && t < pr[r.id]) return;   /* diminta ambil ulang dan belum diambil sesudah permintaan */ if(r.boq === 'MANUAL' && r.kml === 'OK') done.push(r.id); else if(r.boq === 'OK' && String(r.kml).indexOf('GAGAL') !== 0 && t > lim) done.push(r.id); else if(r.boq === 'KOSONG' && t > Date.now() - 3 * 86400000) done.push(r.id); });   /* KOSONG = iHLD tidak punya file: jangan diulang tiap sinkron (coba lagi tiap 3 hari) */
    return json_({ ok: true, ids: readIds_(p.gids ? String(p.gids).split(',') : null), done: done, total: rows.length, refreshHari: REFRESH_DAYS });
  }
  if(p.action === 'ping') return json_({ ok: true });
  return json_({ ok: true, info: 'PlanIhldAPI siap', tab: TAB_PLAN });
}

function doPost(e){
  const lock = LockService.getScriptLock(); lock.waitLock(60000);
  try{
    const b = JSON.parse(e.postData.contents || '{}'); if(!pinOk_(b.pin)) return json_({ ok: false, err: 'PIN salah' });
    if(b.action === 'plan_set') return json_(planSet_(b));
    if(b.action === 'plan_prio') return json_(planPrio_(b));
    if(b.action !== 'put') return json_({ ok: false, err: 'aksi tidak dikenal' });
    const sh = planSheet_(), now = new Date(), ups = [], res = [], katItems = [];
    (b.items || []).forEach(function(it){
      const id = String(it.id), u = { id: id, boqStat: 'KOSONG', kmlStat: 'KOSONG', des: {}, nama: '', totalBoq: '', kmlLink: '' };
      try{ if(it.boq){ const r = parseBoqBase64_(it.boq); u.nama = r.nama; u.totalBoq = r.totalMat + r.totalJasa; r.items.forEach(function(x){ const k = desKey_(x.des); u.des[k] = (u.des[k] || 0) + x.vol; katItems.push(x); }); u.boqStat = 'OK'; } }catch(err){ u.boqStat = 'GAGAL: ' + err.message; }
      try{ if(it.kml){ u.kmlLink = saveKml_(id, it.kml).url; u.kmlStat = 'OK'; } }catch(err){ u.kmlStat = 'GAGAL: ' + err.message; }
      ups.push(u); res.push({ id: id, boq: u.boqStat, kml: u.kmlStat, kolom: Object.keys(u.des).length });
    });
    writeTable_(sh, applyUpdates_(readTable_(sh), ups, now)); try{ katalogUpdate_(katItems); }catch(err){}
    return json_({ ok: true, hasil: res });
  }catch(err){ return json_({ ok: false, err: String(err && err.message || err) }); }
  finally{ lock.releaseLock(); }
}

/* Jalankan sekali dari editor untuk memberi izin Drive + Sheets. */
function uji(){ planSheet_(); manualSheet_(); prioSheet_(); kmlFolder_(); Logger.log('IDs: ' + readIds_().length); }

return { doGet: (typeof doGet === 'function' ? doGet : null), doPost: (typeof doPost === 'function' ? doPost : null), uji: (typeof uji === 'function' ? uji : function(){}), ext: (typeof ext_ !== 'undefined' ? ext_ : null) };
})();

/* ================= MODUL Catatan (dari CatatanQeAPI.gs) ================= */
const ModCatatan = (function(){
/**
 * CATATAN QE API — simpan kolom "Catatan" dari halaman QE Dashboard (Dusem, BRT Medan, QE Lubuk Pakam) ke Google Sheet.
 * Project Apps Script TERPISAH (beri nama "Catatan QE"). Tanpa PIN.
 * ---------------------------------------------------------------
 * Catatan otomatis masuk ke tab di spreadsheet PROGRESS DEPLOYMENT - ED SUMBAGUT:
 *   CATATAN DUSEM : NAMA LOP | CATATAN | OLEH | WAKTU
 *   CATATAN BRT   : SEGMEN | ITEM | CATATAN | OLEH | WAKTU
 *   CATATAN LP    : JALAN | ITEM | CATATAN | OLEH | WAKTU
 *   LOG_CATATAN   : riwayat semua perubahan (otomatis dibuat)
 *
 * CARA PASANG
 * 1. script.google.com -> New project -> beri nama "Catatan QE" -> tempel file ini -> Save.
 * 2. Pilih fungsi "uji" -> Run -> izinkan akses Spreadsheet (akun harus punya akses EDIT ke spreadsheet di atas).
 * 3. Deploy > New deployment > Web app: Execute as = Me, Who has access = Anyone. Salin URL /exec.
 * 4. Kirim URL /exec ke Claude (atau isi NOTE_API_URL di qe-recap.js).
 * 5. Setiap mengubah kode: Deploy > Manage deployments > pensil > New version > Deploy.
 * ---------------------------------------------------------------
 */
var QE_SS_ID = '1dJxjgK-Y57g4Qii-M3SDgVXmWBVjNLvKjNQaiaUbDkc';
var CAT_TABS = {
  DUSEM: { tab:'CATATAN DUSEM', hdr:['NAMA LOP','CATATAN','OLEH','WAKTU'],           nKey:1 },
  BRT:   { tab:'CATATAN BRT',   hdr:['SEGMEN','ITEM','CATATAN','OLEH','WAKTU'],       nKey:2 },
  LP:    { tab:'CATATAN LP',    hdr:['JALAN','ITEM','CATATAN','OLEH','WAKTU'],        nKey:2 }
};
function catSheet_(ss, m){
  var c = CAT_TABS[m], sh = ss.getSheetByName(c.tab);
  if(!sh){ sh = ss.insertSheet(c.tab); sh.setFrozenRows(1); sh.getRange(1,1,1,c.hdr.length).setValues([c.hdr]).setFontWeight('bold'); }
  return sh;
}
function catOpen_(){
  var last; for(var i = 0; i < 4; i++){ try{ return SpreadsheetApp.openById(QE_SS_ID); }catch(e){ last = e; Utilities.sleep(800*(i+1)); } }
  throw last;
}
function catatanList_(){
  var ss = catOpen_(), out = {};
  Object.keys(CAT_TABS).forEach(function(m){
    var c = CAT_TABS[m], sh = ss.getSheetByName(c.tab); if(!sh || sh.getLastRow() < 2) return;
    sh.getRange(2,1,sh.getLastRow()-1,c.hdr.length).getValues().forEach(function(r){
      if(!r[0]) return;
      var lop = String(r[0]), item = c.nKey === 2 ? String(r[1]) : '', i0 = c.nKey;
      var w = r[i0+2]; out[m+'|'+lop+'|'+item] = { t:String(r[i0]||''), by:String(r[i0+1]||''), at: w instanceof Date ? w.toISOString() : String(w||'') };
    });
  });
  return out;
}
function catatanPut_(p){
  var m = String(p.modul||'').toUpperCase(), c = CAT_TABS[m]; if(!c) return {ok:false, error:'modul tidak dikenal'};
  var lop = String(p.lop||'').trim().slice(0,300), item = c.nKey === 2 ? String(p.item||'').trim().slice(0,300) : '';
  var teks = String(p.teks == null ? '' : p.teks).slice(0,2000), oleh = String(p.oleh||'').trim().slice(0,60) || '-';
  if(!lop) return {ok:false, error:'nama kosong'};
  var lock = LockService.getScriptLock(); lock.waitLock(30000);
  try{
    var ss = catOpen_(), sh = catSheet_(ss, m), now = new Date(), n = sh.getLastRow(), row = c.nKey === 2 ? [lop,item,teks,oleh,now] : [lop,teks,oleh,now], r = 0;
    if(n >= 2){
      var v = sh.getRange(2,1,n-1,c.nKey).getValues();
      for(var i = 0; i < v.length; i++){ if(String(v[i][0]) === lop && (c.nKey === 1 || String(v[i][1]) === item)){ r = i+2; break; } }
    }
    if(r) sh.getRange(r,1,1,row.length).setValues([row]); else sh.appendRow(row);
    var lg = ss.getSheetByName('LOG_CATATAN');
    if(!lg){ lg = ss.insertSheet('LOG_CATATAN'); lg.setFrozenRows(1); lg.getRange(1,1,1,6).setValues([['WAKTU','MODUL','LOP / SEGMEN / JALAN','ITEM','CATATAN','OLEH']]).setFontWeight('bold'); }
    lg.appendRow([now, m, lop, item, teks, oleh]);
    return {ok:true, at: now.toISOString()};
  } finally { lock.releaseLock(); }
}


function out_(o){ return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
function doGet(e){
  try{
    var p = (e && e.parameter) || {};
    if(p.action === 'catatan') return out_({ok:true, notes:catatanList_()});
    return out_({ok:true, info:'Catatan QE API siap', actions:['catatan']});
  }catch(err){ return out_({ok:false, error:String(err && err.message || err)}); }
}
function doPost(e){
  try{
    var p = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    if(p.action === 'catatan_put') return out_(catatanPut_(p));
    return out_({ok:false, error:'action tidak dikenal'});
  }catch(err){ return out_({ok:false, error:String(err && err.message || err)}); }
}
function uji(){ Logger.log('catatan terbaca: ' + Object.keys(catatanList_()).length); }

return { doGet: (typeof doGet === 'function' ? doGet : null), doPost: (typeof doPost === 'function' ? doPost : null), uji: (typeof uji === 'function' ? uji : function(){}), ext: (typeof ext_ !== 'undefined' ? ext_ : null) };
})();

/* ================= MODUL Kml (dari KmlDriveAPI.gs) ================= */
const ModKml = (function(){
/**
 * KmlDriveAPI.gs — Web App kecil supaya dashboard bisa membaca file KML/KMZ
 * dari folder Google Drive "KaeMeL" secara otomatis (file baru langsung terbaca).
 *
 * CARA PASANG (sekali saja):
 * 1. script.google.com → Proyek baru → tempel seluruh file ini → Simpan.
 * 2. Deploy → Deployment baru → jenis "Aplikasi web"
 *      Jalankan sebagai : Saya (akun yang punya folder KaeMeL)
 *      Yang punya akses : Siapa saja
 *    → Deploy → izinkan akses Drive → salin URL yang berakhiran /exec
 * 3. Kirim URL /exec itu ke Claude (atau isi KML_API_URL di kml-links.js).
 *
 * Keamanan: hanya file di dalam folder ROOT_FOLDER_ID (KaeMeL) yang bisa dibaca.
 */
var ROOT_FOLDER_ID = '1Gsrj6ko7Bkb9M6V7a-v_Tyrb9JhdjF1h'; // folder KaeMeL

function doGet(e){
  var p = (e && e.parameter) || {};
  try{
    if(p.action === 'list') return out_(listFolder_(p.folder || ROOT_FOLDER_ID));
    if(p.action === 'get')  return out_(getFile_(p.id));
    return out_({ok:true, info:'KML Drive API', actions:['list','get']});
  }catch(err){
    return out_({ok:false, error:String(err && err.message || err)});
  }
}

function out_(o){
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

/* apakah folder/file berada di bawah ROOT_FOLDER_ID? */
function inRoot_(item){
  if(item.getId() === ROOT_FOLDER_ID) return true;
  var ps = item.getParents();
  while(ps.hasNext()){ if(inRoot_(ps.next())) return true; }
  return false;
}

function listFolder_(folderId){
  var f = DriveApp.getFolderById(folderId);
  if(!inRoot_(f)) throw new Error('Folder di luar KaeMeL');
  var files = [], it = f.getFiles();
  while(it.hasNext()){
    var x = it.next(), n = x.getName(), m = n.match(/\.(kml|kmz)$/i);
    if(!m) continue;
    files.push({id:x.getId(), name:n.replace(/\.(kml|kmz)$/i,''), ext:m[1].toLowerCase(), size:x.getSize(), date:Utilities.formatDate(x.getLastUpdated(),'Asia/Jakarta','yyyy-MM-dd')});
  }
  files.sort(function(a,b){ return a.name < b.name ? -1 : 1; });
  return {ok:true, folder:f.getName(), files:files};
}

function getFile_(id){
  var x = DriveApp.getFileById(id);
  if(!inRoot_(x)) throw new Error('File di luar KaeMeL');
  var n = x.getName(), m = n.match(/\.(kml|kmz)$/i);
  if(!m) throw new Error('Bukan KML/KMZ');
  return {ok:true, id:id, ext:m[1].toLowerCase(), b64:Utilities.base64Encode(x.getBlob().getBytes())};
}

/* Uji manual dari editor: Run → testList */
function testList(){ Logger.log(JSON.stringify(listFolder_('12oYzeI6sbR5fep4boX8-aXZJD-LHvNtF')).slice(0,500)); }

return { doGet: (typeof doGet === 'function' ? doGet : null), doPost: (typeof doPost === 'function' ? doPost : null), uji: (typeof testList === 'function' ? testList : function(){}), ext: (typeof ext_ !== 'undefined' ? ext_ : null) };
})();

/* ================= MODUL Rekap (dari RekapTelegramAPI.gs) ================= */
const ModRekap = (function(){
/**
 * REKAP TELEGRAM  -  rekap update progress harian dari tim, dibroadcast lewat bot "Assistance ED" (@GOPT2SBUbot).
 * ---------------------------------------------------------------
 * Sumber : tab LOG_PROGRESS (isian tim di dashboard "Update Progress") + plan di tab PLAN_IHLD.
 * Isi    : per laporan (PT3, HEM, OLO) -> per DISTRICT -> per LoP yang diupdate hari ini:
 *          aktivitas (kolom pengupdate), status, material terpasang hari ini, akumulasi vs plan, dan catatan/detail terakhir.
 * Kirim  : ke grup CHAT_REKAP (topik THREAD_REKAP); district di ROUTE_DISTRICT (mis. BINJAI) ke grupnya sendiri. Laporan PT3 (TA+FH+MAI), HEM, OLO -> masing-masing dipecah per DISTRICT (Medan, Binjai, Banda Aceh, Rantau Prapat, Pematang Siantar, Padang Sidempuan), satu pesan tiap distrik.
 * Izin   : token bot disimpan di Project Settings > Script properties > TG_TOKEN  (BUKAN di kode).
 * Tes    : Script property TG_TEST_CHAT = chat id japri kamu -> semua rekap masuk ke sana dulu, tidak ke grup.
 * Jadwal : jalankan pasangTriggerRekap() sekali (default tiap hari jam JAM_REKAP WIB).
 */
const REKAP_JAM = 17;           // jam kirim otomatis (WIB)
const REKAP_MAKS_LOP = 40;      // batas LoP per program di satu rekap
const REKAP_SENYAP_KOSONG = true;
const REKAP_PROGRAM = { TA: 'PT3 TA', FH: 'PT3 FH', HEM: 'HEM', OLO: 'OLO', MAI: 'PT3 MAI' };
const CHAT_REKAP = '-1003848148318';   // grup tujuan rekap
const REKAP_WIL = '';            // district yang dikirim saat rekap harian (kosongkan '' untuk semua district)
const ROUTE_DISTRICT = {            // tujuan khusus per district (selain itu pakai CHAT_REKAP / THREAD_REKAP). 
  'MEDAN':  { chat: '-5451354105', thread: 0 },
  'BINJAI': { chat: '-5173217944', thread: 0 }
};
const THREAD_REKAP = 1;                // topik (General = 1). Isi 0 bila grup bukan forum / tanpa topik
const LAPORAN = [ { nama: 'PT3 TA', progs: ['TA'] } ];   // HEM & OLO dinonaktifkan dulu; aktifkan lagi dengan menambah { nama: 'HEM', progs: ['HEM'] }, { nama: 'OLO', progs: ['OLO'] }
//   // satu laporan per kelompok, lalu dipecah per district
const URUT_DISTRICT = ['MEDAN', 'BINJAI', 'BANDA ACEH', 'RANTAU PRAPAT', 'PEMATANG SIANTAR', 'PADANG SIDEMPUAN'];
/* sumber distrik per program: sheet (gid), kolom ID, kolom distrik */
const SUMBER_DISTRICT = {
  TA:  { ss: '1PGH5LCx2zyFn2ps8J9kJ93tc6KjnLc1Hof1F2SB8DBM', gid: 1041674095, id: 'ID-IHLD', kol: 'BRANCH FMC' },
  FH:  { ss: '1PGH5LCx2zyFn2ps8J9kJ93tc6KjnLc1Hof1F2SB8DBM', gid: 745436831,  id: 'ID-IHLD', kol: 'BRANCH FMC' },
  HEM: { ss: '1PGH5LCx2zyFn2ps8J9kJ93tc6KjnLc1Hof1F2SB8DBM', gid: 277538737,  id: 'IHLD',    kol: 'DISTRICT' },
  OLO: { ss: '1PGH5LCx2zyFn2ps8J9kJ93tc6KjnLc1Hof1F2SB8DBM', gid: 1782023053, id: 'IHLD',    kol: 'DISTRICT' },
  MAI: { ss: '1IjQlgcalNYnGP1AtoVCD8hwa9Sx7TmF-hFuHJyCez8k', gid: 0,          id: 'ID-IHLD', kol: 'BRANCH FMC' }
};
const REKAP_SS = '1PGH5LCx2zyFn2ps8J9kJ93tc6KjnLc1Hof1F2SB8DBM';

function rkProp_(k){ return PropertiesService.getScriptProperties().getProperty(k) || ''; }
function rkPinOk_(p){ const pin = rkProp_('PIN'); return !pin || String(p || '') === pin; }
function rkJson_(o){ return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
function rkEsc_(t){ return String(t == null ? '' : t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
function rkTgl_(d){ return Utilities.formatDate(d, 'Asia/Jakarta', 'yyyy-MM-dd'); }
function rkNum_(n){ n = Math.round(Number(n) * 100) / 100; return String(n).replace('.', ','); }
function rkSatuan_(k){ return /^ODP|^ODC|^PC-|^SC-OF|^PS-|^TC-02/i.test(k) ? 'unit' : (/^PU-S|^TIANG|^SS-TIANG/i.test(k) ? 'btg' : (/ADSS|^AC-OF|^KABEL|HDPE|^KT\d|^TC-SM|^DD-/i.test(k) ? 'm' : '')); }
const HARI_ = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'], BULAN_ = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
function rkTglIndo_(d){
  const w = new Date(d.getTime() + 7 * 3600 * 1000);   /* WIB tanpa bergantung timezone project */
  return HARI_[w.getUTCDay()] + ', ' + w.getUTCDate() + ' ' + BULAN_[w.getUTCMonth()] + ' ' + w.getUTCFullYear();
}
function rkPotong_(s, n){ s = String(s || '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1) + '…' : s; }

/** Plan per LoP dari PLAN_IHLD: { id: { designator: volume } } */
function rkPlan_(){
  const sh = SpreadsheetApp.openById(REKAP_SS).getSheetByName('PLAN_IHLD'), out = {};
  if(!sh || sh.getLastRow() < 2) return out;
  const v = sh.getDataRange().getValues(), head = v[0].map(String);
  for(let i = 1; i < v.length; i++){
    const id = String(v[i][0]).trim(); if(!id) continue; const o = {};
    for(let j = 10; j < head.length; j++){ const x = Number(v[i][j]); if(head[j] && x > 0) o[head[j]] = x; }
    out[id] = o;
  }
  return out;
}

/** Baca LOG_PROGRESS: update hari ini (WIB) + akumulasi semua waktu per LoP. */
function rkBacaLog_(tanggal){
  const sh = SpreadsheetApp.openById(REKAP_SS).getSheetByName('LOG_PROGRESS');
  const hasil = { hariIni: {}, akum: {}, terakhir: {} };
  if(!sh || sh.getLastRow() < 2) return hasil;
  const rows = sh.getRange(2, 1, sh.getLastRow() - 1, 14).getValues();
  rows.forEach(function(r){
    const w = r[0] instanceof Date ? r[0] : new Date(r[0]); if(isNaN(w)) return;
    const prog = String(r[1]), id = String(r[2]); if(!prog || !id) return;
    let m = {}; try{ m = JSON.parse(r[13] || '{}'); }catch(e){}
    const kunci = prog + '|' + id, a = hasil.akum[kunci] = hasil.akum[kunci] || {};
    Object.keys(m).forEach(function(k){ a[k] = (a[k] || 0) + Number(m[k] || 0); });
    if(!hasil.terakhir[kunci] || w > hasil.terakhir[kunci]) hasil.terakhir[kunci] = w;
    if(tanggal !== 'SEMUA' && rkTgl_(w) !== tanggal) return;   /* 'SEMUA' = semua update sepanjang waktu */
    const o = hasil.hariIni[kunci] = hasil.hariIni[kunci] || { prog: prog, id: id, nama: String(r[3]), oleh: {}, status: '', sub: '', komit: '', detail: '', mat: {}, n: 0, terakhir: null };
    if(tanggal === 'SEMUA' && (!o.terakhir || w > o.terakhir)) o.terakhir = w;
    o.n++; if(r[3]) o.nama = String(r[3]);
    if(r[4]) o.oleh[String(r[4])] = 1;
    if(r[5]) o.status = String(r[5]); if(r[6]) o.sub = String(r[6]); if(r[7]) o.komit = String(r[7]);
    if(r[8]) o.detail = String(r[8]);
    Object.keys(m).forEach(function(k){ o.mat[k] = (o.mat[k] || 0) + Number(m[k] || 0); });
  });
  return hasil;
}

const REKAP_MATERIAL = /^(AC-OF|KABEL|PU-S|TIANG|ODP)/i;   // hanya material yang ditampilkan di broadcast: kabel, tiang, ODP (kosongkan dengan /./ untuk semua)
function rkMatHariIni_(mat){
  return Object.keys(mat).filter(function(k){ return Number(mat[k]) && REKAP_MATERIAL.test(k); }).map(function(k){
    const s = rkSatuan_(k); return rkEsc_(k) + ' ' + (mat[k] > 0 ? '+' : '') + rkNum_(mat[k]) + (s ? ' ' + s : '');
  }).join(', ');
}
/** Plan vs terpasang untuk SEMUA designator di plan (+ material terpasang di luar plan). Return {baris:[...], persen, ada} */
function rkVsPlan_(akum, plan){
  akum = akum || {}; plan = plan || {};
  const bar = function(p){ const n = Math.max(0, Math.min(5, Math.round(p / 20))); return '▰▰▰▰▰'.slice(0, n) + '▱▱▱▱▱'.slice(0, 5 - n); };
  const ks = Object.keys(plan).filter(function(k){ return REKAP_MATERIAL.test(k); }).sort(function(a, b){ return plan[b] - plan[a]; }), pct = [], baris = [];
  ks.forEach(function(k){
    const t = Number(akum[k] || 0), p = Number(plan[k]), pc = Math.round(t / p * 100), s = rkSatuan_(k);
    pct.push(Math.min(100, t / p * 100));
    baris.push(rkEsc_(k) + ': ' + rkNum_(t) + '/' + rkNum_(p) + (s ? ' ' + s : '') + ' ' + bar(Math.min(100, pc)) + ' ' + pc + '%');
  });
  Object.keys(akum).filter(function(k){ return !(k in plan) && Number(akum[k]) && REKAP_MATERIAL.test(k); }).forEach(function(k){
    const s = rkSatuan_(k); baris.push(rkEsc_(k) + ': ' + rkNum_(akum[k]) + (s ? ' ' + s : '') + ' (di luar plan)');
  });
  const rata = pct.length ? Math.round(pct.reduce(function(a, b){ return a + b; }, 0) / pct.length) : null;
  return { baris: baris, persen: rata, ada: ks.length };
}

/** Peta { id: DISTRICT } per program, dari kolom distrik sheet sumber; gagal baca -> kosong (pakai awalan nama LoP). */
function rkNormDistrict_(v){
  const t = String(v || '').toUpperCase().replace(/\s+/g, ' ').trim(); if(!t) return '';
  if(/ACEH|BNA/.test(t)) return 'BANDA ACEH'; if(/BINJAI|BJI/.test(t)) return 'BINJAI'; if(/RANTAU|RAP\b/.test(t)) return 'RANTAU PRAPAT';
  if(/PEMATANG|SIANTAR|PMS/.test(t)) return 'PEMATANG SIANTAR'; if(/SIDEMPUAN|PSP/.test(t)) return 'PADANG SIDEMPUAN'; if(/MEDAN|MDN/.test(t)) return 'MEDAN';
  return t;
}
function rkPeta_(prog){
  const c = SUMBER_DISTRICT[prog], out = {}; if(!c) return out;
  try{
    const sh = SpreadsheetApp.openById(c.ss).getSheets().filter(function(x){ return x.getSheetId() === c.gid; })[0]; if(!sh) return out;
    const v = sh.getDataRange().getValues(); let h = -1, ci = -1, cd = -1;
    for(let i = 0; i < Math.min(6, v.length) && h < 0; i++){
      const r = v[i].map(function(x){ return String(x).replace(/\s+/g, ' ').trim().toUpperCase(); });
      ci = r.indexOf(c.id); cd = r.indexOf(c.kol); if(ci >= 0 && cd >= 0) h = i;
    }
    if(h < 0) return out;
    for(let i = h + 1; i < v.length; i++){ const id = String(v[i][ci]).trim(); if(id) out[id] = rkNormDistrict_(v[i][cd]); }
  }catch(e){}
  return out;
}
function rkDistrikDariNama_(nama){
  const t = String(nama || '').toUpperCase();
  if(/^(MDN|MEDAN)\b/.test(t)) return 'MEDAN'; if(/^(ACH|BNA)\b/.test(t)) return 'BANDA ACEH'; if(/^BJI\b/.test(t)) return 'BINJAI';
  if(/^RAP\b/.test(t)) return 'RANTAU PRAPAT'; if(/^PMS\b/.test(t)) return 'PEMATANG SIANTAR'; if(/^PSP\b/.test(t)) return 'PADANG SIDEMPUAN';
  return '';
}

/** Update yang hanya ditulis tim di sheet (kolom DETAIL STATUS, mis. "10/12 on progres penarikan kabel") dan tidak ada di LOG_PROGRESS.
 *  Ambil LoP berstatus Instalasi yang entri tanggal terakhirnya jatuh di tanggal rekap (atau maksimal `hari` hari sebelumnya). */
const REKAP_SHEET_STATUS = /instalasi/i;
function rkDariSheet_(tanggal, hari, sudah){
  const out = [], T = new Date(tanggal + 'T12:00:00+07:00'), ty = T.getUTCFullYear(), tm = T.getUTCMonth(), td = T.getUTCDate();
  const tUtc = Date.UTC(ty, tm, td), sehari = 86400000, ok = {};
  LAPORAN.forEach(function(l){ l.progs.forEach(function(p){ ok[p] = 1; }); });
  Object.keys(ok).forEach(function(prog){
    const c = SUMBER_DISTRICT[prog]; if(!c) return;
    try{
      const sh = SpreadsheetApp.openById(c.ss).getSheets().filter(function(x){ return x.getSheetId() === c.gid; })[0]; if(!sh) return;
      const v = sh.getDataRange().getValues(); let h = -1, ci = -1, cd = -1, cs = -1, cn = -1;
      for(let i = 0; i < Math.min(6, v.length) && h < 0; i++){
        const r = v[i].map(function(x){ return String(x).replace(/\s+/g, ' ').trim().toUpperCase(); });
        ci = r.indexOf(c.id); cd = r.indexOf('DETAIL STATUS'); cs = r.indexOf('STATUS'); cn = r.indexOf('NAMA LOP'); if(ci >= 0 && cd >= 0) h = i;
      }
      if(h < 0) return;
      for(let i = h + 1; i < v.length; i++){
        const id = String(v[i][ci]).trim(); if(!id || sudah[prog + '|' + id]) continue;
        if(cs >= 0 && !REKAP_SHEET_STATUS.test(String(v[i][cs]))) continue;
        let best = null;
        String(v[i][cd] || '').split(/\r?\n/).forEach(function(ln){
          const m = ln.trim().match(/^\(?(\d{1,2})\s*[\/\-]\s*(\d{1,2})\)?\s*(.*)$/); if(!m) return;
          const d = +m[1], mo = +m[2]; if(d < 1 || d > 31 || mo < 1 || mo > 12) return;
          const dt = Date.UTC(ty, mo - 1, d); if(dt > tUtc) return;
          if(!best || dt > best.dt) best = { dt: dt, d: d, mo: mo, teks: m[3] };
        });
        if(!best || (tUtc - best.dt) / sehari > hari) continue;
        out.push({ prog: prog, id: id, nama: cn >= 0 ? String(v[i][cn]) : id, oleh: best.teks ? (function(){ const o = {}; o[best.teks] = 1; return o; })() : {}, status: '', sub: '', komit: '', detail: '', mat: {}, n: 0, terakhir: null, tglSheet: (best.d < 10 ? '0' : '') + best.d + '/' + (best.mo < 10 ? '0' : '') + best.mo });
      }
    }catch(e){}
  });
  return out;
}
/** Satu blok teks untuk satu LoP. */
/** Komitmen golive per LoP dari sheet (kolom KOMITMEN GOLIVE) -> {id: nilai}; dipakai untuk menandai LoP Instalasi yang tidak masuk komitmen bulan ini. */
function rkKomitSheet_(prog){
  const c = SUMBER_DISTRICT[prog], out = {}; if(!c) return out;
  try{
    const sh = SpreadsheetApp.openById(c.ss).getSheets().filter(function(x){ return x.getSheetId() === c.gid; })[0]; if(!sh) return out;
    const v = sh.getDataRange().getValues(); let h = -1, ci = -1, ck = -1, cs = -1;
    for(let i = 0; i < Math.min(6, v.length) && h < 0; i++){
      const r = v[i].map(function(x){ return String(x).replace(/\s+/g, ' ').trim().toUpperCase(); });
      ci = r.indexOf(c.id); ck = r.indexOf('KOMITMEN GOLIVE'); cs = r.indexOf('STATUS'); if(ci >= 0 && ck >= 0) h = i;
    }
    if(h < 0) return out;
    for(let i = h + 1; i < v.length; i++){ const id = String(v[i][ci]).trim(); if(id) out[id] = { km: v[i][ck], st: cs >= 0 ? String(v[i][cs]) : '' }; }
  }catch(e){}
  return out;
}
function rkKomitTxt_(v){ if(v instanceof Date) return isNaN(v) ? '' : Utilities.formatDate(v, 'Asia/Jakarta', 'd MMM yyyy'); return String(v == null ? '' : v).trim(); }
function rkBlokLop_(o, no, akum, plan){
  const v = rkVsPlan_(akum, plan);
  let t = '\n\n<b>' + no + '. ' + rkEsc_(rkPotong_(o.nama, 70)) + '</b>\n<code>' + rkEsc_(o.id) + '</code>';
  const akt = Object.keys(o.oleh).join(', '); if(akt) t += '\nAktivitas: ' + rkEsc_(rkPotong_(akt, 90));
  if(o.status || o.sub) t += '\nStatus: ' + rkEsc_([o.status, o.sub].filter(String).join(' / '));
  if(o.komit) t += '\nKomitmen GL: ' + rkEsc_(o.komit);
  if(o.diluarKomit) t += '\n⚠️ <b>Tidak masuk komitmen ' + o.diluarKomit + '</b>';
  const mh = rkMatHariIni_(o.mat); if(o.tglSheet) t += '\nUpdate sheet: ' + o.tglSheet; else if(o.terakhir) t += '\nUpdate terakhir: ' + rkEsc_(rkTglIndo_(o.terakhir)); else if(mh) t += '\n' + (o.lalu ? 'Update: ' : 'Hari ini: ') + mh;
  if(v.baris.length){
    t += '\n\nPlan vs terpasang' + (v.persen !== null ? ' (≈ ' + v.persen + '%)' : '') + ':';
    v.baris.slice(0, 10).forEach(function(x){ t += '\n• ' + x; });
    if(v.baris.length > 10) t += '\n• … +' + (v.baris.length - 10) + ' item lain';
  } else t += '\nPlan belum ada di PLAN_IHLD';
  return t;
}

/** Susun pesan: per LAPORAN (PT3 = TA+FH+MAI, HEM, OLO) lalu per DISTRICT; satu pesan tiap kombinasi (dipecah hanya bila > 3800 karakter). */
function rkSusun_(tanggal, waktuTampil, sheetHari){
  const log = rkBacaLog_(tanggal), plan = rkPlan_(), peta = {}, kom = {}, pesan = [];
  const semua = Object.keys(log.hariIni).map(function(k){ return log.hariIni[k]; }).filter(function(o){ return REKAP_PROGRAM[o.prog]; });
  if(tanggal !== 'SEMUA' && sheetHari !== undefined){ try{ rkDariSheet_(tanggal, sheetHari, log.hariIni).forEach(function(o){ semua.push(o); }); }catch(e){} }
  semua.forEach(function(o){
    if(!peta[o.prog]) peta[o.prog] = rkPeta_(o.prog);
    o.district = peta[o.prog][o.id] || rkDistrikDariNama_(o.nama) || 'LAINNYA';
    o.lalu = tanggal !== 'SEMUA' && tanggal !== rkTgl_(new Date());
    if(!kom[o.prog]) kom[o.prog] = rkKomitSheet_(o.prog);
    const ks = kom[o.prog][o.id] || { km: '', st: '' };
    if(/instalasi/i.test(ks.st || o.status)){
      const kv = ks.km, b = kmBulan_(kv), wb = new Date(Date.now() + 7 * 3600 * 1000);
      if(!b || b.m !== wb.getUTCMonth() + 1 || (b.y && b.y !== wb.getUTCFullYear())){
        const kt = rkKomitTxt_(kv); o.diluarKomit = BLN_INDO_[wb.getUTCMonth()] + ' ini (' + (kt ? 'komitmen: ' + rkEsc_(kt) : 'komitmen kosong') + ')';
      }
    }
  });
  LAPORAN.forEach(function(lap){
    const milik = semua.filter(function(o){ return lap.progs.indexOf(o.prog) >= 0; }), perD = {};
    milik.forEach(function(o){ (perD[o.district] = perD[o.district] || []).push(o); });
    const urut = URUT_DISTRICT.filter(function(d){ return perD[d]; }).concat(Object.keys(perD).filter(function(d){ return URUT_DISTRICT.indexOf(d) < 0; }).sort());
    urut.forEach(function(d){
      const daftar = perD[d], judul = rkEsc_(lap.nama) + ' · ' + rkEsc_(d);
      const kepala = '<b>REKAP UPDATE PROGRESS · ' + judul + '</b>\n' + rkEsc_(waktuTampil) + '\n' + daftar.length + (tanggal === 'SEMUA' ? ' LoP · akumulasi semua update' : ' LoP diupdate');
      const blok = []; let no = 0;
      lap.progs.forEach(function(prog){
        const sub = daftar.filter(function(o){ return o.prog === prog; }).sort(function(a, b){ return b.n - a.n || String(a.nama).localeCompare(String(b.nama)); });
        if(!sub.length) return;
        if(lap.progs.length > 1) blok.push('\n\n<b>▌' + rkEsc_(REKAP_PROGRAM[prog]) + '</b> · ' + sub.length + ' LoP');
        sub.slice(0, REKAP_MAKS_LOP).forEach(function(o){ blok.push(rkBlokLop_(o, ++no, log.akum[prog + '|' + o.id], plan[o.id])); });
        if(sub.length > REKAP_MAKS_LOP) blok.push('\n… dan ' + (sub.length - REKAP_MAKS_LOP) + ' LoP lain, lihat dashboard.');
      });
      let cur = kepala; const bagian = [];
      blok.forEach(function(b){ if((cur + b).length > 3800){ bagian.push(cur); cur = '<b>REKAP ' + judul + ' (lanjutan)</b>' + b; } else cur += b; });
      bagian.push(cur);
      bagian.forEach(function(t){ pesan.push({ district: lap.nama + ' ' + d, wil: d, teks: t }); });
    });
  });
  return pesan;
}

function rkKirim_(chat, thread, teks){
  const token = rkProp_('TG_TOKEN'); if(!token) throw new Error('TG_TOKEN belum diisi di Script properties');
  const body = { chat_id: chat, text: teks, parse_mode: 'HTML', disable_web_page_preview: true };
  if(thread) body.message_thread_id = thread;
  const kirim = function(b){ return JSON.parse(UrlFetchApp.fetch('https://api.telegram.org/bot' + token + '/sendMessage', { method: 'post', contentType: 'application/json', payload: JSON.stringify(b), muteHttpExceptions: true }).getContentText() || '{}'); };
  let j = kirim(body);
  if(!j.ok && thread && /thread/i.test(j.description || '')){ delete body.message_thread_id; j = kirim(body); }   /* grup tanpa topik: ulangi tanpa thread */
  const res = { getResponseCode: function(){ return ''; } };
  if(!j.ok) throw new Error('Telegram: ' + (j.description || res.getResponseCode()));
  return true;
}

/** Inti: susun lalu kirim. opsi.tes=true -> semua ke TG_TEST_CHAT. opsi.kering=true -> tidak kirim, hanya kembalikan teks. */
function rekap_(opsi){
  opsi = opsi || {};
  const sekarang = new Date(), tanggal = opsi.tanggal || rkTgl_(sekarang);
  const tampil = (tanggal === rkTgl_(sekarang) || tanggal === 'SEMUA') ? rkTglIndo_(sekarang) + ' · ' + Utilities.formatDate(sekarang, 'Asia/Jakarta', 'HH:mm') + ' WIB' : 'Update tanggal ' + rkTglIndo_(new Date(tanggal + 'T12:00:00+07:00'));
  let pesan = rkSusun_(tanggal, tampil, opsi.sheetHari);
  const wilPakai = opsi.wil || REKAP_WIL; if(wilPakai) pesan = pesan.filter(function(p){ return p.wil === wilPakai; });   /* hanya satu district */
  const uji = rkProp_('TG_TEST_CHAT'), hasil = [];
  pesan.forEach(function(p){
    let tujuan = ROUTE_DISTRICT[p.wil] || { chat: CHAT_REKAP, thread: THREAD_REKAP || 0 }, status = 'kering';
    if(opsi.tes){ if(!uji) throw new Error('TG_TEST_CHAT belum diisi di Script properties'); tujuan = { chat: uji }; }
    else if(uji && opsi.hormatiTes !== false){ tujuan = { chat: uji }; }
    if(!opsi.kering){ try{ rkKirim_(tujuan.chat, tujuan.thread, p.teks); status = 'terkirim'; }catch(e){ status = 'GAGAL: ' + e.message; } }
    hasil.push({ district: p.district, ke: tujuan.chat + (tujuan.thread ? '#' + tujuan.thread : ''), status: status, teks: p.teks });
  });
  return { ok: true, tanggal: tanggal, jumlah: hasil.length, pesan: hasil };
}

function doGet(e){
  const p = (e && e.parameter) || {};
  try{
    if(p.action === 'rekap_preview') return rkJson_(rekap_({ kering: true, tanggal: p.tanggal || '' }));
    if(p.action === 'rekap_kirim'){
      if(!rkPinOk_(p.pin)) return rkJson_({ ok: false, err: 'PIN salah' });
      return rkJson_(rekap_({ tes: p.tes === '1' }));
    }
    return rkJson_({ ok: true, info: 'rekap telegram siap', aksi: ['rekap_preview', 'rekap_kirim'] });
  }catch(err){ return rkJson_({ ok: false, err: String(err && err.message || err) }); }
}
function doPost(e){ return doGet({ parameter: { action: 'rekap_kirim' } }); }

function uji(){
  const r = rekap_({ kering: true });
  Logger.log('Preview rekap: ' + r.jumlah + ' pesan' + (rkProp_('TG_TOKEN') ? '' : ' (TG_TOKEN belum diisi)'));
  r.pesan.forEach(function(p){ Logger.log('--- ' + p.district + ' -> ' + p.ke + '\n' + p.teks.replace(/<[^>]+>/g, '')); });
}
/** Urutan laporan: (1) komitmen PT3 (LoP & port per tahap), (2) rekap volume yang diupdate dari web. Komitmen gagal tidak menghentikan rekap. */
function rkKomitmenDulu_(opsi){ try{ kirimKomitmen_(opsi); }catch(e){ Logger.log('Komitmen PT3 GAGAL: ' + e.message); } }
const WIL_HARIAN = ['MEDAN', 'BINJAI'];   // district yang dikirim tiap kirimHarian / kirimMedanBinjai; per district: komitmen dulu, lalu rekap volume
function rkHarian_(opsiRekap, tanpaKomitmen){
  WIL_HARIAN.forEach(function(w){
    const o = {}; Object.keys(opsiRekap).forEach(function(k){ o[k] = opsiRekap[k]; }); o.wil = w; if(o.sheetHari === undefined && o.tanggal !== 'SEMUA') o.sheetHari = 0;
    if(!tanpaKomitmen) rkKomitmenDulu_({ wil: w, tes: !!opsiRekap.tes });
    const r = rekap_(o);
    Logger.log(r.tanggal + ' ' + w + ': ' + (r.jumlah ? JSON.stringify(r.pesan.map(function(p){ return p.district + ' ' + p.status; })) : 'tidak ada update ' + w + ', rekap volume tidak dikirim'));
  });
}
/** Tanggal (yyyy-MM-dd, WIB) update terakhir di LOG_PROGRESS untuk satu district; '' bila belum pernah ada. */
function rkTanggalTerakhir_(wil){
  const sh = SpreadsheetApp.openById(REKAP_SS).getSheetByName('LOG_PROGRESS'); if(!sh || sh.getLastRow() < 2) return '';
  const rows = sh.getRange(2, 1, sh.getLastRow() - 1, 4).getValues(), peta = {}, ok = {};
  LAPORAN.forEach(function(l){ l.progs.forEach(function(p){ ok[p] = 1; }); });
  let best = '';
  rows.forEach(function(r){
    const w = r[0] instanceof Date ? r[0] : new Date(r[0]); if(isNaN(w)) return;
    const prog = String(r[1]), id = String(r[2]); if(!ok[prog] || !id) return;
    if(!peta[prog]) peta[prog] = rkPeta_(prog);
    if((peta[prog][id] || rkDistrikDariNama_(r[3]) || 'LAINNYA') !== wil) return;
    const t = rkTgl_(w); if(t > best) best = t;
  });
  return best;
}
/** SATU perintah: per district (Medan, Binjai) kirim komitmen PT3 TA, lalu REKAP UPDATE PROGRESS semua LoP tahap Instalasi (tidak harus diupdate hari ini). Ke grup rute district. */
function kirimTerakhir(){
  Logger.log('kirimTerakhir v14Des-1745: ' + (rkProp_('TG_TEST_CHAT') ? '!! TG_TEST_CHAT TERISI (' + rkProp_('TG_TEST_CHAT') + ') -> semua masuk ke chat itu' : 'TG_TEST_CHAT kosong') + ' | rute: ' + JSON.stringify(ROUTE_DISTRICT));
  WIL_HARIAN.forEach(function(w){
    rkKomitmenDulu_({ wil: w });
    try{ const m = kirimProgresInstalasi_({ wil: w }); Logger.log('Instalasi ' + w + ': ' + m.jumlah + ' LoP'); }catch(e){ Logger.log('Instalasi ' + w + ' GAGAL: ' + e.message); }
  });
}
function kirimMedanBinjai(){ rkHarian_({}); }
/** Rekap AKUMULASI semua update (bukan hanya hari ini) untuk Medan & Binjai; tanpa mengulang laporan komitmen. */
function kirimSemua(){ rkHarian_({ tanggal: 'SEMUA' }, true); }
function kirimHarian(){ rkHarian_({}); }
function kirimBinjai(){ rkKomitmenDulu_({ wil: 'BINJAI' }); const r = rekap_({ wil: 'BINJAI' }); Logger.log(r.tanggal + ' BINJAI: ' + (r.jumlah ? JSON.stringify(r.pesan.map(function(p){ return p.district + ' ' + p.status; })) : 'tidak ada update Binjai hari ini, tidak ada yang dikirim')); }
function kirimMedan(){ rkKomitmenDulu_({ wil: 'MEDAN' }); const r = rekap_({ wil: 'MEDAN' }); Logger.log(r.tanggal + ' MEDAN: ' + (r.jumlah ? JSON.stringify(r.pesan.map(function(p){ return p.district + ' ' + p.status; })) : 'tidak ada update Medan hari ini, tidak ada yang dikirim')); }
function kirimTes(){ rkHarian_({ tes: true }); }
function rkKemarin_(){ return rkTgl_(new Date(Date.now() - 24 * 3600 * 1000)); }
function kirimKemarin(){ rkHarian_({ tanggal: rkKemarin_() }); }
function kirimTesKemarin(){ rkHarian_({ tes: true, tanggal: rkKemarin_() }); }
/** Diagnosa: cek token, tiap grup tujuan (ada/tidaknya bot di dalamnya), TG_TEST_CHAT, lalu kirim pesan tes ke grup rekap. Baca hasilnya di Execution log. */
function cekTelegram(){
  const token = rkProp_('TG_TOKEN'); if(!token){ Logger.log('X TG_TOKEN belum diisi di Script properties'); return; }
  const api = function(m, p){ try{ return JSON.parse(UrlFetchApp.fetch('https://api.telegram.org/bot' + token + '/' + m, { method: 'post', contentType: 'application/json', payload: JSON.stringify(p || {}), muteHttpExceptions: true }).getContentText() || '{}'); }catch(e){ return { ok: false, description: String(e.message || e) }; } };
  const me = api('getMe'); if(!me.ok){ Logger.log('X Token ditolak Telegram: ' + me.description); return; }
  Logger.log('OK Bot: @' + me.result.username);
  const uji = rkProp_('TG_TEST_CHAT');
  Logger.log(uji ? '!! TG_TEST_CHAT TERISI (' + uji + ') -> SEMUA rekap/laporan masuk ke chat itu, BUKAN ke grup. Hapus propertinya agar kirim ke grup.' : 'OK TG_TEST_CHAT kosong (kirim ke grup).');
  const daftar = [{ n: 'Grup rekap', id: CHAT_REKAP, th: THREAD_REKAP || 0 }];
  Object.keys(ROUTE_DISTRICT).forEach(function(k){ daftar.push({ n: 'Distrik ' + k, id: ROUTE_DISTRICT[k].chat, th: ROUTE_DISTRICT[k].thread || 0 }); });
  daftar.forEach(function(g){
    const c = api('getChat', { chat_id: g.id });
    if(!c.ok){ Logger.log('X ' + g.n + ' (' + g.id + '): ' + c.description + '  -> bot belum jadi anggota grup ini, atau chat id salah'); return; }
    const m = api('getChatMember', { chat_id: g.id, user_id: me.result.id });
    Logger.log('OK ' + g.n + ': "' + (c.result.title || '') + '" tipe ' + c.result.type + (c.result.is_forum ? ' (forum/topik)' : '') + ' | status bot: ' + (m.ok ? m.result.status : m.description) + (g.th ? ' | topik ' + g.th : ''));
    try{ rkKirim_(g.id, g.th, 'Tes koneksi bot ED Assistance. Abaikan pesan ini.'); Logger.log('OK pesan tes terkirim ke ' + g.n); }catch(e){ Logger.log('X pesan tes GAGAL ke ' + g.n + ': ' + e.message); }
  });
}
/** Jalankan SEKALI dari editor: memunculkan jendela izin "layanan eksternal" dan mengecek token bot. */
function izinkanTelegram(){
  const token = rkProp_('TG_TOKEN'); if(!token){ Logger.log('TG_TOKEN belum diisi di Script properties'); return; }
  const res = UrlFetchApp.fetch('https://api.telegram.org/bot' + token + '/getMe', { muteHttpExceptions: true });
  const j = JSON.parse(res.getContentText() || '{}');
  Logger.log(j.ok ? 'Token OK, bot: @' + j.result.username : 'Token ditolak Telegram: ' + (j.description || res.getResponseCode()));
}
/** Matikan trigger rekap harian (jam 17.00). Pasang lagi nanti dengan pasangTriggerRekap. */
function hentikanTrigger(){
  let n = 0; ScriptApp.getProjectTriggers().forEach(function(t){ if(t.getHandlerFunction() === 'kirimRekapHarian'){ ScriptApp.deleteTrigger(t); n++; } });
  Logger.log(n ? 'Trigger rekap harian dihapus (' + n + '). Tidak ada kiriman otomatis.' : 'Tidak ada trigger rekap harian terpasang.');
}
function pasangTrigger(){
  ScriptApp.getProjectTriggers().forEach(function(t){ if(t.getHandlerFunction() === 'kirimRekapHarian') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('kirimRekapHarian').timeBased().atHour(REKAP_JAM).everyDays(1).inTimezone('Asia/Jakarta').create();
  Logger.log('Trigger terpasang: tiap hari sekitar jam ' + REKAP_JAM + ' WIB');
}

/* ================= LAPORAN: KOMITMEN GOLIVE PT3 BULAN INI (LoP & port per tahap) ================= */
const KM_SUMBER = [ { k: 'TA', gid: 1041674095 } ];   // FH dinonaktifkan dulu; aktifkan lagi dengan menambah { k: 'FH', gid: 745436831 }
const KM_PROGRES = false;   // true = progres kabel/tiang/ODP ikut di tahap Instalasi laporan komitmen; false = laporan progres Instalasi dikirim TERPISAH
const KM_WIL = 'MEDAN';   // filter district laporan komitmen; kosongkan ('') untuk semua district
const BLN_INDO_ = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
const BLN_KEY_ = { jan: 1, feb: 2, mar: 3, apr: 4, mei: 5, may: 5, jun: 6, jul: 7, agu: 8, aug: 8, sep: 9, okt: 10, oct: 10, nov: 11, des: 12, dec: 12 };
function kmBulan_(v){   /* return {m, y|null} atau null */
  if(v instanceof Date) return isNaN(v) ? null : { m: v.getMonth() + 1, y: v.getFullYear() };
  const t = String(v == null ? '' : v).trim(); if(!t) return null;
  const nm = t.match(/([A-Za-z]{3})/); if(nm && BLN_KEY_[nm[1].toLowerCase()]){ const y = t.match(/(\d{4})|\b(\d{2})\b\s*$/); return { m: BLN_KEY_[nm[1].toLowerCase()], y: y ? (y[1] ? +y[1] : 2000 + +y[2]) : null }; }
  const d = t.match(/^(\d{1,2})[\/\-](\d{1,2})(?:[\/\-](\d{2,4}))?/); if(d){ const y = d[3] ? (d[3].length === 2 ? 2000 + +d[3] : +d[3]) : null; return { m: +d[2], y: y }; }
  return null;
}
function kmRibu_(n){ return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '.'); }
function kmJudulTahap_(s){ return String(s).toLowerCase().replace(/(^|\s)([a-z])/g, function(a, b, c){ return b + c.toUpperCase(); }); }

/** Hitung LoP & port per tahap untuk komitmen golive bulan berjalan (WIB). */
function kmHitung_(wil){
  const w = new Date(Date.now() + 7 * 3600 * 1000), bln = w.getUTCMonth() + 1, thn = w.getUTCFullYear();
  const ss = SpreadsheetApp.openById(REKAP_SS), agg = {}, tanpa = {}, sheets = ss.getSheets();
  KM_SUMBER.forEach(function(src){
    const sh = sheets.filter(function(x){ return x.getSheetId() === src.gid; })[0]; if(!sh) throw new Error('Sheet ' + src.k + ' tidak ditemukan');
    const v = sh.getDataRange().getValues(), h = v[0].map(function(x){ return String(x).replace(/\s+/g, ' ').trim().toUpperCase(); });
    const ci = { id: h.indexOf('ID-IHLD'), st: h.indexOf('STATUS'), port: h.indexOf('PORT PLAN'), km: h.indexOf('KOMITMEN GOLIVE') }; const cn = h.indexOf('NAMA LOP'); const cw = wil ? h.indexOf('BRANCH FMC') : -1; if(wil && cw < 0) throw new Error('Kolom BRANCH FMC tidak ada di sheet ' + src.k);
    Object.keys(ci).forEach(function(k){ if(ci[k] < 0) throw new Error('Kolom ' + k + ' tidak ada di sheet ' + src.k); });
    for(let i = 1; i < v.length; i++){
      const r = v[i]; if(!String(r[ci.id]).trim()) continue;
      if(wil && rkNormDistrict_(r[cw]) !== wil) continue;
      const b = kmBulan_(r[ci.km]);
      if(!b){ const sn = parseInt(String(r[ci.st]), 10); if(sn >= 1 && sn <= 6){ const sk = String(r[ci.st]).trim(), q = tanpa[sk] = tanpa[sk] || [0, 0]; q[0]++; q[1] += Number(String(r[ci.port]).replace(/[^\d]/g, '')) || 0; } continue; }
      if( b.m !== bln || (b.y && b.y !== thn)) continue;
      const st = String(r[ci.st]).trim() || '(tanpa status)', a = agg[st] = agg[st] || { ta: [0, 0], fh: [0, 0], items: [] };
      const p = Number(String(r[ci.port]).replace(/[^\d]/g, '')) || 0, t = a[src.k.toLowerCase()]; t[0]++; t[1] += p;
      a.items.push({ id: String(r[ci.id]).trim(), nama: cn >= 0 ? String(r[cn]).trim() : '', port: p, gl: rkKomitTxt_(r[ci.km]) });
    }
  });
  return { bln: bln, thn: thn, agg: agg, tanpa: tanpa };
}
function kmNama_(n, id){ const t = String(n || '').replace(/^(MDN|ACH|BNA|BJI|RAP|PMS|PSP)\s+(JPP\s+)?PT[34][\s\-]+/i, '').trim(); return rkPotong_(t || id, 42); }
function kmSusun_(wil){
  const d = kmHitung_(wil), keys = Object.keys(d.agg).sort(function(a, b){ return (parseInt(a, 10) || 0) - (parseInt(b, 10) || 0); });
  const tot = { lop: 0, port: 0 }, w = new Date(), GARIS = '━━━━━━━━━━━━━━━━', adaProgres = KM_PROGRES && keys.some(function(k){ return parseInt(k, 10) === 5 || parseInt(k, 10) === 6; });
  const lg = adaProgres ? rkBacaLog_('SEMUA') : null, pl = adaProgres ? rkPlan_() : null;
  const blok = function(k){   // satu tahap: judul + subtotal, lalu tiap LoP (nama, id, port)
    const a = d.agg[k], n = parseInt(k, 10), lop = a.ta[0] + a.fh[0], port = a.ta[1] + a.fh[1], nm = String(k).replace(/^\d+\.\s*/, '').toUpperCase();
    let x = '<b>' + rkEsc_(nm) + '</b> · ' + lop + ' LoP · <b>' + kmRibu_(port) + '</b> port';
    a.items.sort(function(p, q){ return q.port - p.port || String(p.nama).localeCompare(String(q.nama)); }).forEach(function(o){
      x += '\n• ' + rkEsc_(kmNama_(o.nama, o.id)) + '\n    <code>' + rkEsc_(o.id) + '</code> · <b>' + o.port + '</b> port' + (lg && (n === 5 || n === 6) ? ' · ' + piTgl_(lg.terakhir['TA|' + o.id]) + piDetail_(pl[o.id] || {}, lg.akum['TA|' + o.id] || {}) : '');
    });
    return x;
  };
  const utama = keys.filter(function(k){ return parseInt(k, 10) !== 0; });
  utama.forEach(function(k){ const a = d.agg[k], l = a.ta[0] + a.fh[0], p = a.ta[1] + a.fh[1]; tot.lop += l; tot.port += p });
  let t = '<b>KOMITMEN GOLIVE · PT3 TA</b>\n<b>' + rkEsc_(wil || 'SEMUA DISTRICT') + '</b> · ' + BLN_INDO_[d.bln - 1] + ' ' + d.thn + '\n' + rkEsc_(rkTglIndo_(w) + ' · ' + Utilities.formatDate(w, 'Asia/Jakarta', 'HH:mm') + ' WIB') + '\n' + GARIS;
  utama.forEach(function(k){ t += '\n\n' + blok(k); });
  return { teks: t.replace(/\s+$/, ''), tot: tot };
}
function kirimKomitmen_(opsi){
  opsi = opsi || {}; const wil = opsi.wil !== undefined ? opsi.wil : KM_WIL, m = kmSusun_(wil);
  if(opsi.kering){ Logger.log(m.teks.replace(/<[^>]+>/g, '')); return m; }
  const uji = rkProp_('TG_TEST_CHAT'); if(opsi.tes && !uji) throw new Error('TG_TEST_CHAT belum diisi di Script properties');
  const rt = wil && ROUTE_DISTRICT[wil], tujuan = opsi.ke && !(opsi.tes || uji) ? opsi.ke : (opsi.tes || uji) ? { chat: uji, thread: 0 } : (rt ? { chat: rt.chat, thread: rt.thread || 0 } : { chat: CHAT_REKAP, thread: THREAD_REKAP || 0 });
  rkKirim_(tujuan.chat, tujuan.thread, m.teks); Logger.log('Komitmen PT3 terkirim ke ' + tujuan.chat + (tujuan.thread ? '#' + tujuan.thread : '')); return m;
}
/** SATU perintah ke grup ED: per district (Medan, Binjai) komitmen, lalu REKAP UPDATE PROGRESS semua LoP Instalasi = 4 pesan. */
function kirimLaporanGrupEd(){
  const ke = { chat: CHAT_REKAP, thread: THREAD_REKAP || 0 };
  Logger.log('kirimLaporanGrupEd v18:05 -> 4 pesan (komitmen + progres Instalasi, Medan & Binjai) ke ' + ke.chat + (rkProp_('TG_TEST_CHAT') ? ' | !! TG_TEST_CHAT TERISI: masuk ke ' + rkProp_('TG_TEST_CHAT') : ''));
  WIL_HARIAN.forEach(function(w){
    try{ kirimKomitmen_({ wil: w, ke: ke }); }catch(e){ Logger.log('Komitmen ' + w + ' GAGAL: ' + e.message); }
    try{ const m = kirimProgresInstalasi_({ wil: w, ke: ke }); Logger.log('Instalasi ' + w + ': ' + m.jumlah + ' LoP'); }catch(e){ Logger.log('Instalasi ' + w + ' GAGAL: ' + e.message); }
  });
}
/** Nama lama: sekarang sama dengan kirimLaporanGrupEd (4 pesan), supaya tidak ada dua perintah yang hasilnya beda. */
function kirimKomitmenGrupEd(){ kirimLaporanGrupEd(); }
function previewKomitmenPt3(){ kirimKomitmen_({ kering: true }); }
function kirimKomitmenPt3(){ kirimKomitmen_({}); }
function kirimTesKomitmenPt3(){ kirimKomitmen_({ tes: true }); }


/* ================= LAPORAN: PROGRESS INSTALASI (semua LoP berstatus Instalasi: kabel, tiang, ODP vs plan) ================= */
const PI_KAT = [ { nama: 'Kabel', re: /^(AC-OF|KABEL)/i, sat: 'm' }, { nama: 'Tiang', re: /^(PU-S|TIANG)/i, sat: 'btg' }, { nama: 'ODP', re: /^ODP/i, sat: 'unit' } ];
const PI_JUM = function(o, re){ return Object.keys(o).reduce(function(a, k){ return re.test(k) ? a + Number(o[k] || 0) : a; }, 0); };
/** Blok progres kabel/tiang/ODP terhadap plan (siap tempel di bawah id LoP). */
function piDetail_(plan, akum){
  return PI_KAT.map(function(k){
    const p = PI_JUM(plan, k.re), d = PI_JUM(akum, k.re);   // tetap tampil walau 0%
    return '\n    ' + k.nama + ': ' + kmRibu_(d) + ' / ' + (p ? kmRibu_(p) : '-') + ' ' + k.sat + (p ? ' (' + Math.round(d / p * 100) + '%)' : (d ? '' : ' (0%)'));
  }).join('');
}
function piTgl_(d){ return d ? 'update ' + rkEsc_(rkTglIndo_(d).replace(/^[^,]+,\s*/, '').replace(/\s\d{4}$/, '')) : 'belum ada update web'; }
function piSusun_(wil){
  const src = KM_SUMBER[0], sh = SpreadsheetApp.openById(REKAP_SS).getSheets().filter(function(x){ return x.getSheetId() === src.gid; })[0]; if(!sh) throw new Error('Sheet ' + src.k + ' tidak ditemukan');
  const v = sh.getDataRange().getValues(), h = v[0].map(function(x){ return String(x).replace(/\s+/g, ' ').trim().toUpperCase(); });
  const ci = { id: h.indexOf('ID-IHLD'), nama: h.indexOf('NAMA LOP'), st: h.indexOf('STATUS'), port: h.indexOf('PORT PLAN'), km: h.indexOf('KOMITMEN GOLIVE'), br: h.indexOf('BRANCH FMC') };
  Object.keys(ci).forEach(function(k){ if(ci[k] < 0) throw new Error('Kolom ' + k + ' tidak ada di sheet ' + src.k); });
  const log = rkBacaLog_('SEMUA'), plan = rkPlan_(), w = new Date(), wb = new Date(Date.now() + 7 * 3600 * 1000), items = [];
  for(let i = 1; i < v.length; i++){
    const r = v[i], id = String(r[ci.id]).trim(); if(!id || !/^5\b/.test(String(r[ci.st]).trim())) continue;
    if(wil && rkNormDistrict_(r[ci.br]) !== wil) continue;
    const b = kmBulan_(r[ci.km]), diKomit = !!b && b.m === wb.getUTCMonth() + 1 && (!b.y || b.y === wb.getUTCFullYear());
    items.push({ id: id, nama: String(r[ci.nama]).trim(), port: Number(String(r[ci.port]).replace(/[^\d]/g, '')) || 0, diKomit: diKomit, akum: log.akum[src.k + '|' + id] || {}, plan: plan[id] || {}, tgl: log.terakhir[src.k + '|' + id] });
  }
  items.sort(function(a, b){ return b.port - a.port || String(a.nama).localeCompare(String(b.nama)); });
  const GARIS = '━━━━━━━━━━━━━━━━';
  let t = '<b>REKAP UPDATE PROGRESS · PT3 TA · INSTALASI</b>\n<b>' + rkEsc_(wil || 'SEMUA DISTRICT') + '</b> · ' + BLN_INDO_[wb.getUTCMonth()] + ' ' + wb.getUTCFullYear() + '\n' + rkEsc_(rkTglIndo_(w) + ' · ' + Utilities.formatDate(w, 'Asia/Jakarta', 'HH:mm') + ' WIB') + '\n' + GARIS + '\n\n<b>INSTALASI</b> · ' + items.length + ' LoP · <b>' + kmRibu_(items.reduce(function(a, o){ return a + o.port; }, 0)) + '</b> port';
  items.forEach(function(o){
    t += '\n\n• ' + rkEsc_(kmNama_(o.nama, o.id)) + '\n    <code>' + rkEsc_(o.id) + '</code> · <b>' + o.port + '</b> port · ' + piTgl_(o.tgl);
    if(!o.diKomit) t += '\n    <i>tidak masuk komitmen bulan ini</i>';
    t += piDetail_(o.plan, o.akum);
  });
  return { teks: t.replace(/\s+$/, ''), jumlah: items.length };
}
function kirimProgresInstalasi_(opsi){
  opsi = opsi || {}; const m = piSusun_(opsi.wil);
  if(opsi.kering){ Logger.log(m.teks.replace(/<[^>]+>/g, '')); return m; }
  const uji = rkProp_('TG_TEST_CHAT'), rt = opsi.wil && ROUTE_DISTRICT[opsi.wil], tujuan = uji ? { chat: uji, thread: 0 } : (opsi.ke || (rt ? { chat: rt.chat, thread: rt.thread || 0 } : { chat: CHAT_REKAP, thread: THREAD_REKAP || 0 }));
  rkKirim_(tujuan.chat, tujuan.thread, m.teks); Logger.log('Progress instalasi ' + (opsi.wil || '') + ' terkirim ke ' + tujuan.chat); return m;
}
function previewProgresInstalasi(){ ['MEDAN', 'BINJAI'].forEach(function(w){ kirimProgresInstalasi_({ wil: w, kering: true }); }); }
/** Progress instalasi Medan + Binjai ke grup ED (CHAT_REKAP). */
function kirimProgresInstalasiGrupEd(){ ['MEDAN', 'BINJAI'].forEach(function(w){ try{ kirimProgresInstalasi_({ wil: w }); }catch(e){ Logger.log('Progress instalasi ' + w + ' GAGAL: ' + e.message); } }); }

const ext_ = { laporanGrupEd: kirimLaporanGrupEd, piPreview: previewProgresInstalasi, piKirim: kirimProgresInstalasiGrupEd, cek: cekTelegram, komitmenGrupEd: kirimKomitmenGrupEd, hentikan: hentikanTrigger, kirimTerakhir: kirimTerakhir, kirimSemua: kirimSemua, kirimMedanBinjai: kirimMedanBinjai, kirimBinjai: kirimBinjai, kirimMedan: kirimMedan, komitmenPreview: previewKomitmenPt3, komitmenKirim: kirimKomitmenPt3, komitmenTes: kirimTesKomitmenPt3, izinkan: izinkanTelegram, kirimKemarin: kirimKemarin, kirimTesKemarin: kirimTesKemarin, kirimHarian: kirimHarian, kirimTes: kirimTes, pasangTrigger: pasangTrigger };

return { doGet: (typeof doGet === 'function' ? doGet : null), doPost: (typeof doPost === 'function' ? doPost : null), uji: (typeof uji === 'function' ? uji : function(){}), ext: (typeof ext_ !== 'undefined' ? ext_ : null) };
})();

/* ================= MODUL Ba (dari BaDriveAPI.gs) ================= */
const ModBa = (function(){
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

return { doGet: (typeof doGet === 'function' ? doGet : null), doPost: (typeof doPost === 'function' ? doPost : null), uji: (typeof uji === 'function' ? uji : function(){}), ext: (typeof ext_ !== 'undefined' ? ext_ : null) };
})();


/* ================= ROUTER ================= */
const MODS_ = { progress: ModProgress, plan: ModPlan, catatan: ModCatatan, kml: ModKml, rekap: ModRekap, ba: ModBa };
const ROUTE_ = { ids: 'plan', put: 'plan', plan_set: 'plan', catatan: 'catatan', catatan_put: 'catatan', list: 'kml', get: 'kml', log: 'progress', latest: 'progress', update: 'progress', rekap_preview: 'rekap', rekap_kirim: 'rekap', ba_list: 'ba', ba_upload: 'ba' };
function jsonR_(o){ return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
function modOf_(mod, action){ const m = String(mod || ROUTE_[action] || '').toLowerCase(); return MODS_[m] ? m : ''; }
function doGet(e){
  const p = (e && e.parameter) || {}, m = modOf_(p.mod, p.action);
  if(!m){
    if(!p.action || p.action === 'ping') return jsonR_({ ok: true, info: 'Dashboard API siap', modules: Object.keys(MODS_), programs: ['TA', 'FH', 'HEM', 'OLO', 'MAI'] });
    return jsonR_({ ok: false, error: 'modul/action tidak dikenal: ' + (p.mod || '') + ' ' + (p.action || ''), modules: Object.keys(MODS_) });
  }
  return MODS_[m].doGet(e);
}
function doPost(e){
  let b = {}; try{ b = JSON.parse((e && e.postData && e.postData.contents) || '{}'); }catch(err){ return jsonR_({ ok: false, error: 'body bukan JSON' }); }
  const m = modOf_(b.mod, b.action) || (b.action ? '' : 'progress');   /* POST lama tanpa action = update progress */
  if(!m || !MODS_[m].doPost) return jsonR_({ ok: false, error: 'modul/action tidak dikenal: ' + (b.mod || '') + ' ' + (b.action || ''), modules: Object.keys(MODS_) });
  return MODS_[m].doPost(e);
}

/* Jalankan dari editor: beri izin Drive + Sheets sekali, sekaligus tes tiap modul. */
function ujiSemua(){ ModProgress.uji(); ModPlan.uji(); ModCatatan.uji(); ModKml.uji(); ModRekap.uji(); ModBa.uji(); Logger.log('Semua modul OK'); }
function ujiProgress(){ ModProgress.uji(); }
function ujiPlan(){ ModPlan.uji(); }
function ujiCatatan(){ ModCatatan.uji(); }
function ujiKml(){ ModKml.uji(); }
function ujiRekap(){ ModRekap.uji(); }
function ujiBa(){ ModBa.uji(); }
/* Rekap Telegram: dipanggil dari editor / trigger */
function kirimRekapHarian(){ ModRekap.ext.kirimHarian(); }
function izinkanTelegram(){ ModRekap.ext.izinkan(); }
function previewKomitmenPt3(){ ModRekap.ext.komitmenPreview(); }
function kirimKomitmenPt3(){ ModRekap.ext.komitmenKirim(); }
function kirimTesKomitmenPt3(){ ModRekap.ext.komitmenTes(); }
function kirimRekapBinjai(){ ModRekap.ext.kirimBinjai(); }
function kirimRekapMedan(){ ModRekap.ext.kirimMedan(); }
function kirimRekapTerakhir(){ ModRekap.ext.kirimTerakhir(); }
function kirimRekapSemua(){ ModRekap.ext.kirimSemua(); }
function kirimRekapMedanBinjai(){ ModRekap.ext.kirimMedanBinjai(); }
function cekTelegram(){ ModRekap.ext.cek(); }
function kirimRekapTes(){ ModRekap.ext.kirimTes(); }
function kirimRekapKemarin(){ ModRekap.ext.kirimKemarin(); }
function kirimRekapTesKemarin(){ ModRekap.ext.kirimTesKemarin(); }
function kirimLaporanGrupEd(){ ModRekap.ext.laporanGrupEd(); }
function kirimKomitmenGrupEd(){ ModRekap.ext.laporanGrupEd(); }
function previewProgresInstalasi(){ ModRekap.ext.piPreview(); }
function kirimProgresInstalasiGrupEd(){ ModRekap.ext.piKirim(); }
function pasangTriggerRekap(){ ModRekap.ext.pasangTrigger(); }
function hentikanTriggerRekap(){ ModRekap.ext.hentikan(); }
