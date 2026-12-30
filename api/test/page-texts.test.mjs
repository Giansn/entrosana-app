// page-texts.test.mjs — Sätze der Seiten und der Docs, die nicht stimmten (dritte Runde nach der zweiten Prüfung vom
// 2026-12-27, Punkt U9; die Funde stehen in beiden Prüfberichten: T10, T12, T18 und die Tabelle am Ende des Berichts
// über die Seiten). Jeder Satz hier sagt etwas, das der Code tut; die Stelle im Code steht dabei.
//   - Der Bestätigungsverweis zu einem Vorschlag gilt eine Stunde (api/server.mjs, startVerification), nicht sieben
//     Tage; sieben Tage sind es, bis ein nie bestätigter Vorschlag gelöscht wird (api/maintenance.mjs, DAYS).
//   - Die Adresse aus dem Vorschlagsformular steht mit dem Namen auch in der Meldung an das Team (inbox «confirmed»).
//   - Das Team sieht Einladungen mit Adresse und Text (GET /api/invites) und beobachtete Dienste mit ihrer Adresse
//     (GET /api/services); die Kette der Plattform rechnet nur das Team nach (GET /api/audit/verify).
//   - Eine Anfrage geht je nach Art an ein anderes Postfach (POST /api/requests): «report» und «contribute» an
//     sygnif@entrosana.com, das ein grosses Sprachmodell liest, alles andere an info@entrosana.com.
//   - Das Bild eines Kontos ohne öffentliche Seite gibt die Adresse nur mit dem Schlüssel des Bildes heraus (GET
//     /api/avatars/<n>?v=…), nicht «nur an angemeldete Geräte».
//   - Eine öffentliche Datei darf fünf Minuten zwischengespeichert werden (Cache-Control: public, max-age=300).
//   - Der Export enthält, was beim Konto liegt (exportActor), nicht «alles».
// Alle Texte der Seiten stehen in assets/i18n/en.json (tools/i18n-extract.mjs zieht sie aus den Quellen; i18n.test.mjs
// prüft, dass die Datei dazu passt): darum genügt hier der Blick dorthin, in die Docs und, für die Anfrageseite, auf
// das Skript im Seitenersatz.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { page } from "./page-stand-in.mjs";
import { readCatalogue } from "../publish.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const read = (...p) => readFileSync(join(ROOT, ...p), "utf8");
const EN = JSON.parse(read("assets", "i18n", "en.json")), text = (key) => { assert.ok(EN[key], "der Text «" + key + "» fehlt in en.json"); return EN[key].text; };
const all = Object.entries(EN).filter(([, v]) => v.bundle === "ui").map(([k, v]) => [k, v.text]);
const both = (rel) => ["docs-site", "docs-dev"].map((d) => [d + "/" + rel, read(d, rel)]);

