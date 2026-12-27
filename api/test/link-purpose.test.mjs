// link-purpose.test.mjs — ein Verweis tut, wozu er verschickt wurde, und nicht mehr (Audit 2026-12-27, Fund 9).
// Vorher trug die Tabelle verifications keinen Zweck: jeder Verweis gab eine Sitzung für 30 Tage, auch die
// «Adresse bestätigen»-Mail (eine Stunde gültig, ohne die Altersfrage der Anmeldung) und die Bestätigung eines
// Vorschlags; und ein Einladungsverweis (sieben Tage) meldete auch dann noch an, wenn die Person sich längst
// selbst registriert hatte. Jetzt (026): Zweck an jeder Zeile; eine Sitzung geben nur Anmeldung und Einladung;
// eine Einladung ist nichtig, sobald die Adresse ein Konto hat.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync, readFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { open, migrate } from "../db.mjs";
import { issueToken } from "../auth.mjs";
import { oldShape } from "./old-shape.mjs";
import { page } from "./page-stand-in.mjs";

import { freePort } from "./api-stand-in.mjs";   // ein freier Port vom System, kein gewürfelter (vierte Runde)
const HERE = dirname(fileURLToPath(import.meta.url));
const ADDRESS_LINK = "adr-0123456789abcdefghijklmnopqrstuvwxyz";
const SERVER = join(HERE, "..", "server.mjs");

test("migration 026: offene und alte verweise bekommen ihren zweck aus laufzeit und vorschlag", () => {
  const db = oldShape(25);
  const ins = db.prepare("INSERT INTO verifications(email, token_hash, created, expires, used, contribution_id) VALUES (?,?,?,?,?,?)");
  const T = "2026-12-27T08:00:00.000Z", plus = (min) => new Date(Date.parse(T) + min * 60e3).toISOString();
  ins.run("a@example.org", "login", T, plus(20), null, null);
  ins.run("b@example.org", "invite", T, plus(7 * 24 * 60), null, null);
  ins.run("c@example.org", "contribution", T, plus(60), null, 7);
  ins.run("d@example.org", "address", T, plus(60), null, null);
  ins.run("e@example.org", "used-login", T, plus(20), plus(3), null);
  assert.ok(migrate(db).applied >= 1);
  assert.deepEqual(db.prepare("SELECT token_hash h, purpose p FROM verifications ORDER BY id").all().map(r => [r.h, r.p]),
    [["login", "login"], ["invite", "invite"], ["contribution", "contribution"], ["address", "address"], ["used-login", "login"]]);
  db.close();
});

async function up() {
  const dir = mkdtempSync(join(tmpdir(), "entrosana-purpose-"));
  const { db } = open(join(dir, "hub.sqlite")); const now = new Date().toISOString();
  const host = Number(db.prepare("INSERT INTO actors(kind,email,name,created,confirmed) VALUES ('email','gastgeber@example.org','Gabi Gastgeber',?,?)").run(now, now).lastInsertRowid);
  const hostToken = issueToken(db, host).token;
  // Ein Verweis mit dem Zweck «address», wie er vor der zweiten Runde entstand (anfordern lässt er sich nicht mehr, B5).
  db.prepare("INSERT INTO verifications(email, token_hash, created, expires, purpose) VALUES ('nur-adresse@example.org', ?, ?, ?, 'address')")
    .run(createHash("sha256").update(ADDRESS_LINK).digest("hex"), now, new Date(Date.now() + 3600e3).toISOString());
  db.close();
  const stub = join(dir, "mail-stub.py"), out = join(dir, "mails.jsonl");
  writeFileSync(stub, 'import os, sys\nwith open(os.environ["MAIL_OUT"], "a", encoding="utf-8") as f:\n    f.write(sys.stdin.read().replace("\\n", " ") + "\\n")\n');
  const port = await freePort(), base = `http://127.0.0.1:${port}`;
  const child = spawn(process.execPath, [SERVER], { stdio: "ignore", env: { ...process.env, HOME: dir, PORT: String(port), DB_PATH: join(dir, "hub.sqlite"), LOG: join(dir, "api.log"), MAIL_SEND: stub, MAIL_OUT: out, INBOX: "inbox@example.org" } });
  for (let i = 0; ; i++) { try { await fetch(base + "/api/healthz"); break; } catch { if (i > 600) { child.kill(); throw new Error("server did not start"); } await new Promise(r => setTimeout(r, 50)); } }
  let ip = 0;
  const call = async (method, path, body, token) => {
    const h = { "CF-Connecting-IP": `203.0.113.${++ip}` }; if (body !== undefined) h["Content-Type"] = "application/json"; if (token) h.Authorization = "Bearer " + token;
    const r = await fetch(base + path, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) });
    return { s: r.status, j: await r.json().catch(() => ({})) };
  };
  const mails = () => existsSync(out) ? readFileSync(out, "utf8").split("\n").filter(Boolean).map(l => JSON.parse(l)) : [];
  const link = (to, n = -1) => /verify=([A-Za-z0-9_-]{20,})/.exec(mails().filter(m => m.to === to && /verify=/.test(m.text)).at(n).text)[1];
  const down = async () => { child.kill(); await new Promise(r => setTimeout(r, 150)); };
  return { call, mails, link, down, hostToken, db: () => open(join(dir, "hub.sqlite")).db, clean: () => rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }) };
}

