// ui-lang.test.mjs — Sprache der Oberfläche eines Kontos (i18n, 2026-12-01): Migration,
// PATCH und GET /api/me, Export, Löschung, und die Mail in der Sprache des Kontos.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync, readFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { open } from "../db.mjs";
import { issueToken } from "../auth.mjs";
import { UI_LANGS, uiLang, parseUiLang } from "../i18n.mjs";

import { freePort, ended } from "./api-stand-in.mjs";   // ein freier Port vom System, kein gewürfelter (vierte Runde)
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const SERVER = join(ROOT, "api", "server.mjs");

test("ui_lang: hilfen", () => {
  assert.deepEqual(UI_LANGS, ["en", "de", "es"]);
  assert.equal(uiLang("de"), "de"); assert.equal(uiLang("ES"), "es"); assert.equal(uiLang("fr"), "en"); assert.equal(uiLang(null), "en");
  assert.equal(parseUiLang("de"), "de"); assert.equal(parseUiLang(""), null); assert.equal(parseUiLang(null), null); assert.equal(parseUiLang("fr"), undefined);
});

test("ui_lang: migration, PATCH und GET /api/me, export, löschung", async () => {
  const dir = mkdtempSync(join(tmpdir(), "entrosana-uilang-"));
  let { db } = open(join(dir, "hub.sqlite"));
  assert.ok(db.prepare("PRAGMA table_info(actors)").all().some(c => c.name === "ui_lang"));
  const me = db.prepare("INSERT INTO actors(kind,email,name,created) VALUES ('email','me@example.org','Me',?)").run(new Date().toISOString()).lastInsertRowid;
  const { token } = issueToken(db, me);
  db.close();
  const stub = join(dir, "mail-stub.py"), out = join(dir, "mails.jsonl");
  writeFileSync(stub, 'import os, sys\nwith open(os.environ["MAIL_OUT"], "a", encoding="utf-8") as f:\n    f.write(sys.stdin.read() + "\\n")\n');
  const port = await freePort();
  const child = spawn(process.execPath, [SERVER], { stdio: "ignore", env: { ...process.env, HOME: dir, PORT: String(port),
    DB_PATH: join(dir, "hub.sqlite"), LOG: join(dir, "api.log"), MAIL_SEND: stub, MAIL_OUT: out, CATALOGUE: join(dir, "catalogue.js"), CATALOGUE_BACKUPS: join(dir, "bak") } });
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; ; i++) { try { await fetch(base + "/api/healthz"); break; } catch { if (i > 100) throw new Error("server did not start"); await new Promise(r => setTimeout(r, 50)); } }
  const auth = { Authorization: "Bearer " + token };
  const patch = body => fetch(base + "/api/me", { method: "PATCH", headers: { ...auth, "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const getMe = async () => (await fetch(base + "/api/me", { headers: auth })).json();
  try {
    assert.equal((await getMe()).ui_lang, null);                          // nichts gewählt: null, die Seite nimmt Englisch
    let r = await patch({ ui_lang: "de" });
    assert.equal(r.status, 200); assert.equal((await r.json()).ui_lang, "de");
    assert.equal((await getMe()).ui_lang, "de");
    r = await patch({ ui_lang: "ES" }); assert.equal((await r.json()).ui_lang, "es");
    r = await patch({ ui_lang: "fr" }); assert.equal(r.status, 400); assert.match((await r.json()).error, /ui_lang/);
    r = await patch({ ui_lang: 7 }); assert.equal(r.status, 400);
    assert.equal((await getMe()).ui_lang, "es");                          // abgewiesene Werte ändern nichts
    r = await patch({ ui_lang: "de" }); assert.equal(r.status, 200);
    const ex = await (await fetch(base + "/api/me/export", { headers: auth })).json();
    assert.equal(ex.actor.ui_lang, "de");
    // Die Mail an ein Konto mit de: Englisch, solange MAILS.de leer ist.
    r = await fetch(base + "/api/verify/request", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: "me@example.org", purpose: "login", age_ok: true }) });
    assert.equal(r.status, 202);
    for (let i = 0; i < 100 && !existsSync(out); i++) await new Promise(r => setTimeout(r, 25));
    const m = JSON.parse(readFileSync(out, "utf8").trim().split("\n")[0]);
    assert.equal(m.subject, "entrosana platform: your sign-in link");
    r = await patch({ ui_lang: "" }); assert.equal((await r.json()).ui_lang, null);   // leer löscht die Wahl
    await patch({ ui_lang: "es" });
    const d = await fetch(base + "/api/me", { method: "DELETE", headers: { ...auth, "Content-Type": "application/json" }, body: "{}" });
    assert.equal(d.status, 200);
  } finally { child.kill(); await ended(child); }
  ({ db } = open(join(dir, "hub.sqlite")));
  assert.equal(db.prepare("SELECT ui_lang FROM actors WHERE id = ?").get(me).ui_lang, null);   // geht mit der Löschung
  db.close();
  rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
});
