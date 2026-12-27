// Gate Phase 7: die Frist greift genau dort, wo sie soll, und nirgends sonst.
import { test } from "node:test";
import assert from "node:assert/strict";
import { open } from "../db.mjs";
import { purge, exportActor } from "../maintenance.mjs";

const iso = d => new Date(d).toISOString();
const OLD = "2026-08-01T00:00:00.000Z", NEW = "2026-09-07T00:00:00.000Z", NOW = new Date("2026-09-08T03:10:00.000Z");

test("purge: alt und unbestätigt geht, alles andere bleibt", () => {
  const { db } = open(":memory:");
  const ins = db.prepare("INSERT INTO actors(kind,email,name,created) VALUES ('email',?,?,?)");
  const a1 = ins.run("old-orphan@x.ch", "A", OLD).lastInsertRowid;      // weg
  const a2 = ins.run("new-orphan@x.ch", "B", NEW).lastInsertRowid;      // bleibt (zu jung)
  const a3 = ins.run("with-contrib@x.ch", "C", OLD).lastInsertRowid;    // bleibt (hat bestätigten Beitrag)
  const a4 = ins.run("with-role@x.ch", "D", OLD).lastInsertRowid;       // bleibt (Rolle)
  db.prepare("INSERT INTO roles(actor_id, role, granted) VALUES (?, 'reviewer', ?)").run(a4, OLD);
  const c = db.prepare("INSERT INTO contributions(kind,status,actor_id,title,area,summary,created) VALUES ('module',?,?,?,?,?,?)");
  c.run("received", a3, "old unconfirmed", "other", "x", OLD);          // weg
  c.run("confirmed", a3, "old confirmed", "other", "x", OLD);           // bleibt
  c.run("received", a3, "new unconfirmed", "other", "x", NEW);          // bleibt
  db.prepare("INSERT INTO verifications(email, token_hash, created, expires, used) VALUES (?,?,?,?,?)").run("z@x.ch", "h1", OLD, OLD, OLD);   // weg
  db.prepare("INSERT INTO verifications(email, token_hash, created, expires, used) VALUES (?,?,?,?,NULL)").run("z@x.ch", "h2", NEW, iso(NOW.getTime() + 3600e3)); // bleibt
  db.prepare("INSERT INTO actor_tokens(actor_id, token_hash, created, expires) VALUES (?,?,?,?)").run(a3, "t1", OLD, OLD);   // weg
  db.prepare("INSERT INTO actor_tokens(actor_id, token_hash, created, expires) VALUES (?,?,?,?)").run(a3, "t2", NEW, iso(NOW.getTime() + 86400e3)); // bleibt
  db.prepare("INSERT INTO requests(name,email,kind,text,created) VALUES (?,?,?,?,?)").run("Old", "o@x.ch", "module", "old request", "2026-01-01T00:00:00.000Z");   // weg (> 180 d)
  db.prepare("INSERT INTO requests(name,email,kind,text,created) VALUES (?,?,?,?,?)").run("New", "n@x.ch", "module", "new request", NEW);                       // bleibt
  db.prepare("INSERT INTO applications(actor_id, text, created, decided, decided_by, outcome, reason) VALUES (?,?,?,?,?,?,?)").run(a3, "old decided application", "2024-01-01T00:00:00.000Z", "2024-02-01T00:00:00.000Z", a4, "declined", "no");   // weg (> 24 Monate)
  db.prepare("INSERT INTO applications(actor_id, text, created) VALUES (?,?,?)").run(a3, "open application stays", NEW);                                                        // bleibt (offen)
  const out = purge(db, NOW);
  assert.deepEqual(out, { contributions: 1, actors: 1, verifications: 1, tokens: 1, requests: 1, applications: 1, invites: 0 });
  assert.equal(db.prepare("SELECT COUNT(*) n FROM actors").get().n, 3);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM contributions").get().n, 2);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM audit WHERE kind='purge'").get().n, 1);
  assert.deepEqual(purge(db, NOW), { contributions: 0, actors: 0, verifications: 0, tokens: 0, requests: 0, applications: 0, invites: 0 });   // zweiter Lauf: nichts, keine Kettenzeile
  assert.equal(db.prepare("SELECT COUNT(*) n FROM audit WHERE kind='purge'").get().n, 1);
  db.close();
});

