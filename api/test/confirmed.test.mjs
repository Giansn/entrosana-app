// confirmed.test.mjs — ein Konto entsteht und bekommt seinen Namen erst, wenn die Adresse bestätigt ist
// (Audit 2026-12-27, Fund 1). Vorher legte schon der Vorschlag ohne Konto (POST /api/contributions, offen für
// alle) eine Zeile in actors mit dem eingetippten Namen an oder benannte ein bestehendes Konto ohne Namen, und
// ein öffentliches Profil hatte, wer Adresse und Namen trug:
//   a) ein Fremder legte unter einer fremden Adresse eine öffentliche, auffindbare Seite mit einem Namen seiner Wahl an;
//   b) ein bestehendes Konto ohne Namen bekam so einen Namen und war damit samt Biographie öffentlich;
//   c) der Vorschlag blieb am Konto hängen, und die nächste gewöhnliche Anmeldung bestätigte ihn.
// Jetzt: actors.confirmed (025) hält die erste Bestätigung fest; Profil, Suche und Einladung verlangen sie; der Name
// aus einem Formular reist mit dem Verweis und gilt erst bei der ersten Bestätigung; ein Verweis zu einem Vorschlag
// bestätigt nur diesen.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync, readFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { open, migrate } from "../db.mjs";
import { issueToken } from "../auth.mjs";
import { oldShape } from "./old-shape.mjs";
import { quiet, ended, freePort } from "./api-stand-in.mjs";

const SERVER = join(dirname(fileURLToPath(import.meta.url)), "..", "server.mjs");

test("migration 025: confirmed steht für konten, die sich je bestätigt haben, und für niemanden sonst", () => {
  const db = oldShape(24);
  const add = (kind, email, name, created) => Number(db.prepare("INSERT INTO actors(kind,email,name,created) VALUES (?,?,?,?)").run(kind, email, name, created).lastInsertRowid);
  let n = 0; const chain = (t, kind, actorId, resource) => db.prepare("INSERT INTO audit(prev,hash,t,kind,actor_id,resource,text) VALUES ('',?,?,?,?,?,'x')").run("h" + (++n), t, kind, actorId, resource);
  const anna = add("email", "anna@example.org", "Anna", "2026-09-10T08:00:00.000Z");         // zweimal über einen Verweis bestätigt
  chain("2026-09-10T08:05:00.000Z", "verify.ok", anna, "actor:" + anna); chain("2026-11-01T09:00:00.000Z", "verify.ok", anna, "actor:" + anna);
  const bea = add("email", "bea@example.org", null, "2026-09-11T08:00:00.000Z");              // nur eine Zugangsmarke, Kette schweigt
  db.prepare("INSERT INTO actor_tokens(actor_id, token_hash, created, expires) VALUES (?,?,?,?)").run(bea, "t1", "2026-09-11T08:10:00.000Z", "2026-10-11T08:10:00.000Z");
  const cli = add("email", "cli@example.org", "Carl", "2026-09-12T08:00:00.000Z");            // Marke auf der Maschine ausgegeben, längst abgelaufen und geräumt
  chain("2026-09-12T08:20:00.000Z", "token.cli", null, "actor:" + cli);
  const fake = add("email", "opfer@example.org", "Name von einem Fremden", "2026-12-20T08:00:00.000Z");   // nur ein Vorschlag ohne Konto
  db.prepare("INSERT INTO contributions(kind,status,actor_id,title,area,summary,created) VALUES ('module','received',?,'t','other','s','2026-12-20T08:00:00.000Z')").run(fake);
  const granted = add("email", "team@example.org", null, "2026-09-13T08:00:00.000Z");         // Rolle vergeben, nie angemeldet
  db.prepare("INSERT INTO roles(actor_id, role, granted) VALUES (?, 'reviewer', '2026-09-13T08:00:00.000Z')").run(granted);
  const service = add("service", null, "probe", "2026-09-08T08:00:00.000Z");
  db.prepare("INSERT INTO verifications(email, token_hash, created, expires) VALUES ('anna@example.org','vh','2026-12-27T08:00:00.000Z','2026-12-27T08:20:00.000Z')").run();

  assert.ok(migrate(db).applied >= 1);
  const confirmed = (id) => db.prepare("SELECT confirmed FROM actors WHERE id = ?").get(id).confirmed;
  assert.equal(confirmed(anna), "2026-09-10T08:05:00.000Z");                                  // die erste Bestätigung
  assert.equal(confirmed(bea), "2026-09-11T08:10:00.000Z");
  assert.equal(confirmed(cli), "2026-09-12T08:20:00.000Z");
  assert.equal(confirmed(fake), null); assert.equal(confirmed(granted), null); assert.equal(confirmed(service), null);
  // Der Name, den ein Fremder der nie bestätigten Zeile gegeben hat, ist weg; die Namen der Konten bleiben.
  assert.deepEqual(db.prepare("SELECT name FROM actors ORDER BY id").all().map(r => r.name), ["Anna", null, "Carl", null, null, "probe"]);
  assert.ok(db.prepare("PRAGMA table_info(verifications)").all().some(c => c.name === "contribution_id"));
  assert.equal(db.prepare("SELECT contribution_id FROM verifications").get().contribution_id, null);
  db.close();
});