test("texte der seiten: was nicht stimmte, steht nicht mehr da, und was dasteht, tut der code", () => {
  const is = {
    "propose.step.confirm.text": "We mail you a link that is valid for one hour. Open it to confirm; that also creates your account if you had none. A proposal that is not confirmed is deleted after 7 days.",
    "submit.email.help": "For the confirmation link and our answer. The notice about your proposal names you and this address; it goes to sygnif@entrosana.com, a mailbox that a large language model (LLM) can read.",
    "submit.result.unsent": "Received as #{id}, but the confirmation mail could not be sent just now. Try again later with «Send again», or write to info@entrosana.com, a mailbox that a large language model (LLM) can read.",
    "page.start.noYouCanLook": "No. You can look around and send a request without one. You can send a proposal without signing in; opening its confirmation link creates your account. An account adds space for your files and, if you switch it on, your own public page.",
    "page.start.itIsKeptIn": "It rests on a server in Switzerland. Companies in the USA are involved as well, for example for delivering the pages and for the encrypted backup; the privacy statement names them all. You can download what is stored with your account, or erase the account, at any time.",   // dritte Runde, beim Zusammenführen: «kept in Switzerland and the EU» widersprach der Erklärung (Auslieferung und Postfach-Lesen in den USA)
    "status.erase.intro": "Erase your account: your address, your profile, your proposals and everything else stored with the account are removed, and every device is signed out. Your name goes too, unless you keep a published module under it. Lines of the permanent record stay under your account number, without your name or address. ",   // vorher «everything the platform holds about this address»: die Kette behält ihre Zeilen
    "search.foot": "↑ ↓ move · Enter opens · Esc closes · we keep no record of what you type",
    "request.rule": "Everything is required except the organisation. No account needed. You can also call ",   // danach folgt die Telefonnummer
    "request.kind.toSygnif": "This goes to sygnif@entrosana.com, a mailbox that a large language model (LLM) can read.",
    "request.kind.toInfo": "This goes to info@entrosana.com, a mailbox that a large language model (LLM) can read. We answer within a few days.",
    "request.result.receivedSygnif": "Received as request #{id}. It goes to sygnif@entrosana.com, a mailbox that a large language model (LLM) can read. A short confirmation normally follows to {email}; if none arrives, your request is stored all the same.",
    "request.result.received": "Received as request #{id}. It goes to info@entrosana.com, a mailbox that a large language model (LLM) can read. We answer within a few days. A short confirmation normally follows to {email}; if none arrives, your request is stored all the same.",
    "page.request.desc": "Ask entrosana for a module, a tool or a service, report a module, or offer to contribute. No account needed; you can also call +41 77 529 73 01.",
    "detail.points.hint": "One point per account. A report goes, with the reason you give, to sygnif@entrosana.com, a mailbox that a large language model (LLM) can read.",
    "detail.points.hintSignIn": "Sign in to give a point. A report goes, with the reason you give, to sygnif@entrosana.com, a mailbox that a large language model (LLM) can read.",
    "page.guidelines.disagreeWithTheWork2": "Disagree with the work, not with the person. Reports about a module go through the report form on the module page to sygnif@entrosana.com, a mailbox that a large language model (LLM) can read; people on our team decide on the answer. A public page presents you, or an organisation you may speak for. To report a public page or a file, write to info@entrosana.com with its address and what is wrong with it. A person on our team decides about it. A large language model (LLM) can read the mail too. If we take something out of public view, the account holder gets the reason and can object.",
    "cat.tools.lehrplan21-citation.facts.3.1": "On the command line, and as an MCP server for large language models",
    // Textprüfung vom 2026-12-27 (T3 bis T8). Die Gruppen auf /services stehen alle offen, bis jemand sie zuklappt (assets/services-ui.js).
    "page.services.yourOwnListOf": "Your own list of things that must be up, in groups you can fold. The button with the i explains how a check works.",
    // Ein gewöhnliches Konto hat nur das Lebenszeichen; geprüft wird für das Team (services.info.teamOnly). Und es geht keine Meldung hinaus.
    "page.services.desc": "Your own list of things that must be up: a server, a script, a nightly backup. Each one reports in to the platform, and the list shows which has gone quiet.",
    "services.info.intro": "You have things that must keep running: a school server, a shared folder, a backup that runs at night, an MCP server your assistant uses. This page keeps your list of them and shows a dot for each one. Green: it answered. Amber: something is wrong. An empty ring: the platform has not heard from it yet, or does not check it at present. The platform does the checking. It sends no message when something is down, so look in here from time to time.",
    // Die Liste liegt im Browser der Person und lässt sich ändern; das Nachrechnen zeigt es (T13).
    "page.records.nothingHereCanBe": "Each line is tied to the one before it. If a line is altered later, or taken out of the middle, it shows.",
    // Zweite Durchsicht: die Prüfung merkt nicht, wenn die neusten Zeilen fehlen. «sealed», «only grows» und «a change anywhere» versprachen mehr.
    "page.records.title": "Record trail: your steps on this device | entrosana",
    "page.records.desc": "Every step this device recorded, in order. Each line is tied to the one before it: if a line is altered later, or taken out of the middle, it shows.",
    "me.info.trail": "Record trail: a list of the pages and projects you opened in this browser and of the steps you ticked, moved or reopened, with their wording. It is stored only here: we do not see it, and it leaves the device only when you export it. Without an account it is gone as soon as you reload or open another page. Signed in, it stays in this browser even after you sign out, and so do your projects; on a shared computer the next person can see both. «Sign out and clear this browser» deletes them. Separately, the platform keeps a record of its own: who did what and when, under an account number. The privacy statement says what it holds.",
    "status.state.admitted": "admitted, not published", "status.state.published": "published", "mail.decision.listed": "It is listed under your name, marked «still in development»: {url}",
    "status.delete.confirm": "Delete this contribution entirely? Its text and links are deleted; the platform's record of its steps stays, without your name.",
    "status.item.private": "Only the person who sent this proposal and the platform's team can read it. Sign in on this device first.",
    "status.item.other": "This proposal was sent from another address. Only that account and the platform's team can read it.",
    "me.modules.sub": "Published under your name. Proposals you sent are listed under Documents.", "me.explain.contributor": "Approved: the owner can publish your admitted proposals under your name.", "submit.name.help": "Published modules carry this name.",
    "me.journal.sub": "What you learned, tried, changed. Public entries appear on your public page while the page and its section «Journal» are on; private ones stay with your account.",
    "page.services.yourOwnListOf": "Your own list of things that must be up, in groups you can fold.",
    // T22 und T23: die Lizenz steht am Formular selbst; und mit dem Konto geht mehr als Adresse und Name (eraseActor in server.mjs).
    // M11: eine Zustimmung statt einer Mitteilung, und unter 18 mit den Eltern (Art. 19 ZGB).
    "page.contribute.everythingIsAgpl3": "What you propose appears under AGPL-3.0 and under your name once it is published.",
    "page.contribute.studentsAreWelcomeBring": "Students are welcome. If you are under 18, a parent or guardian has to agree to your proposal; if you are under 13, a teacher or a parent sends it for you, and it appears under that person's name.",
    "submit.licence": "By sending it you agree that your proposal, if it is published, appears under the licence AGPL-3.0 and under your name: others may then use it, change it and pass it on under the same licence. If you are under 18, a parent or guardian has to agree too. Send only what you hold the rights to, and no personal data of children.",
    "me.danger.eraseRest": "Your account goes with everything in it: address, name, profile, files, journal, portfolio, proposals and services. On the next page you decide for each published module whether it stays in the catalogue under your name. Nothing is erased before you confirm there.",
    // Ohne «behalten» geht das Modul mit dem Konto, auch wenn ein Konto nach zwei Jahren ohne Anmeldung gelöscht wird (T18; eraseActor, dormantTick).
    "submit.keep.help": "Off: when your account is erased, the module goes with it, also when the account is erased because nobody signed in for more than two years. You can change this on the status page at any time.",
    // Die Kette beweist nichts, sie zeigt eine spätere Änderung (T19; pages.json in beiden Ordnern).
    "docs.nav.concepts.record-trail.desc": "How a later change shows.", "dev.nav.concepts.record-trail.desc": "How a later change shows.",
    // Das Werkzeug liest seine eigene Kopie und nennt Quelle und Verweis; es prüft nicht auf be.lehrplan.ch (T14).
    "page.tools.gettingAnOverviewOf": "Getting an overview of 363 competencies with more than 2,000 levels can be hard. This tool, a program for your own computer, gives you a quotation with its source and the link to check it on be.lehrplan.ch.",
    "page.tools.weAimToProvide": "We build further tools on request, for a task in your school or organisation.",
    // Ein Rückweg schickt einen Brief mit dem Grund (api/gate.mjs); die Kette nennt nie einen Grund, bei einer Rolle gibt es keinen.
    "page.guidelines.proposalsAreReadAgainst": "Proposals are read against what they claim. You get a plain yes or no, with the reason, by mail. Publishing is the owner's step alone; no module enters the catalogue without it. The owner may take a module back, and you get the reason by mail. The owner may also withdraw a role; the record shows it.",
    "page.review.desc": "The review queue of the owner and the reviewers. Every decision needs a reason.",
    "review.list.sub": "Every decision needs a reason, and it goes to the person by mail.",
    "review.decide.ownerOnly": "Publishing, and taking a module back, is the owner's step. You can admit or reject a proposal while it is in review.",
    // Mit einem Vorschlag geht seit dem 1. November keine Aufzeichnung mehr (POST /api/contributions); die Schritte eines Projekts füllt das Formular vor.
    "page.submit.desc": "Send a module proposal to the entrosana platform: a title, an area, a few lines and, if you like, links to your files. Without signing in, you confirm it by mail.",
    "page.submit.sendAModuleProposal": "Send a module proposal to the entrosana platform: a title, an area, a few lines and, if you like, links to your files.",
    "page.submit.sendAModuleProposal2": "Send a module proposal to the entrosana platform: a title, an area, a few lines and, if you like, links to your files.",
    "cat.tools.lehrplan21-stand-in.facts.3.1": "On the team's own computer, as a script beside the import it measures",
    // eraseActor in api/server.mjs nimmt das alles mit; einen zweiten Brief gibt es nicht (dormantSweep in api/maintenance.mjs).
    "mail.dormant.erase": "Without a sign-in the account is then erased for good, with everything in it: address, name, profile, files, journal, portfolio, proposals and services. Published modules stay only where you chose to keep them under your name. This is the only letter about it.",
    "mail.requestReceived.body": "your request #{id} reached entrosana. It goes to {mailbox}, a mailbox that a large language model (LLM) can read; you can also call {phone}.",
    // Eine Projektseite hat keinen Export; und eine Prüfung vom Server aus weist der Dienst ausserhalb des Teams ab (403).
    "status.offline": "The platform's server is not reachable right now. Try again in a moment; the projects on this device are not affected.",
    "services.legacy.text": "They were kept in the browser only, so the server never saw them and no other device shows them. Move them to your account: an entry without a check becomes a heartbeat. A check that connects from our server runs only for the platform's team at present; for any other account such an entry stays here.",
  };
  for (const [key, want] of Object.entries(is)) assert.equal(text(key), want, key);
  // Die Kontoseite: wer die Kette nachrechnen kann, was das Team sieht, und was der Knopf herunterlädt.
  assert.match(text("me.info.trail"), /Separately, the platform keeps a record of its own: who did what and when, under an account number\. The privacy statement says what it holds\.$/);
  assert.match(text("me.info.private"), /What the team \(owner and reviewers\) sees, to do its work: your account with its sign-in e-mail address, your profile \(also while your public page is off\), proposals before they are published, applications, requests, the invitations you send \(address and message\) and the services you watch \(with their address\)\.$/);
  assert.match(text("me.data.sub"), /^Download what is stored with your account\. /);
  // Die Richtlinien: Schulpersonal, und die Fristen mit den Vorschlägen.
  assert.match(text("page.guidelines.theHubHoldsNo"), /Teachers and other school staff register as adults/);
  assert.match(text("page.guidelines.signInLinksLast"), /Unconfirmed addresses and proposals that are never confirmed are deleted after 7 days/);
  assert.match(text("page.guidelines.signInLinksLast"), /A confirmed proposal has no deletion date: an accepted one stays while it is accepted or published, a rejected or withdrawn one until you delete it\./);
  assert.match(text("page.guidelines.signInLinksLast"), /is erased three months later, unless someone signs in\./);
  // Was auf keiner Seite mehr steht.
  const gone = [/Open it within 7 days/, /Only for the confirmation link and our answer/, /anyone can verify it/, /Download everything the platform holds/, /An account adds your own page and space/,
    /nothing you type is stored or logged|We do not log what you type/, /Replies come from info@/, /in a few minutes/, /A report goes to the team with the reason/, /Teachers and schools register/,
    /the team answers\./, /The request goes to info@entrosana\.com/, /\(LLM\) reads/, /kept in Switzerland and the EU/, /Erase everything the platform holds/, /person on our team reads it/,
    /the reason in the chain|and into the chain/, /not yet, with the reason/, /read from the machine by a snapshot script|snapshot\.sh/, /quiet ones stay folded/, /\be14\b/, /steps and records/, /then grey|Grey:/, /admit, hold or reject/, /answers within a few days/,
    /do not have to go and look/, /can be changed afterwards/, /verified on be\.lehrplan/, /models will be available/, /ⓘ/, /nothing sent$/];
  for (const re of gone) for (const [key, t] of all) assert.doesNotMatch(t, re, key);
  // Wortregeln des Projekts, über alle Texte der Seiten: «large language model», nie «AI», «the app», «the Hub».
  for (const [key, t] of all) { assert.doesNotMatch(t, /(?<!large )language models?\b/i, key + ": «language model» ohne «large»"); assert.doesNotMatch(t, /\bAI\b|\bthe app\b|\bthe Hub\b/, key); }
});

