/* ihld-ambil.js — tempel di Console tab iHLD yang SUDAH login (ihld.telkom.co.id).
   Mengambil BoQ + KML tiap LoP lewat sesi login-mu, lalu mengirim ke Apps Script PlanIhldAPI milikmu.
   Tidak menyimpan/mengirim password atau cookie. Boleh dihentikan kapan saja: tutup/refresh tab. */
(async () => {
  const API   = 'https://script.google.com/macros/s/AKfycbynMZQKKWf-CqmDKoszxU79iYVlQ17oDmw5WH6qNCzSB7LNLkVhehvd2LAQ1QWL1ECJRQ/exec';   // https://script.google.com/macros/s/.../exec
  const PIN   = '';                                      // isi kalau kamu set Script property PIN
  const FORCE = false;                                   // true = ambil ulang LoP yang sudah pernah masuk
  const GIDS  = '';                                      // '' = semua sheet; '1903950826,595945143' = hanya HEM + OLO
  const LIMIT = 0;                                       // 0 = semua; isi mis. 5 untuk uji coba
  const GROUP = 3, CONC = 3;                             // LoP per kiriman, unduhan paralel

  if (!/ihld\.telkom\.co\.id$/.test(location.hostname)) { console.error('Buka tab iHLD dulu (sudah login).'); return; }
  if (API.indexOf('GANTI') === 0) { console.error('Isi API dulu di baris atas skrip.'); return; }
  const box = document.createElement('div');
  box.style.cssText = 'position:fixed;right:12px;bottom:12px;z-index:99999;background:#0b1f3a;color:#fff;padding:10px 14px;border-radius:10px;font:13px system-ui;max-width:340px;box-shadow:0 4px 16px rgba(0,0,0,.3)';
  document.body.appendChild(box); const say = t => { box.textContent = t; console.log(t); };

  const b64 = buf => { let s = '', a = new Uint8Array(buf); for (let i = 0; i < a.length; i += 0x8000) s += String.fromCharCode.apply(null, a.subarray(i, i + 0x8000)); return btoa(s); };
  const get = async (path, kind) => {
    try {
      const r = await fetch(path, { credentials: 'include' }); if (!r.ok) return null;
      const ct = (r.headers.get('content-type') || '').toLowerCase(); if (ct.includes('text/html')) return null;   // sesi habis / tidak ada file
      const buf = await r.arrayBuffer(); if (buf.byteLength < 200) return null;
      if (kind === 'boq' && new Uint8Array(buf)[0] !== 0x50) return null;                                       // bukan zip/xlsx
      return b64(buf);
    } catch (e) { return null; }
  };

  say('Mengambil daftar LoP…');
  const j = await (await fetch(API + '?mod=plan&action=ids&gids=' + GIDS + '&pin=' + encodeURIComponent(PIN))).json();
  if (!j.ok) { say('Gagal: ' + (j.err || j.error || JSON.stringify(j).slice(0,200))); return; }
  const done = new Set(j.done || []); let ids = j.ids.filter(i => FORCE || !done.has(i)); if (LIMIT) ids = ids.slice(0, LIMIT);
  say(ids.length + ' LoP akan diambil (' + done.size + ' sudah ada).');
  let n = 0, ok = 0, kosong = 0, stop = false;
  window.__ihldStop = () => { stop = true; };
  const queue = ids.slice(); const batch = [];
  const flush = async () => {
    if (!batch.length) return; const items = batch.splice(0);
    const r = await fetch(API, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ mod: 'plan', action: 'put', pin: PIN, items }) });
    const d = await r.json(); if (!d.ok) { say('Gagal kirim: ' + d.err); stop = true; return; }
    d.hasil.forEach(h => { if (h.boq === 'OK') ok++; else kosong++; });
  };
  const worker = async () => {
    while (queue.length && !stop) {
      const id = queue.shift(); const [boq, kml] = await Promise.all([get('/process/' + id + '/boq-download', 'boq'), get('/process/' + id + '/kml-manual-download', 'kml')]);
      n++; batch.push({ id, boq, kml });   // kosong pun dicatat supaya tidak diulang
      if (batch.length >= GROUP) await flush();
      say('Proses ' + n + '/' + ids.length + ' · BoQ OK ' + ok + ' · kosong ' + kosong);
    }
  };
  await Promise.all(Array.from({ length: CONC }, worker)); await flush();
  say('Selesai: ' + n + ' LoP diproses, BoQ OK ' + ok + ', kosong/gagal ' + kosong + '. Cek tab PLAN_IHLD dan IHLD_FILES.');
})();
