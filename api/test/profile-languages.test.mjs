// profile-languages.test.mjs — das Profil in mehreren Sprachen auf den Seiten (030, 2026-12-28): das Formular auf /me (textVersions in assets/me.js), die öffentliche Seite
// (assets/profile.js), die Suche und die Liste des Teams. Das Formular spricht hier mit den echten Regeln (api/profile-texts.mjs) auf einer echten Datenbank: was es schickt,
// wird gespeichert, wie der Dienst es täte, und die Seite liest es wieder. Der Dienst selbst steht in profile-texts.test.mjs; gemessen wurde in Chromium, Firefox und WebKit.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { open } from "../db.mjs";
import { planTexts, writeTexts, readTexts } from "../profile-texts.mjs";
import { removeDir } from "./api-stand-in.mjs";
import { page } from "./page-stand-in.mjs";

const TOKEN = "entrosana-app:token", LATER = new Date(Date.now() + 30 * 86400e3).toISOString(), none = { ok: true, items: [] };
const DE = Object.fromEntries(Object.entries(JSON.parse(readFileSync(new URL("../../assets/i18n/de.json", import.meta.url), "utf8"))).map(([k, v]) => [k, v.text]));
// Die Sprachen, wie die Seite sie bekommt.
const LANGS = JSON.parse(readFileSync(new URL("../../assets/languages.js", import.meta.url), "utf8").match(/__languages\s*=\s*(\[[^]*\]);/)[1]);
const EN = { about: "Head teacher", place: "Biel", bio: "I teach outdoors." }, GERMAN = { about: "Schulleitung", place: "", bio: "Ich unterrichte draussen." };

// Eine neue Fassung schickt nur, was darin steht.
const written = (v) => Object.fromEntries(Object.entries(v).filter(([, x]) => x));

// Das Konto von Anna und eine Seite davon. have: was schon gespeichert ist. sent: was die Seite schickt. device(body): ein anderes Gerät speichert. gate: hält die Antwort auf,
// bis der Test sie freigibt. after: was statt des Kontos kommt, wenn die Seite nach dem Speichern liest.
async function account(t, { have = null, words = null, confirm = () => true } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "entrosana-langs-")), { db } = open(join(dir, "x.sqlite")); t.after(() => { db.close(); removeDir(dir); });
  const id = Number(db.prepare("INSERT INTO actors(kind, created, email, name, confirmed) VALUES ('email', ?, 'anna@example.org', 'Anna Meier', ?)").run("2026-12-01T10:00:00.000Z", "2026-12-01T10:00:00.000Z").lastInsertRowid);
  let clock = Date.parse("2026-12-02T10:00:00.000Z"); const device = (body) => writeTexts(db, id, planTexts(db, id, body), new Date(clock += 1000).toISOString()); if (have) device(have);
  const a = { sent: [], asked: [], gate: null, after: null, device }, rest = { org: "", role: "", contact: "", website: "", langs: [] };
  const me = () => { const r = db.prepare("SELECT text_lang, about, place, bio FROM actors WHERE id = ?").get(id);
    return { id, kind: "email", email: "anna@example.org", name: "Anna Meier", created: "2026-12-01T10:00:00.000Z", roles: [], standing: "contributor", slug: "anna_meier", ui_lang: null, public_page: false, avatar: "x", application: null,
      profile: { ...rest, about: r.about || "", bio: r.bio || "", place: r.place || "" }, text_lang: r.text_lang, texts: readTexts(db, id) }; };
  a.stored = () => { const m = me(); return { lang: m.text_lang, main: { about: m.profile.about, place: m.profile.place, bio: m.profile.bio }, texts: m.texts }; };
  const p = a.p = await page({ script: ["assets/portfolio.js", "assets/me.js"], hosts: ["me"], path: "/me", words, store: { [TOKEN]: JSON.stringify({ token: "tok", expires: LATER, id, name: "Anna Meier", email: "anna@example.org", standing: "contributor" }) },
    globals: { __languages: LANGS, confirm: (x) => { a.asked.push(x); return confirm(); } }, api: {
      "GET /api/me": () => (a.after && a.sent.length ? a.after() : [200, me()]),
      "PATCH /api/me": async (r) => { a.sent.push(r.body); if (a.gate) await a.gate; try { const plan = planTexts(db, id, r.body); if (plan) writeTexts(db, id, plan, new Date(clock += 1000).toISOString()); for (const k in rest) if (k in r.body) rest[k] = r.body[k]; return [200, { ok: true, name: "Anna Meier" }]; } catch (e) { return [e.status, { error: e.message }]; } },
      "DELETE /api/me/avatar": () => [200, { ok: true }], "GET /api/me/services": () => [200, none], "GET /api/me/journal": () => [200, none], "GET /api/me/files": () => [200, { ...none, used: 0, quota: 1, max_file: 1 }], "GET /api/contributions": () => [200, none],
      "GET /api/me/invites": () => [200, none], "GET /api/me/devices": () => [200, none], "GET /api/me/modules": () => [200, none], "GET /api/me/portfolio": () => [200, { ok: true, kind: "person", portfolio_url: "", sections: [], links: [], works: [] }] } });
  assert.deepEqual(p.errors, []);
  const box = () => p.all((n) => n.className === "pft")[0], w = (key, en) => (words ? words[key] : en);
  Object.assign(a, { box, tabs: () => box().querySelectorAll("[role=tab]"), names: () => a.tabs().map((x) => x.textContent), on: () => a.tabs().filter((x) => x.getAttribute("aria-selected") === "true").map((x) => x.textContent).join(),
    sel: () => box().querySelector("select"), says: () => box().querySelectorAll(".help")[0].textContent, about: () => box().querySelectorAll("textarea")[0], bio: () => box().querySelectorAll("textarea")[1], place: () => box().querySelector("input"),
    shows: () => ({ about: a.about().value, place: a.place().value, bio: a.bio().value }), choose: (l) => { const s = a.sel(); assert.ok(s.children.some((o) => o.tag === "option" && o.value === l && !o.disabled), l + " steht nicht zur Wahl"); s.value = l; s.fire("change"); },
    press: (re) => { const b = box().querySelectorAll("button").filter((n) => re.test(n.textContent))[0]; assert.ok(b && !b.hidden, "kein Knopf " + re); b.click(); }, tab: (name) => a.tabs().filter((x) => x.textContent === name)[0].click(),
    save: async () => { box().closest("form").fire("submit"); await p.settle(); }, out: () => box().closest("form").querySelector(".submit__out").textContent, open: () => { let held = false; p.fireWindow("beforeunload", { preventDefault: () => { held = true; } }); return held; },
    add: () => a.press(new RegExp("^" + w("me.texts.add", "Add another language") + "$")), remove: () => a.press(new RegExp("^" + w("me.texts.remove", "Remove this version") + "$")), redraw: async () => { p.withText(/^Remove picture$/, "button")[0].click(); await p.settle(); } });
  return a;
}