test("export: nur eigenes, mit kettenzeilen zu den eigenen beiträgen", () => {
  const { db } = open(":memory:");
  const me = db.prepare("INSERT INTO actors(kind,email,name,created) VALUES ('email','me@x.ch','Me',?)").run(NEW).lastInsertRowid;
  const other = db.prepare("INSERT INTO actors(kind,email,name,created) VALUES ('email','o@x.ch','O',?)").run(NEW).lastInsertRowid;
  const cid = db.prepare("INSERT INTO contributions(kind,status,actor_id,title,area,summary,created,files_json) VALUES ('module','confirmed',?,?,?,?,?,?)").run(me, "mine", "other", "x", NEW, '[{"label":"a","url":"https://x"}]').lastInsertRowid;
  db.prepare("INSERT INTO contributions(kind,status,actor_id,title,area,summary,created) VALUES ('module','confirmed',?,?,?,?,?)").run(other, "theirs", "other", "x", NEW);
  db.prepare("INSERT INTO audit(prev,hash,t,kind,actor_id,resource,text) VALUES ('','h',?,?,?,?,?)").run(NEW, "contribution.confirmed", me, "contribution:" + cid, "ok");
  const ex = exportActor(db, { id: me, kind: "email", email: "me@x.ch", name: "Me", created: NEW, roles: new Set() });
  assert.equal(ex.contributions.length, 1); assert.equal(ex.contributions[0].title, "mine"); assert.equal(ex.contributions[0].files[0].url, "https://x");
  assert.equal(ex.audit.length, 1); assert.equal(ex.actor.email, "me@x.ch");
  db.close();
});

test("ruhende konten: hinweis nach 24 monaten, loeschung nach 27, team ausgenommen, rueckkehr loescht den hinweis", async () => {
  const { dormantSweep } = await import("../maintenance.mjs");
  const { db } = open(":memory:");
  const ins = db.prepare("INSERT INTO actors(kind,email,name,created) VALUES ('email',?,?,?)");
  const T0 = new Date("2024-01-01T00:00:00.000Z");
  const quiet = ins.run("quiet@x.ch", "Q", T0.toISOString()).lastInsertRowid;          // seit 2024 nichts
  const active = ins.run("active@x.ch", "A", T0.toISOString()).lastInsertRowid;        // Marke jüngst benutzt
  const team = ins.run("team@x.ch", "T", T0.toISOString()).lastInsertRowid;            // Prüfende: ausgenommen
  db.prepare("INSERT INTO roles(actor_id, role, granted) VALUES (?, 'reviewer', ?)").run(team, T0.toISOString());
  db.prepare("INSERT INTO actor_tokens(actor_id, token_hash, created, expires, last_used) VALUES (?,?,?,?,?)").run(active, "ta", T0.toISOString(), "2027-01-01T00:00:00.000Z", "2026-08-01T00:00:00.000Z");
  const mails = [], erased = [];
  const at = (iso) => dormantSweep(db, new Date(iso), a => { mails.push(a.email); return Promise.resolve({ ok: true }); }, a => { erased.push(a.email); db.prepare("UPDATE actors SET email = NULL WHERE id = ?").run(a.id); });   // wie eraseActor: Adresse weg
  assert.deepEqual(await at("2026-01-01T00:00:00.000Z"), { noticed: 1, erased: 0, cleared: 0 });   // 24 Monate: Hinweis an quiet
  assert.deepEqual(mails, ["quiet@x.ch"]);
  assert.deepEqual(await at("2026-02-01T00:00:00.000Z"), { noticed: 0, erased: 0, cleared: 0 });   // Frist läuft
  assert.deepEqual(await at("2026-04-10T00:00:00.000Z"), { noticed: 0, erased: 1, cleared: 0 });   // 92 Tage nach dem Hinweis: Löschung
  assert.deepEqual(erased, ["quiet@x.ch"]);
  // Rückkehr: ein anderes stilles Konto meldet sich nach dem Hinweis wieder
  const back = ins.run("back@x.ch", "B", T0.toISOString()).lastInsertRowid;
  assert.equal((await at("2026-05-01T00:00:00.000Z")).noticed, 1);
  db.prepare("INSERT INTO actor_tokens(actor_id, token_hash, created, expires, last_used) VALUES (?,?,?,?,?)").run(back, "tb", "2026-05-02T00:00:00.000Z", "2027-01-01T00:00:00.000Z", "2026-05-02T00:00:00.000Z");
  assert.deepEqual(await at("2026-06-01T00:00:00.000Z"), { noticed: 0, erased: 0, cleared: 1 });
  assert.equal(db.prepare("SELECT dormant_notice FROM actors WHERE id = ?").get(back).dormant_notice, null);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM audit WHERE kind LIKE 'dormant.%'").get().n, 3);
});

