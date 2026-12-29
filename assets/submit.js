/* submit.js — /contribute/submit: einen Vorschlag an den Hub senden (Phase 4).
 * Eigene Seite, unabhängig davon, wie die Projektansicht gerade gebaut ist.
 * Liegt in app.js (window.__hub) eine Hub-Datei zur Saat vor, werden Titel,
 * Schritte und Aufzeichnungen daraus vorbelegt; sonst bleibt das Formular leer.
 * Fällt der Server aus, bleibt der alte Weg: Datei herunterladen und mailen.
 * 2026-09-08: eine Spalte, drei Gruppen; Beschriftung und Hilfe hängen am Feld
 * (for/id, aria-describedby); Prüfung vor dem Senden, Rückmeldung in einer
 * Live-Region; Dateien als Zeilen «Name https://…» statt zweier Felder.
 * Texte über I18N.t (i18n, 2026-12-01); gezeichnet wird in I18N.ready (für en sofort). */
(function () {
  "use strict";
  var I = window.I18N, t = I.t, tn = I.tn;
  var host = document.getElementById("submit");
  if (!host) return;
  // Vorbelegen aus einer Datei nur, wenn ein Projekt ausdrücklich hierher schickt (?seed=…).
  // Ohne Parameter holte der Rückfall «contribute/000» eine alte lokale Kopie «Propose a track»
  // mit steifen Vorgaben aus dem Browser (Eigentümer 2026-10-31: «more helping»).
  var q = new URLSearchParams(location.search), explicit = q.has("seed"), seed = q.get("seed") || "contribute/000";
  var TOKEN_KEY = "entrosana-app:token", SUBS_KEY = "entrosana-app:submissions";
  var AREAS = ["social", "nature-based", "technical", "other"];
  var hub = window.__hub || null;
  var st = hub ? hub.state() : { projects: {}, records: [] };
  var p = explicit ? st.projects[seed] || null : null;
  var seedDef = (window.__seeds || {})[seed] || null;
  var uid = 0, out;

  // Ein gesperrter Knopf verliert in Chromium den Fokus (2026-12-27): lock() sperrt und gibt zurück, was wieder öffnet; den Fokus
  // bekommt der Knopf nur, wenn ihn seither nichts anderes hat. Dieselbe Funktion wie in me.js.
  function lock(btn) {
    var had = document.activeElement === btn; btn.disabled = true;
    return function () { btn.disabled = false; if (had && (!document.activeElement || document.activeElement === document.body)) btn.focus(); };
  }
  function el(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }
  function token() { try { var t = JSON.parse(localStorage.getItem(TOKEN_KEY) || "null"); return t && t.expires > new Date().toISOString() ? t : null; } catch (e) { return null; } }
  // Ein Feld: Beschriftung, Eingabe, Hilfe. Beides hängt am Feld, damit es vorgelesen wird.
  function field(label, input, help, optional) {
    var id = "f-" + (++uid), f = el("div", "field"), l = el("label", null, label);
    l.htmlFor = id; input.id = id;
    if (optional) { l.appendChild(document.createTextNode(" ")); l.appendChild(el("span", "opt", t("submit.field.optional", "(optional)"))); }
    var h = el("span", "help", help || ""); h.id = id + "-help"; if (!help) h.hidden = true;
    input.setAttribute("aria-describedby", h.id);
    f.appendChild(l); f.appendChild(input); f.appendChild(h);
    f.help = h; f.baseHelp = help || ""; f.input = input;
    input.addEventListener("input", function () { if (f.classList.contains("is-bad")) good(f); });
    return f;
  }
  function bad(f, msg) { f.classList.add("is-bad"); f.help.hidden = false; f.help.textContent = msg; f.input.setAttribute("aria-invalid", "true"); }
  function good(f) { f.classList.remove("is-bad"); f.help.textContent = f.baseHelp; f.help.hidden = !f.baseHelp; f.input.removeAttribute("aria-invalid"); }
  function group(legend) { var fs = el("fieldset"); fs.appendChild(el("legend", null, legend)); return fs; }
  // Anzeige der Bereiche; der Wert (AREAS) geht unverändert an den Server.
  function areaLabel(a) {
    return a === "social" ? t("submit.area.social", "social") : a === "nature-based" ? t("submit.area.natureBased", "nature-based")
         : a === "technical" ? t("submit.area.technical", "technical") : a === "other" ? t("submit.area.other", "other") : a;
  }
  function stepText(s) { return s.content || s.t || ""; }
  function prefill() {
    if (p) return p.steps.filter(function (s) { return !s.parent_id; }).map(function (s) {
      var line = "- " + stepText(s); var n = s.note || s.description; return n ? line + ": " + n : line; }).join("\n");
    if (seedDef) return (seedDef.prompts || seedDef.steps).map(function (s) { return "- " + (typeof s === "string" ? s : s.t) + ": "; }).join("\n");   // Prompts fürs Formular, nicht die Prozessschritte
    return "";
  }
  var TEMPLATE = prefill().slice(0, 4000);
  function say(kind, text) { out.textContent = ""; out.appendChild(el("p", "note note--" + kind, text)); }
  function link(href, text) { var a = el("a", "btn btn--ghost", text); a.href = href; out.appendChild(document.createTextNode(" ")); out.appendChild(a); }
  function remember(id) { try { var l = JSON.parse(localStorage.getItem(SUBS_KEY) || "[]"); if (l.indexOf(id) < 0) l.push(id); localStorage.setItem(SUBS_KEY, JSON.stringify(l)); } catch (e) {} }
  function markDone() {
    if (!p || !hub) return;
    var s = p.steps.filter(function (x) { return /^(Submit to the (Hub|app|platform)|Send your proposal)/i.test(stepText(x)); })[0];
    if (!s || s.checked || s.done) return;
    s.checked = true; s.done = true; s.completed_at = s.at = new Date().toISOString(); if (s.section_id !== undefined) s.section_id = "done";
    hub.save(); hub.record("done", t("project.line.done", "Step done — {step}", { step: stepText(s) }), seed);
  }
  // Dateien: eine Zeile je Datei, «Name https://…» oder nur der Verweis. Höchstens zehn, nur https.
  function parseFiles(text) {
    var files = [], errors = [];
    text.split(/\r?\n/).forEach(function (line, i) {
      var s = line.trim(); if (!s) return;
      var m = s.match(/^(.*?)\s*(https:\/\/\S+)\s*$/);
      if (!m) { errors.push(t("submit.files.needsHttps", "Line {line} needs an https:// link.", { line: i + 1 })); return; }
      var label = m[1].replace(/[\s:—–-]+$/, "").trim();
      if (!label) { try { var u = new URL(m[2]); var seg = u.pathname.split("/").filter(Boolean).pop(); label = seg ? decodeURIComponent(seg) : u.hostname; } catch (e) { label = t("submit.files.defaultLabel", "File"); } }
      files.push({ label: label.slice(0, 120), url: m[2].slice(0, 500) });
    });
    if (files.length > 10) errors.push(t("submit.files.tooMany", "At most 10 links."));
    return { files: files.slice(0, 10), errors: errors };
  }

  I.ready(function () {
  var sec = el("section", "block hair");
  sec.appendChild(el("span", "eyebrow", t("submit.eyebrow", "Submit to the platform")));
  sec.appendChild(el("h1", "work__h", seedDef ? seedDef.title : t("submit.title", "Propose a module")));
  // Ohne Datei kein Vorspann (Eigentümer 2026-09-11: «remove this text, its confusing»).
  // Der Absatz entfällt ganz statt leer zu bleiben, sonst stünde sein 1.6rem-Abstand als Loch unter dem Titel.
  if (p) sec.appendChild(el("p", "work__sub work__sub--wide",
    t("submit.prefilled", "Prefilled from your file «{title}» on this device.", { title: p.title })));
  var card = el("div", "card submit"); sec.appendChild(card); host.appendChild(sec);

  var form = el("form"); form.noValidate = true; card.appendChild(form);
  var rule = el("p", "submit__rule", t("submit.rule", "Everything is required except the links and the switch at the end. Questions: info@entrosana.com, a mailbox that a large language model (LLM) can read, or call "));
  var tel = el("a", null, "+41 77 529 73 01"); tel.href = "tel:+41775297301"; rule.appendChild(tel); rule.appendChild(document.createTextNode(".")); form.appendChild(rule);

  var g1 = group(t("submit.group.who", "Who you are"));
  var name = el("input"); name.type = "text"; name.maxLength = 120; name.autocomplete = "name"; name.required = true;
  var email = el("input"); email.type = "email"; email.maxLength = 254; email.autocomplete = "email"; email.inputMode = "email"; email.required = true;
  var tk = token(); if (tk && tk.email) email.value = tk.email; if (tk && tk.name) name.value = tk.name;
  var fName = field(t("submit.name.label", "Your name"), name, t("submit.name.help", "Published modules carry this name."));
  // Ein Bestätigungslink geht nur hinaus, wenn die Adresse nicht die des angemeldeten Kontos ist (own in POST /api/contributions).
  function own() { return !!(tk && tk.email && email.value.trim().toLowerCase() === tk.email.toLowerCase()); }
  function mailHelp() {
    return own()
      ? t("submit.email.helpOwn", "For our answer. The notice about your proposal names you and this address; it goes to sygnif@entrosana.com, a mailbox that a large language model (LLM) can read.")
      : t("submit.email.help", "For the confirmation link and our answer. The notice about your proposal names you and this address; it goes to sygnif@entrosana.com, a mailbox that a large language model (LLM) can read.");
  }
  var fEmail = field(t("submit.email.label", "Your e-mail"), email, mailHelp());
  email.addEventListener("input", function () { fEmail.baseHelp = mailHelp(); if (!fEmail.classList.contains("is-bad")) fEmail.help.textContent = fEmail.baseHelp; });
  g1.appendChild(fName); g1.appendChild(fEmail);
  // Alter (dritte Runde, U8): wer einen Vorschlag ohne Konto schickt und den Verweis aus dem Brief öffnet, hat damit ein
  // Konto. Das Anmeldeformular und die Einladung fragen vorher nach dem Alter, dieser Weg fragte nicht. Derselbe Satz und
  // dasselbe Feld wie auf /me; im Formular, wenn auf diesem Gerät niemand angemeldet ist, und «age_ok» geht dann mit. Die
  // Zeile für den Fehler ist von Anfang an da (role=alert), das Feld verweist auf sie. Nichts davon wird gespeichert.
  // (Eingehängt statt versteckt: «.field{ display:grid }» in app.css gilt auch für ein Feld mit dem Attribut hidden.)
  var age = el("input"); age.type = "checkbox"; age.id = "age-ok";
  var fAge = el("div", "field me__age"), ageLabel = el("label", "toggle"); ageLabel.htmlFor = "age-ok";
  var ageTrack = el("span", "toggle__track"); ageTrack.appendChild(el("span", "toggle__dot")); ageLabel.appendChild(age); ageLabel.appendChild(ageTrack);
  ageLabel.appendChild(el("span", "toggle__label", t("me.signIn.age", "I am 13 or older.")));
  var ageHelp = el("span", "help", t("submit.age.help", "Required: opening the confirmation link creates your account. The platform stores no age; it only asks.")); ageHelp.id = "age-help";
  var ageErr = el("span", "help me__age-err"); ageErr.id = "age-err"; ageErr.setAttribute("role", "alert");
  fAge.appendChild(ageLabel); fAge.appendChild(ageHelp); fAge.appendChild(ageErr); age.setAttribute("aria-describedby", "age-help age-err");
  fAge.input = age; var ageAsked = !tk, ended = null /* die Anmeldung, die der Dienst nicht mehr kannte */; if (ageAsked) g1.appendChild(fAge);
  function ageGood() { fAge.classList.remove("is-bad"); ageErr.textContent = ""; age.removeAttribute("aria-invalid"); }
  function ageBad() { fAge.classList.add("is-bad"); ageErr.textContent = t("me.invited.confirmFirst", "Please confirm this first."); age.setAttribute("aria-invalid", "true"); }
  age.addEventListener("change", function () { if (age.checked) ageGood(); });
  form.appendChild(g1);

  var g2 = group(t("submit.group.proposal", "The proposal"));
  var title = el("input"); title.type = "text"; title.maxLength = 160; title.required = true; title.value = (p ? p.title : "").slice(0, 160);
  var area = el("select"); AREAS.forEach(function (a) { var o = el("option", null, areaLabel(a)); o.value = a; area.appendChild(o); });
  var summary = el("textarea"); summary.maxLength = 4000; summary.required = true; summary.rows = 8; summary.value = TEMPLATE;
  // Fragen als Platzhalter statt Vorgaben im Feld: verschwinden beim Tippen, nichts muss gelöscht werden.
  if (!TEMPLATE) summary.placeholder = t("submit.summary.placeholder", "Who is it for?\nWhat should they take away?\nIs there something already? A link helps.\nWhere could we help? Review, time, hosting, or someone who knows the subject.");
  var fTitle = field(t("submit.titleField.label", "Title"), title, t("submit.titleField.help", "What you want to build or teach, in one line."));
  var fArea = field(t("submit.area.label", "Area"), area, null);
  var fSummary = field(t("submit.summary.label", "Proposal"), summary, t("submit.summary.help", "A few lines are enough. Nothing has to be finished; we work it out with you."));
  g2.appendChild(fTitle); g2.appendChild(fArea); g2.appendChild(fSummary); form.appendChild(g2);

  var g3 = group(t("submit.group.files", "Files and your data"));
  var links = el("textarea"); links.rows = 2; links.maxLength = 2000; links.placeholder = t("submit.links.placeholder", "Slides https://…"); links.spellcheck = false;
  var fLinks = field(t("submit.links.label", "Links to your files"), links, t("submit.links.help", "One link per line; each link begins with https://. The files stay where they are. With an account you can upload a file under «Documents», set it public and use its link here. A word before the link names it."), true);
  g3.appendChild(fLinks);
  var choice = el("div", "submit__choice");
  var keepWrap = el("label", "toggle"); var keep = el("input"); keep.type = "checkbox"; keep.id = "keep-attr"; keep.setAttribute("aria-describedby", "keep-help");
  var track = el("span", "toggle__track"); track.appendChild(el("span", "toggle__dot")); keepWrap.appendChild(keep); keepWrap.appendChild(track);
  keepWrap.appendChild(el("span", "toggle__label", t("submit.keep.label", "If my module is published, keep it in the catalogue under my name even after my account is erased.")));
  var keepHelp = el("p", "help", t("submit.keep.help", "Off: when your account is erased, the module goes with it, also when the account is erased because nobody signed in for more than two years. You can change this on the status page at any time.")); keepHelp.id = "keep-help";
  var priv = el("p", "help"); priv.appendChild(document.createTextNode(t("submit.privacy.lead", "What we store and for how long: ")));
  var pa = el("a", null, t("submit.privacy.link", "privacy on entrosana.com")); pa.href = "https://entrosana.com/privacy/"; pa.rel = "noopener"; priv.appendChild(pa); priv.appendChild(document.createTextNode("."));
  choice.appendChild(keepWrap); choice.appendChild(keepHelp); choice.appendChild(priv); g3.appendChild(choice); form.appendChild(g3);

  var hp = el("input", "hp"); hp.name = "website"; hp.tabIndex = -1; hp.autocomplete = "off"; hp.setAttribute("aria-hidden", "true"); form.appendChild(hp);
  // Ohne den Stand «contributor» wird nichts veröffentlicht (publishChecks in api/contributions.mjs), und das Formular sagte es nicht (2026-12-27):
  // man wartete und erfuhr nie, warum nichts erscheint. Wer den Stand hat, liest die Zeile nicht.
  if (!(tk && tk.standing && tk.standing !== "collector")) form.appendChild(el("p", "submit__licence", t("submit.standing", "The team reads your proposal and writes to you. For your module to be published, you also need contributor standing; you apply for it on your account page.")));
  // T22 (2026-12-27): unter welcher Lizenz ein Vorschlag erscheint, stand nur im Kleingedruckten der Leiste und auf anderen Seiten.
  // Eigener Absatz direkt über dem Knopf, in normaler Schrift. Der Knopf nennt ihn, damit ihn auch hört, wer von Feld zu Feld geht.
  // M11: «By sending it you agree», denn ein Satz, der nur mitteilt, ist keine Einwilligung; unter 18 braucht es dazu die Eltern (Art. 19 ZGB).
  var licence = el("p", "submit__licence", t("submit.licence", "By sending it you agree that your proposal, if it is published, appears under the licence AGPL-3.0 and under your name: others may then use it, change it and pass it on under the same licence. If you are under 18, a parent or guardian has to agree too. Send only what you hold the rights to, and no personal data of children.")); licence.id = "submit-licence"; form.appendChild(licence);
  var actions = el("div", "actions");
  var go = el("button", "btn", t("submit.send", "Send to the platform")); go.type = "submit"; go.setAttribute("aria-describedby", licence.id); actions.appendChild(go);
  if (p && hub) { var dl = el("button", "btn btn--ghost", t("submit.download", "Download the file instead")); dl.type = "button"; actions.appendChild(dl);
    dl.addEventListener("click", function () { hub.download(seed.replace("/", "-") + ".md", hub.markdown(p)); }); }
  form.appendChild(actions);
  out = el("div", "submit__out"); out.setAttribute("role", "status"); out.setAttribute("aria-live", "polite"); form.appendChild(out);

  // Erst prüfen, dann senden: mit leeren Pflichtfeldern geht nichts über die Leitung.
  function validate() {
    var fails = [];
    [fName, fEmail, fTitle, fArea, fSummary, fLinks].forEach(good);
    if (name.value.trim().length < 2) { bad(fName, t("submit.check.name", "Your name, at least two characters.")); fails.push(fName); }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.value.trim())) { bad(fEmail, t("submit.check.email", "An address we can send the confirmation link to.")); fails.push(fEmail); }
    ageGood(); if (ageAsked && !age.checked) { ageBad(); fails.push(fAge); }
    if (title.value.trim().length < 3) { bad(fTitle, t("submit.check.title", "A title, at least three characters.")); fails.push(fTitle); }
    var s = summary.value.trim();
    if (!s) { bad(fSummary, t("submit.check.summary", "A few lines about your idea, so we know where to start.")); fails.push(fSummary); }
    else if (!p && TEMPLATE && s === TEMPLATE.trim()) { bad(fSummary, t("submit.check.prompts", "The prompts are still empty. Write after the colons.")); fails.push(fSummary); }
    var pf = parseFiles(links.value);
    if (pf.errors.length) { bad(fLinks, pf.errors.join(" ")); fails.push(fLinks); }
    return { fails: fails, files: pf.files };
  }

  form.addEventListener("submit", function (ev) {
    ev.preventDefault();
    // Die Anmeldung wird beim Senden gelesen, nicht beim Öffnen der Seite (2026-12-28). Vorher ging die alte mit, auch wenn sich jemand inzwischen in einem zweiten Tab
    // wieder angemeldet hatte. Wer jetzt mit der Adresse im Formular angemeldet ist, muss auch die Frage nach dem Alter nicht mehr beantworten.
    var was = own() && tk /* die Anmeldung, mit der das Formular ausgefüllt ist */; tk = token(); var self = own(); fEmail.baseHelp = mailHelp();
    // Ist inzwischen ein anderes Konto angemeldet, sagt die Seite das und nennt das eigene, wie die anderen Seiten auch (zehnter Leser, 2026-12-28).
    function whose() { return I.otherAccount(tk, was) || t("me.why.signedOut", "your sign-in on this device has ended; sign in again in a second tab, then try again here"); }
    if (ageAsked && self && tk.token !== ended) { ageAsked = false; fAge.remove(); }
    var v = validate();
    if (v.fails.length) { say("warn", tn("submit.check.fails", v.fails.length, "One field needs attention.", "{count} fields need attention.")); v.fails[0].input.focus(); return; }
    // The device's record trail stays on the device: nothing of it goes with a proposal (owner 2026-11-01).
    var body = { email: email.value.trim(), name: name.value.trim(), title: title.value.trim(), area: area.value,
                 summary: summary.value.trim(), website: hp.value, files: v.files, attribution: keep.checked ? "keep" : "remove" };
    if (I.lang !== "en") body.ui_lang = I.lang;   // Bestätigungsmail in der Sprache der Seite (ohne Konto)
    if (ageAsked) body.age_ok = true;             // nur mit dem Häkchen kommt die Seite bis hierher (validate)
    var headers = { "Content-Type": "application/json" }; if (tk) headers["Authorization"] = "Bearer " + tk.token;
    var unlock = lock(go), kept = I.sending(form); say("idle", t("submit.sending", "Sending…"));
    fetch("/api/contributions", { method: "POST", headers: headers, body: JSON.stringify(body) })
      .then(function (r) { return r.json().then(function (j) { return { s: r.status, j: j }; }); })
      .then(function (r) {
        unlock();
        if (r.s === 202 && r.j.id) {
          // mail === false: gespeichert, aber der Bestätigungsverweis ging nicht hinaus (etwa die Mailgrenze je Stunde).
          // Dann gibt es zu diesem Vorschlag keinen Verweis, er kann nie bestätigt werden und fällt nach sieben Tagen weg.
          // Seit der zweiten Runde (2026-12-27, C9) bleibt das Formular darum, wie es ist, und der Knopf heisst «Send
          // again»: vorher blieb er als «Sent» gesperrt, und die Seite schickte zum Anmelden, wonach das Formular leer war.
          var unsent = r.j.status !== "confirmed" && r.j.mail === false;
          if (unsent) {
            say("warn", t("submit.result.unsent", "Received as #{id}, but the confirmation mail could not be sent just now. Try again later with «Send again», or write to info@entrosana.com, a mailbox that a large language model (LLM) can read.", { id: r.j.id }));
            go.textContent = t("submit.again", "Send again");
            return;
          }
          remember(r.j.id); kept();
          var msg = r.j.status === "confirmed" ? t("submit.result.confirmed", "Received and confirmed as contribution #{id}.", { id: r.j.id })
                  : t("submit.result.received", "Received as #{id}. We sent a link to {email}; the proposal counts once you open it.", { id: r.j.id, email: email.value.trim() });
          say("ok", msg); link("/contribute/status?id=" + r.j.id, t("submit.result.follow", "Follow its status"));
          go.disabled = true; go.textContent = t("submit.sent", "Sent");
          if (hub) hub.say(t("submit.toast.sent", "Sent to the platform."), "ok"); markDone();
        } else if (r.s === 429) say("warn", t("submit.result.tooMany", "The limit for this hour is reached: for your address, your account, your connection or the whole platform. Try again in an hour."));
        // Die Seite hielt jemanden für angemeldet (die Marke liegt noch auf dem Gerät), der Dienst nicht mehr, und er
        // verlangt die Bestätigung des Alters: dann erscheint die Frage jetzt. Woran die Seite das erkennt (vierte
        // Runde): am Feld age_required der Antwort, das der Dienst seither nennt. Sein englischer Satz zählt nur noch,
        // wenn das Feld ganz fehlt (ein Dienst von vorher); den Satz darf der Dienst ändern, ohne dass die Frage ausbleibt.
        // Bis 28.12. sagte die Seite nicht, warum plötzlich gefragt wird. Beides geht: bestätigen und mit einem Link per Mail senden, oder sich im zweiten Tab wieder anmelden.
        else if (r.s === 400 && !ageAsked && (r.j.age_required === true || (r.j.age_required === undefined && /13 or older/.test(String(r.j.error || ""))))) { ageAsked = true; ended = self ? tk.token : null; g1.appendChild(fAge); ageBad(); say("warn", was ? I.sentence(whose()) : tn("submit.check.fails", 1, "One field needs attention.", "{count} fields need attention.")); age.focus(); }
        else if (r.s === 400) say("warn", r.j.error ? t("submit.result.invalid", "Not sent: {error}.", { error: I.said(r.j) }) : t("submit.result.invalidInput", "Not sent: invalid input."));
        else if (r.s === 202) { hp.value = ""; say("warn", t("request.result.notSent", "Not sent, and nothing was stored. Try again, or write to info@entrosana.com, a mailbox that a large language model (LLM) can read.")); }   // die Falle für Automaten, wie im Anfrageformular (request.js); blieb das Feld gefüllt, ging kein Versuch durch
        else if (r.s === 401) say("warn", t("submit.result.invalid", "Not sent: {error}.", { error: whose() }));
        else say("warn", t("submit.result.failed", "Not sent ({code}). Nothing was stored.", { code: r.s }));
      })
      .catch(function () {
        unlock();
        say("idle", p ? t("submit.offline.withFile", "The platform's server is not reachable right now. Your file is safe on this device.") : t("submit.offline", "The platform's server is not reachable right now."));
        link("mailto:info@entrosana.com?subject=" + encodeURIComponent(t("submit.mail.subject", "Proposal: {title}", { title: title.value.trim() })), t("submit.mail.instead", "Mail it instead"));
        out.appendChild(el("p", "fine", t("submit.mail.where", "The mail goes to info@entrosana.com, a mailbox that a large language model (LLM) can read.")));
      });
  });
  });
})();
