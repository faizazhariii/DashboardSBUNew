/**
 * REKAP TELEGRAM  -  rekap update progress harian dari tim, dibroadcast lewat bot "Assistance ED" (@GOPT2SBUbot).
 * ---------------------------------------------------------------
 * Sumber : tab LOG_PROGRESS (isian tim di dashboard "Update Progress") + plan di tab PLAN_IHLD.
 * Isi    : per program (TA, FH, HEM, OLO, MAI) -> per LoP yang diupdate hari ini:
 *          aktivitas (kolom pengupdate), status, material terpasang hari ini, akumulasi vs plan, dan catatan/detail terakhir.
 * Kirim  : saat ini SEMUA ke grup PATEN (SEMUA_KE_PATEN = true). Bila false: HEM, OLO, PT3 TA -> grup SINERGI (topik masing-masing);  PT3 FH, MAI -> grup PATEN.  (ubah di ROUTE_TG)
 * Izin   : token bot disimpan di Project Settings > Script properties > TG_TOKEN  (BUKAN di kode).
 * Tes    : Script property TG_TEST_CHAT = chat id japri kamu -> semua rekap masuk ke sana dulu, tidak ke grup.
 * Jadwal : jalankan pasangTriggerRekap() sekali (default tiap hari jam JAM_REKAP WIB).
 */
const REKAP_JAM = 17;           // jam kirim otomatis (WIB)
const REKAP_MAKS_LOP = 40;      // batas LoP per program di satu rekap
const REKAP_SENYAP_KOSONG = true;   // program tanpa update hari ini: tidak dikirim (false = kirim "belum ada update")
const REKAP_PROGRAM = { TA: 'PT3 TA', FH: 'PT3 FH', HEM: 'HEM', OLO: 'OLO', MAI: 'PT3 MAI' };
const ROUTE_TG = {
  HEM: { chat: '-1003727486384', thread: 7 },
  TA:  { chat: '-1003727486384', thread: 5 },
  OLO: { chat: '-1003727486384', thread: 9 },
  FH:  { chat: '-5467675414' },
  MAI: { chat: '-5467675414' }
};
const SEMUA_KE_PATEN = true;     // tahap uji: semua program dikirim ke grup PATEN. Ubah ke false untuk memakai ROUTE_TG (SINERGI per topik)
const CHAT_PATEN = '-5467675414';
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
  const hasil = { hariIni: {}, akum: {} };
  if(!sh || sh.getLastRow() < 2) return hasil;
  const rows = sh.getRange(2, 1, sh.getLastRow() - 1, 14).getValues();
  rows.forEach(function(r){
    const w = r[0] instanceof Date ? r[0] : new Date(r[0]); if(isNaN(w)) return;
    const prog = String(r[1]), id = String(r[2]); if(!prog || !id) return;
    let m = {}; try{ m = JSON.parse(r[13] || '{}'); }catch(e){}
    const kunci = prog + '|' + id, a = hasil.akum[kunci] = hasil.akum[kunci] || {};
    Object.keys(m).forEach(function(k){ a[k] = (a[k] || 0) + Number(m[k] || 0); });
    if(rkTgl_(w) !== tanggal) return;
    const o = hasil.hariIni[kunci] = hasil.hariIni[kunci] || { prog: prog, id: id, nama: String(r[3]), oleh: {}, status: '', sub: '', komit: '', detail: '', mat: {}, n: 0 };
    o.n++; if(r[3]) o.nama = String(r[3]);
    if(r[4]) o.oleh[String(r[4])] = 1;
    if(r[5]) o.status = String(r[5]); if(r[6]) o.sub = String(r[6]); if(r[7]) o.komit = String(r[7]);
    if(r[8]) o.detail = String(r[8]);
    Object.keys(m).forEach(function(k){ o.mat[k] = (o.mat[k] || 0) + Number(m[k] || 0); });
  });
  return hasil;
}