// Zweite Runde, Nachtrag zu C8: das Konto wurde vermerkt und «notice sent» in die Kette geschrieben, bevor der Brief
// hinausging, und sein Ausgang nicht angesehen. War die Stundengrenze der Briefe erreicht (sechzig anonyme Formulare
// genügen) oder scheiterte der Versand, lief die Frist trotzdem: drei Monate später wurde das Konto gelöscht, ohne
// dass die Person je einen Hinweis bekommen hatte. Die Frist beginnt erst mit einem Brief, der hinausgegangen ist.
test("ruhende konten: ohne brief kein vermerk und keine frist; der nächste durchgang versucht es wieder", async () => {
  const { dormantSweep } = await import("../maintenance.mjs");
  const { db } = open(":memory:");
  const T0 = "2024-01-01T00:00:00.000Z";
  const quiet = Number(db.prepare("INSERT INTO actors(kind,email,name,created) VALUES ('email','quiet@x.ch','Q',?)").run(T0).lastInsertRowid);
  const sent = [], erased = [];
  const erase = a => { erased.push(a.email); db.prepare("UPDATE actors SET email = NULL WHERE id = ?").run(a.id); };
  const at = (iso, mail) => dormantSweep(db, new Date(iso), mail, erase);
  const mark = () => db.prepare("SELECT dormant_notice FROM actors WHERE id = ?").get(quiet).dormant_notice;
  const lines = () => db.prepare("SELECT COUNT(*) n FROM audit WHERE kind = 'dormant.notice'").get().n;
  // Der Brief geht nicht hinaus (Stundengrenze erreicht), scheitert, oder der Versand wirft: kein Vermerk, keine Zeile.
  assert.deepEqual(await at("2026-01-01T00:00:00.000Z", () => Promise.resolve({ ok: false })), { noticed: 0, erased: 0, cleared: 0, unsent: 1 });
  assert.deepEqual(await at("2026-01-02T00:00:00.000Z", () => Promise.reject(new Error("smtp down"))), { noticed: 0, erased: 0, cleared: 0, unsent: 1 });
  assert.deepEqual(await at("2026-01-03T00:00:00.000Z", () => { throw new Error("kein python"); }), { noticed: 0, erased: 0, cleared: 0, unsent: 1 });
  assert.equal(mark(), null); assert.equal(lines(), 0);
  // 92 Tage später: nach dem früheren Stand wäre jetzt gelöscht worden. Es gab keinen Brief, also keine Löschung.
  assert.deepEqual(await at("2026-04-10T00:00:00.000Z", () => Promise.resolve({ ok: false })), { noticed: 0, erased: 0, cleared: 0, unsent: 1 });
  assert.deepEqual(erased, []);
  // Der Brief geht hinaus: jetzt der Vermerk und die Zeile, und erst von hier an läuft die Frist.
  assert.deepEqual(await at("2026-04-11T00:00:00.000Z", a => { sent.push(a.email); return Promise.resolve({ ok: true }); }), { noticed: 1, erased: 0, cleared: 0 });
  assert.deepEqual(sent, ["quiet@x.ch"]); assert.equal(mark(), "2026-04-11T00:00:00.000Z"); assert.equal(lines(), 1);
  assert.deepEqual(await at("2026-07-01T00:00:00.000Z", () => Promise.resolve({ ok: true })), { noticed: 0, erased: 0, cleared: 0 });
  assert.deepEqual(await at("2026-07-12T00:00:00.000Z", () => Promise.resolve({ ok: true })), { noticed: 0, erased: 1, cleared: 0 });
  assert.deepEqual(erased, ["quiet@x.ch"]);
  // Meldet sich die Person an, während der Brief unterwegs ist, bekommt ihr Konto keinen Vermerk.
  const back = Number(db.prepare("INSERT INTO actors(kind,email,name,created) VALUES ('email','back@x.ch','B',?)").run(T0).lastInsertRowid);
  const r = await at("2026-08-01T00:00:00.000Z", a => { db.prepare("INSERT INTO actor_tokens(actor_id, token_hash, created, expires, last_used) VALUES (?,?,?,?,?)").run(a.id, "tb", "2026-08-01T00:00:00.000Z", "2027-01-01T00:00:00.000Z", "2026-08-01T00:00:00.000Z"); return Promise.resolve({ ok: true }); });
  assert.deepEqual(r, { noticed: 0, erased: 0, cleared: 0 });
  assert.equal(db.prepare("SELECT dormant_notice FROM actors WHERE id = ?").get(back).dormant_notice, null); assert.equal(lines(), 1);
  db.close();
});

