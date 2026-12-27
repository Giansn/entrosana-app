// Kette pseudonym (2026-10-31): neue Zeilen tragen Kontonummern, keine Adressen, Namen oder Begründungen.
// Was hier geprüft wird, verspricht die Datenschutzerklärung in Abschnitt 7.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { open } from "../db.mjs";
import { openApplication, decideApplication } from "../applications.mjs";
import { rolesOf } from "../policy.mjs";
import { verify, append } from "../audit.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));

function assertNoAddress(db) {
  const rows = db.prepare("SELECT seq, kind, resource, text FROM audit ORDER BY seq").all();
  assert.ok(rows.length > 0, "keine kettenzeilen geschrieben");
  for (const r of rows) {
    assert.ok(!/@/.test(r.text || ""), `kette ${r.seq} (${r.kind}): text trägt eine adresse: ${r.text}`);
    assert.ok(!/@/.test(r.resource || ""), `kette ${r.seq} (${r.kind}): resource trägt eine adresse: ${r.resource}`);
  }
  return rows;
}

test("kette: entscheid über eine bewerbung schreibt weder adresse noch begründung", () => {
  const { db } = open(":memory:");
  const now = new Date().toISOString();
  const a = db.prepare("INSERT INTO actors(kind,email,name,created) VALUES ('email','cara@x.ch','Cara',?)").run(now).lastInsertRowid;
  const team = db.prepare("INSERT INTO actors(kind,email,name,created) VALUES ('email','team@x.ch','Team',?)").run(now).lastInsertRowid;
  db.prepare("INSERT INTO roles(actor_id, role, granted) VALUES (?, 'reviewer', ?)").run(team, now);
  const actor = { id: a, name: "Cara", email: "cara@x.ch", roles: rolesOf(db, a) };
  const app = openApplication(db, actor, "I teach grade 8; reach me at cara@x.ch for a value-system workshop.");
  const reason = "Fits the social track; replied to cara@x.ch by mail.";
  decideApplication(db, app.id, { id: team }, "approved", reason);
  const rows = assertNoAddress(db);
  const mine = rows.filter(r => r.kind.startsWith("application."));
  assert.equal(mine.length, 2);
  assert.ok(mine.every(r => !/Fits|Cara/.test(r.text)), "begründung oder name in der kette");
  assert.ok(mine.every(r => r.resource === "application:" + app.id));
  // Die Begründung bleibt auf der Bewerbung, nicht in der Kette.
  assert.equal(db.prepare("SELECT reason FROM applications WHERE id = ?").get(app.id).reason, reason);
  assert.equal(verify(db).ok, true);
  db.close();
});

test("kette: admin cli (grant, token, revoke) schreibt die kontonummer, nicht die adresse", () => {
  const dir = mkdtempSync(join(tmpdir(), "entrosana-audit-"));
  try {
    const env = { ...process.env, DB_PATH: join(dir, "hub.sqlite") };
    const cli = (...args) => execFileSync(process.execPath, [join(HERE, "..", "admin.mjs"), ...args], { env, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
    cli("grant", "neu@example.org", "reviewer");
    cli("token", "neu@example.org", "1");
    cli("revoke", "neu@example.org", "reviewer");
    const { db } = open(env.DB_PATH);
    const rows = assertNoAddress(db);
    const kinds = rows.map(r => r.kind);
    for (const k of ["actor", "grant", "token.cli", "revoke"]) assert.ok(kinds.includes(k), "kettenart fehlt: " + k);
    const id = db.prepare("SELECT id FROM actors WHERE email = 'neu@example.org'").get().id;
    assert.ok(rows.filter(r => ["actor", "grant", "token.cli", "revoke"].includes(r.kind)).every(r => r.resource === "actor:" + id));
    assert.ok(rows.every(r => !/neu|example/.test(r.text)), "adressbestandteil in der kette");
    assert.equal(verify(db).ok, true);
    db.close();
  } finally { rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); }
});

// Zweite Runde (D2): die Kette nimmt nie eine Adresse auf. Sie ist dauerhaft und lässt sich nicht kürzen, und die
// Datenschutzerklärung sagt, dass in ihr keine Adresse der Menschen steht, die die Plattform benutzen. Was wie eine
// E-Mail-Adresse aussieht, wird beim Schreiben zu «<address>», in text und in resource, an der einen Stelle, durch die
// jede Zeile geht. Gespeicherte Zeilen bleiben, wie sie sind.
test("kette: was wie eine adresse aussieht, wird beim schreiben zu «<address>», in text und in resource", () => {
  const dir = mkdtempSync(join(tmpdir(), "entrosana-chain-"));
  try {
    const { db } = open(join(dir, "hub.sqlite"));
    // Eine Zeile von früher, mit Adresse: sie bleibt, und die Kette rechnet weiter richtig.
    const old = append(db, { kind: "setup", text: "ohne adresse" });
    const cases = [
      ["send failure: {'victim@example.org': (550, b'5.1.1 user unknown')}", "send failure: <address>: (550, b'5.1.1 user unknown')}"],
      ["refused: <Bob@Example.ORG>, =?utf-8?q?victim?=@example.org and a@b@example.org.", "refused: <<address>>, <address> and <address>."],
      ["\"anna meier\"@example.org, anna@[192.0.2.1], müller@bücher.ch, root@localhost!", "<address>, <address>, <address>, <address>!"],
      ["to=anna+tag@mail.schule.sg.ch\nnext line: o'brien@example.org", "<address>\nnext line: <address>"],
      ["a{b}@example.org a|b@example.org a`b@example.org 'c@example.org'", "<address> <address> <address> <address>"],
      // ohne Adresse bleibt jede Zeile, wie sie ist
      ["role owner granted to actor 3", "role owner granted to actor 3"], ["verification mail sent (login)", "verification mail sent (login)"], ["no @ here, and @alone neither", "no @ here, and @alone neither"],
    ];
    for (const [text, want] of cases) {
      const r = append(db, { kind: "probe", actor_id: null, resource: null, text });
      assert.equal(r.text, want); assert.equal(db.prepare("SELECT text FROM audit ORDER BY seq DESC LIMIT 1").get().text, want);
    }
    assert.equal(append(db, { kind: "probe", resource: "mail:anna@example.org", text: "x" }).resource, "mail:<address>");
    assert.equal(append(db, { kind: "probe", resource: "email:3f2a9c0b1d2e", text: "x" }).resource, "email:3f2a9c0b1d2e");
    assert.equal(append(db, { kind: "probe", resource: null, text: "x" }).resource, null);
    assert.equal(db.prepare("SELECT COUNT(*) n FROM audit WHERE text LIKE '%@%.%' OR resource LIKE '%@%'").get().n, 0);
    assert.deepEqual(verify(db), { ok: true, n: 1 + cases.length + 3 });           // der Hash steht über dem Wortlaut, der gespeichert ist
    assert.equal(db.prepare("SELECT text FROM audit WHERE seq = 1").get().text, old.text);
    // Lange Zeilen kosten keine Rechenzeit, die mit dem Quadrat der Länge wächst.
    const t0 = process.hrtime.bigint();
    for (const long of ["p".repeat(200000), "a@" + ".".repeat(200000), "@".repeat(100000), ("x".repeat(60) + " ").repeat(3000) + "anna@example.org"]) assert.doesNotMatch(append(db, { kind: "probe", text: long }).text, /anna@/);
    const ms = Number(process.hrtime.bigint() - t0) / 1e6; assert.ok(ms < 1500, "das Schreiben langer Zeilen dauerte " + Math.round(ms) + " ms");
    db.close();
  } finally { rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); }
});