test("ein bestehendes konto: ausser der zeile über den drei feldern ist nichts neu, und gespeichert wird wie bisher, bis die sprache gesagt ist", async (t) => {
  const a = await account(t, { have: EN }); assert.deepEqual([a.tabs().length, a.sel().value, a.shows()], [0, "", EN]); assert.equal(a.box().querySelectorAll("[role=tablist]").length + a.box().querySelectorAll("[role=tabpanel]").length, 0);
  assert.equal(a.sel().children[0].textContent, "not said yet"); assert.equal(a.box().querySelectorAll("button").filter((b) => !b.hidden).map((b) => b.textContent).join(), "Add another language"); assert.equal(a.about().getAttribute("lang"), "", "niemand hat die Sprache gesagt, also behauptet die Seite keine");
  a.p.type(a.about(), "Head of school"); await a.save(); assert.deepEqual(a.sent, [{ about: "Head of school" }], "wie eine Seite von früher");
  a.choose("en"); assert.equal(a.open(), true); assert.equal(a.about().getAttribute("lang"), "en"); await a.save(); assert.deepEqual(a.sent[1], { text_lang: "en" }); assert.equal(a.stored().lang, "en"); assert.equal(a.open(), false);
  // Ab jetzt heisst die Fassung nach ihrer Sprache: hat ein anderes Gerät eine andere zur ersten gemacht, trifft der Text trotzdem die richtige.
  a.p.type(a.bio(), "New."); await a.save(); assert.deepEqual(a.sent[2], { texts: { en: { bio: "New." } } }); assert.equal(a.stored().main.bio, "New.");
  a.choose(""); await a.save(); assert.deepEqual(a.sent[3], { text_lang: null }); assert.equal(a.stored().lang, null, "und zurück auf «not said yet»");
});