test("verweise: eine sitzung geben nur anmeldung und einladung; bestätigungen bestätigen", async () => {
  const s = await up();
  try {
    // «Adresse bestätigen»: bestätigt, aber meldet kein Gerät an.
    let r = await s.call("GET", "/api/verify?token=" + ADDRESS_LINK);
    assert.equal(r.s, 200); assert.equal(r.j.ok, true); assert.equal(r.j.token, null); assert.equal(r.j.expires, null); assert.equal(r.j.actor, null);
    // Vorschlag ohne Konto: der Verweis bestätigt ihn und sagt, welchen; keine Sitzung.
    r = await s.call("POST", "/api/contributions", { email: "bob@example.org", name: "Bob", title: "Honest records", area: "social", summary: "What it does, in enough words.", age_ok: true });
    const cid = r.j.id;
    r = await s.call("GET", "/api/verify?token=" + s.link("bob@example.org"));
    assert.equal(r.s, 200); assert.equal(r.j.token, null); assert.equal(r.j.confirmed, 1); assert.deepEqual(r.j.proposal, { id: cid, title: "Honest records" });
    // Anmeldung: wie immer mit Sitzung; und sie sieht den bestätigten Vorschlag.
    await s.call("POST", "/api/verify/request", { email: "bob@example.org", purpose: "login", age_ok: true });
    r = await s.call("GET", "/api/verify?token=" + s.link("bob@example.org"));
    assert.equal(r.s, 200); assert.ok(r.j.token); assert.equal(r.j.actor.email, "bob@example.org"); assert.equal(r.j.proposal, null);
    assert.deepEqual((await s.call("GET", "/api/contributions", undefined, r.j.token)).j.items.map(c => c.status), ["confirmed"]);
    // Einladung an eine neue Adresse: der Verweis legt das Konto an und meldet an.
    assert.equal((await s.call("POST", "/api/me/invites", { email: "neu@example.org" }, s.hostToken)).s, 200);
    r = await s.call("GET", "/api/verify?token=" + s.link("neu@example.org") + "&age_ok=1");   // seit der zweiten Runde (B2) mit der Bestätigung des Alters
    assert.equal(r.s, 200); assert.ok(r.j.token); assert.equal(r.j.actor.email, "neu@example.org");
  } finally { await s.down(); }
  const db = s.db();
  const sessions = (email) => db.prepare("SELECT COUNT(*) n FROM actor_tokens t JOIN actors a ON a.id = t.actor_id WHERE a.email = ?").get(email).n;
  assert.deepEqual([sessions("nur-adresse@example.org"), sessions("bob@example.org"), sessions("neu@example.org")], [0, 1, 1]);
  assert.ok(db.prepare("SELECT confirmed FROM actors WHERE email = 'nur-adresse@example.org'").get().confirmed);   // bestätigt ist sie
  assert.deepEqual(db.prepare("SELECT DISTINCT purpose FROM verifications ORDER BY purpose").all().map(r => r.purpose), ["address", "contribution", "invite", "login"]);
  db.close(); s.clean();
});

test("einladung: der verweis ist nichtig, sobald die adresse ein konto hat", async () => {
  const s = await up();
  try {
    assert.equal((await s.call("POST", "/api/me/invites", { email: "selbst@example.org" }, s.hostToken)).s, 200);
    const invitation = s.link("selbst@example.org");
    // Die Person registriert sich am selben Tag selbst und lässt die Einladung liegen.
    await s.call("POST", "/api/verify/request", { email: "selbst@example.org", purpose: "login", age_ok: true });
    let r = await s.call("GET", "/api/verify?token=" + s.link("selbst@example.org"));
    assert.equal(r.s, 200); assert.ok(r.j.token);
    // Tage später öffnet jemand die alte Einladung aus dem Postfach: keine Sitzung mehr.
    r = await s.call("GET", "/api/verify?token=" + invitation);
    assert.equal(r.s, 410); assert.equal(r.j.token, undefined);
    assert.equal((await s.call("GET", "/api/verify?token=" + invitation)).s, 410);            // und verbraucht ist er auch
  } finally { await s.down(); }
  const db = s.db();
  assert.equal(db.prepare("SELECT COUNT(*) n FROM actor_tokens t JOIN actors a ON a.id = t.actor_id WHERE a.email = 'selbst@example.org'").get().n, 1);
  db.close(); s.clean();
});

