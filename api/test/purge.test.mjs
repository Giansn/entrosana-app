// purge.test.mjs — die nächtliche Frist räumt nur, was nie ein Konto war, und eine Regel, die scheitert, hält die
// anderen nicht auf (Audit 2026-12-27, Fund 8). Vorher galt als verwaist jedes Konto ohne Beitrag, Rolle und
// gültige Marke: also jede Person, die sich 30 Tage nicht angemeldet hatte. Entweder wurde ihr Konto dann still
// gelöscht (24 + 3 Monate waren zugesagt), oder die Löschung scheiterte an einer Zeile, die noch an ihm hing
// (eine abgelaufene Marke, ein Journaleintrag): dann rollte die eine gemeinsame Transaktion alles zurück, und auch
// die Fristen von 7 und 180 Tagen wurden nicht mehr eingehalten.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { open } from "../db.mjs";
import { purge } from "../maintenance.mjs";
import { append } from "../audit.mjs";

const ADMIN = join(dirname(fileURLToPath(import.meta.url)), "..", "admin.mjs");
const NOW = new Date("2026-12-27T03:10:00.000Z"), DAY = 86400e3;
const ago = (days) => new Date(NOW.getTime() - days * DAY).toISOString();
const count = (db, table, where = "1") => db.prepare(`SELECT COUNT(*) n FROM ${table} WHERE ${where}`).get().n;
// Was die Erklärung zusagt und jede Nacht gehen soll: eine Anfrage von vor 200 Tagen, ein unbestätigter Vorschlag von
// vor 8 Tagen samt seinem Platzhalter, ein verbrauchter Verweis und eine Marke, beide seit über 7 Tagen abgelaufen.
function due(db) {
  db.prepare("INSERT INTO requests(name,email,kind,text,created) VALUES ('R','r@example.org','other','hello hello hello',?)").run(ago(200));
  const ph = db.prepare("INSERT INTO actors(kind,email,created) VALUES ('email','platzhalter@example.org',?)").run(ago(9)).lastInsertRowid;
  db.prepare("INSERT INTO contributions(kind,status,actor_id,title,area,summary,created) VALUES ('module','received',?,'t','other','s',?)").run(ph, ago(8));
  db.prepare("INSERT INTO verifications(email, token_hash, created, expires, used) VALUES ('x@example.org','vh',?,?,?)").run(ago(20), ago(20), ago(20));
}
const DUE = { contributions: 1, actors: 1, verifications: 1, tokens: 0, requests: 1, applications: 0, invites: 0 };
const account = (db, email, createdDays, confirmedDays) => Number(db.prepare("INSERT INTO actors(kind,email,name,created,confirmed) VALUES ('email',?,?,?,?)").run(email, "Anna", ago(createdDays), confirmedDays == null ? null : ago(confirmedDays)).lastInsertRowid);
const token = (db, actor, hash, createdDays, expiredDays) => db.prepare("INSERT INTO actor_tokens(actor_id, token_hash, created, expires) VALUES (?,?,?,?)").run(actor, hash, ago(createdDays), ago(expiredDays));

test("purge: ein bestätigtes konto bleibt, auch ohne beitrag, rolle und gültige marke, und nichts anderes bleibt seinetwegen liegen", () => {
  const { db } = open(":memory:");
  due(db);
  const a = account(db, "vor-drei-tagen@example.org", 40, 40); token(db, a, "t1", 33, 3);            // Marke vor 3 Tagen abgelaufen: scheiterte vorher (FOREIGN KEY)
  const b = account(db, "mit-journal@example.org", 60, 60); token(db, b, "t2", 50, 20);              // Marke weg, ein Journaleintrag: scheiterte vorher jede Nacht
  db.prepare("INSERT INTO journal(actor_id,text,public,created) VALUES (?,?,0,?)").run(b, "meine Notiz", ago(45));
  const c = account(db, "ganz-still@example.org", 60, 60); token(db, c, "t3", 50, 20);               // nichts sonst: wurde vorher still gelöscht
  assert.deepEqual(purge(db, NOW), { ...DUE, tokens: 2 });                                           // die zwei seit über 7 Tagen abgelaufenen Marken
  for (const id of [a, b, c]) assert.ok(db.prepare("SELECT 1 FROM actors WHERE id = ?").get(id), "Konto " + id + " ist weg");
  assert.equal(count(db, "journal"), 1);
  assert.deepEqual([count(db, "requests"), count(db, "contributions"), count(db, "verifications"), count(db, "actors", "email = 'platzhalter@example.org'")], [0, 0, 0, 0]);
  assert.deepEqual(purge(db, NOW), { contributions: 0, actors: 0, verifications: 0, tokens: 0, requests: 0, applications: 0, invites: 0 });
  db.close();
});

test("purge: nie bestätigt geht nach sieben tagen; jünger, mit rolle oder mit offenem vorschlag bleibt", () => {
  const { db } = open(":memory:");
  const old = account(db, "alt@example.org", 9, null), young = account(db, "jung@example.org", 3, null);
  const role = account(db, "rolle@example.org", 30, null); db.prepare("INSERT INTO roles(actor_id, role, granted) VALUES (?, 'contributor', ?)").run(role, ago(30));   // vom Eigentümer vorab freigegeben
  const open7 = account(db, "wartet@example.org", 30, null);
  db.prepare("INSERT INTO contributions(kind,status,actor_id,title,area,summary,created) VALUES ('module','received',?,'t','other','s',?)").run(open7, ago(2));   // Verweis noch offen
  assert.equal(purge(db, NOW).actors, 1);
  assert.deepEqual(db.prepare("SELECT id FROM actors WHERE kind = 'email' ORDER BY id").all().map(r => r.id), [young, role, open7]);
  assert.equal(db.prepare("SELECT 1 FROM actors WHERE id = ?").get(old), undefined);
  db.close();
});