test("eine zweite sprache: erst die der ersten sagen, dann tippen, wechseln, und ein «Save profile» schickt alles in einem aufruf", async (t) => {
  const a = await account(t, { have: EN }); a.add(); assert.deepEqual([a.tabs().length, a.says(), a.p.focused(), a.sel().getAttribute("aria-invalid")], [0, "First say which language these texts are in.", a.sel(), "true"]);
  a.choose("en"); assert.equal(a.sel().getAttribute("aria-invalid"), null); a.add(); assert.deepEqual([a.names(), a.on(), a.p.focused() === a.sel(), a.shows()], [["English", "New language"], "New language", true, { about: "", place: "", bio: "" }]);
  // Reiter und Fach gehören zusammen, und eine Sprache, die schon eine Fassung hat, steht nicht mehr zur Wahl.
  const pane = a.box().querySelector("[role=tabpanel]"); assert.deepEqual([a.box().querySelector("[role=tablist]").getAttribute("aria-label"), a.tabs()[1].getAttribute("aria-controls"), pane.getAttribute("aria-labelledby")], ["Versions by language", pane.id, a.tabs()[1].id]);
  assert.deepEqual(a.sel().children.filter((o) => o.tag === "option" && o.disabled).map((o) => o.value), ["en"]); a.add(); assert.deepEqual([a.tabs().length, a.says()], [2, "First say which language these texts are in."], "nie mehr als eine ohne Sprache");
  a.choose("de"); assert.deepEqual([a.names(), a.tabs()[1].lang, a.says()], [["English", "Deutsch"], "de", "What you leave empty here is taken from the version «English»."]);
  a.p.type(a.about(), "Schulleitung"); a.tab("English"); assert.deepEqual([a.shows(), a.on(), a.p.focused()], [EN, "English", a.tabs()[0]]); a.p.type(a.about(), "Head of school"); a.tab("Deutsch"); assert.deepEqual(a.shows(), { about: "Schulleitung", place: "", bio: "" }, "das Getippte übersteht den Wechsel");
  a.p.type(a.bio(), "Ich unterrichte draussen."); assert.equal(a.open(), true); await a.save();
  assert.deepEqual(a.sent, [{ text_lang: "en", about: "Head of school", texts: { de: written(GERMAN) } }]); assert.deepEqual(a.stored(), { lang: "en", main: { ...EN, about: "Head of school" }, texts: { de: GERMAN } });
  assert.deepEqual([a.names(), a.on(), a.shows(), a.open()], [["English", "Deutsch"], "Deutsch", GERMAN, false], "neu gezeichnet: der Reiter bleibt offen");
  // Ohne eine Änderung geht nichts mehr hinaus, und eine Änderung an einem Feld schickt dieses Feld.
  await a.save(); assert.equal(a.sent.length, 1); a.p.type(a.place(), " Biel/Bienne "); await a.save(); assert.deepEqual(a.sent[1], { texts: { de: { place: "Biel/Bienne" } } });
});

test("zuerst steht die fassung in der sprache der seite da, sonst die erste; mit den pfeiltasten wechselt sie", async (t) => {
  const have = { ...EN, text_lang: "en", texts: { es: { about: "Directora" }, de: GERMAN } }, key = (a, k, extra = {}) => { let taken = false; a.p.focused().fire("keydown", { key: k, preventDefault() { taken = true; }, ...extra }); return [taken, a.on()]; };
  let a = await account(t, { have }); assert.deepEqual([a.names(), a.on()], [["English", "Español", "Deutsch"], "English"]); a = await account(t, { have, words: DE }); assert.deepEqual([a.on(), a.shows()], ["Deutsch", GERMAN]);
  a = await account(t, { have: { ...EN, text_lang: "en", texts: { es: { about: "Directora" } } }, words: DE }); assert.equal(a.on(), "English"); assert.match(a.says(), /^Wer deine Seite öffnet, sieht die Fassung in der Sprache der Seite, sonst diese\./);
  a = await account(t, { have }); a.tabs()[0].focus(); assert.deepEqual([key(a, "ArrowRight"), key(a, "ArrowRight"), key(a, "ArrowRight"), key(a, "ArrowLeft"), key(a, "Home"), key(a, "End")], [[true, "Español"], [true, "Deutsch"], [true, "English"], [true, "Deutsch"], [true, "English"], [true, "Deutsch"]]);
  assert.deepEqual([key(a, "a"), key(a, "ArrowLeft", { altKey: true })], [[false, "Deutsch"], [false, "Deutsch"]]); assert.deepEqual(a.tabs().map((x) => x.tabIndex), [-1, -1, 0]); assert.equal(a.open(), false, "wechseln ist keine Änderung");
});

test("eine fassung wegnehmen fragt nur, wenn etwas darin steht, und gilt erst mit «Save profile»; geht die erste weg, rückt die nächste nach", async (t) => {
  let yes = false; const have = { ...EN, text_lang: "en", texts: { de: GERMAN, es: { about: "Directora" } } }, a = await account(t, { have, confirm: () => yes });
  a.tab("Deutsch"); a.remove(); assert.deepEqual([a.names().length, a.asked], [3, ["Remove the version «Deutsch»? Its texts are deleted when you save the profile."]]); yes = true; a.remove(); assert.deepEqual([a.names(), a.on(), a.open(), a.stored().texts.de], [["English", "Español"], "English", true, GERMAN]);
  assert.equal(a.p.focused(), a.tabs()[0], "der Fokus steht auf dem Reiter, der jetzt offen ist"); await a.save(); assert.deepEqual(a.sent, [{ texts: { de: null } }]); assert.deepEqual(Object.keys(a.stored().texts), ["es"]);
  a.asked.length = 0; a.add(); a.remove(); assert.deepEqual([a.asked, a.names()], [[], ["English", "Español"]], "leer: keine Frage"); assert.equal(a.open(), false);
  a.tab("English"); a.remove(); assert.deepEqual([a.tabs().length, a.shows().about, a.p.focused()], [0, "Directora", a.sel()]); await a.save(); assert.deepEqual(a.sent[1], { texts: { en: null } }); assert.deepEqual(a.stored(), { lang: "es", main: { about: "Directora", place: "", bio: "" }, texts: {} });
  // Die erste, deren Sprache nie gesagt war, gegen eine neue getauscht: beides in einem Aufruf.
  const b = await account(t, { have: EN }); b.choose("en"); b.add(); b.choose("de"); b.p.type(b.about(), "Neu"); b.tab("English"); b.remove(); await b.save(); assert.deepEqual(b.sent, [{ about: "", place: "", bio: "", texts: { de: { about: "Neu" } } }]);
  assert.deepEqual(b.stored(), { lang: "de", main: { about: "Neu", place: "", bio: "" }, texts: {} });
});