// Zweite Runde (B1): Nummern von Konten werden wiederverwendet (SQLite vergibt die höchste Nummer neu, wenn ihr Konto
// gelöscht ist), und die Kette vergisst nichts. Eine Zeile «verify.ok» eines früheren Kontos mit derselben Nummer galt
// darum als Bestätigung des späteren: auf der echten Datenbank tragen zwei Konten Zeilen, die älter sind als sie selbst.
// Es zählen nur Zeilen ab dem Tag, an dem das Konto entstand.
test("migration 025: eine bestätigung in der kette zählt nur, wenn sie nicht älter ist als das konto", () => {
  const db = oldShape(24);
  const add = (email, name, created) => Number(db.prepare("INSERT INTO actors(kind,email,name,created) VALUES ('email',?,?,?)").run(email, name, created).lastInsertRowid);
  let n = 0; const chain = (t, kind, actorId, resource) => db.prepare("INSERT INTO audit(prev,hash,t,kind,actor_id,resource,text) VALUES ('',?,?,?,?,?,'x')").run("r" + (++n), t, kind, actorId, resource);
  const first = add("frueher@example.org", "Früher", "2026-09-10T08:00:00.000Z");
  chain("2026-09-10T08:05:00.000Z", "verify.ok", first, "actor:" + first); chain("2026-09-10T08:06:00.000Z", "token.cli", null, "actor:" + first);
  db.prepare("DELETE FROM actors WHERE id = ?").run(first);                                    // das Konto geht, seine Zeilen bleiben
  const heir = add("opfer@example.org", "Name von einem Fremden", "2026-12-20T08:00:00.000Z"); // ein Platzhalter erbt die Nummer
  assert.equal(heir, first, "die Nummer wurde nicht wiederverwendet: der Test prüft nichts");
  db.prepare("INSERT INTO contributions(kind,status,actor_id,title,area,summary,created) VALUES ('module','received',?,'t','other','s','2026-12-20T08:00:00.000Z')").run(heir);
  const own = add("eigene@example.org", "Eigene Zeile", "2026-12-21T08:00:00.000Z");            // ein Konto mit seiner eigenen Zeile, im selben Augenblick entstanden
  chain("2026-12-21T08:00:00.000Z", "verify.ok", own, "actor:" + own);
  assert.ok(migrate(db).applied >= 1);
  const row = (id) => ({ ...db.prepare("SELECT name, confirmed FROM actors WHERE id = ?").get(id) });
  assert.deepEqual(row(heir), { name: null, confirmed: null });                                // nicht bestätigt, und der fremde Name ist fort
  assert.deepEqual(row(own), { name: "Eigene Zeile", confirmed: "2026-12-21T08:00:00.000Z" });
  db.close();
});

