/* Halaman "Update Progress": input update LoP (PT3 TA / FH / MAI, HEM, OLO) langsung dari dashboard.
   Tulis ke sheet lewat Apps Script (ProgressAPI.gs). Form yang sama nanti dipakai di Mini Web. */
(function(){
  'use strict';
  var PROGRESS_API_URL = 'https://script.google.com/macros/s/AKfycbynMZQKKWf-CqmDKoszxU79iYVlQ17oDmw5WH6qNCzSB7LNLkVhehvd2LAQ1QWL1ECJRQ/exec';   // tempel URL /exec dari ProgressAPI.gs (atau isi lewat panel Pengaturan di halaman)
  var PLAN_API_URL = 'https://script.google.com/macros/s/AKfycbynMZQKKWf-CqmDKoszxU79iYVlQ17oDmw5WH6qNCzSB7LNLkVhehvd2LAQ1QWL1ECJRQ/exec';   // PlanIhldAPI (edit plan -> tab PLAN_IHLD)
  var LS = { url:'progApiUrl', pin:'progPin', who:'progWho', planUrl:'planApiUrl' };
  var ls = function(k, v){ try{ if(v === undefined) return localStorage.getItem(k) || ''; localStorage.setItem(k, v); }catch(e){ return ''; } };
  /* nama kolom kanonik (gaya PT3) -> nama kolom di sheet HEM / OLO */
  var MAP_HEM = { 'ID-IHLD':'IHLD', 'NAMA LOP':'NAMA LOP', 'Status':'Progress Lapangan', 'SUB STATUS KONS':'Sub Status', 'DETAIL STATUS':'Detail Progres', 'KOMITMEN GOLIVE':'Komitmen Golive', 'BRANCH FMC':'DISTRICT', 'AREA':'WITEL', 'STO':'STO', 'Mitra':'Mitra' };
  var MAP_OLO = { 'ID-IHLD':'IHLD', 'NAMA LOP':'NAMA PROYEK', 'Status':'Progress Lapangan', 'SUB STATUS KONS':'Sub Status', 'DETAIL STATUS':'Detail Progres', 'KOMITMEN GOLIVE':'Komitmen Golive', 'BRANCH FMC':'DISTRICT', 'AREA':'WITEL', 'STO':'STO', 'Mitra':'Mitra' };
  var PR = {
    TA:  { label:'Telkom Akses', rows:function(){ return typeof pt3Rows !== 'undefined' ? pt3Rows : []; }, get:function(r,n){ return pt3Get(r,n); }, open:null, dash:'pt3Dashboard' },
    FH:  { label:'Fiberhome', rows:function(){ return typeof pt3fhRows !== 'undefined' ? pt3fhRows : []; }, get:function(r,n){ return pt3fhGet(r,n); }, open:null },
    HEM: { label:'HEM', rows:function(){ return typeof hemRows !== 'undefined' ? hemRows : []; }, get:function(r,n){ var m = MAP_HEM[n]; return m ? hemGet(r, m) : ''; }, open:null },
    OLO: { label:'OLO', rows:function(){ return typeof oloRows !== 'undefined' ? oloRows : []; }, get:function(r,n){ var m = MAP_OLO[n]; return m ? oloGet(r, m) : ''; }, open:null },
    MAI: { label:'MAI',    rows:function(){ return typeof pt3maiRows !== 'undefined' ? pt3maiRows : []; }, get:function(r,n){ return pt3maiGet(r,n); }, open:function(){ if(window.pt3maiOpen) window.pt3maiOpen(); } }
  };
  var MAT = [
    {k:'adss12', h:'ADSS 12', col:'panjang adss 12', u:'m'}, {k:'adss24', h:'ADSS 24', col:'panjang adss 24', u:'m'},
    {k:'kabel48', h:'Kabel 48', col:'panjang kabel 48', u:'m'}, {k:'kabel96', h:'Kabel 96', col:'panjang kabel 96', u:'m'}, {k:'kabel288', h:'Kabel 288', col:'panjang kabel 288', u:'m'},
    {k:'tiang7', h:'Tiang 7m', col:'tiang 7m', u:'btg'}, {k:'hdpe', h:'HDPE 40/33', col:'hdpe 40/33', u:'m'}, {k:'kt12', h:'KT 12', col:'panjang kt 12', u:'m'}
  ];
  var MAT_FH = [
    {k:'odpPL8', h:'ODP Solid PL-8', col:'ODP-SOLID-PL-8', u:'unit'}, {k:'odpPL16', h:'ODP Solid PL-16', col:'ODP-SOLID-PL-16', u:'unit'},
    {k:'odpPB8', h:'ODP Solid PB-8 AS', col:'ODP Solid-PB-8 AS', u:'unit'}, {k:'odpPB16', h:'ODP Solid PB-16 AS', col:'ODP Solid-PB-16 AS', u:'unit'},
    {k:'pu7140', h:'PU-S7.0-140', col:'PU-S7.0-140', u:'btg'}, {k:'pu9140', h:'PU-S9.0-140', col:'PU-S9.0-140', u:'btg'}, {k:'pu7400', h:'PU-S7.0-400NM', col:'PU-S7.0-400NM', u:'btg'},
    {k:'adss12', h:'ADSS 12D', col:'AC-OF-SM-ADSS-12D', u:'m'}, {k:'adss24', h:'ADSS 24D', col:'AC-OF-SM-ADSS-24D', u:'m'},
    {k:'adss48', h:'ADSS 48D', col:'AC-OF-SM-ADSS-48D', u:'m'}, {k:'adss96', h:'ADSS 96D', col:'AC-OF-SM-ADSS-96D', u:'m'}
  ];
  var MAT_TA = MAT;
  /* ---- plan dari desain iHLD (tab PLAN_IHLD, 1 LoP = 1 baris, 1 kolom per designator) ---- */
  var IHLD_GID = '711597840';
  var katOf = function(d){ return /^ODP/i.test(d) ? 'ODP' : (/^PU-S/i.test(d) ? 'TIANG' : (/^(AC|DC)-OF/i.test(d) ? 'KABEL' : '')); };
  var unitOf = function(d){
    var c = S.kat && S.kat[String(d).trim().toUpperCase()], sat = c && String(c.u || '').toLowerCase();
    if(sat) return sat === 'meter' ? 'm' : (sat === 'unit' ? (/^PU-S/i.test(d) ? 'btg' : 'unit') : sat);
    var k = katOf(d); return k === 'KABEL' ? 'm' : (k === 'TIANG' ? 'btg' : (k === 'ODP' ? 'unit' : 'pcs'));
  };
  var katNm = function(d){ var c = S.kat && S.kat[String(d).trim().toUpperCase()]; return c ? c.n : ''; };
  function ihldMats(id){
    var o = S.ihld[id]; if(!o) return null; var c = S.ihldMats[id]; if(c) return c;
    c = S.ihldCols.filter(function(d){ return o[d] > 0; }).map(function(d){ return { k:d, h:d, u:unitOf(d) }; });
    return (S.ihldMats[id] = c.length ? c : null);
  }
  function mats(){ var d = S.sel ? ihldMats(S.sel) : null; if(d) return d; return S.prog === 'FH' ? MAT_FH : MAT_TA; }
  var PLAN_GID = { TA:'1649562984' }, PLAN_SHEET = '1PGH5LCx2zyFn2ps8J9kJ93tc6KjnLc1Hof1F2SB8DBM';
  var num = function(v){ var n = parseFloat(String(v||'').replace(/[^\d.,-]/g,'').replace(/\./g,'').replace(',','.')); return isNaN(n) ? 0 : n; };
  var fmt = function(n){ return n ? n.toLocaleString('id-ID') : '—'; };
  /* semua tahap bisa diupdate; isInst = khusus Instalasi / Finish Instalasi (dipakai untuk hitungan & permintaan BoQ) */
  var isInst = function(st){ var t = strip(st).toUpperCase(), m = String(st||'').match(/^\s*(\d+)/), n = m ? +m[1] : -1; return t === 'INSTALASI' || t === 'FINISH INSTALASI' || t === 'F. INSTALASI' || n === 5 || n === 6; };
  /* semua tahap LoP (urut); status yang tak dikenal masuk 'Lainnya' */
  var STG = [
    { k:'PERSIAPAN', l:'Persiapan', c:'#6b7a90' }, { k:'AANWIJZING', l:'Aanwijzing', c:'#7c5cbf' }, { k:'DONE AANWIJZING', l:'Done Aanwijzing', c:'#4f6fd6' },
    { k:'PERIZINAN', l:'Perizinan', c:'#d98a1a' }, { k:'MATDEL', l:'Matdel', c:'#c8581a' }, { k:'INSTALASI', l:'Instalasi', c:'#1f78b4' }, { k:'FINISH INSTALASI', l:'F. Instalasi', c:'#1f9d63' },
    { k:'GOLIVE', l:'Golive', c:'#0e7c86' }, { k:'UJI TERIMA', l:'Uji Terima', c:'#2a9d8f' }, { k:'HOLD', l:'Hold', c:'#8d6e63' },
    { k:'DROP', l:'Drop', c:'#b42318' }, { k:'PROPOSED DROP', l:'Proposed Drop', c:'#d4574a' }, { k:'APPROVED DROP', l:'Approved Drop', c:'#8a1c1c' },
    { k:'BISA PT1', l:'Bisa PT1', c:'#5b6fd0' }, { k:'LAINNYA', l:'Lainnya', c:'#8992a8' }
  ];
  var stageKey = function(st){
    var t = String(st||'').replace(/^\s*\d+(?:\.\d+)*[\.\-\)]?\s*/, '').toUpperCase().replace(/\s+/g, ' ').trim();
    if(/^DONE AAN/.test(t)) return 'DONE AANWIJZING'; if(/^AAN/.test(t)) return 'AANWIJZING'; if(/^PERSIAPAN/.test(t)) return 'PERSIAPAN'; if(/^PERIZINAN/.test(t)) return 'PERIZINAN'; if(/^MATDEL/.test(t)) return 'MATDEL';
    if(/^(FINISH|F\.?) ?INSTALASI/.test(t)) return 'FINISH INSTALASI'; if(/^INSTALASI/.test(t)) return 'INSTALASI';
    if(/^PROPOSED DROP/.test(t)) return 'PROPOSED DROP'; if(/^APPROVED DROP/.test(t)) return 'APPROVED DROP'; if(/^DROP/.test(t)) return 'DROP'; if(/^HOLD/.test(t)) return 'HOLD';
    if(/^GO ?LIVE/.test(t)) return 'GOLIVE'; if(/^UJI TERIMA/.test(t)) return 'UJI TERIMA'; if(/^BISA PT ?1/.test(t)) return 'BISA PT1'; return 'LAINNYA';
  };
  var stgOf = function(k){ return STG.filter(function(x){ return x.k === k; })[0]; };
  var eligible = function(st){ return !!stageKey(st); };
  var S = { kat:{}, katState:'', pe:null, witel:'', ihld:{}, ihldCols:[], ihldMats:{}, ihldDate:{}, ihldState:'', over:{}, akum:{}, plan:{}, planState:{}, showAll:false, stg:'', ba:null, baDraft:{ jenis:'DROP', nomor:'', tanggal:'', catatan:'' }, baFile:null, baBusy:false, baMsg:'', baCls:'', cat:'JPP', prog:'TA', q:'', branch:'', onlyOpen:true, stale:0, sel:null, saved:{}, hist:{}, msg:'', busy:false };
  var esc = function(t){ return (t==null?'':String(t)).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;'); };
  var strip = function(s){ return String(s||'').replace(/^\s*\d+(?:\.\d+)*[\.\-\)]?\s*/, '').trim() || String(s||''); };
  var api = function(){ return (PROGRESS_API_URL || ls(LS.url) || '').trim(); };   /* URL tertanam menang atas pengaturan lama di browser */


  function daysSince(text){
    if(!text) return null; var now = new Date(); now.setHours(0,0,0,0); var best = null, m, re = /(?:^|[^\d])(\d{1,2})\s*\/\s*(\d{1,2})(?![\d\/])/g;
    while((m = re.exec(text)) !== null){ var d = +m[1], mo = +m[2]; if(d<1||d>31||mo<1||mo>12) continue;
      var dt = new Date(now.getFullYear(), mo-1, d); if(dt > now) dt = new Date(now.getFullYear()-1, mo-1, d); if(!best || dt > best) best = dt; }
    return best ? Math.round((now - best) / 86400000) : null;
  }
  function distinct(arr){ return Array.from(new Set(arr.filter(Boolean))).sort(function(a,b){ return a.localeCompare(b,'id',{numeric:true}); }); }
  function inRegion(P, r){ var reg = (P.get(r,'REGION FMC') || '').toUpperCase(); return !reg || reg.indexOf('SUMBAGUT') >= 0; }
  function list(noStage){
    var P = PR[S.prog], q = S.q.toLowerCase(), out = [];
    P.rows().forEach(function(r){
      var id = P.get(r,'ID-IHLD'); if(!id || !inRegion(P, r)) return;
      var st = P.get(r,'Status'), ok = eligible(st);
      if(!ok) return;
      var sk = stageKey(st); if(!noStage && S.stg && sk !== S.stg) return;
      var wt = P.get(r,'AREA'); if(S.witel && wt !== S.witel) return;
      var br = P.get(r,'BRANCH FMC'); if(S.branch && br !== S.branch) return;
      var o = { id:id, nama:P.get(r,'NAMA LOP'), br:br, sto:P.get(r,'STO'), st:st, sub:P.get(r,'SUB STATUS KONS'), komit:P.get(r,'KOMITMEN GOLIVE'), detail:P.get(r,'DETAIL STATUS'), mitra:P.get(r,'Mitra'), ok:ok, sk:sk };
      o.days = daysSince(o.detail);
      var ov = (S.over[S.prog] || {})[id];
      if(ov && ov.waktu){ var dd = Math.floor((Date.now() - Date.parse(ov.waktu)) / 86400000); if(!isNaN(dd) && (o.days === null || dd < o.days)){ o.days = Math.max(dd, 0); o.ovr = true; } }
      if(q && (o.id + ' ' + o.nama + ' ' + o.br + ' ' + o.sto + ' ' + o.st + ' ' + o.mitra).toLowerCase().indexOf(q) < 0) return;
      if(S.stale && !(o.days === null || o.days > S.stale)) return;
      out.push(o);
    });
    out.sort(function(a,b){ return (b.days === null ? 9999 : b.days) - (a.days === null ? 9999 : a.days); });
    return out;
  }
  function agePill(o){
    if(o.days === null) return '<span class="pg-pill bad">belum ada update</span>';
    var c = o.days <= 3 ? 'ok' : (o.days <= 7 ? 'warn' : 'bad'); return '<span class="pg-pill '+c+'">'+(o.days === 0 ? 'hari ini' : o.days + ' hari lalu')+'</span>';
  }
  var CSS = '<style id="pgCss">'+
    '.pg-bar2{display:flex;gap:12px 14px;flex-wrap:wrap;align-items:flex-end;margin:10px 0 14px;padding:12px 14px;background:#fff;border:1px solid #e1e6ee;border-radius:12px}'+
    '.pg-seg{display:inline-flex;background:#eef1f6;border-radius:9px;padding:3px;gap:2px}.pg-seg button{border:0;background:transparent;padding:7px 14px;border-radius:7px;font:600 13px inherit;font-family:inherit;color:#4a5668;cursor:pointer}.pg-seg button.on{background:#0a2342;color:#fff;box-shadow:0 1px 3px rgba(10,35,66,.25)}'+
    '.pg-fl{display:flex;flex-direction:column;gap:3px}.pg-fl>span{font-size:10.5px;font-weight:700;letter-spacing:.04em;text-transform:uppercase;color:#7a8596}.pg-fl select,.pg-fl input{height:34px;border:1px solid #d5dbe5;border-radius:8px;padding:0 10px;background:#fff;font:13px inherit;font-family:inherit;color:#1c2736;min-width:120px}.pg-fl select:focus,.pg-fl input:focus{outline:2px solid #bcd0ea;border-color:#7ea3d4}'+
    '.pg-q{flex:1;min-width:150px}.pg-q input{width:100%;box-sizing:border-box}'+
    '.pg-chk{display:flex;gap:6px;align-items:center;font-size:12.5px;color:#334155;height:34px;cursor:pointer}.pg-chk em{color:#8a94a3;font-style:normal}'+
    '.pg-end{margin-left:auto;display:flex;gap:10px;align-items:center;height:34px}.pg-cnt{font-size:13px;color:#5b6675}.pg-cnt b{font-size:17px;color:#0a2342}.pg-cfg{height:34px;border:1px solid #d5dbe5;background:#f7f9fc;border-radius:8px;padding:0 12px;font:600 12.5px inherit;font-family:inherit;color:#0a2342;cursor:pointer}.pg-cfg:hover{background:#eaf0f8}'+
    '.pg-top{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin:8px 0 12px}.pg-grid{display:grid;grid-template-columns:minmax(300px,1fr) minmax(340px,1.1fr);gap:14px;align-items:start}'+
    '.pg-list{max-height:72vh;overflow:auto;border:1px solid var(--border,#d9dee6);border-radius:10px;background:#fff}.pg-item{padding:9px 12px;border-bottom:1px solid #edf0f4;cursor:pointer}.pg-item:hover{background:#f4f7fb}.pg-item.on{background:#e8f0fb;box-shadow:inset 3px 0 0 #c8102e}'+
    '.pg-prog.on{background:#0a2342!important;color:#fff!important;border-color:#0a2342!important}.pg-id{font-variant-numeric:tabular-nums;font-size:11px;color:#5b6675}.pg-nm{font-size:13px;font-weight:600;color:#0a2342;margin:1px 0}.pg-sub{font-size:11px;color:#5b6675;display:flex;gap:6px;flex-wrap:wrap;align-items:center}'+
    '.pg-pill{font-size:10px;padding:1px 7px;border-radius:99px;font-weight:600}.pg-pill.ok{background:#e1f4e8;color:#1f7a45}.pg-pill.warn{background:#fff1d6;color:#9a6200}.pg-pill.bad{background:#fde3e3;color:#b42318}.pg-pill.st{background:#e8eef7;color:#0a2342}'+
    '.pg-form{border:1px solid var(--border,#d9dee6);border-radius:10px;background:#fff;padding:14px;position:sticky;top:8px}.pg-form label{display:block;font-size:11px;font-weight:600;color:#5b6675;margin:10px 0 3px;text-transform:uppercase;letter-spacing:.04em}'+
    '.pg-form input,.pg-form select,.pg-form textarea{width:100%;box-sizing:border-box;padding:8px 10px;border:1px solid #cfd6e0;border-radius:8px;font:inherit;font-size:13px}.pg-form textarea{min-height:96px;resize:vertical}.pg-row2{display:grid;grid-template-columns:1fr 1fr;gap:10px}'+
    '.pg-hist{margin-top:14px;border-top:1px dashed #cfd6e0;padding-top:10px;max-height:240px;overflow:auto}.pg-h{font-size:12px;padding:6px 0;border-bottom:1px solid #f0f2f5}.pg-h b{color:#0a2342}.pg-msg{margin-top:10px;padding:8px 10px;border-radius:8px;font-size:12px}.pg-msg.ok{background:#e1f4e8;color:#1f7a45}.pg-msg.err{background:#fde3e3;color:#b42318}.pg-msg.info{background:#e8eef7;color:#0a2342}'+
    '.pg-cur{font-size:12px;color:#5b6675;background:#f4f7fb;border-radius:8px;padding:8px 10px;margin-top:6px;max-height:84px;overflow:auto;white-space:pre-line}'+
    '.pg-ro{display:grid;grid-template-columns:auto 1fr;gap:3px 12px;font-size:12px;margin:8px 0;padding:8px 10px;background:#f4f7fb;border-radius:8px}.pg-ro span:nth-child(odd){color:#5b6675}.pg-ro b{color:#0a2342;font-weight:600}.pg-mat{width:100%;border-collapse:collapse;font-size:12px;margin-top:6px}.pg-mat th{background:#0a2342;color:#fff;font-weight:600;padding:5px 6px;text-align:right;font-size:11px}.pg-mat th:first-child,.pg-mat td:first-child{text-align:left}.pg-mat td{padding:4px 6px;border-bottom:1px solid #edf0f4;text-align:right}.pg-mat input{width:78px;text-align:right;padding:4px 6px;font-size:12px}.pg-bar{height:5px;background:#e6ebf2;border-radius:3px;margin-top:3px;overflow:hidden}.pg-bar i{display:block;height:100%;background:#2e9e5b}.pg-lock{font-size:12px;color:#9a6200;background:#fff1d6;border-radius:8px;padding:8px 10px;margin-top:10px}'+
    ''+
    '.pg-note{font-size:12.5px;padding:7px 12px;border-radius:8px;margin:0 0 8px}.pg-note.ok{background:#e8f6ee;color:#1f6b42}.pg-note.warn{background:#fff4dc;color:#8a5a00}'+
    '.pg-form{max-height:calc(100vh - 16px);overflow:auto}.pg-ba{margin-top:16px;border-top:2px solid #0a2342;padding-top:12px}.pg-ba>b{font-size:13px;color:#0a2342}.pg-ba .pg-seg{display:flex;margin:8px 0 2px}.pg-ba .pg-seg button{flex:1;padding:7px 6px;font-size:12.5px}.pg-fbtn{display:flex;align-items:center;gap:10px;margin-top:10px;padding:9px 10px;border:1px dashed #9fb0c8;border-radius:8px;background:#f7f9fc;font-size:12.5px;color:#334155;cursor:pointer}.pg-fbtn input{display:none}.pg-fbtn u{font-weight:600;color:#0a2342}.pg-bal{margin-top:10px}.pg-bal a{display:block;font-size:12px;padding:6px 8px;border-radius:7px;background:#f4f7fb;margin-bottom:5px;color:#0a2342;text-decoration:none;overflow-wrap:anywhere}.pg-bal a:hover{background:#e8f0fb}.pg-bal small{display:block;color:#5b6675;font-size:11px}'+
    '.pg-kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px;margin:10px 0 12px}.pg-kpi{background:#fff;border:1px solid #e1e6ee;border-radius:12px;padding:11px 14px;border-top:3px solid var(--c,#0a2342);cursor:default}.pg-kpi.clk{cursor:pointer}.pg-kpi.clk:hover{box-shadow:0 2px 8px rgba(10,35,66,.12)}.pg-kpi b{display:block;font-size:26px;line-height:1.1;color:var(--c,#0a2342);font-variant-numeric:tabular-nums}.pg-kpi span{font-size:11.5px;color:#5b6675;font-weight:600;letter-spacing:.02em}'+
    '.pg-stgs{display:flex;gap:8px;flex-wrap:wrap;margin:0 0 12px}.pg-stg{display:flex;align-items:center;gap:8px;border:1px solid #d5dbe5;background:#fff;border-radius:10px;padding:7px 12px;cursor:pointer;font:600 12.5px inherit;font-family:inherit;color:#334155;border-left:4px solid var(--c,#0a2342)}.pg-stg i{font-style:normal;background:#eef1f6;border-radius:99px;padding:1px 9px;font-size:12px;color:#0a2342;font-variant-numeric:tabular-nums}.pg-stg:hover{background:#f4f7fb}.pg-stg.on{background:var(--c,#0a2342);color:#fff;border-color:var(--c,#0a2342)}.pg-stg.on i{background:rgba(255,255,255,.25);color:#fff}.pg-stg.zero{opacity:.5}'+
    '.pg-item{border-left:4px solid var(--c,transparent)}.pg-pill.sg{background:var(--c);color:#fff}'+
    '@media(max-width:900px){.pg-grid{grid-template-columns:1fr}.pg-form{position:static}}</style>';


  function ihldNote(all, P){
    if(S.ihldState !== 'ok') return S.ihldState === 'err' ? '<div class="pg-note warn">Plan iHLD belum bisa dimuat (tab PLAN_IHLD). Memakai plan dari sheet.</div>' : '';
    var tot = 0, miss = 0, missEl = 0, elig = 0;
    all.forEach(function(r){ var id = P.get(r,'ID-IHLD'); if(!id || !inRegion(P, r)) return; tot++; var has = !!S.ihld[id], el = isInst(P.get(r,'Status')); if(el) elig++; if(!has){ miss++; if(el) missEl++; } });
    if(!tot) return '';
    if(!miss) return '<div class="pg-note ok">Plan semua ' + tot + ' LoP sudah sesuai desain iHLD.</div>';
    return '<div class="pg-note warn"><b>' + missEl + '</b> dari ' + elig + ' LoP Instalasi / Finish Instalasi belum ada BoQ iHLD (total ' + miss + ' dari ' + tot + ' LoP). Jalankan Sinkron BoQ/KML di iHLD.</div>';
  }
  function render(){
    var host = document.getElementById('progHost'); if(!host) return;
    var dr = null; if(S.sel && host.getAttribute('data-sel') === S.sel && document.getElementById('pgDet')){ var gv = function(id){ var e = document.getElementById(id); return e ? e.value : ''; }; dr = { id:S.sel, prog:S.prog, det:gv('pgDet'), mat:mats().map(function(m){ return gv('pgM_' + m.k); }) }; }
    if(S.cat === 'MBB'){ host.setAttribute('data-sel', ''); host.innerHTML = '<div class="section" style="margin-top:0;"><p class="section-title" style="margin-bottom:2px;">Progres Deployment · LoP · MBB</p><p class="section-desc">Input update untuk MBB belum tersedia: jalur simpan ke sheet MBB belum dibuat.</p></div>'; return; }
    var P = PR[S.prog], all = P.rows(), items = list();
    var wts = distinct(all.map(function(r){ return inRegion(P, r) ? P.get(r,'AREA') : ''; }));
    var brs = distinct(all.map(function(r){ return inRegion(P, r) && (!S.witel || P.get(r,'AREA') === S.witel) ? P.get(r,'BRANCH FMC') : ''; }));
    var nIns = 0, nFin = 0; all.forEach(function(r){ if(!P.get(r,'ID-IHLD') || !inRegion(P, r)) return; var t = strip(P.get(r,'Status')).toUpperCase(); if(!isInst(P.get(r,'Status'))) return; if(t === 'INSTALASI' || /^\s*5\b/.test(P.get(r,'Status'))) nIns++; else nFin++; });
    var base = list(true), cnt = {}; base.forEach(function(o){ cnt[o.sk] = (cnt[o.sk] || 0) + 1; });
    var late = base.filter(function(o){ return o.days === null || o.days > 7; }).length, fresh = base.filter(function(o){ return o.days !== null && o.days <= 3; }).length;
    var kpis = '<div class="pg-kpis">' +
      '<div class="pg-kpi clk" data-act="all" style="--c:#0a2342"><b>'+base.length+'</b><span>Total LoP</span></div>' +
      '<div class="pg-kpi" style="--c:#1f9d63"><b>'+fresh+'</b><span>Update ≤ 3 hari</span></div>' +
      '<div class="pg-kpi clk" data-act="late" style="--c:#c8102e"><b>'+late+'</b><span>Belum update > 7 hari (klik untuk filter)</span></div>' +
      '<div class="pg-kpi" style="--c:#1f78b4"><b>'+((cnt.INSTALASI||0)+(cnt['FINISH INSTALASI']||0))+'</b><span>Instalasi + F. Instalasi</span></div></div>';
    var chips = '<div class="pg-stgs"><button type="button" class="pg-stg'+(S.stg?'':' on')+'" data-k="">Semua tahap <i>'+base.length+'</i></button>' + STG.map(function(x){ return '<button type="button" class="pg-stg'+(S.stg===x.k?' on':'')+((cnt[x.k]||0)?'':' zero')+'" data-k="'+x.k+'" style="--c:'+x.c+'">'+x.l+' <i>'+(cnt[x.k]||0)+'</i></button>'; }).join('') + '</div>';
    var ak = api();
    if(!document.getElementById('pgCss')) document.head.insertAdjacentHTML('beforeend', CSS);
    host.innerHTML =
      '<div class="section" style="margin-top:0;"><p class="section-title" style="margin-bottom:2px;">Progres Deployment · LoP · '+S.cat+'</p><p class="section-desc" style="margin:0 0 4px;">Semua tahap LoP. Status mengikuti sheet sumber (hanya tampil). Pilih tahap, klik LoP, lalu isi update.</p>' + kpis + chips + ihldNote(all, P) +
      '<div class="pg-bar2">' + (S.cat === 'JPP' ? '<div class="pg-fl"><span>Mitra</span><select id="pgProg">' + ['TA','FH','MAI'].filter(function(k){ return PR[k] && !PR[k].hidden; }).map(function(k){ return '<option value="'+k+'"'+(S.prog===k?' selected':'')+'>'+PR[k].label+'</option>'; }).join('') + '</select></div>' : '') +
      (wts.length ? '<div class="pg-fl"><span>Witel</span><select id="pgWt"><option value="">Semua</option>'+wts.map(function(b){ return '<option'+(b===S.witel?' selected':'')+'>'+esc(b)+'</option>'; }).join('')+'</select></div>' : '') +
      '<div class="pg-fl"><span>Branch</span><select id="pgBr"><option value="">Semua</option>'+brs.map(function(b){ return '<option'+(b===S.branch?' selected':'')+'>'+esc(b)+'</option>'; }).join('')+'</select></div>' +
      '<div class="pg-fl"><span>Umur update</span><select id="pgStale">'+[[0,'Semua LoP'],[3,'> 3 hari'],[7,'> 7 hari'],[14,'> 14 hari']].map(function(x){ return '<option value="'+x[0]+'"'+(S.stale==x[0]?' selected':'')+'>'+x[1]+'</option>'; }).join('')+'</select></div>' +
      '<div class="pg-fl pg-q"><span>Cari</span><input type="text" id="pgQ" placeholder="ID / nama / STO…" value="'+esc(S.q)+'"></div>' +
      '<div class="pg-end"><span class="pg-cnt"><b>'+items.length+'</b> LoP</span>'+(ak?'':'<button type="button" class="pg-cfg" id="pgCfg">Hubungkan penyimpanan ⚠</button>')+'</div></div>' +
      '<div id="pgCfgBox" style="display:none;" class="pg-msg info"><b>Koneksi penyimpanan</b><br>URL Apps Script (/exec) dari ProgressAPI.gs:<input id="pgUrl" value="'+esc(ls(LS.url) || PROGRESS_API_URL)+'" placeholder="https://script.google.com/macros/s/…/exec" style="width:100%;box-sizing:border-box;margin:4px 0;padding:6px;"> PIN (kalau diset):<input id="pgPin" type="password" value="'+esc(ls(LS.pin))+'" style="width:100%;box-sizing:border-box;margin:4px 0;padding:6px;"><button type="button" class="download-btn" id="pgCfgSave" style="margin-top:4px;">Simpan pengaturan</button></div>' +
      (all.length ? '' : '<div class="state-msg"><p>Data '+P.label+' belum termuat. '+(S.prog==='MAI'?'Memuat…':'Buka halaman '+P.label+' dulu, atau tunggu sebentar.')+'</p></div>') +
      '<div class="pg-grid"><div class="pg-list" id="pgList">' + (items.slice(0, 150).map(function(o){
        var sg = stgOf(o.sk) || {}; return '<div class="pg-item'+(S.sel===o.id?' on':'')+'" data-id="'+esc(o.id)+'" style="--c:'+(sg.c||'transparent')+'"><div class="pg-id">'+esc(o.id)+' · '+esc(o.br)+(o.sto?' · '+esc(o.sto):'')+'</div><div class="pg-nm">'+esc(o.nama)+'</div><div class="pg-sub"><span class="pg-pill sg">'+esc(sg.l || strip(o.st) || '—')+'</span>'+agePill(o)+(baCount(o.id) ? '<span class="pg-pill st" title="Berita Acara terunggah">BA ×'+baCount(o.id)+'</span>' : '')+(o.ovr?'<span class="pg-pill st" title="Ada update dari dashboard">via dashboard</span>':'')+(o.komit?'<span>GL: '+esc(o.komit)+'</span>':'')+'</div></div>'; }).join('') || '<div class="pg-item" style="cursor:default;color:#5b6675;">Tidak ada LoP yang cocok dengan filter ini.</div>') + (items.length > 150 ? '<div class="pg-item" style="cursor:default;color:#5b6675;">… +'+(items.length-150)+' lagi, persempit dengan filter/cari.</div>' : '') + '</div>' +
      '<div class="pg-form" id="pgForm">' + formHtml(all, P) + '</div></div></div>';
    bind(host, P, all);
    host.setAttribute('data-sel', S.sel || '');
    if(dr && dr.id === S.sel && dr.prog === S.prog && document.getElementById('pgDet')){ var sv = function(id, v){ var e = document.getElementById(id); if(e && v) e.value = v; }; sv('pgDet', dr.det); mats().forEach(function(m, i){ sv('pgM_' + m.k, dr.mat[i]); }); }
  }
  var BA_J = [['DROP','BA Drop'],['LAPANGAN','BA Lapangan'],['TAMBAH_KURANG','BA Tambah Kurang']];
  function todayIso(){ var t = new Date(), p = function(n){ return (n < 10 ? '0' : '') + n; }; return t.getFullYear() + '-' + p(t.getMonth() + 1) + '-' + p(t.getDate()); }
  function baCount(id){ return (S.ba || []).filter(function(x){ return x.id === String(id); }).length; }
  function baHtml(){
    if(!S.sel) return '';
    var d = S.baDraft, mine = (S.ba || []).filter(function(x){ return x.id === String(S.sel); });
    return '<div class="pg-ba"><b>Berita Acara (BA) → Google Drive</b>' +
      '<div class="pg-seg" id="pgBaJ">' + BA_J.map(function(j){ return '<button type="button" data-j="'+j[0]+'"'+(d.jenis === j[0] ? ' class="on"' : '')+'>'+j[1]+'</button>'; }).join('') + '</div>' +
      '<div class="pg-row2"><div><label>Nomor BA</label><input id="pgBaNo" value="'+esc(d.nomor)+'" placeholder="opsional"></div><div><label>Tanggal BA</label><input type="date" id="pgBaTgl" value="'+esc(d.tanggal || todayIso())+'"></div></div>' +
      '<label>Catatan</label><input id="pgBaCat" value="'+esc(d.catatan)+'" placeholder="opsional">' +
      '<label class="pg-fbtn"><input type="file" id="pgBaFile" accept=".pdf,.jpg,.jpeg,.png,.doc,.docx,.xls,.xlsx,.zip"><span>📎</span><span><u>Pilih file</u> <span id="pgBaFn">'+(S.baFile ? esc(S.baFile.name) + ' (' + Math.max(1, Math.round(S.baFile.size / 1024)) + ' KB)' : 'PDF / foto / dokumen, maks 15 MB')+'</span></span></label>' +
      '<div style="margin-top:10px;"><button type="button" class="download-btn" id="pgBaGo" style="margin-top:0;background:#0a2342;color:#fff;">'+(S.baBusy ? 'Mengunggah…' : 'Unggah ke Drive')+'</button></div>' +
      (S.baMsg ? '<div class="pg-msg '+S.baCls+'">'+esc(S.baMsg)+'</div>' : '') +
      '<div class="pg-bal">' + (mine.length ? mine.map(function(x){ return '<a href="'+esc(x.file_url)+'" target="_blank" rel="noopener"><b>'+esc(x.jenis)+'</b>'+(x.nomor ? ' · '+esc(x.nomor) : '')+' · '+esc(x.tanggal)+'<small>'+esc(x.file_nama)+(x.pengunggah ? ' · '+esc(x.pengunggah) : '')+'</small></a>'; }).join('') : '<div style="font-size:12px;color:#5b6675;">Belum ada BA untuk LoP ini.</div>') + '</div></div>';
  }
  function baSay(t, c){ S.baMsg = t; S.baCls = c || 'info'; }
  function loadBa(){
    if(S.ba !== null || !api()) return; S.ba = [];
    call({ action:'ba_list' }, 'ba').then(function(j){ if(j.ok){ S.ba = j.items || []; render(); } }).catch(function(){});
  }
  function baUpload(){
    if(S.baBusy || !S.sel) return;
    var f = S.baFile, d = S.baDraft; if(!f){ baSay('Pilih file BA dulu.', 'err'); render(); return; }
    if(f.size > 15 * 1024 * 1024){ baSay('File terlalu besar (maks 15 MB).', 'err'); render(); return; }
    var P = PR[S.prog], r = P.rows().filter(function(x){ return P.get(x,'ID-IHLD') === S.sel; })[0], who = (document.getElementById('pgWho') || {}).value || ls(LS.who) || '';
    S.baBusy = true; baSay('Mengunggah ' + f.name + '…', 'info'); render();
    var rd = new FileReader();
    rd.onerror = function(){ S.baBusy = false; baSay('Gagal membaca file.', 'err'); render(); };
    rd.onload = function(){
      call({ action:'ba_upload', jenis:d.jenis, program:S.prog, id:S.sel, nama:r ? P.get(r,'NAMA LOP') : '', nomor:d.nomor, tanggal:d.tanggal || todayIso(), catatan:d.catatan, pengunggah:who, file:{ name:f.name, mime:f.type, b64:String(rd.result).split(',')[1] } }, 'ba').then(function(j){
        S.baBusy = false;
        if(!j.ok) throw new Error(j.error || 'gagal');
        (S.ba = S.ba || []).unshift(j.item); S.baFile = null; S.baDraft.nomor = ''; S.baDraft.catatan = '';
        baSay('Tersimpan di Drive: ' + j.item.file_nama, 'ok'); render();
      }).catch(function(e){ S.baBusy = false; baSay('Gagal mengunggah: ' + (e && e.message || e) + (/tidak dikenal/.test(String(e && e.message)) ? ' (backend BA belum dipasang: tempel DashboardAPI.gs terbaru lalu Deploy versi baru)' : ''), 'err'); render(); });
    };
    rd.readAsDataURL(f);
  }
  function planFh(r, P){ var o = {}, any = false; MAT_FH.forEach(function(m){ o[m.k] = num(P.get(r, m.col)); if(o[m.k]) any = true; }); return any ? o : null; }
  function planOf(id){ return (S.plan[S.prog] || {})[id] || null; }
  function formHtml(all, P){
    if(!S.sel) return '<p style="color:#5b6675;font-size:13px;margin:0;">← Pilih LoP dulu untuk mengisi update.</p>';
    var r = all.filter(function(x){ return P.get(x,'ID-IHLD') === S.sel; })[0]; if(!r) return '<p>LoP tidak ditemukan.</p>';
    var st = P.get(r,'Status'), ok = eligible(st), cur = P.get(r,'DETAIL STATUS'), hist = S.hist[S.prog + '|' + S.sel];
    var fromIhld = !!ihldMats(S.sel), plan = fromIhld ? S.ihld[S.sel] : (S.prog === 'FH' ? planFh(r, P) : planOf(S.sel)), ak = (S.akum[S.prog] || {})[S.sel] || {};
    var head = '<div class="pg-id">'+esc(S.sel)+' · '+esc(P.get(r,'BRANCH FMC'))+' · '+esc(P.get(r,'STO'))+'</div><div class="pg-nm" style="font-size:15px;">'+esc(P.get(r,'NAMA LOP'))+'</div>' +
      '<div class="pg-ro"><span>Status</span><b>'+esc(st||'—')+'</b><span>Sub Status</span><b>'+esc(P.get(r,'SUB STATUS KONS')||'—')+'</b><span>Komitmen GL</span><b>'+esc(P.get(r,'KOMITMEN GOLIVE')||'—')+'</b>'+(P.get(r,'Mitra')?'<span>Mitra</span><b>'+esc(P.get(r,'Mitra'))+'</b>':'')+(P.get(r,'PORT PLAN')?'<span>Port plan</span><b>'+esc(P.get(r,'PORT PLAN'))+'</b>':'')+'</div>' +
      '<div class="pg-cur" title="'+esc(cur)+'">'+esc(cur.slice(0,380) || '(belum ada detail status)')+'</div>';
    if(!ok) return head + '<div class="pg-lock"> Status LoP ini: '+esc(strip(st)||'—')+'.</div>';
    var planNote = fromIhld ? '' : (S.planState[S.prog] === 'loading' ? 'memuat plan…' : (S.prog === 'TA' || S.prog === 'FH' ? (plan ? '' : 'plan material tidak ditemukan untuk LoP ini') : 'plan material belum tersedia untuk ' + PR[S.prog].label));
    var planSrc = fromIhld ? 'Plan dari desain iHLD' + (S.ihldDate[S.sel] ? ' (BoQ diambil ' + S.ihldDate[S.sel] + ')' : '') : '';
    if(S.pe && S.pe.id === S.sel) return head + peHtml();
    var rows = mats().map(function(m){
      var pl = plan ? num(plan[m.k]) : 0, tot = num(ak[m.k]), pct = pl ? Math.min(100, Math.round(tot / pl * 100)) : null;
      if(plan && !pl && !tot) return '';   // material yang tidak ada di plan disembunyikan
      return '<tr><td>'+m.h+' <span style="color:#8a94a3">('+m.u+')</span>'+(katNm(m.k) ? '<div style="font-size:11px;color:#8a94a3;line-height:1.25;">'+esc(katNm(m.k))+'</div>' : '')+(pct !== null ? '<div class="pg-bar"><i style="width:'+pct+'%"></i></div>' : '')+'</td><td>'+fmt(pl)+'</td><td>'+fmt(tot)+(pct !== null ? ' <span style="color:#5b6675">('+pct+'%)</span>' : '')+'</td><td><input type="number" step="any" id="pgM_'+m.k+'" placeholder="0"></td></tr>'; }).join('');
    return head +
      '<div><label style="display:flex;align-items:center;gap:8px;">Progres material <button type="button" class="pg-cfg" id="pgPlanRef" style="margin-left:auto;" title="Minta BoQ terbaru dari iHLD (diambil saat sinkron iHLD berikutnya)">Ambil ulang</button><button type="button" class="pg-cfg" id="pgPlanEdit">Edit plan</button></label>' + (planNote ? '<div style="font-size:11px;color:#9a6200;">'+planNote+'</div>' : '') + (planSrc ? '<div style="font-size:11px;color:#1f7a45;">'+esc(planSrc)+'</div>' : '') +
      '<table class="pg-mat"><thead><tr><th>Material</th><th>Plan</th><th>Terpasang</th><th>+ Hari ini</th></tr></thead><tbody>'+(rows || '<tr><td colspan="4" style="text-align:center;color:#5b6675;">Tidak ada material di plan.</td></tr>')+'</tbody></table>' +
      '</div>' +
      '<div class="pg-row2"><div><label>Pengupdate</label><input id="pgWho" value="'+esc(ls(LS.who))+'" placeholder="nama"></div><div></div></div>' +
      '<label>Keterangan progres hari ini</label><textarea id="pgDet" placeholder="contoh: tanam tiang 12 batang, tarik kabel 300m, menunggu izin kades…"></textarea>' +
      '<div style="display:flex;gap:8px;margin-top:12px;flex-wrap:wrap;"><button type="button" class="download-btn" id="pgSave" style="margin-top:0;background:#0a2342;color:#fff;">'+(S.busy?'Menyimpan…':'Simpan Update')+'</button><button type="button" class="download-btn" id="pgCopy" style="margin-top:0;">Salin teks</button></div>' +
      (S.msg ? '<div class="pg-msg '+S.msgCls+'">'+esc(S.msg)+'</div>' : '') +
      '<div class="pg-hist"><b style="font-size:12px;">Riwayat update</b>' + (hist ? (hist.length ? hist.map(function(h){ return '<div class="pg-h"><b>'+esc(h.waktu)+'</b> · '+esc(h.pengupdate||'—')+(h.material?'<br><span style="color:#1f7a45">'+esc(h.material)+'</span>':'')+(h.detail?'<br>'+esc(h.detail):'')+'</div>'; }).join('') : '<div class="pg-h" style="color:#5b6675;">Belum ada riwayat.</div>') : '<div class="pg-h" style="color:#5b6675;">'+(api()?'Memuat…':'Hubungkan penyimpanan dulu (Pengaturan).')+'</div>') + '</div>' + baHtml();
  }
  /* ---- minta ambil ulang BoQ dari iHLD (diproses sinkron iHLD berikutnya) ---- */
  function sendPrio(ids, cb){
    var url = planApi(); if(!url || !ids.length) return;
    fetch(url, { method:'POST', headers:{'Content-Type':'text/plain;charset=utf-8'}, body:JSON.stringify({ mod:'plan', action:'plan_prio', ids:ids }) }).then(function(x){ return x.json(); }).then(function(j){ if(cb) cb(j); }).catch(function(e){ if(cb) cb({ ok:false, err:String(e && e.message || e) }); });
  }
  function autoPrio(){   /* sekali per hari per tematik: LoP Instalasi / Finish Instalasi minta BoQ terbaru */
    var P = PR[S.prog], key = 'planPrio_' + S.prog, day = new Date().toDateString(); if(ls(key) === day) return;
    var ids = P.rows().filter(function(r){ return inRegion(P, r) && isInst(P.get(r,'Status')) && P.get(r,'ID-IHLD'); }).map(function(r){ return P.get(r,'ID-IHLD'); });
    if(!ids.length) return; try{ localStorage.setItem(key, day); }catch(e){}
    sendPrio(ids);
  }
  /* ---- edit plan material per LoP -> tulis ke tab PLAN_IHLD lewat PlanIhldAPI ---- */
  function planApi(){ return ls(LS.planUrl) || PLAN_API_URL; }
  function peOpen(){
    var o = S.ihld[S.sel] || {}, v = {}; Object.keys(o).forEach(function(k){ if(o[k] > 0) v[k] = o[k]; });
    S.pe = { id:S.sel, vals:v, order:Object.keys(v) };
  }
  function pePull(){ if(!S.pe) return; S.pe.order.forEach(function(k, i){ var e = document.getElementById('pgPE_' + i); if(e){ var n = parseFloat(e.value); S.pe.vals[k] = isNaN(n) ? 0 : n; } }); }
  function peHtml(){
    var pe = S.pe, rows = pe.order.map(function(k, i){
      return '<tr><td>'+esc(k)+' <span style="color:#8a94a3">('+unitOf(k)+')</span>'+(katNm(k) ? '<div style="font-size:11px;color:#8a94a3;">'+esc(katNm(k))+'</div>' : '')+'</td><td style="width:110px;"><input type="number" step="any" min="0" id="pgPE_'+i+'" value="'+esc(pe.vals[k])+'"></td><td style="width:34px;text-align:center;"><button type="button" class="pg-cfg" data-pedel="'+i+'" title="Hapus" style="padding:2px 9px;">×</button></td></tr>'; }).join('');
    var cand = (S.ihldCols || []).filter(function(c){ return pe.order.indexOf(c) < 0; }), grp = { ODP:[], TIANG:[], KABEL:[], LAINNYA:[] };
    cand.forEach(function(c){ grp[katOf(c) || 'LAINNYA'].push(c); });
    var opts = Object.keys(grp).filter(function(g){ return grp[g].length; }).map(function(g){ return '<optgroup label="'+g+'">'+grp[g].map(function(c){ return '<option value="'+esc(c)+'">'+esc(c)+'</option>'; }).join('')+'</optgroup>'; }).join('');
    return '<div class="pg-pe"><label>Edit plan material</label>' +
      '<table class="pg-mat"><thead><tr><th>Material</th><th>Plan</th><th></th></tr></thead><tbody>'+(rows || '<tr><td colspan="3" style="text-align:center;color:#5b6675;">Belum ada plan. Tambah material di bawah.</td></tr>')+'</tbody></table>' +
      '<select id="pgPEAdd" style="width:100%;margin-top:8px;padding:8px;border:1px solid #cfd6e0;border-radius:8px;background:#fff;"><option value="">+ Tambah material…</option>'+opts+'</select>' +
      '<div style="display:flex;gap:8px;margin-top:10px;"><button type="button" class="download-btn" id="pgPESave" style="margin-top:0;background:#0a2342;color:#fff;">'+(S.busy?'Menyimpan…':'Simpan plan')+'</button><button type="button" class="download-btn" id="pgPECancel" style="margin-top:0;">Batal</button></div>' +
      (S.msg ? '<div class="pg-msg '+S.msgCls+'">'+esc(S.msg)+'</div>' : '') +
      '<div style="font-size:11px;color:#8a94a3;margin-top:8px;">Tersimpan di sheet PLAN_IHLD dan tidak ditimpa sinkron iHLD.</div></div>';
  }
  function peBind(){
    var $ = function(id){ return document.getElementById(id); };
    if($('pgPlanRef')) $('pgPlanRef').onclick = function(){ var id = S.sel; sendPrio([id], function(j){ setMsg(j.ok ? 'Diminta. BoQ terbaru diambil saat sinkron iHLD berikutnya (buka tab iHLD, klik Sinkron BoQ/KML).' : 'Gagal meminta: ' + (j.err || j.error || 'cek deploy DashboardAPI'), j.ok ? 'ok' : 'err'); render(); }); };
    if($('pgPlanEdit')) $('pgPlanEdit').onclick = function(){ peOpen(); S.msg = ''; render(); };
    if(!S.pe) return;
    if($('pgPECancel')) $('pgPECancel').onclick = function(){ S.pe = null; render(); };
    if($('pgPEAdd')) $('pgPEAdd').onchange = function(){ var n = this.value; if(!n) return; pePull(); if(S.pe.order.indexOf(n) < 0){ S.pe.order.push(n); S.pe.vals[n] = 0; } render(); var e = $('pgPE_' + (S.pe.order.length - 1)); if(e) e.focus(); };
    document.querySelectorAll('[data-pedel]').forEach(function(b){ b.onclick = function(){ pePull(); var k = S.pe.order[+b.dataset.pedel]; S.pe.order.splice(+b.dataset.pedel, 1); delete S.pe.vals[k]; render(); }; });
    if($('pgPESave')) $('pgPESave').onclick = peSave;
  }
  function peSave(){
    pePull(); var pe = S.pe, des = {}; pe.order.forEach(function(k){ if(pe.vals[k] > 0) des[k] = pe.vals[k]; });
    var url = planApi(); if(!url){ setMsg('URL PlanIhldAPI belum diisi.', 'err'); render(); return; }
    var P = PR[S.prog], r = P.rows().filter(function(x){ return P.get(x,'ID-IHLD') === pe.id; })[0] || {};
    var who = (document.getElementById('pgWho') || {}).value || ls(LS.who);
    S.busy = true; render();
    fetch(url, { method:'POST', headers:{'Content-Type':'text/plain;charset=utf-8'}, body:JSON.stringify({ mod:'plan', action:'plan_set', id:pe.id, nama:P.get(r,'NAMA LOP'), oleh:who, des:des }) }).then(function(x){ return x.json(); }).then(function(j){
      S.busy = false;
      if(!j.ok){ setMsg('Gagal menyimpan plan: ' + (j.err || j.error || 'ditolak (deploy PlanIhldAPI versi terbaru)'), 'err'); render(); return; }
      S.ihld[pe.id] = j.des || des; Object.keys(S.ihld[pe.id]).forEach(function(k){ if(S.ihldCols.indexOf(k) < 0) S.ihldCols.push(k); });
      delete S.ihldMats[pe.id]; S.ihldDate[pe.id] = new Date().toLocaleDateString('id-ID') + ' · diedit manual'; S.ihldAt = Date.now(); S.pe = null;
      setMsg('Plan tersimpan ke sheet PLAN_IHLD.', 'ok'); render();
    }).catch(function(e){ S.busy = false; setMsg('Gagal menyimpan plan: ' + (e && e.message || e) + ' (cek deploy PlanIhldAPI: New version, akses Anyone)', 'err'); render(); });
  }
  function setMsg(t, c){ S.msg = t; S.msgCls = c || 'info'; }
  function matText(mat){ var lab = {}; MAT_TA.concat(MAT_FH).forEach(function(m){ lab[m.k] = m; }); return Object.keys(mat || {}).filter(function(k){ return mat[k]; }).map(function(k){ var m = lab[k]; return (m ? m.h : k) + ' ' + (mat[k] > 0 ? '+' : '') + mat[k] + ' ' + (m ? m.u : unitOf(k)); }).join(', '); }
  function bind(host, P, all){
    var $ = function(id){ return document.getElementById(id); };
    if($('pgProg')) $('pgProg').onchange = function(){ S.prog = this.value; S.sel = null; S.witel = ''; S.branch = ''; S.msg = ''; if(PR[S.prog].open) PR[S.prog].open(); setTimeout(autoPrio, 3500); loadOver(); loadPlan(); render(); if(PR[S.prog].open) setTimeout(render, 2500); };
    host.querySelectorAll('.pg-stg').forEach(function(b){ b.onclick = function(){ S.stg = b.dataset.k; S.sel = null; render(); }; });
    host.querySelectorAll('.pg-kpi.clk').forEach(function(b){ b.onclick = function(){ if(b.dataset.act === 'all'){ S.stg = ''; S.stale = 0; S.q = ''; } else { S.stale = 7; } render(); }; });
    $('pgBr').onchange = function(){ S.branch = this.value; render(); };
    if($('pgWt')) $('pgWt').onchange = function(){ S.witel = this.value; S.branch = ''; render(); };
    $('pgStale').onchange = function(){ S.stale = +this.value; render(); };
    $('pgQ').oninput = function(){ S.q = this.value; var p = this.selectionStart; render(); var n = $('pgQ'); n.focus(); try{ n.setSelectionRange(p,p); }catch(e){} };
    var togCfg = function(){ var b = $('pgCfgBox'); b.style.display = b.style.display === 'none' ? 'block' : 'none'; };
    if($('pgCfg')) $('pgCfg').onclick = togCfg;
    var tt = host.querySelector('.section-title'); if(tt) tt.ondblclick = togCfg;   /* admin: klik 2x judul untuk buka pengaturan */
    $('pgCfgSave').onclick = function(){ ls(LS.url, $('pgUrl').value.trim()); ls(LS.pin, $('pgPin').value); setMsg('Pengaturan tersimpan.', 'ok'); render(); loadOver(); };
    host.querySelectorAll('.pg-item[data-id]').forEach(function(it){ it.onclick = function(){ S.sel = it.dataset.id; S.msg = ''; S.pe = null; render(); loadHist(); var f = $('pgForm'); if(f && window.innerWidth < 900) f.scrollIntoView({behavior:'smooth'}); }; });
    peBind();
    host.querySelectorAll('#pgBaJ button').forEach(function(b){ b.onclick = function(){ S.baDraft.jenis = b.dataset.j; host.querySelectorAll('#pgBaJ button').forEach(function(x){ x.classList.toggle('on', x === b); }); }; });
    [['pgBaNo','nomor'],['pgBaTgl','tanggal'],['pgBaCat','catatan']].forEach(function(m){ if($(m[0])) $(m[0]).oninput = function(){ S.baDraft[m[1]] = this.value; }; });
    if($('pgBaFile')) $('pgBaFile').onchange = function(){ S.baFile = this.files[0] || null; $('pgBaFn').textContent = S.baFile ? S.baFile.name + ' (' + Math.max(1, Math.round(S.baFile.size / 1024)) + ' KB)' : 'PDF / foto / dokumen, maks 15 MB'; };
    if($('pgBaGo')) $('pgBaGo').onclick = baUpload;
    if($('pgSave')){
      $('pgSave').onclick = save;
      $('pgCopy').onclick = function(){ var t = payload(), d = new Date(); var txt = d.getDate() + '/' + (d.getMonth()+1) + ' ' + [matText(t.material), t.detail].filter(Boolean).join(' — ') ; (navigator.clipboard ? navigator.clipboard.writeText(txt) : Promise.reject()).then(function(){ setMsg('Teks disalin.', 'ok'); render(); }).catch(function(){ setMsg('Gagal menyalin.', 'err'); render(); }); };
    }
  }
  function payload(){
    var g = function(id){ var e = document.getElementById(id); return e ? e.value.trim() : ''; };
    var P = PR[S.prog], r = P.rows().filter(function(x){ return P.get(x,'ID-IHLD') === S.sel; })[0] || {};
    var mat = {}; mats().forEach(function(m){ var v = parseFloat(g('pgM_' + m.k)); if(!isNaN(v) && v !== 0) mat[m.k] = v; });
    return { program:S.prog, id:S.sel, detail:g('pgDet'), pengupdate:g('pgWho'), material:mat, nama:P.get(r,'NAMA LOP') };
  }
  function call(body, mod){
    var url = api(); if(!url) return Promise.reject(new Error('URL penyimpanan belum diisi (Pengaturan)'));
    body.mod = mod || 'progress'; body.pin = ls(LS.pin);
    return fetch(url, { method:'POST', headers:{'Content-Type':'text/plain;charset=utf-8'}, body:JSON.stringify(body) }).then(function(r){ return r.json(); });
  }
  function loadOver(){
    var pr = S.prog; if(!api() || S._ovLoading === pr) return; S._ovLoading = pr;
    call({ action:'latest', program:pr }).then(function(j){ S._ovLoading = null; if(j.ok){ S.over[pr] = j.items || {}; S.akum[pr] = j.akum || {}; if(S.prog === pr) render(); } }).catch(function(){ S._ovLoading = null; });
  }
  function loadKatalog(){
    if(S.katState) return; S.katState = 'loading';
    (async function(){
      try{
        var res = await universalFetch('https://docs.google.com/spreadsheets/d/' + PLAN_SHEET + '/gviz/tq?tqx=out:csv&sheet=PLAN_KATALOG', {cache:'no-store'}); if(!res.ok) throw new Error('HTTP ' + res.status);
        var d = Papa.parse(await res.text(), {header:false, skipEmptyLines:true}).data;
        d.forEach(function(r, i){ if(i && r[0]) S.kat[String(r[0]).trim().toUpperCase()] = { n:String(r[1] || ''), u:String(r[2] || '') }; });
        S.katState = 'ok'; S.ihldMats = {}; render();
      }catch(e){ S.katState = ''; }
    })();
  }
  function loadIhld(){
    if(S.ihldState === 'loading' || (S.ihldAt && Date.now() - S.ihldAt < 120000)) return; S.ihldState = 'loading';
    var u = 'https://docs.google.com/spreadsheets/d/' + PLAN_SHEET + '/gviz/tq?tqx=out:csv&gid=' + IHLD_GID;
    (async function(){
      try{
        var res = await universalFetch(u, {cache:'no-store'}); if(!res.ok) throw new Error('HTTP ' + res.status);
        var d = Papa.parse(await res.text(), {header:false, skipEmptyLines:true}).data; if(!d.length || String(d[0][0]).trim().toUpperCase() !== 'ID-IHLD') throw new Error('header');
        var h = d[0].map(function(x){ return String(x).trim(); }), c0 = h.indexOf('KML LINK') + 1, iDate = h.indexOf('DIAMBIL'), iBoq = h.indexOf('BOQ'), cols = [], map = {}, dates = {};
        for(var j = c0; j < h.length; j++){ if(h[j]) cols.push(h[j]); }
        d.slice(1).forEach(function(r){ var id = String(r[0] || '').trim(); if(!id || (iBoq >= 0 && ['OK','MANUAL'].indexOf(String(r[iBoq]).trim()) < 0)) return; var o = {}; for(var j = c0; j < h.length; j++){ var v = num(r[j]); if(v > 0) o[h[j]] = v; } map[id] = o; if(iDate >= 0) dates[id] = String(r[iDate] || '').trim(); });
        S.ihld = map; S.ihldCols = cols; S.ihldDate = dates; S.ihldMats = {}; S.ihldState = 'ok'; S.ihldAt = Date.now();
      }catch(e){ S.ihldState = 'err'; S.ihldAt = Date.now(); }
      render();
    })();
  }
  function loadPlan(){
    var pr = S.prog, gid = PLAN_GID[pr]; if(!gid || S.plan[pr] || S.planState[pr] === 'loading') return;
    S.planState[pr] = 'loading';
    var urls = ['https://docs.google.com/spreadsheets/d/' + PLAN_SHEET + '/gviz/tq?tqx=out:csv&gid=' + gid, 'https://docs.google.com/spreadsheets/d/' + PLAN_SHEET + '/export?format=csv&gid=' + gid];
    (async function(){
      for(var i = 0; i < urls.length; i++){
        try{
          var res = await universalFetch(urls[i], {cache:'no-store'}); if(!res.ok) throw new Error('HTTP ' + res.status);
          var d = Papa.parse(await res.text(), {header:false, skipEmptyLines:true}).data;
          var hi = d.findIndex(function(r){ return r.some(function(c){ return String(c).trim().toUpperCase() === 'ID-IHLD'; }); }); if(hi < 0) throw new Error('header');
          var map = {}; d[hi].forEach(function(h, j){ var k = String(h).trim().toLowerCase(); if(!(k in map)) map[k] = j; });
          var out = {}; d.slice(hi + 1).forEach(function(r){ var id = String(r[map['id-ihld']] || '').trim(); if(!id) return; var o = {}; MAT_TA.forEach(function(m){ var c = map[m.col]; o[m.k] = c === undefined ? 0 : num(r[c]); }); out[id] = o; });
          S.plan[pr] = out; S.planState[pr] = 'ok'; if(S.prog === pr) render(); return;
        }catch(e){}
      }
      S.planState[pr] = 'err'; S.plan[pr] = {}; if(S.prog === pr) render();
    })();
  }
  function loadHist(){
    var key = S.prog + '|' + S.sel; if(!S.sel || !api() || S.hist[key]) return;
    call({ action:'log', program:S.prog, id:S.sel }).then(function(j){ S.hist[key] = j.ok ? j.log : []; if(S.sel && key === S.prog + '|' + S.sel) render(); }).catch(function(){ S.hist[key] = []; });
  }
  function save(){
    var p = payload(); if(S.busy) return;
    var nm = Object.keys(p.material).length;
    if(!nm && p.detail.length < 3){ setMsg('Isi minimal salah satu: progres material atau keterangan.', 'err'); render(); return; }
    ls(LS.who, p.pengupdate); S.busy = true; setMsg('', ''); render();
    p.action = 'update';
    call(p).then(function(j){
      S.busy = false;
      if(!j.ok) throw new Error(j.error || 'gagal');
      var a = (S.akum[p.program] = S.akum[p.program] || {}); var cur = a[p.id] = a[p.id] || {}; Object.keys(p.material).forEach(function(k){ cur[k] = (cur[k] || 0) + p.material[k]; });
      (S.over[p.program] = S.over[p.program] || {})[p.id] = { waktu:new Date().toISOString() };
      delete S.hist[p.program + '|' + p.id];
      setMsg('✔ Update tersimpan (' + (j.logOnly ? 'tercatat di LOG_PROGRESS' : 'ditulis ke sheet') + ').', 'ok'); render(); loadHist();
      ['pgDet'].concat(mats().map(function(m){ return 'pgM_' + m.k; })).forEach(function(id){ var e = document.getElementById(id); if(e) e.value = ''; });
    }).catch(function(e){ S.busy = false; setMsg('Gagal menyimpan: ' + e.message + '. Isianmu masih ada, bisa disalin dulu.', 'err'); render(); });
  }
  window.progOpen = function(cat){ if(cat){ S.cat = cat; S.stg = ''; if(cat === 'HEM' || cat === 'OLO') S.prog = cat; else if(cat === 'JPP' && ['TA','FH','MAI'].indexOf(S.prog) < 0) S.prog = 'TA'; S.sel = null; S.witel = ''; S.branch = ''; S.msg = ''; if(PR[S.prog] && PR[S.prog].open) PR[S.prog].open(); } render(); loadOver(); loadPlan(); loadIhld(); loadKatalog(); loadBa(); setTimeout(autoPrio, 3500); };
})();
