// profile-texts.test.mjs — das Profil in mehreren Sprachen (030, 2026-12-28): die eine Zeile, der Ort und die Biographie je
// Sprache. Erst der Datenbankschritt und die Regeln für sich, dann der echte Dienst.
import { test } from "node:test";
import assert from "node:assert/strict";
import { open, migrate } from "../db.mjs";
import { publicProfile, searchPublic } from "../journal.mjs";
import { exportPieces } from "../maintenance.mjs";
import { planTexts, writeTexts, readTexts, textIn, askedLang, MAX_VERSIONS } from "../profile-texts.mjs";
import { savePortfolio } from "../portfolio.mjs";
import { setHold } from "../hold.mjs";
import { oldShape } from "./old-shape.mjs";
import { up } from "./api-stand-in.mjs";

const NOW = "2026-12-01T10:00:00.000Z";
function account(db, fields = {}) {
  const f = { email: "anna@example.org", name: "Anna Meier", confirmed: NOW, public_page: 1, ...fields };
  return Number(db.prepare(`INSERT INTO actors(kind, created, ${Object.keys(f).join(", ")}) VALUES ('email', ?, ${Object.keys(f).map(() => "?").join(", ")})`).run(NOW, ...Object.values(f)).lastInsertRowid);
}
const main = (db, id) => ({ ...db.prepare("SELECT text_lang, about, place, bio FROM actors WHERE id = ?").get(id) });
// Speichern wie der Dienst: prüfen, dann schreiben. Jeder Aufruf eine Sekunde später, damit «die älteste» eindeutig ist.
let clock = Date.parse(NOW);
const save = (db, id, body) => { const plan = planTexts(db, id, body); writeTexts(db, id, plan, new Date(clock += 1000).toISOString()); return plan.changed; };
const refused = (db, id, body, says) => { const before = JSON.stringify([main(db, id), readTexts(db, id)]); assert.throws(() => save(db, id, body), (e) => e.status === 400 && says.test(e.message), JSON.stringify(body)); assert.equal(JSON.stringify([main(db, id), readTexts(db, id)]), before, "eine Absage ändert nichts"); };

test("030: bestehende konten bleiben genau, wie sie sind; ihre sprache ist unbekannt", () => {
  const db = oldShape(29), a = account(db, { about: "Teacher in Bern.", place: "Bern", bio: "First.\n\nSecond.", langs: "de,en", ui_lang: "de" }), b = account(db, { email: "ben@example.org", name: "Ben" });
  const before = db.prepare("SELECT * FROM actors ORDER BY id").all(), was = Object.keys(before[0]); assert.ok(!was.includes("text_lang"));
  assert.ok(migrate(db).applied >= 1); assert.deepEqual(db.prepare(`SELECT ${was.join(", ")} FROM actors ORDER BY id`).all(), before);
  assert.deepEqual([main(db, a).text_lang, main(db, b).text_lang, db.prepare("SELECT COUNT(*) n FROM actor_texts").get().n], [null, null, 0]);
  const p = publicProfile(db, a); assert.deepEqual([p.text_lang, p.texts, p.profile.about, p.profile.place, p.profile.bio], [null, {}, "Teacher in Bern.", "Bern", "First.\n\nSecond."]);
});

test("030: löscht die version davor ein konto, gehen die fassungen und die sprache mit; eine andere adresse ändert daran nichts", () => {
  const { db } = open(":memory:"), a = account(db), b = account(db, { email: "ben@example.org", name: "Ben" });
  for (const id of [a, b]) save(db, id, { text_lang: "en", about: "One line", texts: { de: { about: "Eine Zeile" }, es: { bio: "Hola" } } });
  db.prepare("UPDATE actors SET email = 'neu@example.org' WHERE id = ?").run(a); assert.deepEqual([main(db, a).text_lang, Object.keys(readTexts(db, a))], ["en", ["de", "es"]]);
  // Die Anweisung der Version davor (eraseActor bis 029): sie kennt weder text_lang noch actor_texts.
  db.prepare("UPDATE actors SET email = NULL, name = ?, org_id = NULL, org = NULL, role = NULL, about = NULL, bio = NULL, place = NULL, contact_email = NULL, website = NULL, langs = NULL, ui_lang = NULL, public_page = 0, avatar = NULL, avatar_type = NULL, avatar_updated = NULL WHERE id = ?").run("(erased)", a);
  assert.deepEqual(main(db, a), { text_lang: null, about: null, place: null, bio: null }); assert.deepEqual(readTexts(db, a), {});
  assert.deepEqual([main(db, b).text_lang, Object.keys(readTexts(db, b))], ["en", ["de", "es"]], "das andere Konto behält seine");
  db.prepare("DELETE FROM actors WHERE id = ?").run(b); assert.equal(db.prepare("SELECT COUNT(*) n FROM actor_texts").get().n, 0);
});

