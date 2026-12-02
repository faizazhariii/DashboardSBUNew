/* Halaman "Update Progress": input update LoP (PT3 TA / FH / MAI) langsung dari dashboard.
   Tulis ke sheet lewat Apps Script (ProgressAPI.gs). Form yang sama nanti dipakai di Mini Web. */
(function(){
  'use strict';
  var PROGRESS_API_URL = '';   // tempel URL /exec dari ProgressAPI.gs (atau isi lewat panel Pengaturan di halaman)
  var LS = { url:'progApiUrl', pin:'progPin', who:'progWho' };
  var ls = function(k, v){ try{ if(v === undefined) return localStorage.getItem(k) || ''; localStorage.setItem(k, v); }catch(e){ return ''; } };
  var PR = {
    TA:  { label:'PT3 TA', rows:function(){ return typeof pt3Rows !== 'undefined' ? pt3Rows : []; }, get:function(r,n){ return pt3Get(r,n); }, open:null, dash:'pt3Dashboard' },
    FH:  { label:'PT3 FH', rows:function(){ return typeof pt3fhRows !== 'undefined' ? pt3fhRows : []; }, get:function(r,n){ return pt3fhGet(r,n); }, open:null },
    MAI: { label:'MAI',    rows:function(){ return typeof pt3maiRows !== 'undefined' ? pt3maiRows : []; }, get:function(r,n){ return pt3maiGet(r,n); }, open:function(){ if(window.pt3maiOpen) window.pt3maiOpen(); } }
  };
  var S = { over:{}, prog:'TA', q:'', branch:'', onlyOpen:true, stale:0, sel:null, saved:{}, hist:{}, msg:'', busy:false };
  var esc = function(t){ return (t==null?'':String(t)).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;'); };
  var strip = function(s){ return String(s||'').replace(/^\s*\d+(?:\.\d+)*[\.\-\)]?\s*/, '').trim() || String(s||''); };
  var api = function(){ return (ls(LS.url) || PROGRESS_API_URL || '').trim(); };

  function daysSince(text){
    if(!text) return null; var now = new Date(); now.setHours(0,0,0,0); var best = null, m, re = /(?:^|[^\d])(\d{1,2})\s*\/\s*(\d{1,2})(?![\d\/])/g;
    while((m = re.exec(text)) !== null){ var d = +m[1], mo = +m[2]; if(d<1||d>31||mo<1||mo>12) continue;
      var dt = new Date(now.getFullYear(), mo-1, d); if(dt > now) dt = new Date(now.getFullYear()-1, mo-1, d); if(!best || dt > best) best = dt; }
    return best ? Math.round((now - best) / 86400000) : null;
  }
  function list(){
    var P = PR[S.prog], q = S.q.toLowerCase(), out = [];
    P.rows().forEach(function(r, i){
      var id = P.get(r,'ID-IHLD'); if(!id) return;
      var st = P.get(r,'Status'), reg = (P.get(r,'REGION FMC') || '').toUpperCase();
      if(reg && reg.indexOf('SUMBAGUT') < 0) return;
      var ov0 = (S.over[S.prog] || {})[id], stEff = (ov0 && ov0.status && ov0.awalStatus === st) ? ov0.status : st;
      var drop = /^\s*0\b/.test(stEff), gl = /GOLIVE|UJI TERIMA|REKON/i.test(strip(stEff));
      if(S.onlyOpen && (drop || gl)) return;
      var br = P.get(r,'BRANCH FMC'); if(S.branch && br !== S.branch) return;
      var o = { id:id, nama:P.get(r,'NAMA LOP'), br:br, sto:P.get(r,'STO'), st:st, sub:P.get(r,'SUB STATUS KONS'), komit:P.get(r,'KOMITMEN GOLIVE'), detail:P.get(r,'DETAIL STATUS'), mitra:P.get(r,'Mitra'), port:P.get(r,'PORT PLAN') };
      var ov = (S.over[S.prog] || {})[id];
      if(ov){ if(ov.status && ov.awalStatus === st){ o.st = ov.status; o.ovr = true; } if(ov.sub && ov.awalSub === o.sub){ o.sub = ov.sub; o.ovr = true; } if(ov.komit && ov.awalKomit === o.komit){ o.komit = ov.komit; o.ovr = true; } if(ov.detail && ov.waktu){ var dd = Math.floor((Date.now() - Date.parse(ov.waktu)) / 86400000); if(!isNaN(dd)) o.ovDays = Math.max(dd, 0); } }
      var sv = S.saved[S.prog + '|' + id]; if(sv){ if(sv.status) o.st = sv.status; if(sv.sub) o.sub = sv.sub; if(sv.komit) o.komit = sv.komit; o.days = 0; o.just = true; } else { o.days = daysSince(o.detail); if(o.ovDays !== undefined && (o.days === null || o.ovDays < o.days)){ o.days = o.ovDays; o.ovr = true; } }
      if(q && (o.id + ' ' + o.nama + ' ' + o.br + ' ' + o.sto + ' ' + o.st + ' ' + o.mitra).toLowerCase().indexOf(q) < 0) return;
      if(S.stale && !(o.days === null || o.days > S.stale)) return;
      out.push(o);
    });
    out.sort(function(a,b){ return (b.days === null ? 9999 : b.days) - (a.days === null ? 9999 : a.days); });
    return out;
  }
  function distinct(arr){ return Array.from(new Set(arr.filter(Boolean))).sort(function(a,b){ return a.localeCompare(b,'id',{numeric:true}); }); }
  function agePill(o){
    if(o.just) return '<span class="pg-pill ok">baru diupdate</span>';
    if(o.days === null) return '<span class="pg-pill bad">belum ada update</span>';
    var c = o.days <= 3 ? 'ok' : (o.days <= 7 ? 'warn' : 'bad'); return '<span class="pg-pill '+c+'">'+(o.days === 0 ? 'hari ini' : o.days + ' hari lalu')+'</span>';
  }
  var CSS = '<style id="pgCss">'+
    '.pg-top{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin:8px 0 12px}.pg-grid{display:grid;grid-template-columns:minmax(300px,1fr) minmax(340px,1.1fr);gap:14px;align-items:start}'+
    '.pg-list{max-height:72vh;overflow:auto;border:1px solid var(--border,#d9dee6);border-radius:10px;background:#fff}.pg-item{padding:9px 12px;border-bottom:1px solid #edf0f4;cursor:pointer}.pg-item:hover{background:#f4f7fb}.pg-item.on{background:#e8f0fb;box-shadow:inset 3px 0 0 #c8102e}'+
    '.pg-prog.on{background:#0a2342!important;color:#fff!important;border-color:#0a2342!important}.pg-id{font-family:var(--mono,monospace);font-size:11px;color:#5b6675}.pg-nm{font-size:13px;font-weight:600;color:#0a2342;margin:1px 0}.pg-sub{font-size:11px;color:#5b6675;display:flex;gap:6px;flex-wrap:wrap;align-items:center}'+
    '.pg-pill{font-size:10px;padding:1px 7px;border-radius:99px;font-weight:600}.pg-pill.ok{background:#e1f4e8;color:#1f7a45}.pg-pill.warn{background:#fff1d6;color:#9a6200}.pg-pill.bad{background:#fde3e3;color:#b42318}.pg-pill.st{background:#e8eef7;color:#0a2342}'+
    '.pg-form{border:1px solid var(--border,#d9dee6);border-radius:10px;background:#fff;padding:14px;position:sticky;top:8px}.pg-form label{display:block;font-size:11px;font-weight:600;color:#5b6675;margin:10px 0 3px;text-transform:uppercase;letter-spacing:.04em}'+
    '.pg-form input,.pg-form select,.pg-form textarea{width:100%;box-sizing:border-box;padding:8px 10px;border:1px solid #cfd6e0;border-radius:8px;font:inherit;font-size:13px}.pg-form textarea{min-height:96px;resize:vertical}.pg-row2{display:grid;grid-template-columns:1fr 1fr;gap:10px}'+
    '.pg-hist{margin-top:14px;border-top:1px dashed #cfd6e0;padding-top:10px;max-height:240px;overflow:auto}.pg-h{font-size:12px;padding:6px 0;border-bottom:1px solid #f0f2f5}.pg-h b{color:#0a2342}.pg-msg{margin-top:10px;padding:8px 10px;border-radius:8px;font-size:12px}.pg-msg.ok{background:#e1f4e8;color:#1f7a45}.pg-msg.err{background:#fde3e3;color:#b42318}.pg-msg.info{background:#e8eef7;color:#0a2342}'+
    '.pg-cur{font-size:12px;color:#5b6675;background:#f4f7fb;border-radius:8px;padding:8px 10px;margin-top:6px;max-height:84px;overflow:auto;white-space:pre-line}'+
    '@media(max-width:900px){.pg-grid{grid-template-columns:1fr}.pg-form{position:static}}</style>';

  function render(){
    var host = document.getElementById('progHost'); if(!host) return;
    var dr = null; if(S.sel && document.getElementById('pgDet')){ var gv = function(id){ var e = document.getElementById(id); return e ? e.value : ''; }; dr = { id:S.sel, prog:S.prog, det:gv('pgDet'), komit:gv('pgKomit'), st:gv('pgSt'), sub:gv('pgSub') }; }
    var P = PR[S.prog], all = P.rows(), items = list();
    var brs = distinct(all.map(function(r){ var reg = (P.get(r,'REGION FMC')||'').toUpperCase(); return (!reg || reg.indexOf('SUMBAGUT') >= 0) ? P.get(r,'BRANCH FMC') : ''; }));
    var ak = api();
    if(!document.getElementById('pgCss')) document.head.insertAdjacentHTML('beforeend', CSS);
    host.innerHTML = 
      '<div class="section" style="margin-top:0;"><p class="section-title" style="margin-bottom:2px;">Update Progress LoP</p><p class="section-desc" style="margin:0 0 6px;">Pilih LoP di kiri, isi update di kanan. Tersimpan ke sheet dan otomatis terdeteksi bot Telegram &amp; halaman Update Terbaru.</p>' +
      '<div class="pg-top">' + Object.keys(PR).map(function(k){ return '<button type="button" class="wo-btn pg-prog'+(S.prog===k?' on':'')+'" data-p="'+k+'">'+PR[k].label+'</button>'; }).join('') +
      '<select id="pgBr" class="period-select"><option value="">Semua Branch</option>'+brs.map(function(b){ return '<option'+(b===S.branch?' selected':'')+'>'+esc(b)+'</option>'; }).join('')+'</select>' +
      '<select id="pgStale" class="period-select">'+[[0,'Semua LoP'],[3,'Belum update >3 hari'],[7,'Belum update >7 hari'],[14,'Belum update >14 hari']].map(function(x){ return '<option value="'+x[0]+'"'+(S.stale==x[0]?' selected':'')+'>'+x[1]+'</option>'; }).join('')+'</select>' +
      '<label style="font-size:12px;display:flex;gap:4px;align-items:center;"><input type="checkbox" id="pgOpen"'+(S.onlyOpen?' checked':'')+'> hanya yang berjalan</label>' +
      '<input type="text" id="pgQ" placeholder="Cari ID / nama / STO…" value="'+esc(S.q)+'" style="flex:1;min-width:160px;"><span class="count">'+items.length+' LoP</span>' +
      '<button type="button" class="download-btn" id="pgCfg" style="margin-top:0;">⚙ Pengaturan'+(ak?'':' ⚠')+'</button></div>' +
      '<div id="pgCfgBox" style="display:none;" class="pg-msg info"><b>Koneksi penyimpanan</b><br>URL Apps Script (/exec) dari ProgressAPI.gs:<input id="pgUrl" value="'+esc(ls(LS.url) || PROGRESS_API_URL)+'" placeholder="https://script.google.com/macros/s/…/exec" style="width:100%;box-sizing:border-box;margin:4px 0;padding:6px;"> PIN (kalau diset):<input id="pgPin" type="password" value="'+esc(ls(LS.pin))+'" style="width:100%;box-sizing:border-box;margin:4px 0;padding:6px;"><button type="button" class="download-btn" id="pgCfgSave" style="margin-top:4px;">Simpan pengaturan</button></div>' +
      (all.length ? '' : '<div class="state-msg"><p>Data '+P.label+' belum termuat. '+(S.prog==='MAI'?'Memuat…':'Buka halaman '+P.label+' dulu, atau tunggu sebentar.')+'</p></div>') +
      '<div class="pg-grid"><div class="pg-list" id="pgList">' + (items.slice(0, 150).map(function(o){
        return '<div class="pg-item'+(S.sel===o.id?' on':'')+'" data-id="'+esc(o.id)+'"><div class="pg-id">'+esc(o.id)+' · '+esc(o.br)+(o.sto?' · '+esc(o.sto):'')+'</div><div class="pg-nm">'+esc(o.nama)+'</div><div class="pg-sub"><span class="pg-pill st">'+esc(strip(o.st)||'—')+'</span>'+agePill(o)+(o.ovr?'<span class="pg-pill st" title="Nilai dari update lewat dashboard (belum ada di sheet sumber)">via dashboard</span>':'')+(o.komit?'<span>GL: '+esc(o.komit)+'</span>':'')+'</div></div>'; }).join('') || '<div class="pg-item" style="cursor:default;color:#5b6675;">Tidak ada LoP yang cocok.</div>') + (items.length > 150 ? '<div class="pg-item" style="cursor:default;color:#5b6675;">… +'+(items.length-150)+' lagi, persempit dengan filter/cari.</div>' : '') + '</div>' +
      '<div class="pg-form" id="pgForm">' + formHtml(all, P) + '</div></div></div>';
    bind(host, P, all);
    if(dr && dr.id === S.sel && dr.prog === S.prog && document.getElementById('pgDet')){ var sv = function(id, v){ var e = document.getElementById(id); if(e && v) e.value = v; }; sv('pgDet', dr.det); sv('pgKomit', dr.komit); sv('pgSt', dr.st); if(dr.st) document.getElementById('pgSt').dispatchEvent(new Event('change')); sv('pgSub', dr.sub); }
  }
  function formHtml(all, P){
    if(!S.sel) return '<p style="color:#5b6675;font-size:13px;margin:0;">← Pilih LoP dulu untuk mengisi update.</p>';
    var r = all.filter(function(x){ return P.get(x,'ID-IHLD') === S.sel; })[0]; if(!r) return '<p>LoP tidak ditemukan.</p>';
    var sv = S.saved[S.prog + '|' + S.sel] || {};
    var st = sv.status || P.get(r,'Status'), sub = sv.sub || P.get(r,'SUB STATUS KONS');
    var stList = distinct(all.map(function(x){ return P.get(x,'Status'); })), subList = distinct(all.filter(function(x){ return P.get(x,'Status') === st; }).map(function(x){ return P.get(x,'SUB STATUS KONS'); }));
    var opts = function(a, cur){ return (cur && a.indexOf(cur) < 0 ? [cur].concat(a) : a).map(function(v){ return '<option'+(v===cur?' selected':'')+'>'+esc(v)+'</option>'; }).join(''); };
    var cur = P.get(r,'DETAIL STATUS'), hist = S.hist[S.prog + '|' + S.sel];
    return '<div class="pg-id">'+esc(S.sel)+' · '+esc(P.get(r,'BRANCH FMC'))+' · '+esc(P.get(r,'STO'))+(P.get(r,'Mitra')?' · '+esc(P.get(r,'Mitra')):'')+'</div><div class="pg-nm" style="font-size:15px;">'+esc(P.get(r,'NAMA LOP'))+'</div>' +
      '<div class="pg-cur" title="'+esc(cur)+'">'+esc(cur.slice(0,420) || '(belum ada detail status)')+'</div>' +
      '<label>Status</label><select id="pgSt">'+opts(stList, st)+'</select>' +
      '<label>Sub Status</label><select id="pgSub"><option value=""></option>'+opts(subList, sub)+'</select>' +
      '<div class="pg-row2"><div><label>Komitmen Golive</label><input type="date" id="pgKomit"></div><div><label>Pengupdate</label><input id="pgWho" value="'+esc(ls(LS.who))+'" placeholder="nama"></div></div>' +
      '<label>Detail progres hari ini</label><textarea id="pgDet" placeholder="contoh: tanam tiang 12 batang, kabel 300m tertarik, menunggu izin kades…"></textarea>' +
      '<div style="display:flex;gap:8px;margin-top:12px;flex-wrap:wrap;"><button type="button" class="download-btn" id="pgSave" style="margin-top:0;background:#0a2342;color:#fff;">'+(S.busy?'Menyimpan…':'💾 Simpan Update')+'</button><button type="button" class="download-btn" id="pgCopy" style="margin-top:0;">📋 Salin teks</button></div>' +
      (S.msg ? '<div class="pg-msg '+S.msgCls+'">'+esc(S.msg)+'</div>' : '') +
      '<div class="pg-hist"><b style="font-size:12px;">Riwayat update (dari sistem ini)</b>' + (hist ? (hist.length ? hist.map(function(h){ return '<div class="pg-h"><b>'+esc(h.waktu)+'</b> · '+esc(h.pengupdate||'—')+(h.status?' · '+esc(strip(h.status)):'')+(h.komit?' · GL '+esc(h.komit):'')+'<br>'+esc(h.detail||'')+'</div>'; }).join('') : '<div class="pg-h" style="color:#5b6675;">Belum ada riwayat.</div>') : '<div class="pg-h" style="color:#5b6675;">'+(api()?'Memuat…':'Hubungkan penyimpanan dulu (⚙ Pengaturan).')+'</div>') + '</div>';
  }
  function setMsg(t, c){ S.msg = t; S.msgCls = c || 'info'; }
  function bind(host, P, all){
    var $ = function(id){ return document.getElementById(id); };
    host.querySelectorAll('.pg-prog').forEach(function(b){ b.onclick = function(){ S.prog = b.dataset.p; S.sel = null; S.branch = ''; S.msg = ''; loadOver(); if(PR[S.prog].open) PR[S.prog].open(); render(); if(PR[S.prog].open) setTimeout(render, 2500); }; });
    $('pgBr').onchange = function(){ S.branch = this.value; render(); };
    $('pgStale').onchange = function(){ S.stale = +this.value; render(); };
    $('pgOpen').onchange = function(){ S.onlyOpen = this.checked; render(); };
    $('pgQ').oninput = function(){ S.q = this.value; var p = this.selectionStart; render(); var n = $('pgQ'); n.focus(); try{ n.setSelectionRange(p,p); }catch(e){} };
    $('pgCfg').onclick = function(){ var b = $('pgCfgBox'); b.style.display = b.style.display === 'none' ? 'block' : 'none'; };
    $('pgCfgSave').onclick = function(){ ls(LS.url, $('pgUrl').value.trim()); ls(LS.pin, $('pgPin').value); setMsg('Pengaturan tersimpan.', 'ok'); render(); };
    host.querySelectorAll('.pg-item[data-id]').forEach(function(it){ it.onclick = function(){ S.sel = it.dataset.id; S.msg = ''; render(); loadHist(); var f = $('pgForm'); if(f && window.innerWidth < 900) f.scrollIntoView({behavior:'smooth'}); }; });
    if($('pgSave')){
      $('pgSave').onclick = save;
      $('pgCopy').onclick = function(){ var t = payload(); var d = new Date(), tg = d.getDate() + '/' + (d.getMonth()+1); var txt = tg + ' ' + (t.detail || '(tanpa detail)') + (t.status ? '\nStatus: ' + t.status : '') + (t.komit ? '\nKomitmen GL: ' + t.komit : ''); (navigator.clipboard ? navigator.clipboard.writeText(txt) : Promise.reject()).then(function(){ setMsg('Teks disalin.', 'ok'); render(); }).catch(function(){ setMsg('Gagal menyalin.', 'err'); render(); }); };
      $('pgSt').onchange = function(){ var v = this.value, P2 = PR[S.prog]; var subs = distinct(P2.rows().filter(function(x){ return P2.get(x,'Status') === v; }).map(function(x){ return P2.get(x,'SUB STATUS KONS'); })); $('pgSub').innerHTML = '<option value=""></option>' + subs.map(function(x){ return '<option>'+esc(x)+'</option>'; }).join(''); };
    }
  }
  function payload(){
    var g = function(id){ var e = document.getElementById(id); return e ? e.value.trim() : ''; };
    var P = PR[S.prog], r = P.rows().filter(function(x){ return P.get(x,'ID-IHLD') === S.sel; })[0] || {};
    var st = g('pgSt'), sub = g('pgSub');
    return { program:S.prog, id:S.sel, status: st && st !== P.get(r,'Status') ? st : '', sub: sub && sub !== P.get(r,'SUB STATUS KONS') ? sub : '', komit:g('pgKomit'), detail:g('pgDet'), pengupdate:g('pgWho'), nama:P.get(r,'NAMA LOP'), awal_status:P.get(r,'Status'), awal_sub:P.get(r,'SUB STATUS KONS'), awal_komit:P.get(r,'KOMITMEN GOLIVE') };
  }
  function call(body){
    var url = api(); if(!url) return Promise.reject(new Error('URL penyimpanan belum diisi (⚙ Pengaturan)'));
    body.pin = ls(LS.pin);
    return fetch(url, { method:'POST', headers:{'Content-Type':'text/plain;charset=utf-8'}, body:JSON.stringify(body) }).then(function(r){ return r.json(); });
  }
  function loadOver(){
    var pr = S.prog; if(!api() || S._ovLoading === pr) return; S._ovLoading = pr;
    call({ action:'latest', program:pr }).then(function(j){ S._ovLoading = null; if(j.ok){ S.over[pr] = j.items || {}; if(S.prog === pr) render(); } }).catch(function(){ S._ovLoading = null; });
  }
  function loadHist(){
    var key = S.prog + '|' + S.sel; if(!S.sel || !api() || S.hist[key]) return;
    call({ action:'log', program:S.prog, id:S.sel }).then(function(j){ S.hist[key] = j.ok ? j.log : []; if(S.sel && key === S.prog + '|' + S.sel) render(); }).catch(function(){ S.hist[key] = []; });
  }
  function save(){
    var p = payload(); if(S.busy) return;
    if(!p.detail && !p.status && !p.sub && !p.komit){ setMsg('Isi minimal salah satu: detail, status, sub status, atau komitmen.', 'err'); render(); return; }
    if(p.detail.length < 3 && !p.status && !p.sub && !p.komit){ setMsg('Detail terlalu pendek.', 'err'); render(); return; }
    ls(LS.who, p.pengupdate); S.busy = true; setMsg('', ''); render();
    p.action = 'update';
    call(p).then(function(j){
      S.busy = false;
      if(!j.ok) throw new Error(j.error || 'gagal');
      S.saved[p.program + '|' + p.id] = { status:p.status, sub:p.sub, komit:p.komit };
      (S.over[p.program] = S.over[p.program] || {})[p.id] = Object.assign({}, (S.over[p.program] || {})[p.id], p.status ? {status:p.status, awalStatus:p.awal_status} : {}, p.sub ? {sub:p.sub, awalSub:p.awal_sub} : {}, p.komit ? {komit:p.komit, awalKomit:p.awal_komit} : {}, p.detail ? {detail:p.detail, waktu:new Date().toISOString()} : {});
      delete S.hist[p.program + '|' + p.id]; var de = document.getElementById('pgDet'); if(de) de.value = ''; var ke = document.getElementById('pgKomit'); if(ke) ke.value = '';
      setMsg((j.logOnly ? '✔ Tercatat di LOG_PROGRESS (sheet sumber ' + S.prog + ' berisi IMPORTRANGE, jadi tidak ditulis langsung)' : '✔ Tersimpan ke sheet') + (j.catatan && j.catatan.length ? ' (catatan: ' + j.catatan.join('; ') + ')' : '') + '. Tampilan penuh mengikuti data sheet saat dimuat ulang.', 'ok'); render(); loadHist();
    }).catch(function(e){ S.busy = false; setMsg('Gagal menyimpan: ' + e.message + '. Teksmu masih ada di kotak, bisa disalin dulu.', 'err'); render(); });
  }
  window.progOpen = function(){ render(); loadOver(); };
})();