// Dritte Runde (E8, R2-10): Kontonummern werden wieder vergeben (SQLite gibt die höchste Nummer neu aus, sobald ihr
// Konto gelöscht ist), und die Kette vergisst nichts. Der Export eines Kontos mit einer wiederverwendeten Nummer
// enthielt darum die Zeilen des früheren Kontos; dasselbe gilt für die Nummer eines gelöschten Vorschlags.
test("export: nur zeilen aus der eigenen zeit; die eines früheren kontos mit derselben nummer bleiben draussen", () => {
  const { db } = open(":memory:");
  let n = 0; const line = (t, kind, actorId, resource, text) => db.prepare("INSERT INTO audit(prev,hash,t,kind,actor_id,resource,text) VALUES ('',?,?,?,?,?,?)").run("h" + (++n), t, kind, actorId, resource, text);
  // Das frühere Konto mit einem Vorschlag: beides ist längst gelöscht, die Zeilen stehen noch.
  const first = Number(db.prepare("INSERT INTO actors(kind,email,name,created) VALUES ('email','frueher@x.ch','Früher','2026-09-01T08:00:00.000Z')").run().lastInsertRowid);
  const oldC = Number(db.prepare("INSERT INTO contributions(kind,status,actor_id,title,area,summary,created) VALUES ('module','rejected',?,?,?,?,?)").run(first, "alt", "other", "x", "2026-09-02T08:00:00.000Z").lastInsertRowid);
  line("2026-09-01T08:05:00.000Z", "verify.ok", first, "actor:" + first, "email confirmed");
  line("2026-09-01T09:00:00.000Z", "profile.update", first, "actor:" + first, "profile fields set: name");
  line("2026-09-02T08:00:00.000Z", "contribution.confirmed", first, "contribution:" + oldC, "module contribution (other)");
  line("2026-09-03T08:00:00.000Z", "contribution.rejected", 99, "contribution:" + oldC, "rejected");
  db.prepare("DELETE FROM contributions WHERE id = ?").run(oldC); db.prepare("DELETE FROM actors WHERE id = ?").run(first);
  // Das Konto, das die Nummer erbt, mit einem Vorschlag, der die Nummer des gelöschten erbt.
  const me = Number(db.prepare("INSERT INTO actors(kind,email,name,created) VALUES ('email','ich@x.ch','Ich','2026-12-01T10:00:00.000Z')").run().lastInsertRowid);
  const myC = Number(db.prepare("INSERT INTO contributions(kind,status,actor_id,title,area,summary,created) VALUES ('module','confirmed',?,?,?,?,?)").run(me, "meins", "other", "x", "2026-12-02T10:00:00.000Z").lastInsertRowid);
  assert.equal(me, first, "die Nummer des Kontos wurde nicht wieder vergeben"); assert.equal(myC, oldC, "die Nummer des Vorschlags wurde nicht wieder vergeben");
  line("2026-12-01T10:05:00.000Z", "verify.ok", me, "actor:" + me, "email confirmed");
  line("2026-12-02T10:00:00.000Z", "contribution.confirmed", me, "contribution:" + myC, "module contribution (other)");
  const ex = exportActor(db, { id: me, kind: "email", email: "ich@x.ch", name: "Ich", created: "2026-12-01T10:00:00.000Z", roles: new Set() });
  assert.deepEqual(ex.audit.map(l => l.t + " " + l.kind), ["2026-12-01T10:05:00.000Z verify.ok", "2026-12-02T10:00:00.000Z contribution.confirmed"]);
  db.close();
});

