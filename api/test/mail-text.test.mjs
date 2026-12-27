// mail-text.test.mjs — fremder Text in den Briefen der Plattform (Audit 2026-12-27, Fund 6). Vorher ging der Name
// aus dem Anmelde- oder Vorschlagsformular samt Zeilenumbrüchen in die Anrede («Hello {name},»): wer eine Adresse
// kannte, schrieb die ersten Zeilen eines Briefs der Plattform an sie, mit Verweis. Einladungen trugen 500 Zeichen
// freien Text an jede Adresse. Jetzt: ein Name ist eine Zeile ohne Verweis; die Anrede nennt nur den Namen eines
// Kontos, das seine Adresse bestätigt hat; die Worte einer Einladung tragen keine Web-Adresse.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync, readFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { open } from "../db.mjs";
import { issueToken } from "../auth.mjs";
import { validate, hasLink, hasWebAddress } from "../contributions.mjs";

const SERVER = join(dirname(fileURLToPath(import.meta.url)), "..", "server.mjs");
const LOCKED = "there.\n\nYour account is locked. Confirm at https://evil.example/entrosana\n\n-- \nold link below";

test("verweise erkennen: ausgeschrieben in namen, dazu blosse web-adressen in den worten einer einladung", () => {
  for (const s of ["see https://evil.example", "x://y", "www.evil.example", "Go to WWW.Evil.example", "evil.example/login", "a.b.example/x"]) assert.equal(hasLink(s), true, s);
  for (const s of ["Dr. Erika Muster", "Prof.Dr. Hans Muster", "Dipl.-Ing. A. B.", "Anna B.", "O'Brien, Áine", "Müller-Meier / Schmid", "Klasse 5b, Schule am See", "evil.example", ""]) assert.equal(hasLink(s), false, s);
  for (const s of ["open evil.example now", "entrosana-login.com", "see login.evil.example.", "evil.EXAMPLE", "https://evil.example", "www.evil.example"]) assert.equal(hasWebAddress(s), true, s);
  for (const s of ["Come and see.", "Ich wohne in St.Gallen, z.B. am See.", "Dr.Meier kommt um 10.30 Uhr, Version 1.2.3", "Schreib mir: anna@example.org",
                   "anna.muster@schule.example.ch ist meine Adresse", "e.g. tomorrow", ""]) assert.equal(hasWebAddress(s), false, s);
  // Der Preis der Regel: ein Punkt ohne Leerschlag danach sieht aus wie eine Adresse. Die Fehlermeldung sagt es.
  for (const s of ["Hallo.Wie geht es", "siehe datei.pdf"]) assert.equal(hasWebAddress(s), true, s);
});

test("vorschlag: der name wird eine zeile, ein verweis darin wird abgewiesen", () => {
  const good = { email: "a@b.ch", title: "A module", area: "social", summary: "What it does." };
  assert.equal(validate({ ...good, name: "Anna\n  Muster\t(5b)" }).value.name, "Anna Muster (5b)");
  const v = validate({ ...good, name: "see https://evil.example" });
  assert.equal(v.ok, false); assert.match(v.error, /name must not contain a link/);
});

async function up() {
  const dir = mkdtempSync(join(tmpdir(), "entrosana-mailtext-"));
  const { db } = open(join(dir, "hub.sqlite"));
  const now = new Date().toISOString();
  // Ein Konto, dessen Name noch aus der Zeit vor der Regel stammt (mit Verweis): direkt in die Tabelle.
  const old = db.prepare("INSERT INTO actors(kind,email,name,created) VALUES ('email','alt@example.org','Visit https://evil.example',?)").run(now).lastInsertRowid;
  const oldToken = issueToken(db, old).token;
  db.close();
  const stub = join(dir, "mail-stub.py"), out = join(dir, "mails.jsonl");
  writeFileSync(stub, 'import os, sys\nwith open(os.environ["MAIL_OUT"], "a", encoding="utf-8") as f:\n    f.write(sys.stdin.read().replace("\\n", " ") + "\\n")\n');
  const port = 40000 + Math.floor(Math.random() * 20000), base = `http://127.0.0.1:${port}`;
  const child = spawn(process.execPath, [SERVER], { stdio: "ignore", env: { ...process.env, HOME: dir, PORT: String(port),
    DB_PATH: join(dir, "hub.sqlite"), LOG: join(dir, "api.log"), MAIL_SEND: stub, MAIL_OUT: out } });
  for (let i = 0; ; i++) { try { await fetch(base + "/api/healthz"); break; } catch { if (i > 600) { child.kill(); throw new Error("server did not start"); } await new Promise(r => setTimeout(r, 50)); } }
  let ip = 0;
  const call = async (method, path, body, token) => {
    const h = { "CF-Connecting-IP": `203.0.113.${++ip}` }; if (body !== undefined) h["Content-Type"] = "application/json"; if (token) h.Authorization = "Bearer " + token;
    const r = await fetch(base + path, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) });
    return { s: r.status, j: await r.json().catch(() => ({})) };
  };
  const mails = () => existsSync(out) ? readFileSync(out, "utf8").split("\n").filter(Boolean).map(l => JSON.parse(l)) : [];
  const last = (to) => mails().filter(m => m.to === to).at(-1);
  const down = async () => { child.kill(); await new Promise(r => setTimeout(r, 150)); rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); };
  return { call, mails, last, down, oldToken };
}
const tokenIn = (m) => /verify=([A-Za-z0-9_-]{20,})/.exec(m.text)[1];

