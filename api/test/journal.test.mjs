import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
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
// 2026-12-28 (fünfter Leser): LIKE übergeht bei SQLite Gross und klein nur von A bis Z, und das Suchfenster schickt den Suchtext klein:
// «übungen» fand «Übungen» nicht, «zurich» fand Zürich nicht. Beide Seiten gehen jetzt durch plain(), dieselbe Regel wie im Fenster.
test("suche: gross und klein und akzente zählen nicht, bei personen, einträgen und modulen; privates bleibt unauffindbar", () => {
  const { db } = open(":memory:"), now = new Date().toISOString();
  const person = (email, name, page) => Number(db.prepare("INSERT INTO actors(kind,email,name,created,confirmed,public_page,org,about) VALUES ('email',?,?,?,?,?,'Schule Zürich','Ich unterrichte Français.')").run(email, name, now, now, page).lastInsertRowid);
  const shown = person("o@x.ch", "Özlem Ünal", 1), hidden = person("z@x.ch", "Özlem Ünal", 0), entry = (id, text, open) => addEntry(db, { id, kind: "email" }, text, open).id;
  const mine = entry(shown, "Übungen zum Bruchrechnen, eine Idee aus Genève.", true); entry(shown, "Übung nur für mich.", false); entry(hidden, "Übungen auf einer Seite, die aus ist.", true);
  db.prepare("INSERT INTO contributions(kind,status,actor_id,title,area,summary,created,confirmed,published,attribution,slug) VALUES ('module','published',?,'Rätsel im Freien','nature-based','Für die École in der Nähe.',?,?,?,'keep','raetsel')").run(shown, now, now, now);
  const people = (q) => searchPublic(db, q).people.map((x) => x.id), journal = (q) => searchPublic(db, q).journal.map((x) => x.id), modules = (q) => searchPublic(db, q).modules.map((x) => x.href);
  for (const q of ["özlem", "Özlem", "ÖZLEM", "ozlem", "ünal", "zürich", "zurich", "français", "FRANCAIS"]) assert.deepEqual(people(q), [shown], q);
  for (const q of ["übungen", "Übungen", "ubungen", "übung", "genève", "geneve"]) assert.deepEqual(journal(q), [mine], q);   // «übung» fände auch den privaten und den auf der Seite, die aus ist
  for (const q of ["rätsel", "Rätsel", "ratsel", "école", "ecole", "nähe"]) assert.deepEqual(modules(q), ["/modules/raetsel"], q);
  for (const q of ["nur für mich", "nur fur mich", "die aus ist"]) assert.deepEqual(journal(q), [], q);
  for (const q of ["%%", "__", "_zlem", "z%m"]) assert.deepEqual([people(q), journal(q), modules(q)], [[], [], []], "«" + q + "» steht für sich selbst, nicht für irgendein Zeichen");
  // Dieselbe Regel wie im Fenster, Zeichen für Zeichen.
  const read = (rel, rx) => rx.exec(readFileSync(new URL("../../" + rel, import.meta.url), "utf8"))[1], rule = read("api/db.mjs", /export const plain = \(x\) => ([^;]+);/);
  assert.equal(rule, read("assets/search.js", /function plain\(x\) \{ return ([^;]+); \}/)); db.close();
});
