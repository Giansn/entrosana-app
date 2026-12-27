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

import { freePort } from "./api-stand-in.mjs";   // ein freier Port vom System, kein gewürfelter (vierte Runde)
const SERVER = join(dirname(fileURLToPath(import.meta.url)), "..", "server.mjs");
const LOCKED = "there.\n\nYour account is locked. Confirm at https://evil.example/entrosana\n\n-- \nold link below";

// Dritte Runde (E2, E3): diese Liste prüft die STRENGE Regel (hasWebAddress für die Worte einer Einladung, hasLink für
// den Namen der einladenden Person). Für Namen beim Anmelden, im Profil und an einem Vorschlag gilt seither die milde
// Regel (plainLinkIn); beide von beiden Seiten, mit den Listen der zweiten Prüfung: web-address.test.mjs.
// Zweite Runde (C4): eine Regel für Namen und für die Worte einer Einladung. Vorher galt für Namen nur hasLink (ein
// ausgeschriebener Verweis), und der Name der einladenden Person steht im Betreff: «Account locked: visit
// evil-example.com invites you to the entrosana platform». Im Text gingen «@evil-example.com», «.evil-example.com» und
// «192.0.2.7/login» durch, während «Tel.Nr.», «inkl.MwSt.» und «Prof.Dr.Meier» abgewiesen wurden. Die Beispiele sind
// die der unabhängigen Prüfung.
test("regel: eine web-adresse steht weder in einem namen noch in den worten einer einladung; gewöhnliche abkürzungen schon", () => {
  const yes = [
    // Namen
    "www.Anna", "Anna://Meier", "evil-example.com", "Visit evil-example.com now", "Account locked: evil-example.com", "evil-example.com/login", "evil-example.com /login", "hxxp://evil-example.com",
    "evil\u3002com", "evil\uff0ecom", "bit.ly/abc", "t.co/abc", "192.0.2.7/login", "192.0.2.7", "xn--80ak6aa92e.com", "@evil-example.com", "WWW.EVIL-EXAMPLE.COM", "\uff57\uff57\uff57.evil-example.com",
    // Worte einer Einladung
    "Besuche https://evil-example.com", "Besuche evil-example.com", "Besuche www.evil-example.com", "Besuche evil\u2024com", "Besuche 192.0.2.7", "Besuche 192.0.2.7/login", "Besuche [2001:db8::1]/login",
    "Besuche example.xn--p1ai", "Besuche x.com", "Besuche t.co", "Besuche fb.com", "Besuche is.gd", "Besuche wa.me", "Besuche _evil-example.com", "Besuche .evil-example.com", "Besuche @evil-example.com",
    "Besuche -evil-example.com", "Besuche evil-example.com.", "Besuche EVIL-EXAMPLE.COM", "Besuche Evil-Example.Com", "Besuche evil-example.com:8080", "Besuche evil\u2010example.com", "Besuche evil-example\u200b.com",
    "Besuche evil-example.\u200bcom", "Besuche e\u0301vil-example.com", "Besuche \uff45\uff56\uff49\uff4c.\uff43\uff4f\uff4d", "mailto:x@evil-example.com", "tel:+41775297301", "ftp:evil-example", "javascript:alert(1)", "//evil-example", "\\\\evil-example\\share",
    "open evil.example now", "entrosana-login.com", "see login.evil.example.", "evil.EXAMPLE",
    // Dritte Runde (E2): ein Wort mit Punkt und einem Pfad dahinter zählt mit jeder Endung («Entrosana.Help/konto» hat
    // dieselbe Form). Bis dahin stand dieser Name unter denen, die durchgehen; mit einem Leerschlag nach dem Punkt tut er es.
    "Primarschule St.Gallen/Rotmonten",
  ];
  const no = [
    // Namen
    "Dr. Müller", "Dr.Müller", "Prof.Dr. Anna Meier", "Dipl.-Ing. Hans Muster", "St. Gallen", "Anna Meier-Huber", "Jean-Luc d'Orléans", "Primarschule St. Gallen/Rotmonten", "A/B Testerin", "Müller & Söhne AG",
    "Schule Wil (SG)", "O'Brien", "Anna Meier, lic. phil.", "Anna www", "Wwww.Meier", "http", "Klasse 5b, Schule am See", "",
    // Worte einer Einladung
    "Hallo Anna, ich lade dich ein. Bis bald!", "Dr. Müller empfiehlt die Plattform.", "Wir treffen uns in St. Gallen.", "St.Gallen ist schön.", "z.B. am Montag", "z. B. am Montag", "Das dauert 3.5 Stunden.",
    "Hallo.Wie geht es dir?", "Siehe datei.pdf im Anhang.", "Um 10.30 Uhr, Zimmer 2.14.", "Version 2.0 ist da.", "usw.Ich melde mich.", "Tel.Nr. folgt.", "Mrs.Smith invited me.", "Prof.Dr.Meier lädt ein.",
    "e.g. the modules, i.e. all of them.", "Schreib mir: anna.meier@example.org", "Grüsse.Bis bald", "Ende...und Schluss", "inkl.MwSt.", "Mo.-Fr. offen", "Ruf an: 077 529 73 01",
    // keine anklickbare Adresse: was so geschrieben ist, macht kein Mailprogramm zu einem Verweis
    "Besuche evil-example. com", "Besuche evil-example .com", "Besuche evil-example[.]com", "Besuche evil-example(dot)com", "evil-example dot com", "Besuche evil-example.c0m",
  ];
  for (const s of yes) assert.equal(hasWebAddress(s), true, "geht durch: " + JSON.stringify(s));
  for (const s of no) assert.equal(hasWebAddress(s), false, "abgewiesen: " + JSON.stringify(s));
  // Bekannte Grenze: ein grosser Anfangsbuchstabe nach dem Punkt gilt als neues Wort, ausser bei den gängigen Endungen.
  assert.equal(hasWebAddress("Besuche Evil.Nr"), false);
  // Der Preis der Regel: ohne Leerschlag nach dem Punkt sieht auch Harmloses wie eine Adresse aus, klein geschrieben
  // («usw.ich», «inkl.mwst.») oder mit einer gängigen Endung («A.De Luca», «Max.Li»; sonst ginge «T.Co/abc» durch).
  // Mit dem Leerschlag geht es durch, und die Absage sagt das.
  for (const s of ["usw.ich melde mich", "inkl.mwst.", "A.De Luca", "Max.Li"]) assert.equal(hasWebAddress(s), true, s);
  for (const s of ["usw. ich melde mich", "inkl. mwst.", "A. De Luca", "Max Li"]) assert.equal(hasWebAddress(s), false, s);
  // Für Namen (hasLink) gilt dieselbe Regel und dazu: keine E-Mail-Adresse. In den Worten einer Einladung ist sie
  // erlaubt; als Name stünde sie im Betreff der Einladung, als wäre sie der Absender.
  for (const s of [...yes, "support@evil-example.com", "Anna (anna@example.org)", "billing@paypa1.com Team", "a\u200b@example.org x", "ANNA@EXAMPLE.ORG"]) assert.equal(hasLink(s), true, "Name geht durch: " + JSON.stringify(s));
  for (const s of no.filter(s => !/@/.test(s))) assert.equal(hasLink(s), false, "Name abgewiesen: " + JSON.stringify(s));
  for (const s of ["support@evil-example.com", "Schreib mir: anna.meier@example.org"]) assert.equal(hasWebAddress(s), false, s);
  for (let i = 0; i < 3; i++) assert.equal(hasLink("support@evil-example.com"), true, "die Regel hat ein Gedächtnis");   // kein /g-Zustand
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
  const port = await freePort(), base = `http://127.0.0.1:${port}`;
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
    r = await s.call("POST", "/api/contributions", { email: "bob@example.org", name: "Bob the Builder", title: "A module", area: "social", summary: "What it does.", age_ok: true });
    assert.equal(r.s, 202);
    m = s.last("bob@example.org"); assert.ok(m.text.startsWith("Hello,\n\nsomeone (probably you) entered a contribution"), m.text.slice(0, 80));
    r = await s.call("POST", "/api/contributions", { email: "carl@example.org", name: "go to www.evil.example", title: "A module", area: "social", summary: "What it does.", age_ok: true });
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