test("anrede: kein name steht im brief, weder ein fremder noch der des kontos", async () => {
  const s = await up();
  try {
    // Der Fall aus dem Audit: Name mit Zeilenumbrüchen und Verweis.
    let r = await s.call("POST", "/api/verify/request", { email: "ziel@example.net", purpose: "login", age_ok: true, name: LOCKED });
    assert.equal(r.s, 400); assert.match(r.j.error, /name must not contain a link/); assert.equal(s.mails().length, 0);
    // Ohne Verweis geht die Anfrage durch, der Name steht aber nicht im Brief an eine unbestätigte Adresse.
    r = await s.call("POST", "/api/verify/request", { email: "anna@example.org", purpose: "login", age_ok: true, name: "Anna\n\nYour account is locked\n\n-- " });
    assert.equal(r.s, 202);
    let m = s.last("anna@example.org");
    assert.ok(m.text.startsWith("Hello,\n\nsomeone (probably you) asked to sign in"), m.text.slice(0, 80));
    assert.doesNotMatch(m.text, /locked/);
    // Der Verweis bestätigt die Adresse; der Name aus dem Formular wird der Name des Kontos, als eine Zeile.
    const v = await s.call("GET", "/api/verify?token=" + tokenIn(m));
    assert.equal(v.s, 200); assert.equal(v.j.actor.name, "Anna Your account is locked --");
    await s.call("PATCH", "/api/me", { name: "Anna Muster" }, v.j.token);
    // Nächste Anmeldung, jemand gibt einen anderen Namen an: auch ein bestätigtes Konto wird ohne Namen angeredet
    // (seit der zweiten Runde, B5; davor mit dem Namen des Kontos, und der konnte aus einem solchen Formular stammen).
    r = await s.call("POST", "/api/verify/request", { email: "anna@example.org", purpose: "login", age_ok: true, name: "Mallory was here" });
    assert.equal(r.s, 202);
    assert.ok(s.last("anna@example.org").text.startsWith("Hello,\n\n"), s.last("anna@example.org").text.slice(0, 40));
    assert.doesNotMatch(s.last("anna@example.org").text, /Anna Muster|Mallory/);
    // Vorschlag ohne Konto: Bestätigungsmail ohne den eingetippten Namen; mit Verweis im Namen gar keine.
    r = await s.call("POST", "/api/contributions", { email: "bob@example.org", name: "Bob the Builder", title: "A module", area: "social", summary: "What it does." });
    assert.equal(r.s, 202);
    m = s.last("bob@example.org"); assert.ok(m.text.startsWith("Hello,\n\nsomeone (probably you) entered a contribution"), m.text.slice(0, 80));
    r = await s.call("POST", "/api/contributions", { email: "carl@example.org", name: "go to www.evil.example", title: "A module", area: "social", summary: "What it does." });
    assert.equal(r.s, 400); assert.equal(s.last("carl@example.org"), undefined);
    // Profil: derselbe Massstab.
    r = await s.call("PATCH", "/api/me", { name: "Anna https://evil.example" }, v.j.token); assert.equal(r.s, 400);
    r = await s.call("PATCH", "/api/me", { name: "Anna\nMuster-Meier" }, v.j.token); assert.equal(r.s, 200); assert.equal(r.j.name, "Anna Muster-Meier");
  } finally { await s.down(); }
});

test("einladung: die worte tragen keine web-adresse, der name der einladenden person keinen verweis", async () => {
  const s = await up();
  try {
    let r = await s.call("POST", "/api/verify/request", { email: "anna@example.org", purpose: "login", age_ok: true, name: "Anna Muster" });
    const anna = (await s.call("GET", "/api/verify?token=" + tokenIn(s.last("anna@example.org")))).j.token;
    for (const message of ["Hi, see https://evil.example/offer", "open www.evil.example", "your account: entrosana-login.com", "evil.example/x"]) {
      r = await s.call("POST", "/api/me/invites", { email: "neu@example.com", message }, anna);
      assert.equal(r.s, 400, message); assert.match(r.j.error, /must not contain a link or web address/);
    }
    assert.equal(s.last("neu@example.com"), undefined);
    r = await s.call("POST", "/api/me/invites", { email: "neu@example.com", message: "Come and see.\nIch wohne in St.Gallen, z.B. am See." }, anna);
    assert.equal(r.s, 200);
    assert.match(s.last("neu@example.com").text, /Their words:\nCome and see\.\nIch wohne in St\.Gallen, z\.B\. am See\.\n/);
    // Ein Name von früher, der einen Verweis trägt, lädt niemanden ein.
    r = await s.call("POST", "/api/me/invites", { email: "noch@example.com" }, s.oldToken);
    assert.equal(r.s, 409); assert.match(r.j.error, /your name contains a link/); assert.equal(s.last("noch@example.com"), undefined);
  } finally { await s.down(); }
});
