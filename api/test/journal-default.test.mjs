// journal-default.test.mjs — Journaleinträge sind privat, solange niemand sie öffentlich schaltet (2026-12-27).
// Vorher: POST /api/me/journal ohne «public» legte einen öffentlichen Eintrag an, und das Formular unter /me kam
// angekreuzt. Echter server.mjs, eigene Datenbank im Wegwerf-Ordner; der Server bekommt 30 Sekunden zum Starten,
// weil fünf auf einer belegten Maschine nicht reichen.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { open } from "../db.mjs";
import { issueToken } from "../auth.mjs";

import { freePort } from "./api-stand-in.mjs";   // ein freier Port vom System, kein gewürfelter (vierte Runde)
const HERE = dirname(fileURLToPath(import.meta.url));
const SERVER = join(HERE, "..", "server.mjs");

async function up(dir, port) {
  const child = spawn(process.execPath, [SERVER], { stdio: "ignore", env: { ...process.env, HOME: dir, PORT: String(port),
    DB_PATH: join(dir, "hub.sqlite"), LOG: join(dir, "api.log"), MAIL_SEND: "/bin/true" } });
  for (let i = 0; i < 600; i++) {
    try { await fetch(`http://127.0.0.1:${port}/api/healthz`); return child; } catch { await new Promise(r => setTimeout(r, 50)); }
  }
  child.kill(); throw new Error("server did not start");
}

test("journal über die schnittstelle: ohne «public» privat, nur mit true öffentlich; das öffentliche profil zeigt nur das gewollte", async () => {
  const dir = mkdtempSync(join(tmpdir(), "entrosana-journal-"));
  const { db } = open(join(dir, "hub.sqlite"));
  const me = db.prepare("INSERT INTO actors(kind,email,name,created,confirmed,public_page) VALUES ('email','me@x.ch','Mia Test',?,?,1)").run(new Date().toISOString(), new Date().toISOString()).lastInsertRowid;
  const { token } = issueToken(db, me);
  db.close();
  const port = await freePort();
  const child = await up(dir, port);
  try {
    const base = `http://127.0.0.1:${port}`, h = { Authorization: "Bearer " + token, "Content-Type": "application/json" };
    const add = async (body) => { const r = await fetch(base + "/api/me/journal", { method: "POST", headers: h, body: JSON.stringify(body) }); assert.equal(r.status, 201); return (await r.json()).item; };
    assert.equal((await add({ text: "ohne angabe" })).public, 0);
    assert.equal((await add({ text: "ausdrücklich privat", public: false })).public, 0);
    // Ein Wort ist kein Ja und kein Nein (Fund D1): seit 2026-12-27 abgelehnt, vorher still als privat abgelegt.
    const word = await fetch(base + "/api/me/journal", { method: "POST", headers: h, body: JSON.stringify({ text: "als wort", public: "true" }) }); assert.deepEqual([word.status, await word.json()], [400, { error: "public must be true or false" }]);
    const pub = await add({ text: "ausdrücklich öffentlich", public: true }); assert.equal(pub.public, 1);
    const mine = (await (await fetch(base + "/api/me/journal", { headers: h })).json()).items;
    assert.equal(mine.length, 3); assert.equal(mine.filter(e => e.public).length, 1);
    const prof = (await (await fetch(base + "/api/profiles/" + me)).json()).profile;
    assert.deepEqual(prof.journal.map(e => e.text), ["ausdrücklich öffentlich"]);
    // Text ändern lässt die Sichtbarkeit, wie sie ist.
    const r = await fetch(base + "/api/me/journal/" + pub.id, { method: "PATCH", headers: h, body: JSON.stringify({ text: "öffentlich, verbessert" }) });
    assert.equal(r.status, 200); assert.equal((await r.json()).item.public, 1);
  } finally { child.kill(); await new Promise(r => setTimeout(r, 150)); rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); }
});

test("journal im formular unter /me: das kästchen «Visible on my public profile» kommt leer", () => {
  const js = readFileSync(join(HERE, "..", "..", "assets", "me.js"), "utf8");
  const line = js.split("\n").find(l => l.includes("me.journal.visible") && l.includes("pubCb"));
  assert.ok(line, "die Zeile mit dem Schalter für neue Einträge fehlt");
  assert.match(line, /pubCb\.checked = false/); assert.doesNotMatch(line, /pubCb\.checked = true/);
});
