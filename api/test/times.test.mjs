// times.test.mjs — Zeiten auf den Seiten nach der Uhr dessen, der liest; in Briefen Schweizer Zeit, und so genannt (G1, 2026-12-28).
// Gespeichert, in der Schnittstelle und im Export bleibt UTC. Die Zeitzone des Laufs ist gestellt, sonst bewiese der Test nur etwas in Zürich.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import { page } from "./page-stand-in.mjs";
import { whenIn } from "../mails.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
// i18n.js selbst, in einer Sprache.
function boot(lang) {
  const store = lang ? { "entrosana-app:lang": lang, ["entrosana-app:i18n:" + lang]: JSON.stringify({ v: "v1", d: {} }) } : {}, attrs = { "data-i18n-v": "v1", "data-i18n-on": "en,de" }, window = { addEventListener() {} };
  vm.runInNewContext(readFileSync(join(ROOT, "assets", "i18n.js"), "utf8"), { window, navigator: { languages: ["en"] }, location: { search: "", href: "https://entrosana.app/x", reload() {} }, URLSearchParams, URL, history: { replaceState() {} }, setTimeout: () => 0, clearTimeout() {},
    localStorage: { getItem: (k) => store[k] ?? null, setItem() {}, removeItem() {} }, fetch: () => new Promise(() => {}), CustomEvent: function () {}, document: { readyState: "loading", addEventListener() {}, querySelectorAll: () => [],
      documentElement: { getAttribute: (k) => attrs[k] ?? null, setAttribute() {}, classList: { add() {}, remove() {} } } } });
  assert.equal(window.I18N.lang, lang || "en"); return window.I18N;
}
const inZone = async (zone, fn) => { const was = process.env.TZ; process.env.TZ = zone; try { return await fn(); } finally { if (was === undefined) delete process.env.TZ; else process.env.TZ = was; } };
const clockAt = (iso) => { const T = Date.parse(iso); return class extends Date { constructor(...a) { if (a.length) super(...a); else super(T); } static now() { return T; } }; };

test("zeiten: die uhr dessen, der liest, im winter, im sommer und in einer anderen zone; ein datum ohne uhrzeit bleibt", async () => {
  const en = boot(), de = boot("de");
  const of = (iso) => [en.local(iso), en.date(iso, "minute"), en.date(iso, "day"), de.date(iso, "minute"), de.date(iso, "day")];
  await inZone("Europe/Zurich", () => {
    assert.deepEqual(of("2026-12-27T23:30:00.000Z"), ["2026-12-28 00:30", "2026-12-28 00:30", "2026-12-28", "28.12.2026, 00:30", "28.12.2026"]);
    assert.deepEqual(of("2026-06-30T22:05:00.000Z"), ["2026-07-01 00:05", "2026-07-01 00:05", "2026-07-01", "01.07.2026, 00:05", "01.07.2026"]);
  });
  await inZone("America/Los_Angeles", () => assert.deepEqual(of("2026-12-28T03:00:00.000Z"), ["2026-12-27 19:00", "2026-12-27 19:00", "2026-12-27", "27.12.2026, 19:00", "27.12.2026"]));
  for (const zone of ["Europe/Zurich", "America/Los_Angeles", "Pacific/Auckland"]) await inZone(zone, () => assert.deepEqual(of("2026-12-28"), ["2026-12-28", "2026-12-28", "2026-12-28", "28.12.2026", "28.12.2026"], zone));
  assert.deepEqual([en.local(null), en.date("", "day"), en.date("kaputt", "day"), en.date("2026-12-28", "day", "28.12.2026")], ["", "", "kaputt", "28.12.2026"]);
});

const none = { ok: true, items: [] }, ME = { id: 7, name: "Anna", email: "anna@example.org", created: "2026-10-31T23:30:00.000Z", standing: "collector", roles: ["collector"], profile: {}, modules: [], page: 1 };
const says = (api) => Object.fromEntries(Object.entries(api).map(([k, v]) => [k, () => [200, v]]));
const entry = (id, created) => ({ id, title: "Zeile " + id, text: "x", public: false, created });
const account = (now, entries) => page({ script: ["assets/languages.js", "assets/me.js"], hosts: ["me"], path: "/me", hash: "#work", globals: { Date: clockAt(now) },
  store: { "entrosana-app:token": JSON.stringify({ token: "t", expires: "2099-01-01T00:00:00.000Z", id: 7, standing: "collector", name: "Anna" }) },
  api: says({ "GET /api/me": ME, "GET /api/me/journal": { ok: true, items: entries }, "GET /api/me/files": { ...none, used: 0, quota: 1, max_file: 1 }, "GET /api/me/services": none, "GET /api/contributions": none, "GET /api/me/invites": none, "GET /api/me/modules": none,
    "GET /api/me/portfolio": { sections: [], links: [], works: [] }, "GET /api/me/devices": { ok: true, items: [{ id: 1, created: "2026-12-27T23:30:00.000Z", last_used: "2026-12-28T00:10:00.000Z", expires: "2027-01-26T23:30:00.000Z", current: true }] } }) });

