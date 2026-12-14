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
const PI_BAR = function(p){ const n = Math.max(0, Math.min(5, Math.round(p / 20))); return '▰▰▰▰▰'.slice(0, n) + '▱▱▱▱▱'.slice(0, 5 - n); };
const PI_JUM = function(o, re){ return Object.keys(o).reduce(function(a, k){ return re.test(k) ? a + Number(o[k] || 0) : a; }, 0); };
/** Blok progres kabel/tiang/ODP terhadap plan (siap tempel di bawah id LoP). */
function piDetail_(plan, akum){
  const baris = PI_KAT.map(function(k){
    const p = PI_JUM(plan, k.re), d = PI_JUM(akum, k.re);   // tetap tampil walau 0%
    const pc = p ? Math.round(d / p * 100) : (d ? null : 0);
    return k.nama.padEnd(6) + (kmRibu_(d) + '/' + (p ? kmRibu_(p) : '-')).padStart(11) + ' ' + k.sat.padEnd(4) + (pc === null ? '' : String(pc).padStart(4) + '% ' + PI_BAR(Math.min(100, pc)));
  }).filter(String);
  return baris.length ? '\n<pre>' + rkEsc_(baris.join('\n')) + '</pre>' : '\n    <i>plan / volume belum ada</i>';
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
