/* docs.js — Docs-Hosts: Kopierknöpfe an Codeblöcken und die Suche über /docs-index.json. ES5, keine Inline-Skripte (CSP).
 * Texte über I18N.t (i18n, 2026-12-01); fehlt i18n.js in der Hülle, bleibt das Englische. */
(function () {
  "use strict";
  var t = window.I18N ? I18N.t : function (k, f, v) { return String(f).replace(/\{(\w+)\}/g, function (m, x) { return v && v[x] != null ? v[x] : m; }); };
  var plain = window.I18N ? I18N.plain : function (x) { return String(x || "").toLowerCase(); };   // zum Suchen: Akzente zählen nicht
  document.querySelectorAll(".code__copy").forEach(function (b) {
    b.addEventListener("click", function () {
      var pre = b.parentNode.querySelector("pre"); if (!pre || !navigator.clipboard) return;
      navigator.clipboard.writeText(pre.textContent).then(function () { b.textContent = t("docs.copy.done", "Copied"); setTimeout(function () { b.textContent = t("docs.copy.button", "Copy"); }, 1500); });
    });
  });
  // Codeblöcke und Tabellen rollen seitwärts, wenn sie breiter sind als die Spalte. Mit der Maus geht das; mit der
  // Tastatur nur, wenn der Block den Fokus nehmen kann (vierte Runde, dritte Prüfung N5: «scrollable-region-focusable»).
  // Darum kommen beide mit tabindex=0 vom Server. Wo nichts rollt, weil der Inhalt in die Breite passt, wäre das ein Halt
  // ohne Zweck: dort nimmt ihn dieses Skript weg, und es sieht wieder nach, wenn sich die Breite ändert.
  function stops() {
    Array.prototype.forEach.call(document.querySelectorAll("div.code > pre, .doc__scroll"), function (n) {
      if (n.scrollWidth > n.clientWidth + 1) n.setAttribute("tabindex", "0"); else n.removeAttribute("tabindex");
    });
  }
  stops(); window.addEventListener("resize", stops);
  if (document.fonts && document.fonts.ready && document.fonts.ready.then) document.fonts.ready.then(stops);   // die Schrift der Codeblöcke kommt nach
  var q = document.getElementById("doc-q"), box = document.getElementById("doc-r"); if (!q || !box) return;
  var idx = null, src = q.getAttribute("data-index") || "/docs-index.json";
  function slug(s) { return s.toLowerCase().replace(/`/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""); }
  function load() { if (idx) return Promise.resolve(idx); return fetch(src).then(function (r) { return r.json(); }).then(function (j) { idx = j; return j; }); }
  function show(list) {
    box.textContent = "";
    if (!list.length) { var n = document.createElement("p"); n.className = "docsearch__none"; n.textContent = t("docs.search.none", "Nothing found."); box.appendChild(n); box.hidden = false; return; }
    list.slice(0, 8).forEach(function (p) {
      var a = document.createElement("a"); a.className = "docsearch__a"; a.href = p.path + (p.head ? "#" + slug(p.head) : "");
      var b = document.createElement("b"); b.textContent = p.title + (p.head ? " › " + p.head : ""); var s = document.createElement("span"); s.textContent = p.group;
      a.appendChild(b); a.appendChild(s); box.appendChild(a);
    });
    box.hidden = false;
  }
  q.addEventListener("input", function () {
    var s = plain(q.value.trim()); if (s.length < 2) { box.hidden = true; return; }
    load().then(function (i) {
      var out = [];
      i.forEach(function (p) {
        var head = (p.heads || []).filter(function (h) { return plain(h).indexOf(s) >= 0; })[0];
        if (plain(p.title).indexOf(s) >= 0) out.push({ path: p.path, title: p.title, group: p.group });
        else if (head) out.push({ path: p.path, title: p.title, group: p.group, head: head });
        else if (plain(p.text).indexOf(s) >= 0) out.push({ path: p.path, title: p.title, group: p.group });
      });
      show(out);
    }).catch(function () { box.hidden = true; });
  });
  q.addEventListener("keydown", function (e) { if (e.key === "Escape") { box.hidden = true; q.blur(); } });
  document.addEventListener("click", function (e) { if (e.target !== q && !box.contains(e.target)) box.hidden = true; });
})();
