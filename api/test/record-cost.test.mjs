// record-cost.test.mjs — die Kette lässt sich von einem Besucher nicht verlängern, und eine lange Kette ist billig zu
// prüfen (2026-12-27, dritte Runde, E1; Befund R2-1 der zweiten unabhängigen Prüfung).
//   a. Die Honigfalle von POST /api/contributions schrieb vor jeder Grenze eine Zeile in die Kette: 3000 Aufrufe von
//      einer Adresse in gut einer Sekunde gaben 3000 Zeilen, ohne Ende.
//   b. verify() holte die ganze Kette auf einmal in den Speicher: bei 400 000 Zeilen über 300 MB, mehr als der Dienst hat.
//   c. confirmFromChain() las bei jedem Start für jede nie bestätigte Zeile die ganze Kette zweimal, bevor der Dienst
//      lauscht: 54 Sekunden bei 1000 solchen Zeilen und 400 000 Kettenzeilen.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { createServer } from "node:net";
import { createHash } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { open } from "../db.mjs";
import { verify, append, payload } from "../audit.mjs";
import { confirmFromChain } from "../maintenance.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const sha = (s) => createHash("sha256").update(s).digest("hex");
const freePort = () => new Promise((ok, bad) => { const s = createServer(); s.once("error", bad); s.listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => ok(p)); }); });
// n Zeilen wie die der Honigfalle, mit richtigen Hashes, in einem Zug (append() bräuchte je Zeile eine Transaktion).
function fill(db, n, from = Date.parse("2026-10-01T00:00:00.000Z")) {
  const ins = db.prepare("INSERT INTO audit(prev, hash, t, kind, actor_id, resource, text) VALUES (?,?,?,?,?,?,?)");
  let prev = (db.prepare("SELECT hash FROM audit ORDER BY seq DESC LIMIT 1").get() || { hash: "" }).hash;
  db.exec("BEGIN");
  for (let i = 0; i < n; i++) {
    const r = { t: new Date(from + i).toISOString(), kind: "spam.honeypot", actor_id: null, resource: null, text: "honeypot filled, discarded" };
    const hash = sha(prev + "|" + payload(r)); ins.run(prev, hash, r.t, r.kind, null, null, r.text); prev = hash;
  }
  db.exec("COMMIT");
}

test("honigfalle: ein gefülltes feld bekommt die antwort wie bisher und schreibt keine zeile in die kette", async () => {
  const dir = mkdtempSync(join(tmpdir(), "entrosana-record-"));
  { const { db } = open(join(dir, "hub.sqlite")); db.close(); }
  const port = await freePort(), base = `http://127.0.0.1:${port}`;
  const child = spawn(process.execPath, [join(HERE, "..", "server.mjs")], { stdio: "ignore", env: { ...process.env, HOME: dir, PORT: String(port), DB_PATH: join(dir, "hub.sqlite"), LOG: join(dir, "api.log"), MAIL_SEND: "/bin/true" } });
  const lines = () => { const { db } = open(join(dir, "hub.sqlite")); try { return db.prepare("SELECT kind FROM audit ORDER BY seq").all().map(r => r.kind); } finally { db.close(); } };
  try {
    for (let i = 0; ; i++) {
      if (child.exitCode !== null) throw new Error("server exited at start (" + child.exitCode + ")");
      try { await fetch(base + "/api/healthz"); break; } catch { if (i > 600) throw new Error("server did not start"); await new Promise(r => setTimeout(r, 50)); }
    }
    const post = (body) => fetch(base + "/api/contributions", { method: "POST", headers: { "Content-Type": "application/json", "CF-Connecting-IP": "203.0.113.9" }, body: JSON.stringify(body) });
    const before = lines();
    for (let i = 0; i < 40; i++) {                                    // weit über jede Stundengrenze, alle von einer Adresse
      const r = await post({ website: "x", email: "bot@example.org", name: "Bot", title: "Spam " + i, area: "social", summary: "x" });
      assert.equal(r.status, 202); assert.deepEqual(await r.json(), { ok: true, received: true });
    }
    assert.deepEqual(lines(), before, "die Honigfalle hat Zeilen in die Kette geschrieben");
    // Ein echter Vorschlag schreibt seine Zeilen weiter, hinter der Grenze je Netz und je Postfach.
    const real = await post({ email: "anna@example.org", name: "Anna Meier", title: "Honest records", area: "social", summary: "What it does.", age_ok: true });
    assert.equal(real.status, 202); await new Promise(r => setTimeout(r, 300));
    assert.deepEqual(lines().slice(before.length), ["contribution.received", "verify.request"]);
  } finally { child.kill(); await new Promise(r => setTimeout(r, 150)); rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); }
});

