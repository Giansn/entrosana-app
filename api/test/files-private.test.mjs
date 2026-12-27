// files-private.test.mjs — privat heisst privat (Audit 2026-12-27, Fund 11; Entscheid vom selben Tag).
// Die Docs sagten «a private one only you», der Dienst gab jede private Datei auch an jedes Konto mit der Rolle
// reviewer oder owner und an die Dienstmarke der Konsole heraus. Und sie sagten, Hochladen, Ändern und Löschen
// seien Zeilen der Kette: geschrieben wurde keine. Jetzt liest eine private Datei nur ihr Konto, und jede dieser
// Handlungen steht in der Kette, mit der Nummer der Datei und ohne ihren Namen.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { open } from "../db.mjs";
import { issueToken } from "../auth.mjs";

const SERVER = join(dirname(fileURLToPath(import.meta.url)), "..", "server.mjs");

test("dateien: eine private datei liest nur ihr konto, auch das team nicht; hochladen, ändern und löschen stehen in der kette", async () => {
  const dir = mkdtempSync(join(tmpdir(), "entrosana-private-"));
  let { db } = open(join(dir, "hub.sqlite"));
  const now = new Date().toISOString();
  const add = (email, role) => { const id = Number(db.prepare("INSERT INTO actors(kind,email,name,created,confirmed) VALUES ('email',?,?,?,?)").run(email, "N", now, now).lastInsertRowid); if (role) db.prepare("INSERT INTO roles(actor_id, role, granted) VALUES (?,?,?)").run(id, role, now); return { id, token: issueToken(db, id).token }; };
  const me = add("ich@example.org"), other = add("andere@example.org"), reviewer = add("pruefend@example.org", "reviewer"), owner = add("eigentum@example.org", "owner");
  db.close();
  const port = 40000 + Math.floor(Math.random() * 20000), base = `http://127.0.0.1:${port}`;
  const child = spawn(process.execPath, [SERVER], { stdio: "ignore", env: { ...process.env, HOME: dir, PORT: String(port), DB_PATH: join(dir, "hub.sqlite"), LOG: join(dir, "api.log"), MAIL_SEND: "/bin/true" } });
  const bearer = (a) => ({ Authorization: "Bearer " + a.token });
  let fileId = null;
  try {
    for (let i = 0; ; i++) { try { await fetch(base + "/api/healthz"); break; } catch { if (i > 600) throw new Error("server did not start"); await new Promise(r => setTimeout(r, 50)); } }
    const service = { "X-Entrosana-Token": readFileSync(join(dir, ".config", "entrosana-api.token"), "utf8").trim() };
    let r = await fetch(base + "/api/me/files", { method: "PUT", headers: { ...bearer(me), "X-File-Name": "Lebenslauf%20Anna%20Muster.pdf", "Content-Type": "application/pdf" }, body: Buffer.from("%PDF-1.4 privat") });
    assert.equal(r.status, 201); const file = (await r.json()).item; fileId = file.id; assert.equal(file.public, false);
    // Die Adresse trägt den Namen der Datei (seit der zweiten Runde muss er stimmen, C14); er ändert sich unten mit dem Umbenennen.
    let name = "Lebenslauf%20Anna%20Muster.pdf"; const address = () => `${base}/api/files/${me.id}/${file.id}/${name}`;
    const status = async (headers) => { const x = await fetch(address(), { headers }); await x.arrayBuffer(); return x.status; };
    assert.equal(await status(bearer(me)), 200);
    assert.deepEqual([await status({}), await status(bearer(other)), await status(bearer(reviewer)), await status(bearer(owner)), await status(service)], [404, 404, 404, 404, 404]);
    // Öffentlich geschaltet liest sie jeder; zurück auf privat wieder nur das Konto.
    const patch = (body) => fetch(`${base}/api/me/files/${file.id}`, { method: "PATCH", headers: { ...bearer(me), "Content-Type": "application/json" }, body: JSON.stringify(body) });
    assert.equal((await patch({ public: true })).status, 200);
    assert.deepEqual([await status({}), await status(bearer(reviewer))], [200, 200]);
    assert.equal((await patch({ public: true })).status, 200);                          // nichts geändert: keine Zeile
    assert.equal((await patch({ public: false, label: "CV", name: "cv.pdf" })).status, 200); name = "cv.pdf";
    assert.deepEqual([await status({}), await status(bearer(reviewer)), await status(service), await status(bearer(me))], [404, 404, 404, 200]);
    assert.equal((await fetch(`${base}/api/me/files/${file.id}`, { method: "DELETE", headers: bearer(me) })).status, 200);
  } finally { child.kill(); await new Promise(r => setTimeout(r, 150)); }
  ({ db } = open(join(dir, "hub.sqlite")));
  const lines = db.prepare("SELECT kind, actor_id, resource, text FROM audit WHERE kind LIKE 'file.%' ORDER BY seq").all().map(l => ({ ...l }));
  assert.deepEqual(lines, [
    { kind: "file.add", actor_id: me.id, resource: "file:" + fileId, text: "file added (pdf, 15 B, private)" },
    { kind: "file.change", actor_id: me.id, resource: "file:" + fileId, text: "now public" },
    { kind: "file.change", actor_id: me.id, resource: "file:" + fileId, text: "now private, label changed, renamed" },
    { kind: "file.delete", actor_id: me.id, resource: "file:" + fileId, text: "file deleted" },
  ]);
  assert.ok(!lines.some(l => /Lebenslauf|Muster|cv\.pdf|CV/.test(l.text)), "die Kette trägt keinen Dateinamen");
  db.close(); rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
});

