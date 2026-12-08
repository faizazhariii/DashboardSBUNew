// ==UserScript==
// @name         iHLD Sinkron BoQ & KML ke Dashboard
// @namespace    dashboard.ed.reg.sumbagut
// @version      1.3
// @description  Mengambil BoQ + KML LoP lewat sesi login iHLD milik pengguna dan mengirimnya ke Apps Script PlanIhldAPI. Tombol manual + otomatis 1x sehari.
// @match        https://ihld.telkom.co.id/*
// @grant        GM_xmlhttpRequest
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_registerMenuCommand
// @connect      script.google.com
// @connect      script.googleusercontent.com
// @run-at       document-idle
// ==/UserScript==
(function () {
  'use strict';
  const GROUP = 3, CONC = 3;            // LoP per kiriman, unduhan paralel
  const DEFAULT_URL = 'https://script.google.com/macros/s/AKfycbynMZQKKWf-CqmDKoszxU79iYVlQ17oDmw5WH6qNCzSB7LNLkVhehvd2LAQ1QWL1ECJRQ/exec';   // DashboardAPI (satu script untuk semua)
  const K = { url: 'planihld_url3', pin: 'planihld_pin', auto: 'planihld_auto', last: 'planihld_last' };
  let running = false;

  /* ---------- UI ---------- */
  const box = document.createElement('div');
  box.style.cssText = 'position:fixed;right:14px;bottom:14px;z-index:2147483647;font:13px system-ui,sans-serif;display:flex;flex-direction:column;gap:6px;align-items:flex-end';
  const msg = document.createElement('div');
  msg.style.cssText = 'background:#0b1f3a;color:#fff;padding:8px 12px;border-radius:10px;max-width:320px;box-shadow:0 4px 16px rgba(0,0,0,.3);display:none';
  const btn = document.createElement('button');
  btn.textContent = 'Sinkron BoQ/KML';
  btn.style.cssText = 'background:#c8102e;color:#fff;border:0;border-radius:999px;padding:9px 16px;font-weight:600;cursor:pointer;box-shadow:0 4px 14px rgba(0,0,0,.3)';
  box.appendChild(msg); box.appendChild(btn); document.body.appendChild(box);
  const say = (t, keep) => { msg.style.display = 'block'; msg.textContent = t; if (!keep) { clearTimeout(say.t); say.t = setTimeout(() => (msg.style.display = 'none'), 12000); } };

  /* ---------- pengaturan ---------- */
  function setup() {
    const u = prompt('URL Apps Script PlanIhldAPI (berakhiran /exec):', GM_getValue(K.url, DEFAULT_URL) || '');
    if (u === null) return false; GM_setValue(K.url, u.trim());
    const p = prompt('PIN (kosongkan kalau tidak dipakai):', GM_getValue(K.pin, '') || '');
    if (p !== null) GM_setValue(K.pin, p.trim());
    return !!GM_getValue(K.url, DEFAULT_URL);
  }
  GM_registerMenuCommand('Atur URL & PIN PlanIhld', setup);
  GM_registerMenuCommand('Sinkron sekarang', () => run(true));
  GM_registerMenuCommand('Otomatis 1x sehari: ' + (GM_getValue(K.auto, true) ? 'AKTIF (klik untuk matikan)' : 'MATI (klik untuk aktifkan)'), () => { GM_setValue(K.auto, !GM_getValue(K.auto, true)); alert('Otomatis harian ' + (GM_getValue(K.auto, true) ? 'aktif' : 'mati')); });

  /* ---------- util ---------- */
  const gm = (opt) => new Promise((res, rej) => GM_xmlhttpRequest(Object.assign({ onload: res, onerror: () => rej(new Error('koneksi gagal')), ontimeout: () => rej(new Error('timeout')), timeout: 120000 }, opt)));
  const b64 = (buf) => { let s = '', a = new Uint8Array(buf); for (let i = 0; i < a.length; i += 0x8000) s += String.fromCharCode.apply(null, a.subarray(i, i + 0x8000)); return btoa(s); };
  async function get(path, kind) {
    try {
      const r = await fetch(path, { credentials: 'include' }); if (!r.ok) return { v: null, html: false };
      const ct = (r.headers.get('content-type') || '').toLowerCase(); if (ct.includes('text/html')) return { v: null, html: true };
      const buf = await r.arrayBuffer(); if (buf.byteLength < 200) return { v: null, html: false };
      if (kind === 'boq' && new Uint8Array(buf)[0] !== 0x50) return { v: null, html: false };
      return { v: b64(buf), html: false };
    } catch (e) { return { v: null, html: false }; }
  }
  const api = (q) => GM_getValue(K.url, DEFAULT_URL) + q + (q.includes('?') ? '&' : '?') + 'pin=' + encodeURIComponent(GM_getValue(K.pin, ''));

  /* ---------- sinkron ---------- */
  async function run(manual) {
    if (running) return; if (!GM_getValue(K.url, DEFAULT_URL) && !setup()) return;
    if (/Verifikasi OTP|Masuk|Login/i.test(document.title) && !/Selamat Datang|iHLD -/.test(document.title)) { if (manual) say('Login iHLD dulu (OTP), lalu klik lagi.'); return; }
    running = true; btn.disabled = true; btn.style.opacity = .6;
    try {
      say('Mengambil daftar LoP…', true);
      const r = await gm({ method: 'GET', url: api('?mod=plan&action=ids') }); let j; try { j = JSON.parse(r.responseText); } catch (e) { throw new Error('Apps Script tidak merespons (cek URL / deploy "Anyone").'); }
      if (!j.ok) throw new Error(j.err || j.error || 'ditolak (cek PIN / deploy versi terbaru)');
      const done = new Set(j.done || []), ids = j.ids.filter((i) => !done.has(i));
      let sessOk = null; const probe = async () => { if (sessOk !== null) return sessOk; const pid = (j.done || [])[0]; if (!pid) return (sessOk = false); sessOk = !!(await get('/process/' + pid + '/boq-download', 'boq')).v; return sessOk; };   /* uji sesi dengan LoP yang pasti punya BoQ */
      if (!ids.length) { say('Semua ' + j.ids.length + ' LoP sudah terbaru.'); GM_setValue(K.last, new Date().toDateString()); return; }
      let n = 0, ok = 0, kosong = 0, htmlHit = 0, stop = false; const q = ids.slice(), batch = [];
      const flush = async () => {
        if (!batch.length) return; const items = batch.splice(0);
        const rr = await gm({ method: 'POST', url: GM_getValue(K.url, DEFAULT_URL), headers: { 'Content-Type': 'text/plain;charset=utf-8' }, data: JSON.stringify({ mod: 'plan', action: 'put', pin: GM_getValue(K.pin, ''), items }) });
        const d = JSON.parse(rr.responseText); if (!d.ok) { stop = true; throw new Error(d.err || d.error || 'gagal kirim'); }
        d.hasil.forEach((h) => (h.boq === 'OK' ? ok++ : kosong++));
      };
      const worker = async () => {
        while (q.length && !stop) {
          const id = q.shift(), [b, k] = await Promise.all([get('/process/' + id + '/boq-download', 'boq'), get('/process/' + id + '/kml-manual-download', 'kml')]);
          n++; if (b.html || k.html) htmlHit++;
          if (n >= 6 && htmlHit >= 6 && ok === 0 && !(await probe())) { stop = true; throw new Error('Sesi iHLD sepertinya belum login / habis. Login lalu coba lagi.'); }
          batch.push({ id, boq: b.v, kml: k.v });   /* kosong pun dicatat supaya tidak diulang */
          if (batch.length >= GROUP) await flush();
          say('Sinkron ' + n + '/' + ids.length + ' · BoQ OK ' + ok + ' · kosong ' + kosong, true);
        }
      };
      await Promise.all(Array.from({ length: CONC }, worker)); await flush();
      GM_setValue(K.last, new Date().toDateString());
      say('Selesai: ' + n + ' LoP diproses, BoQ OK ' + ok + ', kosong/gagal ' + kosong + '.');
    } catch (e) { say('Gagal: ' + e.message, true); }
    finally { running = false; btn.disabled = false; btn.style.opacity = 1; }
  }
  btn.addEventListener('click', () => run(true));

  /* otomatis 1x sehari, hanya kalau halaman sudah login (bukan halaman OTP) */
  setTimeout(() => {
    if (!GM_getValue(K.auto, true) || !GM_getValue(K.url, DEFAULT_URL)) return;
    if (GM_getValue(K.last, '') === new Date().toDateString()) return;
    if (!/iHLD/.test(document.title) || /OTP/i.test(document.title)) return;
    run(false);
  }, 4000);
})();
