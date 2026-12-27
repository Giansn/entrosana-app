// purge-cost.test.mjs — das nächtliche Aufräumen liest die Kette einmal, ausserhalb seiner Schreibsperre, und sperrt nie
// lange (2026-12-27, vierte Runde, N3; Befund der dritten unabhängigen Prüfung).
//   Die Regel für Platzhalter fragte die Kette für jeden Kandidaten einzeln (NOT EXISTS … FROM audit, kein Index passt),
//   und das in ihrer Schreibtransaktion: 1000 fällige Platzhalter bei 400 000 Zeilen hielten die Datenbank 29,9 s.
//   Jeder Schreibzugriff des Dienstes wartete fünf Sekunden und antwortete dann 500.
// Was ein Brief anrichtete, der in dieser Zeit zurückkam, steht in after-the-answer.test.mjs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { join } from "node:path";
import { open } from "../db.mjs";
import { purge } from "../maintenance.mjs";
import { up, sleep, ADMIN } from "./api-stand-in.mjs";

const NOW = new Date("2026-12-27T08:00:00.000Z"), DAY = 86400e3;
const at = (days) => new Date(NOW.getTime() + days * DAY).toISOString();
const OLD = at(-10), NEW = at(-2);

// Die Fälle der Tabelle: jede Zeile ein Konto der Art «email», nie bestätigt, wenn nichts anderes dasteht.
function cases(db) {
  let n = 0; const id = {};
  const actor = (name, created, extra = {}) => (id[name] = Number(db.prepare("INSERT INTO actors(kind,email,created,confirmed) VALUES (?,?,?,?)").run(extra.kind || "email", extra.email === null ? null : name + "@example.org", created, extra.confirmed || null).lastInsertRowid));
  const line = (t, kind, actorId, resource) => db.prepare("INSERT INTO audit(prev,hash,t,kind,actor_id,resource,text) VALUES ('',?,?,?,?,?,'x')").run("h" + (++n), t, kind, actorId, resource);
  const proposal = (a, status, created) => db.prepare("INSERT INTO contributions(kind,status,actor_id,title,area,summary,created) VALUES ('module',?,?,?,?,?,?)").run(status, a, "t", "other", "x", created);
  const token = (a, expires) => db.prepare("INSERT INTO actor_tokens(actor_id, token_hash, created, expires) VALUES (?,?,?,?)").run(a, "t" + (++n), at(-40), expires);
  actor("due", OLD);                                                                               // fällig, nichts hängt daran: geht
  actor("fresh", NEW);                                                                             // noch keine sieben Tage alt: bleibt
  actor("confirmed", OLD, { confirmed: OLD });                                                     // bestätigt: bleibt
  actor("by-chain", OLD); line(at(-9), "verify.ok", id["by-chain"], "actor:" + id["by-chain"]);   // die Kette kennt eine Bestätigung: bleibt
  actor("by-chain-later", OLD); line(at(-1), "verify.ok", id["by-chain-later"], null);
  actor("older-line", OLD); line(at(-30), "verify.ok", id["older-line"], "actor:" + id["older-line"]);   // die Zeile ist älter als das Konto (frühere Nummer): geht
  actor("by-cli", OLD); line(at(-9), "token.cli", null, "actor:" + id["by-cli"]);                  // eine Marke von der Maschine: bleibt
  actor("cli-older", OLD); line(at(-30), "token.cli", null, "actor:" + id["cli-older"]);           // … älter als das Konto: geht
  actor("old-proposal", OLD); proposal(id["old-proposal"], "received", OLD);                       // der Vorschlag geht zuerst, dann das Konto
  actor("fresh-proposal", OLD); proposal(id["fresh-proposal"], "received", NEW);                   // der Vorschlag ist jung: beide bleiben
  actor("confirmed-proposal", OLD); proposal(id["confirmed-proposal"], "confirmed", OLD);          // ein bestätigter Vorschlag hängt daran: bleibt
  actor("with-role", OLD); db.prepare("INSERT INTO roles(actor_id, role, granted) VALUES (?,'contributor',?)").run(id["with-role"], OLD);
  actor("live-token", OLD); token(id["live-token"], at(5));                                        // eine gültige Marke: bleibt
  actor("expired-token", OLD); token(id["expired-token"], at(-10));                                // die Marke geht zuerst, dann das Konto
  actor("invited", OLD);                                                                           // eine Einladung an die Adresse und ein offener Verweis: kein Hindernis
  db.prepare("INSERT INTO invites(inviter_id, email, created) VALUES (?,?,?)").run(id.confirmed, "invited@example.org", NEW);
  db.prepare("INSERT INTO verifications(email, token_hash, created, expires, purpose) VALUES (?,?,?,?,'invite')").run("invited@example.org", "v1", NEW, at(5));
  actor("stuck", OLD); db.prepare("INSERT INTO journal(actor_id, text, public, created) VALUES (?,?,0,?)").run(id.stuck, "x", OLD);   // etwas hängt daran: bleibt stehen und wird gemeldet
  actor("service", OLD, { kind: "service", email: null });                                         // kein Konto der Art «email»: nie
  line(at(-1), "verify.ok", null, "actor:" + id.due); line(at(-1), "token.cli", null, "actor:" + id.due + "9"); line(at(-1), "token.cli", null, "x:" + id.due); line(at(-1), "profile.update", id.due, "actor:" + id.due);   // Zeilen, die niemanden bestätigen
  return id;
}
// Die Regel, wie sie bis zur vierten Runde dastand, als Massstab: dieselben Regeln davor, dann die eine Anweisung.
function reference(db) {
  const cutoff = at(-7);
  db.prepare("DELETE FROM contributions WHERE status = 'received' AND created < ?").run(cutoff);
  db.prepare("DELETE FROM verifications WHERE (used IS NOT NULL AND used < ?) OR (used IS NULL AND expires < ?)").run(cutoff, cutoff);
  db.prepare("DELETE FROM actor_tokens WHERE expires < ?").run(cutoff);
  return db.prepare(`SELECT id FROM actors a WHERE a.kind = 'email' AND a.confirmed IS NULL AND a.created < ?
      AND NOT EXISTS (SELECT 1 FROM contributions c WHERE c.actor_id = a.id)
      AND NOT EXISTS (SELECT 1 FROM roles r WHERE r.actor_id = a.id)
      AND NOT EXISTS (SELECT 1 FROM actor_tokens t WHERE t.actor_id = a.id)
      AND NOT EXISTS (SELECT 1 FROM audit x WHERE x.t >= a.created AND ((x.kind = 'verify.ok' AND x.actor_id = a.id) OR (x.kind = 'token.cli' AND x.resource = 'actor:' || a.id)))`).all(cutoff).map((r) => r.id);
}

