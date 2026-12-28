// mail-scenario.mjs — ein fester Ablauf gegen einen echten server.mjs, der jede Mail
// des Dienstes einmal auslöst und mitschreibt (2026-12-01, i18n). Gebraucht von
// mails.test.mjs; von Hand aufgerufen erzeugt es die Vorlage aus einem anderen Stand:
//
//   node api/test/mail-scenario.mjs <pfad/zu/server.mjs> <ausgabe.json> [--dormant] [--kinds] [--keep]
//
// So entstand api/test/mails-en.fixture.json aus master b841c63 (vor dem Umbau der
// Mails nach api/mails.mjs). Zufällige Marken und die Uhrzeit werden geglättet,
// alles andere bleibt Byte für Byte. --dormant wartet auf den Hinweis an ruhende
// Konten; der kommt erst nach dem ersten Lauf der Uhr (90 s), deshalb nur für Kopien,
// in denen diese Frist von Hand verkürzt wurde (auf weniger als eine Sekunde). --kinds schickt auch
// Anfragen der Art report und contribute (siehe unten), --keep lässt den Wegwerf-Ordner stehen.
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync, readFileSync, existsSync, copyFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";

import { freePort, ended } from "./api-stand-in.mjs";   // ein freier Port vom System, kein gewürfelter (vierte Runde)
const HERE = dirname(fileURLToPath(import.meta.url));
const sleep = ms => new Promise(r => setTimeout(r, ms));

// Marken (base64url, 43 Zeichen) und die Uhrzeit der Anmeldemeldung sind je Lauf anders.
export function smooth(m) {
  const f = s => String(s).replace(/verify=[A-Za-z0-9_-]{20,}/g, "verify=TOKEN").replace(/When: \d{4}-\d\d-\d\d \d\d:\d\d, Swiss time/g, "When: TIME, Swiss time");
  return { to: m.to, subject: f(m.subject), text: f(m.text), reply_to: m.reply_to || null };
}