test("verify(): die kette wird zeile um zeile gelesen, nie als ganzes geholt", () => {
  const dir = mkdtempSync(join(tmpdir(), "entrosana-record-"));
  try {
    const { db } = open(join(dir, "hub.sqlite"));
    append(db, { kind: "a", text: "eins" }); append(db, { kind: "b", actor_id: 3, resource: "actor:3", text: "zwei" }); fill(db, 5);
    assert.deepEqual(verify(db), { ok: true, n: 7 });
    // Dieselben Zeilen aus einer Quelle, die sie nur einzeln hergibt: wer alle auf einmal verlangt, scheitert.
    const rows = db.prepare("SELECT * FROM audit ORDER BY seq").all();
    const oneByOne = (list) => ({ prepare: () => ({ iterate: function* () { yield* list; }, all() { throw new Error("verify() holt die ganze Kette auf einmal"); } }) });
    assert.deepEqual(verify(oneByOne(rows)), { ok: true, n: 7 });
    // Eine veränderte und eine herausgenommene Zeile fallen auf wie bisher.
    assert.deepEqual(verify(oneByOne(rows.map(r => r.seq === 4 ? { ...r, text: "anders" } : r))), { ok: false, at: 4, why: "hash mismatch" });
    assert.deepEqual(verify(oneByOne(rows.filter(r => r.seq !== 3))), { ok: false, at: 4, why: "prev mismatch" });
    db.prepare("UPDATE audit SET text = 'anders' WHERE seq = 6").run();
    assert.deepEqual(verify(db), { ok: false, at: 6, why: "hash mismatch" });
    db.close();
  } finally { rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); }
});

test("verify(): 150 000 zeilen kosten keinen speicher, der mit der länge der kette wächst", () => {
  const dir = mkdtempSync(join(tmpdir(), "entrosana-record-"));
  try {
    { const { db } = open(join(dir, "hub.sqlite")); fill(db, 150000); db.exec("PRAGMA wal_checkpoint(TRUNCATE)"); db.close(); }
    // In einem eigenen Prozess: dessen Höchststand an Speicher vor und nach dem Nachrechnen.
    const script = `import { open } from ${JSON.stringify(pathToFileURL(join(HERE, "..", "db.mjs")).href)}; import { verify } from ${JSON.stringify(pathToFileURL(join(HERE, "..", "audit.mjs")).href)};
      const { db } = open(process.argv[1]); const m0 = process.resourceUsage().maxRSS; const v = verify(db);
      console.log(JSON.stringify({ v, mb: Math.round((process.resourceUsage().maxRSS - m0) / 1024) }));`;
    const r = spawnSync(process.execPath, ["--no-warnings", "--input-type=module", "-e", script, join(dir, "hub.sqlite")], { encoding: "utf8" });
    assert.equal(r.status, 0, r.stderr);
    const out = JSON.parse(r.stdout.trim().split("\n").pop());
    assert.deepEqual(out.v, { ok: true, n: 150000 });
    assert.ok(out.mb < 64, `das Nachrechnen von 150 000 Zeilen liess den Höchststand an Speicher um ${out.mb} MB steigen`);
  } finally { rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); }
});

// Die Aussage von d7d4786, als Massstab: confirmFromChain() muss für jede Zeile dasselbe ergeben.
const REFERENCE = `UPDATE actors SET confirmed = COALESCE(
    (SELECT MIN(t) FROM audit WHERE kind = 'verify.ok' AND actor_id = actors.id AND t >= actors.created),
    (SELECT MIN(created) FROM actor_tokens WHERE actor_id = actors.id),
    (SELECT MIN(t) FROM audit WHERE kind = 'token.cli' AND resource = 'actor:' || actors.id AND t >= actors.created))
  WHERE kind = 'email' AND confirmed IS NULL`;
