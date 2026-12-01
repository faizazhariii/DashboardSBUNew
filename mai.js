/* Halaman PT3 → MAI: LoP PT3 yang dikerjakan mitra MAI.
   Sumber: Google Sheet "2026 LoP PT3 MITRA MAI" (tab DETAIL LOP). */
(function(){
  'use strict';
  var SHEET = '1IjQlgcalNYnGP1AtoVCD8hwa9Sx7TmF-hFuHJyCez8k', GID = '0';
  var URLS = [
    'https://docs.google.com/spreadsheets/d/' + SHEET + '/gviz/tq?tqx=out:csv&gid=' + GID,
    'https://docs.google.com/spreadsheets/d/' + SHEET + '/export?format=csv&gid=' + GID
  ];
  var esc = function(t){ return (t==null?'':String(t)).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;'); };
  var norm = function(s){ return String(s||'').replace(/\s+/g,' ').trim().toUpperCase(); };
  var num = function(v){ var n = parseFloat(String(v||'').replace(/[^\d.,-]/g,'').replace(/\./g,'').replace(',','.')); return isNaN(n) ? 0 : n; };
  var DATA = null, LOADING = false, ERR = '';
  var S = { q:'', sort:null, dir:1, region:'SUMBAGUT', branch:'', status:'', jenis:'', col:{} };
  var COLS = [
    {k:'branch', h:'Branch', g:'BRANCH FMC', sel:1},
    {k:'sto', h:'STO', g:'STO'},
    {k:'id', h:'ID IHLD', g:'ID-IHLD', cls:'mono'},
    {k:'nama', h:'Nama LoP', g:'NAMA LOP', cls:'name'},
    {k:'jenis', h:'Jenis Program', g:'JENIS PROGRAM', sel:1},
    {k:'prio', h:'Prio', g:'PRIO / NON TSEL', sel:1},
    {k:'odp', h:'ODP', g:'ODP PLAN', num:1},
    {k:'port', h:'Port', g:'PORT PLAN', num:1},
    {k:'status', h:'Status', g:'STATUS', sel:1},
    {k:'sub', h:'Sub Status', g:'SUB STATUS KONS', sel:1},
    {k:'komit', h:'Komitmen GL', g:'KOMITMEN GOLIVE'},
    {k:'kendala', h:'Kendala GL', g:'KENDALA GOLIVE'},
    {k:'detail', h:'Detail Status', g:'DETAIL STATUS', cls:'detail'}
  ];

  function parse(text){
    var d = Papa.parse(text, {header:false, skipEmptyLines:true}).data;
    var hi = d.findIndex(function(r){ return r.some(function(c){ return norm(c) === 'ID-IHLD'; }); });
    if(hi < 0) throw new Error('Header ID-IHLD tidak ditemukan');
    var map = {}; d[hi].forEach(function(h, i){ var k = norm(h); if(!(k in map)) map[k] = i; });
    var out = [];
    d.slice(hi + 1).forEach(function(r){
      var o = {}; COLS.forEach(function(c){ var i = map[c.g]; o[c.k] = i === undefined ? '' : String(r[i] || '').trim(); });
      o.region = (map['REGION FMC'] !== undefined ? String(r[map['REGION FMC']] || '').trim() : '').toUpperCase();
      o.orderStatus = map['STATUS ORDER'] !== undefined ? String(r[map['STATUS ORDER']] || '').trim() : '';
      if(!/^\d{5,}$/.test(o.id)) return;   // hanya baris LoP (ID angka)
      out.push(o);
    });
    return out;
  }
  function load(force){
    if(LOADING || (DATA && !force)) return Promise.resolve();
    LOADING = true; ERR = ''; render();
    return (async function(){
      var last = '';
      for(var i = 0; i < URLS.length; i++){
        try{
          var res = await universalFetch(URLS[i], {cache:'no-store'});
          if(!res.ok) throw new Error('HTTP ' + res.status);
          DATA = parse(await res.text()); LOADING = false; render(); return;
        }catch(e){ last = e.message; }
      }
      LOADING = false; ERR = last || 'gagal memuat'; render();
    })();
  }
  function uniq(arr){ return Array.from(new Set(arr.filter(Boolean))).sort(function(a,b){ return a.localeCompare(b,'id',{numeric:true}); }); }
  function base(){ return (DATA || []).filter(function(r){ return !S.region || r.region === S.region; }); }
  function filtered(){
    var q = S.q.toLowerCase();
    return base().filter(function(r){
      if(S.branch && r.branch !== S.branch) return false;
      if(S.status && r.status !== S.status) return false;
      if(S.jenis && r.jenis !== S.jenis) return false;
      if(q && COLS.map(function(c){ return r[c.k]; }).join(' ').toLowerCase().indexOf(q) < 0) return false;
      for(var i = 0; i < COLS.length; i++){ var c = COLS[i], f = S.col[c.k]; if(!f) continue;
        var v = r[c.k]; if(c.sel){ if((v || '(kosong)') !== f) return false; } else if(String(v).toLowerCase().indexOf(String(f).toLowerCase()) < 0) return false; }
      return true;
    });
  }
  function sel(id, label, vals, cur){
    return '<select id="'+id+'" class="period-select" title="'+label+'"><option value="">'+label+': Semua</option>' + vals.map(function(v){ return '<option value="'+esc(v)+'"'+(v===cur?' selected':'')+'>'+esc(v)+'</option>'; }).join('') + '</select>';
  }
  function csv(rows){
    var q = function(v){ return '"' + String(v==null?'':v).replace(/"/g,'""') + '"'; };
    var t = [COLS.map(function(c){ return q(c.h); }).join(',')].concat(rows.map(function(r){ return COLS.map(function(c){ return q(r[c.k]); }).join(','); })).join('\n');
    var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['﻿' + t], {type:'text/csv;charset=utf-8'})); a.download = 'LoP_PT3_MAI.csv'; a.click();
  }
  function render(){
    var host = document.getElementById('maiHost'); if(!host) return;
    var focusId = document.activeElement && document.activeElement.id, pos = document.activeElement && document.activeElement.selectionStart;
    if(LOADING && !DATA){ host.innerHTML = '<div class="state-msg"><p>Memuat data MAI…</p></div>'; return; }
    if(ERR && !DATA){ host.innerHTML = '<div class="state-msg"><p>⚠ Gagal memuat data MAI: '+esc(ERR)+'</p><p style="font-size:12px;">Pastikan sheet dibagikan "Siapa saja yang memiliki link: Pelihat".</p><button type="button" class="download-btn" id="maiRetry">Coba lagi</button></div>'; var rb = document.getElementById('maiRetry'); if(rb) rb.onclick = function(){ load(true); }; return; }
    var b = base(), data = filtered();
    if(S.sort){ var c = COLS.filter(function(x){ return x.k === S.sort; })[0];
      data.sort(function(a,b2){ var x = a[c.k], y = b2[c.k]; return (c.num ? num(x) - num(y) : String(x).localeCompare(String(y),'id',{numeric:true})) * S.dir; }); }
    var drop = function(r){ return /^0/.test(r.status); }, gl = function(r){ return /^6/.test(r.status); };
    var porTot = b.reduce(function(a,r){ return a + num(r.port); }, 0);
    var kpi = function(l, v, col){ return '<div class="kpi"><div class="accent" style="background:'+col+'"></div><p class="kpi-label">'+l+'</p><p class="kpi-value">'+v+'</p></div>'; };
    var perSt = {}; b.forEach(function(r){ var k = r.status || '(kosong)'; perSt[k] = (perSt[k] || 0) + 1; });
    var stChips = Object.keys(perSt).sort().map(function(k){ return '<button type="button" class="wo-btn mai-st'+(S.status===k?' on':'')+'" data-st="'+esc(k)+'" style="margin:2px;">'+esc(k)+' <b>'+perSt[k]+'</b></button>'; }).join('');
    var head = '<tr>' + COLS.map(function(c){ return '<th data-k="'+c.k+'" style="cursor:pointer;white-space:nowrap;">'+c.h+' <span style="opacity:.5">'+(S.sort===c.k?(S.dir>0?'▲':'▼'):'⇅')+'</span></th>'; }).join('') + '</tr><tr>' + COLS.map(function(c){
      if(c.sel){ var vals = uniq(b.map(function(r){ return r[c.k] || '(kosong)'; })); return '<th><select data-f="'+c.k+'" style="width:100%;min-width:70px;font-size:11px;"><option value="">Semua</option>'+vals.map(function(v){ return '<option'+(S.col[c.k]===v?' selected':'')+'>'+esc(v)+'</option>'; }).join('')+'</select></th>'; }
      return '<th><input data-f="'+c.k+'" value="'+esc(S.col[c.k]||'')+'" placeholder="filter" style="width:100%;min-width:55px;font-size:11px;box-sizing:border-box;"></th>'; }).join('') + '</tr>';
    var body = data.slice(0, 500).map(function(r){
      return '<tr>' + COLS.map(function(c){
        var v = r[c.k] || '—';
        if(c.k === 'detail') return '<td style="text-align:left;min-width:320px;max-width:480px;"><div style="max-height:4.6em;overflow:hidden;white-space:pre-line;font-size:11px;" title="'+esc(r.detail)+'">'+esc(v)+'</div></td>';
        return '<td'+(c.k==='nama' ? ' style="text-align:left;min-width:200px;"' : '')+'>'+esc(v)+'</td>'; }).join('') + '</tr>';
    }).join('') || '<tr><td colspan="'+COLS.length+'" style="text-align:center;padding:30px;">Tidak ada data yang cocok.</td></tr>';
    host.innerHTML =
      '<div class="section" style="margin-top:0;"><div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px;">' +
      '<div><p class="section-title" style="margin-bottom:2px;">PT3 — MAI</p><p class="section-desc" style="margin:0;">LoP PT3 mitra MAI (sheet 2026 LoP PT3 MITRA MAI, tab DETAIL LOP).</p></div>' +
      '<div style="display:flex;gap:8px;flex-wrap:wrap;"><button type="button" class="download-btn" id="maiReload" style="margin-top:0;">↻ Muat ulang</button>' +
      '<a class="download-btn" href="https://docs.google.com/spreadsheets/d/'+SHEET+'/edit?gid='+GID+'" target="_blank" rel="noopener" style="margin-top:0;text-decoration:none;">📄 Buka Sheet</a>' +
      '<button type="button" class="download-btn" id="maiCsv" style="margin-top:0;">📥 Download CSV</button></div></div>' +
      '<div class="kpi-row">' + kpi('Total LoP', b.length, '#0a2342') + kpi('Total Port Plan', porTot.toLocaleString('id-ID'), '#2E7DD1') + kpi('Finish Instalasi / GL', b.filter(gl).length, '#2e9e5b') + kpi('Drop', b.filter(drop).length, '#c0392b') + '</div>' +
      '<div style="margin:6px 0 10px;">' + stChips + '</div>' +
      '<div class="filters" style="gap:8px;flex-wrap:wrap;">' +
      sel('maiRegion','Region', uniq((DATA||[]).map(function(r){ return r.region; })), S.region) +
      sel('maiBranch','Branch', uniq(b.map(function(r){ return r.branch; })), S.branch) +
      '<input type="text" id="maiSearch" placeholder="Cari ID, nama LoP, STO, status, detail…" value="'+esc(S.q)+'"><span class="count">'+data.length+' LoP'+(data.length>500?' (tampil 500 pertama, gunakan filter)':'')+'</span></div>' +
      '<div class="table-card" style="overflow-x:auto;"><table class="mbb-report-table"><thead>'+head+'</thead><tbody>'+body+'</tbody></table></div></div>';
    var $ = function(id){ return document.getElementById(id); };
    $('maiReload').onclick = function(){ load(true); };
    $('maiCsv').onclick = function(){ csv(filtered()); };
    $('maiRegion').onchange = function(){ S.region = this.value; S.branch = ''; render(); };
    $('maiBranch').onchange = function(){ S.branch = this.value; render(); };
    $('maiSearch').oninput = function(){ S.q = this.value; render(); };
    host.querySelectorAll('.mai-st').forEach(function(bt){ bt.onclick = function(){ S.status = S.status === bt.dataset.st ? '' : bt.dataset.st; render(); }; });
    host.querySelectorAll('thead th[data-k]').forEach(function(th){ th.onclick = function(){ var k = th.dataset.k; if(S.sort === k){ if(S.dir > 0) S.dir = -1; else S.sort = null; } else { S.sort = k; S.dir = 1; } render(); }; });
    host.querySelectorAll('[data-f]').forEach(function(el){
      var run = function(){ S.col[el.dataset.f] = el.value; var k = el.dataset.f, p = el.selectionStart; render(); var n = host.querySelector('[data-f="'+k+'"]'); if(n && n.tagName === 'INPUT'){ n.focus(); n.setSelectionRange(p,p); } };
      if(el.tagName === 'SELECT') el.onchange = run; else el.oninput = run; });
    if(focusId === 'maiSearch'){ var n = $('maiSearch'); n.focus(); try{ n.setSelectionRange(pos,pos); }catch(e){} }
  }
  window.maiOpen = function(){ if(!DATA) load(); else render(); };
})();
