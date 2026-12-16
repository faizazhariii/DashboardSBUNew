/* ============================================================
   QE (menu Tematik): dropdown BRT Medan / QE Lubuk Pakam / Dusem
   + halaman rekap QE Lubuk Pakam dan Dusem (data dari Apps Script Mini Web QE).
   Pakai kelas CSS bawaan dashboard (kpi, chart-card, table-card, mbb-report-table, dst).
   ============================================================ */
(function(){
  'use strict';
  var API = 'https://script.google.com/macros/s/AKfycbzwDowJ4CHMEgtlFYd45rqFAYAVj9QSRBdjXKcLqEcMdQWM4ybkSTxV5UxUEtcaagfbKQ/exec';
  var CACHE_MS = 60 * 1000;
  var cache = {};
  var charts = {};

  /* ---------- util ---------- */
  function esc(s){ return String(s == null ? '' : s).replace(/[&<>"]/g, function(c){ return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]; }); }
  function nf(n){ return new Intl.NumberFormat('id-ID').format(Math.round(n || 0)); }
  function rp(n){
    n = Number(n) || 0;
    if (n >= 1e9) return 'Rp ' + (n / 1e9).toFixed(2).replace('.', ',') + ' M';
    if (n >= 1e6) return 'Rp ' + (n / 1e6).toFixed(1).replace('.', ',') + ' jt';
    return 'Rp ' + nf(n);
  }
  function pct(v){ return Math.round((v || 0) * 100); }
  function clamp01(x){ return Math.max(0, Math.min(1, x)); }
  function $(id){ return document.getElementById(id); }
  async function api(action, extra){
    var key = action + (extra || '');
    var c = cache[key];
    if (c && Date.now() - c.t < CACHE_MS) return c.d;
    var last = null;
    for (var i = 0; i < 3; i++){
      try {
        var res = await fetch(API + '?action=' + action + (extra || '') + '&_=' + Date.now(), { cache: 'no-store' });
        var txt = await res.text();
        var d = JSON.parse(txt);
        if (!d.ok) throw new Error(d.error || 'Server menolak permintaan');
        cache[key] = { t: Date.now(), d: d };
        return d;
      } catch (e) {
        last = e;
        await new Promise(function(r){ setTimeout(r, 900 * (i + 1)); });
      }
    }
    throw last || new Error('Gagal memuat');
  }

  /* ---------- Catatan per baris (tersimpan ke Google Sheet via CatatanQeAPI.gs) ---------- */
  var NOTE_API_URL = 'https://script.google.com/macros/s/AKfycbynMZQKKWf-CqmDKoszxU79iYVlQ17oDmw5WH6qNCzSB7LNLkVhehvd2LAQ1QWL1ECJRQ/exec';   // CatatanQeAPI.gs (project Apps Script "Catatan QE")
  var NLS = { who: 'progWho' };
  var nls = function(k, v){ try { if (v === undefined) return localStorage.getItem(k) || ''; localStorage.setItem(k, v); } catch (e) { return ''; } };
  var notes = {}, notesAt = 0, notesErr = '';
  function noteUrl(){ return NOTE_API_URL; }
  async function notesLoad(force){
    if (!force && Date.now() - notesAt < CACHE_MS) return;
    var u = noteUrl(); if (!u) return;
    try {
      var res = await fetch(u + (u.indexOf('?') < 0 ? '?' : '&') + 'mod=catatan&action=catatan&_=' + Date.now(), { cache: 'no-store' });
      var d = JSON.parse(await res.text()); if (!d.ok) throw new Error(d.error || 'ditolak');
      notes = d.notes || {}; notesAt = Date.now(); notesErr = '';
    } catch (e) { notesErr = String(e && e.message || e); }
  }
  function noteKey(modul, lop, item){ return [modul, lop, item || ''].join('|'); }
  function noteTime(iso){ try { return new Date(iso).toLocaleString('id-ID', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }); } catch (e) { return ''; } }
  function noteView(key){
    var n = notes[key];
    return '<div class="qn-view"><div class="qn-t">' + (n && n.t ? esc(n.t) : '<span class="qn-empty">Belum ada catatan</span>') + '</div>' +
      (n && n.t ? '<div class="qn-m">' + esc(n.by || '') + (n.at ? ' · ' + esc(noteTime(n.at)) : '') + '</div>' : '') + '</div>' +
      '<button type="button" class="qn-b" title="Tulis / ubah catatan" aria-label="Ubah catatan"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg></button>';
  }
  function noteCell(modul, lop, item){
    var k = noteKey(modul, lop, item);
    return '<td class="qn-cell" data-k="' + esc(k) + '" data-m="' + esc(modul) + '" data-l="' + esc(lop) + '" data-i="' + esc(item || '') + '">' + noteView(k) + '</td>';
  }
  function noteEdit(td){
    var k = td.getAttribute('data-k'), cur = (notes[k] && notes[k].t) || '';
    td.innerHTML =
      '<textarea class="qn-ta" rows="3" maxlength="2000" placeholder="Tulis catatan…">' + esc(cur) + '</textarea>' +
      '<input class="qn-in qn-who" placeholder="Nama pengupdate" value="' + esc(nls(NLS.who)) + '">' +
      '<div class="qn-act"><button type="button" class="qn-save">Simpan</button><button type="button" class="qn-cancel">Batal</button><span class="qn-st"></span></div>';
    var ta = td.querySelector('.qn-ta'); if (ta) ta.focus();
  }
  async function noteSave(td){
    var st = td.querySelector('.qn-st'), setS = function(t, bad){ st.textContent = t; st.style.color = bad ? '#c8102e' : '#167A4B'; };
    var u = noteUrl();
    var who = td.querySelector('.qn-who').value.trim(); if (!who){ setS('Isi nama dulu', true); return; }
    nls(NLS.who, who);
    var k = td.getAttribute('data-k'), teks = td.querySelector('.qn-ta').value.trim();
    td.querySelectorAll('button').forEach(function(b){ b.disabled = true; }); setS('Menyimpan…');
    try {
      var res = await fetch(u, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ mod: 'catatan', action: 'catatan_put', key: k, modul: td.getAttribute('data-m'), lop: td.getAttribute('data-l'), item: td.getAttribute('data-i'), teks: teks, oleh: who }) });
      var d = JSON.parse(await res.text()); if (!d.ok) throw new Error(d.error || 'ditolak');
      notes[k] = { t: teks, by: who, at: d.at || new Date().toISOString() }; notesAt = Date.now();
      td.innerHTML = noteView(k);
    } catch (e) {
      td.querySelectorAll('button').forEach(function(b){ b.disabled = false; });
      setS('Gagal: ' + String(e && e.message || e).slice(0, 80), true);
    }
  }
  document.addEventListener('click', function(ev){
    var t = ev.target; if (!t || !t.closest) return;
    var td = t.closest('.qn-cell'); if (!td) return;
    ev.stopPropagation();
    if (t.closest('.qn-b')) noteEdit(td);
    else if (t.closest('.qn-cancel')) td.innerHTML = noteView(td.getAttribute('data-k'));
    else if (t.closest('.qn-save')) noteSave(td);
  }, true);
  (function(){
    var st = document.createElement('style');
    st.textContent = '.qn-cell{min-width:230px;max-width:340px;position:relative;vertical-align:top;text-align:left!important;padding-right:34px!important;}' +
      '.qn-t{font-size:12px;line-height:1.45;white-space:pre-wrap;word-break:break-word;color:var(--text,#1c2b3a);}.qn-empty{color:var(--text-dim,#8a97a8);font-style:italic;}' +
      '.qn-m{font-size:10.5px;color:var(--text-dim,#8a97a8);margin-top:3px;}' +
      '.qn-b{display:flex;align-items:center;justify-content:center;padding:0;position:absolute;top:6px;right:6px;border:1px solid var(--line,#dde4ee);background:#fff;border-radius:6px;width:24px;height:24px;cursor:pointer;font-size:13px;line-height:1;color:#16406F;}.qn-b:hover{background:#eef3fa;}' +
      '.qn-ta,.qn-in{width:100%;box-sizing:border-box;border:1px solid var(--line,#cfd8e5);border-radius:6px;padding:6px 8px;font:inherit;font-size:12px;margin-bottom:5px;}' +
      '.qn-act{display:flex;gap:6px;align-items:center;flex-wrap:wrap;}.qn-act button{border:0;border-radius:6px;padding:5px 12px;font-size:12px;font-weight:600;cursor:pointer;}' +
      '.qn-save{background:#16406F;color:#fff;}.qn-cancel{background:#e8eef6;color:#16406F;}.qn-st{font-size:11px;}' +
      '.ds-pill{display:inline-block;padding:3px 9px;border-radius:999px;font-size:11.5px;font-weight:700;white-space:nowrap;}' +
      '.ds-lop{font-weight:600;line-height:1.35;}.ds-sub{font-size:11px;color:var(--text-dim,#8a97a8);font-weight:400;}' +
      '.ds-tbl td,.ds-tbl th{vertical-align:top;}.ds-tbl td.l,.ds-tbl th.l{text-align:left;}' +
      '.ds-tbl{font-size:13px;}.ds-tbl td{padding:9px 10px!important;}.ds-tbl thead th{position:sticky;top:0;z-index:2;}.ds-tbl tbody tr.ds-row:nth-child(4n+1){background:rgba(22,64,111,.025);}.ds-tbl tbody tr.ds-row:hover{background:rgba(22,64,111,.07);}' +
      '.ds-board{display:grid;grid-template-columns:repeat(auto-fit,minmax(250px,1fr));gap:12px;margin-top:6px;}' +
      '.ds-col{background:#fff;border:1px solid var(--line,#dde4ee);border-top:4px solid var(--c,#999);border-radius:10px;padding:11px 13px 8px;min-width:0;}' +
      '.ds-col h4{margin:0 0 7px;font-size:12.5px;letter-spacing:.04em;display:flex;justify-content:space-between;align-items:center;color:var(--c);}.ds-col h4 span{background:var(--c);color:#fff;border-radius:999px;padding:1px 9px;font-size:12px;}' +
      '.ds-it{padding:7px 0;border-top:1px solid var(--line,#e6ebf2);font-size:13px;line-height:1.35;}.ds-it:first-of-type{border-top:0;}.ds-it b{font-weight:650;}.ds-it small{display:block;color:var(--text-dim,#7a8798);font-size:11.5px;margin-top:2px;}.ds-empty{color:var(--text-dim,#8a97a8);font-size:12px;padding:6px 0;}' +
      '.ds-rep{margin-top:10px;background:#fff;border:1px solid var(--line,#dde4ee);border-radius:10px;padding:12px 14px;}.ds-rep pre{margin:8px 0 0;white-space:pre-wrap;font:13px/1.55 ui-monospace,Consolas,monospace;background:#f6f8fb;border-radius:8px;padding:12px 14px;max-height:420px;overflow:auto;}' +
      '.ds-bar{display:flex;gap:10px;align-items:center;flex-wrap:wrap;font-size:12.5px;}.ds-bar label{display:flex;gap:5px;align-items:center;cursor:pointer;}.ds-bar button{border:0;border-radius:7px;background:#16406F;color:#fff;font-weight:600;font-size:12.5px;padding:6px 14px;cursor:pointer;}';
    document.head.appendChild(st);
  })();

  function kpiHtml(list){
    return list.map(function(k){
      return '<div class="kpi"><div class="accent" style="background:' + k[2] + '"></div><p class="kpi-label">' + esc(k[0]) + '</p>' +
        '<p class="kpi-value" style="' + (String(k[1]).length > 9 ? 'font-size:18px;' : '') + '">' + k[1] + '</p>' +
        (k[3] ? '<div class="kpi-sub">' + k[3] + '</div>' : '') + '</div>';
    }).join('');
  }
  function drawChart(id, type, labels, datasets, opts){
    if (typeof Chart === 'undefined') return;
    if (charts[id]) charts[id].destroy();
    var el = $(id); if (!el) return;
    charts[id] = new Chart(el, {
      type: type, data: { labels: labels, datasets: datasets },
      options: Object.assign({
        responsive: true, maintainAspectRatio: false,
        plugins: { legend: { position: 'bottom', labels: { boxWidth: 10, font: { size: 11 } } }, datalabels: { display: false } }
      }, opts || {})
    });
  }
  function bar(p, color){
    return '<div style="display:flex;align-items:center;gap:8px;min-width:120px;"><div style="flex:1;height:8px;border-radius:5px;background:#e3e9f1;overflow:hidden;">' +
      '<div style="height:100%;width:' + Math.min(100, p) + '%;background:' + color + ';"></div></div><b style="font-size:12px;min-width:36px;text-align:right;">' + p + '%</b></div>';
  }
  function colorFor(p){ return p >= 100 ? '#167A4B' : (p >= 50 ? '#2b6cb0' : '#d69e2e'); }
  function fmtWaktu(iso){
    try { return new Date(iso).toLocaleString('id-ID', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }); } catch (e) { return iso || ''; }
  }
  function updatesTable(list, firstColLabel){
    if (!list.length) return '<div style="padding:22px;text-align:center;color:var(--text-dim);">Belum ada update dari Mini Web.</div>';
    return '<table class="mbb-report-table"><thead><tr><th>Waktu</th><th>' + firstColLabel + '</th><th>Ringkasan</th><th>Catatan</th><th>Oleh</th></tr></thead><tbody>' +
      list.map(function(u){
        return '<tr><td style="white-space:nowrap;">' + esc(fmtWaktu(u.time)) + '</td><td class="name">' + esc(u.segmen || u.lop || '') + '</td>' +
          '<td style="min-width:240px;max-width:380px;font-size:11.5px;color:var(--text-dim);">' + esc(u.summary || '—') + '</td>' +
          '<td style="min-width:160px;max-width:260px;font-size:11.5px;color:var(--text-dim);">' + esc(u.catatan || '—') + '</td>' +
          '<td>' + esc(u.user || '—') + '</td></tr>';
      }).join('') + '</tbody></table>';
  }
  function errBox(host, e){
    host.innerHTML = '<div class="section" style="margin-top:0;"><div style="padding:14px;border:1px solid var(--red);border-radius:10px;color:var(--red);font-size:13px;">' +
      'Gagal memuat data: ' + esc(e && e.message ? e.message : e) + '. <button type="button" class="refresh-btn" style="margin-left:8px;" onclick="location.reload()">Coba lagi</button></div></div>';
  }

  /* ============================================================
     QE LUBUK PAKAM
     ============================================================ */
  var lp = { items: [], jalan: [], updates: [], loadedAt: null };

  function lpBuild(structure, timeline, updates){
    var today = new Date(); today.setHours(0, 0, 0, 0);
    var tl = {};
    (timeline.rows || []).forEach(function(r){
      (r.items || []).forEach(function(it){ tl[r.segmen + '|' + it.label] = it; });
    });
    var items = [];
    (structure.rows || []).forEach(function(r){
      (r.items || []).forEach(function(it){
        var t = tl[r.segmen + '|' + it.label] || {};
        var plan = Number(it.plan) || 0, akt = Number(it.aktual) || 0;
        var p = plan > 0 ? clamp01(akt / plan) : 0;
        var target = null;
        if (t.start && t.end){
          var s = new Date(t.start + 'T00:00:00'), e = new Date(t.end + 'T00:00:00');
          var span = (e - s) / 864e5;
          target = span <= 0 ? (today >= s ? 1 : 0) : clamp01(((today - s) / 864e5) / span);
        }
        items.push({ jalan: r.segmen, label: it.label, unit: it.unit, plan: plan, akt: akt, p: p, target: target, start: t.startDisplay || '', end: t.endDisplay || '' });
      });
    });
    var byJ = {};
    items.forEach(function(it){ (byJ[it.jalan] = byJ[it.jalan] || []).push(it); });
    var jalan = Object.keys(byJ).map(function(name){
      var its = byJ[name];
      var avg = function(a){ return a.length ? a.reduce(function(s, x){ return s + x; }, 0) / a.length : 0; };
      var prog = avg(its.map(function(i){ return i.p; }));
      var tg = its.filter(function(i){ return i.target !== null; });
      var target = tg.length ? avg(tg.map(function(i){ return i.target; })) : null;
      var done = its.filter(function(i){ return i.p >= 1; }).length;
      var status = prog >= 1 ? 'Selesai' : (target === null ? 'Berjalan' : (prog < target - 0.10 ? 'Terlambat' : 'Tepat waktu'));
      return { name: name, items: its, prog: prog, target: target, done: done, status: status };
    });
    lp.items = items; lp.jalan = jalan; lp.updates = updates || []; lp.loadedAt = new Date();
  }

  function lpHost(){
    var page = $('pageQeLp');
    if (!page.dataset.built){
      page.dataset.built = '1';
      page.innerHTML =
        '<div class="section" style="margin-top:0;">' +
          '<div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px;">' +
            '<div><p class="section-title" style="margin-bottom:2px;">QE Lubuk Pakam — Rekap Progress</p>' +
            '<p class="section-desc" style="margin:0;" id="lpSource">Memuat data…</p></div>' +
            '<div style="display:flex;gap:8px;flex-wrap:wrap;"><button type="button" class="refresh-btn" id="lpRefresh">↻ Muat ulang</button>' +
            '<button type="button" class="download-btn" id="lpDownload" style="margin-top:0;">📥 Download CSV</button></div>' +
          '</div>' +
          '<div id="lpBody"></div>' +
        '</div>';
      $('lpRefresh').onclick = function(){ cache = {}; qeLpOpen(true); };
      $('lpDownload').onclick = lpDownload;
    }
  }

  async function qeLpOpen(force){
    lpHost();
    var body = $('lpBody');
    if (force || !lp.loadedAt) body.innerHTML = '<div class="state-msg">Memuat data Lubuk Pakam…</div>';
    try {
      var r = await Promise.all([api('lpStructure'), api('lpTimeline'), api('lpUpdates', '&limit=15'), notesLoad(force)]);
      lpBuild(r[0], r[1], r[2].updates);
      lpRender();
    } catch (e) { errBox(body, e); }
  }

  function lpRender(){
    var J = lp.jalan, I = lp.items;
    var tot = I.length ? I.reduce(function(s, i){ return s + i.p; }, 0) / I.length : 0;
    var tgI = I.filter(function(i){ return i.target !== null; });
    var tgt = tgI.length ? tgI.reduce(function(s, i){ return s + i.target; }, 0) / tgI.length : null;
    var diff = tgt === null ? null : (tot - tgt) * 100;
    var done = I.filter(function(i){ return i.p >= 1; }).length;
    var notStarted = I.filter(function(i){ return i.p === 0; }).length;
    var late = J.filter(function(j){ return j.status === 'Terlambat'; }).length;
    $('lpSource').textContent = 'Sumber: Mini Web QE (sheet LUBUK PAKAM) · ' + J.length + ' jalan · ' + I.length + ' item · dimuat ' + lp.loadedAt.toLocaleString('id-ID');

    var kpis = [
      ['Progress Total', pct(tot) + '%', '#16406F'],
      ['Target Hari Ini', tgt === null ? '—' : pct(tgt) + '%', '#805ad5'],
      ['Selisih', diff === null ? '—' : (diff >= 0 ? '+' : '') + diff.toFixed(1) + ' poin', diff !== null && diff < -10 ? '#c8102e' : '#167A4B'],
      ['Jumlah Jalan', J.length, '#0a2342'],
      ['Jalan Terlambat', late, late ? '#c8102e' : '#167A4B'],
      ['Item Selesai', done + ' / ' + I.length, '#167A4B'],
      ['Item Belum Mulai', notStarted, '#d69e2e']
    ];

    var statusColor = { 'Selesai': '#167A4B', 'Tepat waktu': '#2b6cb0', 'Terlambat': '#c8102e', 'Berjalan': '#d69e2e' };
    var jalanOpts = '<option value="">Semua Jalan</option>' + J.map(function(j){ return '<option>' + esc(j.name) + '</option>'; }).join('');

    $('lpBody').innerHTML =
      '<div class="kpi-row">' + kpiHtml(kpis) + '</div>' +
      '<div style="margin-top:18px;display:grid;grid-template-columns:repeat(auto-fit,minmax(320px,1fr));gap:14px;">' +
        '<div class="chart-card"><h3>Progress vs Target per Jalan (%)</h3><div class="canvas-wrap" style="height:290px;"><canvas id="lpChartJalan"></canvas></div></div>' +
        '<div class="chart-card"><h3>Progress per Item (%)</h3><div class="canvas-wrap" style="height:290px;"><canvas id="lpChartItem"></canvas></div></div>' +
      '</div>' +
      '<p class="section-title" style="margin:22px 0 4px;font-size:15px;">Rekap per Jalan</p>' +
      '<div class="table-card" style="overflow-x:auto;"><table class="mbb-report-table"><thead><tr><th>Jalan</th><th>Progress</th><th>Target Hari Ini</th><th>Selisih</th><th>Item Selesai</th><th>Status</th></tr></thead><tbody>' +
        J.map(function(j){
          var d = j.target === null ? null : (j.prog - j.target) * 100;
          return '<tr><td class="name">' + esc(j.name) + '</td><td>' + bar(pct(j.prog), colorFor(pct(j.prog))) + '</td>' +
            '<td>' + (j.target === null ? '—' : pct(j.target) + '%') + '</td>' +
            '<td style="color:' + (d !== null && d < -10 ? '#c8102e' : 'inherit') + ';">' + (d === null ? '—' : (d >= 0 ? '+' : '') + d.toFixed(1)) + '</td>' +
            '<td>' + j.done + ' / ' + j.items.length + '</td>' +
            '<td><span style="font-weight:700;color:' + statusColor[j.status] + ';">' + j.status + '</span></td></tr>';
        }).join('') +
        '<tr class="pivot-total"><td><b>TOTAL</b></td><td>' + bar(pct(tot), colorFor(pct(tot))) + '</td><td><b>' + (tgt === null ? '—' : pct(tgt) + '%') + '</b></td><td><b>' + (diff === null ? '—' : (diff >= 0 ? '+' : '') + diff.toFixed(1)) + '</b></td><td><b>' + done + ' / ' + I.length + '</b></td><td></td></tr>' +
      '</tbody></table></div>' +
      '<p class="section-title" style="margin:22px 0 4px;font-size:15px;">Detail Item</p>' +
      '<div class="filters"><input type="text" id="lpSearch" placeholder="Cari jalan / item…"><select id="lpFJalan" class="period-select">' + jalanOpts + '</select>' +
        '<select id="lpFStatus" class="period-select"><option value="">Semua Status</option><option value="done">Selesai</option><option value="run">Berjalan</option><option value="zero">Belum mulai</option></select><span class="count" id="lpCount"></span></div>' +
      '<div class="table-card" style="overflow-x:auto;"><table class="mbb-report-table"><thead><tr><th>Jalan</th><th>Item</th><th>Satuan</th><th>Plan</th><th>Aktual</th><th>Progress</th><th>Mulai</th><th>Selesai</th><th>Target</th><th>Catatan</th></tr></thead><tbody id="lpItemBody"></tbody></table></div>' +
      '<p class="section-title" style="margin:22px 0 4px;font-size:15px;">Update Terakhir dari Mini Web</p>' +
      '<div class="table-card" style="overflow-x:auto;">' + updatesTable(lp.updates, 'Jalan') + '</div>';

    drawChart('lpChartJalan', 'bar', J.map(function(j){ return j.name; }), [
      { label: 'Progress', data: J.map(function(j){ return pct(j.prog); }), backgroundColor: '#16406F' },
      { label: 'Target', data: J.map(function(j){ return j.target === null ? null : pct(j.target); }), backgroundColor: '#c8102e' }
    ], { indexAxis: 'y', scales: { x: { beginAtZero: true, max: 100 } } });
    var labels = []; lp.items.forEach(function(i){ if (labels.indexOf(i.label) < 0) labels.push(i.label); });
    var perItem = labels.map(function(l){
      var a = lp.items.filter(function(i){ return i.label === l; });
      return pct(a.reduce(function(s, i){ return s + i.p; }, 0) / a.length);
    });
    drawChart('lpChartItem', 'bar', labels, [{ label: 'Progress (%)', data: perItem, backgroundColor: perItem.map(colorFor) }],
      { indexAxis: 'y', plugins: { legend: { display: false }, datalabels: { display: false } }, scales: { x: { beginAtZero: true, max: 100 } } });

    ['lpSearch', 'lpFJalan', 'lpFStatus'].forEach(function(id){ $(id).oninput = $(id).onchange = lpRenderItems; });
    lpRenderItems();
  }

  function lpFiltered(){
    var q = $('lpSearch').value.trim().toLowerCase(), j = $('lpFJalan').value, s = $('lpFStatus').value;
    return lp.items.filter(function(i){
      if (j && i.jalan !== j) return false;
      if (s === 'done' && i.p < 1) return false;
      if (s === 'zero' && i.p !== 0) return false;
      if (s === 'run' && !(i.p > 0 && i.p < 1)) return false;
      return !q || (i.jalan + ' ' + i.label).toLowerCase().indexOf(q) >= 0;
    });
  }
  function lpRenderItems(){
    var rows = lpFiltered();
    $('lpCount').textContent = rows.length + ' item';
    $('lpItemBody').innerHTML = rows.map(function(i){
      var p = pct(i.p);
      return '<tr><td class="name">' + esc(i.jalan) + '</td><td>' + esc(i.label) + '</td><td>' + esc(i.unit) + '</td><td>' + nf(i.plan) + '</td><td>' + nf(i.akt) + '</td>' +
        '<td>' + bar(p, colorFor(p)) + '</td><td>' + esc(i.start || '—') + '</td><td>' + esc(i.end || '—') + '</td><td>' + (i.target === null ? '—' : pct(i.target) + '%') + '</td>' + noteCell('LP', i.jalan, i.label) + '</tr>';
    }).join('') || '<tr><td colspan="10" style="text-align:center;padding:30px;">Tidak ada data yang cocok.</td></tr>';
  }
  function lpDownload(){
    var q = function(v){ return '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"'; };
    var csv = [['Jalan', 'Item', 'Satuan', 'Plan', 'Aktual', 'Progress %', 'Mulai', 'Selesai', 'Target %'].map(q).join(',')].concat(lpFiltered().map(function(i){
      return [i.jalan, i.label, i.unit, i.plan, i.akt, pct(i.p), i.start, i.end, i.target === null ? '' : pct(i.target)].map(q).join(',');
    })).join('\n');
    var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv' })); a.download = 'QE_Lubuk_Pakam.csv'; a.click();
  }

  /* ============================================================
     QE BRT
     ============================================================ */
  function segName(r){ return (r.namaLop ? r.namaLop + " — " : "") + r.segmen; }
  var brt = { items: [], jalan: [], updates: [], loadedAt: null };

  function brtBuild(structure, timeline, updates){
    var today = new Date(); today.setHours(0, 0, 0, 0);
    var tl = {};
    (timeline.rows || []).forEach(function(r){
      (r.items || []).forEach(function(it){ tl[segName(r) + '|' + it.label] = it; });
    });
    var items = [];
    (structure.rows || []).forEach(function(r){
      (r.items || []).forEach(function(it){
        var t = tl[segName(r) + '|' + it.label] || {};
        var plan = Number(it.plan) || 0, akt = Number(it.aktual) || 0;
        var p = plan > 0 ? clamp01(akt / plan) : 0;
        var target = null;
        if (t.start && t.end){
          var s = new Date(t.start + 'T00:00:00'), e = new Date(t.end + 'T00:00:00');
          var span = (e - s) / 864e5;
          target = span <= 0 ? (today >= s ? 1 : 0) : clamp01(((today - s) / 864e5) / span);
        }
        items.push({ jalan: segName(r), label: it.label, unit: it.unit, plan: plan, akt: akt, p: p, target: target, start: t.startDisplay || '', end: t.endDisplay || '' });
      });
    });
    var byJ = {};
    items.forEach(function(it){ (byJ[it.jalan] = byJ[it.jalan] || []).push(it); });
    var jalan = Object.keys(byJ).map(function(name){
      var its = byJ[name];
      var avg = function(a){ return a.length ? a.reduce(function(s, x){ return s + x; }, 0) / a.length : 0; };
      var prog = avg(its.map(function(i){ return i.p; }));
      var tg = its.filter(function(i){ return i.target !== null; });
      var target = tg.length ? avg(tg.map(function(i){ return i.target; })) : null;
      var done = its.filter(function(i){ return i.p >= 1; }).length;
      var status = prog >= 1 ? 'Selesai' : (target === null ? 'Berjalan' : (prog < target - 0.10 ? 'Terlambat' : 'Tepat waktu'));
      return { name: name, items: its, prog: prog, target: target, done: done, status: status };
    });
    brt.items = items; brt.jalan = jalan; brt.updates = updates || []; brt.loadedAt = new Date();
  }

  function brtHost(){
    var page = $('pageBrtRecap');
    if (!page.dataset.built){
      page.dataset.built = '1';
      page.innerHTML =
        '<div class="section" style="margin-top:0;">' +
          '<div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px;">' +
            '<div><p class="section-title" style="margin-bottom:2px;">QE BRT Medan — Rekap Progress</p>' +
            '<p class="section-desc" style="margin:0;" id="brtSource">Memuat data…</p></div>' +
            '<div style="display:flex;gap:8px;flex-wrap:wrap;"><button type="button" class="refresh-btn" id="brtRefresh">↻ Muat ulang</button>' +
            '<button type="button" class="download-btn" id="brtDownload" style="margin-top:0;">📥 Download CSV</button></div>' +
          '</div>' +
          '<div id="brtBody"></div>' +
        '</div>';
      $('brtRefresh').onclick = function(){ cache = {}; qeBrtOpen(true); };
      $('brtDownload').onclick = brtDownload;
    }
  }

  async function qeBrtOpen(force){
    brtHost();
    var body = $('brtBody');
    if (force || !brt.loadedAt) body.innerHTML = '<div class="state-msg">Memuat data BRT Medan…</div>';
    try {
      var r = await Promise.all([api('brtStructure'), api('brtTimeline'), api('brtUpdates', '&limit=15'), notesLoad(force)]);
      brtBuild(r[0], r[1], r[2].updates);
      brtRender();
    } catch (e) { errBox(body, e); }
  }

  function brtRender(){
    var J = brt.jalan, I = brt.items;
    var tot = I.length ? I.reduce(function(s, i){ return s + i.p; }, 0) / I.length : 0;
    var tgI = I.filter(function(i){ return i.target !== null; });
    var tgt = tgI.length ? tgI.reduce(function(s, i){ return s + i.target; }, 0) / tgI.length : null;
    var diff = tgt === null ? null : (tot - tgt) * 100;
    var done = I.filter(function(i){ return i.p >= 1; }).length;
    var notStarted = I.filter(function(i){ return i.p === 0; }).length;
    var late = J.filter(function(j){ return j.status === 'Terlambat'; }).length;
    $('brtSource').textContent = 'Sumber: Mini Web QE (sheet BRT) · ' + J.length + ' segmen · ' + I.length + ' item · dimuat ' + brt.loadedAt.toLocaleString('id-ID');

    var kpis = [
      ['Progress Total', pct(tot) + '%', '#16406F'],
      ['Target Hari Ini', tgt === null ? '—' : pct(tgt) + '%', '#805ad5'],
      ['Selisih', diff === null ? '—' : (diff >= 0 ? '+' : '') + diff.toFixed(1) + ' poin', diff !== null && diff < -10 ? '#c8102e' : '#167A4B'],
      ['Jumlah Segmen', J.length, '#0a2342'],
      ['Segmen Terlambat', late, late ? '#c8102e' : '#167A4B'],
      ['Item Selesai', done + ' / ' + I.length, '#167A4B'],
      ['Item Belum Mulai', notStarted, '#d69e2e']
    ];

    var statusColor = { 'Selesai': '#167A4B', 'Tepat waktu': '#2b6cb0', 'Terlambat': '#c8102e', 'Berjalan': '#d69e2e' };
    var jalanOpts = '<option value="">Semua Segmen</option>' + J.map(function(j){ return '<option>' + esc(j.name) + '</option>'; }).join('');

    $('brtBody').innerHTML =
      '<div class="kpi-row">' + kpiHtml(kpis) + '</div>' +
      '<div style="margin-top:18px;display:grid;grid-template-columns:repeat(auto-fit,minmax(320px,1fr));gap:14px;">' +
        '<div class="chart-card"><h3>Progress vs Target per Segmen (%)</h3><div class="canvas-wrap" style="height:290px;"><canvas id="brtChartJalan"></canvas></div></div>' +
        '<div class="chart-card"><h3>Progress per Item (%)</h3><div class="canvas-wrap" style="height:290px;"><canvas id="brtChartItem"></canvas></div></div>' +
      '</div>' +
      '<p class="section-title" style="margin:22px 0 4px;font-size:15px;">Rekap per Segmen</p>' +
      '<div class="table-card" style="overflow-x:auto;"><table class="mbb-report-table"><thead><tr><th>Segmen</th><th>Progress</th><th>Target Hari Ini</th><th>Selisih</th><th>Item Selesai</th><th>Status</th></tr></thead><tbody>' +
        J.map(function(j){
          var d = j.target === null ? null : (j.prog - j.target) * 100;
          return '<tr><td class="name">' + esc(j.name) + '</td><td>' + bar(pct(j.prog), colorFor(pct(j.prog))) + '</td>' +
            '<td>' + (j.target === null ? '—' : pct(j.target) + '%') + '</td>' +
            '<td style="color:' + (d !== null && d < -10 ? '#c8102e' : 'inherit') + ';">' + (d === null ? '—' : (d >= 0 ? '+' : '') + d.toFixed(1)) + '</td>' +
            '<td>' + j.done + ' / ' + j.items.length + '</td>' +
            '<td><span style="font-weight:700;color:' + statusColor[j.status] + ';">' + j.status + '</span></td></tr>';
        }).join('') +
        '<tr class="pivot-total"><td><b>TOTAL</b></td><td>' + bar(pct(tot), colorFor(pct(tot))) + '</td><td><b>' + (tgt === null ? '—' : pct(tgt) + '%') + '</b></td><td><b>' + (diff === null ? '—' : (diff >= 0 ? '+' : '') + diff.toFixed(1)) + '</b></td><td><b>' + done + ' / ' + I.length + '</b></td><td></td></tr>' +
      '</tbody></table></div>' +
      '<p class="section-title" style="margin:22px 0 4px;font-size:15px;">Detail Item</p>' +
      '<div class="filters"><input type="text" id="brtSearch" placeholder="Cari segmen / item…"><select id="brtFJalan" class="period-select">' + jalanOpts + '</select>' +
        '<select id="brtFStatus" class="period-select"><option value="">Semua Status</option><option value="done">Selesai</option><option value="run">Berjalan</option><option value="zero">Belum mulai</option></select><span class="count" id="brtCount"></span></div>' +
      '<div class="table-card" style="overflow-x:auto;"><table class="mbb-report-table"><thead><tr><th>Segmen</th><th>Item</th><th>Satuan</th><th>Plan</th><th>Aktual</th><th>Progress</th><th>Mulai</th><th>Selesai</th><th>Target</th><th>Catatan</th></tr></thead><tbody id="brtItemBody"></tbody></table></div>' +
      '<p class="section-title" style="margin:22px 0 4px;font-size:15px;">Update Terakhir dari Mini Web</p>' +
      '<div class="table-card" style="overflow-x:auto;">' + updatesTable(brt.updates, 'Segmen') + '</div>';

    drawChart('brtChartJalan', 'bar', J.map(function(j){ return j.name; }), [
      { label: 'Progress', data: J.map(function(j){ return pct(j.prog); }), backgroundColor: '#16406F' },
      { label: 'Target', data: J.map(function(j){ return j.target === null ? null : pct(j.target); }), backgroundColor: '#c8102e' }
    ], { indexAxis: 'y', scales: { x: { beginAtZero: true, max: 100 } } });
    var labels = []; brt.items.forEach(function(i){ if (labels.indexOf(i.label) < 0) labels.push(i.label); });
    var perItem = labels.map(function(l){
      var a = brt.items.filter(function(i){ return i.label === l; });
      return pct(a.reduce(function(s, i){ return s + i.p; }, 0) / a.length);
    });
    drawChart('brtChartItem', 'bar', labels, [{ label: 'Progress (%)', data: perItem, backgroundColor: perItem.map(colorFor) }],
      { indexAxis: 'y', plugins: { legend: { display: false }, datalabels: { display: false } }, scales: { x: { beginAtZero: true, max: 100 } } });

    ['brtSearch', 'brtFJalan', 'brtFStatus'].forEach(function(id){ $(id).oninput = $(id).onchange = brtRenderItems; });
    brtRenderItems();
  }

  function brtFiltered(){
    var q = $('brtSearch').value.trim().toLowerCase(), j = $('brtFJalan').value, s = $('brtFStatus').value;
    return brt.items.filter(function(i){
      if (j && i.jalan !== j) return false;
      if (s === 'done' && i.p < 1) return false;
      if (s === 'zero' && i.p !== 0) return false;
      if (s === 'run' && !(i.p > 0 && i.p < 1)) return false;
      return !q || (i.jalan + ' ' + i.label).toLowerCase().indexOf(q) >= 0;
    });
  }
  function brtRenderItems(){
    var rows = brtFiltered();
    $('brtCount').textContent = rows.length + ' item';
    $('brtItemBody').innerHTML = rows.map(function(i){
      var p = pct(i.p);
      return '<tr><td class="name">' + esc(i.jalan) + '</td><td>' + esc(i.label) + '</td><td>' + esc(i.unit) + '</td><td>' + nf(i.plan) + '</td><td>' + nf(i.akt) + '</td>' +
        '<td>' + bar(p, colorFor(p)) + '</td><td>' + esc(i.start || '—') + '</td><td>' + esc(i.end || '—') + '</td><td>' + (i.target === null ? '—' : pct(i.target) + '%') + '</td>' + noteCell('BRT', i.jalan, i.label) + '</tr>';
    }).join('') || '<tr><td colspan="10" style="text-align:center;padding:30px;">Tidak ada data yang cocok.</td></tr>';
  }
  function brtDownload(){
    var q = function(v){ return '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"'; };
    var csv = [['Segmen', 'Item', 'Satuan', 'Plan', 'Aktual', 'Progress %', 'Mulai', 'Selesai', 'Target %'].map(q).join(',')].concat(brtFiltered().map(function(i){
      return [i.jalan, i.label, i.unit, i.plan, i.akt, pct(i.p), i.start, i.end, i.target === null ? '' : pct(i.target)].map(q).join(',');
    })).join('\n');
    var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv' })); a.download = 'QE_BRT_Medan.csv'; a.click();
  }
  /* ============================================================
     DUSEM
     ============================================================ */
  var ds = { lops: [], updates: [], loadedAt: null };
  var dsOpen = {};


  /* ---------- Sumber data Dusem: sheet "DUSEM" di spreadsheet QE (gid 669550214), dibaca langsung sebagai CSV ---------- */
  var DS_SHEET = '1dJxjgK-Y57g4Qii-M3SDgVXmWBVjNLvKjNQaiaUbDkc', DS_GID = '669550214';
  function dsNum(x){ var n = Number(String(x == null ? '' : x).replace(/\./g, '').replace(',', '.')); return isFinite(n) ? n : 0; }
  function dsUnit(d){ return /^(KABEL|KU|AC-OF|DC-OF|DD-|BKR|RGL|HDPE)/i.test(d) ? 'm' : (/TIANG|^PU-S|^PT-TT|^PC-TT|^PB-TT/i.test(d) ? 'btg' : 'unit'); }
  function dsItems(text){
    var out = [];
    String(text || '').split(/\r?\n/).forEach(function(raw){
      var t = raw.replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}️]/gu, '').trim(), m;
      if ((m = t.match(/^([^:|]+?)\s*:\s*\|\s*([\d.,]+)\s*\|\s*([\d.,]+)\s*\|\s*([\d.,]+)\s*\|/))) out.push({ des: m[1], plan: dsNum(m[2]), akt: dsNum(m[4]), hi: dsNum(m[3]) });         /* tabel: Designator | Volume | Selesai HI | Total Selesai | Sisa */
      else if ((m = t.match(/^([^:|]+?)\s*:\s*([\d.,]+)\s*\/\s*([\d.,]+)\s*\/+\s*[\d.,]*\s*%?/))) out.push({ des: m[1], plan: dsNum(m[2]), akt: dsNum(m[3]) });   /* "KABEL 48 : plan/aktual/%" */
    });
    return out.filter(function(i){ return i.plan > 0 && !/^DESIGNATOR$/i.test(i.des.trim()); }).map(function(i){
      var d = i.des.replace(/^TAING/i, 'TIANG').replace(/^KU\s+/i, 'KABEL ').replace(/\s+/g, ' ').trim().toUpperCase();
      return { des: d, unit: dsUnit(d), plan: i.plan, aktual: i.akt, hi: i.hi || 0 };
    });
  }
  function dsParse(rows){
    var h = rows[0].map(function(x){ return String(x).trim().toLowerCase(); });
    var c = function(n){ return h.indexOf(n); }, ix = { no: c('no.'), nama: c('nama lop'), sub: c('subkon'), sto: c('sto'), st: c('status'), alpro: c('alpro'), sp: c('status pekerjaan alpro'), det: c('detail pekerjaan'), co: c('co'), ket: c('ket') };
    if (ix.nama < 0 || ix.alpro < 0 || ix.det < 0) throw new Error('Kolom sheet DUSEM tidak sesuai (butuh: Nama LOP, Alpro, Detail Pekerjaan)');
    var g = function(r, k){ return ix[k] >= 0 ? String(r[ix[k]] == null ? '' : r[ix[k]]).trim() : ''; };
    var lops = [], cur = null;
    rows.slice(1).forEach(function(r, i){
      if (g(r, 'nama')){ cur = { row: i + 2, no: g(r, 'no'), nama: g(r, 'nama'), subkon: g(r, 'sub'), sto: g(r, 'sto'), status: g(r, 'st'), alpros: [], items: [], detail: '', terakhir: '', nilai: 0 }; lops.push(cur); }
      if (!cur) return;
      if (!cur.status && g(r, 'st')) cur.status = g(r, 'st');
      var alpro = g(r, 'alpro').replace(/^\*\s*/, '').split(/\r?\n/).map(function(x){ return x.trim(); }).filter(Boolean).join(' · ');
      if (!alpro && !g(r, 'det') && !g(r, 'ket')) return;
      var its = [];
      dsItems(g(r, 'det')).forEach(function(it){ var y = its.filter(function(z){ return z.des === it.des; })[0]; if (y){ y.plan += it.plan; y.aktual += it.aktual; y.hi += it.hi; } else its.push(it); });  /* kode yang sama 2x dalam 1 alpro dijumlah */
      var ap = { nama: alpro || '(alpro)', lines: g(r, 'alpro').replace(/^\*\s*/, '').split(/\r?\n/).map(function(x){ return x.trim(); }).filter(Boolean), stat: g(r, 'sp'), co: g(r, 'co'), ket: g(r, 'ket'), items: its };
      cur.alpros.push(ap);
      ap.items.forEach(function(it){
        var x = cur.items.filter(function(y){ return y.des === it.des; })[0];
        if (x){ x.plan += it.plan; x.aktual += it.aktual; } else cur.items.push({ des: it.des, unit: it.unit, plan: it.plan, aktual: it.aktual });
      });
    });
    lops.forEach(function(l){
      l.detail = l.alpros.map(function(a){ return '▸ ' + a.nama + (a.stat ? ' · ' + a.stat : '') + (a.ket ? '\n' + a.ket : ''); }).join('\n');
      var a = l.alpros.filter(function(x){ return x.ket && !/^DONE\s*\S{0,3}$/i.test(x.ket.trim()); })[0] || l.alpros.filter(function(x){ return x.ket; })[0];
      l.terakhir = a ? (a.ket.split(/\r?\n/).map(function(x){ return x.trim(); }).filter(Boolean)[0] || '') : '';
    });
    return lops;
  }
  async function dsLoadSheet(){
    var url = 'https://docs.google.com/spreadsheets/d/' + DS_SHEET + '/gviz/tq?tqx=out:csv&gid=' + DS_GID + '&_=' + Date.now(), res;
    try { res = await fetch(url, { cache: 'no-store' }); } catch (e) { throw new Error('Sheet DUSEM tidak bisa dibaca (jaringan / izin berbagi)'); }
    var txt = await res.text();
    if (!res.ok || /^\s*</.test(txt)) throw new Error('Sheet DUSEM tidak bisa dibaca web. Pastikan spreadsheet QE dibagikan "Anyone with the link: Viewer".');
    var rows = Papa.parse(txt, { header: false, skipEmptyLines: true }).data;
    if (rows.length < 2) throw new Error('Sheet DUSEM kosong');
    return dsParse(rows);
  }


  /* ---------- Format laporan ringkas per tahap (siap salin) ---------- */
  var DS_BLN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
  var DS_UP = { STO: 1, OLT: 1, PRA: 1, RAP: 1, KIS: 1, SET: 1, KPI: 1, ANR: 1, ANP: 1, ODC: 1, ODP: 1, CO: 1, UTI: 1, QE: 1, FE: 1 };
  function dsShort(n){
    var t = String(n || '').replace(/^QE UTI RELOKASI\s*/i, '').replace(/\s*AKIBAT PIPA GAS\s*$/i, '').trim().toLowerCase();
    t = t.split(/\s+/).map(function(w){
      var u = w.toUpperCase(); if (DS_UP[u]) return u; if (w === 'dan') return 'dan';
      return w.charAt(0).toUpperCase() + w.slice(1);
    }).join(' ');
    return (t || String(n || '')).replace(/\bKamp\b/, 'Kampung').replace(/\bDist\b/, 'Distribusi');
  }
  function dsStage(l){
    var c = String(l.status || '').slice(0, 2);
    if (c === '08') return 'CLOSED';
    if (c === '07') return 'FINISH INSTALASI';
    if (c === '06') return 'INSTALASI';
    if (c === '05' || c === '04' || c === '03') return 'PERIZINAN';
    return dsLabel(l.status).toUpperCase();
  }
  var DS_STAGES = [['PERIZINAN', '#d69e2e'], ['INSTALASI', '#2b6cb0'], ['FINISH INSTALASI', '#0e8a7d'], ['CLOSED', '#167A4B']];
  function dsKetDates(l){   /* tanggal "[15/12]" / "(15/12)" terbaru di semua Ket alpro */
    var best = null, y = new Date().getFullYear();
    l.alpros.forEach(function(a){
      String(a.ket || '').replace(/[\[(]\s*(\d{1,2})\s*[\/.]+\s*(\d{1,2})\s*[\])]/g, function(m, d, mo){
        var dt = new Date(y, +mo - 1, +d); if (!isNaN(dt) && (!best || dt > best)) best = dt; return m;
      });
    });
    return best;
  }
  function dsFmtDate(d){ return d.getDate() + ' ' + DS_BLN[d.getMonth()] + ' ' + d.getFullYear(); }
  function dsPlanCo(l){   /* "Plan CO 16 Des 2026 00:01 WIB" dari teks Ket (ambil yang paling akhir) */
    var best = null, bestTxt = '', y = new Date().getFullYear();
    l.alpros.forEach(function(a){
      var m = String(a.ket || '').match(/PLAN\s+CO\s+(?:TANGGAL\s+)?(\d{1,2})(?:\s*-\s*(\d{1,2}))?\s*(?:\/\s*(\d{1,2})\s*\/\s*(\d{4})|([A-Za-z]{3,})\s+(\d{4})(?:\s+PKL\s+([\d:.]+)\s*WIB)?)/i);
      if (!m) return;
      var d = +(m[2] || m[1]), mo, yy;
      if (m[3]){ mo = +m[3] - 1; yy = +m[4]; } else { var k = ['jan', 'feb', 'mar', 'apr', 'mei', 'jun', 'jul', 'agu', 'sep', 'okt', 'nov', 'des'].indexOf(m[5].slice(0, 3).toLowerCase()); if (k < 0) return; mo = k; yy = +m[6]; }
      var dt = new Date(yy || y, mo, d); if (isNaN(dt)) return;
      var jam = m[7] ? ' ' + m[7].replace('.', ':') + ' WIB' : '';
      if (!best || dt > best){ best = dt; bestTxt = 'Plan CO ' + (m[2] && m[3] ? m[1] + '-' : '') + dsFmtDate(dt) + jam; }
    });
    return bestTxt;
  }
  function dsGroups(){
    var g = {}; DS_STAGES.forEach(function(s){ g[s[0]] = []; });
    ds.lops.forEach(function(l){ var k = dsStage(l); (g[k] = g[k] || []).push(l); });
    return g;
  }
  function dsReportText(withInfo){
    var g = dsGroups(), out = [];
    Object.keys(g).forEach(function(k){
      if (!g[k].length) return;
      var lines = [k];
      g[k].forEach(function(l, i){
        var info = '';
        if (withInfo && k !== 'CLOSED'){
          if (k === 'FINISH INSTALASI') info = dsPlanCo(l);
          if (!info){ var d = dsKetDates(l); if (d) info = dsFmtDate(d); }
        }
        var nm = dsShort(l.nama) + (info ? (k === 'FINISH INSTALASI' && /^Plan CO/.test(info) ? ' - ' + info : ' (' + info + ')') : '');
        lines.push(k === 'CLOSED' ? nm : (i + 1) + '. ' + nm);
      });
      out.push(lines.join('\n'));
    });
    return out.join('\n\n');
  }
  function dsBoardHtml(){
    var g = dsGroups();
    return DS_STAGES.concat(Object.keys(g).filter(function(k){ return !DS_STAGES.some(function(s){ return s[0] === k; }); }).map(function(k){ return [k, '#8a97a8']; })).map(function(sc){
      var arr = g[sc[0]] || [];
      return '<div class="ds-col" style="--c:' + sc[1] + ';"><h4>' + esc(sc[0]) + '<span>' + arr.length + '</span></h4>' +
        (arr.length ? arr.map(function(l, i){
          var p = dsPct(l), d = dsKetDates(l), co = sc[0] === 'FINISH INSTALASI' ? dsPlanCo(l) : '';
          return '<div class="ds-it"><b>' + (i + 1) + '. ' + esc(dsShort(l.nama)) + '</b><small>' + [p === null ? 'hanya jasa' : 'material ' + pct(p) + '%', co, d ? 'update ' + dsFmtDate(d) : ''].filter(Boolean).map(esc).join(' · ') + '</small></div>';
        }).join('') : '<div class="ds-empty">Tidak ada</div>') + '</div>';
    }).join('');
  }


  /* ---------- Nama material yang mudah dibaca (kode designator -> artinya) ---------- */
  var DS_NAMA = [
    [/^AC-OF-SM-ADSS-(\d+)D?$/, function(m){ return 'Kabel udara ADSS ' + m[1] + ' core'; }, 'Kabel'],
    [/^KABEL(?: ADSS)? (\d+)$/, function(m){ return 'Kabel FO ' + m[1] + ' core'; }, 'Kabel'],
    [/^KU ADSS (\d+)$/, function(m){ return 'Kabel udara ADSS ' + m[1] + ' core'; }, 'Kabel'],
    [/^BKR-KU-FO-([\d-]+)$/, function(m){ return 'Bongkar kabel udara FO ' + m[1].replace('-', '–') + ' core'; }, 'Relokasi (bongkar / pasang ulang)'],
    [/^RGL-KU-FO-([\d-]+)$/, function(m){ return 'Regel (pasang ulang) kabel udara FO ' + m[1].replace('-', '–') + ' core'; }, 'Relokasi (bongkar / pasang ulang)'],
    [/^PU-S(\d)\.0-/, function(m){ return 'Tiang besi ' + m[1] + ' m'; }, 'Tiang'],
    [/^TIANG (\d+)$/, function(m){ return 'Tiang ' + m[1] + ' m'; }, 'Tiang'],
    [/^GESER TIANG$/, function(){ return 'Geser tiang'; }, 'Tiang'],
    [/^PT-TT-7$/, function(){ return 'Pengecatan tiang 7 / 9 m'; }, 'Tiang'],
    [/^PC-TT-7\/9$/, function(){ return 'Pengecoran tiang 7 / 9 m'; }, 'Tiang'],
    [/^PB-TT-7\/9$/, function(){ return 'Bongkar / geser / pasang kembali tiang 7 / 9 m'; }, 'Relokasi (bongkar / pasang ulang)'],
    [/^PU-AS-SC$/, function(){ return 'Suspension clamp (aksesori tiang)'; }, 'Aksesori tiang'],
    [/^PU-AS-HL$/, function(){ return 'Helical / preformed grip (aksesori tiang)'; }, 'Aksesori tiang'],
    [/^PU-AS-DE/, function(){ return 'Dead-end clamp (aksesori tiang)'; }, 'Aksesori tiang'],
    [/^STAINLESS[ -]BELT$/, function(){ return 'Stainless belt (pengikat tiang)'; }, 'Aksesori tiang'],
    [/^SLACK-SUPP$/, function(){ return 'Slack support (cadangan kabel)'; }, 'Aksesori tiang'],
    [/^SC-OF-SM-(\d+)$/, function(m){ return 'Closure sambungan kabel (s.d. ' + m[1] + ' core)'; }, 'Sambungan & terminasi'],
    [/^CL$/, function(){ return 'Closure sambungan'; }, 'Sambungan & terminasi'],
    [/^OS-SM-1$/, function(){ return 'Sambungan fusion (per core)'; }, 'Sambungan & terminasi'],
    [/^OTB$/, function(){ return 'OTB (terminasi kabel)'; }, 'Sambungan & terminasi'],
    [/^TC-SM-(\d+)$/, function(m){ return 'OTB ' + m[1] + ' core + terminasi'; }, 'Sambungan & terminasi'],
    [/^TC-02-ODC$/, function(){ return 'Riser pipe pengaman kabel ke ODC'; }, 'Sambungan & terminasi'],
    [/^DD-HDPE-40-1$/, function(){ return 'Pipa HDPE 40/33 mm (galian 1,5 m)'; }, 'Galian, pipa & handhole'],
    [/^MH-HH(\d)$/, function(m){ return 'Handhole HH' + m[1]; }, 'Galian, pipa & handhole'],
    [/^HH[ -]PIT/, function(){ return 'Handhole pit'; }, 'Galian, pipa & handhole'],
    [/^G-ODC-C-(\d+)$/, function(m){ return 'Geser kabinet ODC ' + m[1] + ' core'; }, 'ODC / ODP'],
    [/^ODC-C-(\d+)$/, function(m){ return 'Kabinet ODC ' + m[1] + ' core'; }, 'ODC / ODP'],
    [/^ODC$/, function(){ return 'ODC (kabinet)'; }, 'ODC / ODP'],
    [/^ODP/, function(){ return 'ODP'; }, 'ODC / ODP']
  ];
  var DS_GRUP = ['Kabel', 'Tiang', 'Aksesori tiang', 'Sambungan & terminasi', 'Galian, pipa & handhole', 'ODC / ODP', 'Relokasi (bongkar / pasang ulang)', 'Lainnya'];
  function dsNamaMat(des){
    var d = String(des || '').trim().toUpperCase();
    for (var i = 0; i < DS_NAMA.length; i++){ var m = d.match(DS_NAMA[i][0]); if (m) return { nama: DS_NAMA[i][1](m), grup: DS_NAMA[i][2], kode: d }; }
    var k = window.DESIGNATOR_KAMUS && window.DESIGNATOR_KAMUS[d];
    return { nama: k ? k[0] : d, grup: 'Lainnya', kode: d };
  }
  function dsMatCellHtml(des){
    var n = dsNamaMat(des);
    return '<div style="font-weight:600;line-height:1.3;">' + esc(n.nama) + '</div>' + (n.nama.toUpperCase() !== n.kode ? '<div style="font-family:ui-monospace,Consolas,monospace;font-size:11px;color:var(--text-dim,#7a8798);margin-top:1px;">' + esc(n.kode) + '</div>' : '');
  }
  /* panel progres material per LOP: dipisah per alpro, lalu dikelompokkan per jenis; nama jelas, kode kecil di bawahnya */
  function dsMatRows(items){
    var grp = {}; items.forEach(function(it){ var n = dsNamaMat(it.des); (grp[n.grup] = grp[n.grup] || []).push(it); });
    return DS_GRUP.filter(function(g){ return grp[g]; }).map(function(g){
      var arr = grp[g], sum = arr.reduce(function(a, it){ return a + clamp01(it.aktual / it.plan); }, 0) / arr.length;
      return '<div style="margin-bottom:10px;"><div style="display:flex;justify-content:space-between;font-size:11.5px;font-weight:700;letter-spacing:.04em;text-transform:uppercase;color:var(--navy-2,#16406F);border-bottom:2px solid var(--line,#dde4ee);padding-bottom:3px;margin-bottom:2px;"><span>' + esc(g) + '</span><span>' + pct(sum) + '%</span></div>' +
        arr.map(function(it){
          var q = pct(clamp01(it.aktual / it.plan)), sisa = Math.max(0, it.plan - it.aktual);
          var st = q >= 100 ? '<span style="color:#167A4B;font-weight:700;">✓ selesai</span>' : (q > 0 ? '<span style="color:#d69e2e;font-weight:700;">sisa ' + nf(sisa) + '</span>' : '<span style="color:var(--text-dim);">belum mulai</span>');
          var hi = it.hi > 0 ? ' <span style="color:#167A4B;font-weight:700;font-size:11.5px;">(+' + nf(it.hi) + ' hari ini)</span>' : '';
          return '<div style="display:grid;grid-template-columns:minmax(0,1fr) auto;gap:2px 14px;padding:7px 0;border-bottom:1px solid var(--line,#eef1f6);text-align:left;">' +
            '<div style="min-width:0;overflow-wrap:anywhere;">' + dsMatCellHtml(it.des) + '</div>' +
            '<div style="text-align:right;white-space:nowrap;font-size:13px;"><b>' + nf(it.aktual) + '</b> / ' + nf(it.plan) + ' ' + esc(it.unit) + hi + '</div>' +
            '<div style="min-width:0;">' + bar(q, colorFor(q)) + '</div><div style="text-align:right;font-size:11.5px;">' + st + '</div></div>';
        }).join('') + '</div>';
    }).join('');
  }
  function dsMatPanel(l){
    var ada = l.alpros.filter(function(a){ return a.items && a.items.length; });
    if (!ada.length) return '<div style="color:var(--text-dim);font-size:13px;">Belum ada kebutuhan material.</div>';
    return ada.map(function(a){
      var p = pct(a.items.reduce(function(s, it){ return s + clamp01(it.aktual / it.plan); }, 0) / a.items.length);
      return '<div style="margin-bottom:16px;border:1px solid var(--line,#dde4ee);border-radius:10px;background:#fff;overflow:hidden;">' +
        '<div style="display:flex;justify-content:space-between;align-items:center;gap:10px;background:#16406F;color:#fff;padding:8px 12px;"><div style="min-width:0;overflow-wrap:anywhere;"><div style="font-weight:700;font-size:13.5px;">' + esc((a.lines && a.lines[0]) || a.nama) + '</div>' + (a.lines && a.lines.length > 1 ? '<div style="font-size:11.5px;opacity:.85;margin-top:2px;">' + esc(a.lines.slice(1).join(' \u00B7 ')) + '</div>' : '') + '</div><span style="white-space:nowrap;font-weight:700;font-size:15px;">' + p + '%</span></div>' +
        '<div style="padding:10px 12px 2px;">' + dsMatRows(a.items) + '</div></div>';
    }).join('');
  }

  function dsLabel(st){ return String(st || '').replace(/^\d+\s*/, '') || '—'; }
  function dsColor(st){
    var c = String(st).slice(0, 2);
    return (c === '08' || c === '07') ? '#167A4B' : (c === '06' ? '#2b6cb0' : (c === '05' ? '#d69e2e' : '#e07b39'));
  }
  function dsPct(l){
    if (!l.items.length) return null;
    return l.items.reduce(function(s, it){ return s + clamp01(it.aktual / it.plan); }, 0) / l.items.length;
  }
  function dsHost(){
    var page = $('pageQeDusem');
    if (!page.dataset.built){
      page.dataset.built = '1';
      page.innerHTML =
        '<div class="section" style="margin-top:0;">' +
          '<div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px;">' +
            '<div><p class="section-title" style="margin-bottom:2px;">Dusem — Rekap Progress Material</p>' +
            '<p class="section-desc" style="margin:0;" id="dsSource">Memuat data…</p></div>' +
            '<div style="display:flex;gap:8px;flex-wrap:wrap;"><button type="button" class="refresh-btn" id="dsRefresh">↻ Muat ulang</button>' +
            '<button type="button" class="download-btn" id="dsDownload" style="margin-top:0;">📥 Download CSV</button></div>' +
          '</div>' +
          '<div id="dsBody"></div>' +
        '</div>';
      $('dsRefresh').onclick = function(){ cache = {}; qeDusemOpen(true); };
      $('dsDownload').onclick = dsDownload;
    }
  }
  async function qeDusemOpen(force){
    dsHost();
    var body = $('dsBody');
    if (force || !ds.loadedAt) body.innerHTML = '<div class="state-msg">Memuat data Dusem…</div>';
    try {
      var r = await Promise.all([dsLoadSheet(), notesLoad(force)]);
      ds.lops = r[0] || []; ds.loadedAt = new Date();
      dsRender();
      /* log update dari Mini Web (sumber lama) dimuat belakangan: kalau gagal, halaman tetap jalan */
      api('dsUpdates', '&limit=15').then(function(u){ ds.updates = u.updates || []; if ($('dsBody')) dsRender(); }).catch(function(){});
    } catch (e) { errBox(body, e); }
  }
  function dsRender(){
    var L = ds.lops;
    var pairs = 0, sum = 0, full = 0;
    L.forEach(function(l){ l.items.forEach(function(it){ pairs++; sum += clamp01(it.aktual / it.plan); if (it.aktual >= it.plan) full++; }); });
    var tot = pairs ? sum / pairs : 0;
    var cnt = function(codes){ return L.filter(function(l){ return codes.indexOf(String(l.status).slice(0, 2)) >= 0; }).length; };
    var alproAll = 0, alproCo = 0; L.forEach(function(l){ l.alpros.forEach(function(a){ alproAll++; if (/\u2705/.test(a.co)) alproCo++; }); });
    $('dsSource').textContent = 'Sumber: sheet DUSEM (spreadsheet QE) · ' + L.length + ' LOP · dimuat ' + ds.loadedAt.toLocaleString('id-ID');

    var kpis = [
      ['Total LOP', L.length, '#0a2342'],
      ['Closed', cnt(['08', '07']), '#167A4B'],
      ['Instalasi', cnt(['06']), '#2b6cb0'],
      ['Perizinan / Matdel', cnt(['04', '05']), '#d69e2e'],
      ['Progres Material', pct(tot) + '%', '#805ad5', full + ' dari ' + pairs + ' material penuh'],
      ['Alpro CO ✅', alproCo + ' / ' + alproAll, '#16406F', 'alpro yang sudah cut over']
    ];
    var stOrder = {}; L.forEach(function(l){ stOrder[l.status] = 1; });
    var sts = Object.keys(stOrder).sort();
    var stoList = Array.from(new Set(L.map(function(l){ return l.sto; }))).sort();

    $('dsBody').innerHTML =
      '<div class="kpi-row">' + kpiHtml(kpis) + '</div>' +
      '<p class="section-title" style="margin:20px 0 6px;font-size:15px;">Posisi LOP per Tahap</p><div class="ds-board">' + dsBoardHtml() + '</div>' +
      '<div class="ds-rep"><div class="ds-bar"><b>Format laporan (siap salin)</b><label><input type="checkbox" id="dsRepInfo" checked> sertakan tanggal update &amp; Plan CO</label><button type="button" id="dsRepCopy">Salin</button><span id="dsRepMsg" style="color:var(--text-dim);"></span></div><pre id="dsRepText"></pre></div>' +
      '<div style="margin-top:18px;display:grid;grid-template-columns:repeat(auto-fit,minmax(300px,1fr));gap:14px;align-items:stretch;">' +
        '<div class="chart-card" style="max-width:100%;"><h3>Status LOP</h3><div class="canvas-wrap" style="height:' + Math.max(240, 40 + L.filter(function(l){ return l.items.length; }).length * 26) + 'px;"><canvas id="dsChartStatus"></canvas></div></div>' +
        '<div class="chart-card" style="grid-column:span 2;min-width:0;"><h3>Progres Material per LOP (%)</h3><div class="canvas-wrap" style="height:' + Math.max(240, 40 + L.filter(function(l){ return l.items.length; }).length * 26) + 'px;"><canvas id="dsChartLop"></canvas></div></div>' +
      '</div>' +
      '<p class="section-title" style="margin:22px 0 4px;font-size:15px;">Rekap per LOP <span style="font-weight:400;font-size:12px;color:var(--text-dim);">(klik baris untuk detail)</span></p>' +
      '<div class="filters"><input type="text" id="dsSearch" placeholder="Cari nama LOP / detail…">' +
        '<select id="dsFStatus" class="period-select"><option value="">Semua Status</option>' + sts.map(function(s){ return '<option>' + esc(s) + '</option>'; }).join('') + '</select>' +
        '<select id="dsFSto" class="period-select"><option value="">Semua STO</option>' + stoList.map(function(s){ return '<option>' + esc(s) + '</option>'; }).join('') + '</select>' +
        '<span class="count" id="dsCount"></span></div>' +
      '<div class="table-card" style="overflow-x:auto;"><table class="mbb-report-table ds-tbl"><thead><tr><th class="l">Nama LOP</th><th>STO</th><th>Status</th><th>Progres Material</th><th class="l">Subkon</th><th class="l">Detail Progress Terakhir</th><th class="l">Catatan</th></tr></thead><tbody id="dsTableBody"></tbody></table></div>' +
      '<p class="section-title" style="margin:22px 0 4px;font-size:15px;">Rekap per Material (seluruh LOP)</p>' +
      '<div class="table-card" style="overflow-x:auto;"><table class="mbb-report-table"><thead><tr><th>Material</th><th>Satuan</th><th>Kebutuhan</th><th>Terpasang</th><th>Progres</th><th>LOP</th></tr></thead><tbody>' + dsMaterialRows() + '</tbody></table></div>' +
      '<p class="section-title" style="margin:22px 0 4px;font-size:15px;">Update Terakhir dari Mini Web</p>' +
      '<div class="table-card" style="overflow-x:auto;">' + updatesTable(ds.updates, 'LOP') + '</div>';

    var stCount = sts.map(function(s){ return L.filter(function(l){ return l.status === s; }).length; });
    drawChart('dsChartStatus', 'doughnut', sts.map(dsLabel), [{ data: stCount, backgroundColor: sts.map(dsColor) }],
      { plugins: { legend: { position: 'bottom', labels: { boxWidth: 10, font: { size: 11 } } }, datalabels: { color: '#fff', font: { weight: 'bold', size: 11 }, formatter: function(v){ return v || ''; } } } });
    var withMat = L.filter(function(l){ return l.items.length; });
    var pv = withMat.map(function(l){ return pct(dsPct(l)); });
    drawChart('dsChartLop', 'bar', withMat.map(function(l){ return l.nama.replace(/^QE UTI RELOKASI\s*/, '').replace(/\s*AKIBAT PIPA GAS$/, ''); }),
      [{ label: 'Progres (%)', data: pv, backgroundColor: pv.map(colorFor) }],
      { indexAxis: 'y', plugins: { legend: { display: false }, datalabels: { display: false } }, scales: { x: { beginAtZero: true, max: 100 } } });

    var repDraw = function(){ $('dsRepText').textContent = dsReportText($('dsRepInfo').checked); };
    $('dsRepInfo').onchange = repDraw; repDraw();
    $('dsRepCopy').onclick = function(){
      var t = $('dsRepText').textContent, ok = function(){ $('dsRepMsg').textContent = 'Tersalin \u2713'; setTimeout(function(){ $('dsRepMsg').textContent = ''; }, 2000); };
      try { navigator.clipboard.writeText(t).then(ok, function(){ throw 0; }); } catch (e) { var r = document.createRange(); r.selectNodeContents($('dsRepText')); var sel = getSelection(); sel.removeAllRanges(); sel.addRange(r); try { document.execCommand('copy'); ok(); } catch (e2) { $('dsRepMsg').textContent = 'Blok teks lalu salin manual'; } }
    };
    ['dsSearch', 'dsFStatus', 'dsFSto'].forEach(function(id){ $(id).oninput = $(id).onchange = dsRenderTable; });
    dsRenderTable();
  }

  function dsMaterialRows(){
    var m = {}, order = [];
    ds.lops.forEach(function(l){
      l.items.forEach(function(it){
        if (!m[it.des]){ m[it.des] = { unit: it.unit, plan: 0, akt: 0, n: 0 }; order.push(it.des); }
        m[it.des].plan += it.plan; m[it.des].akt += Math.min(it.aktual, it.plan); m[it.des].n++;
      });
    });
    return order.map(function(d){
      var x = m[d], p = x.plan ? Math.round(x.akt / x.plan * 100) : 0;
      return '<tr><td class="name" style="text-align:left;">' + dsMatCellHtml(d) + '</td><td>' + esc(x.unit) + '</td><td>' + nf(x.plan) + '</td><td>' + nf(x.akt) + '</td><td>' + bar(p, colorFor(p)) + '</td><td>' + x.n + '</td></tr>';
    }).join('') || '<tr><td colspan="6" style="text-align:center;padding:24px;">Belum ada kebutuhan material.</td></tr>';
  }

  function dsFiltered(){
    var q = $('dsSearch').value.trim().toLowerCase(), s = $('dsFStatus').value, o = $('dsFSto').value;
    return ds.lops.filter(function(l){
      if (s && l.status !== s) return false;
      if (o && l.sto !== o) return false;
      return !q || (l.nama + ' ' + l.detail).toLowerCase().indexOf(q) >= 0;
    });
  }
  function dsLogHtml(t){
    return String(t || '').split('\n').map(function(x){ return x.trim().replace(/^"+|"+$/g, ''); }).filter(Boolean).map(function(x){
      if (x.indexOf('\u25B8') === 0) return '<div style="padding:10px 0 4px;margin-top:4px;font-weight:700;color:var(--navy-2);border-top:2px solid var(--line,#dde4ee);">' + esc(x.slice(1).trim()) + '</div>';
      var m = x.match(/^[\(\[]([^)\]]*)[\)\]]\s*(.*)$/);
      return m ? '<div style="padding:5px 0;border-bottom:1px solid var(--line,#eef1f6);text-align:left;"><span style="display:inline-block;background:#e4eefa;color:#16406F;font-weight:700;font-size:11.5px;border-radius:5px;padding:1px 7px;margin-right:7px;">' + esc(m[1]) + '</span>' + esc(m[2]) + '</div>' : '<div style="padding:4px 0;text-align:left;">' + esc(x) + '</div>';
    }).join('') || '<span style="color:var(--text-dim);">Belum ada detail.</span>';
  }
  function dsRenderTable(){
    var rows = dsFiltered();
    $('dsCount').textContent = rows.length + ' LOP';
    var html = '';
    rows.forEach(function(l){
      var p = dsPct(l), pp = p === null ? null : pct(p), open = !!dsOpen[l.row];
      var first = l.terakhir || (String(l.detail || '').split('\n').map(function(x){ return x.trim(); }).filter(Boolean)[0]) || '—';
      var pillBg = { '#167A4B': '#e3f4ea', '#2b6cb0': '#e4eefa', '#d69e2e': '#fbf1da', '#e07b39': '#fdebdd' }[dsColor(l.status)] || '#eef1f5';
      html += '<tr class="ds-row" data-row="' + l.row + '" style="cursor:pointer;"><td class="name l"><div class="ds-lop">' + (open ? '▾ ' : '▸ ') + esc(l.nama) + '</div></td><td>' + esc(l.sto) + '</td>' +
        '<td><span class="ds-pill" style="color:' + dsColor(l.status) + ';background:' + pillBg + ';">' + esc(l.status || '—') + '</span></td>' +
        '<td style="min-width:150px;">' + (pp === null ? '<span style="color:var(--text-dim);font-size:12px;">hanya jasa</span>' : bar(pp, colorFor(pp))) + '</td>' +
        '<td class="l" style="font-size:12px;min-width:120px;">' + esc(l.subkon || '\u2014') + '</td><td class="l" style="min-width:240px;max-width:360px;font-size:12px;line-height:1.45;color:var(--text-dim);white-space:normal;">' + esc(first) + '</td>' + noteCell('DUSEM', l.nama, '') + '</tr>';
      if (open){
        html += '<tr><td colspan="7" style="background:var(--panel-2,#f4f7fb);padding:16px 20px;text-align:left;white-space:normal;">' +
          '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,340px),1fr));gap:26px;text-align:left;box-sizing:border-box;width:min(100%,calc(100vw - 150px));position:sticky;left:16px;">' +
            '<div style="min-width:0;"><div style="font-weight:700;font-size:14px;margin-bottom:8px;">Progres Material <span style="font-weight:400;font-size:12px;color:var(--text-dim);">(terpasang / kebutuhan)</span></div>' + dsMatPanel(l) + '</div>' +
            '<div style="min-width:0;"><div style="font-weight:700;font-size:14px;margin-bottom:8px;">Riwayat Detail Progress</div><div style="font-size:13px;line-height:1.55;max-height:420px;overflow-y:auto;overflow-wrap:anywhere;text-align:left;">' + dsLogHtml(l.detail) + '</div></div>' +
          '</div></td></tr>';
      }
    });
    var tb = $('dsTableBody');
    tb.innerHTML = html || '<tr><td colspan="7" style="text-align:center;padding:30px;">Tidak ada data yang cocok.</td></tr>';
    Array.prototype.forEach.call(tb.querySelectorAll('.ds-row'), function(tr){
      tr.onclick = function(){ var k = tr.getAttribute('data-row'); dsOpen[k] = !dsOpen[k]; dsRenderTable(); };
    });
  }
  function dsDownload(){
    var q = function(v){ return '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"'; };
    var lines = [['NO', 'STO', 'NAMA LOP', 'STATUS', 'SUBKON', 'PROGRES %', 'MATERIAL (terpasang/kebutuhan)', 'DETAIL STATUS'].map(q).join(',')];
    dsFiltered().forEach(function(l){
      var p = dsPct(l);
      lines.push([l.no, l.sto, l.nama, l.status, l.subkon, p === null ? '' : pct(p),
        l.items.map(function(it){ return it.des + ' ' + it.aktual + '/' + it.plan; }).join('; '), l.detail].map(q).join(','));
    });
    var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['﻿' + lines.join('\n')], { type: 'text/csv' })); a.download = 'QE_Dusem.csv'; a.click();
  }

  /* ============================================================
     Menu: grup QE (dropdown)
     ============================================================ */
  var GROUP = ['brt', 'qeLp', 'qeDusem', 'qe'];
  window.qeMenuSync = function(active){
    var g = $('tabBtnQeGroup'), sub = $('qeSub');
    if (!g || !sub) return;
    var inGroup = GROUP.indexOf(active) >= 0;
    g.classList.toggle('active-parent', inGroup);
    if (inGroup){ sub.classList.add('open'); g.setAttribute('aria-expanded', 'true'); }
  };
  (function init(){
    var g = $('tabBtnQeGroup'), sub = $('qeSub');
    if (g && sub){
      g.onclick = function(){
        var o = sub.classList.toggle('open');
        g.setAttribute('aria-expanded', o ? 'true' : 'false');
      };
    }
    var b1 = $('tabBtnQeLp'), b2 = $('tabBtnQeDusem');
    if (b1) b1.onclick = function(){ switchTab('qeLp'); qeLpOpen(); };
    if (b2) b2.onclick = function(){ switchTab('qeDusem'); qeDusemOpen(); };
  })();
  window.qeLpOpen = qeLpOpen;
  window.qeDusemOpen = qeDusemOpen;
  window.qeBrtOpen = qeBrtOpen;
})();
