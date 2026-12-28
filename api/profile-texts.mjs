// profile-texts.mjs — die drei Texte eines Profils, die es je Sprache gibt (030, 2026-12-28; Eigentümer: «make the profile
// able to include multiple languages»): die eine Zeile (about), der Ort (place) und die Biographie (bio). Alles andere am
// Profil gibt es einmal.
//
// Die Hauptfassung steht wie immer in actors, ihre Sprache in actors.text_lang; NULL heisst, die Person hat sie nie gesagt.
// Jede weitere Fassung ist eine Zeile in actor_texts. Drei Regeln gelten überall:
// - Geraten wird nichts. Solange niemand gesagt hat, in welcher Sprache die Hauptfassung ist, gibt es keine zweite daneben:
//   die Seite könnte sonst nicht sagen, welche welche ist.
// - Eine Fassung ohne Text gibt es nicht. Wer sie leert, nimmt sie weg; ist es die Hauptfassung, rückt die älteste andere nach.
// - Gewählt wird je Text: gibt es ihn in der verlangten Sprache, gilt der, sonst der der Hauptfassung (textIn, und auf den
//   Seiten I18N.textIn). Eine Übersetzung macht hier niemand, auch keine Maschine.
import { LANG_CODES } from "./languages.mjs";

export const TEXTS = Object.freeze({ about: 280, place: 120, bio: 4000 });   // was es je Sprache gibt, und wie lang es sein darf
export const MAX_VERSIONS = 5;                                               // mit der Hauptfassung
const KEYS = Object.keys(TEXTS);

function err(status, message) { const e = new Error(message); e.status = status; return e; }
const plain = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const text = (v, max) => String(v == null ? "" : v).trim().slice(0, max);     // dieselbe Regel wie str() in server.mjs
const version = (r) => Object.fromEntries(KEYS.map((k) => [k, r[k] || ""]));
const empty = (v) => KEYS.every((k) => !v[k]);

// Eine Sprache aus einer Adresse (?lang=de): ein Code aus der Liste, sonst null, dann gilt die Hauptfassung.
export const askedLang = (v) => (LANG_CODES.has(String(v || "")) ? String(v) : null);

// Alle weiteren Fassungen eines Kontos, die älteste zuerst: { de: { about, place, bio }, … }
const rowsOf = (db, actorId) => db.prepare("SELECT lang, about, place, bio, created, updated FROM actor_texts WHERE actor_id = ? ORDER BY created, rowid").all(Number(actorId));
export const readTexts = (db, actorId) => Object.fromEntries(rowsOf(db, actorId).map((r) => [r.lang, version(r)]));
export const exportTexts = (db, actorId) => rowsOf(db, actorId).map((r) => ({ lang: r.lang, about: r.about || null, place: r.place || null, bio: r.bio || null, created: r.created, updated: r.updated }));

// Dasselbe für die öffentliche Seite: ohne Biographie, wenn ihr Abschnitt aus ist, und ohne eine Fassung, von der dann nichts bliebe.
export function publicTexts(db, actorId, withBio) {
  const out = readTexts(db, actorId);
  for (const [lang, v] of Object.entries(out)) { if (!withBio) v.bio = ""; if (empty(v)) delete out[lang]; }
  return out;
}

// Ein Text in der verlangten Sprache, oder der der Hauptfassung: { text, lang }; lang null: niemand hat gesagt, welche es ist.
// row ist die Zeile aus actors.
export function textIn(db, row, key, lang) {
  if (!KEYS.includes(key)) throw new Error("unknown text");
  const own = lang && lang !== row.text_lang ? db.prepare(`SELECT ${key} AS t FROM actor_texts WHERE actor_id = ? AND lang = ?`).get(row.id, lang) : null;
  return own && own.t ? { text: own.t, lang } : { text: row[key] || "", lang: row.text_lang || null };
}