function shapes(db) {
  const T = (d, h = 8) => `2026-10-${String(d).padStart(2, "0")}T${String(h).padStart(2, "0")}:00:00.000Z`;
  const actor = (email, created, confirmed = null) => Number(db.prepare("INSERT INTO actors(kind,email,created,confirmed) VALUES ('email',?,?,?)").run(email, created, confirmed).lastInsertRowid);
  let n = 0; const line = (t, kind, actorId, resource) => db.prepare("INSERT INTO audit(prev,hash,t,kind,actor_id,resource,text) VALUES ('',?,?,?,?,?,'x')").run("h" + (++n), t, kind, actorId, resource);
  const session = (id, created) => db.prepare("INSERT INTO actor_tokens(actor_id, token_hash, created, expires) VALUES (?,?,?,?)").run(id, "t" + (++n), created, T(30));
  const a = {};
  a.own = actor("own@example.org", T(5)); line(T(5, 9), "verify.ok", a.own, "actor:" + a.own); line(T(6), "verify.ok", a.own, "actor:" + a.own);   // zwei eigene Zeilen: die ältere gilt
  a.inherited = actor("heir@example.org", T(10)); line(T(2), "verify.ok", a.inherited, "actor:" + a.inherited);                                   // nur eine Zeile, die älter ist als das Konto
  a.session = actor("session@example.org", T(7)); session(a.session, T(7, 10)); session(a.session, T(8));                                        // nur Sitzungen: die älteste gilt
  a.cli = actor("cli@example.org", T(3)); line(T(4), "token.cli", null, "actor:" + a.cli);                                                       // nur eine Marke von der Maschine
  a.cliOld = actor("cliold@example.org", T(9)); line(T(1), "token.cli", null, "actor:" + a.cliOld);                                              // die Marke ist älter als das Konto
  a.all = actor("all@example.org", T(3)); line(T(12), "verify.ok", a.all, null); session(a.all, T(11)); line(T(4), "token.cli", null, "actor:" + a.all);   // alle drei: die Kette geht vor
  a.none = actor("none@example.org", T(3));                                                                                                       // nichts: bleibt leer
  a.done = actor("done@example.org", T(3), T(3, 1)); line(T(2, 23), "verify.ok", a.done, null);                                                   // schon bestätigt: bleibt, wie es ist
  line(T(5), "verify.ok", null, "actor:" + a.none); line(T(5), "token.cli", null, "actor:" + a.none + "9"); line(T(5), "token.cli", null, "x:" + a.none);   // Zeilen, die zu niemandem gehören
  return a;
}

test("start des dienstes: das nachtragen aus der kette ergibt dasselbe wie bisher, in einem durchgang", () => {
  const make = () => { const { db } = open(":memory:"); const a = shapes(db); return { db, a }; };
  const state = (db) => JSON.stringify(db.prepare("SELECT email, confirmed FROM actors ORDER BY id").all());
  const ref = make(); ref.db.prepare(REFERENCE).run();
  const now = make(); confirmFromChain(now.db);
  assert.equal(state(now.db), state(ref.db));
  const got = Object.fromEntries(now.db.prepare("SELECT email, confirmed FROM actors").all().map(r => [r.email.split("@")[0], r.confirmed]));
  assert.deepEqual(got, { own: "2026-10-05T09:00:00.000Z", heir: null, session: "2026-10-07T10:00:00.000Z", cli: "2026-10-04T08:00:00.000Z", cliold: null,
    all: "2026-10-12T08:00:00.000Z", none: null, done: "2026-10-03T01:00:00.000Z" });
  confirmFromChain(now.db); assert.equal(state(now.db), state(ref.db));                // beliebig oft wiederholbar
  // Ohne eine nie bestätigte Zeile wird die Kette gar nicht gelesen.
  const asked = []; confirmFromChain({ prepare: (sql) => { asked.push(sql); if (/\baudit\b/.test(sql)) throw new Error("die Kette wird gelesen, obwohl nichts nachzutragen ist"); return { all: () => [] }; } });
  assert.equal(asked.length, 1);
});

test("start des dienstes: 60 000 kettenzeilen und 600 nie bestätigte zeilen halten den start nicht auf", () => {
  const { db } = open(":memory:");
  fill(db, 60000);
  db.exec("BEGIN"); const ins = db.prepare("INSERT INTO actors(kind,email,created) VALUES ('email',?,?)");
  for (let i = 0; i < 600; i++) ins.run(`ph${i}@example.org`, "2026-12-20T10:00:00.000Z");
  db.exec("COMMIT");
  const mine = Number(db.prepare("INSERT INTO actors(kind,email,created) VALUES ('email','late@example.org','2026-12-20T10:00:00.000Z')").run().lastInsertRowid);
  append(db, { kind: "verify.ok", actor_id: mine, resource: "actor:" + mine, text: "email confirmed" });
  const t0 = process.hrtime.bigint(); confirmFromChain(db); const ms = Number(process.hrtime.bigint() - t0) / 1e6;
  assert.ok(db.prepare("SELECT confirmed FROM actors WHERE id = ?").get(mine).confirmed, "das eine bestätigte Konto ist nicht nachgetragen");
  assert.equal(db.prepare("SELECT COUNT(*) n FROM actors WHERE confirmed IS NOT NULL").get().n, 1);
  assert.ok(ms < 1500, `das Nachtragen dauerte ${Math.round(ms)} ms`);
  db.close();
});
