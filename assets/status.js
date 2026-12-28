/* status.js — /contribute/status: Verweis aus der Mail einlösen, eigene
 * Beiträge und ihren Stand mit Begründung lesen. Ohne Server bleibt der Text
 * ehrlich: die Datei liegt auf dem Gerät, der Weg per Mail steht offen.
 * Muster für die Übersetzung (i18n, 2026-12-01): jeder Text über t("status.…", "English"),
 * Schlüssel und Englisch als Literale, damit tools/i18n-extract.mjs sie findet; gezeichnet
 * wird erst, wenn I18N.ready() das Wörterbuch hat (für en sofort, wie vorher). */
(function () {
  "use strict";
  var host = document.getElementById("status");
  if (!host) return;
  var q = new URLSearchParams(location.search), TOKEN_KEY = "entrosana-app:token";
  var I = window.I18N, t = I.t;
  function el(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }
  function token() { try { var t = JSON.parse(localStorage.getItem(TOKEN_KEY) || "null"); return t && t.expires > new Date().toISOString() ? t : null; } catch (e) { return null; } }
  // Die Seite bleibt bei dem Konto, für das sie gezeichnet ist (2026-12-28): first ist die Anmeldung der ersten Anfrage. Gelesen wurde sie erst beim Senden, und hatte sich
  // in einem zweiten Tab jemand anderes angemeldet, löschte «Erase my data» dessen Konto. Jetzt geht die Anfrage dann ohne Anmeldung hinaus, und der Dienst lehnt sie ab.
  var first;
  function mine() { var t = token(); if (first === undefined) first = t; return I.sameAccount(t, first) ? t : null; }
  function headers() { var h = {}; var t = mine(); if (t) h["Authorization"] = "Bearer " + t.token; return h; }
  function ended(r, text) { return r.s === 401 ? I.sentence(t("status.erase.signedOut", "your sign-in on this device has ended; open your account page and sign in again")) : text; }
  function api(path, opts) {
    return fetch(path, Object.assign({ headers: headers() }, opts || {})).then(function (r) { return r.json().then(function (j) { return { s: r.status, j: j }; }); });
  }
  function block(eyebrow, h, sub) {
    var s = el("section", "block hair"); if (eyebrow) s.appendChild(el("span", "eyebrow", eyebrow));
    if (h) s.appendChild(el("h1", "work__h", h)); if (sub) s.appendChild(el("p", "work__sub", sub)); host.appendChild(s); return s;
  }
  function row(card, k, v) { var r = el("div", "status__row"); r.appendChild(el("span", "status__k", k)); r.appendChild(el("span", null, v == null || v === "" ? "—" : String(v))); card.appendChild(r); }
  function when(iso) { return I.date(iso, "minute"); }
  function word(s) {
    return s === "received" ? t("status.state.received", "received, waiting for your confirmation") : s === "confirmed" ? t("status.state.confirmed", "confirmed, waiting for review")
         : s === "reviewing" ? t("status.state.reviewing", "in review") : s === "admitted" ? t("status.state.admitted", "admitted, not published")
         : s === "published" ? t("status.state.published", "published") : s === "rejected" ? t("status.state.rejected", "rejected")
         : s === "withdrawn" ? t("status.state.withdrawn", "withdrawn") : s;
  }

  // Ein Fehler des Dienstes sagt nichts über den Link: er kann noch unbenutzt sein (siebte Durchsicht). Derselbe Satz wie auf /me.
  function later(sec) {
    sec.querySelector("h1").textContent = t("me.notReachable", "Not reachable");
    sec.appendChild(el("p", "note note--warn", t("me.verify.later", "The platform's server did not answer. Open the link from the mail again in a moment.")));
  }
  function offline(sec) {
    var n = el("p", "note note--idle", t("status.offline", "The platform's server is not reachable right now. Try again in a moment; the projects on this device are not affected."));
    sec.appendChild(n);
  }

  // Die Anmeldung auf diesem Gerät ist zu Ende (2026-12-27): hier stand «Could not read your contributions (401).», bei einem einzelnen
  // Beitrag, dass nur die Person ihn lesen könne. Jetzt wie auf /me und bei den Modulen: Marke weg, Anmeldung anbieten.
  function signedOut(sec) {
    if (mine()) { try { localStorage.removeItem(TOKEN_KEY); } catch (e) {} } if (window.__account && window.__account.paint) window.__account.paint();
    sec.appendChild(el("p", "note note--idle", t("module.expired.sub", "Your sign-in on this device has expired. Ask for a new link.")));
    var again = el("a", "btn", t("status.verify.signIn", "Sign in")); again.href = "/me"; again.style.marginTop = "1rem"; sec.appendChild(again);
  }

  // Gelöscht ist das Konto. Projekte und Record Trail liegen im Browser und bleiben, bis jemand ihn leert (2026-12-28): vorher hiess es «Your data is gone.», dann
  // schickte der Satz in die Einstellungen des Browsers. Die Leiste zeigte bis zur nächsten Seite noch den Namen und «Sign out».
  function erased(j) {
    try { if (mine()) localStorage.removeItem(TOKEN_KEY); localStorage.removeItem("entrosana-app:submissions"); } catch (e) {} if (window.__account && window.__account.paint) window.__account.paint();
    host.textContent = ""; var d = block(t("status.erased.eyebrow", "Erased"), t("status.erased.title", "Your account is erased."), null), hub = window.__hub;
    d.appendChild(el("p", "note note--ok", t("status.erased.counts", "{kept} module(s) kept under your name, {unpublished} taken out of the catalogue, {deleted} contribution(s) deleted.", { kept: j.kept, unpublished: j.unpublished, deleted: j.deleted })));
    var h = d.querySelector("h1"); h.tabIndex = -1; h.focus();   // der gedrückte Knopf ist weg, der Fokus wäre auf der leeren Seite
    var left = el("p", "work__sub measure", t("status.erased.browser", "What is stored in this browser, such as projects and the record trail, is still here.")); d.appendChild(left);
    if (!hub) return;
    var b = el("button", "btn btn--ghost", t("status.erased.clear", "Clear this browser")); b.type = "button"; b.style.marginTop = ".8rem"; d.appendChild(b);
    b.addEventListener("click", function () {
      if (!hub.mayClear(t("status.erased.clearAsk", "This deletes all projects and the record trail in this browser for good, including those of other people who used it. They are kept nowhere else. Anything typed and not yet saved in other open tabs of the platform is lost too."))) return;
      hub.clear(); b.remove(); left.className = "note note--ok"; left.tabIndex = -1;
      left.textContent = t("status.erased.cleared", "Everything entrosana.app kept in this browser is deleted. Only the time of the clearing stays, so that «Back» shows nothing from before."); left.focus();
    });
  }

  function showItem(sec, c) {
    var card = el("div", "card");
    row(card, t("status.row.title", "title"), c.title); row(card, t("status.row.area", "area"), I.area(c.area)); row(card, t("status.row.status", "status"), word(c.status));
    row(card, t("status.row.received", "received"), when(c.created)); row(card, t("status.row.confirmed", "confirmed"), when(c.confirmed)); row(card, t("status.row.decided", "decided"), when(c.decided));
    if (c.reason) row(card, t("status.row.reason", "reason"), c.reason);
    if (c.trail_ok === 1) row(card, t("status.row.trail", "trail"), t("status.trail.verified", "verified on the server")); else if (c.trail_ok === 0) row(card, t("status.row.trail", "trail"), t("status.trail.failed", "did not verify"));
    if (c.slug) { var lk = el("a", null, "/modules/" + c.slug); lk.href = "/modules/" + c.slug; var rr = el("div", "status__row"); rr.appendChild(el("span", "status__k", t("status.row.listedAt", "listed at"))); rr.appendChild(lk); card.appendChild(rr); }
    if (c.attribution && token()) {
      var ar = el("div", "status__row"); ar.appendChild(el("span", "status__k", t("status.row.ifErase", "if I erase my data")));
      var lab = el("label", "toggle"); var cb = el("input"); cb.type = "checkbox"; cb.autocomplete = "off"; cb.checked = c.attribution === "keep";
      var tr = el("span", "toggle__track"); tr.appendChild(el("span", "toggle__dot")); lab.appendChild(cb); lab.appendChild(tr);
      var stays = function () { return t("status.attribution.keep", "the module stays under my name"); }, goes = function () { return t("status.attribution.remove", "the module goes with it"); };
      lab.appendChild(el("span", "toggle__label", cb.checked ? stays() : goes()));
      cb.addEventListener("change", function () {
        api("/api/contributions/" + c.id, { method: "PATCH", headers: Object.assign({ "Content-Type": "application/json" }, headers()), body: JSON.stringify({ attribution: cb.checked ? "keep" : "remove" }) })
          .then(function (r) { if (r.s !== 200) cb.checked = !cb.checked;   // der Schalter zeigt, was gespeichert ist
            if (r.s === 409 && r.j.fresh_required) { lab.lastChild.textContent = t("status.attribution.fresh", "needs a fresh sign-in"); fresh(lab.parentNode, t("status.attribution.freshWhy", "Changing the attribution needs a fresh sign-in.")); return; } lab.lastChild.textContent = r.s === 200 ? (cb.checked ? stays() : goes()) : ended(r, t("status.attribution.notSaved", "not saved ({code})", { code: r.s })); })
          .catch(function () { cb.checked = !cb.checked; lab.lastChild.textContent = t("status.attribution.unreachable", "not saved, server unreachable"); });
      });
      ar.appendChild(lab); card.appendChild(ar);
    }
    sec.appendChild(card);
    if (["received", "confirmed", "reviewing", "withdrawn", "rejected"].indexOf(c.status) >= 0 && token()) {
      var del = el("button", "btn btn--quiet", t("status.delete.button", "Delete this contribution")); del.type = "button"; del.style.marginTop = "1rem"; del.style.marginRight = ".6rem";
      del.addEventListener("click", function () {
        if (!confirm(t("status.delete.confirm", "Delete this contribution entirely? Its text and links are deleted; the platform's record of its steps stays, without your name."))) return;
        api("/api/contributions/" + c.id, { method: "DELETE" })
          .then(function (r) { if (r.s === 200) location.href = "/contribute/status"; else sec.appendChild(el("p", "note note--warn", ended(r, t("status.delete.failed", "Not deleted ({code}): {error}", { code: r.s, error: I.said(r.j) })))); })
          .catch(function () { offline(sec); });
      });
      sec.appendChild(del);
    }
    if (["received", "confirmed", "reviewing"].indexOf(c.status) >= 0 && token()) {
      var b = el("button", "btn btn--danger", t("status.withdraw.button", "Withdraw")); b.type = "button"; b.style.marginTop = "1rem";
      b.addEventListener("click", function () {
        if (!confirm(t("status.withdraw.confirm", "Withdraw this contribution? The record of it stays."))) return;
        api("/api/contributions/" + c.id, { method: "PATCH", headers: Object.assign({ "Content-Type": "application/json" }, headers()), body: JSON.stringify({ status: "withdrawn" }) })
          .then(function (r) { if (r.s === 200) location.reload(); else sec.appendChild(el("p", "note note--warn", ended(r, t("status.withdraw.failed", "Not withdrawn ({code}).", { code: r.s })))); })
          .catch(function () { offline(sec); });
      });
      sec.appendChild(b);
    }
  }

  function listOwn(sec) {
    if (!token()) { sec.appendChild(el("p", "note note--idle", t("status.list.noToken", "This device is not signed in. Sign in on your account page, and your contributions appear here."))); return; }
    api("/api/contributions?mine=1").then(function (r) {   // nur Eigenes, auch beim Team: die Schlange steht auf /review
      if (r.s === 401) { signedOut(sec); return; }
      if (r.s !== 200) { sec.appendChild(el("p", "note note--warn", t("status.list.readFailed", "Could not read your contributions ({code}).", { code: r.s }))); return; }
      // Hierher führt «Erase my data» der Kontoseite, und nur hier steht der Knopf: auch wer nie etwas vorgeschlagen hat, löscht sein Konto hier (2026-12-27).
      if (!r.j.items.length) { sec.appendChild(el("p", "note note--idle", t("status.list.empty", "Nothing submitted from this address yet."))); erase(sec, []); return; }
      var card = el("div", "card");
      r.j.items.forEach(function (c) {
        var a = el("a", null, t("status.list.item", "#{id} · {title} — {state}", { id: c.id, title: c.title, state: word(c.status) })); a.href = "/contribute/status?id=" + c.id;
        var rr = el("div", "status__row"); rr.appendChild(el("span", "status__k", when(c.created))); rr.appendChild(a); card.appendChild(rr);
      });
      sec.appendChild(card);
      erase(sec, r.j.items);
    }).catch(function () { offline(sec); });
  }

  // Alles löschen, was der Hub über diese Adresse hat. Veröffentlichte Module
  // bleiben nur mit ausdrücklicher Wahl stehen.
  // Frische Anmeldung (2026-09-10): Löschen und Namensnennung verlangen eine Marke, die jünger als 15 Minuten ist.
  function fresh(box, why) {
    var old = box.querySelector(".fresh"); if (old) old.remove();
    var n = el("div", "fresh"); n.appendChild(el("p", "note note--warn", t("status.fresh.hint", "{why} We mail you a new link; open it on this device, then come back and try again.", { why: why })));
    var b = el("button", "btn btn--ghost", t("status.fresh.button", "Send me a fresh link")); b.type = "button";
    b.addEventListener("click", function () {
      b.disabled = true;
      api("/api/me", { headers: headers() }).then(function (m) {
        var mail = m.j && m.j.email; if (!mail) { b.textContent = t("status.fresh.signInFirst", "Sign in first"); return; }
        return api("/api/verify/request", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: mail, purpose: "login", age_ok: true }) })
          .then(function (r) { b.textContent = r.s === 202 ? t("status.fresh.sent", "Sent to {mail}", { mail: mail }) : t("status.fresh.notSent", "Not sent ({code})", { code: r.s }); });
      }).catch(function () { b.textContent = t("status.fresh.unreachable", "Not reachable"); });
    });
    n.appendChild(b); box.appendChild(n);
  }
  function erase(sec, items) {
    var box = el("div", "plan"); box.style.marginTop = "1.4rem";
    box.appendChild(el("span", "tag", t("status.erase.tag", "your data")));
    var tk0 = null; try { tk0 = JSON.parse(localStorage.getItem(TOKEN_KEY) || "null"); } catch (e) {}
    if (tk0 && tk0.standing === "owner") { box.appendChild(el("p", "note note--idle", t("status.erase.owner", "The owner account cannot erase itself. Hand ownership over first; every other account erases itself here."))); sec.appendChild(box); return; }
    var pub = items.filter(function (c) { return c.status === "published"; });
    box.appendChild(el("p", null, t("status.erase.intro", "Erase your account: your address, your profile, your proposals and everything else stored with the account are removed, and every device is signed out. Your name goes too, unless you keep a published module under it. Lines of the permanent record stay under your account number, without your name or address. ") +
      (pub.length ? t("status.erase.introPublished", "For published modules you decide now whether each one stays in the catalogue under your name. In the public history of the catalogue at GitHub your name stays either way.") : "")));
    var choices = {};
    pub.forEach(function (c) {
      var lab = el("label", "toggle"); lab.style.display = "flex"; lab.style.marginTop = ".4rem";
      var cb = el("input"); cb.type = "checkbox"; cb.autocomplete = "off"; cb.checked = c.attribution === "keep"; choices[c.id] = cb;
      var tr = el("span", "toggle__track"); tr.appendChild(el("span", "toggle__dot")); lab.appendChild(cb); lab.appendChild(tr);
      lab.appendChild(el("span", "toggle__label", t("status.erase.keep", "keep «{title}» published under my name", { title: c.title }))); box.appendChild(lab);
    });
    var exOut = el("div"); exOut.setAttribute("role", "status");
    var ex = el("a", "btn btn--ghost", t("status.erase.download", "Download my data")); ex.href = "/api/me/export"; ex.style.marginTop = ".8rem"; ex.style.marginRight = ".6rem";
    var exNo = function (why) { exOut.appendChild(el("p", "note note--warn", t("status.erase.notDownloaded", "Nothing was downloaded: {error}.", { error: why }))); };
    ex.addEventListener("click", function (ev) {   // mit Marke laden, dann als Datei speichern
      ev.preventDefault(); exOut.textContent = "";
      fetch("/api/me/export", { headers: headers() }).then(function (r) {
        return r.json().then(function (j) {   // eine Absage ist nicht die Datei (2026-12-27, wie auf der Kontoseite)
          if (r.status !== 200) {
            exNo(r.status === 401 ? t("status.erase.signedOut", "your sign-in on this device has ended; open your account page and sign in again") : (I.said(j) || r.status));
            return;
          }
          var a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([JSON.stringify(j, null, 2)], { type: "application/json" }));
          a.download = "entrosana-export.json"; document.body.appendChild(a); a.click(); a.remove();
        });
      }).catch(function () { exNo(t("status.erase.brokeOff", "the platform's answer did not arrive in full; try again")); });
    });
    box.appendChild(exOut); box.appendChild(ex);
    var b = el("button", "btn btn--danger", t("status.erase.button", "Erase my data")); b.type = "button"; b.style.marginTop = ".8rem";
    b.addEventListener("click", function () {
      // Zuoberst in der Frage steht die Adresse des Kontos: der Verweis «Erase my data» auf einer offenen Kontoseite führt hierher, und hier gilt, wer jetzt angemeldet ist.
      if (!confirm((first || {}).email + "\n\n" + t("status.erase.confirm", "Erase your data now? This cannot be undone. The platform's record keeps its lines, without your name or address."))) return;
      var keep = [], remove = [];
      Object.keys(choices).forEach(function (id) { (choices[id].checked ? keep : remove).push(Number(id)); });
      // Die Anfrage nennt das Konto, das sie meint; der Dienst löscht nur dieses.
      api("/api/me", { method: "DELETE", headers: Object.assign({ "Content-Type": "application/json" }, headers()), body: JSON.stringify({ account: (first || {}).email, keep: keep, remove: remove }) })
        .then(function (r) {
          if (r.s === 200) erased(r.j);
          else if (r.s === 409 && r.j.fresh_required) fresh(box, t("status.erase.freshWhy", "Erasing needs a fresh sign-in."));
          else box.appendChild(el("p", "note note--warn", ended(r, t("status.erase.failed", "Not erased ({code}): {error}", { code: r.s, error: I.said(r.j) })))); })
        .catch(function () { offline(sec); });
    });
    box.appendChild(b); sec.appendChild(box);
  }

  // Gezeichnet wird, sobald das Wörterbuch feststeht; für en sofort und synchron, wie vor 2026-12-01.
  I.ready(function () {
  if (q.get("verify")) {
    var sec = block(t("status.verify.eyebrow", "Confirmation"), t("status.verify.title", "Confirming your address…"), null);
    api("/api/verify?token=" + encodeURIComponent(q.get("verify")) + (I.lang && I.lang !== "en" ? "&ui_lang=" + I.lang : "")).then(function (r) {
      if (r.s >= 500 || r.s === 429) return later(sec);
      sec.querySelector("h1").textContent = r.s === 200 ? t("status.verify.ok", "Address confirmed.") : t("status.verify.bad", "This link does not work.");
      if (r.s === 200) {
        history.replaceState(history.state, "", "/contribute/status");
        // Seit 2026-12-27 (Audit Fund 9) meldet ein Bestätigungsverweis kein Gerät mehr an: er bestätigt die Adresse und
        // den einen Vorschlag, zu dem er verschickt wurde. Eine Marke kommt nur noch von einem Anmelde- oder Einladungsverweis.
        if (r.j.token) { try { localStorage.setItem(TOKEN_KEY, JSON.stringify({ token: r.j.token, expires: r.j.expires, id: r.j.actor.id, email: r.j.actor.email, name: r.j.actor.name, standing: r.j.actor.standing })); } catch (e) {} first = undefined; if (window.__railFull) window.__railFull();
          sec.appendChild(el("p", "note note--ok", (r.j.confirmed ? t("status.verify.confirmed", "{n} contribution(s) confirmed. ", { n: r.j.confirmed }) : "") + t("status.verify.device", "This device can now read your contributions for 30 days.")));
          listOwn(block(t("status.list.eyebrow", "Your contributions"), null, null));
        } else {
          if (r.j.proposal) sec.appendChild(el("p", "note note--ok", t("status.verify.proposal", "Your proposal #{id} «{title}» is confirmed and waits for review. Every decision comes to you by mail, with its reason.", { id: r.j.proposal.id, title: r.j.proposal.title })));
          sec.appendChild(el("p", "note note--idle", t("status.verify.noSession", "This link does not sign a device in. To follow your proposals here, sign in on your account page; that takes one more link by mail.")));
          var si = el("a", "btn", t("status.verify.signIn", "Sign in")); si.href = "/me"; si.style.marginTop = "1rem"; sec.appendChild(si);
        }
      } else {
        sec.appendChild(el("p", "note note--warn", t("status.verify.badHint", "It was already used, or it is older than an hour. Submit again to get a new one.")));
      }
    }).catch(function () { later(sec); });
  } else if (q.get("id")) {
    var s2 = block(t("status.item.eyebrow", "Contribution #{id}", { id: q.get("id") }), t("status.item.title", "Status"), null);
    api("/api/contributions/" + encodeURIComponent(q.get("id"))).then(function (r) {
      // Ein fremder Vorschlag gehört dem Team auf der Prüfseite: hier stünden Knöpfe, die der Person gelten (Zurückziehen, Löschen).
      if (r.s === 200 && r.j.item.own === false) location.replace("/review?c=" + r.j.item.id);
      else if (r.s === 200) showItem(s2, r.j.item);
      else if (r.s === 401 && token()) signedOut(s2);
      else if (r.s === 401) { s2.appendChild(el("p", "note note--idle", t("status.item.private", "Only the person who sent this proposal and the platform's team can read it. Sign in on this device first.")));
        var s3 = el("a", "btn", t("status.verify.signIn", "Sign in")); s3.href = "/me"; s3.style.marginTop = "1rem"; s2.appendChild(s3); }
      // Angemeldet, aber mit einer anderen Adresse: «Sign in on this device first.» stand auch hier und half nicht (zweite Durchsicht).
      else if (r.s === 403) s2.appendChild(el("p", "note note--idle", t("status.item.other", "This proposal was sent from another address. Only that account and the platform's team can read it.")));
      else if (r.s === 404) s2.appendChild(el("p", "note note--warn", t("status.item.notFound", "Not found.")));
      else offline(s2);   // ein Fehler des Dienstes heisst nicht, dass es den Vorschlag nicht gibt
    }).catch(function () { offline(s2); });
  } else {
    listOwn(block(t("status.list.eyebrow", "Your contributions"), t("status.list.title", "Status"), t("status.list.sub", "What you sent to the platform from this address, and where each one stands.")));
    var go = el("a", "btn", t("status.list.submit", "Submit a new proposal")); go.href = "/contribute/submit"; go.style.marginTop = "1rem"; host.lastChild.appendChild(go);
    var acct = el("a", "btn btn--ghost", t("status.list.account", "Your account")); acct.href = "/me"; acct.style.marginTop = "1rem"; acct.style.marginLeft = ".6rem"; host.lastChild.appendChild(acct);
  }
  });
})();