test("eine andere sprache für eine fassung: die alte geht, die neue kommt ganz; auch zwei getauschte", async (t) => {
  const a = await account(t, { have: { ...EN, text_lang: "en", texts: { de: GERMAN } } }); a.tab("Deutsch"); a.choose("gsw"); await a.save(); assert.deepEqual(a.sent, [{ texts: { de: null, gsw: written(GERMAN) } }]); assert.deepEqual(a.stored().texts, { gsw: GERMAN });
  a.choose("fr"); a.tab("English"); a.choose("gsw"); a.tab("Français"); a.choose("en"); await a.save(); assert.deepEqual(a.sent[1], { text_lang: "gsw", texts: { gsw: null, en: written(GERMAN) } }); assert.deepEqual(a.stored(), { lang: "gsw", main: EN, texts: { en: GERMAN } });
});

test("eine geleerte fassung ist nach dem speichern weg, und die seite nennt sie, ohne es einen fehler zu nennen; text ohne sprache geht nicht hinaus", async (t) => {
  const a = await account(t, { have: { ...EN, text_lang: "en", texts: { de: GERMAN } } }); a.tab("Deutsch"); a.p.type(a.about(), ""); a.p.type(a.bio(), "  "); await a.save();
  assert.deepEqual(a.sent, [{ texts: { de: { about: "", bio: "" } } }]); assert.deepEqual([a.stored().texts, a.tabs().length], [{}, 0]); await new Promise((r) => setTimeout(r, 350)); assert.equal(a.out(), "Saved. Without text, and so not kept: Deutsch.");
  // Eine neue ohne Text wird gar nicht erst geschickt; mit Text, aber ohne Sprache, sagt die Seite, was fehlt, und zeigt den Reiter.
  a.add(); a.choose("es"); assert.equal(a.open(), false); a.tab("English"); a.p.type(a.about(), "Head"); await a.save(); assert.deepEqual(a.sent[1], { texts: { en: { about: "Head" } } }); await new Promise((r) => setTimeout(r, 350)); assert.equal(a.out(), "Saved. Without text, and so not kept: Español.");
  a.add(); a.p.type(a.about(), "Ohne Sprache"); a.tab("English"); await a.save(); assert.deepEqual([a.sent.length, a.on(), a.says(), a.p.focused()], [2, "New language", "Say which language these texts are in.", a.sel()]); a.choose("de"); await a.save(); assert.deepEqual(a.sent[2], { texts: { de: { about: "Ohne Sprache" } } });
});

test("höchstens fünf fassungen: danach steht statt des knopfs, wie viele es sein dürfen", async (t) => {
  const a = await account(t, { have: { ...EN, text_lang: "en", texts: { de: GERMAN, es: { about: "a" }, fr: { about: "b" } } } }), full = () => a.box().querySelectorAll(".fine").filter((n) => !n.hidden).map((n) => n.textContent);
  assert.deepEqual(full(), []); a.add(); assert.deepEqual([a.tabs().length, full(), a.box().querySelectorAll("button").filter((b) => /^Add/.test(b.textContent))[0].hidden], [5, ["Up to 5 languages."], true]); a.choose("it"); a.p.type(a.about(), "c"); await a.save(); assert.equal(Object.keys(a.stored().texts).length, 4);
  a.remove(); assert.deepEqual(full(), []);
});

