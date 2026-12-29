/* request.js — /request: eine Anfrage an entrosana (Modul, Track, Werkzeug,
 * Dienst). Kein Konto, keine Marke; die anfragende Person bekommt eine kurze Bestätigung.
 * Wohin der Text geht, hängt an der Art (api/server.mjs, POST /api/requests): eine Meldung zu einem Modul («report») und
 * ein Angebot mitzuarbeiten («contribute») gehen an sygnif@entrosana.com, das ein grosses Sprachmodell lesen kann; alles
 * andere an info@entrosana.com, das eines mitlesen kann (Entscheid vom 2026-12-27). Die Seite sagt das unter der Auswahl und
 * nach dem Senden für die gewählte Art (dritte Runde: vorher nannte sie für alle Arten info@). Aufbau wie /contribute/submit:
 * eine Spalte, Beschriftung und Hilfe am Feld, Prüfung vor dem Senden, Live-Zeile.
 * Texte über I18N.t (i18n, 2026-12-01); gezeichnet wird in I18N.ready (für en sofort). */
(function () {
  "use strict";
  var I = window.I18N, t = I.t, tn = I.tn;
  var host = document.getElementById("request");
  if (!host) return;
  var q = new URLSearchParams(location.search), uid = 0, out, PHONE = "+41 77 529 73 01", TEL = "tel:+41775297301";
  var KINDS = ["module", "track", "tool", "service", "contribute", "report", "other"];
  // Anzeige der Arten; der Wert (KINDS) geht unverändert an den Server.
  function kindLabel(k) {
    return k === "module" ? t("request.kind.module", "A module for my class, school or family") : k === "track" ? t("request.kind.track", "A subject we do not offer yet")
         : k === "tool" ? t("request.kind.tool", "A tool or connector") : k === "service" ? t("request.kind.service", "A service: run it with us, train us, advise us")
         : k === "contribute" ? t("request.kind.contribute", "Contribute to a module") : k === "report" ? t("request.kind.report", "Report a module or tool")
         : t("request.kind.other", "Something else");
  }
  // Ein gesperrter Knopf verliert in Chromium den Fokus (2026-12-27): lock() sperrt und gibt zurück, was wieder öffnet; den Fokus
  // bekommt der Knopf nur, wenn ihn seither nichts anderes hat. Dieselbe Funktion wie in me.js.
  function lock(btn) {
    var had = document.activeElement === btn; btn.disabled = true;
    return function () { btn.disabled = false; if (had && (!document.activeElement || document.activeElement === document.body)) btn.focus(); };
  }
  function el(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }
  function field(label, input, help, optional) {
    var id = "rq-" + (++uid), f = el("div", "field"), l = el("label", null, label);
    l.htmlFor = id; input.id = id;
    if (optional) { l.appendChild(document.createTextNode(" ")); l.appendChild(el("span", "opt", t("request.field.optional", "(optional)"))); }
    var h = el("span", "help", help || ""); h.id = id + "-help"; if (!help) h.hidden = true;
    input.setAttribute("aria-describedby", h.id);
    f.appendChild(l); f.appendChild(input); f.appendChild(h);
    f.help = h; f.baseHelp = help || ""; f.input = input;
    input.addEventListener("input", function () { if (f.classList.contains("is-bad")) good(f); });
    return f;
  }
  function bad(f, msg) { f.classList.add("is-bad"); f.help.hidden = false; f.help.textContent = msg; f.input.setAttribute("aria-invalid", "true"); }
  function good(f) { f.classList.remove("is-bad"); f.help.textContent = f.baseHelp; f.help.hidden = !f.baseHelp; f.input.removeAttribute("aria-invalid"); }
  function note(kind, text) { out.textContent = ""; out.appendChild(el("p", "note note--" + kind, text)); }
  // Die beiden Arten, die an sygnif@ gehen (REQUEST_KINDS in api/server.mjs: report und contribute); alles andere geht an info@.
  function toSygnif(k) { return k === "report" || k === "contribute"; }
  function whereTo(k) {
    return toSygnif(k) ? t("request.kind.toSygnif", "This goes to sygnif@entrosana.com, a mailbox that a large language model (LLM) can read.")
                       : t("request.kind.toInfo", "This goes to info@entrosana.com, a mailbox that a large language model (LLM) can read. We answer within a few days.");
  }

  I.ready(function () {
  var sec = el("section", "block hair");
  sec.appendChild(el("span", "eyebrow", t("request.eyebrow", "Ask entrosana")));
  sec.appendChild(el("h1", "work__h", t("request.title", "Request a module, a tool or a service")));
  // Kein Vorspann unter dem Titel (Eigentümer 2026-09-11: «confusing»). Die Telefonnummer
  // wandert in die Regelzeile des Formulars, wo sie auf /contribute/submit auch steht.
  var card = el("div", "card submit"); sec.appendChild(card); host.appendChild(sec);
  var form = el("form"); form.noValidate = true; card.appendChild(form);
  var rule = el("p", "submit__rule", t("request.rule", "Everything is required except the organisation. No account needed. You can also call "));
  var tel = el("a", null, PHONE); tel.href = TEL; rule.appendChild(tel); rule.appendChild(document.createTextNode(".")); form.appendChild(rule);

  var name = el("input"); name.type = "text"; name.maxLength = 120; name.autocomplete = "name"; name.required = true;
  var email = el("input"); email.type = "email"; email.maxLength = 254; email.autocomplete = "email"; email.inputMode = "email"; email.required = true;
  var org = el("input"); org.type = "text"; org.maxLength = 200; org.autocomplete = "organization";
  var kind = el("select"); KINDS.forEach(function (k) { var o = el("option", null, kindLabel(k)); o.value = k; kind.appendChild(o); });
  var pre = q.get("kind"); if (pre && KINDS.indexOf(pre) >= 0) kind.value = pre;
  var text = el("textarea"); text.rows = 6; text.maxLength = 4000; text.required = true; text.placeholder = t("request.text.placeholder", "Who is it for, what should it do, and by when?");
  var fName = field(t("request.name.label", "Your name"), name, null), fEmail = field(t("request.email.label", "Your e-mail"), email, t("request.email.help", "For the answer and a short confirmation.")), fOrg = field(t("request.org.label", "School or organisation"), org, null, true);
  var fKind = field(t("request.kind.label", "What you ask for"), kind, whereTo(kind.value)), fText = field(t("request.text.label", "Your request"), text, t("page.contribute.neverSendPersonalData", "Never send personal data of children; name the group, not the child."));   // derselbe Satz wie auf /contribute (K15)
  // Was eine Anfrage kostet und wozu sie verpflichtet (2026-12-27; die Worte von entrosana.com): vorher stand hier kein Wort über Geld. Nicht bei einer
  // Meldung und nicht bei einem Angebot mitzuarbeiten: dort zahlt niemand. Auch nicht bei «Something else» (2026-12-28): dorthin schickt die Checkliste, wer übersetzen will. Der Knopf nennt die Zeile, damit sie auch hört, wer von Feld zu Feld geht.
  var price = el("p", "submit__licence", t("request.price", "You get a priced proposal before anything starts. We agree on the price together, according to your income; no one should have to go without our services for lack of money.")); price.id = "request-price";
  function forKind() {
    fKind.baseHelp = whereTo(kind.value); fKind.help.textContent = fKind.baseHelp;
    mailto.href = "mailto:" + (toSygnif(kind.value) ? "sygnif" : "info") + "@entrosana.com";   // der Brief geht dorthin, wo der Satz unter der Auswahl es sagt (2026-12-28)
    price.hidden = toSygnif(kind.value) || kind.value === "other"; if (price.hidden) go.removeAttribute("aria-describedby"); else go.setAttribute("aria-describedby", price.id);
  }
  kind.addEventListener("change", forKind);
  var fs = el("fieldset"); [fName, fEmail, fOrg, fKind, fText].forEach(function (f) { fs.appendChild(f); }); form.appendChild(fs);   // Gruppe: gleicher Abstand wie im Vorschlagsformular
  form.appendChild(price);
  var hp = el("input", "hp"); hp.name = "website"; hp.tabIndex = -1; hp.autocomplete = "off"; hp.setAttribute("aria-hidden", "true"); form.appendChild(hp);
  var mailto = el("a", "btn btn--ghost", t("request.mail", "Write a mail instead"));
  var actions = el("div", "actions"); var go = el("button", "btn", t("request.send", "Send the request")); go.type = "submit"; actions.appendChild(go); forKind();
  actions.appendChild(mailto); form.appendChild(actions);
  out = el("div", "submit__out"); out.setAttribute("role", "status"); out.setAttribute("aria-live", "polite"); form.appendChild(out);

  form.addEventListener("submit", function (ev) {
    ev.preventDefault();
    var fails = []; [fName, fEmail, fText].forEach(good);
    if (name.value.trim().length < 2) { bad(fName, t("request.check.name", "Your name, at least two characters.")); fails.push(fName); }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.value.trim())) { bad(fEmail, t("request.check.email", "An address we can answer to.")); fails.push(fEmail); }
    if (text.value.trim().length < 10) { bad(fText, t("request.check.text", "A few words on what you need.")); fails.push(fText); }
    if (fails.length) { note("warn", tn("request.check.fails", fails.length, "One field needs attention.", "{count} fields need attention.")); fails[0].input.focus(); return; }
    var unlock = lock(go), kept = I.sending(form); note("idle", t("request.sending", "Sending…"));
    var asked = kind.value;   // die Art, wie sie jetzt gewählt ist: sie entscheidet über das Postfach und den Satz danach
    // Eingangsbestätigung in der Sprache der Seite, wenn die Adresse kein Konto hat (i18n).
    function withLang(b) { if (I.lang !== "en") b.ui_lang = I.lang; return b; }
    fetch("/api/requests", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify(withLang({ name: name.value.trim(), email: email.value.trim(), org: org.value.trim(), kind: asked, text: text.value.trim(), website: hp.value, module: (q.get("module") || "") })) })
      .then(function (r) { return r.json().then(function (j) { return { s: r.status, j: j }; }); })
      .then(function (r) {
        if (r.s === 202 && r.j.id) {
          var v = { id: r.j.id, email: email.value.trim() };
          note("ok", toSygnif(asked) ? t("request.result.receivedSygnif", "Received as request #{id}. It goes to sygnif@entrosana.com, a mailbox that a large language model (LLM) can read. A short confirmation normally follows to {email}; if none arrives, your request is stored all the same.", v)
                                          : t("request.result.received", "Received as request #{id}. It goes to info@entrosana.com, a mailbox that a large language model (LLM) can read. We answer within a few days. A short confirmation normally follows to {email}; if none arrives, your request is stored all the same.", v));
          go.textContent = t("request.sent", "Sent"); kept();
        }
        // 202 ohne Nummer (2026-12-28): im Feld, das niemand sieht (die Falle für Automaten), stand etwas, meist von einem Passwortmanager. Angenommen ist dann nichts, und
        // hier stand «Received as request #0». Mit dem geleerten Feld geht der zweite Versuch durch; der Dienst antwortet Automaten wie bisher.
        else if (r.s === 202) { unlock(); hp.value = ""; note("warn", t("request.result.notSent", "Not sent, and nothing was stored. Try again, or write to info@entrosana.com, a mailbox that a large language model (LLM) can read.")); }
        else if (r.s === 429) { unlock(); note("warn", t("request.result.tooMany", "The limit for this hour is reached: for your address, your account, your connection or the whole platform. Try again in an hour, or call {phone}.", { phone: PHONE })); }
        else { unlock(); note("warn", t("request.result.failed", "Not sent: {error}.", { error: I.said(r.j) || r.s })); }
      })
      .catch(function () { unlock(); note("idle", t("request.offline", "The platform's server is not reachable right now. Write to info@entrosana.com, a mailbox that a large language model (LLM) can read, or call {phone}.", { phone: PHONE })); });
  });
  // Meldung zu einem Modul (2026-09-09): der Verweis steht im Text, die Art ist vorgewählt.
  var mod = q.get("module");
  if (mod && /^[a-z0-9-]{1,80}$/.test(mod) && !text.value) {
    var url = { url: location.origin + "/modules/" + mod }, area = (((window.__catalogue || {}).modules || {}).list || []).some(function (e) { return e.slug === mod && e.track === "onrequest"; });   // eine Gebietsseite, kein Modul
    text.value = (area ? t("request.aboutArea", "About the area {url}", url) : t("request.aboutModule", "About the module {url}", url)) + "\n\n";
  }
  });
})();
