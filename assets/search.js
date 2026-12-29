/* search.js — die Suche hinter ⌘K (2026-09-08). Vorbild Brave: sofortige Treffer
 * beim Tippen, zuerst aus dem, was der Browser schon hat (Seiten, Katalog,
 * Projekte dieses Geräts), dann vom Dienst (Personen, Journal, veröffentlichte
 * Module); Tastatur zuerst; nichts wird gespeichert oder protokolliert (der
 * Dienst schreibt nur den Pfad, nie die Frage). Eine Palette, kein eigener Ort.
 * Sprache (i18n, 2026-12-01): Seiten, Gruppen und Hinweise über I.t; der Katalog kommt schon übersetzt
 * (assets/i18n.js), gesucht wird zusätzlich im englischen Original (__en), damit englische Wörter weiter
 * treffen. Treffer vom Dienst (Personen, Journal, Module von Beitragenden) bleiben, wie sie geschrieben sind. */
(function () {
  "use strict";
  var I = window.I18N;
  // Die ersten sechs zeigt die leere Suche. «Account» heisst überall gleich: Kopfpille, Seitenname,
  // Suche; Login ist der Knopf dazu (2026-10-31). /start steht drin, seit / dorthin führt.
  // [Titel, Pfad, Zeile, englischer Titel, englische Zeile]; erst beim Öffnen gebaut, wenn das Wörterbuch da ist.
  function pages() {
    return [[I.t("search.page.workspace", "Workspace"), "/workspace", I.t("search.page.workspaceLine", "Your projects"), "Workspace", "Your projects"],
      [I.t("search.page.modules", "Modules"), "/modules", I.t("search.page.modulesLine", "Lessons for schools"), "Modules", "Lessons for schools"],
      [I.t("search.page.tools", "Tools"), "/tools", I.t("search.page.toolsLine", "What actually runs"), "Tools", "What actually runs"],
      [I.t("search.page.contribute", "Contribute"), "/contribute", I.t("search.page.contributeLine", "Ways in, rules, checklists"), "Contribute", "Ways in, rules, checklists"],
      [I.t("search.page.account", "Account"), "/me", I.t("search.page.accountLine", "Login, your page, files, journal"), "Account", "Login, your page, files, journal"],
      [I.t("search.page.about", "About entrosana"), "/start", I.t("search.page.aboutLine", "What the platform is, in plain words"), "About entrosana", "What the platform is, in plain words"],
      [I.t("search.page.propose", "Propose a module"), "/contribute/submit", I.t("search.page.proposeLine", "The proposal form"), "Propose a module", "The proposal form"],
      [I.t("search.page.request", "Request"), "/request", I.t("search.page.requestLine", "Ask for a module, a tool or a service"), "Request", "Ask for a module, a tool or a service"],
      [I.t("search.page.projects", "Projects"), "/projects", I.t("search.page.projectsLine", "Your projects on this device"), "Projects", "Your projects on this device"],
      [I.t("search.page.services", "Running services"), "/services", I.t("search.page.servicesLine", "What is up"), "Running services", "What is up"],
      [I.t("search.page.status", "Contribution status"), "/contribute/status", I.t("search.page.statusLine", "What you sent and where it stands"), "Contribution status", "What you sent and where it stands"]];
  }
  var GROUPS = ["Pages", "Your projects", "Modules", "Tools", "Contribute", "People", "Journal"];   // Kennungen, gezeigt über groupLabel
  function groupLabel(g) {
    return g === "Pages" ? I.t("search.group.pages", "Pages") : g === "Your projects" ? I.t("search.group.projects", "Your projects") : g === "Modules" ? I.t("search.group.modules", "Modules")
         : g === "Tools" ? I.t("search.group.tools", "Tools") : g === "Contribute" ? I.t("search.group.contribute", "Contribute") : g === "People" ? I.t("search.group.people", "People and organisations")
         : g === "Journal" ? I.t("search.group.journal", "Journal") : g;
  }
  var dlg = null, input = null, list = null, none = null, hi = -1, rows = [], server = { q: "", people: [], journal: [], modules: [] }, timer = null;
  function el(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }
  function localIndex() {
    var items = pages().map(function (p) { return { group: "Pages", title: p[0], line: p[2] || "", href: p[1], alt: p[3] + " " + p[4] }; });
    var cat = window.__catalogue || {};
    [["modules", "Modules"], ["tools", "Tools"], ["contribute", "Contribute"]].forEach(function (s) {
      ((cat[s[0]] || {}).list || []).forEach(function (e) { if (typeof e.slug === "string") items.push({ group: s[1], title: e.title || e.slug, line: [e.who, e.lede].filter(Boolean).join(" · ").slice(0, 110), lang: [e.who, e.lede].filter(Boolean).every(I.still) ? "en" : "", href: "/" + s[0] + "/" + e.slug, tag: e.draft ? I.t("search.tag.draft", "draft") : (e.by ? I.t("search.tag.by", "by {name}", { name: e.by }) : ""), alt: [e.who, e.lede].concat(e.__en ? [e.__en.title, e.__en.who, e.__en.lede] : []).filter(Boolean).join(" ") }); });
    });
    try { var b = JSON.parse(localStorage.getItem("entrosana-todo-demo:v3") || "null"); if (b && b.projects) Object.keys(b.projects).forEach(function (id) { var p = b.projects[id]; if (p.is_archived) return; items.push({ group: "Your projects", title: p.name || I.t("search.untitled", "Untitled"), line: I.tn("search.projectLine", (p.tasks || []).length, "{n} task · on this device", "{n} tasks · on this device", { n: I.num((p.tasks || []).length) }), href: "/project?p=" + encodeURIComponent(id) }); }); } catch (e) {}
    try { var st = window.__hub && window.__hub.state(); if (st && st.projects) Object.keys(st.projects).forEach(function (id) { items.push({ group: "Your projects", title: st.projects[id].title || id, line: I.t("search.hubFileLine", "Platform file on this device"), href: "/project?p=" + encodeURIComponent(id) }); }); } catch (e) {}
    return items;
  }
  // Akzente zählen nirgends (I18N.plain): «modulos» findet die Seite «Módulos» zuerst, nicht nach allem, worin das Wort vorkommt (2026-12-29).
  function score(item, q) { var t = I.plain(item.title), l = I.plain(item.line); q = I.plain(q); if (t === q) return 0; if (t.indexOf(q) === 0) return 1; if (t.indexOf(q) >= 0) return 2; if (l.indexOf(q) >= 0 || I.plain(item.alt).indexOf(q) >= 0) return 3; return loose(item, q) ? 4 : -1; }
  // Wörter ändern ihre Endung («anmelden», «Anmeldung») und werden zusammengeschrieben («zweite Meinung», «Zweitmeinung»).
  // Darum zuletzt, nach allen genauen Treffern: jedes Wort der Suche muss vorkommen, und ein Wort ab
  // sechs Buchstaben darf seine Endung verlieren (zwei Buchstaben, ab acht drei).
  function loose(item, q) {
    var hay = I.plain([item.title, item.line, item.alt].join(" "));
    return q.split(/\s+/).every(function (w) { return hay.indexOf(w) >= 0 || (w.length >= 6 && hay.indexOf(w.slice(0, w.length - (w.length >= 8 ? 3 : 2))) >= 0); });
  }
  // Seit 028 kann eine öffentliche Seite eine Organisation vorstellen: der Treffer trägt dieselbe Marke wie die Seite.
  function orgTag(x) { return x.kind === "organisation" ? I.t("search.organisation", "organisation") : ""; }
  function results(q) {
    q = q.trim().toLowerCase();
    var out = [];
    if (!q) { pages().slice(0, 6).forEach(function (p) { out.push({ group: "Pages", title: p[0], line: p[2], href: p[1] }); }); return out; }
    localIndex().forEach(function (it) { var s = score(it, q); if (s >= 0) { it.s = s; out.push(it); } });
    out.sort(function (a, b) { return a.s - b.s || GROUPS.indexOf(a.group) - GROUPS.indexOf(b.group); });
    var seen = {}; out.forEach(function (it) { seen[it.href] = true; });
    if (server.q === q) {
      server.people.forEach(function (p) { if (!seen[p.href]) out.push({ group: "People", title: p.name, tag: orgTag(p), line: p.line || I.t("search.profile", "profile"), lang: p.line_lang, href: p.href, s: 2 }); });
      server.journal.forEach(function (j) { if (!seen[j.href]) out.push({ group: "Journal", title: j.name, tag: orgTag(j), line: j.text, href: j.href, s: 3 }); });
      server.modules.forEach(function (m) { if (!seen[m.href]) out.push({ group: "Modules", title: m.title, line: I.t("search.tag.by", "by {name}", { name: m.kind === "organisation" ? I.t("name.organisation", "{name} (organisation)", { name: m.name }) : m.name }), href: m.href, s: 2 }); });
    }
    return out.slice(0, 40);
  }
  function render(q) {
    var items = results(q); list.textContent = ""; rows = [];
    // Ohne Treffer ist die Liste weg, nicht leer: eine Liste, in der nur ein Satz steht, ist für einen Screenreader kaputt. Der Satz steht
    // daneben, in einem Bereich, den er vorliest (2026-12-27, sechste Durchsicht).
    list.hidden = !items.length; input.setAttribute("aria-expanded", String(!!items.length));
    none.textContent = items.length ? "" : I.t("search.none", "Nothing matches «{q}» yet. Try a shorter word, or a name.", { q: q.trim() });
    if (!items.length) { setHi(-1); return; }
    var byGroup = {}; items.forEach(function (it) { (byGroup[it.group] = byGroup[it.group] || []).push(it); });
    GROUPS.forEach(function (g) {
      if (!byGroup[g]) return;
      var box = el("div", "palette__group"); box.setAttribute("role", "group"); box.setAttribute("aria-label", groupLabel(g));
      var kopf = el("span", "eyebrow", groupLabel(g)); kopf.setAttribute("aria-hidden", "true"); box.appendChild(kopf);
      byGroup[g].slice(0, 8).forEach(function (it) {
        var a = el("a", "palette__row"); a.href = it.href; a.setAttribute("role", "option"); a.id = "pal-" + rows.length;
        var name = el("span", "palette__t", it.title); a.appendChild(g === "People" || g === "Journal" ? name : I.asEnglish(name)); if (it.tag) a.appendChild(el("span", "palette__k", it.tag)); if (it.line) a.appendChild(it.lang ? I.put(el("span", "palette__l"), { text: it.line, lang: it.lang }) : el("span", "palette__l", it.line));
        a.addEventListener("mousemove", function () { setHi(rows.indexOf(a)); });
        box.appendChild(a); rows.push(a);
      });
      list.appendChild(box);
    });
    setHi(rows.length ? 0 : -1);
  }
  function setHi(i) { hi = i; rows.forEach(function (r, k) { r.classList.toggle("is-hi", k === i); }); if (rows[i]) { input.setAttribute("aria-activedescendant", rows[i].id); rows[i].scrollIntoView({ block: "nearest" }); } else input.removeAttribute("aria-activedescendant"); }
  function askServer(q) {
    q = q.trim().toLowerCase(); clearTimeout(timer);
    if (q.length < 2) { server = { q: "", people: [], journal: [], modules: [] }; return; }
    timer = setTimeout(function () {
      fetch("/api/search?q=" + encodeURIComponent(q) + "&lang=" + I.lang).then(function (r) { return r.json(); }).then(function (j) { if (input.value.trim().toLowerCase() !== q) return; server = { q: q, people: j.people || [], journal: j.journal || [], modules: j.modules || [] }; var keep = hi; render(input.value); if (keep >= 0 && keep < rows.length) setHi(keep); }).catch(function () {});
    }, 160);
  }
  function ensureCatalogue(then) {
    if (window.__catalogue || document.querySelector('script[src^="/assets/catalogue.js"]')) { then(); return; }
    var s = document.createElement("script"); s.src = "/assets/catalogue.js"; s.onload = then; s.onerror = then; document.head.appendChild(s);
  }
  function build() {
    if (dlg) return;
    dlg = el("dialog", "pick palette"); dlg.id = "palette"; dlg.setAttribute("aria-label", I.t("search.label", "Search the platform"));
    var box = el("div", "pick__box"), head = el("div", "palette__head"); head.appendChild(el("span", "palette__g", "⌕"));
    input = el("input", "palette__in"); input.type = "search"; input.placeholder = I.t("search.placeholder", "Pages, modules, tools, people, journal…"); input.setAttribute("aria-label", I.t("search.label", "Search the platform")); input.setAttribute("role", "combobox"); input.setAttribute("aria-expanded", "true"); input.setAttribute("aria-controls", "palette-list"); input.setAttribute("aria-autocomplete", "list"); input.autocomplete = "off"; input.spellcheck = false;
    head.appendChild(input); box.appendChild(head);
    list = el("div", "palette__list"); list.id = "palette-list"; list.setAttribute("role", "listbox"); list.setAttribute("aria-label", I.t("search.label", "Search the platform")); box.appendChild(list);
    none = el("p", "palette__none"); none.setAttribute("role", "status"); box.appendChild(none);
    box.appendChild(el("p", "palette__foot", I.t("search.foot", "↑ ↓ move · Enter opens · Esc closes · we keep no record of what you type")));
    dlg.appendChild(box); document.body.appendChild(dlg);
    input.addEventListener("input", function () { render(input.value); askServer(input.value); });
    input.addEventListener("keydown", function (e) {
      if (e.key === "ArrowDown") { e.preventDefault(); if (rows.length) setHi(Math.min(hi + 1, rows.length - 1)); }
      else if (e.key === "ArrowUp") { e.preventDefault(); if (rows.length) setHi(Math.max(hi - 1, 0)); }
      else if (e.key === "Enter") { e.preventDefault(); if (rows[hi]) location.href = rows[hi].getAttribute("href"); }
      else if (e.key === "Escape" && !e.isComposing) { e.preventDefault(); close(); }   // sonst leert das erste Esc nur das Feld (Chromium, Firefox); wer gerade Zeichen zusammensetzt, bricht damit nur das ab
      else if (e.key === "Home") { e.preventDefault(); setHi(0); } else if (e.key === "End") { e.preventDefault(); setHi(rows.length - 1); }
    });
    dlg.addEventListener("click", function (e) { if (e.target === dlg) close(); });
    dlg.addEventListener("close", function () { input.value = ""; });
  }
  // Das Fenster ist sofort da, die Liste der Module kommt nach (2026-12-27). Vorher ging es erst auf, wenn sie geladen war, und was man bis dahin tippte, war weg.
  function open() {
    build(); if (!dlg.open) dlg.showModal();
    input.value = ""; render(""); input.focus();
    ensureCatalogue(function () { render(input.value); });
  }
  function close() { if (dlg && dlg.open) dlg.close(); }
  function toggle() { if (dlg && dlg.open) close(); else open(); }
  document.addEventListener("keydown", function (e) { if ((e.metaKey || e.ctrlKey) && (e.key === "k" || e.key === "K")) { e.preventDefault(); toggle(); } });
  // Die Taste so zeigen, wie sie auf dem Gerät heisst: ⌘K nur auf Apple, sonst Ctrl K.
  var apple = /Mac|iPhone|iPad|iPod/.test(navigator.platform || navigator.userAgent || "");
  // Der Hinweis steht als Attribut am <kbd> und wird vom Stylesheet gezeichnet, nicht als Text in den Knopf geschrieben
  // (vierte Runde, dritte Prüfung N5): sonst zählt «Ctrl K» zu dem, was sichtbar auf dem Knopf steht, und der Name des
  // Knopfes («Search the platform») enthält es nicht (WCAG 2.5.3). Das Kürzel selbst steht in aria-keyshortcuts.
  Array.prototype.forEach.call(document.querySelectorAll("[data-search] kbd"), function (k) { k.textContent = ""; k.setAttribute("data-kbd", apple ? "⌘K" : I.t("search.ctrlK", "Ctrl K")); });
  Array.prototype.forEach.call(document.querySelectorAll("[data-search]"), function (b) { b.addEventListener("click", function (e) { e.preventDefault(); open(); }); });
  window.__search = { open: open, close: close };
})();