// Textprüfung T11: «take into review» ist ein Schritt, kein Entscheid. Vorher fragte die Seite auch dafür nach einem Grund und
// sagte, er gehe per Brief an die Person; es ging keiner hinaus. Die Entscheide verlangen ihn weiter.
const OWNER = { "entrosana-app:token": JSON.stringify({ token: "tok", expires: new Date(Date.now() + 30 * 86400e3).toISOString(), id: 1, standing: "owner" }) };
const PROPOSAL = { id: 7, title: "Garten", status: "confirmed", area: "social", created: "2026-12-01T10:00:00.000Z", actor_id: 2, files: [], records: [], checks: [], trail_ok: null };
const review = async (search, api) => { const p = await page({ script: "assets/review.js", hosts: ["review"], path: "/review", search, store: OWNER, api }); assert.deepEqual(p.errors, []); return p; };
// Zwei ältere Einträge trugen noch, was neue nicht mehr tragen (T16, T20): eine Zeile über eine Aufzeichnung, die niemand geprüft
// hat, und «not yet edited» bei einem Modul, das längst im Katalog steht.
test("katalog: kein veröffentlichtes modul nennt eine ungeprüfte aufzeichnung oder heisst noch «not yet edited»", () => {
  const list = readCatalogue(join(ROOT, "assets", "catalogue.js")).modules.list.filter((e) => e.track === "contributed"); assert.ok(list.length >= 2);
  for (const e of list) { assert.doesNotMatch(JSON.stringify(e.facts || []), /not verified|not yet/i, e.slug); assert.ok((e.facts || []).length >= 3, e.slug); }
});
// Das offene Repository heisst seit dem 13. Dezember 2026 «tools»; GitHub leitet den alten Namen nur weiter, solange ihn niemand neu vergibt.
test("verweise: keine seite nennt den alten namen des offenen repositorys", () => {
  for (const [f, n] of [["index.html", 1], ["contribute.html", 1], ["assets/catalogue.js", 1]]) { const t = readFileSync(join(ROOT, f), "utf8"); assert.doesNotMatch(t, /github\.com\/entrosana\/hub\b/, f); assert.equal(t.split("https://github.com/entrosana/tools").length - 1, n, f); }
});
test("prüfseite: «take into review» fragt nach keinem grund; jeder entscheid verlangt ihn und sagt, dass er per brief geht", async () => {
  const sent = [], open = async (status) => { const p = await review("?c=7", { "GET /api/contributions/7": () => [200, { ok: true, item: { ...PROPOSAL, status } }], "PATCH /api/contributions/7": (r) => { sent.push(r.body); return [200, { ok: true }]; } });
    const form = p.body.querySelector(".rev__form"); return { p, step: form.querySelector("select"), field: form.querySelector("textarea"), button: form.querySelector("button"), says: () => form.querySelectorAll("p").pop().textContent, notes: form.querySelectorAll("p").slice(0, -1) }; };
  const a = await open("confirmed"); assert.deepEqual([a.step, a.field, a.button.textContent], [null, null, "take into review"]);
  a.button.click(); await a.p.settle(); assert.deepEqual(sent.splice(0), [{ status: "reviewing" }]);
  for (const [status, steps] of [["reviewing", ["published", "admitted", "rejected"]], ["admitted", ["published"]], ["published", ["admitted"]]]) {
    const v = await open(status); assert.deepEqual(v.step.querySelectorAll("option").map((o) => o.value), steps.length > 1 ? ["", ...steps] : steps); assert.equal(v.button.textContent, "Decide");
    assert.equal(v.field.placeholder, "Reason, at least three characters; it goes to the person by mail.");
    // T21: was mit einem zurückgenommenen Modul verloren geht, steht vor dem Klick da, nur bei diesem Schritt, und die Wahl nennt es auch vorgelesen.
    assert.deepEqual(v.notes.map((n) => n.textContent), status === "published" ? ["Its page with all later changes to the text, its points and its list of contributors go with it."] : [], status);
    assert.equal(v.step.getAttribute("aria-describedby"), v.notes.length ? v.notes[0].id : null); assert.ok(!v.notes.length || v.notes[0].id);
    for (const step of steps) { v.step.value = step; v.field.value = " ab "; v.button.click(); await v.p.settle(); assert.deepEqual([sent.length, v.says()], [0, "Reason missing."], step);
      v.field.value = " Passt gut. "; v.button.click(); await v.p.settle(); assert.deepEqual(sent.splice(0), [{ status: step, reason: "Passt gut." }]); }
  }
});