function rkMatHariIni_(mat){
  return Object.keys(mat).filter(function(k){ return Number(mat[k]); }).map(function(k){
    const s = rkSatuan_(k); return rkEsc_(k) + ' ' + (mat[k] > 0 ? '+' : '') + rkNum_(mat[k]) + (s ? ' ' + s : '');
  }).join(', ');
}
/** Akumulasi vs plan: hanya designator yang ada di plan, dibatasi 3 terbesar. Return {teks, persen} */
function rkVsPlan_(akum, plan){
  const baris = [], pct = [];
  Object.keys(plan || {}).forEach(function(k){
    const t = Number(akum[k] || 0), p = Number(plan[k]); if(!(t > 0)) return;
    baris.push({ k: k, t: t, p: p, pc: Math.round(t / p * 100) });
  });
  Object.keys(plan || {}).forEach(function(k){ pct.push(Math.min(100, Number(akum[k] || 0) / Number(plan[k]) * 100)); });
  baris.sort(function(a, b){ return b.p - a.p; });
  const teks = baris.slice(0, 3).map(function(x){ const s = rkSatuan_(x.k); return rkEsc_(x.k) + ' ' + rkNum_(x.t) + '/' + rkNum_(x.p) + (s ? ' ' + s : '') + ' (' + x.pc + '%)'; }).join(' · ');
  const rata = pct.length ? Math.round(pct.reduce(function(a, b){ return a + b; }, 0) / pct.length) : null;
  return { teks: teks, persen: rata, ada: baris.length };
}

/** Susun pesan per program. Return [{prog, route, teks}] (teks sudah dipecah < 3800 karakter). */
function rkSusun_(tanggal, waktuTampil){
  const log = rkBacaLog_(tanggal), plan = rkPlan_(), pesan = [];
  Object.keys(REKAP_PROGRAM).forEach(function(prog){
    const daftar = Object.keys(log.hariIni).map(function(k){ return log.hariIni[k]; }).filter(function(o){ return o.prog === prog; });
    if(!daftar.length && REKAP_SENYAP_KOSONG) return;
    daftar.sort(function(a, b){ return b.n - a.n || String(a.nama).localeCompare(String(b.nama)); });
    const kepala = '<b>REKAP UPDATE PROGRESS · ' + rkEsc_(REKAP_PROGRAM[prog]) + '</b>\n' + rkEsc_(waktuTampil) + '\n' +
      (daftar.length ? daftar.length + ' LoP diupdate' : 'Belum ada update hari ini');
    const blok = [];
    daftar.slice(0, REKAP_MAKS_LOP).forEach(function(o, i){
      const v = rkVsPlan_(log.akum[prog + '|' + o.id] || {}, plan[o.id]);
      let t = '\n<b>' + (i + 1) + '. ' + rkEsc_(rkPotong_(o.nama, 70)) + '</b>\n<code>' + rkEsc_(o.id) + '</code>';
      const akt = Object.keys(o.oleh).join(', '); if(akt) t += '\nAktivitas: ' + rkEsc_(rkPotong_(akt, 90));
      if(o.status || o.sub) t += '\nStatus: ' + rkEsc_([o.status, o.sub].filter(String).join(' / '));
      if(o.komit) t += '\nKomitmen GL: ' + rkEsc_(o.komit);
      const mh = rkMatHariIni_(o.mat); if(mh) t += '\nHari ini: ' + mh;
      if(v.teks) t += '\nTotal: ' + v.teks;
      if(v.persen !== null && v.ada) t += '\nProgres material ≈ ' + v.persen + '% dari plan';
      else if(!Object.keys(plan[o.id] || {}).length) t += '\nPlan belum ada di PLAN_IHLD';
      if(!mh && o.detail) t += '\nCatatan: ' + rkEsc_(rkPotong_(o.detail, 160));
      blok.push(t);
    });
    if(daftar.length > REKAP_MAKS_LOP) blok.push('\n… dan ' + (daftar.length - REKAP_MAKS_LOP) + ' LoP lain, lihat dashboard.');
    /* pecah agar tiap pesan < 3800 karakter (batas Telegram 4096) */
    let cur = kepala; const bagian = [];
    blok.forEach(function(b){ if((cur + b).length > 3800){ bagian.push(cur); cur = '<b>REKAP ' + rkEsc_(REKAP_PROGRAM[prog]) + ' (lanjutan)</b>\n' + b; } else cur += b; });
    bagian.push(cur);
    bagian.forEach(function(t){ pesan.push({ prog: prog, route: ROUTE_TG[prog], teks: t }); });
  });
  return pesan;
}

function rkKirim_(chat, thread, teks){
  const token = rkProp_('TG_TOKEN'); if(!token) throw new Error('TG_TOKEN belum diisi di Script properties');
  const body = { chat_id: chat, text: teks, parse_mode: 'HTML', disable_web_page_preview: true };
  if(thread) body.message_thread_id = thread;
  const res = UrlFetchApp.fetch('https://api.telegram.org/bot' + token + '/sendMessage', { method: 'post', contentType: 'application/json', payload: JSON.stringify(body), muteHttpExceptions: true });
  const j = JSON.parse(res.getContentText() || '{}');
  if(!j.ok) throw new Error('Telegram: ' + (j.description || res.getResponseCode()));
  return true;
}