test("regeln: eine seite von früher ändert nur die hauptfassung; jede sprache nur, was mitkommt", () => {
  const { db } = open(":memory:"), a = account(db, { about: "Teacher", place: "Bern", bio: "Bio" });
  assert.equal(planTexts(db, a, { name: "Anna", langs: ["de"] }), null, "ein Aufruf ohne Texte ist keiner");
  assert.deepEqual(save(db, a, { text_lang: "en", texts: { de: { about: "Lehrperson", bio: "Biographie" } } }).sort(), ["about", "bio", "language of the texts"]);
  assert.deepEqual(readTexts(db, a), { de: { about: "Lehrperson", place: "", bio: "Biographie" } });
  assert.deepEqual(save(db, a, { about: "Head teacher" }), ["about"]); assert.deepEqual(main(db, a), { text_lang: "en", about: "Head teacher", place: "Bern", bio: "Bio" });
  assert.deepEqual(readTexts(db, a).de, { about: "Lehrperson", place: "", bio: "Biographie" });
  save(db, a, { texts: { de: { place: "Bern (Schweiz)" } } }); assert.deepEqual(readTexts(db, a).de, { about: "Lehrperson", place: "Bern (Schweiz)", bio: "Biographie" });
  // Die Sprache der Hauptfassung meint die Hauptfassung: auch wenn ein anderes Gerät inzwischen eine andere zur ersten gemacht hat.
  save(db, a, { texts: { en: { bio: "New bio" }, de: { bio: "Neue Biographie" } } });
  assert.equal(main(db, a).bio, "New bio"); assert.deepEqual(Object.keys(readTexts(db, a)), ["de"]); assert.equal(readTexts(db, a).de.bio, "Neue Biographie");
  save(db, a, { texts: { en: null } }); assert.deepEqual(main(db, a), { text_lang: "de", about: "Lehrperson", place: "Bern (Schweiz)", bio: "Neue Biographie" });
  save(db, a, { texts: { en: { about: "Back again" } } }); assert.equal(main(db, a).about, "Lehrperson", "der englische Satz steht in der deutschen Fassung"); assert.deepEqual(readTexts(db, a), { en: { about: "Back again", place: "", bio: "" } });
});

test("regeln: wer sagt, welche fassung die erste war, ändert keine andere; ohne diese angabe gilt, was gerade die erste ist, wie bei einer seite von früher", () => {
  const { db } = open(":memory:"), a = account(db, { about: "Teacher" }); assert.deepEqual(save(db, a, { text_lang_was: null, text_lang: "en" }), ["language of the texts"]); save(db, a, { text_lang_was: "en", texts: { de: { about: "Lehrperson" } } });
  save(db, a, { texts: { en: null } }); const stale = (body) => { const was = JSON.stringify([main(db, a), readTexts(db, a)]); assert.throws(() => save(db, a, body), (e) => e.status === 409 && e.message === "another version of your texts comes first by now; read your profile again"); assert.equal(JSON.stringify([main(db, a), readTexts(db, a)]), was); };
  for (const was of ["en", null, "", "xx", 7]) stale({ text_lang_was: was, about: "Overwritten?" }); stale({ text_lang_was: "en", text_lang: "it" }); assert.equal(planTexts(db, a, { text_lang_was: "en" }), null, "allein ändert die Angabe nichts und fragt auch nichts");
  save(db, a, { text_lang_was: "de", about: "Leitung" }); assert.equal(main(db, a).about, "Leitung"); save(db, a, { about: "Von früher" }); assert.equal(main(db, a).about, "Von früher");
});

