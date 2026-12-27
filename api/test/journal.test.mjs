import { test } from "node:test";
import assert from "node:assert/strict";
import { open } from "../db.mjs";
import { addEntry, updateEntry, deleteEntry, listJournal, publicProfile, searchPublic } from "../journal.mjs";
test("journal: eigene einträge, öffentliches profil zeigt nur öffentliche, suche findet öffentliches", () => {
  const { db } = open(":memory:"); const now = new Date().toISOString();
  const a = db.prepare("INSERT INTO actors(kind,email,name,created,confirmed,public_page,org,role) VALUES ('email','j@x.ch','Jana Test',?,?,1,'Schule am See','teacher')").run(now, now).lastInsertRowid;
  const b = db.prepare("INSERT INTO actors(kind,email,created) VALUES ('email','noname@x.ch',?)").run(now).lastInsertRowid;
  const actor = { id: a, kind: "email" };
  assert.throws(() => addEntry(db, actor, "", true), /1 to 2000/);
  const e1 = addEntry(db, actor, "First lesson with the value-system module went well.", true);
  const e2 = addEntry(db, actor, "Private note: rework slide 4.", false);
  assert.equal(listJournal(db, a).length, 2); assert.equal(listJournal(db, a, true).length, 1);
  const p = publicProfile(db, a);
  assert.equal(p.name, "Jana Test"); assert.equal(p.standing, "collector"); assert.equal(p.profile.org, "Schule am See");
  assert.equal(p.journal.length, 1); assert.equal(p.journal[0].id, e1.id); assert.equal(Object.keys(p).includes("email"), false);
  assert.equal(publicProfile(db, b), null);
  // Benannt, aber nie bestätigt (2026-12-27, Audit Fund 1): kein Profil, kein Treffer.
  const c = db.prepare("INSERT INTO actors(kind,email,name,created) VALUES ('email','fremd@x.ch','Jana Fremd',?)").run(now).lastInsertRowid;
  assert.equal(publicProfile(db, c), null); assert.deepEqual(searchPublic(db, "Fremd").people, []);
  // Bestätigt und benannt, aber die Seite nicht eingeschaltet (2026-12-27, Fund 10): ebenso; auch ein öffentlicher Eintrag bleibt dann ungefunden.
  const d = db.prepare("INSERT INTO actors(kind,email,name,created,confirmed) VALUES ('email','leise@x.ch','Jana Leise',?,?)").run(now, now).lastInsertRowid;
  addEntry(db, { id: d, kind: "email" }, "Leiser Eintrag, öffentlich gemeint.", true);
  assert.equal(publicProfile(db, d), null); assert.deepEqual(searchPublic(db, "Leise").people, []); assert.deepEqual(searchPublic(db, "Leiser Eintrag").journal, []);
  updateEntry(db, actor, e2.id, { public: true }); assert.equal(publicProfile(db, a).journal.length, 2);
  assert.throws(() => updateEntry(db, { id: b }, e1.id, { text: "hijack" }), /not found/);
  const s = searchPublic(db, "value-system"); assert.equal(s.journal.length, 1); assert.equal(s.journal[0].href, "/p/" + a + "#j" + e1.id);
  assert.equal(searchPublic(db, "Jana").people.length, 1); assert.equal(searchPublic(db, "J").people.length, 0);
  assert.equal(searchPublic(db, "am See").people[0].line, "teacher · Schule am See");
  deleteEntry(db, actor, e2.id); assert.equal(listJournal(db, a).length, 1);
  assert.throws(() => deleteEntry(db, actor, e2.id), /not found/);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM audit WHERE kind LIKE 'journal.%'").get().n, 5);   // vier von Jana Test, einer von Jana Leise
  db.close();
});
test("journal: ein eintrag ist privat, solange er nicht ausdrücklich öffentlich gesetzt wird; bestehende behalten ihren stand", () => {
  const { db } = open(":memory:"); const now = new Date().toISOString();
  const a = db.prepare("INSERT INTO actors(kind,email,name,created,confirmed,public_page) VALUES ('email','p@x.ch','Pia Test',?,?,1)").run(now, now).lastInsertRowid;
  const actor = { id: a, kind: "email" };
  for (const v of [undefined, false]) assert.equal(addEntry(db, actor, "ohne ausdrückliches ja", v).public, 0, "wert: " + JSON.stringify(v));
  // Alles andere ist weder ja noch nein und wird abgelehnt, statt still privat zu werden (Fund D1).
  const n = listJournal(db, a).length; for (const v of [null, 0, 1, "", "1", "true", "false", "yes", {}, []]) assert.throws(() => addEntry(db, actor, "ohne ausdrückliches ja", v), /^Error: public must be true or false$/, "wert: " + JSON.stringify(v));
  assert.equal(listJournal(db, a).length, n, "abgelehnt heisst: nichts gespeichert");
  assert.equal(addEntry(db, actor, "nur der text").public, 0);
  assert.equal(publicProfile(db, a).journal.length, 0); assert.equal(searchPublic(db, "ausdrückliches").journal.length, 0);
  const pub = addEntry(db, actor, "öffentlich gewollt", true); assert.equal(pub.public, 1); assert.equal(addEntry(db, actor, "auch", true).public, 1);
  assert.equal(publicProfile(db, a).journal.length, 2);
  // Wer nur den Text ändert, ändert die Sichtbarkeit nicht: öffentlich bleibt öffentlich, privat bleibt privat.
  assert.equal(updateEntry(db, actor, pub.id, { text: "öffentlich gewollt, verbessert" }).public, 1);
  const priv = listJournal(db, a).find(e => !e.public); assert.equal(updateEntry(db, actor, priv.id, { text: "weiter privat" }).public, 0);
  // Ein Eintrag von früher, als öffentlich die Voreinstellung war, bleibt, wie er gespeichert ist. Der Test schreibt «public»
  // selbst: die Vorgabe der Spalte wird erst mit einer späteren Fassung privat, und diese Tests laufen dann, beim Weg zurück,
  // auf der neuen Datenbank.
  db.prepare("INSERT INTO journal(actor_id, text, public, created) VALUES (?,?,1,?)").run(a, "von früher", now);
  assert.equal(listJournal(db, a, true).some(e => e.text === "von früher"), true);
  db.close();
});
