#!/usr/bin/env python3
"""Gabungkan 4 script Apps Script jadi satu project: DashboardAPI.gs
Sumber: ProgressAPI.gs, PlanIhldAPI.gs, CatatanQeAPI.gs, KmlDriveAPI.gs, RekapTelegramAPI.gs, BaDriveAPI.gs (tiap file tetap jadi modul terpisah, tidak perlu diubah).
Pakai: python3 build-api.py  -> DashboardAPI.gs  (tempel ke SATU project Apps Script, deploy sekali)."""
import re
MODS = [('Progress','ProgressAPI.gs','uji'), ('Plan','PlanIhldAPI.gs','uji'), ('Catatan','CatatanQeAPI.gs','uji'), ('Kml','KmlDriveAPI.gs','testList'), ('Rekap','RekapTelegramAPI.gs','uji'), ('Ba','BaDriveAPI.gs','uji')]
out = ["""/**
 * DashboardAPI.gs  -  SATU Apps Script untuk semua kebutuhan dashboard (digenerate oleh build-api.py, jangan diedit manual).
 * Modul : progress | plan | catatan | kml | rekap (rekap harian ke Telegram) | ba (unggah Berita Acara ke Drive)
 * Panggil: GET  ?mod=<modul>&action=...     POST {"mod":"<modul>","action":"..."}   (mod boleh dikosongkan kalau action-nya unik)
 * Deploy : Deploy > New deployment > Web app > Execute as: Me, Who has access: Anyone.  Ubah kode -> Manage deployments > pensil > New version (URL tetap).
 * PIN    : Project Settings > Script properties > PIN (berlaku untuk modul progress & plan; catatan & kml terbuka).
 * Izin   : jalankan ujiSemua() sekali dari editor.
 */
"""]
exp = []
for name, f, ujifn in MODS:
    src = open(f, encoding='utf-8').read()
    body = src.rstrip() + "\n"
    out.append("/* ================= MODUL %s (dari %s) ================= */\nconst Mod%s = (function(){\n%s\nreturn { doGet: (typeof doGet === 'function' ? doGet : null), doPost: (typeof doPost === 'function' ? doPost : null), uji: (typeof %s === 'function' ? %s : function(){}), ext: (typeof ext_ !== 'undefined' ? ext_ : null) };\n})();\n" % (name, f, name, body, ujifn, ujifn))
    exp.append(name)
out.append("""
/* ================= ROUTER ================= */
const MODS_ = { progress: ModProgress, plan: ModPlan, catatan: ModCatatan, kml: ModKml, rekap: ModRekap, ba: ModBa };
const ROUTE_ = { ids: 'plan', put: 'plan', plan_set: 'plan', catatan: 'catatan', catatan_put: 'catatan', list: 'kml', get: 'kml', log: 'progress', latest: 'progress', update: 'progress', rekap_preview: 'rekap', rekap_kirim: 'rekap', ba_list: 'ba', ba_upload: 'ba' };
function jsonR_(o){ return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
function modOf_(mod, action){ const m = String(mod || ROUTE_[action] || '').toLowerCase(); return MODS_[m] ? m : ''; }
function doGet(e){
  const p = (e && e.parameter) || {}, m = modOf_(p.mod, p.action);
  if(!m){
    if(!p.action || p.action === 'ping') return jsonR_({ ok: true, info: 'Dashboard API siap', modules: Object.keys(MODS_), programs: ['TA', 'FH', 'HEM', 'OLO', 'MAI'] });
    return jsonR_({ ok: false, error: 'modul/action tidak dikenal: ' + (p.mod || '') + ' ' + (p.action || ''), modules: Object.keys(MODS_) });
  }
  return MODS_[m].doGet(e);
}
function doPost(e){
  let b = {}; try{ b = JSON.parse((e && e.postData && e.postData.contents) || '{}'); }catch(err){ return jsonR_({ ok: false, error: 'body bukan JSON' }); }
  const m = modOf_(b.mod, b.action) || (b.action ? '' : 'progress');   /* POST lama tanpa action = update progress */
  if(!m || !MODS_[m].doPost) return jsonR_({ ok: false, error: 'modul/action tidak dikenal: ' + (b.mod || '') + ' ' + (b.action || ''), modules: Object.keys(MODS_) });
  return MODS_[m].doPost(e);
}

/* Jalankan dari editor: beri izin Drive + Sheets sekali, sekaligus tes tiap modul. */
function ujiSemua(){ ModProgress.uji(); ModPlan.uji(); ModCatatan.uji(); ModKml.uji(); ModRekap.uji(); ModBa.uji(); Logger.log('Semua modul OK'); }
function ujiProgress(){ ModProgress.uji(); }
function ujiPlan(){ ModPlan.uji(); }
function ujiCatatan(){ ModCatatan.uji(); }
function ujiKml(){ ModKml.uji(); }
function ujiRekap(){ ModRekap.uji(); }
function ujiBa(){ ModBa.uji(); }
/* Rekap Telegram: dipanggil dari editor / trigger */
function kirimRekapHarian(){ ModRekap.ext.kirimHarian(); }
function izinkanTelegram(){ ModRekap.ext.izinkan(); }\nfunction previewKomitmenPt3(){ ModRekap.ext.komitmenPreview(); }\nfunction kirimKomitmenPt3(){ ModRekap.ext.komitmenKirim(); }\nfunction kirimTesKomitmenPt3(){ ModRekap.ext.komitmenTes(); }\nfunction kirimRekapBinjai(){ ModRekap.ext.kirimBinjai(); }\nfunction kirimRekapMedan(){ ModRekap.ext.kirimMedan(); }\nfunction kirimRekapTerakhir(){ ModRekap.ext.kirimTerakhir(); }\nfunction kirimRekapSemua(){ ModRekap.ext.kirimSemua(); }\nfunction kirimRekapMedanBinjai(){ ModRekap.ext.kirimMedanBinjai(); }\nfunction cekTelegram(){ ModRekap.ext.cek(); }\nfunction kirimRekapTes(){ ModRekap.ext.kirimTes(); }\nfunction kirimRekapKemarin(){ ModRekap.ext.kirimKemarin(); }\nfunction kirimRekapTesKemarin(){ ModRekap.ext.kirimTesKemarin(); }
function kirimLaporanGrupEd(){ ModRekap.ext.laporanGrupEd(); }\nfunction kirimKomitmenGrupEd(){ ModRekap.ext.laporanGrupEd(); }\nfunction previewProgresInstalasi(){ ModRekap.ext.piPreview(); }\nfunction kirimProgresInstalasiGrupEd(){ ModRekap.ext.piKirim(); }\nfunction pasangTriggerRekap(){ ModRekap.ext.pasangTrigger(); }\nfunction hentikanTriggerRekap(){ ModRekap.ext.hentikan(); }
""")
open('DashboardAPI.gs','w',encoding='utf-8').write("\n".join(out))
print('DashboardAPI.gs dibuat:', sum(len(x.splitlines()) for x in out), 'baris')
