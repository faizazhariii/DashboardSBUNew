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
  ['1IjQlgcalNYnGP1AtoVCD8hwa9Sx7TmF-hFuHJyCez8k', 0]      // MAI
];
/* Kosongkan = tab hasil ditulis di spreadsheet utama. Kalau sering timeout, buat spreadsheet kosong baru dan isi ID-nya di sini. */
const OUT_SS = '';
const TAB_PLAN = 'PLAN_IHLD', TAB_FILES = 'IHLD_FILES', KML_FOLDER = 'KML_IHLD';
const H_PLAN = ['ID-IHLD', 'KATEGORI', 'DESIGNATOR', 'URAIAN', 'SATUAN', 'VOLUME', 'TOTAL MATERIAL (Rp)', 'TOTAL JASA (Rp)'];
const H_FILES = ['ID-IHLD', 'NAMA PROYEK', 'DIAMBIL', 'BOQ', 'BARIS BOQ', 'TOTAL BOQ (Rp)', 'KML', 'KML FILE ID', 'KML LINK'];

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
  const d = String(des), u = String(ura);
  if(/^ODP/i.test(d) || /pemasangan\s+ODP/i.test(u)) return 'ODP';
  if(/^PU-S\d/i.test(d) || (/tiang/i.test(u) && !/aksesoris|aksesori/i.test(u + ' ' + d))) return 'TIANG';
  if(/kabel/i.test(u) && !/penyambungan|alat sambung|patch|aksesoris|aksesori|terminasi|pull/i.test(u)) return 'KABEL';
  return '';
}
/* hasil: {nama, items:[{des,uraian,satuan,vol,mat,jasa}], totalMat, totalJasa} */
function parseBoq_(ssXml, sheetXml){
  const rows = sheetRows_(sheetXml, sharedStrings_(ssXml)), keys = Object.keys(rows).map(Number).sort(function(a, b){ return a - b; });
  let nama = '', volCol = 7, hdr = 0;
  keys.forEach(function(r){ Object.keys(rows[r]).forEach(function(c){ const v = rows[r][c]; if(typeof v === 'string'){
    if(!nama && /^PROJECT\s*:/i.test(v)) nama = v.replace(/^PROJECT\s*:\s*/i, '').trim();
    if(!hdr && v.trim().toUpperCase() === 'VOL'){ volCol = +c; hdr = r; } } }); });
  const items = []; let tm = 0, tj = 0;
  keys.forEach(function(r){
    if(r <= hdr + 1) return; const row = rows[r], des = row[2], vol = row[volCol];
    if(typeof des !== 'string' || typeof vol !== 'number' || !(vol > 0)) return;
    const mat = Number(row[volCol + 1]) || 0, jasa = Number(row[volCol + 2]) || 0; tm += mat; tj += jasa;
    const ura = String(row[3] || '').trim(), kat = kategori_(des, ura); if(!kat) return;
    items.push({ kat: kat, des: des.trim(), uraian: ura, satuan: String(row[4] || '').trim(), vol: vol, mat: mat, jasa: jasa });
  });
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
function tab_(name, header){
  const ss = open_(OUT_SS || MAIN_SS); let sh = ss.getSheetByName(name);
  if(!sh){ sh = ss.insertSheet(name); sh.getRange(1, 1, 1, header.length).setValues([header]).setFontWeight('bold'); sh.setFrozenRows(1); }
  else if(String(sh.getRange(1, 1).getValue()) === header[0] && sh.getLastRow() <= 1 && sh.getRange(1, 1, 1, header.length).getValues()[0].join('|') !== header.join('|')) sh.getRange(1, 1, 1, header.length).setValues([header]).setFontWeight('bold');
  return sh;
}
function kmlFolder_(){ const it = DriveApp.getFoldersByName(KML_FOLDER); return it.hasNext() ? it.next() : DriveApp.createFolder(KML_FOLDER); }
function saveKml_(id, b64){
  const folder = kmlFolder_(), name = id + '.kml', blob = Utilities.newBlob(Utilities.base64Decode(b64), 'application/vnd.google-earth.kml+xml', name), it = folder.getFilesByName(name);
  let f; if(it.hasNext()){ f = it.next(); f.setContent(blob.getDataAsString('UTF-8')); } else f = folder.createFile(blob);
  return { fileId: f.getId(), url: f.getUrl() };
}
function readIds_(){
  const out = {}; ID_SOURCES.forEach(function(s){
    try{
      const ss = open_(s[0]), sh = ss.getSheets().filter(function(x){ return x.getSheetId() === s[1]; })[0]; if(!sh) return;
      const v = sh.getDataRange().getValues(); let hr = -1, col = -1;
      for(let i = 0; i < Math.min(v.length, 15) && hr < 0; i++) for(let j = 0; j < v[i].length; j++) if(String(v[i][j]).trim().toUpperCase() === 'ID-IHLD'){ hr = i; col = j; break; }
      if(hr < 0) return; for(let i = hr + 1; i < v.length; i++){ const id = String(v[i][col]).trim(); if(/^\d{6,}$/.test(id)) out[id] = 1; }
    }catch(e){}
  });
  return Object.keys(out);
}
function doneIds_(){ const sh = tab_(TAB_FILES, H_FILES), n = sh.getLastRow(); if(n < 2) return {}; const v = sh.getRange(2, 1, n - 1, 4).getValues(), o = {}; v.forEach(function(r){ if(String(r[3]).indexOf('OK') === 0) o[String(r[0])] = 1; }); return o; }

function doGet(e){
  const p = (e && e.parameter) || {}; if(!pinOk_(p.pin)) return json_({ ok: false, err: 'PIN salah' });
  if(p.action === 'ids') return json_({ ok: true, ids: readIds_(), done: Object.keys(doneIds_()) });
  if(p.action === 'ping') return json_({ ok: true });
  return json_({ ok: true, info: 'PlanIhldAPI siap', plan: TAB_PLAN, files: TAB_FILES });
}

function doPost(e){
  const lock = LockService.getScriptLock(); lock.waitLock(60000);
  try{
    const b = JSON.parse(e.postData.contents || '{}'); if(!pinOk_(b.pin)) return json_({ ok: false, err: 'PIN salah' });
    if(b.action !== 'put') return json_({ ok: false, err: 'aksi tidak dikenal' });
    const planSh = tab_(TAB_PLAN, H_PLAN), fileSh = tab_(TAB_FILES, H_FILES), res = [], now = new Date();
    const items = b.items || [], ids = items.map(function(x){ return String(x.id); });
    /* hapus baris lama LoP yang akan ditulis ulang */
    const nPlan = planSh.getLastRow(); let keep = [];
    if(nPlan > 1){ keep = planSh.getRange(2, 1, nPlan - 1, H_PLAN.length).getValues().filter(function(r){ return ids.indexOf(String(r[0])) < 0; }); }
    const nF = fileSh.getLastRow(); let keepF = [];
    if(nF > 1){ keepF = fileSh.getRange(2, 1, nF - 1, H_FILES.length).getValues().filter(function(r){ return ids.indexOf(String(r[0])) < 0; }); }
    const addPlan = [], addFiles = [];
    items.forEach(function(it){
      const id = String(it.id); let boqStat = 'KOSONG', nBaris = 0, tot = 0, nama = '', kmlStat = 'KOSONG', fid = '', url = '';
      try{ if(it.boq){ const r = parseBoqBase64_(it.boq); nama = r.nama; r.items.forEach(function(x){ addPlan.push([id, x.kat, x.des, x.uraian, x.satuan, x.vol, x.mat, x.jasa]); }); nBaris = r.items.length; tot = r.totalMat + r.totalJasa; boqStat = 'OK'; } }catch(err){ boqStat = 'GAGAL: ' + err.message; }
      try{ if(it.kml){ const k = saveKml_(id, it.kml); fid = k.fileId; url = k.url; kmlStat = 'OK'; } }catch(err){ kmlStat = 'GAGAL: ' + err.message; }
      addFiles.push([id, nama, now, boqStat, nBaris, tot, kmlStat, fid, url]); res.push({ id: id, boq: boqStat, kml: kmlStat, baris: nBaris });
    });
    const allP = keep.concat(addPlan), allF = keepF.concat(addFiles);
    if(nPlan > 1) planSh.getRange(2, 1, nPlan - 1, H_PLAN.length).clearContent();
    if(allP.length) planSh.getRange(2, 1, allP.length, H_PLAN.length).setValues(allP);
    if(nF > 1) fileSh.getRange(2, 1, nF - 1, H_FILES.length).clearContent();
    if(allF.length) fileSh.getRange(2, 1, allF.length, H_FILES.length).setValues(allF);
    return json_({ ok: true, hasil: res });
  }catch(err){ return json_({ ok: false, err: String(err && err.message || err) }); }
  finally{ lock.releaseLock(); }
}

/* Jalankan sekali dari editor untuk memberi izin Drive + Sheets. */
function uji(){ tab_(TAB_PLAN, H_PLAN); tab_(TAB_FILES, H_FILES); kmlFolder_(); Logger.log('IDs: ' + readIds_().length); }