// Zweite Durchsicht (2026-12-27): «admit and publish» stand zuoberst in der Liste und war damit schon gewählt. Seit es in einem
// Schritt geht, hätte «Decide» mit dem Text einer Ablehnung das Modul veröffentlicht. Bei mehreren Wegen ist zuerst keiner gewählt.
test("prüfseite: ohne gewählten entscheid geht nichts hinaus, auch nicht mit einem grund", async () => {
  const sent = [], p = await review("?c=7", { "GET /api/contributions/7": () => [200, { ok: true, item: { ...PROPOSAL, status: "reviewing" } }], "PATCH /api/contributions/7": (r) => { sent.push(r.body); return [200, { ok: true, item: {} }]; } });
  const form = p.body.querySelector(".rev__form"), first = form.querySelector("option"); assert.deepEqual([first.value, first.textContent], ["", "Choose a decision"]);
  form.querySelector("textarea").value = "Der Ablauf fehlt."; form.querySelector("button").click(); await p.settle();
  assert.deepEqual([sent, form.querySelector("p").textContent, p.focused().tag], [[], "Choose a decision first.", "select"]);
  form.querySelector("select").value = "rejected"; form.querySelector("button").click(); await p.settle(); assert.deepEqual(sent, [{ status: "rejected", reason: "Der Ablauf fehlt." }]);
});

