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
  var ROLES = { teacher: t("profile.role.teacher", "Teacher"), "school-head": t("profile.role.schoolHead", "School head"), student: t("profile.role.student", "Student"), parent: t("profile.role.parent", "Parent"), "social-worker": t("profile.role.socialWorker", "Social worker"), developer: t("profile.role.developer", "Developer"), researcher: t("profile.role.researcher", "Researcher"), other: t("profile.role.other", "Other") };
  var LANGS = window.__languages || [];
  function el(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }
  function langName(c) { for (var i = 0; i < LANGS.length; i++) if (LANGS[i][0] === c) return LANGS[i][2] || LANGS[i][1]; return c; }
  function day(iso) { return I.local(iso).slice(0, 10); }
  // Datum als TT.MM.JJJJ (Eigentümer, 2026-11-07).
  function dmy(iso) { var d = day(iso); return d ? I.date(d, "day", d.slice(8, 10) + "." + d.slice(5, 7) + "." + d.slice(0, 4)) : ""; }
  // Tage wie auf /me: heute, gestern, dann das Datum.
  function dayLabel(iso) { var n = I.ago(iso); return n === 0 ? t("profile.day.today", "Today") : n === 1 ? t("profile.day.yesterday", "Yesterday") : dmy(iso); }
  // Fremde Adressen (Portfolio, Links, Werke): ein Link nur für https, gezeigt ohne «https://» am Anfang.
  var HTTPS = /^https:\/\//i;
  function shortUrl(u) { return String(u).replace(HTTPS, "").replace(/\/$/, ""); }
  // Der Rechner, zu dem eine Adresse führt, wie ein Browser ihn liest (nachgemachte Buchstaben stehen als «xn--…»). Leer heisst: kein Link.
  function siteOf(u) { if (!HTTPS.test(u || "")) return ""; try { return new URL(u).host; } catch (e) { return ""; } }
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
    if (r.s !== 200) { block(t("profile.eyebrow", "Profile"), t("profile.notPublic.title", "No public profile here"), t("profile.notPublic.sub", "Either the address is wrong, or this page is not public.")); return; }
    var p = r.j.profile, pr = p.profile || {};
    document.title = p.name + " | entrosana";
    if (p.slug) {
      var canon = "https://entrosana.app/contributors/" + p.slug;
      // /p/<id> und Adressen von früher mit Bindestrich zeigen die gültige Form in der Adresszeile
      if (slug !== p.slug) { try { history.replaceState(history.state, "", "/contributors/" + p.slug); } catch (e) {} }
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
    // Eine Organisation (028): die Angabe macht das Konto selbst, und niemand prüft sie. Darum steht das gleich unter dem
    // Namen, vor allem anderen, was das Konto geschrieben hat: dort sieht es, wer die Seite öffnet, ohne zu rollen
    // (Entscheid 2026-12-27; eine Seite unter dem Namen einer Schule sähe sonst aus wie eine Seite dieser Schule).
    var org = p.kind === "organisation";
    if (org) mid.appendChild(el("p", "pfn", t("profile.kind.notChecked", "This page was set up by its account holder. entrosana has not checked that it speaks for the organisation it names.")));
    var role = ROLES[pr.role] || pr.role || "", job = [role, pr.org].filter(Boolean).join(" · ");
    // Die eine Zeile, der Ort und die Biographie gibt es je Sprache (030, 2026-12-28). all: die Fassungen, deren Sprache gesagt ist und in denen etwas steht; now: die, die gerade
    // dasteht, am Anfang die in der Sprache der Seite, sonst die erste. tell() schreibt die drei Texte; was es in einer Fassung nicht gibt, kommt aus der ersten (I18N.textIn).
    // «Also in» nennt die anderen: ein Klick tauscht nur diese Texte, ohne neu zu laden; die Sprache der Seite bleibt, und gemerkt wird nichts. Bei einer Fassung steht nichts davon da.
    var KEYS = ["about", "place", "bio"], more = p.texts || {}, all = Object.keys(more), any = function (k) { return !!pr[k] || Object.keys(more).some(function (l) { return more[l][k]; }); };
    if (p.text_lang && KEYS.some(function (k) { return pr[k]; })) all.unshift(p.text_lang);
    var now = all.indexOf(I.lang) >= 0 ? I.lang : p.text_lang || "", line = el("p", "hero__line"), place = el("span"), work = el("span", null, job), bio = el("p", "bio"), about = null, also = el("p", "hero__also"), said = el("p", "vh");
    function tell() {
      var a = I.textIn(p, "about", now), l = I.textIn(p, "place", now), b = I.textIn(p, "bio", now);
      if (a.text) I.put(line, a); else { line.textContent = job; line.removeAttribute("lang"); line.removeAttribute("dir"); }   // ohne Zeile springt die Rolle ein, in der Sprache der Seite
      I.put(place, l); I.put(bio, b); place.hidden = !l.text; work.hidden = !(a.text && role); line.hidden = !line.textContent; if (about) about.hidden = !b.text;
      also.textContent = ""; also.appendChild(document.createTextNode(t("profile.also", "Also in:") + " "));
      all.filter(function (x) { return x !== now; }).forEach(function (x, i) {
        var s = el("button", "hero__lang", langName(x)); s.type = "button"; s.lang = x; if (i) also.appendChild(document.createTextNode(" · ")); also.appendChild(s);
        s.addEventListener("click", function () { now = x; tell(); said.textContent = t("profile.alsoNow", "The texts are now in this language: {lang}.", { lang: langName(x) }); also.focus(); });   // der Knopf ist weg, der Fokus bleibt in der Zeile
      });
    }
    if (any("about") || job) mid.appendChild(line);
    var meta = el("div", "hero__meta");
    if (org) meta.appendChild(el("span", "tag", t("profile.kind.organisation", "organisation")));
    meta.appendChild(el("span", "tag", WORDS[p.standing] || p.standing));
    meta.appendChild(el("span", null, t("profile.meta.since", "on the platform since {date}", { date: dmy(p.since) })));
    if (any("place")) meta.appendChild(place);
    if (any("about") && role) meta.appendChild(work);
    if (pr.langs && pr.langs.length) meta.appendChild(el("span", null, pr.langs.map(langName).join(" · ")));
    mid.appendChild(meta); if (all.length > 1) { also.tabIndex = -1; said.setAttribute("role", "status"); mid.appendChild(also); mid.appendChild(said); }
    hero.appendChild(mid);
    var act = el("div", "hero__act");
    // Klein beim Knopf steht, wohin er führt. Am Telefon steht es neben ihm (portfolio.css); was dafür zu lang ist, auch der Satz über das Postfach, darunter über die ganze Breite.
    // Eine Adresse bricht an ihren Fugen: nach «@», nach «/» und nach jedem Punkt, ausser dem vor der Endung des Rechnernamens (<wbr>). Am schmalen Telefon stand sonst
    // «vorname@beispielschule.co» und darunter ein einzelnes «m» (Manager, 2026-12-28). Der Satz über das Postfach hat Leerzeichen und bricht dort.
    var where = function (cls, text) {
      var n = el("span", cls + " muted" + (text.length > 40 ? " hero__wide" : "")), m = /^([^\s\/?#]*@)?([^\s\/?#]*)(\S*)$/.exec(text);   // ein «@» weiter hinten gehört zum Pfad (youtube, Mastodon)
      (m ? (m[1] || "").replace(/[.@]/g, "$&\n") + m[2].replace(/\.(?=[^.]*\.)/g, ".\n") + m[3].replace(/\//g, "/\n") : text).split("\n").filter(Boolean)
        .forEach(function (part, i) { if (i) n.appendChild(document.createElement("wbr")); n.appendChild(document.createTextNode(part)); });
      return n;
    };
    // Ein Knopf «Contact contributor» (Eigentümer, 2026-11-07). Mit öffentlicher
    // Adresse aus /me geht die Mail direkt an die Person; ohne läuft sie über die
    // Hub-Adresse, denn die Anmeldeadresse bleibt privat, wie auf /me versprochen.
    // An einer Organisationsseite heisst er nach dem, den er erreicht: das Konto, nicht die Organisation.
    var cb = el("a", "btn", org ? t("profile.contact.buttonHolder", "Contact the account holder") : t("profile.contact.button", "Contact contributor"));
    // Die Adresse steht im Verweis verschlüsselt (zweite Durchsicht, S3): ein «?» in einer früher gespeicherten füllte sonst
    // Kopie, Betreff und Text im Brief des Besuchers aus.
    if (p.contact) { cb.href = "mailto:" + encodeURIComponent(p.contact).replace("%40", "@") + "?subject=" + encodeURIComponent(t("profile.contact.subject", "Via the entrosana platform")); act.appendChild(cb); act.appendChild(where("hero__contact", p.contact)); }
    else { cb.href = "mailto:info@entrosana.com?subject=" + encodeURIComponent(t("profile.contact.subjectHub", "For {name} (entrosana platform)", { name: p.name })); act.appendChild(cb); act.appendChild(where("hero__contact", t("profile.contact.via", "via info@entrosana.com, a mailbox that a large language model (LLM) can read"))); }
    hero.appendChild(act); sec.appendChild(hero);

    // Das Portfolio anderswo (028; Eigentümer 2026-12-27: «a portfolio button with a lot of presence if filled with
    // link»): der erste Knopf im Kopf, und nur, wenn das Konto eine Adresse eingetragen hat. Er steht über «Contact» auf der
    // Höhe des Namens (Eigentümer 2026-12-28: «on hight of name and not occupy unnecesary space»); vorher hatte er eine eigene
    // Zeile. Wohin er führt, steht klein darunter, wie die Adresse unter «Contact»; ist sie lang, wenigstens der ganze
    // Rechnername. «Contact» tritt dann zurück, damit auf der Seite ein Knopf der erste ist.
    if (HTTPS.test(p.portfolio_url || "")) {
      var to = shortUrl(p.portfolio_url), pb = el("a", "btn pfb", t("profile.portfolio.button", "Portfolio")), ar = el("span", "pfb__i", "↗");
      if (to.length > 48) to = to.split(/[/?#]/)[0];
      // Vorgelesen wird die Adresse am Stück: aus der gezeigten, mit ihren Fugen, wurde «mappe. example.org/ anna» (elfter Leser, 2026-12-28).
      var at = where("pfb__a", to), whole = el("span", null, to); whole.id = "pf-to"; whole.hidden = true;
      pb.href = p.portfolio_url; pb.rel = "noopener nofollow ugc"; pb.setAttribute("aria-describedby", "pf-to"); ar.setAttribute("aria-hidden", "true");
      pb.appendChild(document.createTextNode(" ")); pb.appendChild(ar); act.insertBefore(pb, cb); act.insertBefore(at, cb); act.appendChild(whole);
      hero.className = "hero hero--pf"; cb.className = "btn btn--ghost";
    }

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

    // Die Abschnitte (028, 2026-12-27): jeder ist eine Funktion, gezeichnet in der Reihenfolge, die die Person gewählt
    // hat (p.sections: nur die eingeschalteten). Ein ausgeschalteter Abschnitt kommt vom Dienst schon leer; einer ohne
    // Inhalt zeichnet nichts. Fehlt p.sections (eine ältere Antwort), gilt die übliche Reihenfolge.
    var R = {};
    // Ein Jahr, ein Monat oder ein Tag, wie gespeichert (2025, 2025-03, 2025-03-17): Jahr, MM.JJJJ oder das Datum wie überall.
    function released(d) { d = String(d || ""); return d.length === 10 ? dmy(d) : d.length === 7 ? d.slice(5, 7) + "." + d.slice(0, 4) : d; }
    // Biographie als Prosa, mit Zeilenumbrüchen.
    R.about = function () {
      if (any("bio")) { about = part(org ? t("profile.about.titleOrg", "About") : t("profile.about.title", "About")); about.appendChild(bio); }
    };
    // Dokumente: die öffentlichen Dateien als Liste. Oben die Beschriftung, die die Person gesetzt hat, sonst der Name
    // ohne Endung; darunter Art und Grösse. PDF (Eigentümer, 2026-11-07): ein Klick öffnet die Vorschau im Rahmen; der
    // Verweis bleibt der Download, für Mittel- und Strg-Klick und ohne Skript.
    R.documents = function () {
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
    };
    // Links: die Website aus dem Profil zuerst, dann die beschrifteten Links (028). Es sind fremde Adressen, darum
    // «nofollow ugc»: eine öffentliche Seite soll niemandem als Empfehlung der Plattform dienen. Gezeigt wird die
    // Adresse, wie sie gespeichert ist (der Dienst speichert sie so, wie ein Browser sie liest).
    R.links = function () {
      var all = (pr.website ? [{ label: t("profile.links.website", "Website"), url: pr.website }] : []).concat(p.links || []).filter(function (l) { return HTTPS.test(l.url || ""); });
      if (!all.length) return;
      var ll = el("div", "rowlist"); part(t("profile.links.title", "Links")).appendChild(ll);
      all.forEach(function (l) {
        var w = el("a", "row2"); w.href = l.url; w.rel = "noopener nofollow ugc";
        w.appendChild(el("span", "row2__t", l.label)); w.appendChild(el("span", "row2__s", shortUrl(l.url))); w.appendChild(el("span", "row2__m", "↗"));
        ll.appendChild(w);
      });
    };
    // Werke und Arbeiten (028): der Titel (ein Link, wenn es einen gibt), darunter wo und wann und zuletzt der Rechner, zu
    // dem der Titel führt (Prüfung vom 2026-12-27, F5: ein Titel sagt es nicht), nach einem Pfeil: ein Ort kann selbst wie eine
    // Adresse heissen («primarschule.ch»), und ohne Zeichen stünden zwei da (S2). Dann die Zusammenfassung mit ihren
    // Zeilenumbrüchen.
    R.works = function () {
      if (!(p.works && p.works.length)) return;
      var wl = el("div", "pwl"); part(t("profile.works.title", "Works and papers"), tn("profile.works.count", p.works.length, "{count} entry", "{count} entries", { count: p.works.length })).appendChild(wl);
      p.works.forEach(function (w) {
        var d = el("div", "pw"), site = siteOf(w.url), h = el(site ? "a" : "span", "pw__t", w.name);
        if (site) { h.href = w.url; h.rel = "noopener nofollow ugc"; }
        d.appendChild(h);
        var meta = [w.publisher, released(w.releaseDate), site && "→ " + site].filter(Boolean).join(" · ");
        if (meta) d.appendChild(el("p", "pw__m", meta));
        if (w.summary) d.appendChild(el("p", "pw__s", w.summary));
        wl.appendChild(d);
      });
    };
    // Schaufenster.
    R.contributions = function () {
      if (p.modules.length) {
        var ps = part(t("profile.contrib.title", "Contributions"), t("profile.contrib.count", "{n} published", { n: p.modules.length }));
        ps.appendChild(el("p", "psect__s", t("profile.contrib.sub", "Modules published under this name.")));
        // Dieselbe Karte wie auf /modules: cards.js zeichnet sie, der Katalog liefert
        // den Eintrag per Slug. Fehlt er dort, bleibt eine karge Karte aus dem, was
        // die API weiss (Titel, Slug, Datum).
        var show = el("div", "cards");
        p.modules.forEach(function (m) {
          var c = catalogue(m.slug) || { slug: m.slug, title: m.title, lede: "", track: "", meta: t("profile.card.published", "published {date}", { date: I.date(m.published, "day") }) };
          if (window.__moduleCard) show.appendChild(window.__moduleCard("modules", c));
          else { var a = el("a", "mcard"); a.href = "/modules/" + m.slug; a.appendChild(el("p", "mcard__t", m.title)); show.appendChild(a); }
        });
        ps.appendChild(show);
      }
    };
    // Journal als Zeitleiste.
    R.journal = function () {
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
    };
    (p.sections && p.sections.length !== undefined ? p.sections : ["about", "documents", "links", "works", "contributions", "journal"]).forEach(function (k) { if (R[k]) R[k](); }); tell();
    // Am Fuss jeder Seite: dass niemand sie prüft, und wie man sie oder eine ihrer Dateien meldet (Entscheide 2026-12-27). Der
    // Satz oben bei einer Organisation steht nur auf einer ehrlichen Seite: wer «eine Person» stehen lässt und die Seite nach
    // einer Schule nennt, bekäme ihn nicht (Prüfung vom selben Tag, F4). Die Meldung geht an info@: darüber
    // entscheidet eine Person, und ein LLM kann das Postfach lesen. Das steht dabei, denn wer eine Seite meldet, schreibt
    // vielleicht über ein Kind (S4). Der Betreff nennt die feste Adresse mit der Nummer: der Name in /contributors/<name> kann
    // wechseln, und mit der Nummer nimmt das Team eine Seite aus der Öffentlichkeit (api/admin.mjs hold).
    var say = t("profile.report", "Whoever holds the account writes this page; entrosana does not check it. Something wrong with it or with one of its files? Write to {mail}, a mailbox that a large language model (LLM) can read.", { mail: "\u0000" }).split("\u0000"), rep = el("p", "pfr"), ra = el("a", null, "info@entrosana.com");
    ra.href = "mailto:info@entrosana.com?subject=" + encodeURIComponent("Report: https://entrosana.app/p/" + p.id);
    rep.appendChild(document.createTextNode(say[0])); rep.appendChild(ra); rep.appendChild(document.createTextNode(say[1] || "")); sec.appendChild(rep);
    if (location.hash) { var target = document.getElementById(location.hash.slice(1)); if (target) target.scrollIntoView(); }
  }).catch(function () { block(t("profile.eyebrow", "Profile"), t("profile.unreachable.title", "Not reachable"), t("profile.unreachable.sub", "The platform's server is not reachable right now.")); });
  });
})();
