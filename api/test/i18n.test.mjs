// i18n.test.mjs — Laufzeit assets/i18n.js und die Werkzeuge tools/i18n-extract.mjs und
// tools/i18n-check.mjs (2026-12-01). Bewusst ohne die echten englischen Texte: die schreibt
// die Konsole :8396 stündlich um, und ein Test, der an ihnen hängt, hielte in tools/hub-sync.sh
// den Neustart der API auf. Geprüft wird an gestellten Seiten; an den echten nur die Schlüssel.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import { UI_LANGS } from "../i18n.mjs";
import { fromHtml, fromJs, collect, hashOf, KEY_RE } from "../../tools/i18n-extract.mjs";
import { compare, check } from "../../tools/i18n-check.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const RUNTIME = readFileSync(join(ROOT, "assets", "i18n.js"), "utf8");

// i18n.js in einem Sandkasten: localStorage und document gestellt, fetch zählt nur mit.
function boot({ store = {}, enabled = null, version = "v1" } = {}) {
  const src = enabled ? RUNTIME.replace(/var ENABLED = \[[^\]]*\];/, `var ENABLED = ${JSON.stringify(enabled)};`) : RUNTIME;
  const attrs = { "data-i18n-v": version }, classes = new Set(), fetched = [];
  const root = { getAttribute: (k) => attrs[k] ?? null, setAttribute: (k, v) => { attrs[k] = String(v); }, classList: { add: (c) => classes.add(c), remove: (c) => classes.delete(c) } };
  const ls = { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } };
  const win = {};
  const ctx = { window: win, localStorage: ls, navigator: { languages: ["de-CH", "en"] }, location: { reload() {} }, setTimeout: () => 0, clearTimeout() {},
    fetch: (u) => { fetched.push(u); return new Promise(() => {}); }, CustomEvent: function () {},
    document: { documentElement: root, readyState: "loading", addEventListener() {}, querySelectorAll: () => [] } };
  vm.runInNewContext(src, ctx);
  return { I18N: win.I18N, attrs, classes, fetched, store };
}

test("i18n.js: KNOWN wie UI_LANGS in api/i18n.mjs, ENABLED nur aus KNOWN und mit en", () => {
  assert.deepEqual(JSON.parse(/var KNOWN = (\[[^\]]*\])/.exec(RUNTIME)[1]), UI_LANGS);
  const enabled = JSON.parse(/var ENABLED = (\[[^\]]*\])/.exec(RUNTIME)[1]);
  assert.ok(enabled.includes("en")); assert.ok(enabled.every((l) => UI_LANGS.includes(l)));
});

test("i18n.js: en tut nichts (kein abruf, keine klasse, lang bleibt), t() fällt auf englisch zurück", () => {
  const { I18N, attrs, classes, fetched } = boot({ store: { "entrosana-app:lang": "de" } });   // de gewählt, aber nicht an
  assert.equal(I18N.lang, "en"); assert.equal(fetched.length, 0); assert.equal(classes.size, 0); assert.equal(attrs.lang, undefined);
  assert.equal(I18N.t("rail.tools", "Tools"), "Tools");
  assert.equal(I18N.t("x.y", "Hello {name}, {n} new", { name: "Ada", n: 3 }), "Hello Ada, 3 new");
  assert.equal(I18N.t("x.y", "Keep {missing}", {}), "Keep {missing}");
  assert.equal(I18N.t("x.y"), "x.y");                       // nie leer
  assert.equal(I18N.hint, "de");                            // Browsersprache nur als Hinweis
  let ran = false; I18N.ready(() => { ran = true; }); assert.ok(ran);   // für en synchron
});

test("i18n.js: eine eingeschaltete sprache holt das wörterbuch, aus dem speicher sofort, sonst per abruf", () => {
  let b = boot({ enabled: ["en", "de"], store: { "entrosana-app:lang": "de" } });
  assert.equal(b.I18N.lang, "de"); assert.equal(b.attrs.lang, "de"); assert.ok(b.classes.has("i18n-wait"));
  assert.deepEqual(b.fetched, ["/assets/i18n/de.json?v=v1"]);
  let ran = false; b.I18N.ready(() => { ran = true; }); assert.ok(!ran);   // wartet auf das Wörterbuch
  const cached = JSON.stringify({ v: "v1", d: { "rail.tools": { text: "Werkzeuge", src: "abc" }, "top.search": "Suche", "x.empty": "" } });
  b = boot({ enabled: ["en", "de"], store: { "entrosana-app:lang": "de", "entrosana-app:i18n:de": cached } });
  assert.equal(b.fetched.length, 0);
  assert.equal(b.I18N.t("rail.tools", "Tools"), "Werkzeuge"); assert.equal(b.I18N.t("top.search", "Search"), "Suche");
  assert.equal(b.I18N.t("x.empty", "Empty"), "Empty");       // leere Übersetzung zählt nicht
  assert.equal(b.I18N.t("x.none", "Missing"), "Missing");
  ran = false; b.I18N.ready(() => { ran = true; }); assert.ok(ran);
  b = boot({ enabled: ["en", "de"], version: "v2", store: { "entrosana-app:lang": "de", "entrosana-app:i18n:de": cached } });
  assert.deepEqual(b.fetched, ["/assets/i18n/de.json?v=v2"]);   // anderer Stand: neu holen
});