test("regeln: ohne die sprache der ersten gibt es keine zweite; hat die erste keinen text, wird die zweite zur ersten", () => {
  const { db } = open(":memory:"), a = account(db, { about: "Teacher" }), b = account(db, { email: "ben@example.org" });
  refused(db, a, { texts: { de: { about: "Lehrperson" } } }, /^say first which language/);
  save(db, a, { text_lang: "en", texts: { de: { about: "Lehrperson" } } });
  for (const none of [null, ""]) refused(db, a, { text_lang: none }, /^say first which language/);
  save(db, b, { texts: { de: { place: "Basel" } } }); assert.deepEqual(main(db, b), { text_lang: "de", about: null, place: "Basel", bio: null }); assert.deepEqual(readTexts(db, b), {});
  save(db, b, { text_lang: null }); assert.equal(main(db, b).text_lang, null, "mit nur einer Fassung darf die Sprache wieder unbekannt sein");
});

test("regeln: eine geleerte fassung ist weg; von der ersten geleert rückt die älteste nach; weg und umbenannt geht in einem", () => {
  const { db } = open(":memory:"), a = account(db);
  save(db, a, { text_lang: "en", about: "A" }); save(db, a, { texts: { fr: { about: "F" } } }); save(db, a, { texts: { de: { about: "D", place: "Bern" }, es: { bio: "E" } } });
  assert.deepEqual(Object.keys(readTexts(db, a)), ["fr", "de", "es"]);
  save(db, a, { texts: { es: { bio: "  \n " } } }); assert.deepEqual(Object.keys(readTexts(db, a)), ["fr", "de"], "eine Fassung aus lauter Leerzeichen blieb");
  save(db, a, { about: "" }); assert.deepEqual(main(db, a), { text_lang: "fr", about: "F", place: null, bio: null }); assert.deepEqual(Object.keys(readTexts(db, a)), ["de"]);
  refused(db, a, { text_lang: "de" }, /^you already have a version in this language$/);
  assert.deepEqual(save(db, a, { text_lang: "de", texts: { de: null } }), ["a language version removed", "language of the texts"]); assert.deepEqual([main(db, a).text_lang, main(db, a).about, readTexts(db, a)], ["de", "F", {}]);
  assert.deepEqual(save(db, a, { texts: { es: null } }), [], "wo nichts war, geht nichts weg"); assert.equal(main(db, a).about, "F");
  save(db, a, { texts: { de: null } }); assert.deepEqual(main(db, a), { text_lang: "de", about: null, place: null, bio: null }, "die letzte Fassung lässt sich leeren wie immer");
});

test("regeln: höchstens fünf; länge und rand wie bei der hauptfassung; was keine sprache oder kein text ist, wird abgewiesen", () => {
  const { db } = open(":memory:"), a = account(db), t = { about: " " + "a".repeat(300), place: "p".repeat(130) + " ", bio: "b".repeat(4100) };
  save(db, a, { ...t, text_lang: "en", texts: { de: t, fr: { about: "F" }, es: { about: "E" }, it: { about: "I" } } });
  const cut = { about: "a".repeat(280), place: "p".repeat(120), bio: "b".repeat(4000) };
  assert.deepEqual(main(db, a), { text_lang: "en", ...cut }); assert.deepEqual(readTexts(db, a).de, cut); assert.equal(1 + Object.keys(readTexts(db, a)).length, MAX_VERSIONS);
  refused(db, a, { texts: { rm: { about: "R" } } }, /^at most 5 languages$/);
  save(db, a, { texts: { it: null, rm: { about: "R" } } }); assert.deepEqual(Object.keys(readTexts(db, a)), ["de", "fr", "es", "rm"], "eine weg und eine dazu geht in einem");
  for (const [body, says] of [[{ texts: [] }, /texts must be an object/], [{ texts: null }, /texts must be an object/], [{ texts: "de" }, /texts must be an object/], [{ texts: { deutsch: { about: "x" } } }, /unknown language code/],
    [{ texts: JSON.parse('{"__proto__":{"about":"x"}}') }, /unknown language code/], [{ texts: { de: "x" } }, /object or null/], [{ texts: { de: [] } }, /object or null/], [{ texts: { de: { name: "x" } } }, /known are about, place, bio/],
    [{ text_lang: "xx" }, /text_lang must be/], [{ text_lang: 5 }, /text_lang must be/], [{ text_lang: ["en"] }, /text_lang must be/]]) refused(db, a, body, says);
  assert.deepEqual(["de", "gsw", "DE", "", null, "xx", "de'"].map(askedLang), ["de", "gsw", null, null, null, null, null]);
});

