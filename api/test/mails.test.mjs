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
  assert.deepEqual(compose("requestReceived", null, { id: 3, phone: "077 529 73 01" }), pick(rep, "finn@example.org"));
  assert.deepEqual(inbox("request", { kind: "contribute", id: 4, name: "Gil", email: "gil@example.org", org: "", module: "", text: "I would like to help out.", site: SITE }), pick(con, "inbox@example.org"));
});

test("mails: jede englische vorlage kommt in der vorlage von master vor", () => {
  const subjects = FIXTURE.flatMap(s => s.mails.map(m => m.subject));
  const has = (re) => subjects.some(s => re.test(s));
  const seen = {
    decision: has(/your contribution «.*» was (admitted|rejected|published)$/), verify: has(/sign-in link|confirm your (address|contribution)/),
    signin: has(/new device signed in/), invite: has(/invites you to the entrosana platform$/), dormant: has(/quiet for two years/),
    application: has(/you can contribute|about your contributor application/), requestReceived: has(/we received your request/),
  };
  assert.deepEqual(Object.keys(MAILS.en).sort(), Object.keys(seen).sort());
  for (const [k, v] of Object.entries(seen)) assert.ok(v, k);
  const inboxSeen = { confirmed: has(/waits for review/), submitted: has(/waits for review/), application: has(/contributor application #/),
    request: has(/^entrosana: .* #\d+ from /), contact: has(/^Access request: /) };
  assert.deepEqual(Object.keys(INBOX_MAILS).sort(), Object.keys(inboxSeen).sort());
  for (const [k, v] of Object.entries(inboxSeen)) assert.ok(v, k);
});

test("mails: sprache des kontos, rückfall auf englisch", () => {
  const v = { name: "Anna", when: "2026-12-01 10:00", from: "203.0.x.x", site: SITE };
  const en = compose("signin", "en", v);
  assert.deepEqual(compose("signin", "de", v), en);          // de ist noch leer
  assert.deepEqual(compose("signin", "fr", v), en);          // unbekannt
  assert.deepEqual(compose("signin", null, v), en);
  assert.deepEqual(compose("signin", " DE ", v), en);
  const dict = { ...MAILS, de: { signin: ({ name }) => ({ subject: "Neues Gerät", text: `Hallo ${name}` }) } };
  assert.deepEqual(compose("signin", "de", v, dict), { subject: "Neues Gerät", text: "Hallo Anna" });
  assert.deepEqual(compose("dormant", "de", { name: "Anna", site: SITE }, dict), compose("dormant", "en", { name: "Anna", site: SITE }));   // Vorlage fehlt in de
  const leer = { ...MAILS, de: { signin: () => ({ subject: "", text: "" }) } };
  assert.deepEqual(compose("signin", "de", v, leer), en);   // nie leer
  assert.throws(() => compose("nope", "en", {}), /unknown mail template/);
  assert.throws(() => inbox("nope", {}), /unknown inbox template/);
});