// Textprüfung T16: mit einem Vorschlag geht seit dem 1. November 2026 keine Aufzeichnung mehr mit; trotzdem stand bei jedem «Trail: —»
// und «Trail: nothing sent». Die Zeile steht nur noch, wo eine gespeichert ist.
test("prüfseite: die zeile zur aufzeichnung steht nur bei einem vorschlag, der eine hat", async () => {
  const items = [null, 1, 0].map((trail_ok, i) => ({ ...PROPOSAL, id: i + 1, trail_ok }));
  const queue = await review("", { "GET /api/contributions": () => [200, { ok: true, items }] });
  assert.deepEqual(queue.body.querySelectorAll(".rev").map((r) => [r.querySelector(".rev__id span").textContent, r.children[3].textContent]), [["#3", "Trail: wrong"], ["#2", "Trail: verified"], ["#1", ""]]);
  for (const [item, line] of [[items[0], null], [items[1], "verified on the server"], [items[2], "does not verify"]]) {
    const p = await review("?c=" + item.id, { ["GET /api/contributions/" + item.id]: () => [200, { ok: true, item }] }), dl = p.body.querySelector("dl"), terms = dl.querySelectorAll("dt").map((n) => n.textContent);
    assert.equal(terms.includes("Trail"), !!line); assert.ok(terms.includes("Submitter")); if (line) assert.equal(dl.querySelectorAll("dd")[terms.indexOf("Trail")].textContent, line);
  }
});

