// words.test.mjs — was der Dienst als Kürzel oder als feste englische Zeile speichert, steht auf der Seite als Wort in ihrer Sprache
// (T9e bis T9h, K5, K11, K14, G6 und D7 der Durchsichten vom 2026-12-27 und 28): Gebiete, Rollen, der Titel eines Moduls unter «My work», die festen
// Zeilen an einem Modul von Beitragenden, «(erased)». Die Worte einer Person werden nie übersetzt.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import { page } from "./page-stand-in.mjs";
import { entryFor } from "../publish.mjs";
import { hashOf, readGlobal } from "../../tools/i18n-extract.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const EN = JSON.parse(readFileSync(join(ROOT, "assets", "i18n", "en.json"), "utf8"));
const LATER = new Date(Date.now() + 30 * 86400e3).toISOString(), none = { ok: true, items: [] };
const signed = (standing) => ({ "entrosana-app:token": JSON.stringify({ token: "tok", expires: LATER, id: 1, standing, name: "Anna" }) });
const DE = { "status.area.social": "Soziales", "status.area.natureBased": "Natur", "status.area.technical": "Technik", "status.area.other": "Anderes", "me.erased": "(gelöscht)", "review.standing.contributor": "Beitragende/r", "review.standing.reviewer": "Prüfende/r",
  "me.standing.contributor": "Beitragende/r", "cat.modules.value-system.title": "Dein Titel", "me.id.since": "{standing} · seit {date}" };

// Der Katalog in i18n.js selbst, mit einer Übersetzung zu jedem festen Text.
function german(catalogue) {
  const dict = {}; for (const k of Object.keys(EN)) if (/^(contributed|status\.area)\./.test(k)) dict[k] = { text: "DE " + EN[k].text, src: hashOf(EN[k].text) };
  const store = { "entrosana-app:lang": "de", "entrosana-app:i18n:de": JSON.stringify({ v: "v1", d: dict }) }, attrs = { "data-i18n-v": "v1", "data-i18n-on": "en,de" }, window = {};
  vm.runInNewContext(readFileSync(join(ROOT, "assets", "i18n.js"), "utf8"), { window, navigator: { languages: ["en"] }, location: { search: "", href: "https://entrosana.app/x", reload() {} }, URLSearchParams, URL, history: { replaceState() {} }, setTimeout: () => 0, clearTimeout() {},
    localStorage: { getItem: (k) => store[k] ?? null, setItem() {}, removeItem() {} }, fetch: () => new Promise(() => {}), CustomEvent: function () {}, document: { readyState: "loading", addEventListener() {}, querySelectorAll: () => [],
      documentElement: { getAttribute: (k) => attrs[k] ?? null, setAttribute() {}, classList: { add() {}, remove() {} } } } });
  window.__catalogue = JSON.parse(JSON.stringify(catalogue)); return window.__catalogue.modules.list;
}
test("katalog: die festen zeilen eines veröffentlichten vorschlags sind übersetzt, alles von der person bleibt, wie es ist", () => {
  const c = { id: 4, title: "Garten", area: "social", summary: "Ein Beet im Schulhof.", trail_ok: 1, files_json: JSON.stringify([{ label: "Plan", url: "https://example.org/plan.pdf" }]) };
  const made = entryFor(c, { name: "Anna Meier" }), [e] = german({ modules: { title: "Modules", tracks: [], list: [made] } });
  // Jede feste Zeile, die der Dienst heute schreibt, ist erkannt: schriebe er eine neue, bliebe sie englisch und dieser Test fiele.
  assert.equal(e.who, "DE DE social · contributed"); assert.equal(e.meta, "DE contributed · text by the contributor");
  assert.deepEqual(JSON.parse(JSON.stringify(e.facts)), [["DE Area", "DE social"], ["DE Contributed by", "Anna Meier"], ["DE Status", "DE published; text as submitted by the contributor"], ["DE Record trail", "DE verified on the server"]]);
  assert.deepEqual([e.title, e.lede, e.about, e.by, e.area, e.track], [made.title, made.lede, made.about, "Anna Meier", "social", "contributed"]); assert.equal(e.__en.who, "social · contributed");   // die Suche findet auch das Englische
  // Hat die Person eine Zeile geändert, ist es ihr Text; ein eigener «Status» oder «Area» bleibt.
  const own = { ...made, who: "social · for a school class", meta: "one afternoon", facts: [["Area", "30 square metres"], ["Status", "tried twice"], ["Contributed by", "the whole class"], ["Tools", "spade"]] };
  const [o] = german({ modules: { title: "Modules", tracks: [], list: [own] } }); assert.deepEqual([o.who, o.meta, JSON.parse(JSON.stringify(o.facts))], [own.who, own.meta, own.facts]);
  // Die Einträge, die heute im Katalog stehen: keine feste Zeile bleibt englisch, und die Datei selbst ist unberührt.
  const real = readGlobal(join(ROOT, "assets", "catalogue.js"), "__catalogue"), list = german(real).filter((x) => x.track === "contributed"); assert.ok(list.length >= 2);
  for (const x of list) { assert.match(x.who, /^DE /, x.slug); assert.match(x.meta, /^DE /, x.slug); for (const f of x.facts) if (/^(DE )?(Area|Contributed by|Status|Record trail)$/.test(f[0])) assert.match(f[0], /^DE /, x.slug); }
});

