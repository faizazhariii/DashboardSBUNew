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