test("neu gezeichnet: das getippte bleibt in jeder fassung; was ein anderes gerät inzwischen gespeichert, dazugelegt oder weggenommen hat, gilt auch hier", async (t) => {
  const a = await account(t, { have: { ...EN, text_lang: "en", texts: { de: GERMAN, es: { about: "Directora" }, fr: { about: "Directrice" } } } });
  a.p.type(a.about(), "Head of school"); a.tab("Deutsch"); a.p.type(a.about(), "Leitung"); a.tab("Français"); a.remove(); a.add(); a.choose("it"); a.p.type(a.about(), "Direttrice");
  a.device({ texts: { en: { bio: "Anew." }, de: { bio: "Neu vom Handy." }, es: null, rm: { about: "Scola" } } }); await a.redraw(); assert.deepEqual(a.names(), ["English", "Deutsch", "Rumantsch grischun", "Italiano"].map((x, i) => (i === 2 ? a.names()[2] : x))); assert.equal(a.on(), "Italiano"); assert.equal(a.open(), true);
  assert.match(a.out(), /^Not saved yet: what you typed here is still only on this page\.$/); a.tab("English"); assert.deepEqual(a.shows(), { about: "Head of school", place: "Biel", bio: "Anew." }); a.tab("Deutsch"); assert.deepEqual(a.shows(), { about: "Leitung", place: "", bio: "Neu vom Handy." });
  await a.save(); assert.deepEqual(a.sent, [{ texts: { fr: null, en: { about: "Head of school" }, de: { about: "Leitung" }, it: { about: "Direttrice" } } }]); assert.deepEqual(a.stored().texts, { de: { about: "Leitung", place: "", bio: "Neu vom Handy." }, rm: { about: "Scola", place: "", bio: "" }, it: { about: "Direttrice", place: "", bio: "" } });
  // Woran hier getippt wurde, kommt wieder, auch wenn ein anderes Gerät die Fassung weggenommen hat; und wurde dort gesagt, in welcher Sprache die erste ist, gilt es hier.
  const b = await account(t, { have: { ...EN, text_lang: "en", texts: { de: GERMAN } } }); b.tab("Deutsch"); b.p.type(b.about(), "Noch da"); b.device({ texts: { de: null } }); await b.redraw(); assert.deepEqual([b.on(), b.shows()], ["Deutsch", { ...GERMAN, about: "Noch da" }]); await b.save(); assert.deepEqual(b.stored().texts, { de: { ...GERMAN, about: "Noch da" } });
  const c = await account(t, { have: EN }); c.p.type(c.about(), "Head"); c.device({ text_lang: "en" }); await c.redraw(); assert.deepEqual([c.sel().value, c.shows().about, c.open()], ["en", "Head", true]); await c.save(); assert.deepEqual(c.sent, [{ texts: { en: { about: "Head" } } }]);
});

test("zwei tabs legen dieselbe sprache an: ein leeres feld des zweiten löscht nicht, was der erste gespeichert hat", async (t) => {
  const a = await account(t, { have: { ...EN, text_lang: "en" } }); a.add(); a.choose("de"); a.p.type(a.about(), "Zwei"); a.device({ texts: { de: { about: "Eins", bio: "Aus dem ersten." } } });
  await a.save(); assert.deepEqual(a.sent, [{ texts: { de: { about: "Zwei" } } }]); assert.deepEqual(a.stored().texts, { de: { about: "Zwei", place: "", bio: "Aus dem ersten." } }); assert.equal(a.shows().bio, "Aus dem ersten.");
});

test("getippt, während gespeichert wird: gespeichert gilt, was beim drücken dastand, der rest bleibt offen, in jeder fassung", async (t) => {
  const a = await account(t, { have: { ...EN, text_lang: "en", texts: { de: GERMAN } } }); let go; a.gate = new Promise((r) => { go = r; });
  a.p.type(a.about(), "Eins"); await a.save(); a.p.type(a.about(), "Eins und zwei"); a.tab("Deutsch"); a.p.type(a.bio(), "Später."); go(); a.gate = null; await a.p.settle();
  assert.deepEqual([a.on(), a.shows().bio, a.open()], ["Deutsch", "Später.", true]); a.tab("English"); assert.equal(a.about().value, "Eins und zwei"); await a.save(); assert.deepEqual(a.sent, [{ texts: { en: { about: "Eins" } } }, { texts: { en: { about: "Eins und zwei" }, de: { bio: "Später." } } }]);
  // Auch wenn sich die Seite nach dem Speichern nicht neu lesen lässt: der alte Text, wieder hingeschrieben, ist eine Änderung.
  const b = await account(t, { have: { ...EN, text_lang: "en", texts: { de: GERMAN } } }); b.after = () => Promise.reject(new Error("offline")); b.tab("Deutsch"); b.p.type(b.about(), "Neu"); await b.save(); assert.equal(b.open(), false); assert.match(b.out(), /^Saved\. /);
  b.p.type(b.about(), GERMAN.about); await b.save(); assert.deepEqual(b.sent[1], { texts: { de: { about: GERMAN.about } } }); b.remove(); await b.save(); assert.deepEqual(b.sent[2], { texts: { de: null } });
});