// Dieser Test gilt vorher wie nachher: er hält fest, dass die Entscheidung dieselbe geblieben ist.
test("aufräumen: es gehen genau die platzhalter, die bisher gingen", () => {
  const a = open(":memory:").db, b = open(":memory:").db;
  const id = cases(a); cases(b);
  const expected = reference(b);                                                  // was die alte Anweisung nähme (eines davon hängt fest)
  let err = null; try { purge(a, NOW); } catch (e) { err = e; }
  assert.ok(err && err.out, "das Aufräumen meldet die Zeile nicht, die festhängt");
  assert.deepEqual(err.failed.length, 1); assert.match(err.failed[0], new RegExp(`^actors: actor ${id.stuck}: `));
  assert.deepEqual(err.out, { contributions: 1, actors: 6, verifications: 0, tokens: 1, requests: 0, applications: 0, invites: 0 });
  const left = new Set(a.prepare("SELECT id FROM actors").all().map((r) => r.id));
  const name = (n) => Object.keys(id).find((k) => id[k] === n);
  assert.deepEqual(Object.values(id).filter((n) => !left.has(n)).map(name).sort(), ["cli-older", "due", "expired-token", "invited", "old-proposal", "older-line"]);
  assert.deepEqual(Object.values(id).filter((n) => !left.has(n)).sort(), expected.filter((n) => n !== id.stuck).sort(), "nicht dieselben Zeilen wie die Anweisung zuvor");
  assert.ok(expected.includes(id.stuck) && left.has(id.stuck));
  assert.equal(a.prepare("SELECT COUNT(*) n FROM invites").get().n, 1); assert.equal(a.prepare("SELECT COUNT(*) n FROM verifications").get().n, 1);
  assert.match(a.prepare("SELECT text FROM audit WHERE kind = 'purge'").get().text, /6 orphan actor\(s\).* · failed: actors$/);
  try { purge(a, NOW); } catch (e) { assert.deepEqual(e.out.actors, 0); }          // ein zweiter Lauf nimmt nichts mehr
  a.close(); b.close();
});

