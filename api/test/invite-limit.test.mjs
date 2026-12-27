// invite-limit.test.mjs — die Einladung als Auskunft, ob eine Adresse ein Konto hat (Audit 2026-12-27, Fund 13,
// erster Punkt). Die Antwort 409 «this address already has an account» kam vor jeder Stundengrenze: ein
// angemeldetes Konto konnte beliebig viele Adressen durchprobieren. Jetzt zählt die Grenze je Konto (zehn in der
// Stunde) jeden Versuch, auch den abgewiesenen.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync, readFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { open } from "../db.mjs";
import { issueToken } from "../auth.mjs";

import { freePort } from "./api-stand-in.mjs";   // ein freier Port vom System, kein gewürfelter (vierte Runde)
const SERVER = join(dirname(fileURLToPath(import.meta.url)), "..", "server.mjs");

test("einladung: nach zehn versuchen in einer stunde ist schluss, auch wenn alle an bestehenden konten enden", async () => {
  const dir = mkdtempSync(join(tmpdir(), "entrosana-invite-"));
  const { db } = open(join(dir, "hub.sqlite"));
  const now = new Date().toISOString();
  const add = (email, name) => Number(db.prepare("INSERT INTO actors(kind,email,name,created,confirmed) VALUES ('email',?,?,?,?)").run(email, name, now, now).lastInsertRowid);   // bestätigte Konten
  const asker = add("fragt@example.org", "Frida Fragt"), other = add("zweite@example.org", "Zoe Zweite");
  for (let i = 1; i <= 12; i++) add(`konto${i}@example.org`, "Konto " + i);
  const tAsker = issueToken(db, asker).token, tOther = issueToken(db, other).token;
  db.close();
  const stub = join(dir, "mail-stub.py"), out = join(dir, "mails.jsonl");
  writeFileSync(stub, 'import os, sys\nwith open(os.environ["MAIL_OUT"], "a", encoding="utf-8") as f:\n    f.write(sys.stdin.read().replace("\\n", " ") + "\\n")\n');
  const port = await freePort(), base = `http://127.0.0.1:${port}`;
  const child = spawn(process.execPath, [SERVER], { stdio: "ignore", env: { ...process.env, HOME: dir, PORT: String(port), DB_PATH: join(dir, "hub.sqlite"), LOG: join(dir, "api.log"), MAIL_SEND: stub, MAIL_OUT: out } });
  const invite = async (token, email) => { const r = await fetch(base + "/api/me/invites", { method: "POST", headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" }, body: JSON.stringify({ email }) }); return r.status; };
  const sent = () => existsSync(out) ? readFileSync(out, "utf8").split("\n").filter(Boolean).length : 0;
  try {
    for (let i = 0; ; i++) { try { await fetch(base + "/api/healthz"); break; } catch { if (i > 600) throw new Error("server did not start"); await new Promise(r => setTimeout(r, 50)); } }
    const answers = [];
    for (let i = 1; i <= 12; i++) answers.push(await invite(tAsker, `konto${i}@example.org`));
    assert.deepEqual(answers, [409, 409, 409, 409, 409, 409, 409, 409, 409, 409, 429, 429]);
    assert.equal(await invite(tAsker, "wirklich-neu@example.org"), 429);          // auch eine echte Einladung wartet jetzt
    assert.equal(sent(), 0);
    // Ein anderes Konto ist nicht betroffen, und die Adressen der Abgefragten haben ihre eigene Grenze nicht verbraucht:
    // die Anmeldung von konto1 geht (die Grenze je Adresse gilt den Briefen, und ein Versuch schickt keinen).
    assert.equal(await invite(tOther, "wirklich-neu@example.org"), 200);
    assert.equal(sent(), 1);
    for (let i = 1; i <= 5; i++) {
      const r = await fetch(base + "/api/verify/request", { method: "POST", headers: { "Content-Type": "application/json", "CF-Connecting-IP": `203.0.113.${i}` }, body: JSON.stringify({ email: "konto1@example.org", purpose: "login", age_ok: true }) });
      assert.equal(r.status, 202, "anmeldung " + i);
    }
  } finally { child.kill(); await new Promise(r => setTimeout(r, 150)); rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); }
});
