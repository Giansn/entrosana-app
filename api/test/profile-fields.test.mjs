// profile-fields.test.mjs — GET und PATCH /api/me geben alle Profilfelder zurück (2026-12-26). withRoles() liess bio, place
// und contact_email weg: das Formular unter /me zeigte Biographie, Ort und öffentliche Adresse nach dem Speichern leer, und
// das nächste Speichern überschrieb die gespeicherten Werte mit nichts. Echter server.mjs, eigene Datenbank im Wegwerf-Ordner.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { open } from "../db.mjs";
import { issueToken } from "../auth.mjs";

import { freePort } from "./api-stand-in.mjs";   // ein freier Port vom System, kein gewürfelter (vierte Runde)
const SERVER = join(dirname(fileURLToPath(import.meta.url)), "..", "server.mjs");

async function up(dir, port) {
  const child = spawn(process.execPath, [SERVER], { stdio: "ignore", env: { ...process.env, HOME: dir, PORT: String(port),
    DB_PATH: join(dir, "hub.sqlite"), LOG: join(dir, "api.log"), MAIL_SEND: "/bin/true" } });
  for (let i = 0; i < 200; i++) {
    try { await fetch(`http://127.0.0.1:${port}/api/me`); return child; } catch { await new Promise(r => setTimeout(r, 50)); }
  }
  child.kill(); throw new Error("server did not start");
}

test("profil: GET und PATCH /api/me liefern biographie, ort und öffentliche adresse; ein späteres speichern löscht sie nicht", async () => {
  const dir = mkdtempSync(join(tmpdir(), "entrosana-profil-"));
  const { db } = open(join(dir, "hub.sqlite"));
  const me = db.prepare(`INSERT INTO actors(kind,email,name,created,bio,place,contact_email) VALUES ('email','me@x.ch','Me',?,'lange bio','Basel','kontakt@x.ch')`)
    .run(new Date().toISOString()).lastInsertRowid;
  const { token } = issueToken(db, me);
  db.close();
  const port = await freePort();
  const child = await up(dir, port);
  try {
    const base = `http://127.0.0.1:${port}/api/me`, h = { Authorization: "Bearer " + token, "Content-Type": "application/json" };
    const pick = (p) => ({ bio: p.bio, place: p.place, contact: p.contact });
    let r = await fetch(base, { headers: h }); assert.equal(r.status, 200);
    assert.deepEqual(pick((await r.json()).profile), { bio: "lange bio", place: "Basel", contact: "kontakt@x.ch" });
    r = await fetch(base, { method: "PATCH", headers: h, body: JSON.stringify({ name: "Me", bio: "neu", place: "Bern", contact: "k@x.ch" }) }); assert.equal(r.status, 200);
    assert.deepEqual(pick((await r.json()).profile), { bio: "neu", place: "Bern", contact: "k@x.ch" });
    // Das Formular schickt beim Speichern alle Felder so, wie GET sie geliefert hat: sie müssen die Runde überstehen.
    const got = (await (await fetch(base, { headers: h })).json()).profile;
    r = await fetch(base, { method: "PATCH", headers: h, body: JSON.stringify({ name: "Me", org: "Schule", role: got.role, place: got.place, about: got.about, bio: got.bio, contact: got.contact, website: got.website, langs: got.langs }) });
    assert.equal(r.status, 200);
    assert.deepEqual(pick((await (await fetch(base, { headers: h })).json()).profile), { bio: "neu", place: "Bern", contact: "k@x.ch" });
  } finally { child.kill(); await new Promise(r => setTimeout(r, 150)); rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); }
});