// Zufällige Datenbanken, mit festem Anfangswert: jede Mischung aus Alter, Bestätigung, Zeilen der Kette (auch genau
// zur Zeit des Kontos, auch «actor:07» für das Konto 7), Vorschlägen, Rollen, Marken und Zeilen, die festhängen.
test("aufräumen: auf 60 zufälligen datenbanken dieselben zeilen wie die anweisung zuvor", () => {
  let seed = 20261227; const rnd = () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  const pick = (...xs) => xs[Math.floor(rnd() * xs.length)];
  let removedInAll = 0, stuckInAll = 0, keptByChain = 0;
  for (let round = 0; round < 60; round++) {
    const build = (db) => {
      let n = 0; const stuck = [];
      const line = (t, kind, actorId, resource) => db.prepare("INSERT INTO audit(prev,hash,t,kind,actor_id,resource,text) VALUES ('',?,?,?,?,?,'x')").run("h" + (++n), t, kind, actorId, resource);
      for (let i = 0; i < 40; i++) {
        const service = rnd() < 0.05, created = pick(at(-10), at(-10), at(-8), at(-7), at(-2));
        const id = Number(db.prepare("INSERT INTO actors(kind,email,created,confirmed) VALUES (?,?,?,?)").run(service ? "service" : "email", service ? null : `p${i}@example.org`, created, rnd() < 0.25 ? created : null).lastInsertRowid);
        for (let k = Math.floor(rnd() * 3); k > 0; k--) {
          const t = pick(at(-30), created, at(-9), at(-1)), other = 1 + Math.floor(rnd() * 40);
          const what = pick("ok", "ok-null", "ok-other", "cli", "cli-zero", "cli-other", "cli-as-actor", "noise");
          if (what === "ok") line(t, "verify.ok", id, "actor:" + id); if (what === "ok-null") line(t, "verify.ok", null, "actor:" + id); if (what === "ok-other") line(t, "verify.ok", other, null);
          if (what === "cli") line(t, "token.cli", null, "actor:" + id); if (what === "cli-zero") line(t, "token.cli", null, "actor:0" + id); if (what === "cli-other") line(t, "token.cli", null, "actor:" + other);
          if (what === "cli-as-actor") line(t, "token.cli", id, null); if (what === "noise") line(t, "profile.update", id, "actor:" + id);
        }
        const proposal = pick(null, null, null, ["received", at(-10)], ["received", at(-2)], ["confirmed", at(-10)]);
        if (proposal) db.prepare("INSERT INTO contributions(kind,status,actor_id,title,area,summary,created) VALUES ('module',?,?,?,?,?,?)").run(proposal[0], id, "t", "other", "x", proposal[1]);
        if (rnd() < 0.1) db.prepare("INSERT INTO roles(actor_id, role, granted) VALUES (?,'contributor',?)").run(id, created);
        const token = pick(null, null, null, at(5), at(-10));
        if (token) db.prepare("INSERT INTO actor_tokens(actor_id, token_hash, created, expires) VALUES (?,?,?,?)").run(id, "t" + id + "-" + round, at(-40), token);
        if (rnd() < 0.08) { db.prepare("INSERT INTO journal(actor_id, text, public, created) VALUES (?,?,0,?)").run(id, "x", created); stuck.push(id); }
      }
      return stuck;
    };
    const keep = seed, a = open(":memory:").db; const hangs = new Set(build(a));
    seed = keep; const b = open(":memory:").db; build(b);
    const before = a.prepare("SELECT id FROM actors ORDER BY id").all().map((r) => r.id), expected = reference(b);
    let failed = []; try { purge(a, NOW); } catch (e) { assert.ok(e.out, e.message); failed = e.failed; }
    const left = new Set(a.prepare("SELECT id FROM actors").all().map((r) => r.id)), removed = before.filter((n) => !left.has(n));
    assert.deepEqual(removed, expected.filter((n) => !hangs.has(n)), `Runde ${round}: nicht dieselben Zeilen`);
    const reported = failed.length ? [...failed.join(" ").matchAll(/actor (\d+):/g)].map((m) => Number(m[1])) : [];
    assert.deepEqual(reported, expected.filter((n) => hangs.has(n)), `Runde ${round}: nicht dieselben Zeilen gemeldet`);
    removedInAll += removed.length; stuckInAll += reported.length;
    keptByChain += a.prepare("SELECT COUNT(*) n FROM actors a WHERE a.kind = 'email' AND a.confirmed IS NULL AND a.created < ? AND NOT EXISTS (SELECT 1 FROM contributions c WHERE c.actor_id = a.id) AND NOT EXISTS (SELECT 1 FROM roles r WHERE r.actor_id = a.id) AND NOT EXISTS (SELECT 1 FROM actor_tokens t WHERE t.actor_id = a.id)").get(at(-7)).n - reported.length;
    a.close(); b.close();
  }
  // Der Vergleich hat etwas zu vergleichen gehabt: Zeilen, die gingen, die festhingen, und die nur die Kette hielt.
  assert.ok(removedInAll > 300 && stuckInAll > 10 && keptByChain > 50, `${removedInAll} entfernt, ${stuckInAll} hängen fest, ${keptByChain} hielt die Kette`);
});