export async function run(server, { dormant = false, kinds = false, keep = false } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "entrosana-mails-"));
  const out = join(dir, "mails.jsonl"), stub = join(dir, "mail-stub.py");
  writeFileSync(stub, 'import os, sys\nd = sys.stdin.read()\nwith open(os.environ["MAIL_OUT"], "a", encoding="utf-8") as f:\n    f.write(d.replace("\\n", " ") + "\\n")\n');
  copyFileSync(join(HERE, "..", "..", "assets", "catalogue.js"), join(dir, "catalogue.js"));
  // Ein ruhendes Konto (vor 800 Tagen angelegt, nie angemeldet) und der Eigentümer, der veröffentlichen darf.
  let ownerToken;
  {
    const apiDir = dirname(resolve(server));
    const { open } = await import(join(apiDir, "db.mjs"));
    const { issueToken } = await import(join(apiDir, "auth.mjs"));
    const { db } = open(join(dir, "hub.sqlite"));
    db.prepare("INSERT INTO actors(kind,email,name,created) VALUES ('email','old@example.org','Olga',?)").run(new Date(Date.now() - 800 * 86400e3).toISOString());
    const now = new Date().toISOString();
    const owner = db.prepare("INSERT INTO actors(kind,email,name,created) VALUES ('email','owner@example.org','Otto',?)").run(now).lastInsertRowid;
    db.prepare("INSERT INTO roles(actor_id, role, granted) VALUES (?, 'owner', ?)").run(owner, now);
    ownerToken = issueToken(db, owner).token;
    db.close();
  }
  const port = await freePort();
  const child = spawn(process.execPath, [server], { stdio: "ignore", env: { ...process.env, HOME: dir, PORT: String(port),
    DB_PATH: join(dir, "hub.sqlite"), LOG: join(dir, "api.log"), MAIL_SEND: stub, MAIL_OUT: out, CATALOGUE: join(dir, "catalogue.js"),
    CATALOGUE_BACKUPS: join(dir, "bak"), INBOX: "inbox@example.org", INFO_INBOX: "info@example.org" } });
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; ; i++) { try { await fetch(base + "/api/healthz"); break; } catch { if (i > 100) { child.kill(); throw new Error("server did not start"); } await sleep(50); } }
  const svc = readFileSync(join(dir, ".config", "entrosana-api.token"), "utf8").trim();
  let ipn = 0;
  const call = async (method, path, body, headers = {}) => {
    const h = { "CF-Connecting-IP": `198.51.100.${++ipn}`, ...headers };
    if (body !== undefined) h["Content-Type"] = "application/json";
    const r = await fetch(base + path, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    if (r.status >= 400) throw new Error(`${method} ${path} → ${r.status} ${JSON.stringify(j)}`);
    return j;
  };
  const all = () => existsSync(out) ? readFileSync(out, "utf8").split("\n").filter(Boolean).map(l => JSON.parse(l)) : [];
  const steps = []; let seen = 0;
  // Nach jedem Schritt warten, bis genau n neue Mails da sind; innerhalb eines Schritts sortiert (parallele Versände).
  const step = async (name, n, fn) => {
    const res = await fn();
    for (let i = 0; i < 200 && all().length < seen + n; i++) await sleep(25);
    await sleep(60);
    const got = all().slice(seen);
    if (got.length !== n) throw new Error(`step ${name}: expected ${n} mail(s), got ${got.length}`);
    seen += n;
    steps.push({ step: name, mails: got.map(smooth).sort((a, b) => (a.to + a.subject).localeCompare(b.to + b.subject)) });
    return res;
  };
  const tokenIn = () => /verify=([A-Za-z0-9_-]{20,})/.exec(all()[seen - 1].text)[1];
  const signIn = async (email, name, label) => {
    await step(label + ": link", 1, () => call("POST", "/api/verify/request", { email, name, purpose: "login", age_ok: true }));
    return tokenIn();
  };
  try {
    // Der Hinweis an ruhende Konten zuerst: in der Kopie mit verkürzter Frist kommt er kurz nach dem Start.
    if (dormant) await step("dormant notice", 1, async () => { for (let i = 0; i < 400 && all().length <= seen; i++) await sleep(50); });
    // Anmeldung, erstes Mal (kein Hinweis), zweites Mal (Hinweis an das bestehende Konto).
    let t = await signIn("anna@example.org", "Anna", "anna login");
    let v = await step("anna verify, new account", 0, () => call("GET", "/api/verify?token=" + t));
    t = await signIn("anna@example.org", "", "anna login again");
    v = await step("anna verify, existing account", 1, () => call("GET", "/api/verify?token=" + t, undefined, { "CF-Connecting-IP": "203.0.113.77" }));
    const anna = { Authorization: "Bearer " + v.token };
    // Die zwei Schritte «address confirmation» sind mit dem Zweck «address» entfallen (zweite Runde, B5).
    // Beitrag ohne Marke: Bestätigungsmail, dann Verweis → Postfach erfährt es.
    const summary = "A module that helps a class keep its records honest, step by step.";
    // age_ok: seit der dritten Runde (E13) verlangt ein Vorschlag ohne Sitzung die Bestätigung des Alters; ein älterer Dienst liest es nicht.
    await step("contribution, anonymous", 1, () => call("POST", "/api/contributions", { email: "bob@example.org", name: "Bob", title: "Honest records", area: "social", summary, files: [], age_ok: true }));
    t = tokenIn();
    // Bis 2026-12-27 kam hier auch der Hinweis «neues Gerät»: der Vorschlag hatte das Konto schon angelegt. Seit Fund 1 entsteht es erst hier.
    await step("bob verify, inbox notified", 1, () => call("GET", "/api/verify?token=" + t));
    // Beitrag mit Marke: sofort bestätigt, Postfach erfährt es direkt.
    await step("contribution, signed in", 1, () => call("POST", "/api/contributions", { email: "anna@example.org", name: "Anna", title: "Garden lab", area: "nature-based", summary, files: [] }, anna));
    // Entscheide: angenommen, abgelehnt, veröffentlicht.
    const S = { "X-Entrosana-Token": svc };
    await step("bob #1 reviewing", 0, () => call("PATCH", "/api/contributions/1", { status: "reviewing", reason: "Taking a look." }, S));
    await step("bob #1 admitted", 1, () => call("PATCH", "/api/contributions/1", { status: "admitted", reason: "Fits the social area." }, S));
    await step("anna #2 reviewing", 0, () => call("PATCH", "/api/contributions/2", { status: "reviewing", reason: "Taking a look." }, S));
    await step("anna #2 rejected", 1, () => call("PATCH", "/api/contributions/2", { status: "rejected", reason: "Out of scope for now." }, S));
    {
      const db = new DatabaseSync(join(dir, "hub.sqlite"));
      db.exec("PRAGMA busy_timeout=5000");
      const bob = db.prepare("SELECT id FROM actors WHERE email = 'bob@example.org'").get().id;
      db.prepare("INSERT INTO roles(actor_id, role, granted) VALUES (?, 'contributor', ?)").run(bob, new Date().toISOString());
      db.close();
    }
    await step("bob #1 published", 1, () => call("PATCH", "/api/contributions/1", { status: "published", reason: "Ready for the catalogue." }, { Authorization: "Bearer " + ownerToken }));
    // Einladungen, mit und ohne eigene Worte.
    await step("invite with message", 1, () => call("POST", "/api/me/invites", { email: "carl@example.org", message: "Come and see." }, anna));
    await step("invite without message", 1, () => call("POST", "/api/me/invites", { email: "cleo@example.org" }, anna));
    // Bewerbungen: angenommen und abgelehnt.
    await step("anna applies", 1, () => call("POST", "/api/me/apply", { text: "I teach and want to share modules." }, anna));
    await step("anna approved", 1, () => call("PATCH", "/api/applications/1", { outcome: "approved", reason: "Welcome aboard." }, S));
    t = await signIn("dora@example.org", "Dora", "dora login");
    v = await step("dora verify", 0, () => call("GET", "/api/verify?token=" + t));
    await step("dora applies", 1, () => call("POST", "/api/me/apply", { text: "I build tools for schools, mostly." }, { Authorization: "Bearer " + v.token }));
    await step("dora declined", 1, () => call("PATCH", "/api/applications/2", { outcome: "declined", reason: "Not yet, sorry." }, S));
    // Anfragen: an info@ und an das Beitragspostfach, je mit Bestätigung an die anfragende Person.
    await step("request module with org", 2, () => call("POST", "/api/requests", { name: "Eva", email: "eva@example.org", org: "School A", kind: "module", text: "We need a module on gardens." }));
    await step("request other", 2, () => call("POST", "/api/requests", { name: "Hana", email: "hana@example.org", kind: "nonsense", text: "Just a question here." }));
    // report und contribute scheiterten bis 2026-12-27 an der CHECK-Regel von requests (008-requests.sql kannte sie
    // nicht, Fund 2026-12-01); 024-requests-kinds.sql hat sie aufgenommen. kinds bleibt ein Schalter, damit der Ablauf
    // auch gegen einen älteren Stand läuft; mails.test.mjs setzt ihn.
    if (kinds) {
      await step("request report with module", 2, () => call("POST", "/api/requests", { name: "Finn", email: "finn@example.org", kind: "report", module: "honest-records", text: "A link in it is broken." }));
      await step("request contribute", 2, () => call("POST", "/api/requests", { name: "Gil", email: "gil@example.org", kind: "contribute", text: "I would like to help out." }));
    }
    // Kontaktformular von entrosana.com.
    await step("contact", 1, () => call("POST", "/api/contact", { name: "Ivo", email: "ivo@example.org", org: "", interest: "Hub · co-created learning", msg: "Hello there." }));
  } finally {
    child.kill(); await ended(child);   // erst wenn der Dienst zu Ende ist, legt niemand mehr eine Datei in den Ordner
    if (!keep) rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
  return steps;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [server, dest] = process.argv.slice(2);
  const steps = await run(resolve(server), { dormant: process.argv.includes("--dormant"), kinds: process.argv.includes("--kinds"), keep: process.argv.includes("--keep") });
  writeFileSync(dest, JSON.stringify(steps, null, 1) + "\n");
  console.log(`${steps.reduce((n, s) => n + s.mails.length, 0)} mails in ${steps.length} steps → ${dest}`);
}