// Die Anfrageseite nannte für jede Art info@entrosana.com. «Report a module or tool» und «Contribute to a module» gehen
// aber an sygnif@entrosana.com, und das kann ein grosses Sprachmodell lesen: das muss vor dem Senden dastehen, nicht danach.
test("anfrageseite: unter der auswahl und nach dem senden steht das postfach der gewählten art", async () => {
  // Beide Postfächer mit dem Satz über das Sprachmodell (2026-12-28: für info@ prüfte ihn niemand); das andere darf gar nicht vorkommen.
  const SYGNIF = /sygnif@entrosana\.com, a mailbox that a large language model \(LLM\) can read/, INFO = /info@entrosana\.com, a mailbox that a large language model \(LLM\) can read/, not = (box) => (box === INFO ? /info@/ : /sygnif@/);
  for (const [kind, where, other] of [["module", INFO, SYGNIF], ["track", INFO, SYGNIF], ["tool", INFO, SYGNIF], ["service", INFO, SYGNIF], ["other", INFO, SYGNIF], ["report", SYGNIF, INFO], ["contribute", SYGNIF, INFO]]) {
    const posts = [];
    const p = await page({ script: "assets/request.js", hosts: ["request"], api: { "POST /api/requests": (r) => { posts.push(r.body); return [202, { ok: true, id: 12 }]; } } });
    assert.deepEqual(p.errors, []);
    const form = p.all((n) => n.tag === "form")[0], select = form.querySelector("select"), help = select.parentNode.querySelector(".help");
    assert.doesNotMatch(p.withText(/^Everything is required/, "p")[0].textContent, /@/, "die Zeile über dem Formular nennt ein Postfach für alle Arten");
    assert.match(help.textContent, INFO, "vorgewählt ist eine Anfrage für ein Modul: info@");
    select.value = kind; select.fire("change");
    assert.match(help.textContent, where, kind + ": unter der Auswahl steht nicht, wohin es geht"); assert.equal(p.withText(/^Write a mail instead$/, "a")[0].href, "mailto:" + (where === SYGNIF ? "sygnif" : "info") + "@entrosana.com", kind + ": der Brief ginge anderswohin, als der Satz sagt"); assert.doesNotMatch(help.textContent, not(other), kind); assert.notEqual(help.hidden, true);
    const inputs = form.querySelectorAll("input"); inputs.find((i) => i.type === "text").value = "Anna Meier"; inputs.find((i) => i.type === "email").value = "anna@example.org"; form.querySelector("textarea").value = "Ten words about what I need from you.";
    form.fire("submit"); await p.settle();
    assert.equal(posts.length, 1); assert.equal(posts[0].kind, kind);
    const line = p.withText(/^Received as request #12\./, "p")[0].textContent;
    assert.match(line, where, kind + ": nach dem Senden steht das falsche Postfach"); assert.doesNotMatch(line, not(other), kind);
  }
  // Von der Seite eines Moduls kommt man mit der Art «report»: das Postfach steht sofort da.
  const p = await page({ script: "assets/request.js", hosts: ["request"], search: "?kind=report&module=ein-modul" });
  assert.match(p.all((n) => n.tag === "select")[0].parentNode.querySelector(".help").textContent, SYGNIF);
});

test("docs: beide ordner sagen dasselbe wie die verbindliche erklärung, und was die seiten sagen", () => {
  for (const rel of ["index.md", "concepts/record-trail.md", "privacy/summary.md", "privacy/retention.md", "get-started/set-up-your-profile.md", "how-to/keep-files.md", "how-to/export-or-erase.md", "reference/files.md", "reference/accounts-and-profiles.md",
    "reference/errors-and-limits.md", "reference/requests-and-proposals.md", "reference/api-overview.md", "reference/team-endpoints.md",
    "concepts/review-and-publishing.md", "concepts/services-and-heartbeats.md", "how-to/watch-a-service.md", "changelog.md"])
    assert.equal(read("docs-site", rel), read("docs-dev", rel), rel + ": die beiden Ordner weichen ab");
  for (const [name, t] of both("privacy/summary.md")) {
    assert.ok(t.includes("while the page is off, the picture's address answers only with its key, and the platform gives that key to your account alone."), name + ": der Satz zum Bild");
    assert.ok(t.includes("Teachers and other school staff register as adults"), name); assert.ok(t.includes("- Download what is stored with your account, as JSON."), name);
    assert.doesNotMatch(t, /only your own signed-in devices|Mail to info@entrosana\.com is read by people|Teachers and schools|everything the platform holds/, name);
  }
  for (const [name, t] of both("privacy/retention.md")) {
    assert.ok(t.startsWith("# What is kept, and for how long\n\nMany things the entrosana platform stores have a deletion date; where there is none, the table says so."), name);
    assert.ok(t.includes("| Proposals, never confirmed | name, address, title, area, the text, links to files you host elsewhere | 7 days |"), name);
    assert.ok(t.includes("| Proposals, accepted | the same, and the reason given with the latest decision | no deletion date; kept while the proposal is accepted or its module is in the catalogue |"), name + ": die Zeile für angenommene Vorschläge");
    assert.ok(t.includes("| Proposals, rejected or withdrawn | the same; for a rejected one also the reason | no deletion date; you can delete them on the status page |"), name + ": die Zeile für abgelehnte und zurückgezogene");
    assert.doesNotMatch(t, /Everything the entrosana platform stores has a deletion rule|is the one exception/, name);
    // «Record trail» ist die Liste im Browser; was der Dienst aufschreibt, heisst «the platform's record» (zweite Durchsicht).
    for (const f of ["reference/team-endpoints.md", "reference/files.md", "reference/accounts-and-profiles.md", "how-to/keep-files.md", "how-to/add-contributors.md"]) for (const [n, u] of both(f)) {
      assert.doesNotMatch(u, /\blines? (?:in|into) the record trail|count towards the record trail/, n); assert.match(u, /\bline?s? (?:in|into) the platform's record/, n);
    }
    // Die Tabelle bleibt eine Tabelle: jede Zeile hat drei Spalten.
    for (const row of t.split("\n").filter((l) => l.startsWith("|"))) assert.equal(row.split("|").length, 5, name + ": " + row.slice(0, 60));
  }
  for (const [name, t] of both("get-started/set-up-your-profile.md")) { assert.ok(t.includes("its address answers only with the picture's key, and the platform gives that key to your account alone."), name); assert.doesNotMatch(t, /only your own signed-in devices/, name); }
  for (const [name, t] of both("how-to/keep-files.md")) assert.ok(t.includes("a copy that a browser or the delivery network fetched while the file was public can still be served for about five minutes after that."), name);
  for (const [name, t] of both("reference/files.md")) assert.ok(t.includes("So the link to a file that was just made private, renamed or deleted can still answer for about five minutes. So can the link to a public file whose account was just put on hold."), name);
  for (const [name, t] of [...both("how-to/export-or-erase.md"), ...both("reference/accounts-and-profiles.md")]) { assert.ok(t.includes("what is stored with your account: account, profile in every language, journal,"), name); assert.doesNotMatch(t, /everything the platform holds about you/, name); }
  for (const [name, t] of [...both("reference/errors-and-limits.md"), ...both("reference/requests-and-proposals.md")]) { assert.doesNotMatch(t, /in a few minutes/, name); assert.match(t, /send (it|the proposal) again later/, name); }
  // Prüfen und Veröffentlichen (Textprüfung vom 2026-12-27, T5 und T6): die Zeile der Kette trägt keinen Grund, das Zurücknehmen
  // schickt einen, und die Prüfungen vor dem Veröffentlichen zeigt die Prüfseite, nicht die Statusseite der Person.
  for (const [name, t] of both("concepts/review-and-publishing.md")) {
    assert.ok(t.includes("- **Take into review:** a reviewer or the owner. It is a step, not a decision: it needs no reason, and no mail goes out.\n- **Admit, reject:** a reviewer or the owner, always with a reason of at least three characters."), name);
    assert.ok(t.includes("- **Take back:** the owner alone, with a reason that goes to the submitter by mail."), name); assert.ok(t.includes("The reason stays with the proposal, not in the record."), name);
    assert.doesNotMatch(t, /account number and the reason|status page of the proposal shows the same|[Aa]dmit, hold/, name);
  }
  assert.doesNotMatch(read("assets", "status.js"), /\.checks\b/, "zeigt die Statusseite die Prüfungen doch, darf es auch in den Docs stehen");
  // Fällt etwas aus, geht keine Nachricht hinaus (T12): das steht, wo eine Person sich darauf verlassen würde.
  for (const [name, t] of [...both("concepts/services-and-heartbeats.md"), ...both("how-to/watch-a-service.md")]) { assert.match(t, /sends no message when something is down/, name); assert.doesNotMatch(t, /tell you whether/, name); }
  // Die Kette rechnet nur das Team nach (GET /api/audit/verify verlangt das Recht «decide»: reviewer und owner): so steht
  // es auf der Kontoseite, und so in den Docs (vorher «anyone can verify», «Anyone may call it», und der Aufruf stand
  // unter «Public, no token»).
  for (const [name, t] of both("index.md")) { assert.ok(t.includes("a chain the team can verify."), name); assert.doesNotMatch(t, /anyone can verify/, name); }
  for (const [name, t] of both("concepts/record-trail.md")) { assert.ok(t.includes("Only the team (reviewers and the owner) may call it."), name); assert.doesNotMatch(t, /Anyone may call it/, name); }
  for (const [name, t] of both("reference/api-overview.md")) assert.doesNotMatch(t.slice(t.indexOf("## Public, no token")), /audit\/verify/, name + ": der Aufruf steht noch unter «Public, no token»");
  for (const [name, t] of both("reference/team-endpoints.md")) assert.ok(t.includes("| `GET /api/audit/verify` | the check of the record chain: whether it holds, and how many lines it has |"), name);
  // Der Kopf, an dem der Satz über die fünf Minuten hängt.
  assert.match(read("api", "server.mjs"), /const open = !!\(row && row\.public && !holdOf\(db, actorId\)\);[\s\S]{0,1200}"Cache-Control": open \? "public, max-age=300" : "private, no-store"/);
});

// Zwischen zwei Sätzen steht im Deutschen ein Komma oder ein Punkt, kein Strichpunkt (2026-12-30). Er bleibt nur in einer Aufzählung, deren Teile selbst Kommas haben: LISTS nennt sie,
// auf den Seiten mit dem Schlüssel, im Handbuch mit dem Anfang des Absatzes oder der Tabellenzeile. Eine Antwort des Diensts steht im Handbuch englisch in «…», wie er sie gibt, mit
// ihrem Strichpunkt; Beispiele im Code zählen nicht. Ein Eintrag, den es nicht mehr braucht, fällt ebenso auf wie ein neuer Strichpunkt.
test("deutsch: kein strichpunkt zwischen zwei sätzen, auf den seiten, in den mails und im handbuch", () => {
  const LISTS = { "assets/i18n/de.json": ["me.info.public"], "api/i18n/de.json": [],
    "changelog.md": ["- Die Seiten zum Datenschutz sind in drei Punkten genauer: "], "concepts/services-and-heartbeats.md": ["Du hast Dinge, die laufen müssen: "],
    "privacy/retention.md": ["| Konto | ", "| Profil | ", "| Dienste | "], "privacy/summary.md": ["Infomaniak Network SA, Schweiz "] };
  const say = (where) => where + ": zwischen zwei Sätzen ein Komma oder ein Punkt; ist es eine Aufzählung mit eigenen Kommas, gehört sie in LISTS";
  for (const f of ["assets/i18n/de.json", "api/i18n/de.json"]) { const D = JSON.parse(read(f)); assert.ok(Object.keys(D).length > 50, f); assert.deepEqual(Object.keys(D).filter((k) => (typeof D[k] === "string" ? D[k] : D[k].text).includes(";")), LISTS[f], say(f)); }
  const answers = new Set(Object.values(EN).map((v) => v.text)), prose = (t) => t.replace(/^(```|~~~)[^]*?^\1.*$/gm, "").replace(/`[^`\n]*`/g, "").replace(/&#?\w+;/g, "").replace(/«([^«»]*)»/g, (m, x) => (answers.has(x) ? "" : m));
  let pages = 0; for (const dir of ["docs-site", "docs-dev"]) for (const f of readdirSync(join(ROOT, dir, "de"), { recursive: true }).filter((x) => x.endsWith(".md"))) { pages++;
    const left = prose(read(dir, "de", f)).split("\n").map((l) => l.trim()).filter((l) => l.includes(";")), begins = LISTS[f] || []; assert.deepEqual(left.filter((l) => !begins.some((x) => l.startsWith(x))), [], say(dir + "/de/" + f)); assert.equal(left.length, begins.length, dir + "/de/" + f + ": LISTS nennt eine Zeile, in der keiner mehr steht"); }
  assert.ok(pages > 50, "beide Ordner des Handbuchs");
});

// Befund 8 der Durchsicht vom 27.12.2026: wer zu einem unserer Postfächer geführt wird, erfährt dort, dass ein grosses Sprachmodell mitlesen kann.
test("postfächer: wer info@ oder sygnif@ nennt, sagt dazu, dass ein grosses sprachmodell mitlesen kann", async () => {
  const BOX = /(info|sygnif)@entrosana\.com/, NOTE = /large language model \(LLM\)/, NOTE_LINK = ", a mailbox that a large language model (LLM) can read";
  const IN_LANG = { de: /grosse[ns]? Sprachmodell \(LLM\)/, es: /modelo de lenguaje( \w+)? \(LLM\)/ };
  for (const [k, v] of Object.entries(EN)) if (BOX.test(v.text)) assert.match(v.text, NOTE, k);
  for (const f of readdirSync(ROOT).filter((x) => x.endsWith(".html"))) read(f).split("\n").forEach((l, i) => { if (BOX.test(l)) assert.match(l, NOTE, f + ":" + (i + 1)); });
  for (const d of ["docs-site", "docs-dev", "atrium-site"]) for (const f of readdirSync(join(ROOT, d), { recursive: true }).filter((x) => x.endsWith(".md"))) { const t = read(d, f), l = (/^(de|es)[\\/]/.exec(f) || [])[1]; if (BOX.test(t)) assert.match(t, l ? IN_LANG[l] : NOTE, d + "/" + f); }
  // Die übersetzten Texte sagen dasselbe in ihrer Sprache, Satz für Satz: wer das Postfach nennt, nennt auch das Sprachmodell.
  for (const l of Object.keys(IN_LANG)) for (const f of [["assets", "i18n", l + ".json"], ["api", "i18n", l + ".json"]]) {
    let j; try { j = JSON.parse(read(...f)); } catch (e) { continue; }   // für diese Sprache gibt es die Datei noch nicht
    for (const [k, v] of Object.entries(j.strings || j)) { const t = typeof v === "string" ? v : (v && v.text) || ""; if (BOX.test(t)) assert.match(t, IN_LANG[l], f.join("/") + ": " + k); }
  }
  assert.match(read("README.md"), /info@entrosana\.com\), a mailbox that a large language model \(LLM\) can read/);
  // Verweise, deren Adresse das Skript setzt: die Karte eines Moduls und der Weg per Brief, wenn der Dienst nicht antwortet.
  const entry = { slug: "x", title: "X", lede: "", meta: "", track: "available", area: "social", by: "entrosana" };
  let p = await page({ script: "assets/cards.js", prepare: (body, make) => { body.appendChild(make("div", { "data-area-tabs": "" })); body.appendChild(make("div", { "data-area-panel": "" })); }, globals: { __catalogue: { modules: { title: "Modules", tracks: [], list: [entry] }, tools: { title: "Tools", tracks: [], list: [] } } }, api: { "GET /api/modules/meta": () => [200, { items: {} }] } });
  assert.deepEqual(p.errors, []); assert.ok(p.all((n) => n.className === "mcard__contact")[0].textContent.includes("info@entrosana.com" + NOTE_LINK));
  p = await page({ script: "assets/submit.js", hosts: ["submit"], api: { "POST /api/contributions": () => Promise.reject(new Error("offline")) } }); assert.deepEqual(p.errors, []);
  const f = p.all((n) => n.tag === "form")[0], [name, mail, title] = ["text", "email"].map((k) => f.querySelectorAll("input").find((i) => i.type === k)).concat(f.querySelectorAll("input").filter((i) => i.type === "text")[1]);
  name.value = "Anna Meier"; mail.value = "anna@example.org"; title.value = "Ein Garten für die Schule"; f.querySelectorAll("textarea")[0].value = "What it does, in enough words, and how it is checked."; for (const c of f.querySelectorAll("input").filter((i) => i.type === "checkbox")) c.checked = true;
  f.fire("submit"); await p.settle(); assert.equal(p.withText(/^Mail it instead$/, "a").length, 1, p.text().slice(-400)); assert.ok(p.text().includes("The mail goes to info@entrosana.com" + NOTE_LINK + "."));
});

// Befund 26: ein Bestätigungslink geht nur hinaus, wenn die Adresse nicht die des angemeldeten Kontos ist.
test("vorschlag: angemeldet und mit der eigenen adresse steht nichts von einem bestätigungslink da, sonst schon", async () => {
  const store = { "entrosana-app:token": JSON.stringify({ token: "tok", expires: new Date(Date.now() + 30 * 86400e3).toISOString(), id: 3, standing: "collector", name: "Anna", email: "anna@example.org" }) };
  const p = await page({ script: "assets/submit.js", hosts: ["submit"], store }); assert.deepEqual(p.errors, []);
  const mail = p.all((n) => n.tag === "input" && n.type === "email")[0], help = () => mail.parentNode.querySelector(".help").textContent;
  assert.equal(mail.value, "anna@example.org"); assert.match(help(), /^For our answer\. The notice about your proposal names you/);
  mail.value = "schule@example.org"; mail.fire("input"); assert.match(help(), /^For the confirmation link and our answer\./); mail.value = "Anna@Example.org "; mail.fire("input"); assert.match(help(), /^For our answer\./);
  const q = await page({ script: "assets/submit.js", hosts: ["submit"] }); assert.match(q.all((n) => n.tag === "input" && n.type === "email")[0].parentNode.querySelector(".help").textContent, /^For the confirmation link/);
});

// Befund 25: Sätze, die eine Lehrperson falsch verstünde («rail», «2 · 5 open», «As team»), und das Bild, dessen Format der Browser nicht kennt.
test("konto und projekte: die leiste heisst menü, gezählt werden schritte, und nur das eigentümerkonto liest, dass es jedes modul ändern kann", () => {
  assert.deepEqual(all.filter(([k, v]) => /\brail\b/i.test(v) && !/^docs\./.test(k)).map(([k]) => k), []);
  assert.equal(text("me.oversight.projectsOpen.one"), "{n} · {open} open step"); assert.equal(text("me.oversight.projectsOpen.other"), "{n} · {open} open steps"); assert.match(text("me.pic.notImage"), /^This browser does not recognise/);
  assert.equal(text("me.modules.team"), "As the owner you can edit every module in the catalogue."); assert.match(read("api", "server.mjs"), /routes\.set\("GET \/api\/me\/modules", \(ctx\) => \{\n[^\n]*\n  const team = can\(ctx\.actor, "publish"\);/);
});