// Jede Anweisung mit dem Stand der Sperre, in dem sie läuft, und jede Schreibtransaktion mit ihrer Dauer.
function watched(db) {
  let locked = false, t0 = 0; const seen = [], held = [];
  const proxy = new Proxy(db, { get: (t, k) => {
    if (k === "exec") return (sql) => { if (/^BEGIN/i.test(sql)) { locked = true; t0 = process.hrtime.bigint(); held.push({ ms: 0, deleted: 0 }); } const r = t.exec(sql); if (/^(COMMIT|ROLLBACK)/i.test(sql)) { locked = false; held.at(-1).ms = Number(process.hrtime.bigint() - t0) / 1e6; } return r; };
    if (k === "prepare") return (sql) => { const st = t.prepare(sql), text = sql.replace(/\s+/g, " "); return new Proxy(st, { get: (s, m) => typeof s[m] === "function" ? (...args) => { seen.push({ sql: text, locked }); const r = s[m](...args); if (locked && /^DELETE FROM actors/.test(text) && m === "run") held.at(-1).deleted += Number(r.changes); return r; } : s[m] }); };
    return typeof t[k] === "function" ? t[k].bind(t) : t[k];
  } });
  return { db: proxy, seen, held };
}

test("aufräumen: die kette wird einmal gelesen, und nicht in der schreibsperre", () => {
  const { db } = open(":memory:"); cases(db);
  const w = watched(db);
  try { purge(w.db, NOW); } catch { /* die eine Zeile, die festhängt */ }
  // In der Sperre steht von der Kette nur, was das Anhängen einer Zeile braucht: der letzte Hash und die neue Zeile.
  for (const x of w.seen.filter((x) => x.locked && /\baudit\b/.test(x.sql))) assert.match(x.sql, /^(SELECT hash FROM audit ORDER BY seq DESC LIMIT 1|INSERT INTO audit)/, "in der Schreibsperre wird die Kette gelesen: " + x.sql.slice(0, 150));
  const scans = w.seen.filter((x) => /FROM audit\b/.test(x.sql) && !/^SELECT hash FROM audit ORDER BY seq DESC LIMIT 1/.test(x.sql));
  assert.equal(scans.length, 1, "die Kette wird nicht genau einmal gelesen: " + scans.length);
  assert.ok(w.seen.some((x) => x.locked && /^DELETE FROM actors/.test(x.sql)));
  db.close();
  // Ohne einen einzigen Kandidaten wird sie gar nicht gelesen.
  const c = open(":memory:").db; c.prepare("INSERT INTO actors(kind,email,created,confirmed) VALUES ('email','a@example.org',?,?)").run(OLD, OLD);
  const v = watched(c);
  assert.deepEqual(purge(v.db, NOW), { contributions: 0, actors: 0, verifications: 0, tokens: 0, requests: 0, applications: 0, invites: 0 });
  assert.equal(v.seen.filter((x) => /FROM audit\b/.test(x.sql)).length, 0, "die Kette wird gelesen, obwohl es keinen Platzhalter gibt");
  c.close();
});

