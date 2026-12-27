/* profile.js — /p/<id>: das öffentliche Profil einer Person, als Portfolio.
 *
 * Ohne Marke lesbar. Kopf mit Bild, Name und Einzeiler, darunter Stand,
 * Beitritt, Ort, Rolle und Sprachen; ein Zahlenband mit dem, was sich belegen
 * lässt; die Biographie als Prosa; die veröffentlichten Module als
 * Schaufenster, angereichert aus dem Katalog per Slug; die öffentlichen
 * Journaleinträge als Zeitleiste. Vorher drei Karten untereinander
 * (umgebaut 2026-09-10, Wunsch des Eigentümers: «wie eine Portfolio-Übersicht»).
 * Texte über I18N.t (i18n, 2026-12-01). */
(function () {
  "use strict";
  var I = window.I18N, t = I.t, tn = I.tn;
  var host = document.getElementById("profile"); if (!host) return;
  // Zwei Adressen für dieselbe Seite: /p/<id> ist die feste, /contributors/<name>
  // die lesbare. Wer über die Nummer kommt, landet in der Adresszeile auf dem Namen.
  var id = (location.pathname.match(/^\/p\/(\d{1,12})$/) || [])[1];
  var slug = (location.pathname.match(/^\/contributors\/([a-z0-9_-]{1,80})$/) || [])[1];
  // Gezeichnet wird, sobald das Wörterbuch feststeht; für en sofort und synchron, wie vorher.
  I.ready(function () {
  var WORDS = { collector: t("profile.standing.collector", "collector"), contributor: t("profile.standing.contributor", "contributor"), reviewer: t("profile.standing.reviewer", "team"), owner: t("profile.standing.owner", "owner") };
  var ROLES = { teacher: t("profile.role.teacher", "Teacher"), student: t("profile.role.student", "Student"), parent: t("profile.role.parent", "Parent"), "social-worker": t("profile.role.socialWorker", "Social worker"), developer: t("profile.role.developer", "Developer"), researcher: t("profile.role.researcher", "Researcher"), other: t("profile.role.other", "Other") };
  var LANGS = window.__languages || [];
  function el(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }
  function langName(c) { for (var i = 0; i < LANGS.length; i++) if (LANGS[i][0] === c) return LANGS[i][2] || LANGS[i][1]; return c; }
  function day(iso) { return iso ? String(iso).slice(0, 10) : ""; }
  // Datum als TT.MM.JJJJ (Eigentümer, 2026-11-07).
  function dmy(iso) { var d = day(iso); return d ? I.date(d, "day", d.slice(8, 10) + "." + d.slice(5, 7) + "." + d.slice(0, 4)) : ""; }
  // Tage wie auf /me: heute, gestern, dann das Datum.
  function dayLabel(iso) { var d = day(iso), today = new Date().toISOString().slice(0, 10), yest = new Date(Date.now() - 864e5).toISOString().slice(0, 10); return d === today ? t("profile.day.today", "Today") : d === yest ? t("profile.day.yesterday", "Yesterday") : dmy(d); }
  // Vorschau eines PDF im Rahmen: die API liefert mit ?inline=1 statt als Anhang,
  // die CSP erlaubt frame-src 'self'. Ein Dialog für die ganze Seite, Inhalt je Klick.
  var pdfDlg = null;
  function openPdf(url, title) {
    if (!pdfDlg) {
      pdfDlg = el("dialog", "pdfdlg");
      var box = el("div", "pdfdlg__box");
      box.appendChild(el("h2", "pdfdlg__title", ""));
      var frame = el("iframe", "pdfdlg__frame"); frame.title = t("profile.pdf.frame", "PDF preview"); box.appendChild(frame);
      var foot = el("div", "pdfdlg__foot");
      var open = el("a", null, t("profile.pdf.open", "Open in a new tab ↗")); open.target = "_blank"; open.rel = "noopener"; foot.appendChild(open);
      foot.appendChild(el("a", null, t("profile.pdf.download", "Download")));
      var close = el("button", null, t("profile.pdf.close", "Close")); close.type = "button"; close.addEventListener("click", function () { pdfDlg.close(); }); foot.appendChild(close);
      box.appendChild(foot); pdfDlg.appendChild(box);
      pdfDlg.addEventListener("click", function (ev) { if (ev.target === pdfDlg) pdfDlg.close(); });
      pdfDlg.addEventListener("close", function () { frame.src = "about:blank"; });
      document.body.appendChild(pdfDlg);
    }
    pdfDlg.querySelector(".pdfdlg__title").textContent = title;
    pdfDlg.querySelector(".pdfdlg__frame").src = url + "?inline=1";
    var links = pdfDlg.querySelectorAll(".pdfdlg__foot a"); links[0].href = url + "?inline=1"; links[1].href = url;
    pdfDlg.showModal();
  }
  function block(eyebrow, h, sub) { var s = el("section", "block"); if (eyebrow) s.appendChild(el("span", "eyebrow", eyebrow)); if (h) s.appendChild(el("h1", "work__h", h)); if (sub) s.appendChild(el("p", "work__sub work__sub--wide", sub)); host.appendChild(s); return s; }
  // Der Katalog liefert Bereich, Vorspann, Umfang und Stand zu einem Slug.
  function catalogue(slug) {
    var cat = window.__catalogue || {};
    for (var s in cat) { var list = (cat[s] || {}).list || []; for (var i = 0; i < list.length; i++) if (list[i].slug === slug) return list[i]; }
    return null;
  }

  if (!id && !slug) { block(t("profile.eyebrow", "Profile"), t("profile.none.title", "No such profile"), t("profile.none.sub", "The address needs a number, like /p/2, or a name, like /contributors/anna_meier.")); return; }
  fetch(slug ? "/api/profiles/slug/" + slug : "/api/profiles/" + id).then(function (r) { return r.json().then(function (j) { return { s: r.status, j: j }; }); }).then(function (r) {
    if (r.s !== 200) { block(t("profile.eyebrow", "Profile"), t("profile.notPublic.title", "No public profile here"), t("profile.notPublic.sub", "Either the address is wrong, or the person has not switched their public page on.")); return; }
    var p = r.j.profile, pr = p.profile || {};
    document.title = p.name + " | entrosana";
    if (p.slug) {
      var canon = "https://entrosana.app/contributors/" + p.slug;
      // /p/<id> und Adressen von früher mit Bindestrich zeigen die gültige Form in der Adresszeile
      if (slug !== p.slug) { try { history.replaceState(null, "", "/contributors/" + p.slug); } catch (e) {} }
      var lc = document.querySelector('link[rel="canonical"]') || document.head.appendChild(el("link")); lc.rel = "canonical"; lc.href = canon;
      var og = document.querySelector('meta[property="og:url"]') || document.head.appendChild(el("meta")); og.setAttribute("property", "og:url"); og.content = canon;
      var ot = document.querySelector('meta[property="og:title"]') || document.head.appendChild(el("meta")); ot.setAttribute("property", "og:title"); ot.content = p.name + " | entrosana";
    }
    var sec = block(null, null, null);

    // Kopf. Der Einzeiler ist die Überschrift; fehlt er, springt die Rolle ein,
    // und dann steht sie in der Zeile darunter nicht ein zweites Mal.
    var hero = el("div", "hero"), av = el("div", "hero__av");
    if (p.avatar) { var img = el("img"); img.src = "/api/avatars/" + p.id + "?v=" + encodeURIComponent(p.avatar); img.alt = ""; av.appendChild(img); }
    else av.textContent = p.name.trim().charAt(0).toUpperCase();
    hero.appendChild(av);
    var mid = el("div"); mid.appendChild(el("h1", "hero__name", p.name));
    var role = ROLES[pr.role] || pr.role || "";
    var line = pr.about || [role, pr.org].filter(Boolean).join(" · ");
    if (line) mid.appendChild(el("p", "hero__line", line));
    var meta = el("div", "hero__meta");
    meta.appendChild(el("span", "tag", WORDS[p.standing] || p.standing));
    meta.appendChild(el("span", null, t("profile.meta.since", "on the platform since {date}", { date: dmy(p.since) })));
    if (pr.place) meta.appendChild(el("span", null, pr.place));
    if (pr.about && role) meta.appendChild(el("span", null, [role, pr.org].filter(Boolean).join(" · ")));
    if (pr.langs && pr.langs.length) meta.appendChild(el("span", null, pr.langs.map(langName).join(" · ")));
    mid.appendChild(meta); hero.appendChild(mid);
    var act = el("div", "hero__act");
    // Ein Knopf «Contact contributor» (Eigentümer, 2026-11-07). Mit öffentlicher
    // Adresse aus /me geht die Mail direkt an die Person; ohne läuft sie über die
    // Hub-Adresse, denn die Anmeldeadresse bleibt privat, wie auf /me versprochen.
    var cb = el("a", "btn", t("profile.contact.button", "Contact contributor"));
    if (p.contact) { cb.href = "mailto:" + p.contact + "?subject=" + encodeURIComponent(t("profile.contact.subject", "Via the entrosana platform")); act.appendChild(cb); act.appendChild(el("span", "hero__contact muted", p.contact)); }
    else { cb.href = "mailto:info@entrosana.com?subject=" + encodeURIComponent(t("profile.contact.subjectHub", "For {name} (entrosana platform)", { name: p.name })); act.appendChild(cb); act.appendChild(el("span", "hero__contact muted", t("profile.contact.via", "via info@entrosana.com"))); }
    hero.appendChild(act); sec.appendChild(hero);

    // Zahlenband: nur, was öffentlich belegbar ist. Aufzeichnungen liegen auf
    // dem Gerät der Person und stehen deshalb nicht hier.
    var fmt = function (b) { return b >= 1048576 ? (b / 1048576).toFixed(b >= 10485760 ? 0 : 1) + " MB" : b >= 1024 ? Math.round(b / 1024) + " KB" : b + " B"; };
    var facts = el("div", "facts2");
    // Die Sprachen stehen schon im Kopf; ihre Zahl hier nicht nochmals (Eigentümer, 2026-11-07).
    // Seit 2026-12-27 stehen hier nur noch Zahlen, die etwas sagen: «0 published» fällt weg, und die Dateien haben
    // unten einen eigenen Abschnitt (vorher standen sie als fette Titel zwischen den Zahlen).
    [p.modules.length ? [String(p.modules.length), t("profile.facts.published", "published")] : null, [dmy(p.since), t("profile.facts.since", "on the platform since")],
     p.journal.length ? [String(p.journal.length), tn("profile.facts.entries", p.journal.length, "public entry", "public entries")] : null
    ].forEach(function (f) { if (!f) return; var d = el("div", "fact2"); d.appendChild(el("b", null, f[0])); d.appendChild(el("span", null, f[1])); facts.appendChild(d); });
    sec.appendChild(facts);

    // Portfolio (Eigentümer 2026-12-27: «clear field for links, pdfs, works papers and informations»): jeder Teil hat
    // eine Überschrift und steht nur da, wenn er etwas enthält. Reihenfolge: About, Documents, Links, Contributions, Journal.
    function part(title, right) { var s = el("div", "psect"), h = el("div", "psect__h"); h.appendChild(el("h2", null, title)); if (right) h.appendChild(el("span", null, right)); s.appendChild(h); sec.appendChild(s); return s; }

    // Biographie als Prosa, mit Zeilenumbrüchen.
    if (pr.bio) part(t("profile.about.title", "About")).appendChild(el("p", "bio", pr.bio));

    // Dokumente: die öffentlichen Dateien als Liste. Oben die Beschriftung, die die Person gesetzt hat, sonst der Name
    // ohne Endung; darunter Art und Grösse. PDF (Eigentümer, 2026-11-07): ein Klick öffnet die Vorschau im Rahmen; der
    // Verweis bleibt der Download, für Mittel- und Strg-Klick und ohne Skript.
    if (p.files && p.files.length) {
      var dl = el("div", "rowlist"); part(t("profile.docs.title", "Documents"), tn("profile.docs.count", p.files.length, "{count} file", "{count} files", { count: p.files.length })).appendChild(dl);
      p.files.forEach(function (f) {
        var url = "/api/files/" + p.id + "/" + f.id + "/" + encodeURIComponent(f.name);
        var ext = f.name.indexOf(".") > 0 ? f.name.split(".").pop() : t("profile.file.noExt", "file"), pdf = f.type === "application/pdf";
        var a = el("a", "row2"); a.href = url;
        a.appendChild(el("span", "row2__t", f.label || f.name.replace(/\.[a-z0-9]{1,8}$/i, "").replace(/[_-]+/g, " ")));
        a.appendChild(el("span", "row2__s", ext.toUpperCase() + " · " + fmt(f.size)));
        a.appendChild(el("span", "row2__m", pdf ? t("profile.file.preview", "preview") : t("profile.file.download", "download")));
        if (pdf) a.addEventListener("click", function (ev) { if (ev.button !== 0 || ev.ctrlKey || ev.metaKey || ev.shiftKey) return; ev.preventDefault(); openPdf(url, f.label || f.name); });
        dl.appendChild(a);
      });
    }

    // Verweise: heute die Website aus dem Profil; der Abschnitt ist der Ort für weitere.
    if (pr.website) {
      var ll = el("div", "rowlist"); part(t("profile.links.title", "Links")).appendChild(ll);
      var w = el("a", "row2"); w.href = pr.website; w.rel = "noopener";
      w.appendChild(el("span", "row2__t", t("profile.links.website", "Website"))); w.appendChild(el("span", "row2__s", pr.website.replace(/^https:\/\//, ""))); w.appendChild(el("span", "row2__m", "↗"));
      ll.appendChild(w);
    }

    // Schaufenster.
    if (p.modules.length) {
      var ps = part(t("profile.contrib.title", "Contributions"), t("profile.contrib.count", "{n} published", { n: p.modules.length }));
      ps.appendChild(el("p", "psect__s", t("profile.contrib.sub", "Modules under this name. Each one opens as a lesson you can run.")));
      // Dieselbe Karte wie auf /modules: cards.js zeichnet sie, der Katalog liefert
      // den Eintrag per Slug. Fehlt er dort, bleibt eine karge Karte aus dem, was
      // die API weiss (Titel, Slug, Datum).
      var show = el("div", "cards");
      p.modules.forEach(function (m) {
        var c = catalogue(m.slug) || { slug: m.slug, title: m.title, lede: "", track: "", meta: t("profile.card.published", "published {date}", { date: I.date(m.published, "day", day(m.published)) }) };
        if (window.__moduleCard) show.appendChild(window.__moduleCard("modules", c));
        else { var a = el("a", "mcard"); a.href = "/modules/" + m.slug; a.appendChild(el("p", "mcard__t", m.title)); show.appendChild(a); }
      });
      ps.appendChild(show);
    }

    // Journal als Zeitleiste.
    if (p.journal.length) {
      var js = part(t("profile.journal.title", "Journal"), t("profile.journal.sub", "public entries"));
      var tl = el("div", "tl");
      p.journal.forEach(function (e) {
        var d = el("div", "tl__d"); d.id = "j" + e.id;
        d.appendChild(el("span", "tl__k", dayLabel(e.created) + (e.updated ? " · " + t("profile.journal.edited", "edited") : "")));
        d.appendChild(el("p", "tl__t", e.text)); tl.appendChild(d);
      });
      js.appendChild(tl);
    }
    if (location.hash) { var target = document.getElementById(location.hash.slice(1)); if (target) target.scrollIntoView(); }
  }).catch(function () { block(t("profile.eyebrow", "Profile"), t("profile.unreachable.title", "Not reachable"), t("profile.unreachable.sub", "The platform's server is not reachable right now.")); });
  });
})();