test("team: gebiete und rollen stehen als wort da, in der liste, auf der seite eines vorschlags und bei den mitgliedern", async () => {
  const item = { id: 7, title: "Garten", status: "confirmed", area: "nature-based", created: "2026-12-01T10:00:00.000Z", actor_id: 2, files: [], records: [], checks: [], trail_ok: null };
  const open = (search, api, words) => page({ script: "assets/review.js", hosts: ["review"], path: "/review", search, store: signed("owner"), words, api });
  let p = await open("", { "GET /api/contributions": () => [200, { ok: true, items: [item] }] }, DE); assert.deepEqual(p.errors, []); assert.match(p.text(), /GartenNatur/); assert.doesNotMatch(p.text(), /nature-based/);
  p = await open("?c=7", { "GET /api/contributions/7": () => [200, { ok: true, item }] }, DE); assert.deepEqual(p.errors, []); assert.match(p.text(), /AreaNatur/); assert.doesNotMatch(p.text(), /nature-based/);
  const members = () => [200, { ok: true, items: [{ id: 5, kind: "email", name: "(erased)", email: null, created: "2026-12-01T10:00:00.000Z", standing: "contributor", roles: ["contributor", "reviewer"], langs: [] }] }];
  p = await open("?tab=members", { "GET /api/actors": members }, DE); assert.deepEqual(p.errors, []); assert.match(p.text(), /\(gelöscht\)/); assert.match(p.text(), /roles: Beitragende\/r, Prüfende\/r/);
  p = await open("?tab=members", { "GET /api/actors": members }, null); assert.match(p.text(), /\(erased\)/); assert.match(p.text(), /roles: contributor, reviewer/);
});

test("konto: «My work» nennt das modul wie der katalog, das gebiet als wort; eine gelöschte adresse steht in der sprache da", async () => {
  const me = { id: 1, name: "Anna", email: "anna@example.org", created: "2026-12-01T10:00:00.000Z", standing: "contributor", roles: ["contributor"], profile: {}, ui_lang: null };
  const open = async (words) => { const p = await page({ script: "assets/me.js", hosts: ["me"], path: "/me", store: signed("contributor"), words, api: { "GET /api/me": () => [200, me], "GET /api/me/journal": () => [200, none], "GET /api/me/files": () => [200, { ...none, used: 0, quota: 1, max_file: 1 }],
    "GET /api/me/services": () => [200, none], "GET /api/contributions": () => [200, none], "GET /api/me/devices": () => [200, none], "GET /api/me/portfolio": () => [200, { sections: [], links: [], works: [] }],
    "GET /api/me/invites": () => [200, { ok: true, items: [{ id: 1, email: "(erased)", created: "2026-12-01T10:00:00.000Z", accepted: "2026-12-02T10:00:00.000Z" }] }],
    "GET /api/me/modules": () => [200, { ok: true, items: [{ slug: "value-system", url: "/modules/value-system", title: "Value System", area: "social", points: 0, state: "running" }, { slug: "eigenes", url: "/modules/eigenes", title: "Mein Garten", area: "other", points: 0, state: "idea" }] }] } }); assert.deepEqual(p.errors, []); return p.text(); };
  const de = await open(DE); assert.match(de, /Dein TitelSoziales · 0 points/); assert.match(de, /Mein GartenAnderes · 0 points/); assert.match(de, /\(gelöscht\)/); assert.match(de, /Beitragende\/r · seit/, "ein Hauptwort steht im Deutschen gross");
  const en = await open(null); assert.match(en, /Value Systemsocial · 0 points/); assert.match(en, /\(erased\)/); assert.match(en, /contributor · since/);
});

test("module: «alle module» und die liste der checklisten nennen den bereich, wie er in der sprache heisst", async () => {
  const entry = (slug, title) => ({ slug, title, track: "available", state: "running", area: "social", who: "x", lede: "y", meta: "z", facts: [] }), cat = (title) => ({ modules: { title, tracks: [], list: [entry("eins", "Eins"), entry("zwei", "Zwei")] }, tools: { title: "Werkzeuge", list: [] } });
  const detail = async (title, words) => { const p = await page({ script: "assets/detail.js", path: "/modules/eins", hosts: ["detail"], words, globals: { __catalogue: cat(title) }, api: { "GET /api/modules/meta": () => [200, { items: {} }], "GET /api/points": () => [200, none], "GET /api/points/eins": () => [200, none] } }); assert.deepEqual(p.errors, []); return p.text(); };
  assert.match(await detail("Werkstücke", { "detail.backAll": "‹ Alle {section}", "detail.more": "Mehr: {section}" }), /‹ Alle Werkstücke.*Mehr: Werkstücke/s); assert.match(await detail("Modules", null), /‹ All modules.*More in modules/s);
  const p = await page({ script: "assets/app.js", path: "/contribute", prepare: (body, make) => body.appendChild(make("div", { "data-seed-list": "tools" })), words: DE, globals: { __catalogue: cat("Module"), __seeds: { "tools/000": { section: "tools", title: "Prüfen", steps: [{ t: "a", n: "" }] } } } });
  assert.deepEqual(p.errors, []); assert.deepEqual(p.all((n) => n.className === "pick__sec").map((n) => n.textContent), ["Werkzeuge"]);
});

test("eigene module: das gebiet steht als wort im kopf der karte", async () => {
  const mod = { slug: "water", url: "/modules/water", title: "Water", track: "contributed", area: "nature-based", state: "development", lede: "", about: "", who: "", meta: "", facts: [], downloads: [], contributors: [], points: [] };
  const open = async (words) => (await page({ script: "assets/module.js", hosts: ["mymods"], store: signed("contributor"), words, api: { "GET /api/me/modules": () => [200, { ok: true, items: [mod] }] } })).text();
  assert.match(await open(DE), /contributedNatur/); assert.match(await open(null), /contributednature-based/);
});