test("gewählt wird je text: die verlangte sprache, sonst die hauptfassung, und immer mit der sprache, in der er steht", () => {
  const { db } = open(":memory:"), a = account(db); save(db, a, { text_lang: "en", about: "Teacher", place: "Berne", texts: { de: { about: "Lehrperson" } } });
  const row = db.prepare("SELECT * FROM actors WHERE id = ?").get(a), pick = (lang) => ["about", "place", "bio"].map((k) => { const x = textIn(db, row, k, lang); return x.text + "/" + x.lang; });
  assert.deepEqual(pick("de"), ["Lehrperson/de", "Berne/en", "/en"]); for (const lang of ["en", "es", null]) assert.deepEqual(pick(lang), ["Teacher/en", "Berne/en", "/en"]);
  assert.throws(() => textIn(db, row, "email", "de"), /unknown text/);
});

test("öffentliche seite und suche: alle fassungen, ohne biographie bei ausgeschaltetem abschnitt, nichts bei zurückgehaltener seite", () => {
  const { db } = open(":memory:"), a = account(db);
  save(db, a, { text_lang: "en", about: "Teacher at the lake", place: "Biel", bio: "English bio", texts: { de: { about: "Lehrperson für Übungen", place: "Bienne/Biel", bio: "Deutsche Biographie" }, es: { bio: "Biografía" } } });
  let p = publicProfile(db, a); assert.equal(p.text_lang, "en"); assert.deepEqual(p.texts, { de: { about: "Lehrperson für Übungen", place: "Bienne/Biel", bio: "Deutsche Biographie" }, es: { about: "", place: "", bio: "Biografía" } });
  for (const q of ["lake", "ubungen", "Lehrperson"]) assert.deepEqual(searchPublic(db, q, { lang: "de" }).people.map((x) => x.name), ["Anna Meier"], q);
  assert.equal(searchPublic(db, "Biografía").people.length, 0, "die Biographie zählt beim Suchen nicht, in keiner Sprache");
  savePortfolio(db, { id: a }, { kind: "organisation", sections: [{ key: "about", on: false }] }); p = publicProfile(db, a);
  assert.equal(p.profile.bio, ""); assert.deepEqual(p.texts, { de: { about: "Lehrperson für Übungen", place: "Bienne/Biel", bio: "" } }, "eine Fassung, von der nichts bleibt, steht nicht da"); assert.ok(!/Biografía|Biographie|English bio/.test(JSON.stringify(p)));
  const line = (lang) => searchPublic(db, "Anna", { lang }).people.map((x) => [x.line, x.line_lang])[0];
  assert.deepEqual([line("de"), line("en"), line("es"), line(null)], [["Bienne/Biel", "de"], ["Biel", "en"], ["Biel", "en"], ["Biel", "en"]]);
  setHold(db, a, "Prüfung"); assert.equal(publicProfile(db, a), null); assert.equal(searchPublic(db, "Übungen").people.length, 0);
});

test("export: jede fassung mit ihrer sprache und ihren zeiten", () => {
  const { db } = open(":memory:"), a = account(db); save(db, a, { text_lang: "en", about: "One", texts: { de: { about: "Eins" } } }); save(db, a, { texts: { de: { bio: "Bio" }, ar: { bio: "نص" } } });
  const x = JSON.parse([...exportPieces(db, { id: a, roles: new Set() })].join("")).actor;
  assert.deepEqual([x.about, x.text_lang, x.texts.map((t) => [t.lang, t.about, t.place, t.bio])], ["One", "en", [["de", "Eins", null, "Bio"], ["ar", null, null, "نص"]]]);
  assert.ok(x.texts[0].updated > x.texts[0].created); assert.equal(x.texts[1].created, x.texts[1].updated);
  // «Zuletzt geändert» meint diese Fassung: eine Änderung an einer anderen, oder derselbe Text noch einmal, lässt ihre Zeit stehen.
  save(db, a, { about: "Two", texts: { ar: { about: "سطر" }, de: { bio: "Bio" } } }); const y = JSON.parse([...exportPieces(db, { id: a, roles: new Set() })].join("")).actor.texts;
  assert.deepEqual(y[0], x.texts[0]); assert.ok(y[1].updated > x.texts[1].updated); assert.equal(y[1].created, x.texts[1].created);
});