test("i18n.js: die sprache des kontos gewinnt vor der des geräts", () => {
  const tok = JSON.stringify({ token: "x", expires: "2999-01-01T00:00:00Z", ui_lang: "es" });
  let b = boot({ enabled: ["en", "de", "es"], store: { "entrosana-app:lang": "de", "entrosana-app:token": tok } });
  assert.equal(b.I18N.lang, "es");
  b = boot({ enabled: ["en", "de"], store: { "entrosana-app:lang": "de", "entrosana-app:token": tok } });   // es nicht an
  assert.equal(b.I18N.lang, "de");
  const old = JSON.stringify({ token: "x", expires: "2000-01-01T00:00:00Z", ui_lang: "es" });
  b = boot({ enabled: ["en", "de", "es"], store: { "entrosana-app:token": old } });   // abgelaufen
  assert.equal(b.I18N.lang, "en");
});

test("i18n-extract: text, erster eigener textknoten, attribute, entitäten, svg", () => {
  const html = `<title data-i18n="p.title">A &amp; B</title><a class="x" data-i18n="rail.tools" href="/t"><span><svg><text>no</text></svg></span> Tools
    <span class="rail__count">2</span></a><button aria-label="Search the Hub" data-i18n-attr="aria-label:top.searchLabel;title:top.missing"><span data-i18n="top.search">Search</span></button>
    <span class="crumb" data-i18n="crumb.a">Contribute <i>/</i> <b data-i18n="crumb.b">Status</b></span><p data-i18n="p.empty"><b>only child</b></p>`;
  const got = Object.fromEntries(fromHtml(html, "x.html").map((e) => [e.key, e.error ? "ERR " + e.error : e.text]));
  assert.deepEqual(got, { "p.title": "A & B", "rail.tools": "Tools", "top.searchLabel": "Search the Hub", "top.missing": "ERR attribute title missing",
    "top.search": "Search", "crumb.a": "Contribute", "crumb.b": "Status", "p.empty": "ERR no text" });
});

test("i18n-extract: t() in skripten, kommentare übersprungen, englisch muss ein literal sein", () => {
  const js = `/* Beispiel: t("ex.ample", "No") */ var a = t("a.one", "One \\"q\\" {n}", { n: 1 }); I18N.t("a.two", "Two");
    x.t("not.this", "Nope"); t("a.bad", "x" + y); t("a.var", label);`;
  const got = fromJs(js, "assets/x.js").map((e) => [e.key, e.error || e.text]);
  assert.deepEqual(got, [["a.one", 'One "q" {n}'], ["a.two", "Two"], ["a.var", "English is not a string literal"], ["a.bad", "English is concatenated; use {placeholders}"]]);
});

test("i18n-extract und -check: sammlung, widersprüche, missing, stale, orphan", () => {
  const dir = mkdtempSync(join(tmpdir(), "entrosana-i18n-"));
  try {
    mkdirSync(join(dir, "assets", "i18n"), { recursive: true });
    writeFileSync(join(dir, "a.html"), `<a data-i18n="rail.tools">Tools</a><b data-i18n="top.search">Search</b>`);
    writeFileSync(join(dir, "b.html"), `<a data-i18n="rail.tools">Tools</a>`);
    writeFileSync(join(dir, "assets", "x.js"), `t("x.hello", "Hello");`);
    writeFileSync(join(dir, "assets", "catalogue.js"), `t("cat.no", "Not collected");`);
    let r = collect(dir);
    assert.deepEqual(r.errors, []);
    assert.deepEqual(Object.keys(r.entries), ["rail.tools", "top.search", "x.hello"]);
    assert.deepEqual(r.entries["rail.tools"], { text: "Tools", src: hashOf("Tools"), where: ["a.html", "b.html"] });
    writeFileSync(join(dir, "assets", "i18n", "de.json"), JSON.stringify({
      "rail.tools": { text: "Werkzeuge", src: hashOf("Tools") }, "top.search": { text: "Suche", src: hashOf("Find") }, "gone.key": "Weg" }));
    const c = check(dir);
    assert.equal(c.enStale, true);
    assert.deepEqual(c.report.de, { total: 3, ok: ["rail.tools"], missing: ["x.hello"], stale: ["top.search"], orphan: ["gone.key"] });
    assert.deepEqual(compare(r.entries, { "rail.tools": "Werkzeuge" }).stale, ["rail.tools"]);   // ohne src: veraltet
    writeFileSync(join(dir, "b.html"), `<a data-i18n="rail.tools">Werkzeuge</a>`);   // Konsole schrieb nur eine Seite um
    r = collect(dir);
    assert.equal(r.errors.length, 1); assert.match(r.errors[0], /rail\.tools.*differs/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("i18n: schlüssel in den echten seiten sind wohlgeformt, wörterbücher sind json", () => {
  for (const f of readdirSync(ROOT).filter((f) => f.endsWith(".html"))) {
    const src = readFileSync(join(ROOT, f), "utf8");
    for (const m of src.matchAll(/\sdata-i18n="([^"]*)"/g)) assert.match(m[1], KEY_RE, f);
    for (const m of src.matchAll(/\sdata-i18n-attr="([^"]*)"/g)) for (const p of m[1].split(";")) assert.match(p, /^[a-z-]+:[a-z][a-zA-Z0-9]*(\.[a-zA-Z0-9]+)+$/, f);
  }
  for (const f of readdirSync(join(ROOT, "assets", "i18n")).filter((f) => f.endsWith(".json"))) {
    const d = JSON.parse(readFileSync(join(ROOT, "assets", "i18n", f), "utf8"));
    assert.equal(typeof d, "object", f);
  }
});
