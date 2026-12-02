/* Hapus emoji dari teks tampilan (tampilan profesional). Tidak menyentuh input/textarea/script/style. */
(function(){
  var RE = /[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{2190}-\u{21FF}\u{FE0F}\u{200D}]/gu;
  var KEEP = /^(?:SCRIPT|STYLE|TEXTAREA|INPUT|CANVAS|SVG|NOSCRIPT)$/;
  var TEST = /[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{FE0F}]/u;
  function clean(root){
    if(!root) return;
    if(root.nodeType === 3){ if(TEST.test(root.nodeValue)){ var p = root.parentNode; if(p && !KEEP.test(p.nodeName.toUpperCase())) root.nodeValue = root.nodeValue.replace(RE,'').replace(/^\s{2,}/,' '); } return; }
    if(root.nodeType !== 1 || KEEP.test(root.nodeName.toUpperCase())) return;
    var w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, { acceptNode:function(n){ var p = n.parentNode; return (p && !KEEP.test(p.nodeName.toUpperCase()) && TEST.test(n.nodeValue)) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT; } });
    var n, list = []; while((n = w.nextNode())) list.push(n);
    list.forEach(function(t){ t.nodeValue = t.nodeValue.replace(RE,'').replace(/^\s{2,}/,' '); });
  }
  var q = [], busy = false;
  function flush(){ busy = false; var a = q; q = []; a.forEach(clean); }
  function start(){
    clean(document.body);
    new MutationObserver(function(ms){
      ms.forEach(function(m){ if(m.type === 'childList') m.addedNodes.forEach(function(n){ q.push(n); }); else if(m.type === 'characterData') q.push(m.target); });
      if(!busy){ busy = true; (window.requestAnimationFrame || setTimeout)(flush); }
    }).observe(document.body, { childList:true, subtree:true, characterData:true });
  }
  if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