/** Inti: susun lalu kirim. opsi.tes=true -> semua ke TG_TEST_CHAT. opsi.kering=true -> tidak kirim, hanya kembalikan teks. */
function rekap_(opsi){
  opsi = opsi || {};
  const sekarang = new Date(), tanggal = opsi.tanggal || rkTgl_(sekarang);
  const pesan = rkSusun_(tanggal, rkTglIndo_(sekarang) + ' · ' + Utilities.formatDate(sekarang, 'Asia/Jakarta', 'HH:mm') + ' WIB');
  const uji = rkProp_('TG_TEST_CHAT'), hasil = [];
  pesan.forEach(function(p){
    let tujuan = SEMUA_KE_PATEN ? { chat: CHAT_PATEN } : p.route, status = 'kering';
    if(opsi.tes){ if(!uji) throw new Error('TG_TEST_CHAT belum diisi di Script properties'); tujuan = { chat: uji }; }
    else if(uji && opsi.hormatiTes !== false){ tujuan = { chat: uji }; }
    if(!opsi.kering){ try{ rkKirim_(tujuan.chat, tujuan.thread, p.teks); status = 'terkirim'; }catch(e){ status = 'GAGAL: ' + e.message; } }
    hasil.push({ prog: p.prog, ke: tujuan.chat + (tujuan.thread ? '#' + tujuan.thread : ''), status: status, teks: p.teks });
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
  r.pesan.forEach(function(p){ Logger.log('--- ' + p.prog + ' -> ' + p.ke + '\n' + p.teks.replace(/<[^>]+>/g, '')); });
}
function kirimHarian(){ const r = rekap_({}); Logger.log(r.tanggal + ': ' + (r.jumlah ? JSON.stringify(r.pesan.map(function(p){ return p.prog + ': ' + p.status; })) : 'tidak ada update hari ini, tidak ada yang dikirim')); }
function kirimTes(){ const r = rekap_({ tes: true }); Logger.log(r.tanggal + ': ' + (r.jumlah ? JSON.stringify(r.pesan.map(function(p){ return p.prog + ': ' + p.status; })) : 'tidak ada update hari ini, tidak ada yang dikirim')); }
function rkKemarin_(){ return rkTgl_(new Date(Date.now() - 24 * 3600 * 1000)); }
function kirimKemarin(){ const r = rekap_({ tanggal: rkKemarin_() }); Logger.log(r.tanggal + ': ' + (r.jumlah ? JSON.stringify(r.pesan.map(function(p){ return p.prog + ': ' + p.status; })) : 'tidak ada update')); }
function kirimTesKemarin(){ const r = rekap_({ tes: true, tanggal: rkKemarin_() }); Logger.log(r.tanggal + ': ' + (r.jumlah ? JSON.stringify(r.pesan.map(function(p){ return p.prog + ': ' + p.status; })) : 'tidak ada update')); }
/** Jalankan SEKALI dari editor: memunculkan jendela izin "layanan eksternal" dan mengecek token bot. */
function izinkanTelegram(){
  const token = rkProp_('TG_TOKEN'); if(!token){ Logger.log('TG_TOKEN belum diisi di Script properties'); return; }
  const res = UrlFetchApp.fetch('https://api.telegram.org/bot' + token + '/getMe', { muteHttpExceptions: true });
  const j = JSON.parse(res.getContentText() || '{}');
  Logger.log(j.ok ? 'Token OK, bot: @' + j.result.username : 'Token ditolak Telegram: ' + (j.description || res.getResponseCode()));
}
function pasangTrigger(){
  ScriptApp.getProjectTriggers().forEach(function(t){ if(t.getHandlerFunction() === 'kirimRekapHarian') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('kirimRekapHarian').timeBased().atHour(REKAP_JAM).everyDays(1).inTimezone('Asia/Jakarta').create();
  Logger.log('Trigger terpasang: tiap hari sekitar jam ' + REKAP_JAM + ' WIB');
}
const ext_ = { izinkan: izinkanTelegram, kirimKemarin: kirimKemarin, kirimTesKemarin: kirimTesKemarin, kirimHarian: kirimHarian, kirimTes: kirimTes, pasangTrigger: pasangTrigger };