// Die Seiten gehen damit um, dass eine Bestätigung keine Marke mehr bringt: die Skripte selbst laufen gegen
// vorbereitete Antworten des Dienstes (page-stand-in.mjs).
const KEY = "entrosana-app:token", LATER = new Date(Date.now() + 30 * 86400e3).toISOString();
const confirmedOnly = (proposal) => ({ "GET /api/verify": () => [200, { ok: true, token: null, expires: null, confirmed: proposal ? 1 : 0, proposal, actor: null }] });

test("seite /contribute/status: ein bestätigungsverweis nennt seinen vorschlag und meldet kein gerät an; ein anmeldeverweis meldet an", async () => {
  // Verweis zu einem Vorschlag.
  let p = await page({ script: "assets/status.js", hosts: ["status"], search: "?verify=abc", api: confirmedOnly({ id: 7, title: "Honest records" }) });
  assert.deepEqual(p.errors, []); assert.equal(p.storage[KEY], undefined);
  assert.match(p.text(), /Address confirmed\..*Your proposal #7 «Honest records» is confirmed and waits for review\./);
  assert.match(p.text(), /This link does not sign a device in\./); assert.doesNotMatch(p.text(), /This device can now read/);
  assert.deepEqual(p.withText(/^Sign in$/, "a").map(a => a.href), ["/me"]);
  assert.deepEqual(p.calls.map(c => c.method + " " + c.path), ["GET /api/verify"]);   // ohne Sitzung liest die Seite keine Liste
  assert.deepEqual(p.history.replaced, ["/contribute/status"]);                        // der Verweis bleibt nicht in der Adresszeile
  // «Adresse bestätigen»: dasselbe ohne Vorschlag.
  p = await page({ script: "assets/status.js", hosts: ["status"], search: "?verify=abc", api: confirmedOnly(null) });
  assert.deepEqual(p.errors, []); assert.equal(p.storage[KEY], undefined);
  assert.match(p.text(), /Address confirmed\./); assert.doesNotMatch(p.text(), /Your proposal/); assert.match(p.text(), /This link does not sign a device in\./);
  // Ein Anmeldeverweis, auf dieser Seite geöffnet: die Marke wird gemerkt und die Liste mit ihr gelesen.
  p = await page({ script: "assets/status.js", hosts: ["status"], search: "?verify=abc", api: {
    "GET /api/verify": () => [200, { ok: true, token: "tok", expires: LATER, confirmed: 0, proposal: null, actor: { id: 3, email: "a@example.org", name: "Anna", standing: "collector" } }],
    "GET /api/contributions": () => [200, { ok: true, items: [{ id: 7, title: "Honest records", status: "confirmed", created: "2026-12-27T08:00:00.000Z" }] }] } });
  assert.deepEqual(p.errors, []); assert.deepEqual(p.unanswered, []);
  assert.equal(JSON.parse(p.storage[KEY]).token, "tok");
  assert.match(p.text(), /This device can now read your contributions for 30 days\..*#7 · Honest records — confirmed, waiting for review/);
  assert.equal(p.calls.find(c => c.path === "/api/contributions").headers.Authorization, "Bearer tok");
  // Ein einzelner Vorschlag, nicht angemeldet: die Seite sagt, wo es weitergeht (vorher: «open the link from your confirmation mail»).
  p = await page({ script: "assets/status.js", hosts: ["status"], search: "?id=7", api: { "GET /api/contributions/7": () => [401, { error: "no actor" }] } });
  assert.match(p.text(), /Only the person who sent this proposal and the platform's team can read it\. Sign in on this device first\./);
  assert.deepEqual(p.withText(/^Sign in$/, "a").map(a => a.href), ["/me"]);
  // Die Liste, nicht angemeldet.
  p = await page({ script: "assets/status.js", hosts: ["status"] });
  assert.match(p.text(), /This device is not signed in\. Sign in on your account page, and your contributions appear here\./); assert.deepEqual(p.calls, []);
});

test("seite /me: ein bestätigungsverweis meldet nicht an und sagt es; darunter steht das anmeldeformular", async () => {
  const p = await page({ script: "assets/me.js", hosts: ["me"], search: "?verify=abc", api: confirmedOnly(null) });
  assert.deepEqual(p.errors, []); assert.equal(p.storage[KEY], undefined);
  assert.match(p.text(), /Your address is confirmed\. This link does not sign a device in; ask for a sign-in link below\./);
  assert.equal(p.all(n => n.tag === "input" && n.type === "email").length, 1);
  assert.deepEqual(p.calls.map(c => c.method + " " + c.path), ["GET /api/verify"]);
});
