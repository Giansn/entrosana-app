/* Eigene Module (2026-09-09): wer als Beitragende eines veröffentlichten Moduls
   eingetragen ist, ändert hier Text und Stand und trägt weitere Beitragende ein.
   Der Dienst prüft die Berechtigung; die Datei catalogue.js wird an Ort und Stelle
   neu geschrieben und ist binnen Sekunden live.
   Texte über I18N.t (i18n, 2026-12-01). */
(function () {
  var I = window.I18N, t = I.t, tn = I.tn;
  var host = document.getElementById("mymods");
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
  // Wie auf der Kontoseite: ein gesperrter Knopf verliert in Chromium den Fokus. Nach einer Absage bekommt er ihn zurück, wenn ihn
  // seither nichts anderes hat; sonst stand, wer mit der Tastatur arbeitet, wieder oben auf der Seite.
  function lock(btn) {
    var had = document.activeElement === btn; btn.disabled = true;
    return function () { btn.disabled = false; if (had && (!document.activeElement || document.activeElement === document.body)) btn.focus(); };
  }
  function block(eyebrow, h, sub) { var s = el("section", "block hair"); if (eyebrow) s.appendChild(el("span", "eyebrow", eyebrow)); if (h) s.appendChild(el("h1", "work__h", h)); if (sub) s.appendChild(el("p", "work__sub work__sub--wide", sub)); host.appendChild(s); return s; }
  // Gezeichnet wird, sobald das Wörterbuch feststeht; für en sofort und synchron, wie vorher.
  I.ready(function () {
  var STATES = [["idea", t("module.state.idea", "only an idea")], ["development", t("module.state.development", "still in development")], ["finished", t("module.state.finished", "finished")]];
  var tk = token();
  if (!tk) { var s0 = block(t("module.eyebrow", "Your modules"), t("module.signedOut.title", "Sign in first"), t("module.signedOut.sub", "Published modules are edited by the people listed as their contributors.")); var a0 = el("a", "btn", t("module.signIn", "Sign in")); a0.href = "/me"; s0.appendChild(a0); return; }

  var sec = block(t("module.eyebrow", "Your modules"), t("module.title", "Published under your name"), t("module.sub", "Text and state change on the live page within seconds. Co-contributors need an approved contributor account."));
  var back = el("a", "fine", t("module.back", "‹ Your account")); back.href = "/me"; sec.appendChild(back);
  var out = el("div", "mods"); sec.appendChild(out); out.appendChild(el("p", "fine", t("module.loading", "Loading…")));

  // Jedes Feld gehört zu seiner Beschriftung (vierte Runde, dritte Prüfung N5: acht Felder und eine Auswahl ohne Namen).
  // Die Beschriftung stand schon über dem Feld, war aber nicht mit ihm verbunden: wer die Seite hört, hörte «Eingabefeld»
  // und sonst nichts, und ein Klick auf das Wort setzte den Zeiger nicht ins Feld. Jetzt nennt die Beschriftung ihr Feld
  // (for) und das Feld seinen Hinweis (aria-describedby). Die ids zählen durch: es können mehrere
  // Module auf der Seite stehen.
  var fid = 0;
  // Warum etwas nicht ging (2026-12-27): hier stand «no actor» oder «HTTP 502».
  function why(r) { return r.s === 401 ? I.otherAccount(token(), first) || t("me.why.signedOut", "your sign-in on this device has ended; sign in again in a second tab, then try again here") : I.said(r.j) || t("me.why.noAnswer", "the platform did not answer as expected; try again in a moment"); }
  function field(label, input, help) {
    var w = el("div", "field"), l = el("label", null, label); input.id = "mod-f" + (++fid); l.htmlFor = input.id; w.appendChild(l); w.appendChild(input);
    if (help) { var h = el("span", "help", help); h.id = input.id + "-help"; input.setAttribute("aria-describedby", h.id); w.appendChild(h); }
    return w;
  }

  // Der Name des Gleises kommt aus dem Katalog, den diese Seite lädt und der in ihrer Sprache steht: sonst stand «available» auf der deutschen Seite (2026-12-28).
  function track(id) {
    if (id === "contributed") return t("module.card.contributed", "contributed");
    var known = (((window.__catalogue || {}).modules || {}).tracks || []).filter(function (x) { return x.id === id; })[0];
    return known ? known.name : id || t("module.card.module", "module");
  }

  function card(m) {
    var c = el("div", "card me"); c.id = "m-" + m.slug;
    var head = el("div", "ptbar"); head.appendChild(I.asEnglish(el("span", "chip", track(m.track)))); if (m.area) head.appendChild(el("span", "fine", I.area(m.area))); var live = el("a", "fine", t("module.card.live", "open the live page ›")); live.href = m.url; head.appendChild(live); c.appendChild(head);
    var form = el("div", "rev__form");
    // Kein Feld hat hier eine Grenze: der Browser schnitte einen eingefügten Text ohne ein Wort ab. Der Dienst nennt das Feld, das zu lang ist, und speichert nichts (29.12.2026).
    var title = el("input"); title.value = m.title;
    var who = el("input"); who.value = m.who;
    var lede = el("textarea"); lede.value = m.lede; lede.rows = 2;
    var about = el("textarea"); about.value = m.about; about.rows = 6;
    var note = el("textarea"); note.value = m.note; note.rows = 3;
    var state = el("select"); STATES.forEach(function (s) { var o = el("option", null, s[1]); o.value = s[0]; state.appendChild(o); }); state.value = STATES.some(function (s) { return s[0] === m.state; }) ? m.state : "development";
    var meta = el("input"); meta.value = m.meta || "";
    var facts = el("textarea"); facts.rows = Math.max(3, (m.facts || []).length + 1); facts.value = (m.facts || []).map(function (f) { return f[0] + ": " + f[1]; }).join("\n");
    var gets = el("textarea"); gets.rows = Math.max(3, (m.gets || []).length + 1); gets.value = (m.gets || []).join("\n");
    form.appendChild(field(t("module.field.title", "Title"), title, t("module.field.titleHelp", "The address of the page stays as it is.")));
    form.appendChild(field(t("module.field.who", "One line under the title"), who, t("module.field.whoHelp", "Area, format, languages; for example «social · 9 slides · English and German».")));
    form.appendChild(field(t("module.field.lede", "Lead sentence"), lede, null));
    form.appendChild(field(t("module.field.about", "What it is"), about, null));
    form.appendChild(field(t("module.field.note", "Closing note"), note, t("module.field.noteHelp", "Optional.")));
    form.appendChild(field(t("module.field.state", "State"), state, t("module.field.stateHelp", "Shows on the card as «only an idea», «still in development» or «finished».")));
    form.appendChild(field(t("module.field.meta", "Footer line"), meta, t("module.field.metaHelp", "The small line at the bottom of the card, for example «still in development · open to build on it».")));
    form.appendChild(field(t("module.field.facts", "Facts"), facts, t("module.field.factsHelp", "One per line as «Label: value», up to twelve; shown as the facts table on the module page.")));
    form.appendChild(field(t("module.field.gets", "What you get"), gets, t("module.field.getsHelp", "One line each, up to eight.")));
    var bar = el("div", "actions"); var save = el("button", "btn", t("module.save", "Save")); save.type = "button"; var msg = el("span", "fine", ""); msg.setAttribute("role", "status"); bar.appendChild(save); bar.appendChild(msg); form.appendChild(bar);
    save.addEventListener("click", function () {
      // Eine Zeile ohne «Bezeichnung: Wert» fiel beim Speichern weg, ohne dass es jemand erfuhr (bis 29.12.2026). Jetzt wird sie genannt, und nichts geht hinaus.
      var factPairs = facts.value.split("\n").filter(function (l) { return l.trim(); }).map(function (l) { var i = l.indexOf(":"); return i > 0 ? [l.slice(0, i).trim(), l.slice(i + 1).trim()] : ["", ""]; });
      for (var n = 0; n < factPairs.length; n++) if (!factPairs[n][0] || !factPairs[n][1]) { msg.textContent = t("module.factForm", "Not saved: fact {n} needs the form «Label: value».", { n: n + 1 }); facts.focus(); return; }
      msg.textContent = "…"; var unlock = lock(save), kept = I.sending(form);
      var getLines = gets.value.split("\n").map(function (l) { return l.trim(); }).filter(Boolean);
      api("/api/me/modules/" + m.slug, { method: "PATCH", body: JSON.stringify({ title: title.value, who: who.value, lede: lede.value, about: about.value, note: note.value, state: state.value, meta: meta.value, facts: factPairs, gets: getLines }) })
        .then(function (r) { unlock(); if (r.s === 200) { kept(); msg.textContent = t("module.saved", "Saved. Live within seconds."); } else { msg.textContent = I.sentence(why(r)); } })
        .catch(function () { unlock(); msg.textContent = t("module.unreachable", "The platform's server is not reachable."); });
    });
    c.appendChild(form);
    // Beitragende. Kommt jemand dazu oder geht, ändern sich nur die Liste und die Zeile am Schluss. Bis 28.12. wurde die ganze Karte neu gezeichnet, und was im Formular
    // darüber geschrieben und noch nicht gespeichert war, war weg.
    c.appendChild(el("span", "eyebrow", t("module.contributors", "Contributors")));
    var cl = el("ul", "measure"), foot = el("p", "fine"); c.appendChild(cl);
    function people(now) {
      var list = now.contributors || [], had = cl.contains(document.activeElement); cl.textContent = "";
      list.forEach(function (p) {
        var li = el("li"); li.appendChild(document.createTextNode(p.name || t("module.actor", "actor {id}", { id: p.id })));
        if (list.length > 1) { var rm = el("button", "btn btn--quiet", t("module.remove", "remove")); rm.type = "button"; rm.addEventListener("click", function () {
          api("/api/me/modules/" + m.slug + "/contributors/" + p.id, { method: "DELETE" }).then(function (r) { if (r.s === 200) { cmsg.textContent = ""; people(r.j.item); } else cmsg.textContent = I.sentence(why(r)); }).catch(offline);
        }); li.appendChild(document.createTextNode(" ")); li.appendChild(rm); }
        cl.appendChild(li);
      });
      foot.textContent = t("module.card.editors", "Everyone listed may edit this module; the card says «by {by}».", { by: now.by || "" }) + " " + tn("module.card.points", now.points, "{count} point given so far.", "{count} points given so far.");
      if (had) addb.focus();   // der gedrückte Knopf ist weg
    }
    var addf = el("div", "actions"); var em = el("input"); em.type = "email"; em.placeholder = t("module.add.placeholder", "e-mail of an approved contributor"); em.className = "field__in";
    em.setAttribute("aria-label", t("module.add.placeholder", "e-mail of an approved contributor"));   // der Platzhalter verschwindet beim Tippen, der Name bleibt
    var addb = el("button", "btn btn--ghost", t("module.add.button", "Add contributor")); addb.type = "button"; var cmsg = el("span", "fine", ""); cmsg.setAttribute("role", "status");
    // Ohne Netz blieb «…» stehen, und beim Entfernen geschah gar nichts (2026-12-27).
    function offline() { cmsg.textContent = t("module.unreachable", "The platform's server is not reachable."); }
    addb.addEventListener("click", function () {
      var v = em.value.trim(); if (!v) { cmsg.textContent = t("module.add.missing", "Address missing."); return; } cmsg.textContent = "…";
      api("/api/me/modules/" + m.slug + "/contributors", { method: "POST", body: JSON.stringify({ email: v }) }).then(function (r) { if (r.s === 200) { em.value = ""; cmsg.textContent = ""; people(r.j.item); } else cmsg.textContent = I.sentence(why(r)); }).catch(offline);
    });
    addf.appendChild(em); addf.appendChild(addb); addf.appendChild(cmsg); c.appendChild(addf); c.appendChild(foot); people(m);
    return c;
  }

  api("/api/me/modules").then(function (r) {
    out.textContent = "";
    if (r.s === 401) {   // 2026-10-31: abgelaufen oder abgemeldet, wie /me: Marke weg, Anmeldung anbieten
      if (first && (token() || {}).token === first.token) { try { localStorage.removeItem(TOKEN_KEY); } catch (e) {} }   // nur die Anmeldung, mit der die Seite gefragt hat: wer sich inzwischen neu angemeldet hat, bleibt es
      if (window.__account && window.__account.paint) window.__account.paint();
      host.textContent = ""; var s1 = block(t("module.eyebrow", "Your modules"), t("module.expired.title", "Sign in again"), t("module.expired.sub", "Your sign-in on this device has expired. Ask for a new link.")); var a1 = el("a", "btn", t("module.signIn", "Sign in")); a1.href = "/me"; s1.appendChild(a1); return;
    }
    if (r.s !== 200) { out.appendChild(el("p", "note note--warn", t("module.loadFailed", "Your modules could not be loaded. Try again in a moment."))); return; }
    var items = r.j.items || [];
    if (r.j.team) out.appendChild(el("p", "fine", t("module.team", "You are on the team: every module of the catalogue is listed, not only your own. Area descriptions are edited in the console.")));
    if (!items.length) { var p = el("p", "fine"); p.appendChild(document.createTextNode(t("module.empty.before", "No published module under your name yet. "))); var a = el("a", null, t("module.empty.link", "Propose a module")); a.href = "/contribute/submit"; p.appendChild(a); p.appendChild(document.createTextNode(t("module.empty.after", " to start one."))); out.appendChild(p); return; }
    items.forEach(function (m) { out.appendChild(card(m)); });
    if (location.hash) { var target = document.getElementById("m-" + location.hash.slice(1)); if (target) target.scrollIntoView(); }
  }).catch(function () { out.textContent = ""; out.appendChild(el("p", "note note--warn", t("module.unreachableNow", "The platform's server is not reachable right now."))); });
  });
})();