async function up(seed) {
  const dir = mkdtempSync(join(tmpdir(), "entrosana-confirmed-"));
  const { db } = open(join(dir, "hub.sqlite")); const seeded = seed ? seed(db) : {}; db.close();
  const stub = join(dir, "mail-stub.py"), out = join(dir, "mails.jsonl");
  writeFileSync(stub, 'import os, sys\nwith open(os.environ["MAIL_OUT"], "a", encoding="utf-8") as f:\n    f.write(sys.stdin.read().replace("\\n", " ") + "\\n")\n');
  const port = await freePort(), base = `http://127.0.0.1:${port}`;   // ein freier Port vom System, kein gewürfelter (vierte Runde)
  const child = spawn(process.execPath, [SERVER], { stdio: "ignore", env: { ...process.env, HOME: dir, PORT: String(port), DB_PATH: join(dir, "hub.sqlite"), LOG: join(dir, "api.log"),
    MAIL_SEND: stub, MAIL_OUT: out, INBOX: "inbox@example.org" } });
  for (let i = 0; ; i++) { try { await fetch(base + "/api/healthz"); break; } catch { if (i > 600) { child.kill(); throw new Error("server did not start"); } await new Promise(r => setTimeout(r, 50)); } }
  let ip = 0;
  const call = async (method, path, body, token) => {
    const h = { "CF-Connecting-IP": `203.0.113.${++ip}` }; if (body !== undefined) h["Content-Type"] = "application/json"; if (token) h.Authorization = "Bearer " + token;
    const r = await fetch(base + path, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) });
    return { s: r.status, j: await r.json().catch(() => ({})) };
  };
  const mails = () => existsSync(out) ? readFileSync(out, "utf8").split("\n").filter(Boolean).map(l => JSON.parse(l)) : [];
  const settle = () => quiet(base, dir);                                                      // Mails, die der Dienst nebenher verschickt: bis keine mehr unterwegs ist (vorher 250 ms)
  const link = (to, n = -1) => /verify=([A-Za-z0-9_-]{20,})/.exec(mails().filter(m => m.to === to && /verify=/.test(m.text)).at(n).text)[1];
  const down = async () => { child.kill(); await ended(child); };
  const reopen = () => open(join(dir, "hub.sqlite")).db;
  const clean = () => rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  return { call, mails, settle, link, down, reopen, clean, seeded };
}
// age_ok: seit der dritten Runde (E13) verlangt ein Vorschlag ohne Sitzung die Bestätigung des Alters.
const proposal = (email, name, title = "A module") => ({ email, name, title, area: "social", summary: "What it does, in enough words to pass the gate later.", age_ok: true });
const NOW = new Date().toISOString();

test("vorschlag ohne konto: keine seite, kein name, kein treffer in der suche, bis der verweis geöffnet wird", async () => {
  const s = await up();
  try {
    let r = await s.call("POST", "/api/contributions", proposal("opfer@schule.example", "Dr. Erika Muster (victim)"));
    assert.equal(r.s, 202); assert.equal(r.j.status, "received");
    assert.equal((await s.call("GET", "/api/profiles/2")).s, 404);                            // Akteur 1 ist der Dienst
    assert.equal((await s.call("GET", "/api/profiles/slug/dr_erika_muster_victim")).s, 404);
    assert.deepEqual((await s.call("GET", "/api/search?q=Erika")).j.people, []);
    // Zwei Vorschläge derselben Adresse: jeder Verweis bestätigt nur seinen eigenen.
    r = await s.call("POST", "/api/contributions", proposal("bob@example.org", "Bob Erst", "First"));
    r = await s.call("POST", "/api/contributions", proposal("bob@example.org", "Bob Zweit", "Second"));
    const second = r.j.id, toFirst = s.link("bob@example.org", -2), toSecond = s.link("bob@example.org", -1);
    r = await s.call("GET", "/api/verify?token=" + toSecond);
    assert.equal(r.s, 200); assert.equal(r.j.confirmed, 1); assert.deepEqual(r.j.proposal, { id: second, title: "Second" });
    await s.settle();
    assert.equal(s.mails().filter(m => m.to === "inbox@example.org").length, 1);
    // Nachsehen geht nur angemeldet (seit 026 meldet ein Bestätigungsverweis kein Gerät an): der Name aus dem Formular des
    // bestätigten Vorschlags ist der Name des Kontos geworden, und nur dieser Vorschlag ist bestätigt.
    const signIn = async () => { await s.call("POST", "/api/verify/request", { email: "bob@example.org", purpose: "login", age_ok: true }); return (await s.call("GET", "/api/verify?token=" + s.link("bob@example.org"))).j; };
    let me = await signIn();
    assert.equal(me.actor.name, "Bob Zweit");
    const mine = async () => (await s.call("GET", "/api/contributions", undefined, me.token)).j.items.map(c => [c.title, c.status]).sort();
    assert.deepEqual(await mine(), [["First", "received"], ["Second", "confirmed"]]);
    // Bestätigt und benannt: eine öffentliche Seite gibt es trotzdem erst, wenn er sie einschaltet (027).
    assert.equal((await s.call("GET", "/api/profiles/" + me.actor.id)).s, 404);
    await s.call("PATCH", "/api/me", { public_page: true }, me.token);
    assert.equal((await s.call("GET", "/api/profiles/" + me.actor.id)).j.profile.name, "Bob Zweit");
    // Der Verweis zum ersten, später geöffnet: bestätigt den ersten und ändert den Namen nicht mehr.
    r = await s.call("GET", "/api/verify?token=" + toFirst);
    assert.equal(r.j.confirmed, 1); assert.equal(r.j.proposal.title, "First");
    assert.deepEqual(await mine(), [["First", "confirmed"], ["Second", "confirmed"]]);
    assert.equal((await s.call("GET", "/api/me", undefined, me.token)).j.name, "Bob Zweit");
    // «Neues Gerät» meldet nur eine Anmeldung an einem Konto, das es schon gab: die erste oben nicht, eine zweite schon.
    await s.settle();
    const notices = () => s.mails().filter(m => m.to === "bob@example.org" && /new device signed in/.test(m.subject)).length;
    assert.equal(notices(), 1, "die erste Anmeldung nach der Bestätigung meldet sich als neues Gerät");
    me = await signIn(); await s.settle();
    assert.equal(notices(), 2);
  } finally { await s.down(); }
  const db = s.reopen();
  const row = db.prepare("SELECT name, confirmed FROM actors WHERE email = 'opfer@schule.example'").get();
  assert.deepEqual({ ...row }, { name: null, confirmed: null });                              // ein Platzhalter für den offenen Vorschlag, mehr nicht
  assert.ok(db.prepare("SELECT confirmed FROM actors WHERE email = 'bob@example.org'").get().confirmed);
  db.close(); s.clean();
});