test("aufräumen: 1000 fällige platzhalter bei 100 000 kettenzeilen: kurz, und nie lange gesperrt", () => {
  const { db } = open(":memory:");
  db.exec("BEGIN");
  const line = db.prepare("INSERT INTO audit(prev,hash,t,kind,actor_id,resource,text) VALUES ('',?,?,'profile.update',1,'actor:1','profile fields set: about')");
  for (let i = 0; i < 100000; i++) line.run("h" + i, OLD);
  const ins = db.prepare("INSERT INTO actors(kind,email,created) VALUES ('email',?,?)");
  for (let i = 0; i < 1000; i++) ins.run(`ph${i}@example.org`, OLD);
  db.exec("COMMIT");
  const w = watched(db);
  const t0 = process.hrtime.bigint(); const out = purge(w.db, NOW); const ms = Number(process.hrtime.bigint() - t0) / 1e6;
  assert.equal(out.actors, 1000); assert.equal(db.prepare("SELECT COUNT(*) n FROM actors").get().n, 0);
  assert.ok(ms < 1500, `das Aufräumen dauerte ${Math.round(ms)} ms`);
  // Keine Schreibtransaktion nimmt mehr als 200 Platzhalter (PURGE_STEP in maintenance.mjs), und keine hält die Datenbank lange.
  const most = Math.max(...w.held.map((h) => h.deleted)), longest = Math.max(...w.held.map((h) => h.ms));
  assert.ok(most <= 200, `eine Transaktion löschte ${most} Platzhalter`);
  assert.ok(longest < 500, `eine Transaktion hielt die Datenbank ${Math.round(longest)} ms`);
  assert.equal(w.held.filter((h) => h.deleted > 0).length, 5);
  db.close();
});

// Eine Datenbank wie in der Prüfung: viele fällige Platzhalter, eine lange Kette, ein Konto mit Sitzung.
function long(db, { account }, placeholders, lines) {
  const me = account("anna@example.org", "Anna Meier", { role: "owner" });
  db.exec("BEGIN");
  const line = db.prepare("INSERT INTO audit(prev,hash,t,kind,actor_id,resource,text) VALUES ('',?,?,'profile.update',?,?,'profile fields set: about')");
  for (let i = 0; i < lines; i++) line.run("x" + i, OLD, me.id, "actor:" + me.id);
  const ins = db.prepare("INSERT INTO actors(kind,email,created) VALUES ('email',?,?)");
  for (let i = 0; i < placeholders; i++) ins.run(`ph${i}@example.org`, OLD);
  db.exec("COMMIT"); db.exec("PRAGMA wal_checkpoint(TRUNCATE)");
  return { me };
}

test("während des aufräumens: kein schreibzugriff des dienstes wird mit 500 beantwortet", async () => {
  const s = await up({ prepare: (db, h) => long(db, h, 500, 200000) });
  try {
    // Das Aufräumen, wie der Timer es startet: ein eigener Prozess auf derselben Datenbank.
    const t0 = Date.now();
    const cli = spawn(process.execPath, ["--no-warnings", ADMIN, "purge"], { stdio: ["ignore", "pipe", "pipe"], env: { ...process.env, HOME: s.dir, DB_PATH: join(s.dir, "hub.sqlite") } });
    let out = ""; cli.stdout.on("data", (d) => { out += d; }); cli.stderr.on("data", (d) => { out += d; });
    let done = null; cli.once("close", (code) => { done = { code, ms: Date.now() - t0 }; });
    const answers = [];
    for (let i = 0; !done || i < 3; i++) { const r = await s.call("PATCH", "/api/me", { about: "Stand " + i }, s.me.token); answers.push(r.s); await sleep(25); }
    assert.equal(done.code, 0, out); assert.equal(JSON.parse(out.trim().split("\n").pop()).purged.actors, 500, out);
    assert.ok(!answers.includes(500), `${answers.filter((a) => a === 500).length} von ${answers.length} Schreibzugriffen während des Aufräumens bekamen 500 (es dauerte ${done.ms} ms)`);
    assert.ok(answers.includes(200)); assert.ok(s.alive(), "der Dienst lebt nicht mehr");
    assert.equal(s.read((db) => db.prepare("SELECT COUNT(*) n FROM actors WHERE kind = 'email' AND confirmed IS NULL").get().n), 0);
  } finally { await s.down(); s.clean(); }
});