// Die Felder, die es nur einmal gibt, hält das Formular neben den Fassungen (IN und clean in assets/me.js). Die Lücke fand der zehnte Leser: der Code war richtig, kein Test hätte einen Fehler gemerkt.
test("die felder, die es nur einmal gibt: weitergetippt beim speichern, danach nicht neu lesbar, leerzeichen am ende, nichts geändert", async (t) => {
  const field = (a, name) => { const l = a.p.all((n) => n.tag === "label" && n.textContent.startsWith(name))[0]; assert.ok(l, "kein Feld " + name); return a.p.document.getElementById(l.htmlFor); }, offline = () => Promise.reject(new Error("offline"));
  for (const down of [false, true]) {   // dasselbe Feld und ein anderes, getippt, während gespeichert wird
    const a = await account(t); let go; a.gate = new Promise((r) => { go = r; }); if (down) a.after = offline;
    a.p.type(field(a, "School or organisation"), "Eins"); await a.save(); a.p.type(field(a, "School or organisation"), "Eins und zwei"); a.p.type(field(a, "Role"), "Später"); go(); a.gate = null; await a.p.settle();
    assert.deepEqual([field(a, "School or organisation").value, field(a, "Role").value, a.open()], ["Eins und zwei", "Später", true], down ? "nicht neu lesbar" : "neu gelesen"); await a.save(); assert.deepEqual(a.sent, [{ org: "Eins" }, { org: "Eins und zwei", role: "Später" }]); assert.equal(a.open(), false);
  }
  // Zwei Felder gespeichert, dann ist der Dienst weg: beide gelten. Eines zurückgeschrieben ist eine Änderung und geht allein hinaus.
  const b = await account(t); b.after = offline; b.p.type(field(b, "School or organisation"), "Schule"); b.p.type(field(b, "Role"), "Leitung"); await b.save(); assert.equal(b.open(), false); b.p.type(field(b, "Role"), ""); assert.equal(b.open(), true); await b.save(); assert.deepEqual(b.sent, [{ org: "Schule", role: "Leitung" }, { role: "" }]);
  const c = await account(t); c.after = offline; c.p.type(field(c, "School or organisation"), "Schule "); await c.save(); assert.deepEqual([c.sent, c.open()], [[{ org: "Schule" }], false], "das Leerzeichen am Ende ist nichts Offenes");
  // Ohne Änderung geht nichts hinaus, und die Seite sagt nicht, es sei etwas gespeichert.
  const d = await account(t); d.sent.push("(vorher)"); d.after = offline; await d.save(); assert.deepEqual(d.sent, ["(vorher)"]); assert.match(d.out(), /not reachable right now/); assert.doesNotMatch(d.out(), /Saved\./);
});

test("was der browser selbst in ein feld schreibt, ohne es zu melden, wird auch gespeichert, und beim wechseln geht es nicht verloren", async (t) => {
  const a = await account(t, { have: { ...EN, text_lang: "en", texts: { de: GERMAN } } }); a.place().value = "Biel/Bienne"; a.tab("Deutsch"); a.about().value = "Leitung"; await a.save(); assert.deepEqual(a.sent, [{ texts: { en: { place: "Biel/Bienne" }, de: { about: "Leitung" } } }]);
  // Zeilenenden, wie ein Programm sie über die Schnittstelle speichern kann: ein Feld gibt sie anders zurück, und das ist keine Änderung.
  const b = await account(t, { have: { ...EN, bio: "Eins\r\nzwei", text_lang: "en" } }); b.bio().value = "Eins\nzwei"; await b.save(); assert.deepEqual(b.sent, []);
});

test("eine absage steht unter dem knopf, und nichts davon gilt als gespeichert; «Saved.» steht auch auf der neu gezeichneten seite und auf der ohne anmeldung", async (t) => {
  const a = await account(t, { have: { ...EN, text_lang: "en" } }); a.device({ texts: { de: GERMAN, es: { about: "1" }, fr: { about: "2" }, it: { about: "3" } } }); a.add(); a.choose("rm"); a.p.type(a.about(), "Sechste"); await a.save();
  assert.match(a.out(), /^Not saved: at most 5 languages/); assert.equal(a.open(), true); assert.deepEqual(Object.keys(a.stored().texts).length, 4);
  const b = await account(t, { have: EN }); b.p.type(b.about(), "Neu"); b.box().closest("form").querySelectorAll("button").filter((x) => x.type === "submit")[0].focus(); await b.save(); await new Promise((r) => setTimeout(r, 350)); assert.equal(b.out(), "Saved."); assert.equal(b.p.focused().textContent, "Save profile", "und der Fokus steht auf dem Knopf");
  const c = await account(t, { have: EN }); c.after = () => [401, { error: "no actor" }]; c.p.type(c.about(), "Neu"); await c.save(); assert.match(c.p.text(), /Saved\. Your sign-in on this device has expired\. Ask for a new link\./); assert.equal(c.stored().main.about, "Neu");
});

test("die spalte links auf /me zeigt die texte in der sprache der seite, mit ihrer sprache", async (t) => {
  const have = { ...EN, text_lang: "en", texts: { de: GERMAN } }, side = (a) => a.p.all((n) => n.className === "pf__bio").map((n) => [n.textContent, n.getAttribute("lang"), n.dir]);
  assert.deepEqual(side(await account(t, { have })), [["Head teacher", "en", "auto"], ["I teach outdoors.", "en", "auto"]]); assert.deepEqual(side(await account(t, { have, words: DE })), [["Schulleitung", "de", "auto"], ["Ich unterrichte draussen.", "de", "auto"]]); assert.deepEqual(side(await account(t, { have: EN })).map((x) => x[1]), ["", ""]);
});