test("zeiten: «Today» und «Yesterday» im journal gehen nach dem tag dessen, der liest, auch kurz nach mitternacht und an der zeitumstellung", async () => {
  await inZone("Europe/Zurich", async () => {
    const p = await account("2026-12-28T00:20:00.000Z", [entry(3, "2026-12-27T23:30:00.000Z"), entry(2, "2026-12-27T21:00:00.000Z"), entry(1, "2026-12-25T23:10:00.000Z")]); assert.deepEqual([p.errors, p.unanswered], [[], []]);
    const seen = p.text().replace(/\s+/g, " ");
    assert.match(seen, /Today 00:30.*Yesterday 22:00.*2026-12-26 00:10/s, seen.slice(0, 1500));
    // Die Nacht der Umstellung hat 25 Stunden: «gestern» ist der Kalendertag davor, nicht «vor 24 Stunden».
    const q = await account("2026-10-25T22:30:00.000Z", [entry(1, "2026-10-23T22:15:00.000Z")]); assert.match(q.text().replace(/\s+/g, " "), /Yesterday 00:15/);
  });
});

test("zeiten: die liste der geräte und die seite eines vorschlags zeigen dieselbe uhr und nennen keine zone", async () => {
  await inZone("Europe/Zurich", async () => {
    const p = await account("2026-12-28T00:20:00.000Z", []); assert.deepEqual([p.errors, p.unanswered], [[], []]); assert.match(p.text(), /Signed in 2026-12-28 00:30/); assert.match(p.text(), /since 2026-11-01/); assert.doesNotMatch(p.text(), /UTC/);
    const s = await page({ script: "assets/status.js", hosts: ["status"], path: "/contribute/status", search: "?id=4", api: says({ "GET /api/contributions/4": { ok: true, item: { id: 4, title: "Wald", status: "confirmed", area: "social", attribution: "keep", created: "2026-06-30T22:05:00.000Z", confirmed: "2026-06-30T22:10:00.000Z", records: [], files: [], steps: [] } } }) });
    assert.deepEqual([s.errors, s.unanswered], [[], []]); assert.match(s.text(), /2026-07-01 00:05/, s.text().slice(0, 600)); assert.doesNotMatch(s.text(), /UTC/);
  });
});

test("zeiten: keine seite schneidet eine zeit des dienstes selbst ab; das täte sie in UTC", () => {
  for (const f of readdirSync(join(ROOT, "assets")).filter((x) => x.endsWith(".js") && x !== "i18n.js")) {
    const src = readFileSync(join(ROOT, "assets", f), "utf8").replace(/^\s*(\/\/|\*).*$/gm, "");
    for (const m of src.matchAll(/(?:I|I18N)\.date\((?:[^()]|\([^()]*\))*\)/g)) assert.doesNotMatch(m[0], /slice\(0, ?1[06]\)|toISOString/, f + ": " + m[0]);
    assert.doesNotMatch(src, /new Date\([^)]*\)\.toISOString\(\)\.slice\(0, ?1[06]\)/, f + ": «heute» nach UTC");
  }
});

test("zeiten: ein brief nennt schweizer zeit, im winter eine stunde vor UTC, im sommer zwei, wo der dienst auch läuft", async () => {
  for (const zone of ["UTC", "America/New_York"]) await inZone(zone, () => assert.deepEqual([whenIn("2026-12-27T23:30:00.000Z", "en"), whenIn("2026-06-30T22:05:00.000Z", "en"), whenIn("2026-06-30T22:05:00.000Z", "de"), whenIn("", "en"), whenIn("kaputt", "en")],
    ["2026-12-28 00:30", "2026-07-01 00:05", "01.07.2026, 00:05", "", "kaputt"], zone));
});
