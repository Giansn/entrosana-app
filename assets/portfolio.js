/* portfolio.js — das Portfolio im Reiter «Profile» von /me (028, 2026-12-27).
 *
 * Wunsch des Eigentümers: «clear field for links, pdfs, works papers and informations», «visible and customizable»,
 * und «the option to make a public organisation profile». me.js ruft window.__portfolioForm(x) einmal je Zeichnen der
 * Kontoseite, gleich nach dem Profilformular, und gibt mit, was hier gebraucht wird (el, field, bad, note, live, api,
 * why, toggle, psect, das Formular und seine Felder). Eigene Datei, damit me.js bleibt, wie es ist.
 *
 * Vier Teile:
 *   Wen die Seite vorstellt   eine Person oder eine Organisation. Steht vor dem Profilformular, weil die Wahl dessen
 *                             Felder ändert: für eine Organisation fallen Rolle und Schule weg.
 *   Portfolio und Links       zuerst die Adresse eines Portfolios anderswo (auf der Seite ein Knopf auf der Höhe des Namens,
 *                             «a portfolio button with a lot of presence»), dann beschriftete https-Adressen.
 *   Works and papers          Titel, wo erschienen, Jahr oder Datum, Link, kurze Zusammenfassung.
 *   Abschnitte der Seite      aus- und einschalten, umstellen.
 * Eine Regel für das Speichern: was man schaltet oder verschiebt, speichert von selbst (wie der Schalter der
 * öffentlichen Seite darüber); was man tippt, mit seinem Knopf. Getipptes, das noch nicht gespeichert ist, sagt die
 * Seite, behält es über ein Neuzeichnen (me.js zeichnet nach «Save profile» alles neu) und fragt beim Verlassen nach.
 * Gesagt wird nur, was die Seite weiss: bleibt die Antwort aus, steht das da, nicht «gespeichert» und nicht «nicht».
 * Texte über I18N.t; kein innerHTML und kein style-Attribut (CSP).
 */
