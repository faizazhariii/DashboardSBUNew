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
 * Script ini JUGA melayani Catatan QE (Dusem/BRT/LP) -> lihat bagian CATATAN QE di bawah.
 */
var ROOT_FOLDER_ID = '1Gsrj6ko7Bkb9M6V7a-v_Tyrb9JhdjF1h'; // folder KaeMeL

function doGet(e){
  var p = (e && e.parameter) || {};
  try{
    if(p.action === 'list') return out_(listFolder_(p.folder || ROOT_FOLDER_ID));
    if(p.action === 'get')  return out_(getFile_(p.id));
    if(p.action === 'catatan') return out_({ok:true, notes:catatanList_()});
    return out_({ok:true, info:'KML Drive API + Catatan QE', actions:['list','get','catatan']});
  }catch(err){
    return out_({ok:false, error:String(err && err.message || err)});
  }
}

function doPost(e){
  try{
    var p = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    if(p.action === 'catatan_put') return out_(catatanPut_(p));
    return out_({ok:false, error:'action tidak dikenal'});
  }catch(err){
    return out_({ok:false, error:String(err && err.message || err)});
  }
}

/* ===================== CATATAN QE (Dusem / BRT / Lubuk Pakam) =====================
 * Catatan dari dashboard otomatis masuk ke tab baru di spreadsheet PROGRESS DEPLOYMENT - ED SUMBAGUT:
 *   CATATAN DUSEM : NAMA LOP | CATATAN | OLEH | WAKTU
 *   CATATAN BRT   : SEGMEN | ITEM | CATATAN | OLEH | WAKTU
 *   CATATAN LP    : JALAN | ITEM | CATATAN | OLEH | WAKTU
 *   LOG_CATATAN   : riwayat semua perubahan (otomatis dibuat)
 * Akun yang deploy script ini harus punya akses EDIT ke spreadsheet tsb. Tanpa PIN.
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
