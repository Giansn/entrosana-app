// files-private.test.mjs — privat heisst privat (Audit 2026-12-27, Fund 11; Entscheid vom selben Tag).
// Die Docs sagten «a private one only you», der Dienst gab jede private Datei auch an jedes Konto mit der Rolle
// reviewer oder owner und an die Dienstmarke der Konsole heraus. Und sie sagten, Hochladen, Ändern und Löschen
// seien Zeilen der Kette: geschrieben wurde keine. Jetzt liest eine private Datei nur ihr Konto, und jede dieser
// Handlungen steht in der Kette, mit der Nummer der Datei und ohne ihren Namen.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { existsSync, mkdtempSync, rmSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { open } from "../db.mjs";
import { issueToken } from "../auth.mjs";
import { up } from "./api-stand-in.mjs";

const SERVER = join(dirname(fileURLToPath(import.meta.url)), "..", "server.mjs"), ROOT = join(dirname(SERVER), "..");

test("dateien: eine private datei liest nur ihr konto, auch das team nicht; hochladen, ändern und löschen stehen in der kette", async () => {
  const dir = mkdtempSync(join(tmpdir(), "entrosana-private-"));
  let { db } = open(join(dir, "hub.sqlite"));
  const now = new Date().toISOString();
  const add = (email, role) => { const id = Number(db.prepare("INSERT INTO actors(kind,email,name,created,confirmed) VALUES ('email',?,?,?,?)").run(email, "N", now, now).lastInsertRowid); if (role) db.prepare("INSERT INTO roles(actor_id, role, granted) VALUES (?,?,?)").run(id, role, now); return { id, token: issueToken(db, id).token }; };
  const me = add("ich@example.org"), other = add("andere@example.org"), reviewer = add("pruefend@example.org", "reviewer"), owner = add("eigentum@example.org", "owner");
  db.close();
  const port = await freePort(), base = `http://127.0.0.1:${port}`;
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
// Ein Tab, der bei der Auslieferung offen steht, läuft mit dem alten Skript weiter. Es setzt den Ort aus der Antwort in seine Zeile ein;
// ohne das Feld stand dort nach dem nächsten Hochladen «undefined» (gefunden bei der Probe des Rückwegs, 28.12.).
test("dateien: die liste nennt neben belegtem und erlaubtem platz weiter den ort", async () => {
  const s = await up({ prepare: (_db, { account }) => ({ anna: account("anna@example.org", "Anna Autorin") }) });
  try {
    const { s: status, j } = await s.call("GET", "/api/me/files", undefined, s.anna.token);
    assert.deepEqual([status, j.items, j.used, j.quota, j.max_file, j.where], [200, [], 0, 419430400, 52428800, "on the platform's server in Switzerland"]);
    // Das Handbuch nennt dieselben Felder, in beiden Ordnern und in jeder Sprache, in der es die Seite gibt.
    for (const d of ["docs-site", "docs-dev"]) for (const l of ["", "de"]) { const f = join(ROOT, d, l, "reference", "files.md"); if (l && !existsSync(f)) continue;
      const shown = JSON.parse(/`GET \/api\/me\/files`\s+```json\n([\s\S]*?)\n```/.exec(readFileSync(f, "utf8"))[1]); assert.deepEqual([Object.keys(shown).sort(), shown.quota, shown.max_file, shown.where], [Object.keys(j).sort(), j.quota, j.max_file, j.where], f); }
  } finally { await s.down(); s.clean(); }
});

test("dateien: die adresse einer öffentlichen datei braucht ihren namen; durch zählen findet sie niemand", async () => {
  const dir = mkdtempSync(join(tmpdir(), "entrosana-filename-"));
  const { db } = open(join(dir, "hub.sqlite")); const now = new Date().toISOString();
  const id = Number(db.prepare("INSERT INTO actors(kind,email,name,created,confirmed) VALUES ('email','ich@example.org','N',?,?)").run(now, now).lastInsertRowid);
  const token = issueToken(db, id).token; db.close();
  const port = await freePort(), base = `http://127.0.0.1:${port}`;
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

// Dritte Runde (P8): die Adresse einer Datei trägt ihren Namen, im Verweis kodiert (%E4%B8%AD für ein Zeichen). Die Route
// mass den kodierten Namen und liess 200 Zeichen zu; ein Name darf aber 120 Zeichen haben (safeName), und ein Zeichen
// einer anderen Schrift braucht kodiert bis zu neun. Ein chinesischer Name mit 30 Zeichen oder ein russischer mit 51 lud
// sich hoch (201), stand in der Liste mit seinem Verweis, und der Verweis antwortete allen 404, auch dem eigenen Konto.
// Jetzt zählt der Name, wie er ist: bis 120 Zeichen in jeder Schrift.
const freePort = () => new Promise((ok) => { const s = createServer().listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => ok(p)); }); });
test("dateien: der eigene verweis einer datei geht auch für lange namen in jeder schrift; gemessen wird der name, nicht seine kodierung", async () => {
  const dir = mkdtempSync(join(tmpdir(), "entrosana-longname-"));
  const { db } = open(join(dir, "hub.sqlite")); const now = new Date().toISOString();
  const id = Number(db.prepare("INSERT INTO actors(kind,email,name,created,confirmed) VALUES ('email','ich@example.org','N',?,?)").run(now, now).lastInsertRowid);
  const token = issueToken(db, id).token; db.close();
  const port = await freePort(), base = `http://127.0.0.1:${port}`;
  const child = spawn(process.execPath, [SERVER], { stdio: "ignore", env: { ...process.env, HOME: dir, PORT: String(port), DB_PATH: join(dir, "hub.sqlite"), LOG: join(dir, "api.log"), MAIL_SEND: "/bin/true" } });
  const mine = { Authorization: "Bearer " + token };
  try {
    for (let i = 0; ; i++) { try { await fetch(base + "/api/healthz"); break; } catch { if (i > 600) throw new Error("server did not start"); await new Promise(r => setTimeout(r, 50)); } }
    const cut = (text, n) => text.repeat(8).slice(0, n - 4) + ".pdf";   // genau n Zeichen, mit der Endung
    const names = {
      "chinesisch, 30 Zeichen": cut("学校花园项目工作表关于春天的植物和昆虫观察记录", 30),
      "russisch, 51 Zeichen": cut("Рабочий лист для школьного сада, наблюдения весной ", 51),
      "chinesisch, 120 Zeichen (die Grenze)": "园".repeat(116) + ".pdf",
      "arabisch": "ورقة عمل لحديقة المدرسة ملاحظات الربيع عن النباتات والحشرات.pdf",
      "Zeichen ausserhalb der Grundebene": "Garten 🌱🌻🐝 Beobachtung " + "🌱".repeat(40) + ".pdf",
      "deutsch mit Umlauten und Leerzeichen": "Arbeitsblatt für den Schulgarten – Übung 1 (Frühling) & «Käfer».pdf",
      "kurz": "a.pdf",
    };
    assert.equal(names["chinesisch, 30 Zeichen"].length, 30); assert.equal(names["russisch, 51 Zeichen"].length, 51); assert.equal(names["chinesisch, 120 Zeichen (die Grenze)"].length, 120);
    assert.ok(encodeURIComponent(names["chinesisch, 30 Zeichen"]).length > 200 && encodeURIComponent(names["russisch, 51 Zeichen"]).length > 200);
    assert.equal(encodeURIComponent(names["chinesisch, 120 Zeichen (die Grenze)"]).length, 116 * 9 + 4);
    const get = async (path, headers = {}) => { const x = await fetch(base + path, { headers }); await x.arrayBuffer(); return x.status; };
    for (const [what, name] of Object.entries(names)) {
      const up = await fetch(base + "/api/me/files", { method: "PUT", headers: { ...mine, "X-File-Name": encodeURIComponent(name), "X-Public": "1", "Content-Type": "application/pdf" }, body: Buffer.from("%PDF-1.4 " + what) });
      assert.equal(up.status, 201, what); const file = (await up.json()).item;
      assert.equal(file.name, name, what + ": der Name ist beim Hochladen verändert worden");
      assert.equal(file.url, `/api/files/${id}/${file.id}/${encodeURIComponent(name)}`);
      assert.equal(await get(file.url), 200, what + ": der eigene Verweis der Datei antwortet nicht (" + encodeURIComponent(name).length + " Zeichen kodiert)");
      assert.equal(await get(file.url, mine), 200, what + ": auch dem eigenen Konto nicht");
      // Privat gestellt: nur noch das Konto; und ein anderer Name bleibt 404, so lang er auch ist.
      assert.equal((await fetch(`${base}/api/me/files/${file.id}`, { method: "PATCH", headers: { ...mine, "Content-Type": "application/json" }, body: JSON.stringify({ public: false }) })).status, 200);
      assert.deepEqual([await get(file.url), await get(file.url, mine)], [404, 200], what + ", privat");
      assert.equal(await get(`/api/files/${id}/${file.id}/${encodeURIComponent(name + "x")}`, mine), 404); assert.equal(await get(`/api/files/${id}/${file.id}/${encodeURIComponent("x" + name)}`, mine), 404);
    }
    // Was länger ist als jeder erlaubte Name, findet nichts: 121 Zeichen, und 1081 kodierte.
    const last = (await (await fetch(base + "/api/me/files", { headers: mine })).json()).items[0];
    for (const junk of [encodeURIComponent("园".repeat(117) + ".pdf"), "a".repeat(121), "a".repeat(1081), encodeURIComponent("园".repeat(120)) + "a"]) assert.equal(await get(`/api/files/${id}/${last.id}/${junk}`, mine), 404, junk.length + " Zeichen");
  } finally { child.kill(); await new Promise(r => setTimeout(r, 150)); rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); }
});
// «public» ist ja oder nein, nichts sonst (2026-12-27, Fund D1 beim Übersetzen): beim Ändern galt jeder Text als ja, auch
// "false". Ein Skript, das {"public": "false"} schickte, stellte einen privaten Eintrag oder eine private Datei öffentlich.
test("öffentlich: nur true und false zählen; ein text wie \"false\" wird abgelehnt und ändert nichts", async () => {
  const s = await up({ prepare: (_db, { account }) => ({ anna: account("anna@example.org", "Anna Autorin", { page: 1 }) }) });
  try {
    const put = await s.raw("PUT", "/api/me/files", { token: s.anna.token, body: Buffer.from("%PDF-1.4 privat"), headers: { "Content-Type": "application/pdf", "X-File-Name": "privat.pdf" } });
    const entry = await s.call("POST", "/api/me/journal", { text: "Nur für mich." }, s.anna.token); assert.deepEqual([put.s, entry.s, entry.j.item.public], [201, 201, 0]);
    for (const v of ["false", "true", 1]) { const r = await s.call("POST", "/api/me/journal", { text: "Weder ja noch nein.", public: v }, s.anna.token); assert.deepEqual([r.s, r.j.error], [400, "public must be true or false"], "anlegen " + JSON.stringify(v)); }
    const at = ["/api/me/files/" + put.j.item.id, "/api/me/journal/" + entry.j.item.id];
    const seen = async () => [(await s.call("GET", "/api/me/files", undefined, s.anna.token)).j.items[0], (await s.call("GET", "/api/me/journal", undefined, s.anna.token)).j.items[0]].map((x) => [!!x.public, x.label || x.text]);
    const before = await seen(); assert.deepEqual(before, [[false, "privat.pdf"], [false, "Nur für mich."]].map(([p, t], i) => [p, i ? t : before[0][1]]));
    for (const path of at) for (const v of ["false", "true", "", 0, 1, null, [], {}]) {
      const r = await s.call("PATCH", path, { public: v, text: "anders", label: "anders" }, s.anna.token);
      assert.deepEqual([r.s, r.j.error], [400, "public must be true or false"], path + " " + JSON.stringify(v)); }
    assert.deepEqual(await seen(), before, "abgelehnt heisst: nichts geändert, auch nicht der Text daneben");
    for (const path of at) for (const v of [true, false]) assert.equal((await s.call("PATCH", path, { public: v }, s.anna.token)).s, 200);
    for (const path of at) assert.equal((await s.call("PATCH", path, { public: true }, s.anna.token)).s, 200); assert.deepEqual((await seen()).map((x) => x[0]), [true, true]);
  } finally { await s.down(); s.clean(); }
});