// ---------------------------------------------------------------- die öffentliche Seite
const PERSON = { id: 3, name: "Anna Meier", slug: "anna_meier", kind: "person", sections: ["about"], standing: "contributor", since: "2026-12-01", avatar: null, contact: "", files: [], links: [], works: [], modules: [], journal: [], portfolio_url: "",
  profile: { org: "Schule am See", role: "teacher", website: "", langs: [], ...EN }, text_lang: "en", texts: { de: GERMAN, es: { about: "", place: "Bienne", bio: "Enseño al aire libre." } } };
async function shown(over = {}, words = null) {
  const p = await page({ script: "assets/profile.js", path: "/p/3", hosts: ["profile"], words, globals: { __languages: LANGS, __catalogue: {} }, api: { "GET /api/profiles/3": () => [200, { ok: true, profile: { ...PERSON, ...over } }] } }); assert.deepEqual(p.errors, []);
  const seen = (n) => { for (let x = n; x; x = x.parentNode) if (x.hidden) return false; return true; }, one = (cls) => p.all((n) => n.className === cls && seen(n))[0] || null, read = (n) => n && [n.textContent, n.getAttribute("lang")], also = () => one("hero__also");
  const head = () => { const meta = p.all((n) => n.tag === "span" && n.closest(".hero__meta") && !n.hidden && n.getAttribute("lang") !== null)[0]; return { line: read(one("hero__line")), place: read(meta || null), bio: read(one("bio")), also: also() && also().textContent }; };
  return { p, head, also, swap: (name) => also().children.filter((n) => n.textContent === name)[0].click(), said: () => p.all((n) => n.getAttribute("role") === "status").map((n) => n.textContent).join() };
}
test("öffentliche seite: die fassung in der sprache der seite, sonst die erste; fehlt ein text, kommt er aus der ersten; jeder trägt seine sprache", async () => {
  assert.deepEqual((await shown()).head(), { line: ["Head teacher", "en"], place: ["Biel", "en"], bio: ["I teach outdoors.", "en"], also: "Also in: Deutsch · Español" });
  assert.deepEqual((await shown({}, DE)).head(), { line: ["Schulleitung", "de"], place: ["Biel", "en"], bio: ["Ich unterrichte draussen.", "de"], also: "Auch in: English · Español" });
  assert.deepEqual((await shown({ texts: { es: PERSON.texts.es } }, DE)).head(), { line: ["Head teacher", "en"], place: ["Biel", "en"], bio: ["I teach outdoors.", "en"], also: "Auch in: Español" }, "keine deutsche: die erste, ohne eine Entschuldigung");
});
test("öffentliche seite: «Also in» tauscht nur diese texte, ohne neu zu laden und ohne etwas zu merken; der fokus bleibt in der zeile, und es wird angesagt", async () => {
  const s = await shown(), kept = () => JSON.stringify([s.p.storage, s.p.calls.length, s.p.reloads(), s.p.history.replaced]), before = kept(); assert.deepEqual(s.also().children.filter((n) => n.tag === "button").map((n) => [n.textContent, n.lang, n.type]), [["Deutsch", "de", "button"], ["Español", "es", "button"]]); assert.equal(s.said(), "");
  s.swap("Español"); assert.deepEqual(s.head(), { line: ["Head teacher", "en"], place: ["Bienne", "es"], bio: ["Enseño al aire libre.", "es"], also: "Also in: English · Deutsch" }); assert.equal(s.p.focused(), s.also()); assert.equal(s.also().tabIndex, -1); assert.equal(s.said(), "The texts are now in this language: Español.");
  s.swap("Deutsch"); s.swap("English"); assert.deepEqual(s.head(), (await shown()).head()); assert.equal(kept(), before, "nichts gemerkt, nichts gefragt, nicht neu geladen, dieselbe Adresse");
});
test("öffentliche seite: mit einer fassung ist nichts neu; ist ihre sprache unbekannt, steht keine da", async () => {
  for (const over of [{ texts: {} }, { texts: undefined, text_lang: undefined }, { texts: {}, text_lang: null }]) { const s = await shown(over), lang = over.text_lang === undefined && !("text_lang" in over) ? "en" : ""; assert.deepEqual(s.head(), { line: ["Head teacher", lang], place: ["Biel", lang], bio: ["I teach outdoors.", lang], also: null }); assert.equal(s.p.all((n) => n.getAttribute("role") === "status").length, 0); }
  // Ohne die eine Zeile springt wie bisher die Rolle ein, in der Sprache der Seite; ohne alle drei steht nichts von ihnen da.
  const bare = await shown({ texts: {}, profile: { ...PERSON.profile, about: "", place: "", bio: "" } }); assert.deepEqual(bare.head(), { line: ["Teacher · Schule am See", null], place: null, bio: null, also: null }); assert.equal(bare.p.all((n) => n.tag === "h2").length, 0);
});
test("öffentliche seite: gibt es einen text nur in einer anderen fassung, erscheint er mit ihr, und die rolle wechselt ihren platz", async () => {
  const s = await shown({ profile: { ...PERSON.profile, about: "", bio: "" }, texts: { de: GERMAN } }), role = () => s.p.withText(/^Teacher · Schule am See$/).filter((n) => !n.hidden).map((n) => n.className), titles = () => s.p.all((n) => n.tag === "h2" && !n.parentNode.parentNode.hidden).length;
  assert.deepEqual([s.head(), role(), titles()], [{ line: ["Teacher · Schule am See", null], place: ["Biel", "en"], bio: null, also: "Also in: Deutsch" }, ["hero__line"], 0]); s.swap("Deutsch"); assert.deepEqual([s.head(), role(), titles()], [{ line: ["Schulleitung", "de"], place: ["Biel", "en"], bio: ["Ich unterrichte draussen.", "de"], also: "Also in: English" }, [""], 1]);
  s.swap("English"); assert.deepEqual([role(), titles()], [["hero__line"], 0]);
});
test("öffentliche seite einer organisation: der satz, dass niemand sie geprüft hat, bleibt in der sprache der seite, gleich welche fassung dasteht", async () => {
  for (const words of [null, DE]) { const s = await shown({ kind: "organisation" }, words), note = () => s.p.all((n) => n.className === "pfn").map((n) => [n.textContent, n.getAttribute("lang")]), was = note(); assert.equal(was.length, 1); assert.equal(was[0][0], words ? DE["profile.organisation.unchecked"] || was[0][0] : "This page was set up by its account holder. entrosana has not checked that it speaks for the organisation it names."); s.swap("Español"); assert.deepEqual(note(), was); }
});
test("öffentliche seite: nichts, was jemand schrieb, wird zu markup, in keiner fassung, und jede schrift läuft in ihrer richtung", async () => {
  const s = await shown({ texts: { ar: { about: "<b>معلمة</b>", place: "", bio: "<script>x</script>" } } }); s.swap("العربية"); assert.deepEqual([s.head().line, s.head().bio], [["<b>معلمة</b>", "ar"], ["<script>x</script>", "ar"]]); assert.equal(s.p.all((n) => ["b", "script"].includes(n.tag) && /معلمة|^x$/.test(n.textContent)).length, 0); assert.equal(s.p.all((n) => n.className === "bio")[0].dir, "auto");
});