// Dritte Runde (E5, R2-5): die letzte Regung war die jüngste Sitzung oder das Entstehen des Kontos. Das Aufräumen nimmt
// eine Sitzung sieben Tage nach ihrem Ablauf weg; 37 Tage nach einer Anmeldung zählte darum wieder das Entstehen. Ein
// Konto, das älter ist als zwei Jahre, bekam den Hinweis immer wieder und wurde etwa vier Monate nach seiner letzten
// Anmeldung gelöscht. Jetzt zählt auch die jüngste «verify.ok»-Zeile des Kontos, die nicht älter ist als das Konto.
test("ruhende konten: die letzte anmeldung steht in der kette und zählt, auch wenn ihre sitzung schon aufgeräumt ist", async () => {
  const { dormantSweep, lastActivity } = await import("../maintenance.mjs");
  const { db } = open(":memory:");
  const DAY = 86400e3, T0 = Date.parse("2026-12-27T08:00:00.000Z"), iso = (d) => new Date(T0 + d * DAY).toISOString();
  let n = 0;
  const signIn = (id, day, usedUntil = day) => {      // was eine Anmeldung hinterlässt: die Zeile in der Kette und eine Sitzung für 30 Tage
    db.prepare("INSERT INTO audit(prev,hash,t,kind,actor_id,resource,text) VALUES ('',?,?,?,?,?,?)").run("h" + (++n), iso(day), "verify.ok", id, "actor:" + id, "email confirmed");
    db.prepare("INSERT INTO actor_tokens(actor_id, token_hash, created, expires, last_used) VALUES (?,?,?,?,?)").run(id, "t" + n, iso(day), iso(day + 30), iso(usedUntil));
  };
  const sent = [], erased = [];
  const sweep = (day) => dormantSweep(db, new Date(T0 + day * DAY), a => { sent.push(a.email); return Promise.resolve({ ok: true }); }, a => { erased.push(a.email); db.prepare("UPDATE actors SET email = NULL WHERE id = ?").run(a.id); });
  const NOTHING = { noticed: 0, erased: 0, cleared: 0 };
  // Ein Konto, 25 Monate alt, angemeldet vor 45 Tagen; die Sitzung ist abgelaufen und aufgeräumt.
  const active = Number(db.prepare("INSERT INTO actors(kind,email,name,created,confirmed) VALUES ('email','aktiv@x.ch','A',?,?)").run(iso(-760), iso(-760)).lastInsertRowid);
  signIn(active, -45);
  assert.equal(purge(db, new Date(T0)).tokens, 1); assert.equal(db.prepare("SELECT COUNT(*) n FROM actor_tokens").get().n, 0);
  assert.equal(lastActivity(db, active), T0 - 45 * DAY, "die letzte Regung ist nicht die Anmeldung vor 45 Tagen");
  assert.deepEqual(await sweep(0), NOTHING); assert.deepEqual(sent, []);
  // Sie meldet sich an Tag 10 an, benutzt die Plattform bis Tag 40 und macht dann Pause; an Tag 48 ist die Sitzung aufgeräumt.
  signIn(active, 10, 40); purge(db, new Date(T0 + 48 * DAY));
  for (const day of [48, 141, 400, 739]) assert.deepEqual(await sweep(day), NOTHING, "Tag " + day);
  assert.deepEqual([sent, erased], [[], []]);
  // Der Hinweis kommt 24 Monate nach der letzten Anmeldung, die Löschung 92 Tage danach: nicht früher.
  assert.deepEqual(await sweep(741), { noticed: 1, erased: 0, cleared: 0 }); assert.deepEqual(sent, ["aktiv@x.ch"]);
  assert.deepEqual(await sweep(832), NOTHING); assert.deepEqual(erased, []);
  assert.deepEqual(await sweep(833.1), { noticed: 0, erased: 1, cleared: 0 }); assert.deepEqual(erased, ["aktiv@x.ch"]);
  // Eine Zeile, die älter ist als das Konto, gehört einem früheren Konto mit derselben Nummer und zählt nicht.
  const heir = Number(db.prepare("INSERT INTO actors(kind,email,name,created,confirmed) VALUES ('email','erbe@x.ch','E',?,?)").run(iso(900), iso(900)).lastInsertRowid);
  db.prepare("INSERT INTO audit(prev,hash,t,kind,actor_id,resource,text) VALUES ('','alt',?,?,?,?,?)").run(iso(100), "verify.ok", heir, "actor:" + heir, "email confirmed");
  assert.equal(lastActivity(db, heir), T0 + 900 * DAY);
  db.close();
});

test("ruhende konten: die kette wird je durchgang einmal gelesen, nicht einmal je konto", async () => {
  const { dormantSweep } = await import("../maintenance.mjs");
  const { db } = open(":memory:");
  db.exec("BEGIN");
  const line = db.prepare("INSERT INTO audit(prev,hash,t,kind,actor_id,resource,text) VALUES ('',?,?,'spam.honeypot',NULL,NULL,'x')");
  for (let i = 0; i < 120000; i++) line.run("h" + i, "2026-10-01T00:00:00.000Z");
  const ins = db.prepare("INSERT INTO actors(kind,email,name,created,confirmed) VALUES ('email',?,?,?,?)");
  for (let i = 0; i < 1500; i++) ins.run(`k${i}@x.ch`, "K", "2026-11-01T00:00:00.000Z", "2026-11-01T00:00:00.000Z");
  db.exec("COMMIT");
  const t0 = process.hrtime.bigint(); const out = await dormantSweep(db, new Date("2026-12-27T08:00:00.000Z")); const ms = Number(process.hrtime.bigint() - t0) / 1e6;
  assert.deepEqual(out, { noticed: 0, erased: 0, cleared: 0 });
  assert.ok(ms < 1500, `ein Durchgang über 1500 Konten bei 120 000 Kettenzeilen dauerte ${Math.round(ms)} ms`);
  db.close();
});