// Was ein PATCH /api/me an den Texten ändert. Geschrieben wird hier nichts: erst prüfen, dann zählt der Aufruf gegen die
// Stundengrenze, dann schreibt writeTexts alles in einem Zug.
//   about, place, bio   die Hauptfassung, wie immer; mehr kennt eine Seite von früher nicht, und mehr ändert sie nicht
//   text_lang           die Sprache der Hauptfassung; null oder "" heisst wieder unbekannt
//   text_lang_was       welche Sprache die Hauptfassung nach dem Wissen der Seite hat. Alle vier Felder darüber meinen «die erste», welche das auch ist: hat ein anderes
//                       Gerät inzwischen eine andere dazu gemacht, träfen sie den falschen Text. Dann wird nichts geschrieben (409), und die Seite liest neu.
//   texts               { de: { bio: "…" }, es: null }: je Sprache nur, was sich ändert; null nimmt die Fassung weg. Eine Sprache
//                       meint die Fassung, die sie trägt, auch die Hauptfassung. Eine Seite, die offen war, während ein anderes
//                       Gerät eine andere Fassung zur ersten gemacht hat, schreibt so trotzdem in die richtige.
// Reihenfolge: erst was weggeht, dann die Sprache der Hauptfassung, dann die Texte. So geht in einem Aufruf «die deutsche
// Fassung weg, und was bisher Englisch hiess, ist Deutsch».
// Gibt null zurück, wenn der Aufruf nichts davon enthält, sonst { main, others, changed, named }. changed ist für die Kette und
// nennt nie eine Sprache: die Kette vergisst nichts, und in welchen Sprachen jemand schrieb, soll eine Löschung nicht überdauern.
// named: der Aufruf nennt eine Fassung, auch wenn sich nichts ändert, weil die, die weg soll, schon weg ist.
export function planTexts(db, actorId, body) {
  const given = (k) => body[k] !== undefined;
  if (!given("text_lang") && !given("texts") && !KEYS.some(given)) return null;
  const changed = new Set(), row = db.prepare("SELECT text_lang, about, place, bio FROM actors WHERE id = ?").get(Number(actorId));
  if (given("text_lang_was") && (body.text_lang_was || null) !== (row.text_lang || null)) throw err(409, "another version of your texts comes first by now; read your profile again");
  const main = version(row), others = new Map(rowsOf(db, actorId).map((r) => [r.lang, { ...version(r), created: r.created }]));
  let lang = row.text_lang || null;
  const put = (v, values) => { for (const k of KEYS) if (values[k] !== undefined) { v[k] = text(values[k], TEXTS[k]); changed.add(k); } };

  const sent = given("texts") ? body.texts : {};
  if (!plain(sent)) throw err(400, "texts must be an object");
  for (const [code, v] of Object.entries(sent)) {
    if (!LANG_CODES.has(code)) throw err(400, "texts: unknown language code");
    if (v !== null && !plain(v)) throw err(400, "texts: each language must be an object or null");
    if (v && Object.keys(v).some((k) => !KEYS.includes(k))) throw err(400, "texts: known are " + KEYS.join(", "));
  }
  for (const [code, v] of Object.entries(sent)) if (v === null) {
    if (code === lang) for (const k of KEYS) main[k] = ""; else if (!others.delete(code)) continue;
    changed.add("a language version removed");
  }
  if (given("text_lang")) {
    const to = body.text_lang === null || body.text_lang === "" ? null : body.text_lang;
    if (to !== null && !LANG_CODES.has(to)) throw err(400, "text_lang must be a language code or null");
    if (to !== null && others.has(to)) throw err(400, "you already have a version in this language");
    lang = to; changed.add("language of the texts");
  }
  put(main, body);
  for (const [code, v] of Object.entries(sent)) if (v) {
    if (code !== lang && !others.has(code)) others.set(code, version({}));
    put(code === lang ? main : others.get(code), v);
  }

  for (const [code, v] of others) if (empty(v)) others.delete(code);
  if (empty(main) && others.size) {
    const [first, v] = others.entries().next().value;
    others.delete(first); Object.assign(main, version(v)); lang = first;
  }
  if (others.size && !lang) throw err(400, "say first which language the texts you have are in");
  if (1 + others.size > MAX_VERSIONS) throw err(400, `at most ${MAX_VERSIONS} languages`);
  return { main: { text_lang: lang, ...main }, others, changed: [...changed], named: Object.keys(sent).length > 0 };
}

// Schreibt, was planTexts gerechnet hat. Der Aufrufer hält die Transaktion.
export function writeTexts(db, actorId, plan, now = new Date().toISOString()) {
  const { text_lang, about, place, bio } = plan.main;
  db.prepare("UPDATE actors SET text_lang = ?, about = ?, place = ?, bio = ? WHERE id = ?").run(text_lang, about || null, place || null, bio || null, Number(actorId));
  const was = new Map(rowsOf(db, actorId).map((r) => [r.lang, r]));
  for (const code of was.keys()) if (!plan.others.has(code)) db.prepare("DELETE FROM actor_texts WHERE actor_id = ? AND lang = ?").run(Number(actorId), code);
  for (const [code, v] of plan.others) {
    const w = was.get(code);
    if (!w) db.prepare("INSERT INTO actor_texts(actor_id, lang, about, place, bio, created, updated) VALUES (?,?,?,?,?,?,?)").run(Number(actorId), code, v.about || null, v.place || null, v.bio || null, now, now);
    else if (KEYS.some((k) => (w[k] || "") !== v[k])) db.prepare("UPDATE actor_texts SET about = ?, place = ?, bio = ?, updated = ? WHERE actor_id = ? AND lang = ?").run(v.about || null, v.place || null, v.bio || null, now, Number(actorId), code);
  }
}

// Mit dem Konto geht alles (der Auslöser aus 030 tut es auch, sobald die Adresse geht).
export function eraseTexts(db, actorId) {
  db.prepare("DELETE FROM actor_texts WHERE actor_id = ?").run(Number(actorId));
  db.prepare("UPDATE actors SET text_lang = NULL WHERE id = ?").run(Number(actorId));
}
