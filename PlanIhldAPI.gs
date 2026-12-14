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
const TAB_PLAN = 'PLAN_IHLD', KML_FOLDER = 'KML_IHLD', TAB_MANUAL = 'PLAN_MANUAL', TAB_PRIO = 'PLAN_PRIORITAS', TAB_KAT = 'PLAN_KATALOG', BOQ_FOLDER = 'BOQ_IHLD', TAB_BOQL = 'PLAN_BOQ_LINK';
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
/* Berkas BoQ (xlsx) disimpan ke Drive (folder BOQ_IHLD) dan tautannya dicatat di tab PLAN_BOQ_LINK, supaya bisa dibuka dari web di sebelah KML. */
function boqFolder_(){ const it = DriveApp.getFoldersByName(BOQ_FOLDER); return it.hasNext() ? it.next() : DriveApp.createFolder(BOQ_FOLDER); }
function saveBoq_(id, b64){
  const folder = boqFolder_(), name = id + '.xlsx', blob = Utilities.newBlob(Utilities.base64Decode(b64), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', name), it = folder.getFilesByName(name);
  while(it.hasNext()) it.next().setTrashed(true);   /* xlsx biner: berkas lama dibuang, diganti yang baru */
  return { url: folder.createFile(blob).getUrl() };
}
function boqLinkSheet_(){
  const ss = open_(OUT_SS || MAIN_SS); let sh = ss.getSheetByName(TAB_BOQL);
  if(!sh){ sh = ss.insertSheet(TAB_BOQL); sh.getRange(1, 1, 1, 3).setValues([['ID-IHLD', 'BOQ LINK', 'DIAMBIL']]); sh.setFrozenRows(1); }
  return sh;
}
function boqLinks_(){
  const sh = boqLinkSheet_(), n = sh.getLastRow(), out = {}; if(n < 2) return out;
  sh.getRange(2, 1, n - 1, 2).getValues().forEach(function(r){ const id = String(r[0]).trim(); if(id && /^https?:/i.test(String(r[1]))) out[id] = String(r[1]); });
  return out;
}
function boqLinkSet_(add){   /* add: {id: url} -> upsert */
  const ids = Object.keys(add); if(!ids.length) return;
  const sh = boqLinkSheet_(), n = sh.getLastRow(), pos = {}; if(n >= 2) sh.getRange(2, 1, n - 1, 1).getValues().forEach(function(r, i){ pos[String(r[0]).trim()] = i + 2; });
  const now = new Date(); let next = Math.max(n, 1) + 1;
  ids.forEach(function(id){ const row = pos[id] || next++; sh.getRange(row, 1, 1, 3).setValues([[id, add[id], now]]); });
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
    const links = boqLinks_(), byId = {}; rows.forEach(function(r){ byId[r.id] = r; });
    const done2 = done.filter(function(id){ return !(byId[id] && byId[id].boq === 'OK') || links[id]; });   /* BoQ sudah OK tapi berkasnya belum tersimpan di Drive -> ambil ulang sekali */
    return json_({ ok: true, ids: readIds_(p.gids ? String(p.gids).split(',') : null), done: done2, total: rows.length, refreshHari: REFRESH_DAYS });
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
    const sh = planSheet_(), now = new Date(), ups = [], res = [], katItems = [], boqNew = {};
    (b.items || []).forEach(function(it){
      const id = String(it.id), u = { id: id, boqStat: 'KOSONG', kmlStat: 'KOSONG', des: {}, nama: '', totalBoq: '', kmlLink: '' };
      try{ if(it.boq){ const r = parseBoqBase64_(it.boq); u.nama = r.nama; u.totalBoq = r.totalMat + r.totalJasa; r.items.forEach(function(x){ const k = desKey_(x.des); u.des[k] = (u.des[k] || 0) + x.vol; katItems.push(x); }); u.boqStat = 'OK'; try{ u.boqLink = saveBoq_(id, it.boq).url; boqNew[id] = u.boqLink; }catch(err){ u.boqLink = ''; } } }catch(err){ u.boqStat = 'GAGAL: ' + err.message; }
      try{ if(it.kml){ u.kmlLink = saveKml_(id, it.kml).url; u.kmlStat = 'OK'; } }catch(err){ u.kmlStat = 'GAGAL: ' + err.message; }
      ups.push(u); res.push({ id: id, boq: u.boqStat, kml: u.kmlStat, kolom: Object.keys(u.des).length });
    });
    writeTable_(sh, applyUpdates_(readTable_(sh), ups, now)); try{ katalogUpdate_(katItems); }catch(err){} try{ boqLinkSet_(boqNew); }catch(err){}
    return json_({ ok: true, hasil: res });
  }catch(err){ return json_({ ok: false, err: String(err && err.message || err) }); }
  finally{ lock.releaseLock(); }
}

/* Jalankan sekali dari editor untuk memberi izin Drive + Sheets. */
function uji(){ planSheet_(); manualSheet_(); prioSheet_(); kmlFolder_(); Logger.log('IDs: ' + readIds_().length); }