(function () {
  "use strict";
  // Entwürfe über ein Neuzeichnen hinweg, je Konto: null heisst, es gibt nichts Ungespeichertes.
  var draft = { id: null, links: null, works: null }, guarded = false, saving = [];
  var WAIT = 15000;   // nach so vielen Millisekunden ohne Antwort sagt die Seite, dass sie noch keine hat

  window.__portfolioForm = function (x) {
    var I = window.I18N, t = I.t;
    var el = x.el, field = x.field, bad = x.bad, note = x.note, live = x.live, api = x.api, why = x.why, toggle = x.toggle;
    var LIM = { links: 12, works: 30, label: 60, url: 300, name: 160, publisher: 120, summary: 600 };
    var nameSections = null, NAMES = { about: t("me.portfolio.section.about", "About"), documents: t("me.portfolio.section.documents", "Documents"), links: t("me.portfolio.section.links", "Links"),
      works: t("me.portfolio.section.works", "Works and papers"), contributions: t("me.portfolio.section.contributions", "Contributions"), journal: t("me.portfolio.section.journal", "Journal") };
    var HTTPS = /^https:\/\/\S+$/i, DATE = /^\d{4}(-\d{2}(-\d{2})?)?$/;
    if (draft.id !== x.me.id) draft = { id: x.me.id, links: null, works: null };
    if (!guarded) {
      guarded = true;
      window.addEventListener("beforeunload", function (ev) { if (!(draft.links || draft.works) || !ev || window.__cleared) return; if (ev.preventDefault) ev.preventDefault(); ev.returnValue = ""; });
    }

    // Die drei Abschnitte im Reiter entstehen sofort (psect hängt in das Fach, das me.js gerade füllt); ihr Inhalt
    // kommt, sobald der Dienst geantwortet hat. Die Wahl «Person oder Organisation» steht vor dem Profilformular.
    var kindBox = el("div", "pfk"); x.form.parentNode.insertBefore(kindBox, x.form);
    var boxL = el("div", "pfo"), boxW = el("div", "pfo"), boxS = el("div", "pfo");
    x.psect(t("me.portfolio.links.titleAll", "Portfolio and links"), null, null, t("me.portfolio.links.subAll", "Your portfolio elsewhere on the web gets a button of its own at the top of your public page. Other addresses, each with a label, such as a school website or a blog, are listed there under «Links», below your website, if that section is on. Nothing here is public while your public page is off.")).appendChild(boxL);
    x.psect(t("me.portfolio.works.title", "Works and papers"), null, null, t("me.portfolio.works.sub", "What you have written, made or presented: articles, teaching material, talks, theses. Only the title is needed. They appear on your public page under «Works and papers», if your public page and that section are on.")).appendChild(boxW);
    x.psect(t("me.portfolio.sections.title", "Sections of your public page"), null, null, t("me.portfolio.sections.sub", "Switch a section off to leave it out of your public page, and move sections to change their order. A section with nothing in it is never shown. Switches and moves save on their own.")).appendChild(boxS);

    var stored = null;   // was der Dienst zuletzt gemeldet hat: { kind, sections, portfolio_url, links, works }
    function keep(j) { stored = { kind: j.kind, sections: j.sections, portfolio_url: j.portfolio_url || "", links: j.links, works: j.works }; }
    // Jede Speicherung unterwegs steht in saving, bis sie beantwortet ist: zeichnet me.js inzwischen alles neu, wartet das
    // Laden unten auf sie, sonst stünde an eben Gespeichertem «Not saved yet».
    // small: die Anfrage überlebt das Verlassen der Seite; nur für das Kleine, das von selbst speichert (der Browser erlaubt
    // dafür höchstens 64 KB, eine volle Liste kann grösser sein).
    function put(body, small) {
      var p = api("/api/me/portfolio", { method: "PUT", body: JSON.stringify(body), keepalive: !!small }), end = function () { saving = saving.filter(function (q) { return q !== p; }); };
      saving.push(p); p.then(end, end); return p;
    }
    // Was eine Antwort heisst. «ok» nur, wenn sie vom Dienst kommt und den gespeicherten Stand enthält; «no», wenn er
    // abgewiesen hat (4xx). Alles andere (ein Fehler unterwegs, ein 200 ohne den erwarteten Inhalt) sagt nicht, ob
    // gespeichert wurde, und die Seite behauptet es dann auch nicht.
    function verdict(r) { return r.s === 200 && r.j && r.j.ok && r.j.sections ? "ok" : r.s >= 400 && r.s < 500 ? "no" : "unknown"; }
    var NO_ANSWER = t("me.portfolio.noAnswer", "No answer from the platform's server, so this page does not know whether that was saved. Reload it to see what is stored.");

    // Speichern von selbst, eines nach dem anderen: läuft schon eine Speicherung, folgt danach genau eine weitere mit
    // dem Stand, der dann gilt. So kann keine ältere Antwort eine neuere überholen.
    //   body()   was zu senden ist, im Augenblick des Sendens gelesen
    //   done(j)  gespeichert; j ist die Antwort des Dienstes
    //   back()   abgewiesen: die Bedienelemente zurück auf das, was gespeichert ist
    function saver(out, body, done, back) {
      var busy = false, again = false, slow = null;
      function run() {
        if (busy) { again = true; return; }
        busy = true; note(out, "idle", t("me.saving", "Saving…"));
        slow = setTimeout(function () { if (busy) note(out, "warn", t("me.portfolio.slow", "No answer from the platform's server yet. If this stays, reload the page to see what is stored.")); }, WAIT);
        put(body(), true).then(function (r) {
          var v = verdict(r); busy = false; clearTimeout(slow);
          if (v === "ok") keep(r.j);
          if (again) { again = false; run(); return; }
          if (v === "ok") done(r.j);
          else if (v === "unknown") note(out, "warn", NO_ANSWER);
          else { back(); note(out, "warn", t("me.portfolio.notSavedBack", "Not saved: {error}. What you see is what is stored.", { error: why(r) })); }
        }).catch(function () { busy = false; again = false; clearTimeout(slow); note(out, "warn", NO_ANSWER); });
      }
      return run;
    }

    // ------------------------------------------------------------ wen die Seite vorstellt
    function relabel(f, text) {
      var l = f && f.querySelector("label"); if (!l) return;
      var opt = l.querySelector(".opt"); l.textContent = text;
      if (opt) { l.appendChild(document.createTextNode(" ")); l.appendChild(opt); }
    }
    // Für eine Organisation fallen «School or organisation» und «Role» weg (sie beschreiben eine Person und bleiben
    // gespeichert), und drei Felder heissen, was sie dann sind.
    function apply(kind) {
      var org = kind === "organisation", f = x.fields || {};
      (x.person || []).forEach(function (p) { p.hidden = org; });
      relabel(f.name, org ? t("me.portfolio.org.name", "Name of the organisation") : t("me.field.name", "Your name"));
      relabel(f.about, org ? t("me.portfolio.org.about", "One line about the organisation") : t("me.edit.about", "One line about you"));
      relabel(f.bio, org ? t("me.portfolio.org.bio", "About the organisation") : t("me.edit.bio", "Biography"));
      // Der Abschnitt heisst in der Liste, wie er auf der Seite heisst: auf Deutsch «Biographie», bei einer Organisation «Über die Organisation» (Eigentümer 2026-12-28).
      NAMES.about = org ? t("me.portfolio.section.aboutOrg", "About") : t("me.portfolio.section.about", "About"); if (nameSections) nameSections();
    }
    function drawKind() {
      kindBox.textContent = "";
      var set = el("fieldset", "pfk__set"), radios = {}, want = stored.kind, out = live();
      set.appendChild(el("legend", null, t("me.portfolio.kind.legend", "This page presents")));
      var said = { person: t("me.portfolio.kind.savedPerson", "Saved. The page presents a person."), organisation: t("me.portfolio.kind.savedOrg", "Saved. The page presents an organisation.") };
      var run = saver(out, function () { return { kind: want }; },
        function (j) { if (j.kind === want) note(out, "ok", said[j.kind]); },
        function () { want = stored.kind; radios.person.checked = want === "person"; radios.organisation.checked = want === "organisation"; apply(want); });
      [["person", t("me.portfolio.kind.person", "a person")], ["organisation", t("me.portfolio.kind.organisation", "an organisation, such as a school, an association or a company")]].forEach(function (k) {
        var l = el("label", "pfk__opt"), r = el("input"); r.type = "radio"; r.autocomplete = "off"; r.name = "pf-kind"; r.value = k[0]; r.checked = stored.kind === k[0];
        r.addEventListener("change", function () { if (!r.checked || want === k[0]) return; want = k[0]; apply(want); run(); });
        radios[k[0]] = r; l.appendChild(r); l.appendChild(el("span", null, k[1])); set.appendChild(l);
      });
      set.appendChild(el("p", "help", t("me.portfolio.kind.help", "You state this yourself; entrosana does not check it, and an organisation's page says so below the name. Above the name it says «organisation»; while the page is on, the word also stands in the search and beside the name on modules. The role and school of a person are left out. The choice saves on its own.")));
      kindBox.appendChild(set); kindBox.appendChild(out);
      apply(stored.kind);
    }

    // ------------------------------------------------------------ Listen: Links, Werke
    // Eine Liste mit Zeilen zum Hinzufügen, Verschieben und Entfernen, gespeichert mit einem Knopf. Davor kann ein
    // einzelnes Feld stehen, das derselbe Knopf speichert (der Link zum Portfolio).
    //   spec.key      "links" oder "works": der Teil im Dienst und im Entwurf
    //   spec.row(v)   baut eine Zeile aus einem Wert: { node, fields: [f…], first, value(), show(v), empty(), check() }
    //                 show(v) setzt ein, was gespeichert ist; check() liefert null oder [feld, satz], wenn etwas fehlt
    //   spec.where(error, row)  das Feld einer Zeile, zu dem der Satz des Dienstes gehört
    //   spec.head(v)  das Feld davor, { field, value(), show(v), check() }; spec.headKey sein Teil im Dienst, spec.headSays
    //                 erkennt einen Satz des Dienstes, der dieses Feld meint; spec.sub die Überschrift der Liste darunter
    function listPart(box, spec) {
      box.textContent = "";
      var form = el("form", "pfo__form"); form.noValidate = true; box.appendChild(form);
      var kept = draft[spec.key], head = spec.head ? spec.head(kept ? kept.head : stored[spec.headKey]) : null;
      var list = el("div", "pfo__list"), none = el("p", "quiet pfo__none", spec.noneText), rows = [], out = live(), dirty = !!kept, busy = false;
      var add = el("button", "btn btn--ghost", spec.addText); add.type = "button";
      var save = el("button", "btn", spec.saveText); save.type = "submit";
      var count = el("span", "pfo__count");
      function now() { return { head: head ? head.value() : null, rows: rows.map(function (r) { return r.value(); }) }; }
      function touched() { draft[spec.key] = now(); if (!dirty) { dirty = true; note(out, "idle", t("me.portfolio.dirty", "Not saved yet.")); } }
      function number() {
        rows.forEach(function (r, i) {
          r.node.setAttribute("aria-label", spec.nth(i + 1));
          r.up.disabled = i === 0; r.down.disabled = i === rows.length - 1;
        });
        if (rows.length) none.remove(); else list.appendChild(none);
        add.disabled = rows.length >= LIM[spec.key];
        count.textContent = rows.length ? t("me.portfolio.count", "{n} of {max}", { n: rows.length, max: LIM[spec.key] }) : "";
      }
      function place() { rows.forEach(function (r) { list.appendChild(r.node); }); number(); }
      function move(r, by) {
        var i = rows.indexOf(r), j = i + by; if (j < 0 || j >= rows.length) return;
        rows.splice(i, 1); rows.splice(j, 0, r); place(); touched();
        var b = by < 0 ? r.up : r.down; (b.disabled ? (by < 0 ? r.down : r.up) : b).focus();
        note(out, "idle", t("me.portfolio.moved", "Now number {n} of {total}. Not saved yet.", { n: j + 1, total: rows.length }));
      }
      function push(v, focus) {
        var r = spec.row(v);
        var acts = el("div", "pfo__acts");
        r.up = el("button", "btn btn--ghost btn--sm", "↑"); r.up.type = "button"; r.up.setAttribute("aria-label", t("me.portfolio.up", "Move up")); r.up.title = t("me.portfolio.up", "Move up");
        r.down = el("button", "btn btn--ghost btn--sm", "↓"); r.down.type = "button"; r.down.setAttribute("aria-label", t("me.portfolio.down", "Move down")); r.down.title = t("me.portfolio.down", "Move down");
        var rm = el("button", "btn btn--ghost btn--sm", t("me.portfolio.remove", "Remove")); rm.type = "button";
        r.up.addEventListener("click", function () { move(r, -1); }); r.down.addEventListener("click", function () { move(r, 1); });
        rm.addEventListener("click", function () {
          var i = rows.indexOf(r); rows.splice(i, 1); r.node.remove(); number(); touched();
          var next = rows[i] || rows[i - 1]; (next ? next.first : add).focus();
        });
        acts.appendChild(r.up); acts.appendChild(r.down); acts.appendChild(rm); r.node.appendChild(acts);
        r.node.setAttribute("role", "group");
        r.fields.forEach(function (f) { f.input.addEventListener("input", touched); });
        rows.push(r); list.appendChild(r.node); number();
        if (focus) r.first.focus();
      }
      add.addEventListener("click", function () { if (rows.length < LIM[spec.key]) push({}, true); });
      // Gespeichert: leere Zeilen gehen, und in den Feldern steht, was der Dienst hält (ein Link so, wie ein Browser ihn
      // liest). Neu gezeichnet wird nichts, damit der Tastaturfokus bleibt, wo er ist.
      function settled(sent) {
        var f = document.activeElement;
        rows.filter(function (r) { return sent.indexOf(r) < 0; }).forEach(function (r) { r.node.remove(); });
        rows = sent; rows.forEach(function (r, i) { r.show(stored[spec.key][i] || {}); }); if (head) head.show(stored[spec.headKey]);
        number(); if (f && f !== document.activeElement) save.focus();
      }
      form.addEventListener("submit", function (ev) {
        ev.preventDefault(); if (busy) return;   // der Knopf bleibt bedienbar: «disabled» nähme ihm den Tastaturfokus
        var sent = rows.filter(function (r) { return !r.empty(); }), wrong = head ? head.check() : null;
        sent.forEach(function (r) { if (!wrong) wrong = r.check(); });
        if (wrong) { bad(wrong[0], wrong[1]); return; }
        var body = {}, at = JSON.stringify(now());
        body[spec.key] = sent.map(function (r) { return r.value(); }); if (head) body[spec.headKey] = head.value();
        busy = true; note(out, "idle", t("me.saving", "Saving…"));
        put(body).then(function (r) {
          var v = verdict(r); busy = false;
          if (v === "unknown") { note(out, "warn", NO_ANSWER); return; }
          if (v === "ok") {
            keep(r.j);
            // Was seit dem Absenden getippt wurde, bleibt stehen, und die Seite sagt, dass es noch nicht gespeichert ist.
            if (JSON.stringify(now()) !== at) { note(out, "idle", t("me.portfolio.savedBefore", "Saved. What you changed since then is not saved yet.")); return; }
            draft[spec.key] = null; dirty = false; settled(sent); note(out, "ok", t("me.portfolio.saved", "Saved.")); return;
          }
          // Welche Zeile gemeint ist, steht im Text für Programme (error, immer Englisch); gezeigt wird der Satz in der Sprache der Seite (T9).
          var error = (r.j && r.j.error) || "", text = I18N.sentence(I18N.said(r.j)), m = /^(?:link|work) (\d+)/.exec(error), hit = m && sent[Number(m[1]) - 1];
          if (hit) bad(spec.where(error, hit), text); else if (head && spec.headSays.test(error)) bad(head.field, text);
          note(out, "warn", t("me.notSaved", "Not saved: {error}.", { error: why(r) }));
        }).catch(function () { busy = false; note(out, "warn", NO_ANSWER); });
      });
      if (head) { var hb = el("div", "pfo__head"); hb.appendChild(head.field); form.appendChild(hb); head.field.input.addEventListener("input", touched); }
      if (spec.sub) form.appendChild(el("h3", "pfo__sub", spec.sub));
      (kept ? kept.rows : stored[spec.key]).forEach(function (v) { push(v, false); }); number();
      var foot = el("div", "actions pfo__foot"); foot.appendChild(add); foot.appendChild(save); foot.appendChild(count);
      form.appendChild(list); form.appendChild(foot); form.appendChild(out);
      if (dirty) note(out, "idle", t("me.portfolio.dirtyKept", "Not saved yet: what you typed here is still only on this page."));
    }
    function input(type, max, value, placeholder) { var i = el("input"); i.type = type; i.maxLength = max; i.value = value || ""; if (placeholder) i.placeholder = placeholder; i.autocomplete = "off"; return i; }

    var LINKS = {
      key: "links", addText: t("me.portfolio.links.add", "Add a link"), saveText: t("me.portfolio.links.saveAll", "Save portfolio and links"),
      noneText: t("me.portfolio.links.noneOther", "No other links yet."), sub: t("me.portfolio.links.others", "Other links"),
      headKey: "portfolio_url", headSays: /^the portfolio link/,
      head: function (v) {
        var a = input("url", LIM.url, v, "https://…");
        var f = field(t("me.portfolio.button.label", "Portfolio"), a, t("me.portfolio.button.help", "The address of your portfolio or collection elsewhere on the web, https only. If you fill it in, your public page shows a button «Portfolio» at the top that leads there. If it is empty, there is no button."), true);
        return { field: f, value: function () { return a.value.trim(); }, show: function (x) { a.value = x || ""; },
          check: function () { var x = a.value.trim(); return x && !HTTPS.test(x) ? [f, t("me.portfolio.needHttps", "A full address that begins with https://.")] : null; } };
      },
      nth: function (n) { return t("me.portfolio.links.nth", "Link {n}", { n: n }); },
      row: function (v) {
        var a = input("text", LIM.label, v.label), b = input("url", LIM.url, v.url, "https://…");
        var fa = field(t("me.portfolio.links.label", "Label"), a, t("me.portfolio.links.labelHelp", "What the link is, like «School website» or «Blog».")), fb = field(t("me.portfolio.links.address", "Address"), b, t("me.portfolio.httpsOnly", "https only."));
        var node = el("div", "pfo__row pfo__row--link"); node.appendChild(fa); node.appendChild(fb);
        function value() { return { label: a.value.trim(), url: b.value.trim() }; }
        return { node: node, fields: [fa, fb], first: a, fa: fa, fb: fb, value: value, show: function (v) { a.value = v.label || ""; b.value = v.url || ""; },
          empty: function () { var v = value(); return !v.label && !v.url; },
          check: function () { var v = value(); return !v.label ? [fa, t("me.portfolio.links.needLabel", "Give the link a label.")] : !HTTPS.test(v.url) ? [fb, t("me.portfolio.needHttps", "A full address that begins with https://.")] : null; } };
      },
      where: function (error, r) { return /^link \d+(: the| needs a) label/.test(error) ? r.fa : r.fb; }
    };
    var WORKS = {
      key: "works", addText: t("me.portfolio.works.add", "Add a work"), saveText: t("me.portfolio.works.save", "Save works and papers"),
      noneText: t("me.portfolio.works.none", "No works or papers yet."),
      nth: function (n) { return t("me.portfolio.works.nth", "Work {n}", { n: n }); },
      row: function (v) {
        var a = input("text", LIM.name, v.name), b = input("text", LIM.publisher, v.publisher), c = input("text", 10, v.releaseDate, "2025"), d = input("url", LIM.url, v.url, "https://…");
        var e = el("textarea"); e.autocomplete = "off"; e.rows = 3; e.maxLength = LIM.summary; e.value = v.summary || "";
        var fa = field(t("me.portfolio.works.name", "Title"), a, null);
        var fb = field(t("me.portfolio.works.publisher", "Where it appeared"), b, t("me.portfolio.works.publisherHelp", "A journal, a publisher, a school, an event."), true);
        var fc = field(t("me.portfolio.works.date", "Year or date"), c, t("me.portfolio.works.dateHelp", "A year (2025), a month (2025-03) or a day (2025-03-17)."), true);
        var fd = field(t("me.portfolio.works.url", "Link"), d, t("me.portfolio.httpsOnly", "https only."), true);
        var fe = field(t("me.portfolio.works.summary", "Short summary"), e, t("me.portfolio.works.summaryHelp", "Up to {max} characters. Line breaks are kept.", { max: LIM.summary }), true);
        var node = el("div", "pfo__row pfo__row--work"); [fa, fb, fc, fd, fe].forEach(function (f) { node.appendChild(f); });
        function value() { return { name: a.value.trim(), publisher: b.value.trim(), releaseDate: c.value.trim(), url: d.value.trim(), summary: e.value.trim() }; }
        return { node: node, fields: [fa, fb, fc, fd, fe], first: a, fa: fa, fb: fb, fc: fc, fd: fd, fe: fe, value: value,
          show: function (v) { a.value = v.name || ""; b.value = v.publisher || ""; c.value = v.releaseDate || ""; d.value = v.url || ""; e.value = v.summary || ""; },
          empty: function () { var v = value(); return !v.name && !v.publisher && !v.releaseDate && !v.url && !v.summary; },
          check: function () { var v = value(); return !v.name ? [fa, t("me.portfolio.works.needName", "Give the work a title.")] : v.releaseDate && !DATE.test(v.releaseDate) ? [fc, t("me.portfolio.works.needDate", "A year like 2025, a month like 2025-03 or a day like 2025-03-17.")] : v.url && !HTTPS.test(v.url) ? [fd, t("me.portfolio.needHttps", "A full address that begins with https://.")] : null; } };
      },
      // Gelesen wird nur der Anfang des Satzes: weiter hinten steht das beanstandete Stück, und darin kann jedes Wort vorkommen.
      where: function (error, r) { var m = /^work \d+(?:: the| needs a) (title|publisher|date|summary)/.exec(error); return m ? { title: r.fa, publisher: r.fb, date: r.fc, summary: r.fe }[m[1]] : r.fd; }
    };

    // ------------------------------------------------------------ Abschnitte der Seite
    function drawSections() {
      boxS.textContent = "";
      var order = stored.sections.map(function (s) { return { key: s.key, on: s.on }; }), list = el("ol", "pfs"), out = live(), rows = [];
      var run = saver(out, function () { return { sections: order.map(function (s) { return { key: s.key, on: s.on }; }) }; },
        function () { note(out, "ok", t("me.portfolio.saved", "Saved.")); },
        function () { var f = document.activeElement; show(); if (f && f !== document.activeElement && !f.disabled) f.focus(); });
      // Zurück auf das Gespeicherte, ohne neu zu zeichnen: die Zeilen in die gespeicherte Reihenfolge, die Schalter dazu.
      function show() {
        order = stored.sections.map(function (s) { return { key: s.key, on: s.on }; });
        rows = order.map(function (s) { return rows.filter(function (r) { return r.key === s.key; })[0]; });
        rows.forEach(function (r, i) { r.input.checked = order[i].on; list.appendChild(r.node); }); number();
      }
      function number() { rows.forEach(function (r, i) { r.up.disabled = i === 0; r.down.disabled = i === rows.length - 1; }); }
      function move(r, by) {
        var i = rows.indexOf(r), j = i + by; if (j < 0 || j >= rows.length) return;
        rows.splice(i, 1); rows.splice(j, 0, r); order.splice(j, 0, order.splice(i, 1)[0]);
        rows.forEach(function (q) { list.appendChild(q.node); }); number();
        var b = by < 0 ? r.up : r.down; (b.disabled ? (by < 0 ? r.down : r.up) : b).focus();
        run();
      }
      order.forEach(function (s) {
        var li = el("li", "pfs__row"), sw = toggle(NAMES[s.key] || s.key, s.on), acts = el("div", "pfo__acts");
        var r = { node: li, key: s.key, input: sw.input };
        r.up = el("button", "btn btn--ghost btn--sm", "↑"); r.up.type = "button"; r.up.title = t("me.portfolio.up", "Move up");
        r.down = el("button", "btn btn--ghost btn--sm", "↓"); r.down.type = "button"; r.down.title = t("me.portfolio.down", "Move down");
        r.name = function () {
          var name = NAMES[s.key] || s.key; sw.querySelector(".toggle__label").textContent = name;
          r.up.setAttribute("aria-label", t("me.portfolio.sections.up", "Move «{name}» up", { name: name })); r.down.setAttribute("aria-label", t("me.portfolio.sections.down", "Move «{name}» down", { name: name }));
        };
        r.name();
        sw.input.addEventListener("change", function () { order.forEach(function (o) { if (o.key === s.key) o.on = !!sw.input.checked; }); run(); });
        r.up.addEventListener("click", function () { move(r, -1); }); r.down.addEventListener("click", function () { move(r, 1); });
        acts.appendChild(r.up); acts.appendChild(r.down); li.appendChild(sw); li.appendChild(acts);
        rows.push(r); list.appendChild(li);
      });
      number(); nameSections = function () { rows.forEach(function (r) { r.name(); }); };
      boxS.appendChild(list);
      boxS.appendChild(el("p", "help pfs__help", t("me.portfolio.sections.help", "Off means off this page. «About» is your biography, and «Links» includes your website. Modules published under your name stay in the catalogue, and a file you mark public stays open to anyone who has its link.")));
      boxS.appendChild(out);
    }

    // ------------------------------------------------------------ laden
    function waiting() {
      [boxL, boxW, boxS].forEach(function (b) { b.textContent = ""; });
      boxL.appendChild(el("p", "quiet", t("me.portfolio.loading", "Loading…")));
    }
    function failed(reason) {
      boxL.textContent = "";
      var o = live(); boxL.appendChild(o);
      note(o, "warn", reason ? t("me.portfolio.notLoaded", "Links, works and sections could not be loaded: {error}.", { error: reason }) : t("me.unreachable", "The platform's server is not reachable right now."));
      var again = el("button", "btn btn--ghost", t("me.portfolio.tryAgain", "Try again")); again.type = "button"; again.addEventListener("click", load);
      var a = el("div", "actions"); a.appendChild(again); boxL.appendChild(a);
    }
    function load() {
      waiting();
      var before = saving.length ? Promise.race([Promise.all(saving.map(function (p) { return p.then(null, function () {}); })), new Promise(function (go) { setTimeout(go, WAIT); })]) : Promise.resolve();
      before.then(function () { return api("/api/me/portfolio"); }).then(function (r) {
        if (r.s !== 200 || !r.j || !r.j.sections) { failed(why(r)); return; }
        if (r.j.limits) LIM = r.j.limits;
        keep(r.j); drawKind(); listPart(boxL, LINKS); listPart(boxW, WORKS); drawSections();
      }).catch(function () { failed(null); });
    }
    load();
  };
  // Die Entwürfe vergessen: me.js ruft es beim Abmelden (T24). Sonst fragte die Seite beim Schliessen nach einem Text, den niemand mehr sieht.
  window.__portfolioForm.drop = function () { draft = { id: null, links: null, works: null }; };
  window.__portfolioForm.typed = function () { return !!(draft.links || draft.works); };   // me.js fragt vor dem Abmelden
})();