// Der Weg zurück: läuft nach 025 eine Zeit lang wieder der ältere Code, dann bestätigt er Konten, ohne confirmed zu
// setzen. Die Kette verzeichnet die Bestätigung trotzdem, und gelöscht wird nur, was sich auch laut Kette nie bestätigt hat.
test("purge: was sich laut kette bestätigt hat, bleibt, auch wenn confirmed leer ist", () => {
  const { db } = open(":memory:");
  const byLink = account(db, "per-verweis@example.org", 60, null), byCli = account(db, "per-kommandozeile@example.org", 60, null), never = account(db, "nie@example.org", 60, null);
  append(db, { kind: "verify.ok", actor_id: byLink, resource: "actor:" + byLink, text: "email confirmed" });
  append(db, { kind: "token.cli", actor_id: null, resource: "actor:" + byCli, text: `token issued on the machine for actor ${byCli}, 30 days` });
  assert.equal(purge(db, NOW).actors, 1);
  assert.deepEqual(db.prepare("SELECT id FROM actors WHERE kind = 'email' ORDER BY id").all().map(r => r.id), [byLink, byCli]);
  assert.equal(db.prepare("SELECT 1 FROM actors WHERE id = ?").get(never), undefined);
  db.close();
});

// Zweite Runde (B1): eine Zeile der Kette, die älter ist als das Konto, gehört einem früheren Konto mit derselben
// Nummer und schützt den Platzhalter nicht, der die Nummer geerbt hat.
test("purge: eine bestätigung, die älter ist als das konto, schützt es nicht", () => {
  const { db } = open(":memory:");
  const first = account(db, "frueher@example.org", 300, null);
  db.prepare("INSERT INTO audit(prev,hash,t,kind,actor_id,resource,text) VALUES ('','alt1',?,'verify.ok',?,?,'email confirmed')").run(ago(299), first, "actor:" + first);
  db.prepare("DELETE FROM actors WHERE id = ?").run(first);
  const heir = account(db, "platzhalter@example.org", 60, null);
  assert.equal(heir, first, "die Nummer wurde nicht wiederverwendet: der Test prüft nichts");
  const own = account(db, "eigene@example.org", 60, null);                              // von älterem Code bestätigt: eigene Zeile, leere Spalte
  db.prepare("INSERT INTO audit(prev,hash,t,kind,actor_id,resource,text) VALUES ('','neu1',?,'verify.ok',?,?,'email confirmed')").run(ago(59), own, "actor:" + own);
  assert.equal(purge(db, NOW).actors, 1);
  assert.deepEqual(db.prepare("SELECT id FROM actors WHERE kind = 'email' ORDER BY id").all().map(r => r.id), [own]);
  db.close();
});

test("purge: scheitert eine regel, laufen die anderen trotzdem, und der lauf meldet den fehler", () => {
  const { db } = open(":memory:");
  due(db);
  // Eine nie bestätigte Zeile, an der (wie auch immer) noch ein Journaleintrag hängt: sie lässt sich nicht löschen.
  const stuck = account(db, "haengt@example.org", 30, null);
  db.prepare("INSERT INTO journal(actor_id,text,public,created) VALUES (?,?,0,?)").run(stuck, "x", ago(20));
  let err = null; try { purge(db, NOW); } catch (e) { err = e; }
  assert.ok(err, "der Lauf hat den Fehler verschwiegen");
  assert.match(err.message, /^purge: actors: /); assert.match(err.message, /FOREIGN KEY/); assert.equal(err.failed.length, 1);
  assert.deepEqual(err.out, DUE);                                                                    // alles Fällige ist trotzdem weg, auch der andere Platzhalter
  assert.deepEqual([count(db, "requests"), count(db, "contributions"), count(db, "verifications"), count(db, "actors", "email = 'platzhalter@example.org'")], [0, 0, 0, 0]);
  assert.ok(db.prepare("SELECT 1 FROM actors WHERE id = ?").get(stuck));
  assert.match(db.prepare("SELECT text FROM audit WHERE kind = 'purge'").get().text, /failed: actors/);
  db.close();
});

test("admin.mjs purge: endet mit 1, wenn eine regel scheitert, sonst mit 0", () => {
  const dir = mkdtempSync(join(tmpdir(), "entrosana-purge-")), path = join(dir, "hub.sqlite");
  try {
    let { db } = open(path);
    db.prepare("INSERT INTO requests(name,email,kind,text,created) VALUES ('R','r@example.org','other','hello hello hello',?)").run(new Date(Date.now() - 200 * DAY).toISOString());
    const stuck = db.prepare("INSERT INTO actors(kind,email,created) VALUES ('email','haengt@example.org',?)").run(new Date(Date.now() - 30 * DAY).toISOString()).lastInsertRowid;
    db.prepare("INSERT INTO journal(actor_id,text,public,created) VALUES (?,?,0,?)").run(stuck, "x", new Date().toISOString());
    db.close();
    const run = () => spawnSync(process.execPath, ["--no-warnings", ADMIN, "purge"], { env: { ...process.env, DB_PATH: path }, encoding: "utf8" });
    let r = run();
    assert.equal(r.status, 1, r.stdout + r.stderr);
    const said = JSON.parse(r.stdout); assert.equal(said.purged.requests, 1); assert.equal(said.failed.length, 1); assert.match(said.failed[0], /^actors: /);
    ({ db } = open(path)); db.prepare("DELETE FROM journal").run(); db.close();                      // das Hindernis ist weg
    r = run();
    assert.equal(r.status, 0, r.stdout + r.stderr); assert.deepEqual(JSON.parse(r.stdout).purged.actors, 1);
  } finally { rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); }
});