// Zweite Runde (C14): der Name in der Adresse wurde nicht angesehen. /api/files/3/3/x.pdf antwortete 200 unter jedem
// Namen: öffentliche Dateien liessen sich durch Zählen finden, ohne den Verweis zu kennen, den die Plattform zeigt.
test("dateien: die adresse einer öffentlichen datei braucht ihren namen; durch zählen findet sie niemand", async () => {
  const dir = mkdtempSync(join(tmpdir(), "entrosana-filename-"));
  const { db } = open(join(dir, "hub.sqlite")); const now = new Date().toISOString();
  const id = Number(db.prepare("INSERT INTO actors(kind,email,name,created,confirmed) VALUES ('email','ich@example.org','N',?,?)").run(now, now).lastInsertRowid);
  const token = issueToken(db, id).token; db.close();
  const port = 40000 + Math.floor(Math.random() * 20000), base = `http://127.0.0.1:${port}`;
  const child = spawn(process.execPath, [SERVER], { stdio: "ignore", env: { ...process.env, HOME: dir, PORT: String(port), DB_PATH: join(dir, "hub.sqlite"), LOG: join(dir, "api.log"), MAIL_SEND: "/bin/true" } });
  try {
    for (let i = 0; ; i++) { try { await fetch(base + "/api/healthz"); break; } catch { if (i > 600) throw new Error("server did not start"); await new Promise(r => setTimeout(r, 50)); } }
    const r = await fetch(base + "/api/me/files", { method: "PUT", headers: { Authorization: "Bearer " + token, "X-File-Name": "Arbeitsblatt%20%C3%9Cbung%201.pdf", "X-Public": "1", "Content-Type": "application/pdf" }, body: Buffer.from("%PDF-1.4 offen") });
    assert.equal(r.status, 201); const file = (await r.json()).item;
    const get = async (name, headers = {}) => { const x = await fetch(`${base}/api/files/${id}/${file.id}/${name}`, { headers }); await x.arrayBuffer(); return x.status; };
    assert.equal(await get(encodeURIComponent(file.name)), 200);                 // der Verweis, wie die Plattform ihn zeigt (file.url)
    const listed = (await (await fetch(base + "/api/me/files", { headers: { Authorization: "Bearer " + token } })).json()).items[0];
    assert.equal(listed.url, `/api/files/${id}/${file.id}/${encodeURIComponent(file.name)}`); assert.equal(await get(listed.url.split("/").pop()), 200);
    for (const guess of ["x.pdf", "a", "file.pdf", "Arbeitsblatt.pdf", encodeURIComponent(file.name) + "x", "%"]) assert.equal(await get(guess), 404, guess);
    assert.equal(await get("x.pdf", { Authorization: "Bearer " + token }), 404, "auch das eigene Konto braucht den Namen");
  } finally { child.kill(); await new Promise(r => setTimeout(r, 150)); rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); }
});