test("bestehendes konto: ein fremder vorschlag benennt es nicht, und die eigene anmeldung bestätigt ihn nicht", async () => {
  const s = await up((db) => {
    // Ein bestätigtes Konto ohne Namen, mit Angaben, die es für sich behält; dazu ein Konto, dem ein Fremder vor
    // der Korrektur einen Namen gegeben hat (benannt, nie bestätigt).
    const quiet = Number(db.prepare("INSERT INTO actors(kind,email,created,confirmed,bio,place) VALUES ('email','still@schule.example',?,?,'private notes, not meant to be public yet','Basel')").run(NOW, NOW).lastInsertRowid);
    db.prepare("INSERT INTO actors(kind,email,name,created) VALUES ('email','alt@schule.example','Named By Stranger',?)").run(NOW);
    return { quiet, token: issueToken(db, quiet).token };
  });
  try {
    const { quiet, token } = s.seeded;
    assert.equal((await s.call("GET", "/api/profiles/" + quiet)).s, 404);
    let r = await s.call("POST", "/api/contributions", proposal("still@schule.example", "Named By Stranger"));
    assert.equal(r.s, 202);
    assert.equal((await s.call("GET", "/api/me", undefined, token)).j.name, null);            // kein Name von aussen
    assert.equal((await s.call("GET", "/api/profiles/" + quiet)).s, 404);
    // Sie meldet sich an wie immer: der fremde Vorschlag bleibt unbestätigt, das Postfach erfährt nichts.
    await s.call("POST", "/api/verify/request", { email: "still@schule.example", purpose: "login", age_ok: true, name: "Wieder Ein Anderer" });
    r = await s.call("GET", "/api/verify?token=" + s.link("still@schule.example"));
    assert.equal(r.s, 200); assert.equal(r.j.confirmed, 0); assert.equal(r.j.actor.name, null);   // auch der Name aus dem Anmeldeformular gilt nur bei der ersten Bestätigung
    assert.deepEqual((await s.call("GET", "/api/contributions", undefined, r.j.token)).j.items.map(c => c.status), ["received"]);
    await s.settle();
    assert.equal(s.mails().filter(m => m.to === "inbox@example.org").length, 0);
    // Benannt, aber nie bestätigt (ein Rest von früher): keine Seite, kein Treffer, und kein Hindernis für eine Einladung.
    assert.equal((await s.call("GET", "/api/profiles/slug/named_by_stranger")).s, 404);
    assert.deepEqual((await s.call("GET", "/api/search?q=Stranger")).j.people, []);
    await s.call("PATCH", "/api/me", { name: "Stilla Still" }, token);
    assert.equal((await s.call("POST", "/api/me/invites", { email: "alt@schule.example" }, token)).s, 200);
    // Mit eigenem Namen und eingeschalteter Seite ist sie da; wer mit ihrem Konto angemeldet einen Vorschlag schickt, ist sofort bestätigt.
    assert.equal((await s.call("GET", "/api/profiles/" + quiet)).s, 404);
    await s.call("PATCH", "/api/me", { public_page: true }, token);
    assert.equal((await s.call("GET", "/api/profiles/" + quiet)).j.profile.name, "Stilla Still");
    r = await s.call("POST", "/api/contributions", proposal("still@schule.example", "Egal"), token);
    assert.equal(r.j.status, "confirmed");
  } finally { await s.down(); s.clean(); }
});
