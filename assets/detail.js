/* Unterseite eines Katalogeintrags, für beide Abteilungen. Der Pfad sagt
   alles: /modules/<slug> und /tools/<slug>. Jeder Slug steht als eigener
   Eintrag in ROUTES und zeigt auf dieselbe Datei — die Allowlist in serve.mjs
   bleibt damit unangetastet, es wird nie ein Pfad aus der Anfrage gebaut.
   Texte über I18N.t (i18n, 2026-12-01); gezeichnet in I.ready, für en sofort und synchron. */
(function () {
  var I = window.I18N;
  var host = document.getElementById("detail");
  if (!host) return;
  var cat = window.__catalogue || {};

  var parts = location.pathname.replace(/^\/|\/$/g, "").split("/");
  var section = parts[0], slug = parts[1] || "";
  var data = cat[section];
  var e = null;
  if (data) data.list.forEach(function (x) { if (x.slug === slug) e = x; });

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function own(tag, cls, text) { return I.asEnglish(el(tag, cls, text)); }   // ein Text des Eintrags selbst: steht er noch englisch da, sagt es das Element (i18n.js)
  function block() { var s = el("section", "block hair"); host.appendChild(s); return s; }
  function fsClass(key) {
    if (!e) return "";
    var row = (window.__catalogueSizes || {})[e.slug] || {};
    var s = row[key];
    if (!s || s === "md") return "";
    return " fs-" + s;
  }

  I.ready(function () {
  if (!e) {
    var b = block();
    b.appendChild(el("span", "eyebrow", I.t("detail.notFound.eyebrow", "Not found")));
    b.appendChild(el("h1", "work__h", I.t("detail.notFound.title", "Nothing here under that name.")));
    var back = el("a", "btn", data ? I.t("detail.notFound.backTo", "Back to {title}", { title: data.title }) : I.t("detail.notFound.backWorkspace", "Back to the workspace"));
    back.href = data ? "/" + section : "/workspace";
    b.appendChild(back);
    return;
  }

  var trackName = e.track;
  data.tracks.forEach(function (t) { if (t.id === e.track) trackName = t.short || t.name; });
  var seed = (window.__seeds && window.__seeds[e.seed]) || null;

  document.title = e.title + " | entrosana";
  var crumb = document.querySelector(".crumb");
  if (crumb) {
    crumb.textContent = "";
    var up = own("a", "crumb__up", data.title);
    up.href = "/" + section;
    crumb.appendChild(up);
    crumb.appendChild(document.createTextNode(" ")); crumb.appendChild(el("i", null, "/")); crumb.appendChild(document.createTextNode(" "));   // <i> wie auf den anderen Seiten: am Tablet fällt es mit dem Namen weg (app.css)
    crumb.appendChild(own("b", null, e.title));
  }

  // Kopf
  var b1 = block();
  var sectionName = I.lang === "en" ? data.title.toLowerCase() : data.title;   // im Deutschen steht ein Hauptwort gross (K11, T9f)
  var back2 = el("a", "mod__back", I.t("detail.backAll", "‹ All {section}", { section: sectionName }));
  back2.href = "/" + section;
  b1.appendChild(back2);
  var head = el("div", "mcard__head");
  head.appendChild(own("span", "chip chip--head", trackName));
  var STATE = { finished: ["note--ok", I.t("detail.state.finished", "finished")], available: ["note--ok", I.t("detail.state.finished", "finished")], running: ["note--ok", I.t("detail.state.running", "running")],
                development: ["note--dev", I.t("detail.state.development", "still in development")], idea: ["note--idea", I.t("detail.state.idea", "only an idea")] };
  if (STATE[e.state]) {
    var led = el("span", "note " + STATE[e.state][0]);
    led.appendChild(el("span", "led"));
    led.appendChild(document.createTextNode(STATE[e.state][1]));
    head.appendChild(led);
  }
  b1.appendChild(head);
  b1.appendChild(own("h1", "work__h" + fsClass("title"), e.title));
  if (e.who) b1.appendChild(own("p", "mod__who" + fsClass("who"), e.who));
  if (e.by) {
    var byText = function (name) { return I.t("detail.by", "Contributed by {name}", { name: name }) + (e.updated ? " · " + I.t("detail.lastUpdate", "last update {date}", { date: I.date(e.updated, "day", e.updated) }) : ""); };
    var byLine = el("p", "mod__by", byText(e.by)); b1.appendChild(byLine);
    // Stellt die öffentliche Seite einer der Beitragenden eine Organisation vor, steht das Wort beim Namen, wie auf der
    // Seite selbst und auf der Karte (028, 2026-12-27; siehe byNames in cards.js). Sonst bleibt die Zeile, wie sie ist.
    if (section === "modules") fetch("/api/modules/meta").then(function (r) { return r.json(); }).then(function (j) {
      var l = (((j || {}).items || {})[e.slug] || {}).contributors || [];
      if (!l.some(function (p) { return p.kind === "organisation"; })) return;
      byLine.textContent = byText(l.map(function (p) { return p.kind === "organisation" ? I.t("name.organisation", "{name} (organisation)", { name: p.name }) : p.name; }).filter(Boolean).join(", "));
    }).catch(function () { /* ohne Antwort bleibt der Name aus dem Katalog */ });
  }
  b1.appendChild(own("p", "mod__lede" + fsClass("lede"), e.lede));
  if (e.draft) {
    b1.appendChild(el("p", "draftnote",
      I.t("detail.draftNote", "Draft page — the wording below is a placeholder until it is replaced.")));
  }

  // Zum Mitnehmen. Steht seit 2026-12-26 gleich unter dem Kopf, weil es der Grund ist, warum
  // jemand die Seite offen hat: vorher lagen Folien und Arbeitsblatt anderthalb Bildschirme tiefer.
  if (e.downloads && e.downloads.length) {
    var bd = block();
    bd.appendChild(el("span", "eyebrow", I.t("detail.downloads.eyebrow", "Take it with you")));
    // Dateien aus einem Vorschlag liegen dort, wo die Person sie abgelegt hat (publish.mjs); der Satz nannte immer entrosana.com (2026-12-28).
    var hosts = [];
    e.downloads.forEach(function (g) { g.files.forEach(function (f) { try { var h = new URL(f[1], location.href).host; if (h && hosts.indexOf(h) < 0) hosts.push(h); } catch (x) { /* keine Adresse */ } }); });
    if (hosts.length) bd.appendChild(el("p", "work__sub measure", I.t("detail.downloads.where", "The files sit on {hosts}.", { hosts: hosts.join(", ") })));
    e.downloads.forEach(function (g) {
      bd.appendChild(own("p", "dl__lang", g.lang));
      var row = el("div", "actions");
      g.files.forEach(function (f, i) {
        var a = own("a", i ? "btn btn--ghost" : "btn", f[0]);
        a.href = f[1];
        row.appendChild(a);
      });
      bd.appendChild(row);
    });
  }

  // Was es ist. Nur, wenn es Text gibt: die drei Checklisten unter /tools tragen keinen,
  // und eine Zwischenüberschrift über nichts ist ein Fehler (2026-10-31).
  if ((e.about && e.about.trim()) || e.note) {
    var b2 = block();
    b2.appendChild(el("span", "eyebrow", I.t("detail.about.eyebrow", "What it is")));
    if (e.about && e.about.trim()) b2.appendChild(own("p", "measure" + (e.draft ? " draft" : "") + fsClass("about"), e.about));
    if (e.note) b2.appendChild(own("p", "hint" + fsClass("note"), e.note));
  }

  // Eckdaten
  if (e.facts && e.facts.length) {
    var b3 = block();
    b3.appendChild(el("span", "eyebrow", I.t("detail.facts.eyebrow", "At a glance")));
    var dl = el("dl", "facts" + (e.draft ? " draft" : ""));
    e.facts.forEach(function (p) {
      var d = el("div");
      d.appendChild(own("dt", null, p[0]));
      d.appendChild(own("dd", null, p[1]));
      dl.appendChild(d);
    });
    b3.appendChild(dl);
  }

  // Ablauf aus dem Seed — keine zweite Fassung derselben Schritte
  if (seed && seed.steps && seed.steps.length) {
    // Zwei Ebenen (2026-10-31, wie /guidelines), seit 2026-12-30 von Anfang an offen: ein Klick auf die Zeile schliesst die
    // Liste. Geschlossen stehen der erste Schritt und die Zahl da, offen nur die Zahl (app.css), der Schritt folgt ja gleich.
    var b4 = block();
    b4.appendChild(el("span", "eyebrow", I.t("detail.steps.eyebrow", "How it is prepared")));
    var folds = el("div", "folds"), fold = el("details", "fold fold--steps"), sm = el("summary"); fold.open = true;
    var first = el("b", null, "1. "); first.appendChild(own("span", null, seed.steps[0].t)); sm.appendChild(first);
    sm.appendChild(el("span", null, I.tn("detail.steps.summary", seed.steps.length, "one step", "{count} steps")));
    fold.appendChild(sm);
    var ol = el("ol", "steps fold__body");
    seed.steps.forEach(function (s) {
      var li = el("li");
      li.appendChild(own("b", null, s.t));
      li.appendChild(own("span", null, s.n));
      ol.appendChild(li);
    });
    fold.appendChild(ol); folds.appendChild(fold); b4.appendChild(folds);
  }

  // Was bleibt
  if (e.gets && e.gets.length) {
    var b5 = block();
    b5.appendChild(el("span", "eyebrow", I.t("detail.gets.eyebrow", "What you get")));
    var ul = el("ul", "measure" + (e.draft ? " draft" : ""));
    e.gets.forEach(function (g) { ul.appendChild(own("li", null, g)); });
    b5.appendChild(ul);
  }

  // Handlungen
  var b6 = block();
  var act = el("div", "actions");
  if (e.seed) {
    var open = el("a", "btn", I.t("detail.openChecklist", "Open the checklist"));
    open.href = "/project?p=" + e.seed;
    act.appendChild(open);
  }
  if (e.repo) {
    var repo = el("a", "btn", I.t("detail.openRepo", "Open the repository"));
    repo.href = e.repo;
    act.appendChild(repo);
  }
  // Punkte und Meldung (2026-09-09): ein Punkt je Konto, umschaltbar; Meldungen gehen per Formular an sygnif@.
  var bp = block(); bp.appendChild(el("span", "eyebrow", I.t("detail.points.eyebrow", "Your word on it")));
  var ptbar = el("div", "ptbar"), ptn = el("span", "note", "…"), ptb = el("button", "btn btn--ghost", I.t("detail.points.give", "Give a point")); ptb.type = "button";
  var tok = null; try { var tk = JSON.parse(localStorage.getItem("entrosana-app:token") || "null"); tok = tk && tk.expires > new Date().toISOString() ? tk : null; } catch (er) {}
  function paintPoints(n, mine) { ptn.textContent = I.tn("detail.points.count", n, "{count} point", "{count} points"); ptb.textContent = mine ? I.t("detail.points.takeBack", "Take your point back") : I.t("detail.points.give", "Give a point"); ptb.className = "btn " + (mine ? "btn--ghost" : ""); }
  fetch("/api/points", { headers: tok ? { Authorization: "Bearer " + tok.token } : {} }).then(function (r) { return r.json(); })
    .then(function (j) { paintPoints((j.counts || {})[e.slug] || 0, (j.mine || []).indexOf(e.slug) >= 0); }).catch(function () { ptn.textContent = ""; });
  ptb.addEventListener("click", function () {
    if (!tok) { location.href = "/me"; return; }
    fetch("/api/modules/" + e.slug + "/point", { method: "POST", headers: { Authorization: "Bearer " + tok.token } }).then(function (r) { return r.json(); })
      .then(function (j) { if (j.ok) paintPoints(j.points, j.mine); else ptn.textContent = I.sentence(I.said(j)) || I.t("detail.points.notSaved", "not saved"); }).catch(function () { ptn.textContent = I.t("detail.points.unreachable", "not reachable"); });
  });
  ptbar.appendChild(ptb); ptbar.appendChild(ptn);
  // Ein Wort je Sache (2026-10-31); je Sache ein ganzer Satz, damit er sich übersetzen lässt (2026-12-01).
  var REPORT = { tools: I.t("detail.report.tool", "Report this tool"), modules: I.t("detail.report.module", "Report this module"), contribute: I.t("detail.report.checklist", "Report this checklist") }[section] || I.t("detail.report.page", "Report this page");
  var ASK = { tools: I.t("detail.ask.tool", "Ask about this tool"), contribute: I.t("detail.ask.checklist", "Ask about this checklist") }[section] || I.t("detail.ask.page", "Ask about this page");
  var rep = el("a", "btn btn--quiet", REPORT); rep.href = "/request?kind=report&module=" + encodeURIComponent(e.slug); ptbar.appendChild(rep);
  // Wer das Modul bearbeiten darf (Beitragende, Team), bekommt den Weg dorthin (2026-09-09).
  if (tok) {
    fetch("/api/me/modules/" + e.slug, { headers: { Authorization: "Bearer " + tok.token } }).then(function (r) { if (r.status !== 200) return; var ed = el("a", "btn btn--ghost", I.t("detail.editModule", "Edit this module")); ed.href = "/me/modules#" + e.slug; ptbar.appendChild(ed); }).catch(function () {});
  }
  bp.appendChild(ptbar);
  bp.appendChild(el("p", "fine", tok ? I.t("detail.points.hint", "One point per account. A report goes, with the reason you give, to sygnif@entrosana.com, a mailbox that a large language model (LLM) can read.") : I.t("detail.points.hintSignIn", "Sign in to give a point. A report goes, with the reason you give, to sygnif@entrosana.com, a mailbox that a large language model (LLM) can read.")));

  var ask = el("a", (e.seed || e.repo) ? "btn btn--ghost" : "btn",
               section === "modules"
                 ? (e.downloads ? I.t("detail.ask.run", "Ask us to run it with you") : e.track === "onrequest" ? I.t("detail.ask.area", "Request a module in this area") : I.t("detail.ask.request", "Request this module"))   // die drei Gebietsseiten nennen kein Modul
                 : ASK);
  // Vorher zeigte «Ask about this tool» auf /contribute, auf einer Contribute-Seite also im Kreis.
  // Alles über /request des Hubs (2026-10-31); das Formular auf entrosana.com bleibt für Aussenstehende.
  ask.href = "/request?kind=" + (section === "modules" ? "module" : section === "tools" ? "tool" : section === "contribute" ? "contribute" : "other") + "&module=" + encodeURIComponent(e.slug);
  act.appendChild(ask);
  b6.appendChild(act);
  // Kein Hinweis «makes a copy … on this device» mehr (Eigentümer 2026-09-11: solche Vorspanne verwirren).

  // Nachbarn
  var others = data.list.filter(function (x) { return x.slug !== e.slug; }).slice(0, 3);
  if (others.length) {
    var b7 = block();
    b7.appendChild(el("span", "eyebrow", I.t("detail.more", "More in {section}", { section: sectionName })));
    var grid = el("div", "cards");
    others.forEach(function (o) {
      var a = el("a", "mcard");
      a.href = "/" + section + "/" + o.slug;
      a.appendChild(own("p", "mcard__t", o.title));
      // Die kurze Kennzeile, nicht die lange Einleitung (2026-10-31: die drei Gebietsabsätze standen sonst auf jeder Seite nochmals).
      if (o.who || o.meta) a.appendChild(own("p", "mcard__who", o.who || o.meta));
      grid.appendChild(a);
    });
    b7.appendChild(grid);
  }
  });
})();