test("über den dienst: speichern in einem zug, lesen, team, kette ohne sprache, eine absage ändert nichts, löschen lässt nichts zurück", async () => {
  const s = await up({ prepare: (db, { account: add }) => ({ anna: add("anna@example.org", "Anna Meier", { page: 1 }), ben: add("ben@example.org", "Ben"), olga: add("olga@example.org", "Olga", { role: "owner" }) }) });
  try {
    const { anna, ben, olga, call } = s, me = async (x = anna) => (await call("GET", "/api/me", undefined, x.token)).j;
    let j = await me(); assert.deepEqual([j.text_lang, j.texts], [null, {}]);
    let r = await call("PATCH", "/api/me", { about: "Teacher", texts: { de: { about: "Lehrperson" } }, name: "Neuer Name" }, anna.token);
    assert.deepEqual([r.s, r.j.error, r.say.key], [400, "say first which language the texts you have are in", "msg.texts.unknown"]); j = await me(); assert.deepEqual([j.name, j.profile.about, j.texts], ["Anna Meier", "", {}], "ein Teil der abgewiesenen Eingabe ist gespeichert");
    r = await call("PATCH", "/api/me", { about: "Teacher", place: "Bern", text_lang: "en", texts: { de: { about: "Lehrperson", bio: "Deutsch" }, ar: { about: "معلمة" } } }, anna.token);
    assert.equal(r.s, 200); assert.deepEqual([r.j.profile.about, r.j.text_lang, r.j.texts], ["Teacher", "en", { de: { about: "Lehrperson", place: "", bio: "Deutsch" }, ar: { about: "معلمة", place: "", bio: "" } }]);
    j = await me(); assert.deepEqual([j.text_lang, j.texts], [r.j.text_lang, r.j.texts]); assert.deepEqual((await me(ben)).texts, {});
    r = await call("PATCH", "/api/me", { about: "Head teacher" }, anna.token); assert.deepEqual([r.s, r.j.profile.about, Object.keys(r.j.texts)], [200, "Head teacher", ["de", "ar"]]);
    // Was schon weg ist, ist erledigt (zwei Tabs): keine Absage, keine Zeile. Wer nichts nennt, bekommt die Absage wie immer.
    const rows = s.lines().length; r = await call("PATCH", "/api/me", { texts: { fr: null } }, anna.token); assert.deepEqual([r.s, r.j.profile.about, Object.keys(r.j.texts), s.lines().length], [200, "Head teacher", ["de", "ar"], rows]);
    for (const none of [{}, { texts: {} }, { nothing: 1 }]) assert.equal((await call("PATCH", "/api/me", none, anna.token)).j.error, "nothing to change");
    r = await call("GET", "/api/profiles/" + anna.id); assert.deepEqual([r.s, r.j.profile.text_lang, Object.keys(r.j.profile.texts)], [200, "en", ["de", "ar"]]);
    const row = async (q) => { const x = (await call("GET", "/api/actors" + q, undefined, olga.token)).j.items.find((i) => i.id === anna.id); return [x.profile.about, x.about_lang]; };
    assert.deepEqual([await row(""), await row("?lang=de"), await row("?lang=es"), await row("?lang=%27")], [["Head teacher", "en"], ["Lehrperson", "de"], ["Head teacher", "en"], ["Head teacher", "en"]]);
    assert.equal((await call("GET", "/api/search?lang=de&q=" + encodeURIComponent("lehrperson"))).j.people.length, 1);
    const said = s.lines().filter((l) => l.kind === "profile.update").map((l) => l.text);
    assert.deepEqual(said.map((x) => x.replace("profile fields set: ", "").split(", ").sort()), [["about", "bio", "language of the texts", "place"], ["about"]], "die Kette nennt eine Sprache oder einen Text");
    r = await call("DELETE", "/api/me", { account: "anna@example.org" }, anna.token); assert.equal(r.s, 200, r.j.error);
    assert.deepEqual(s.read((db) => [db.prepare("SELECT COUNT(*) n FROM actor_texts").get().n, main(db, anna.id)]), [0, { text_lang: null, about: null, place: null, bio: null }]);
  } finally { await s.down(); s.clean(); }
});