// ---------------------------------------------------------------- Suche und Team
test("liste des teams: sie fragt in der sprache der seite, und die eine zeile trägt ihre sprache, leer bei einer unbekannten", async () => {
  const row = (id, about, about_lang) => ({ id, kind: "email", email: `p${id}@example.org`, name: "Person " + id, created: "2026-12-01T10:00:00.000Z", confirmed: "2026-12-01T10:00:00.000Z", roles: [], standing: "collector", profile: { about }, about_lang });
  for (const [words, lang] of [[null, "en"], [DE, "de"]]) {
    const p = await page({ script: "assets/review.js", hosts: ["review"], path: "/review", search: "?tab=members", words, store: { [TOKEN]: JSON.stringify({ token: "tok", expires: LATER, id: 1, standing: "owner" }) }, api: { "GET /api/actors": () => [200, { ok: true, items: [row(3, "Schulleitung", "de"), row(4, "Nurse", null)] }] } });
    assert.deepEqual(p.errors, []); assert.ok(p.calls.some((c) => JSON.stringify(c).includes("/api/actors") && JSON.stringify(c).includes("lang=" + lang)), JSON.stringify(p.calls)); assert.deepEqual(p.withText(/^(Schulleitung|Nurse)$/).map((n) => [n.textContent, n.getAttribute("lang"), n.dir]), [["Nurse", "", "auto"], ["Schulleitung", "de", "auto"]]);   // das neueste Konto zuoberst
  }
});
test("suche: sie fragt in der sprache der seite, und die zeile zu einem namen trägt ihre sprache; eine ohne bekannte sprache trägt keine", async () => {
  const people = [{ id: 3, name: "Anna Meier", kind: "person", line: "Schulleitung", line_lang: "de", href: "/p/3" }, { id: 4, name: "Paul Person", kind: "person", line: "teacher", line_lang: null, href: "/p/4" }];
  for (const [words, lang] of [[null, "en"], [DE, "de"]]) {
    const p = await page({ script: "assets/search.js", clock: true, words, globals: { __catalogue: {}, __seeds: {} }, prepare: (body, make) => { body.appendChild(make("button", { "data-search": "" })); }, api: { "GET /api/search": () => [200, { ok: true, people, journal: [], modules: [] }] } });
    p.all((n) => n.tag === "button")[0].click(); await p.settle(); const input = p.all((n) => n.tag === "input")[0]; input.value = "schul"; input.fire("input"); await p.advance(400);
    assert.deepEqual(p.calls.filter((c) => c.path === "/api/search").map((c) => c.search || c.url).join().includes("lang=" + lang), true, "gefragt wird ohne Sprache: " + JSON.stringify(p.calls)); assert.deepEqual(p.all((n) => n.className === "palette__l" && /Schulleitung|teacher/.test(n.textContent)).map((n) => [n.textContent, n.getAttribute("lang")]), [["Schulleitung", "de"], ["teacher", null]]); assert.deepEqual(p.errors, []);
  }
});
