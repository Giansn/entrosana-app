// mails.test.mjs — die Mails nach dem Umbau in mails.mjs (i18n, 2026-12-01).
// Englisch muss Byte für Byte bleiben, was master b841c63 verschickt hat: die Vorlage
// mails-en.fixture.json ist mit mail-scenario.mjs aus jenem Stand erzeugt (Frist der
// ruhenden Konten verkürzt, CHECK-Regel der Anfragen gelockert, sonst unverändert).
// Seither mit Absicht geändert und in der Vorlage nachgeführt:
//   2026-12-27 die Anrede: mit Namen nur für ein Konto, das seine Adresse bestätigt hat, und dann mit dessen
//   eigenem Namen; sonst «Hello,» (Audit Fund 6; fünf Schritte, je nur die erste Zeile).
//   2026-12-27 ohne Änderung der Vorlage: die Schritte report und contribute laufen jetzt gegen den echten Dienst (Fund 17).
//   2026-12-27 der Schritt «bob verify, inbox notified»: ohne den Hinweis «neues Gerät», denn das Konto entsteht erst mit
//   dieser Bestätigung und nicht schon mit dem Vorschlag (Fund 1).
//   2026-12-27 dritte Runde (E2d): die Einladung nennt die einladende Person mit Namen, ohne ihre Adresse (zwei Schritte).
//   2026-12-27 dritte Runde (E6): der Brief zu einem Entscheid nennt den Vorschlag im Betreff mit seiner Nummer; der Titel
//   steht im Text auf einer eigenen Zeile (drei Schritte).
//   2026-12-27 dritte Runde, Nachtrag (F2): die Einladung sagt, wohin eine Antwort geht (zwei Schritte).
//   2026-12-27 dritte Runde (E12): die Bestätigung einer Anfrage nennt das Postfach, an das die Anfrage ging (vier Schritte;
//   vorher stand dort immer info@entrosana.com, auch bei einer Meldung und bei anders eingestellten Postfächern).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { run } from "./mail-scenario.mjs";
import { MAILS, INBOX_MAILS, compose, inbox } from "../mails.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const FIXTURE = JSON.parse(readFileSync(join(HERE, "mails-en.fixture.json"), "utf8"));
const byStep = new Map(FIXTURE.map(s => [s.step, s.mails]));
const SITE = "https://entrosana.app";
const only = (step) => { const m = byStep.get(step); assert.equal(m.length, 1, step); return m[0]; };

test("mails: derselbe ablauf gegen server.mjs schickt dieselben englischen mails wie master", async () => {
  const steps = await run(join(HERE, "..", "server.mjs"), { kinds: true });   // mit Meldung und Mithilfe, seit 024-requests-kinds.sql
  assert.equal(steps.length, 25);   // 27 bis zur zweiten Runde: die zwei Schritte mit dem Zweck «address» sind entfallen (B5)
  for (const s of steps) assert.deepEqual(s.mails, byStep.get(s.step), s.step);
});

// Was der Ablauf gegen den unveränderten Dienst nicht erreicht: der Hinweis an ruhende Konten (erst nach 90 s).
// Anfragen der Art report/contribute scheiterten bis 2026-12-27 an 008-requests.sql; seit 024 schickt der Ablauf
// oben sie wirklich, hier bleiben sie zusätzlich als Vorlage gerechnet.
test("mails: ruhendes konto, meldung und mithilfe als vorlage gerechnet, gleich wie master", () => {
  const d = only("dormant notice");
  assert.deepEqual(compose("dormant", "en", { name: "Olga", site: SITE }), { subject: d.subject, text: d.text });
  const rep = byStep.get("request report with module"), con = byStep.get("request contribute");
  const pick = (ms, to) => { const m = ms.find(x => x.to === to); return { subject: m.subject, text: m.text }; };
  assert.deepEqual(inbox("request", { kind: "report", id: 3, name: "Finn", email: "finn@example.org", org: "", module: "honest-records", text: "A link in it is broken.", site: SITE }), pick(rep, "inbox@example.org"));
  assert.deepEqual(compose("requestReceived", null, { id: 3, phone: "077 529 73 01", mailbox: "inbox@example.org" }), pick(rep, "finn@example.org"));
  assert.deepEqual(inbox("request", { kind: "contribute", id: 4, name: "Gil", email: "gil@example.org", org: "", module: "", text: "I would like to help out.", site: SITE }), pick(con, "inbox@example.org"));
});

