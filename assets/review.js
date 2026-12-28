/* Schlange für das Team (2026-09-09): Beiträge lesen und entscheiden, Bewerbungen
   freigeben — in der Gestaltung des Hubs, mit dem eigenen Konto (Eigentümer oder
   Prüfende). Die Konsole :8396 bleibt als zweiter Weg.
   Texte über I18N.t (i18n, 2026-12-01). */
(function () {
  var I = window.I18N, t = I.t, tn = I.tn;
  var host = document.getElementById("review");
  if (!host) return;
  var TOKEN_KEY = "entrosana-app:token";
  function el(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }
  function token() { try { var t = JSON.parse(localStorage.getItem(TOKEN_KEY) || "null"); return t && t.expires > new Date().toISOString() ? t : null; } catch (e) { return null; } }
  // Die Seite bleibt bei dem Konto, für das sie gezeichnet ist (2026-12-28), wie auf /me: first ist die Anmeldung der ersten Anfrage, und mit einer fremden geht nichts hinaus.
  var first;
  function mine() { var t = token(); if (first === undefined) first = t; return I.sameAccount(t, first) ? t : null; }
  function api(path, opts) {
    opts = opts || {}; var tk = mine(); var h = { Accept: "application/json" }; if (tk) h.Authorization = "Bearer " + tk.token; if (opts.body) h["Content-Type"] = "application/json";
    return fetch(path, Object.assign({ headers: h }, opts)).then(function (r) { return r.json().then(function (j) { return { s: r.status, j: j }; }, function () { return { s: r.ok ? 0 : r.status, j: {} }; }); });
  }
  function block(eyebrow, h, sub) { var s = el("section", "block hair"); if (eyebrow) s.appendChild(el("span", "eyebrow", eyebrow)); if (h) s.appendChild(el("h1", "work__h", h)); if (sub) s.appendChild(el("p", "work__sub work__sub--wide", sub)); host.appendChild(s); return s; }
  function when(iso) { return iso ? I.date(iso, "minute") : "—"; }
  // Gezeichnet wird, sobald das Wörterbuch feststeht; für en sofort und synchron, wie vorher.
  I.ready(function () {
  var WORDS = { received: t("review.state.received", "received, unconfirmed"), confirmed: t("review.state.confirmed", "confirmed, waits for review"), reviewing: t("review.state.reviewing", "in review"), admitted: t("review.state.admitted", "admitted, not published"), published: t("review.state.published", "published"), rejected: t("review.state.rejected", "rejected"), withdrawn: t("review.state.withdrawn", "withdrawn") };
  // Beschriftung der Filter: der Stand als Wort, wie vorher der Schlüssel selbst.
  var FILTER = { received: t("review.filter.received", "received"), confirmed: t("review.filter.confirmed", "confirmed"), reviewing: t("review.filter.reviewing", "reviewing"), admitted: t("review.filter.admitted", "admitted"), published: t("review.filter.published", "published"), rejected: t("review.filter.rejected", "rejected"), withdrawn: t("review.filter.withdrawn", "withdrawn") };
  var NEXT = { confirmed: [["reviewing", t("review.next.review", "take into review")]],
               reviewing: [["published", t("review.next.admitPublish", "admit and publish")], ["admitted", t("review.next.admit", "admit, do not publish yet")], ["rejected", t("review.next.reject", "reject")]],
               admitted: [["published", t("review.next.publish", "publish")]],
               published: [["admitted", t("review.next.takeBack", "take back from the catalogue")]] };
  var q = new URLSearchParams(location.search);
  var tk = token();

  // over: die Anmeldung auf diesem Gerät ist zu Ende. Dann dasselbe wie auf /me und bei den Modulen: Marke weg, Anmeldung anbieten.
  function signedOut(over) {
    if (over) { if (first && (token() || {}).token === first.token) { try { localStorage.removeItem(TOKEN_KEY); } catch (e) {} }   // nur die Anmeldung, mit der die Seite gefragt hat: wer sich inzwischen neu angemeldet hat, bleibt es
      if (window.__account && window.__account.paint) window.__account.paint(); host.textContent = ""; }
    var s0 = over ? block(t("review.eyebrow", "Team"), t("module.expired.title", "Sign in again"), t("module.expired.sub", "Your sign-in on this device has expired. Ask for a new link."))
      : block(t("review.eyebrow", "Team"), t("review.signedOut.title", "Sign in first"), t("review.signedOut.sub", "The review queue is for the owner and the reviewers."));
    var a0 = el("a", "btn", t("review.signIn", "Sign in")); a0.href = "/me"; s0.appendChild(a0);
  }
  if (!tk) { signedOut(false); return; }
  if (tk.standing !== "owner" && tk.standing !== "reviewer") { block(t("review.eyebrow", "Team"), t("review.closed.title", "Team only"), t("review.closed.sub", "Your account is not a reviewer. The queue stays closed to it.")); return; }

  function nav(active) {
    var chips = el("div", "chips");
    [["queue", t("review.nav.proposals", "Proposals"), "/review"], ["applications", t("review.nav.applications", "Applications"), "/review?tab=applications"], ["members", t("review.nav.members", "Members"), "/review?tab=members"]].forEach(function (t) {
      var a = el("a", "chip" + (t[0] === active ? " chip--on" : ""), t[1]); a.href = t[2]; chips.appendChild(a);
    });
    // Kein Verweis mehr auf die Konsole (2026-12-27, Audit Fund 4): ihre Adresse liegt im privaten Netz des Eigentümers
    // und stand hier in einer Datei, die jeder Besucher laden kann. Wer sie braucht, hat sie; hier steht nur, dass es sie gibt.
    // Ohne Port (zweite Runde, D1).
    chips.appendChild(el("span", "fine", t("review.nav.console", "The owner's console is reachable only inside the owner's private network.")));
    return chips;
  }

  // Warum etwas nicht ging, als Satz (2026-12-27, Durchsicht der Barrierefreiheit): hier stand «no actor» oder «HTTP 502».
  function why(r) {
    return I.sentence(r.s === 401 ? I.otherAccount(token(), first) || t("me.why.signedOut", "your sign-in on this device has ended; sign in again in a second tab, then try again here") : I.said(r.j) || t("me.why.noAnswer", "the platform did not answer as expected; try again in a moment"));
  }
  // Wie auf der Kontoseite: ein gesperrter Knopf verliert in Chromium den Fokus. Nach einer Absage bekommt er ihn zurück, wenn ihn
  // seither nichts anderes hat; sonst stand, wer mit der Tastatur arbeitet, wieder oben auf der Seite.
  function lock(btn) {
    var had = document.activeElement === btn; btn.disabled = true;
    return function () { btn.disabled = false; if (had && (!document.activeElement || document.activeElement === document.body)) btn.focus(); };
  }
  function unreachable() { return t("review.unreachable", "The platform's server is not reachable."); }
  function status(node) { node.setAttribute("role", "status"); return node; }
  // Holt und zeichnet. «Loading…» ist eine Statuszeile: geht es nicht, steht der Grund an ihrer Stelle und wird angesagt. Ohne
  // Antwort blieb sie stehen, für immer. Ist die Anmeldung zu Ende, zeigt die Seite, was sie Abgemeldeten zeigt.
  function read(sec, path, draw) {
    var out = el("div"), line = status(el("p", "fine", t("review.loading", "Loading…"))); out.appendChild(line); sec.appendChild(out);
    function fail(text) { line.className = "note note--warn"; line.textContent = text; }
    api(path).then(function (r) {
      if (r.s === 401) { signedOut(true); return; }
      if (r.s !== 200) { fail(why(r)); return; }
      line.remove(); draw(r, out);
    }, function () { fail(unreachable()); });
  }

  function list() {
    var filter = q.get("status") || "";
    var sec = block(t("review.eyebrow", "Team"), t("review.list.title", "Review queue"), t("review.list.sub", "Every decision needs a reason, and it goes to the person by mail."));
    sec.appendChild(nav("queue"));
    var fl = el("div", "chips");
    [["", t("review.filter.all", "all")]].concat(Object.keys(WORDS).map(function (k) { return [k, FILTER[k] || k]; })).forEach(function (f) {
      var b = el("a", "chip" + (f[0] === filter ? " chip--on" : ""), f[1]); b.href = "/review" + (f[0] ? "?status=" + f[0] : ""); fl.appendChild(b);
    });
    sec.appendChild(fl);
    read(sec, "/api/contributions", function (r, out) {
      var items = (r.j.items || []).filter(function (c) { return !filter || c.status === filter; }).sort(function (a, b) { return b.id - a.id; });
      if (!items.length) { out.appendChild(el("p", "fine", t("review.list.empty", "Nothing here."))); return; }
      var DONE = ["published", "rejected", "withdrawn"];   // abgeschlossen: nichts mehr zu tun
      items.forEach(function (c) {   // hier ist t ein Element, Texte über I.t
        var done = DONE.indexOf(c.status) >= 0;
        var row = el("div", "rev" + (done ? " rev--done" : ""));
        var c1 = el("div", "rev__id"); c1.appendChild(el("span", null, "#" + c.id)); c1.appendChild(document.createElement("br")); c1.appendChild(el("span", "fine", when(c.created))); row.appendChild(c1);
        var c2 = el("div"); var t = el("p", "rev__t"); var ta = el("a", null, c.title); ta.href = "/review?c=" + c.id; t.appendChild(ta); c2.appendChild(t); c2.appendChild(el("span", "fine", I.area(c.area))); row.appendChild(c2);
        var st = el("div");
        if (done) { var dm = el("span", "note note--ok rev__done"); dm.appendChild(el("span", "led")); dm.appendChild(document.createTextNode(I.t("review.done", "done"))); st.appendChild(dm); st.appendChild(document.createTextNode(" · ")); }
        st.appendChild(document.createTextNode(WORDS[c.status] || c.status)); row.appendChild(st);
        // Eine Aufzeichnung trägt nur ein Vorschlag von vor dem 1. November 2026; seither geht keine mehr mit (POST /api/contributions).
        row.appendChild(el("div", "fine", c.trail_ok === 1 || c.trail_ok === 0 ? I.t("review.list.trail", "Trail: {trail}", { trail: c.trail_ok === 1 ? I.t("review.list.trailOk", "verified") : I.t("review.list.trailWrong", "wrong") }) : ""));
        var o = el("a", "btn btn--quiet", I.t("review.list.open", "Open")); o.href = "/review?c=" + c.id; row.appendChild(o);
        out.appendChild(row);
      });
    });
  }

  function detail(id) {
    var sec = block(t("review.eyebrow", "Team"), t("review.detail.title", "Contribution #{id}", { id: id }), null); sec.appendChild(nav("queue"));
    var back = el("a", "fine", t("review.detail.back", "‹ Back to the queue")); back.href = "/review"; sec.appendChild(back);
    read(sec, "/api/contributions/" + id, function (r, out) {
      var c = r.j.item;
      sec.querySelector("h1").textContent = c.title;
      var dl = el("dl", "facts");
      // Die Zeile «Published» trägt ihre Kennung als drittes Feld; vorher wurde die Beschriftung verglichen.
      [[t("review.detail.area", "Area"), I.area(c.area)], [t("review.detail.status", "Status"), WORDS[c.status] || c.status], [t("review.detail.received", "Received"), when(c.created)], [t("review.detail.confirmed", "Confirmed"), when(c.confirmed)],
       [t("review.detail.decided", "Decided"), when(c.decided) + (c.decided_by ? " · " + t("review.detail.actor", "actor {id}", { id: c.decided_by }) : "")], [t("review.detail.reason", "Reason"), c.reason || "—"],
       [t("review.detail.published", "Published"), when(c.published) + (c.slug ? " · " : ""), "published"], [t("review.detail.attribution", "Attribution"), c.attribution === "keep" ? t("review.detail.attrKeep", "stays when the data is erased") : t("review.detail.attrRemove", "goes with the data")],
       [t("review.detail.submitter", "Submitter"), t("review.detail.actor", "actor {id}", { id: String(c.actor_id) })]]
        .concat(c.trail_ok === 1 || c.trail_ok === 0 ? [[t("review.detail.trail", "Trail"), c.trail_ok === 1 ? t("review.detail.trailOk", "verified on the server") : t("review.detail.trailBad", "does not verify")]] : []).forEach(function (p) {
        var dt = el("dt", null, p[0]), dd = el("dd", null, p[1]); if (p[2] === "published" && c.slug) { var la = el("a", null, "modules/" + c.slug); la.href = "/modules/" + c.slug; dd.appendChild(la); } dl.appendChild(dt); dl.appendChild(dd);
      });
      out.appendChild(dl);
      out.appendChild(el("span", "eyebrow", t("review.detail.proposal", "Proposal"))); out.appendChild(el("pre", "rev__pre", c.summary || "—"));
      out.appendChild(el("span", "eyebrow", t("review.detail.files", "Files")));
      var ul = el("ul", "measure"); (c.files || []).forEach(function (f) { var li = el("li"); var a = el("a", null, f.label || f.url); a.href = f.url; a.target = "_blank"; a.rel = "noopener"; li.appendChild(a); ul.appendChild(li); });
      if (!(c.files || []).length) ul.appendChild(el("li", "fine", t("review.none", "none"))); out.appendChild(ul);
      if ((c.records || []).length) {
        out.appendChild(el("span", "eyebrow", t("review.detail.records", "Records of the submitter")));
        var tb = el("table", "rev__tbl"), tr0 = el("tr"); ["#", t("review.records.when", "when"), t("review.records.kind", "kind"), t("review.records.text", "text"), t("review.records.hash", "hash")].forEach(function (h) { tr0.appendChild(el("th", null, h)); }); tb.appendChild(tr0);
        c.records.forEach(function (rc) { var tr = el("tr"); [rc.i, when(rc.t), rc.kind || "", rc.text || "", (rc.h || "").slice(0, 10)].forEach(function (v) { tr.appendChild(el("td", null, String(v == null ? "" : v))); }); tb.appendChild(tr); });
        out.appendChild(tb);
      }
      if (c.status === "admitted" || c.status === "reviewing") {
        var fails = c.checks || [];
        out.appendChild(el("span", "eyebrow", t("review.gate.eyebrow", "Before publication")));
        out.appendChild(el("p", "note " + (fails.length ? "note--warn" : "note--ok"), fails.length ? t("review.gate.closed", "The gate is closed: {fails}", { fails: fails.map(function (x, i) { return I.said({ error: x, say: (c.checks_say || [])[i] }); }).join("; ") }) : t("review.gate.open", "All checks pass: name, standing, area, title, proposal, file links.")));
        if (fails.some(function (x) { return /not approved as contributor/.test(x); })) { var ap = el("p", "fine"); ap.appendChild(document.createTextNode(t("review.gate.collector.before", "The person is a collector. Approve them under "))); var apa = el("a", null, t("review.gate.collector.link", "Applications")); apa.href = "/review?tab=applications"; ap.appendChild(apa); ap.appendChild(document.createTextNode(t("review.gate.collector.after", " if they applied."))); out.appendChild(ap); }
      }
      // Veröffentlichen und Zurücknehmen sind seit 2026-09-10 allein Sache des Eigentümers; Prüfende sehen diese Wege nicht.
      var isOwner = tk.standing === "owner";
      var steps = (NEXT[c.status] || []).filter(function (o) { return isOwner || (o[0] !== "published" && c.status !== "published"); });
      if (!isOwner && NEXT[c.status] && steps.length < NEXT[c.status].length) out.appendChild(el("p", "fine", t("review.decide.ownerOnly", "Publishing, and taking a module back, is the owner's step. You can admit or reject a proposal while it is in review.")));
      if (steps.length) {
        // «take into review» ist ein Schritt, kein Entscheid (2026-12-27): kein Grund, kein Brief. Er steht nie neben anderen zur Wahl (NEXT).
        var plain = steps[0][0] === "reviewing", form = el("div", "rev__form"), sel, reason;
        out.appendChild(el("span", "eyebrow", plain ? t("review.decide.next", "Next step") : t("review.decide.eyebrow", "Decide")));
        if (!plain) {
          sel = el("select");
          // Bei mehreren Wegen ist zuerst keiner gewählt (2026-12-27): sonst veröffentlicht «Decide» mit dem Text einer Ablehnung.
          if (steps.length > 1) { var none = el("option", null, t("review.decide.choose", "Choose a decision")); none.value = ""; sel.appendChild(none); }
          steps.forEach(function (o) { var op = el("option", null, o[1]); op.value = o[0]; sel.appendChild(op); });
          sel.setAttribute("aria-label", t("review.decide.next", "Next step"));
          reason = el("textarea"); reason.setAttribute("aria-label", t("review.decide.reason", "Reason")); reason.rows = 4; reason.placeholder = t("review.decide.placeholder", "Reason, at least three characters; it goes to the person by mail.");
          form.appendChild(sel);
          // Was mit dem Modul verloren geht, stand erst im Brief danach (2026-12-27, T21): die späteren Änderungen am Text gibt es nur in seinem Eintrag.
          if (c.status === "published") {
            var loses = el("p", "fine", t("review.decide.takeBackLoses", "Its page with all later changes to the text, its points and its list of contributors go with it."));
            loses.id = "rev-loses"; sel.setAttribute("aria-describedby", loses.id); form.appendChild(loses);
          }
          form.appendChild(reason);
        }
        var btn = el("button", "btn", plain ? steps[0][1] : t("review.decide.button", "Decide")); btn.type = "button"; var msg = status(el("p", "fine", ""));
        btn.addEventListener("click", function () {
          var body = { status: plain ? "reviewing" : sel.value };
          if (!plain) {
            body.reason = reason.value.trim();
            var missing = !body.status ? sel : body.reason.length < 3 ? reason : null;
            if (missing) { msg.textContent = missing === sel ? t("review.decide.chooseFirst", "Choose a decision first.") : t("review.reasonMissing", "Reason missing."); msg.className = "note note--warn"; missing.focus(); return; }
          }
          msg.textContent = "…"; msg.className = "fine"; var unlock = lock(btn);
          api("/api/contributions/" + id, { method: "PATCH", body: JSON.stringify(body) }).then(function (rr) {
            if (rr.s === 200) { if (rr.j.item === null) location.href = "/review"; else location.reload(); } else { unlock(); msg.textContent = why(rr); msg.className = "note note--warn"; }
          }).catch(function () { unlock(); msg.textContent = unreachable(); msg.className = "note note--warn"; });
        });
        if (plain) { var bar = el("div", "actions"); bar.appendChild(btn); form.appendChild(bar); } else form.appendChild(btn);   // allein so breit wie sein Wort
        form.appendChild(msg); out.appendChild(form);
      }
    });
  }

  function applications() {
    var sec = block(t("review.eyebrow", "Team"), t("review.apps.title", "Applications"), t("review.apps.sub", "Collectors who ask to become contributors. Every decision needs a reason; it goes to the person by mail."));
    sec.appendChild(nav("applications"));
    read(sec, "/api/applications?all=1", function (r, out) {
      var items = r.j.items || [], open = items.filter(function (a) { return !a.decided; }), done = items.filter(function (a) { return a.decided; });
      var openHead = el("span", "eyebrow"), doneHead = el("span", "eyebrow");
      function heads() {
        openHead.textContent = t("review.apps.open", "Open ({n})", { n: open.length }); doneHead.textContent = t("review.apps.decided", "Decided ({n})", { n: done.length });
        if (!open.length) out.insertBefore(el("p", "fine", t("review.none", "none")), openHead.nextSibling);
        if (done.length && !doneHead.parentNode) out.appendChild(doneHead);
      }
      function closed(a) {
        var row = el("div", "rev rev--done"); row.appendChild(el("div", "rev__id", "#" + a.id));
        var c2 = el("div"); c2.appendChild(el("p", "rev__t", a.actor_name || "—")); c2.appendChild(el("span", "fine", a.actor_email || "")); row.appendChild(c2);
        var st2 = el("div"); var dm2 = el("span", "note note--ok rev__done"); dm2.appendChild(el("span", "led")); dm2.appendChild(document.createTextNode(t("review.done", "done"))); st2.appendChild(dm2); st2.appendChild(document.createTextNode(" · "));
        st2.appendChild(el("span", a.outcome === "approved" ? "note note--ok" : "note note--warn", a.outcome === "approved" ? t("review.apps.approved", "approved") : t("review.apps.declined", "declined"))); row.appendChild(st2);
        row.appendChild(el("div", "fine", when(a.decided))); row.appendChild(el("div", "fine", a.reason || "")); return row;
      }
      // Nach einem Entscheid zieht nur diese Zeile um. Bis 28.12. lud die ganze Seite neu, und ein Grund, der für jemand anderen schon begonnen war, war weg.
      function decided(a, row, now) {
        var at = document.activeElement, had = !at || at === document.body || row.contains(at);
        Object.assign(a, now); open = open.filter(function (x) { return x !== a; }); done.push(a); row.remove(); heads(); out.insertBefore(closed(a), doneHead.nextSibling);
        if (had) { openHead.tabIndex = -1; openHead.focus(); }   // der gedrückte Knopf ist weg
      }
      out.appendChild(openHead);
      open.forEach(function (a) {
        var row = el("div", "rev"); var c1 = el("div", "rev__id", "#" + a.id); row.appendChild(c1);
        var c2 = el("div"); c2.appendChild(el("p", "rev__t", a.actor_name || "—")); c2.appendChild(el("span", "fine", a.actor_email || "")); c2.appendChild(el("pre", "rev__pre", a.text || "")); row.appendChild(c2);
        row.appendChild(el("div", "fine", when(a.created)));
        var form = el("div", "rev__form"); var reason = el("textarea"); reason.rows = 2; reason.placeholder = t("review.apps.placeholder", "Reason, at least three characters"); reason.setAttribute("aria-label", t("review.decide.reason", "Reason")); form.appendChild(reason);
        var bar = el("div", "actions"); var msg = status(el("span", "fine", ""));
        [["approved", t("review.apps.approve", "approve"), "btn"], ["declined", t("review.apps.decline", "decline"), "btn btn--ghost"]].forEach(function (o) {
          var b = el("button", o[2], o[1]); b.type = "button";
          b.addEventListener("click", function () {
            var rs = reason.value.trim(); if (rs.length < 3) { msg.textContent = t("review.reasonMissing", "Reason missing."); reason.focus(); return; } msg.textContent = "…"; var unlock = lock(b);
            api("/api/applications/" + a.id, { method: "PATCH", body: JSON.stringify({ outcome: o[0], reason: rs }) }).then(function (rr) { if (rr.s === 200) decided(a, row, rr.j.application); else { unlock(); msg.textContent = why(rr); } }, function () { unlock(); msg.textContent = unreachable(); });
          });
          bar.appendChild(b);
        });
        bar.appendChild(msg); form.appendChild(bar); c2.appendChild(form);
        row.appendChild(el("div")); row.appendChild(el("div")); out.appendChild(row);
      });
      heads(); done.forEach(function (a) { out.appendChild(closed(a)); });
    });
  }

  // Mitglieder (2026-09-09): alle Konten mit Stand, Rollen, Profil und Zahlen; die Rollen vergibt der Server.
  var STAND = { collector: t("review.standing.collector", "collector"), contributor: t("review.standing.contributor", "contributor"), reviewer: t("review.standing.reviewer", "reviewer"), owner: t("review.standing.owner", "owner") };
  function members() {
    var sec = block(t("review.eyebrow", "Team"), t("review.members.title", "Members"), t("review.members.sub", "Everyone with an account. Collectors register freely; contributor standing comes through an application. Roles are granted on the server."));
    sec.appendChild(nav("members"));
    read(sec, "/api/actors?lang=" + I.lang, function (r, out) {   // die eine Zeile in der Sprache der Seite, wo es sie gibt (030)
      var items = (r.j.items || []).filter(function (a) { return a.kind === "email"; }).sort(function (a, b) { return b.id - a.id; });
      out.appendChild(el("p", "fine", tn("review.members.count", items.length, "{count} account", "{count} accounts")));
      items.forEach(function (a) {   // hier ist t ein Element, Texte über I.t
        var pr = a.profile || {};
        var row = el("div", "rev");
        var c1 = el("div", "rev__id"); c1.appendChild(el("span", null, "#" + a.id)); c1.appendChild(document.createElement("br")); c1.appendChild(el("span", "fine", I.t("review.members.since", "since {date}", { date: I.date(a.created, "day") }))); row.appendChild(c1);
        var c2 = el("div"); var t = el("p", "rev__t"); var page = !!(a.public_page && a.name && !a.hold);   // eine öffentliche Seite gibt es nur eingeschaltet (2026-12-27), und nicht, solange das Team sie zurückhält (029)
        var ta = el(page ? "a" : "span", null, I.erased(a.name) || I.t("review.members.noName", "(no name yet)")); if (page) ta.href = "/p/" + a.id; t.appendChild(ta); c2.appendChild(t);
        // Stellt die Seite eine Organisation vor (028), steht das hier, ob sie an ist oder nicht: das Team soll es sehen, bevor es jemand meldet.
        if (a.page_kind === "organisation") { t.appendChild(document.createTextNode(" ")); t.appendChild(el("span", "tag", I.t("review.members.organisation", "organisation"))); }
        c2.appendChild(el("span", "fine", a.email || ""));
        var line = [pr.role, pr.org, (pr.langs || []).join(", ")].filter(Boolean).join(" · "); if (line) c2.appendChild(el("p", "fine", line));
        if (pr.about) c2.appendChild(I.put(el("p", "fine"), { text: pr.about, lang: a.about_lang || "" }));
        if (a.hold) c2.appendChild(el("p", "fine", I.t("review.members.hold", "Out of public view since {date}: {reason}", { date: I.date(a.hold.since, "day"), reason: a.hold.reason })));
        row.appendChild(c2);
        var c3 = el("div"); c3.appendChild(el("span", "chip", STAND[a.standing] || a.standing)); if ((a.roles || []).length) c3.appendChild(el("p", "fine", I.t("review.members.roles", "roles: {roles}", { roles: a.roles.map(function (x) { return STAND[x] || x; }).join(", ") }))); row.appendChild(c3);
        row.appendChild(el("div", "fine", I.t("review.members.counts", "{contributions} contributions · {applications} open applications · {devices} devices · {sent} invitations, {accepted} accepted", { contributions: a.contributions || 0, applications: a.open_applications || 0, devices: a.devices || 0, sent: a.invites_sent || 0, accepted: a.invites_accepted || 0 })));
        if (page) { var o = el("a", "btn btn--quiet", I.t("review.members.profile", "Profile")); o.href = "/p/" + a.id; row.appendChild(o); } else row.appendChild(el("span", "fine", a.hold ? I.t("review.members.onHold", "on hold") : I.t("review.members.noPage", "no public page")));
        out.appendChild(row);
      });
    });
  }

  if (q.get("c")) detail(q.get("c")); else if (q.get("tab") === "applications") applications(); else if (q.get("tab") === "members") members(); else list();
  });
})();
