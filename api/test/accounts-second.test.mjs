// accounts-second.test.mjs — Konten, Verweise und Briefe nach der zweiten Runde (unabhängige Prüfung vom 2026-12-27,
// Teil B). Echter server.mjs in einem eigenen HOME; die Briefe landen in einer Datei (MAIL_SEND als kleines Skript).
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync, readFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { open } from "../db.mjs";
import { issueToken } from "../auth.mjs";
import { append } from "../audit.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const SERVER = join(HERE, "..", "server.mjs");

// prepare(db, helpers) richtet die Datenbank ein, bevor der Dienst startet; was es zurückgibt, hängt am Ergebnis.
async function up(prepare = () => ({}), env = {}) {
  const dir = mkdtempSync(join(tmpdir(), "entrosana-second-"));
  const { db } = open(join(dir, "hub.sqlite")); const now = new Date().toISOString();
  const account = (email, name, { role = null, confirmed = now, page = 0, created = now } = {}) => {
    const id = Number(db.prepare("INSERT INTO actors(kind,email,name,created,confirmed,public_page) VALUES ('email',?,?,?,?,?)").run(email, name, created, confirmed, page).lastInsertRowid);
    if (role) db.prepare("INSERT INTO roles(actor_id, role, granted) VALUES (?,?,?)").run(id, role, now);
    return { id, email, token: confirmed ? issueToken(db, id).token : null };
  };
  const extra = prepare(db, { account, now }) || {}; db.close();
  const stub = join(dir, "mail-stub.py"), out = join(dir, "mails.jsonl");
  writeFileSync(stub, 'import os, sys\nwith open(os.environ["MAIL_OUT"], "a", encoding="utf-8") as f:\n    f.write(sys.stdin.read().replace("\\n", " ") + "\\n")\n');
  const port = 40000 + Math.floor(Math.random() * 20000), base = `http://127.0.0.1:${port}`;
  const child = spawn(process.execPath, [SERVER], { stdio: "ignore", env: { ...process.env, HOME: dir, PORT: String(port), DB_PATH: join(dir, "hub.sqlite"), LOG: join(dir, "api.log"), MAIL_SEND: stub, MAIL_OUT: out, INBOX: "inbox@example.org", ...env } });
  for (let i = 0; ; i++) { try { await fetch(base + "/api/healthz"); break; } catch { if (i > 600) { child.kill(); throw new Error("server did not start"); } await new Promise(r => setTimeout(r, 50)); } }
  let ip = 0;
  // from: die Adresse, von der die Anfrage kommt (jede Anfrage von einer anderen, wenn nichts angegeben ist)
  const call = async (method, path, body, token, from) => {
    const h = { "CF-Connecting-IP": from || `203.0.113.${(++ip % 250) + 1}` }; if (body !== undefined) h["Content-Type"] = "application/json"; if (token) h.Authorization = "Bearer " + token;
    const r = await fetch(base + path, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) });
    return { s: r.status, j: await r.json().catch(() => ({})) };
  };
  const mails = () => existsSync(out) ? readFileSync(out, "utf8").split("\n").filter(Boolean).map(l => JSON.parse(l)) : [];
  const link = (to, n = -1) => /verify=([A-Za-z0-9_-]{20,})/.exec(mails().filter(m => m.to === to && /verify=/.test(m.text)).at(n).text)[1];
  const settle = () => new Promise(r => setTimeout(r, 250));                         // Briefe gehen nach der Antwort hinaus
  const signIn = async (email, name) => { await call("POST", "/api/verify/request", { email, purpose: "login", age_ok: true, name }); return (await call("GET", "/api/verify?token=" + link(email))).j; };
  const down = async () => { child.kill(); await new Promise(r => setTimeout(r, 150)); };
  return { ...extra, dir, call, mails, link, settle, signIn, down, db: () => open(join(dir, "hub.sqlite")).db, clean: () => rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }) };
}

// B4: nach einem Schritt zurück auf den älteren Code und wieder vor konnte an einer nie bestätigten Zeile ein Name
// stehen, den ein Fremder getippt hatte, und «COALESCE(name, …)» liess ihn bei der ersten Bestätigung stehen.
test("erste bestätigung: es gilt der name des verweises, nicht einer, der schon an der zeile stand", async () => {
  const s = await up((db, { account }) => { account("opfer@example.org", "Name von einem Fremden", { confirmed: null }); account("still@example.org", "Noch ein fremder Name", { confirmed: null }); });
  try {
    assert.equal((await s.signIn("opfer@example.org", "Eigener Name")).actor.name, "Eigener Name");
    assert.equal((await s.signIn("still@example.org")).actor.name, null);        // ohne Namen im Verweis bleibt keiner stehen
    assert.equal((await s.signIn("opfer@example.org", "Später Getippt")).actor.name, "Eigener Name");   // danach ändert ein Verweis den Namen nicht mehr
  } finally { await s.down(); s.clean(); }
});

// B4: bestätigt der ältere Code ein Konto (ein Schritt zurück), bleibt confirmed leer. Bei jedem Start trägt der Dienst
// darum nach, was die Kette weiss; wie in 025 nur aus Zeilen, die nicht älter sind als das Konto (B1).
test("start des dienstes: wer laut kette bestätigt ist, bekommt confirmed nachgetragen", async () => {
  const s = await up((db, { account }) => {
    const old = account("vom-alten-code@example.org", "Alt Bestätigt", { confirmed: null, created: "2026-12-01T08:00:00.000Z" });
    append(db, { kind: "verify.ok", actor_id: old.id, resource: "actor:" + old.id, text: "email confirmed" });
    const first = account("frueher@example.org", "Früher", { confirmed: null, created: "2026-09-01T08:00:00.000Z" });
    db.prepare("INSERT INTO audit(prev,hash,t,kind,actor_id,resource,text) VALUES ('','alt',?,'verify.ok',?,?,'email confirmed')").run("2026-09-01T08:05:00.000Z", first.id, "actor:" + first.id);
    db.prepare("DELETE FROM actors WHERE id = ?").run(first.id);
    const heir = account("erbe@example.org", null, { confirmed: null });        // erbt die Nummer und die alte Zeile
    assert.equal(heir.id, first.id);
    return { old, heir };
  });
  await s.down();
  const db = s.db();
  const confirmed = (id) => db.prepare("SELECT confirmed FROM actors WHERE id = ?").get(id).confirmed;
  assert.ok(confirmed(s.old.id), "das vom älteren Code bestätigte Konto ist nach dem Start nicht bestätigt");
  assert.equal(confirmed(s.heir.id), null);
  db.close(); s.clean();
});