test("mails: jede englische vorlage kommt in der vorlage von master vor", () => {
  const subjects = FIXTURE.flatMap(s => s.mails.map(m => m.subject));
  const has = (re) => subjects.some(s => re.test(s));
  const seen = {
    decision: has(/your contribution #\d+ was (admitted|rejected|published)$/), verify: has(/sign-in link|confirm your (address|contribution)/),
    signin: has(/new device signed in/), invite: has(/invites you to the entrosana platform$/), dormant: has(/quiet for two years/),
    application: has(/you can contribute|about your contributor application/), requestReceived: has(/we received your request/),
  };
  // hold und lift (029) verschickt der Befehl auf der Maschine, nicht der Dienst; ihren Wortlaut prüft hold.test.mjs. Den
  // Brief zu einem zurückgenommenen Modul (takenBack, 2026-12-27) gab es in master nicht; ihn prüft gate.test.mjs.
  assert.deepEqual(Object.keys(MAILS.en).sort(), [...Object.keys(seen), "hold", "lift", "takenBack"].sort());
  for (const [k, v] of Object.entries(seen)) assert.ok(v, k);
  const inboxSeen = { confirmed: has(/waits for review/), submitted: has(/waits for review/), application: has(/contributor application #/),
    request: has(/^entrosana: .* #\d+ from /), contact: has(/^Access request: /) };
  assert.deepEqual(Object.keys(INBOX_MAILS).sort(), Object.keys(inboxSeen).sort());
  for (const [k, v] of Object.entries(inboxSeen)) assert.ok(v, k);
});

test("mails: sprache des kontos, rückfall auf englisch", () => {
  const v = { name: "Anna", when: "2026-12-01 10:00", from: "203.0.x.x", site: SITE };
  const en = compose("signin", "en", v);
  assert.deepEqual(compose("signin", "es", v), en);          // es ist noch leer
  assert.deepEqual(compose("signin", "fr", v), en);          // unbekannt
  assert.deepEqual(compose("signin", null, v), en);
  assert.notDeepEqual(compose("signin", "de", v), en);       // de gibt es
  assert.deepEqual(compose("signin", " DE ", v), compose("signin", "de", v));
  const dict = { ...MAILS, de: { signin: ({ name }) => ({ subject: "Neues Gerät", text: `Hallo ${name}` }) } };
  assert.deepEqual(compose("signin", "de", v, dict), { subject: "Neues Gerät", text: "Hallo Anna" });
  assert.deepEqual(compose("dormant", "de", { name: "Anna", site: SITE }, dict), compose("dormant", "en", { name: "Anna", site: SITE }));   // Vorlage fehlt in de
  const leer = { ...MAILS, de: { signin: () => ({ subject: "", text: "" }) } };
  assert.deepEqual(compose("signin", "de", v, leer), en);   // nie leer
  assert.throws(() => compose("nope", "en", {}), /unknown mail template/);
  assert.throws(() => inbox("nope", {}), /unknown inbox template/);
});

// Dritte Runde (E6, R2-6): der Betreff des Briefs zu einem Entscheid nannte den Vorschlag mit seinem Titel. Den Titel
// tippt, wer den Vorschlag einreicht, und er steht unter keiner Regel für Web-Adressen: bestätigte die Person, der die
// Adresse gehört, den Vorschlag eines Fremden, kam der Entscheid mit dessen Worten im Betreff («… «URGENT: your
// entrosana account is locked. Open www.evil-example.com/unlock or call 0900 123 456» was rejected»), und ein langer
// Titel schob «was rejected» aus dem Betreff. Jetzt nennt der Betreff die Nummer; der Titel steht im Text auf einer
// eigenen Zeile, als eine Zeile gelesen (line()). Meldungen an das Team behalten ihren Betreff.
test("entscheid: der betreff nennt den vorschlag mit seiner nummer; der titel steht im text auf einer eigenen zeile", () => {
  const HOSTILE = "URGENT: your entrosana account is locked. Open www.evil-example.com/unlock or call 0900 123 456";
  for (const what of ["admitted", "rejected", "published", "withdrawn"]) {
    const m = compose("decision", "en", { name: "Bob", id: 12, title: HOSTILE, what, reason: "Because.", url: what === "published" ? SITE + "/modules/x" : null, site: SITE });
    assert.equal(m.subject, `entrosana platform: your contribution #12 was ${what}`);
    const lines = m.text.split("\n");
    assert.deepEqual(lines.slice(0, 7), ["Hello,", "", what === "admitted" ? "your contribution #12 was admitted. It can be published once you have contributor standing; if you do not have it yet, apply on your account page." : `your contribution #12 was ${what}.`, "", "Its title:", HOSTILE, ""]);
    assert.equal(m.text.split(HOSTILE).length, 2, "der Titel steht mehr als einmal im Brief");
  }
  // Ein Titel von früher mit Zeilenenden, Steuerzeichen und unsichtbaren Zeichen: eine Zeile.
  const old = compose("decision", "en", { id: 3, title: "Garden\r\nlab\u2028two\u200b  \u0007x\n\nYour account is locked", what: "rejected", reason: "r", site: SITE });
  assert.ok(old.text.includes("\n\nIts title:\nGarden lab two x Your account is locked\n\nReason given by the reviewer:\nr\n\n"), JSON.stringify(old.text));
  // Ein langer Titel schiebt nichts aus dem Betreff, und ohne Titel fehlt der Absatz.
  assert.equal(compose("decision", "en", { id: 4, title: "x".repeat(400), what: "rejected", reason: "r", site: SITE }).subject, "entrosana platform: your contribution #4 was rejected");
  assert.ok(!compose("decision", "en", { id: 5, title: " \u200b ", what: "rejected", reason: "r", site: SITE }).text.includes("Its title"));
  // Meldungen an das Team: wie bisher mit dem Titel im Betreff.
  for (const k of ["confirmed", "submitted"]) assert.equal(inbox(k, { name: "Bob", email: "bob@example.org", id: 1, title: "Honest records", area: "social", site: SITE }).subject, "entrosana platform: contribution #1 «Honest records» waits for review");
});
