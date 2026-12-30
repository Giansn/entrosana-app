// i18n.test.mjs — Laufzeit assets/i18n.js und die Werkzeuge tools/i18n-extract.mjs und
// tools/i18n-check.mjs (2026-12-01). Bewusst ohne die echten englischen Texte: die schreibt
// die Konsole :8396 stündlich um, und ein Test, der an ihnen hängt, hielte in tools/hub-sync.sh
// den Neustart der API auf. Geprüft wird an gestellten Seiten; an den echten nur die Schlüssel.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, mkdtempSync, mkdirSync, writeFileSync, rmSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import { UI_LANGS, LOCALES } from "../i18n.mjs";
import { compose } from "../mails.mjs";
import { fromHtml, fromJs, collect, hashOf, KEY_RE, contentKeys, readGlobal } from "../../tools/i18n-extract.mjs";
import { compare, check } from "../../tools/i18n-check.mjs";
import { extract, apply, lookupOf, richSource, parse } from "../../i18n-html.mjs";
import { page, sameBrowser } from "./page-stand-in.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const RUNTIME = readFileSync(join(ROOT, "assets", "i18n.js"), "utf8");

// i18n.js in einem Sandkasten: localStorage und document gestellt, fetch zählt nur mit.
export function boot({ store = {}, enabled = null, version = "v1", search = "", auto = false, stale = null, languages = ["de-CH", "en"] } = {}) {
  const attrs = { "data-i18n-v": version }, classes = new Set(), fetched = [];
  if (enabled) attrs["data-i18n-on"] = enabled.join(",");
  if (auto) attrs["data-i18n-auto"] = "1";
  if (stale) attrs["data-i18n-stale"] = stale;
  const root = { getAttribute: (k) => attrs[k] ?? null, setAttribute: (k, v) => { attrs[k] = String(v); }, classList: { add: (c) => classes.add(c), remove: (c) => classes.delete(c) } };
  const ls = { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } };
  const win = { addEventListener() {} };
  const ctx = { window: win, localStorage: ls, navigator: { languages }, location: { search, href: "https://entrosana.app/x" + search, reload() {} },
    URLSearchParams, URL, history: { replaceState() {} }, setTimeout: () => 0, clearTimeout() {},
    fetch: (u) => { fetched.push(u); return new Promise(() => {}); }, CustomEvent: function () {},
    document: { documentElement: root, readyState: "loading", addEventListener() {}, querySelectorAll: () => [] } };
  vm.runInNewContext(RUNTIME, ctx);
  return { I18N: win.I18N, win, attrs, classes, fetched, store };
}
const cache = (lang, d, v = "v1") => ({ "entrosana-app:lang": lang, [`entrosana-app:i18n:${lang}`]: JSON.stringify({ v, d }) });
const tr = (text, english) => ({ text, src: hashOf(english) }), TOKEN = "entrosana-app:token";

test("i18n.js: KNOWN wie UI_LANGS in api/i18n.mjs; ohne data-i18n-on nur en", () => {
  assert.deepEqual(JSON.parse(/var KNOWN = (\[[^\]]*\])/.exec(RUNTIME)[1]), UI_LANGS);
  assert.deepEqual(JSON.parse(/var LOCALES = (\{[^}]*\})/.exec(RUNTIME)[1].replace(/(\w+):/g, '"$1":')), LOCALES);   // eine Tabelle, zwei Orte
  assert.deepEqual([...boot().I18N.enabled], ["en"]);
  assert.deepEqual([...boot({ enabled: ["de", "es"] }).I18N.enabled], ["en", "de", "es"]);   // en ist immer dabei
});

// Zwei Zeiten (2026-12-28): nach einer Sekunde steht der Rahmen der Seite da, notfalls englisch; was Skripte zeichnen, wartet bis zu drei. Kamen die Texte nach der einen Sekunde, blieb
// auf 14 von 19 Seiten alles Gezeichnete englisch bis zur nächsten (gemessen vom Manager). Eine Absage beendet das Warten sofort: dann kommt nichts mehr.
test("i18n.js: der rahmen der seite wartet höchstens eine sekunde auf die texte, das gezeichnete höchstens drei; eine absage beendet beides sofort", async () => {
  const run = async (answer) => {
    const drawn = [], p = await page({ script: "assets/i18n.js", path: "/modules", store: { "entrosana-app:lang": "de" }, clock: true, globals: { CustomEvent: class {} }, prepare: (body) => { const r = body.parentNode; r.setAttribute("data-i18n-on", "de"); r.setAttribute("data-i18n-v", "v1"); }, api: { "GET /assets/i18n/de.json": answer } });
    p.window.I18N.ready(() => drawn.push(p.window.I18N.t("a.b", "Save"))); await p.settle(); const root = p.document.documentElement, out = [], look = () => out.push([root.classList.contains("i18n-wait") ? "wartet" : "da", drawn.join()]); look(); for (const ms of [990, 20, 1980, 20]) { await p.advance(ms); look(); } assert.deepEqual(p.errors, []); return out;
  };
  let go; const late = run(() => new Promise((ok) => { go = ok; })); assert.deepEqual(await late, [["wartet", ""], ["wartet", ""], ["da", ""], ["da", ""], ["da", "Save"]], "nie: nach drei Sekunden englisch"); assert.ok(go);
  assert.deepEqual((await run(() => [200, { "a.b": "Speichern" }]))[0], ["da", "Speichern"], "gleich da");
  for (const [why, answer] of [["eine Absage", () => [503, { error: "x" }]], ["kein Netz", () => Promise.reject(new Error("weg"))], ["kein Wörterbuch", () => [200, null]]]) assert.deepEqual((await run(answer))[0], ["da", "Save"], why);
  // Nach zwei Sekunden: der Rahmen steht seit einer da, und das Gezeichnete kommt gleich deutsch.
  let give; const drawn = [], p = await page({ script: "assets/i18n.js", path: "/modules", store: { "entrosana-app:lang": "de" }, clock: true, globals: { CustomEvent: class {} }, prepare: (body) => { const r = body.parentNode; r.setAttribute("data-i18n-on", "de"); r.setAttribute("data-i18n-v", "v1"); }, api: { "GET /assets/i18n/de.json": () => new Promise((ok) => { give = ok; }) } });
  p.window.I18N.ready(() => drawn.push(p.window.I18N.t("a.b", "Save"))); await p.advance(2000); assert.deepEqual(drawn, []); give([200, { "a.b": "Speichern" }]); await p.settle(); assert.deepEqual(drawn, ["Speichern"]); await p.advance(2000); assert.deepEqual(drawn, ["Speichern"], "einmal gezeichnet, nicht zweimal");
});

// Nach einer neuen Fassung hat der Browser noch das Wörterbuch der vorigen. Bis 2026-12-30 zeichnete die erste Seite damit, und was sich seither geändert hatte, stand dort englisch.
test("i18n.js: ein gemerktes wörterbuch eines früheren stands gilt nur, wenn das heutige ausbleibt: nach einer sekunde oder mit einer absage, für rahmen und skripte, und nur auf dieser seite", async () => {
  const BOOK = "entrosana-app:i18n:de", OLD = { "a.b": tr("Sichern", "Save"), "c.d": tr("Schliessen", "Close") }, NEW = { "a.b": tr("Speichern", "Save"), "c.d": tr("Zumachen", "Close") };
  // Die Seite, ihr Rahmen, was ein Skript gezeichnet hat und was es jetzt zeichnete, book(), und wie oft die Seite «entrosana:i18n» meldet: jedes Mal zeichnen die Skripte neu.
  const WAITS = ["wartet", "Save", "", "Close", 0, 0], PAST = ["da", "Sichern", "Schliessen", "Schliessen", 1, 1], TODAY = ["da", "Speichern", "Zumachen", "Zumachen", 2, 1];
  const open = async (answer, { v = "v0", inline = null } = {}) => { const drawn = []; let told = 0;
    const p = await page({ script: "assets/i18n.js", path: "/modules", store: { "entrosana-app:lang": "de", [BOOK]: JSON.stringify({ v, d: OLD }) }, clock: true, globals: { CustomEvent: class {}, dispatchEvent: () => { told++; } }, api: { "GET /assets/i18n/de.json": answer },
      prepare: (body, make) => { const add = (tag, attrs, text) => { const n = make(tag, attrs), x = make("#text"); x.textContent = text; n.appendChild(x); body.appendChild(n); }; body.parentNode.setAttribute("data-i18n-on", "de"); body.parentNode.setAttribute("data-i18n-v", "v1"); add("p", { id: "frame", "data-i18n": "a.b" }, "Save"); if (inline) add("script", { id: "i18n-dict", "data-lang": "de" }, JSON.stringify(inline)); } });
    const I = p.window.I18N; I.ready(() => drawn.push(I.t("c.d", "Close"))); await p.settle();
    return { p, look: () => [p.document.documentElement.classList.contains("i18n-wait") ? "wartet" : "da", p.document.getElementById("frame").textContent, drawn.join(), I.t("c.d", "Close"), I.book(), told], kept: () => JSON.parse(p.storage[BOOK]) }; };
  const slow = () => { const s = {}; s.answer = () => new Promise((ok, no) => { s.come = ok; s.fail = no; }); return s; };
  // Das heutige kommt, sofort oder nach einer halben Sekunde: vom früheren ist nichts zu sehen.
  let x = await open(() => [200, NEW]); assert.deepEqual(x.look(), TODAY); assert.deepEqual(x.kept(), { v: "v1", d: NEW }); await x.p.advance(4000); assert.deepEqual(x.look(), TODAY);
  let s = slow(); x = await open(s.answer); assert.deepEqual(x.look(), WAITS); await x.p.advance(500); assert.deepEqual(x.look(), WAITS); s.come([200, NEW]); await x.p.settle(); assert.deepEqual(x.look(), TODAY); await x.p.advance(4000); assert.deepEqual(x.look(), TODAY);
  // Es kommt nicht: nach einer Sekunde das frühere, für alles; kommt das heutige danach noch, ist es für die nächste Seite, und diese bleibt, wie sie ist.
  for (const end of ["come", "fail", null]) { s = slow(); x = await open(s.answer); await x.p.advance(990); assert.deepEqual(x.look(), WAITS); await x.p.advance(20); assert.deepEqual(x.look(), PAST); assert.deepEqual(x.kept(), { v: "v0", d: OLD });
    if (end) s[end](end === "come" ? [200, NEW] : new Error("weg")); await x.p.settle(); await x.p.advance(4000); assert.deepEqual(x.look(), PAST, "danach: " + end); assert.deepEqual(x.kept(), end === "come" ? { v: "v1", d: NEW } : { v: "v0", d: OLD }); }
  for (const [why, answer] of [["eine Absage", () => [503, { error: "x" }]], ["kein Netz", () => Promise.reject(new Error("weg"))], ["kein Wörterbuch", () => [200, null]]]) { x = await open(answer); assert.deepEqual(x.look(), PAST, why); assert.equal(x.kept().v, "v0", why); assert.equal(x.p.calls.length, 1); }
  // Es liegt in der Seite selbst (?lang=): sofort, ohne Abruf. Und wer das heutige schon hat, holt nichts.
  x = await open(() => [500, null], { inline: NEW }); assert.deepEqual(x.look(), [...TODAY.slice(0, 5), 0]); assert.deepEqual(x.kept(), { v: "v1", d: NEW }); assert.equal(x.p.calls.length, 0);
  x = await open(() => [500, null], { v: "v1", inline: NEW }); assert.deepEqual(x.look(), ["da", "Sichern", "Schliessen", "Schliessen", 2, 0]); assert.equal(x.p.calls.length, 0);
});

// Die Leiste schreiben Skripte schon, bevor die Texte da sind. Verborgen ist bis dahin, was die Regel in app.css nennt; «Login» stand für einen Augenblick englisch da (2026-12-30).
test("solange eine seite auf ihre texte wartet, steht in der leiste kein englisches wort da, auch keines, das ein skript schon hineingeschrieben hat", async () => {
  const hidden = /^(html\.i18n-wait [^{\n]+)\{ visibility:hidden \}$/m.exec(readFileSync(join(ROOT, "assets", "app.css"), "utf8"))[1].split(",").map((s) => s.trim().replace(/^html\.i18n-wait /, "")), EN = new Set(Object.values(JSON.parse(readFileSync(join(ROOT, "assets", "i18n", "en.json"), "utf8"))).map((v) => v.text));
  for (const [who, words] of [[null, ["Login", "none yet"]], [JSON.stringify({ token: "t", name: "Anna", email: "anna@example.org", standing: "collector", expires: "2999-01-01T00:00:00.000Z", ui_lang: "de" }), ["Sign out", "none yet"]]]) {
    const p = await page({ script: ["assets/i18n.js", "assets/rail-projects.js", "assets/seeds.js", "assets/app.js"], hosts: ["projects"], path: "/workspace", store: { "entrosana-app:lang": "de", ...(who ? { [TOKEN]: who } : {}) }, clock: true, globals: { CustomEvent: class {} }, api: { "GET /assets/i18n/de.json": () => new Promise(() => {}) },
      prepare: (body, make) => { body.parentNode.setAttribute("data-i18n-on", "en,de"); const box = make("div"), a = make("a", { class: "rail__acct" }); for (const [c, key] of [["rail__avatar"], ["rail__acctname", "account.notSignedIn"], ["rail__acctsub", "account.localOnly"]]) a.appendChild(make("span", { class: c, ...(key ? { "data-i18n": key } : {}) })); box.appendChild(a); body.appendChild(box); } });
    assert.deepEqual(p.errors, []); assert.ok(p.document.documentElement.classList.contains("i18n-wait")); const covered = (n) => hidden.some((s) => n.closest(s)), english = p.all((n) => !n.children.length && EN.has(n.textContent));
    for (const w of words) assert.ok(english.some((n) => n.textContent === w), "das Skript schreibt nicht mehr: " + w); assert.deepEqual(english.filter((n) => !covered(n)).map((n) => n.textContent), []); assert.ok(p.all((n) => /rail__acctsub/.test(n.className)).every(covered)); }
});

test("i18n.js: «zurück» nach einem wechsel der sprache auf einer anderen seite: die aufbewahrte seite lädt neu, ohne ?lang=; mit getipptem bleibt sie", async () => {
  // Der Browser hält eine verlassene Seite fertig gezeichnet bereit: wer dort Englisch las, auf der nächsten DE drückte und zurückging, las wieder Englisch (2026-12-28).
  const LANG = "entrosana-app:lang", token = (ui_lang, ui_lang_here) => JSON.stringify({ token: "t", expires: new Date(Date.now() + 864e5).toISOString(), ui_lang, ui_lang_here });
  const back = async (before, after, { search = "", typed = false, persisted = true, fixed = false, field = null } = {}) => {
    const b = sameBrowser(before), p = await page({ script: "assets/i18n.js", path: "/modules", search, hash: "#a", browser: b, globals: { CustomEvent: class {}, fetch: () => new Promise(() => {}) },
      ready: true, prepare: (body, el) => { body.parentNode.setAttribute("data-i18n-on", "en,de"); if (fixed) body.parentNode.setAttribute("data-i18n-fixed", "en"); if (field) body.appendChild(el("textarea")); } });
    if (field) field(p, p.all((n) => n.tag === "textarea")[0]);
    if (typed) for (const fn of p.document.listeners.input) fn({ type: "input", target: p.body }); p.fireWindow("pagehide"); for (const k of Object.keys(b.storage)) delete b.storage[k]; Object.assign(b.storage, after); p.fireWindow("pageshow", { persisted });
    assert.deepEqual(p.errors, []); return [p.reloads(), ...p.history.replaced];
  };
  assert.deepEqual(await back({}, { [LANG]: "de" }), [1]); assert.deepEqual(await back({ [LANG]: "de" }, { [LANG]: "en" }), [1]); assert.deepEqual(await back({ [TOKEN]: token("en") }, { [TOKEN]: token("de"), [LANG]: "en" }), [1], "die Wahl steht im Konto");
  assert.deepEqual(await back({ [TOKEN]: token("en") }, { [TOKEN]: token("en", "de"), [LANG]: "de" }), [1], "seither verlangte eine Adresse Deutsch; das Konto hat weiter Englisch");
  assert.deepEqual(await back({ [TOKEN]: token("en") }, { [TOKEN]: token("en", "de"), [LANG]: "de" }, { search: "?lang=de" }), [0, "/modules#a"], "die Adresse dieser Seite verlangte Deutsch, und seither hat niemand etwas anderes verlangt");
  assert.deepEqual(await back({}, { [LANG]: "en" }, { search: "?lang=de&area=x" }), [1, "/modules?area=x#a"], "die Adresse nennt noch die alte Sprache und gälte wieder");
  for (const [why, args] of Object.entries({ "nichts gewählt": [{}, {}], "dieselbe Wahl": [{ [LANG]: "de" }, { [LANG]: "de" }], "gewählt ist, was dasteht": [{}, { [LANG]: "en" }], "getippt": [{}, { [LANG]: "de" }, { typed: true }], "nicht aufbewahrt": [{}, { [LANG]: "de" }, { persisted: false }],
    "eine Sprache, die nicht an ist": [{}, { [LANG]: "es" }], "geleert: das macht theme.js": [{ [LANG]: "de" }, {}],
    "die Docs nennen die Sprache in der Adresse": [{}, { [LANG]: "de" }, { fixed: true }],
    // Den Text hatte der Browser selbst wieder eingesetzt, ohne ein Ereignis: nach zehn Seiten hält er die Seite nicht mehr bereit und lädt sie neu, mit dem Text (siebter Leser).
    "der Browser hat Text wieder eingesetzt": [{}, { [LANG]: "de" }, { field: (p, f) => { f.value = "Vor dem Weggehen geschrieben."; } }], "die Seite weiss selbst, dass etwas offen ist": [{}, { [LANG]: "de" }, { field: (p) => { p.window.__typed = () => true; } }] })) assert.deepEqual(await back(...args), [0], why);
  assert.deepEqual(await back({}, { [LANG]: "de" }, { field: () => {} }), [1], "ein leeres Feld hält nichts auf");
});

// «Zurück» lud eine Adresse mit ?lang=en noch einmal, und sie überschrieb die Wahl, die seither getroffen war (2026-12-28).
const shut = { getItem() { throw new Error("zu"); }, setItem() { throw new Error("zu"); }, removeItem() { throw new Error("zu"); } };   // ein Browser, der nichts speichert
const german = (body) => body.parentNode.setAttribute("data-i18n-on", "en,de"), marke = (more) => JSON.stringify({ token: "t", expires: new Date(Date.now() + 864e5).toISOString(), ...more });
test("i18n.js: ist die verlangte sprache gemerkt, steht sie nicht mehr in der adresse; wo sie sonst verloren wäre, bleibt sie", async () => {
  const LANG = "entrosana-app:lang";
  const open = async (search, store = {}, { fixed = false, globals = {} } = {}) => {
    const p = await page({ script: "assets/i18n.js", path: "/modules", search, hash: "#a", store, state: { von: 3 }, globals: { CustomEvent: class {}, fetch: () => new Promise(() => {}), ...globals }, prepare: (body) => { german(body); if (fixed) body.parentNode.setAttribute("data-i18n-fixed", "en"); } });
    assert.deepEqual(p.errors, []); assert.deepEqual(p.history.state, { von: 3 }, "der Vermerk im Verlauf bleibt"); return [p.window.I18N.lang, p.storage[LANG], p.history.replaced, p.reloads()];
  };
  assert.deepEqual(await open("?lang=de&area=x"), ["de", "de", ["/modules?area=x#a"], 0]); assert.deepEqual(await open("?area=x&lang=EN", { [LANG]: "de" }), ["en", "en", ["/modules?area=x#a"], 0]);
  assert.deepEqual(await open("?lang=de", { [TOKEN]: marke({ ui_lang: "de" }) }), ["de", "de", ["/modules#a"], 0], "das Konto hat dieselbe"); assert.deepEqual(await open("?lang=de", { [TOKEN]: marke({ ui_lang: null }) }), ["de", "de", ["/modules#a"], 0], "das Konto hat keine");
  assert.deepEqual(await open("?lang=de", { [TOKEN]: marke({ ui_lang: "en" }) }), ["de", "de", ["/modules#a"], 0], "das Konto hat eine andere: auf diesem Gerät gilt die verlangte weiter");
  assert.deepEqual(await open("?lang=de", {}, { globals: { localStorage: shut } }), ["de", undefined, [], 0], "gemerkt ist nichts"); assert.deepEqual(await open("?lang=es"), ["en", undefined, [], 0], "eine Sprache, die nicht an ist");
  assert.deepEqual(await open("?lang=de", {}, { fixed: true }), ["en", undefined, [], 0], "die Docs nennen die Sprache in der Adresse"); assert.deepEqual(await open("?area=x"), ["en", undefined, [], 0]);
});

// Zwei Stellen, die niemand bewachte (dritte Durchsicht): der Knopf der Sprache, in der die Seite schon steht, und die Adresse beim Neuladen.
test("i18n.js: steht die sprache noch in der adresse, weil der browser nichts speichert, nimmt jede wahl sie heraus, auch die der seite selbst", async () => {
  for (const [to, loads] of [["en", 1], ["de", 0]]) {   // die Seite steht schon auf Deutsch: DE lädt nichts
    const p = await page({ script: "assets/i18n.js", path: "/modules", search: "?lang=de&area=x", hash: "#a", clock: true, globals: { CustomEvent: class {}, localStorage: shut }, prepare: german, api: { "GET /assets/i18n/de.json": () => [200, {}] } });
    await p.settle(); assert.deepEqual([p.window.I18N.lang, p.history.replaced], ["de", []]); p.window.I18N.set(to); await p.settle(); assert.deepEqual([p.history.replaced, p.reloads()], [["/modules?area=x#a"], loads], to);
  }
});

// Wer angemeldet einem Verweis in eine andere Sprache folgte, stand mit dem nächsten Klick wieder in der des Kontos (2026-12-30). Es gilt, was auf diesem Gerät zuletzt verlangt wurde, ob mit
// dem Umschalter oder mit einer Adresse. Dem Konto gehört nur, was jemand im Umschalter wählt: einen Verweis kann jemand anderes geschickt haben.
test("i18n.js: verlangt eine adresse eine andere sprache als die des kontos, gilt sie auf diesem gerät weiter, bis jemand etwas anderes verlangt; das konto erfährt nichts davon", async () => {
  const b = sameBrowser({ [TOKEN]: marke({ ui_lang: "de", name: "Anna" }) }); let account = "de";
  // Eine Seite in diesem Browser: ihre Sprache, die Marke danach (die des Kontos, die verlangte), was ans Konto ging, die Adresse ohne ?lang=, wie oft sie lud. hears: das Konto nennt seine Sprache, wie auf /me.
  const open = async (address, { set = null, hears = false, on = "en,de,es" } = {}) => { const [path, search] = address.split("?");
    const p = await page({ script: "assets/i18n.js", path, search: search ? "?" + search : "", browser: b, clock: true, globals: { CustomEvent: class {} }, prepare: (body) => body.parentNode.setAttribute("data-i18n-on", on),
      api: { "GET /api/me": () => [200, { ui_lang: account }], "PATCH /api/me": (r) => { account = r.body.ui_lang; return [200, { ok: true }]; }, "GET /assets/i18n/de.json": () => [200, {}], "GET /assets/i18n/es.json": () => [200, {}] } });
    if (hears) p.window.I18N.heard(account); if (set) p.window.I18N.set(set); await p.settle(); await p.advance(2000); assert.deepEqual(p.errors, []); const m = JSON.parse(b.storage[TOKEN] || "{}");
    return [p.window.I18N.lang, m.ui_lang, m.ui_lang_here, p.calls.filter((c) => c.path === "/api/me").map((c) => c.method + (c.body ? " " + c.body.ui_lang : "")).join(", "), p.history.replaced.join(), p.reloads()]; };
  const link = () => open("/contribute?lang=es"), HERE = ["es", "de", "es", "", "", 0], plain = (l) => [l, l, undefined, "", "", 0];
  assert.deepEqual(await open("/contribute?lang=es&area=x"), ["es", "de", "es", "", "/contribute?area=x", 0]); for (const path of ["/contribute/docs", "/project?p=tools%2F001", "/modules", "/start"]) assert.deepEqual(await open(path), HERE, path);
  assert.equal(account, "de"); assert.equal(JSON.parse(b.storage[TOKEN]).name, "Anna"); assert.equal((await open("/tools", { on: "en,de" }))[0], "de", "eine Sprache, die nicht mehr an ist");
  // Der Umschalter geht ans Konto, wie immer: auch mit der Sprache, die es schon hat, und mit der, in der die Seite schon steht.
  assert.deepEqual(await open("/modules", { set: "de" }), ["es", "de", undefined, "PATCH de", "", 1]); assert.deepEqual(await open("/tools"), plain("de"));
  await link(); assert.deepEqual(await open("/modules", { set: "es" }), ["es", "es", undefined, "PATCH es", "", 0]); assert.deepEqual(await open("/tools"), plain("es")); assert.equal(account, "es"); await open("/tools", { set: "de" });
  // Eine Adresse verlangt die Sprache des Kontos.
  await link(); assert.deepEqual(await open("/start?lang=de"), ["de", "de", undefined, "", "/start", 0]); assert.deepEqual(await open("/tools"), plain("de"));
  // Das Konto nennt seine Sprache: dieselbe ändert nichts; eine andere wurde seither auf einem anderen Gerät gewählt.
  await link(); assert.deepEqual(await open("/me", { hears: true }), HERE); account = "en"; assert.deepEqual(await open("/me", { hears: true }), ["es", "en", undefined, "", "", 0]); assert.deepEqual(await open("/tools"), plain("en"));
  // Eine frühere Wahl, die das Konto noch nicht hat, geht noch einmal hinaus und nimmt der verlangten Sprache nichts.
  const open2 = () => { b.storage[TOKEN] = marke({ ui_lang: "de", ui_lang_open: "en", ui_lang_here: "es" }); }; open2(); assert.deepEqual(await open("/tools"), ["es", "de", "es", "GET, PATCH de", "", 0]); assert.deepEqual(await open("/tools"), HERE);
  open2(); account = "es"; assert.deepEqual(await open("/tools"), ["es", "es", undefined, "GET", "", 0]);
  // Der Vermerk gehört zur Anmeldung: abgemeldet gilt, was der Browser sich gemerkt hat, und neu angemeldet das Konto.
  account = "de"; b.storage[TOKEN] = marke({ ui_lang: "de" }); await link(); delete b.storage[TOKEN]; assert.deepEqual(await open("/tools"), ["es", undefined, undefined, "", "", 0]); b.storage[TOKEN] = marke({ ui_lang: "de" }); assert.deepEqual(await open("/tools"), plain("de"));
});

// Scheiterte das Speichern im Konto, zeigte die Seite Deutsch, bis jemand die Kontoseite öffnete: dort galt wieder die alte Sprache, ohne ein Wort (2026-12-28).
test("i18n.js: die marke sagt, ob das konto die gewählte sprache schon hat; die seite wartet darauf, höchstens anderthalb sekunden", async () => {
  const choose = async (answer, { to = "de", store = { [TOKEN]: marke({ ui_lang: "en", name: "Anna" }) } } = {}) => {
    const p = await page({ script: "assets/i18n.js", path: "/modules", store, clock: true, globals: { CustomEvent: class {} }, prepare: german, api: { "PATCH /api/me": answer, "GET /assets/i18n/de.json": () => [200, { a: "b" }] } });
    p.window.I18N.set(to); await p.settle(); const soon = p.reloads(); p.advance(1500); await p.settle();
    const mark = JSON.parse(p.storage[TOKEN] || "null"); return { soon, later: p.reloads(), lang: mark && mark.ui_lang, open: mark && mark.ui_lang_open, name: mark && mark.name, sent: p.calls.filter((c) => c.method === "PATCH").map((c) => [c.body, c.keepalive]) };
  };
  const sent = [[{ ui_lang: "de" }, true]];
  assert.deepEqual(await choose(() => [200, { ok: true }]), { soon: 1, later: 1, lang: "de", open: undefined, name: "Anna", sent });
  assert.deepEqual(await choose(() => [503, { error: "x" }]), { soon: 1, later: 1, lang: "de", open: "en", name: "Anna", sent }); assert.deepEqual(await choose(() => Promise.reject(new Error("weg"))), { soon: 1, later: 1, lang: "de", open: "en", name: "Anna", sent });
  assert.deepEqual(await choose(() => new Promise(() => {})), { soon: 0, later: 1, lang: "de", open: "en", name: "Anna", sent }, "der Dienst antwortet nicht");
  assert.deepEqual(await choose(() => [200, {}], { store: {} }), { soon: 1, later: 1, lang: null, open: null, name: null, sent: [] }, "ohne Konto");
  // Dieselbe Sprache noch einmal: nichts lädt neu, aber eine Wahl, die noch aussteht, geht hinaus.
  assert.deepEqual(await choose(() => [200, {}], { to: "en", store: { [TOKEN]: marke({ ui_lang: "en", ui_lang_open: "de", name: "Anna" }) } }), { soon: 0, later: 0, lang: "en", open: undefined, name: "Anna", sent: [[{ ui_lang: "en" }, true]] });
});

test("i18n.js: kommt die bestätigung erst, wenn eine andere sprache gewählt oder jemand anderes angemeldet ist, ändert sie nichts", async () => {
  for (const [why, now] of Object.entries({ "andere Wahl": { token: "t", ui_lang: "en", ui_lang_open: "en" }, "andere Anmeldung": { token: "u", ui_lang: "de", ui_lang_open: "en" } })) {
    let answer; const p = await page({ script: "assets/i18n.js", path: "/modules", store: { [TOKEN]: marke({ ui_lang: "en" }) }, clock: true, globals: { CustomEvent: class {} }, prepare: german, api: { "PATCH /api/me": () => new Promise((ok) => { answer = ok; }), "GET /assets/i18n/de.json": () => [200, {}] } });
    p.window.I18N.set("de"); await p.settle(); const later = marke(now); p.storage[TOKEN] = later; answer([200, { ok: true }]); await p.settle(); assert.equal(p.storage[TOKEN], later, why);
  }
});

// Dritte Durchsicht (2026-12-28): wer rasch DE, EN, DE drückte, verlor die letzte Wahl, wenn gerade sie nicht ankam: die Zusage auf die erste nahm den Vermerk weg.
test("i18n.js: rasch hintereinander gewählt: erst die zusage auf die letzte wahl nimmt den vermerk weg, und nur, wenn keine frühere mehr unterwegs ist", async () => {
  const YES = [200, { ok: true }], NO = [503, { error: "x" }], LOST = () => Promise.reject(new Error("weg")), run = async (order) => {
    const waits = [], p = await page({ script: "assets/i18n.js", path: "/modules", store: { [TOKEN]: marke({ ui_lang: "en" }) }, clock: true, globals: { CustomEvent: class {} }, prepare: german, api: { "PATCH /api/me": () => new Promise((ok) => { waits.push(ok); }), "GET /assets/i18n/de.json": () => [200, {}] } });
    for (const l of ["de", "en", "de"]) p.window.I18N.set(l); await p.settle(); assert.deepEqual(p.calls.filter((c) => c.method === "PATCH").map((c) => c.body.ui_lang), ["de", "en", "de"]);
    const seen = []; for (const [i, answer] of order) { waits[i](answer === LOST ? LOST() : answer); await p.settle(); const m = JSON.parse(p.storage[TOKEN]); assert.equal(m.ui_lang, "de"); seen.push(m.ui_lang_open); } return seen;
  };
  assert.deepEqual(await run([[0, YES], [1, YES], [2, NO]]), ["en", "en", "en"], "die letzte kam nicht an"); assert.deepEqual(await run([[0, YES], [1, YES], [2, YES]]), ["en", "en", undefined]);
  assert.deepEqual(await run([[0, YES], [2, YES], [1, YES]]), ["en", "en", "en"], "die mittlere kam zuletzt an: im Konto steht vielleicht Englisch, die nächste Seite sieht nach");
  assert.deepEqual(await run([[1, NO], [0, NO], [2, YES]]), ["en", "en", undefined]); assert.deepEqual(await run([[0, LOST], [1, LOST], [2, YES]]), ["en", "en", undefined], "eine, die nie ankam, ist nicht mehr unterwegs");
  assert.deepEqual(await run([[1, YES], [2, NO], [0, YES]]), ["en", "en", "en"], "die erste verlangte dieselbe Sprache: ihre Zusage sagt nichts über die letzte");
});

// Kam die Zusage erst, als die Seite schon neu lud, blieb der Vermerk bis zum nächsten Besuch der Kontoseite: wer dazwischen auf einem anderen Gerät wählte, bekam die alte Wahl von hier zurück.
test("i18n.js: steht die zusage aus, fragt die nächste seite das konto, gleich welche; die wahl geht nur noch einmal hinaus, wenn das konto noch die sprache von davor hat", async () => {
  const next = async (mark, answer, { path = "/modules", patch = () => [200, { ok: true }] } = {}) => {
    const p = await page({ script: "assets/i18n.js", path, store: mark ? { [TOKEN]: marke(mark) } : {}, globals: { CustomEvent: class {} }, prepare: german, api: { "GET /api/me": answer, "PATCH /api/me": patch, "GET /assets/i18n/de.json": () => [200, {}] } }); await p.settle(); assert.deepEqual(p.errors, []);
    const m = JSON.parse(p.storage[TOKEN] || "{}"), calls = p.calls.filter((c) => c.path === "/api/me"); return [m.ui_lang, m.ui_lang_open, calls.map((c) => c.method + (c.body ? " " + c.body.ui_lang : "")).join(", "), p.reloads()];
  }, has = (l) => () => [200, { ui_lang: l }], open = { ui_lang: "de", ui_lang_open: "en" }, first = { ui_lang: "de", ui_lang_open: "" };
  assert.deepEqual(await next(open, has("de")), ["de", undefined, "GET", 0], "sie war angekommen"); assert.deepEqual(await next(open, has("en")), ["de", undefined, "GET, PATCH de", 0], "sie kam nie an"); assert.deepEqual(await next(first, has(null)), ["de", undefined, "GET, PATCH de", 0], "die erste Wahl überhaupt");
  assert.deepEqual(await next(first, has("en")), ["en", undefined, "GET", 0], "ein anderes Gerät hat seither gewählt"); assert.deepEqual(await next(open, has("es")), ["es", undefined, "GET", 0]); assert.deepEqual(await next({ ui_lang: "en", ui_lang_open: "en" }, has("en")), ["en", undefined, "GET", 0], "hin und zurück");
  assert.deepEqual(await next(open, has("en"), { patch: () => [503, {}] }), ["de", "en", "GET, PATCH de", 0], "wieder nicht: die übernächste Seite versucht es noch einmal"); for (const answer of [() => [503, {}], () => [401, {}], () => Promise.reject(new Error("weg"))]) assert.deepEqual(await next(open, answer), ["de", "en", "GET", 0]);
  assert.deepEqual(await next({ ui_lang: "de" }, has("en")), ["de", undefined, "", 0], "ohne Vermerk keine Anfrage"); assert.deepEqual(await next(null, has("en")), [undefined, undefined, "", 0]); assert.deepEqual(await next(open, has("en"), { path: "/me" }), ["de", "en", "", 0], "die Kontoseite fragt selbst");
  // Antwortet das Konto erst, nachdem auf dieser Seite gewählt oder jemand anderes angemeldet ist, ist seine Auskunft überholt.
  let tell; const slow = () => new Promise((ok) => { tell = ok; }), p = await page({ script: "assets/i18n.js", path: "/modules", store: { [TOKEN]: marke(open) }, clock: true, globals: { CustomEvent: class {} }, prepare: german, api: { "GET /api/me": slow, "PATCH /api/me": () => [503, {}], "GET /assets/i18n/de.json": () => [200, {}] } });
  await p.settle(); p.window.I18N.set("en"); await p.settle(); tell([200, { ui_lang: "de" }]); await p.settle(); const m = JSON.parse(p.storage[TOKEN]); assert.deepEqual([m.ui_lang, m.ui_lang_open], ["en", "en"]);
  const q = await page({ script: "assets/i18n.js", path: "/modules", store: { [TOKEN]: marke(open) }, globals: { CustomEvent: class {} }, prepare: german, api: { "GET /api/me": slow, "GET /assets/i18n/de.json": () => [200, {}] } }); await q.settle(); const other = marke({ token: "u", ui_lang: "de", ui_lang_open: "en" }); q.storage[TOKEN] = other; tell([200, { ui_lang: "es" }]); await q.settle(); assert.equal(q.storage[TOKEN], other);
});

test("i18n.js: en tut nichts (kein abruf, keine klasse, lang bleibt), t() fällt auf englisch zurück", () => {
  const { I18N, attrs, classes, fetched } = boot({ store: { "entrosana-app:lang": "de" } });   // de gewählt, aber nicht an
  assert.equal(I18N.lang, "en"); assert.equal(fetched.length, 0); assert.equal(classes.size, 0); assert.equal(attrs.lang, undefined);
  assert.equal(I18N.locale, undefined);
  assert.equal(I18N.t("rail.tools", "Tools"), "Tools");
  assert.equal(I18N.t("x.y", "Hello {name}, {n} new", { name: "Ada", n: 3 }), "Hello Ada, 3 new");
  assert.equal(I18N.t("x.y", "Keep {missing}", {}), "Keep {missing}");
  assert.equal(I18N.t("x.y"), "x.y");                       // nie leer
  assert.equal(I18N.hint, "de");                            // Browsersprache nur als Hinweis
  assert.equal(I18N.tn("x.n", 1, "{count} task", "{count} tasks"), "1 task");
  assert.equal(I18N.tn("x.n", 1234, "{count} task", "{count} tasks"), "1234 tasks");   // wie String(n)
  assert.equal(I18N.num(1234.5), "1234.5");
  assert.equal(I18N.date("2026-12-01T10:00:00Z", "day", "2026-12-01"), "2026-12-01");    // das mitgegebene Englisch
  let ran = false; I18N.ready(() => { ran = true; }); assert.ok(ran);   // für en synchron
});

test("i18n.js: eine eingeschaltete sprache holt das wörterbuch, aus dem speicher sofort, sonst per abruf", () => {
  let b = boot({ enabled: ["en", "de"], store: { "entrosana-app:lang": "de" } });
  assert.equal(b.I18N.lang, "de"); assert.equal(b.attrs.lang, "de"); assert.ok(b.classes.has("i18n-wait"));
  assert.deepEqual(b.fetched, ["/assets/i18n/de.json?v=v1"]);
  let ran = false; b.I18N.ready(() => { ran = true; }); assert.ok(!ran);   // wartet auf das Wörterbuch
  const d = { "rail.tools": tr("Werkzeuge", "Tools"), "top.search": "Suche", "x.empty": "", "x.old": tr("Alt", "Old English") };
  b = boot({ enabled: ["en", "de"], store: cache("de", d) });
  assert.equal(b.fetched.length, 0);
  assert.equal(b.I18N.t("rail.tools", "Tools"), "Werkzeuge"); assert.equal(b.I18N.t("top.search", "Search"), "Suche");
  assert.equal(b.I18N.t("x.empty", "Empty"), "Empty");       // leere Übersetzung zählt nicht
  assert.equal(b.I18N.t("x.none", "Missing"), "Missing");
  assert.equal(b.I18N.t("x.old", "New English"), "New English");   // veraltet: Englisch
  ran = false; b.I18N.ready(() => { ran = true; }); assert.ok(ran);
  assert.equal(boot({ enabled: ["en", "de"], stale: "show", store: cache("de", d) }).I18N.t("x.old", "New English"), "Alt");   // SHOW_STALE
  b = boot({ enabled: ["en", "de"], version: "v2", store: cache("de", d) });
  assert.deepEqual(b.fetched, ["/assets/i18n/de.json?v=v2"]);   // anderer Stand: neu holen
});

// Was der Dienst sagt, in der Sprache der Seite (T9, 2026-12-28; die Liste steht in api/messages.mjs).
test("i18n.js: said() macht aus der antwort des dienstes einen satz: auf deutsch mit wörterbuch, sonst englisch, nie der schlüssel", () => {
  const nested = { error: "link 3: the address must begin with https://", say: { key: "msg.link.https", text: "{what} must begin with https://", vars: { what: { key: "msg.at.linkAddress", text: "link {n}: the address", vars: { n: 3 } } } } };
  const several = { error: "publication blocked: title missing; x", say: { key: "msg.publish.blocked", text: "it cannot be published yet: {why}", vars: { why: [{ key: "msg.publish.title", text: "its title is missing" }, "x"] } } };
  const long = { error: "text must be 20 to 2000 characters", say: { key: "msg.textLength", text: "the text must have {a} to {n} characters", vars: { a: 20, n: 2000 } } };
  const en = boot().I18N;
  assert.equal(en.said(nested), "link 3: the address must begin with https://"); assert.equal(en.said(several), "it cannot be published yet: its title is missing; x"); assert.equal(en.said(long), "the text must have 20 to 2000 characters");
  assert.equal(en.said({ error: "bad json" }), "bad json"); assert.equal(en.said({ status: "200 · 52 ms" }), "200 · 52 ms"); assert.equal(en.said({}), ""); assert.equal(en.said(null), "");
  assert.equal(en.sentence("link 3: x"), "Link 3: x."); assert.equal(en.sentence("Ready?"), "Ready?"); assert.equal(en.sentence(""), "");
  const d = { "msg.link.https": tr("{what}: muss mit https:// beginnen", "{what} must begin with https://"), "msg.at.linkAddress": tr("Link {n}, Adresse", "link {n}: the address"), "msg.textLength": tr("der Text muss {a} bis {n} Zeichen haben", "the text must have {a} to {n} characters"),
    "msg.publish.blocked": tr("noch nicht möglich: {why}", "it cannot be published yet: {why}"), "msg.raw": tr("die Plattform antwortete: «{error}»", "the platform answered: «{error}»"), "msg.state.first": tr("alt", "an older English") };
  const de = boot({ enabled: ["en", "de"], store: cache("de", d) }).I18N;
  assert.equal(de.said(nested), "Link 3, Adresse: muss mit https:// beginnen"); assert.equal(de.said(several), "noch nicht möglich: its title is missing; x");   // ein Teil ohne Übersetzung bleibt englisch
  assert.match(de.said(long), /^der Text muss 20 bis 2[’']000 Zeichen haben$/);   // das Zeichen dazwischen kommt aus der Node-Version
  // Ein Text nur für Programme bekommt einen Satz davor; ein Stand ohne Satz («200 · 52 ms») ist in jeder Sprache derselbe.
  assert.equal(de.said({ error: "bad json" }), "die Plattform antwortete: «bad json»"); assert.equal(de.said({ status: "200 · 52 ms" }), "200 · 52 ms");
  assert.equal(de.said({ status: "waiting for the first heartbeat", say: { key: "msg.state.first", text: "waiting for the first heartbeat" } }), "waiting for the first heartbeat");   // veraltete Übersetzung
});

test("i18n.js: ?lang= gilt und wird gemerkt, das konto vor dem gerät, browsersprache nur mit data-i18n-auto", () => {
  let b = boot({ enabled: ["en", "de"], search: "?lang=de" });
  assert.equal(b.I18N.lang, "de"); assert.equal(b.store["entrosana-app:lang"], "de");
  b = boot({ enabled: ["en"], search: "?lang=de" });         // nicht an: nichts
  assert.equal(b.I18N.lang, "en"); assert.equal(b.store["entrosana-app:lang"], undefined);
  const tok = JSON.stringify({ token: "x", expires: "2999-01-01T00:00:00Z", ui_lang: "es" });
  b = boot({ enabled: ["en", "de", "es"], store: { "entrosana-app:lang": "de", "entrosana-app:token": tok } });
  assert.equal(b.I18N.lang, "es");
  b = boot({ enabled: ["en", "de"], store: { "entrosana-app:lang": "de", "entrosana-app:token": tok } });   // es nicht an
  assert.equal(b.I18N.lang, "de");
  const old = JSON.stringify({ token: "x", expires: "2000-01-01T00:00:00Z", ui_lang: "es" });
  b = boot({ enabled: ["en", "de", "es"], store: { "entrosana-app:token": old } });   // abgelaufen
  assert.equal(b.I18N.lang, "en");
  assert.equal(boot({ enabled: ["en", "de"] }).I18N.lang, "en");                 // Browser de, aber AUTO aus
  assert.equal(boot({ enabled: ["en", "de"], auto: true }).I18N.lang, "de");
  assert.equal(boot({ enabled: ["en", "de"], auto: true, store: { "entrosana-app:lang": "en" } }).I18N.lang, "en");   // gewählt schlägt Browser
});

// Setzte jemand die Werte nacheinander ein, füllte der zweite einen Platzhalter, den eine Person in ihren Namen oder Titel geschrieben hat.
test("i18n.js und die briefe: was wie ein platzhalter aussieht, bleibt in den worten einer person stehen", () => {
  const v = { name: "{title} $& {count}", title: "{name} $1" }, want = "{title} $& {count}: {name} $1";
  const de = boot({ enabled: ["en", "de"], store: cache("de", { "x.y": tr("{name}: {title}", "{name}, {title}") }) }).I18N;
  assert.equal(de.t("x.y", "{name}, {title}", v), want); assert.equal(boot().I18N.t("x.y", "{name}: {title}", v), want); assert.equal(boot().I18N.tn("x.n", 2, "{count} {name}", "{count} {name}", { name: "{count}" }), "2 {count}");
  const m = compose("decision", "en", { id: 7, title: "{id} {reason}", what: "rejected", reason: "{title} {id}", url: "", site: "https://entrosana.app" }); assert.match(m.text, /\{id\} \{reason\}/); assert.match(m.text, /\{title\} \{id\}/);
  const i = compose("invite", "de", { inviter: "{message}", message: "{inviter} {url}", link: "https://entrosana.app/me?verify=a" }); assert.match(i.subject, /\{message\}/); assert.match(i.text, /\{inviter\} \{url\}/);
});
test("i18n.js: mehrzahl, zahlen und daten in de-CH und es-419", () => {
  const d = { "x.n.one": tr("{count} Aufgabe", "{count} task"), "x.n.other": tr("{count} Aufgaben", "{count} tasks") };
  const de = boot({ enabled: ["en", "de"], store: cache("de", d) }).I18N;
  assert.equal(de.locale, "de-CH");
  assert.equal(de.tn("x.n", 1, "{count} task", "{count} tasks"), "1 Aufgabe");
  assert.equal(de.tn("x.n", 1234, "{count} task", "{count} tasks"), new Intl.NumberFormat("de-CH").format(1234) + " Aufgaben");   // 1’234 im Browser, je nach ICU
  assert.equal(de.tn("x.m", 2, "{count} file", "{count} files"), "2 files");     // ohne Übersetzung: englisch, Zahl lokal
  assert.equal(de.date("2026-12-01", "day", "2026-12-01"), "01.12.2026");
  assert.equal(de.date(new Date(2026, 11, 1, 9, 5), "minute"), "01.12.2026, 09:05");   // die Uhr dessen, der liest (G1): times.test.mjs
  assert.equal(de.date("kaputt", "day", "kaputt"), "kaputt");
  const es = boot({ enabled: ["en", "es"], store: cache("es", {}) }).I18N;
  assert.equal(es.locale, "es-419");                                            // lateinamerikanisch (Eigentümer 2026-12-01)
  assert.equal(es.date("2026-12-01", "day", "2026-12-01"), "01/12/2026");      // Datum wie in es-ES
  assert.equal(es.date(new Date(2026, 11, 1, 9, 5), "minute"), "01/12/2026, 09:05");
  assert.equal(es.num(4000), "4000");                                           // nie «4,000»: das liest sich in vielen Ländern als vier (2026-12-29)
  assert.equal(es.num(12345.67), "12345.67");                                   // es-ES: 12.345,67
  assert.equal(es.num(0.35, { style: "percent" }), "35%");                      // es-ES: 35 %
  assert.equal(es.tn("x.n", 1234, "{count} task", "{count} tasks"), "1234 tasks");
  const en = boot({ enabled: ["en", "es"] }).I18N;                               // Englisch bleibt String(n) und das mitgegebene Datum
  assert.equal(en.num(1234.5), "1234.5");
  assert.equal(en.date("2026-12-01", "day", "2026-12-01"), "2026-12-01");
});

test("i18n.js: katalog und checklisten werden beim zuweisen übersetzt, beiträge nie; schlüssel wie im werkzeug", () => {
  const cat = { modules: { title: "Modules", tracks: [{ id: "available", name: "Available now", short: "now" }],
    list: [{ slug: "a-b", track: "available", title: "Value System", facts: [["What", "Nothing"]], downloads: [{ files: [["Slides", "https://x/y.pdf"]] }] },
           { slug: "c", track: "contributed", title: "Garden lab" }] } };
  const keys = []; contentKeys("cat", cat, (k, t) => keys.push(k + "=" + t));
  assert.deepEqual(keys, ["cat.modules.title=Modules", "cat.modules.tracks.available.name=Available now", "cat.modules.tracks.available.short=now",
    "cat.modules.a-b.title=Value System", "cat.modules.a-b.facts.0.0=What", "cat.modules.a-b.facts.0.1=Nothing", "cat.modules.a-b.downloads.0.files.0.0=Slides"]);
  const d = { "cat.modules.a-b.title": tr("Wertesystem", "Value System"), "cat.modules.c.title": tr("Gartenlabor", "Garden lab"), "seed.hub.001.steps.0.t": tr("Lesen", "Read") };
  const b = boot({ enabled: ["en", "de"], store: cache("de", d) });
  const rt = []; b.I18N.contentKeys("cat", cat, (k, t) => rt.push(k + "=" + t));
  assert.deepEqual(rt, keys);                                // Laufzeit und Werkzeug zählen gleich
  b.win.__catalogue = JSON.parse(JSON.stringify(cat));
  assert.equal(b.win.__catalogue.modules.list[0].title, "Wertesystem");
  assert.equal(b.win.__catalogue.modules.list[0].__en.title, "Value System");
  assert.equal(b.win.__catalogue.modules.list[1].title, "Garden lab");   // Beitrag bleibt
  b.win.__seeds = { "hub/001": { section: "hub", title: "Docs", steps: [{ t: "Read", n: "Note" }] } };
  assert.equal(b.win.__seeds["hub/001"].steps[0].t, "Lesen");
  // Am echten Katalog: dieselben Schlüssel aus Laufzeit und Werkzeug.
  for (const [file, name, kind] of [["assets/catalogue.js", "__catalogue", "cat"], ["assets/seeds.js", "__seeds", "seed"]]) {
    const data = readGlobal(join(ROOT, file), name), a = [], z = [];
    contentKeys(kind, data, (k) => a.push(k)); boot().I18N.contentKeys(kind, data, (k) => z.push(k));
    assert.deepEqual(z, a, file);
  }
});

test("i18n-html: text, erster eigener textknoten, grössenhülle, geleertes feld, attribute, entitäten, svg", () => {
  const html = `<title data-i18n="p.title">A &amp; B</title><a class="x" data-i18n="rail.tools" href="/t"><span><svg><text>no</text></svg></span> Tools
    <span class="rail__count">2</span></a><button aria-label="Search the Hub" data-i18n-attr="aria-label:top.searchLabel;title:top.missing"><span data-i18n="top.search">Search</span></button>
    <span class="crumb" data-i18n="crumb.a">Contribute <i>/</i> <b data-i18n="crumb.b">Status</b></span><p data-i18n="p.empty"><b>only child</b></p>
    <h2 data-i18n="p.fs"><span class="fs-lg">Big</span></h2><p data-i18n="p.leer" hidden data-leer><!--leer--></p>`;
  const got = Object.fromEntries(fromHtml(html, "x.html").map((e) => [e.key, e.error ? "ERR " + e.error : e.text]));
  assert.deepEqual(got, { "p.title": "A & B", "rail.tools": "Tools", "top.searchLabel": "Search the Hub", "top.missing": "ERR attribute title missing",
    "top.search": "Search", "crumb.a": "Contribute", "crumb.b": "Status", "p.empty": "ERR no text", "p.fs": "Big" });
});

test("i18n-html: data-i18n-rich, marken umordnen, zahlen undurchsichtig, ohne übersetzung byte-gleich", () => {
  const html = `<p data-i18n-rich="a.p">Read the <a href="/g" title="Guide" data-i18n-attr="title:a.g">guidelines</a> first,<br>then <b>go</b> (<span id="n">3</span>).</p>`;
  const src = richSource(html, parse(html).kids[0]);
  assert.equal(src, "Read the <0>guidelines</0> first,<1/>then <2>go</2> (<3/>).");
  assert.deepEqual(extract(html).map((e) => e.key + "=" + e.text), [`a.p=${src}`, "a.g=Guide"]);
  assert.equal(apply(html, () => null), html);
  const d = { "a.p": tr("Zuerst<1/>die <0>Regeln</0> lesen, dann <2>los</2> (<3/>).", src), "a.g": tr("Leitfaden", "Guide") };
  assert.equal(apply(html, lookupOf(d)), `<p data-i18n-rich="a.p">Zuerst<br>die <a href="/g" title="Leitfaden" data-i18n-attr="title:a.g">Regeln</a> lesen, dann <b>los</b> (<span id="n">3</span>).</p>`);
  const bad = { "a.p": tr("Ohne Marken", src) };
  assert.equal(apply(html, lookupOf(bad)), html);             // Marken fehlen: Englisch bleibt
});

test("i18n-extract: t() und tn() in skripten, kommentare übersprungen, englisch muss ein literal sein", () => {
  const js = `/* Beispiel: t("ex.ample", "No") */ var a = t("a.one", "One \\"q\\" {n}", { n: 1 }); I18N.t("a.two", "Two"); I.t("a.three", "Three");
    x.t("not.this", "Nope"); t("a.bad", "x" + y); t("a.var", label); tn("a.n", list.length, "{count} item", "{count} items"); I.tn("a.m", f(x), "one", "many");
    tn("a.loose", n, one, other);`;
  const got = fromJs(js, "assets/x.js").map((e) => [e.key, e.error || e.text]);
  assert.deepEqual(got, [["a.one", 'One "q" {n}'], ["a.two", "Two"], ["a.three", "Three"], ["a.var", "English is not a string literal"],
    ["a.bad", "English is concatenated; use {placeholders}"], ["a.n.one", "{count} item"], ["a.n.other", "{count} items"], ["a.m.one", "one"], ["a.m.other", "many"],
    ["tn.call", "1 tn() call(s) without literal one/other or with a complex count expression"]]);
});

test("i18n-extract: ein «/*» in einer zeichenkette, einem suchmuster oder hinter // beginnt keinen kommentar", () => {
  const js = String.raw`f.accept = "image/*"; t("b.one", "One"); // assets/*.js, t("b.two", "Two")
    g.accept = 'video/*'; t("b.three", "Three"); s.replace(/["'/*]/g, ""); h.accept = "audio/*"; t("b.four", "Four"); /* t("b.no", "No")
    t("b.never", "Never") "*/ t("b.five", "Five"); return /"\/*/.test(s) ? t("b.six", "Six") : "";`;
  const got = fromJs(js, "assets/x.js");
  assert.deepEqual(got.map((e) => e.key), ["b.one", "b.two", "b.three", "b.four", "b.five", "b.six"]); assert.deepEqual(got.map((e) => e.line), [1, 1, 2, 2, 3, 3], "die Zeilen bleiben gezählt");
});

// Ohne das Werkzeug gezählt: am 27.12. fehlten 44 Texte der Kontoseite in der Liste, und keine Prüfung merkte es. Geprüft werden
// nur die Schlüssel, nicht der Text (siehe oben).
test("i18n: jeder schlüssel, den die seiten und skripte benutzen, steht in der liste für die übersetzung", () => {
  const list = JSON.parse(readFileSync(join(ROOT, "assets", "i18n", "en.json"), "utf8")), missing = new Set(); let n = 0;
  const need = (key, file) => { n++; if (!list[key]) missing.add(`${file}: ${key}`); }, read = (f) => readFileSync(join(ROOT, f), "utf8"), KEY = String.raw`[a-z][a-zA-Z0-9]*(?:\.[a-zA-Z0-9_-]+)+`;
  for (const f of [...readdirSync(ROOT).filter((f) => f.endsWith(".html")), "docs-site/shell.html", "atrium-site/shell.html"]) for (const m of read(f).matchAll(/\sdata-i18n(-rich|-attr)?="([^"]*)"/g))
    for (const p of m[2].split(";")) need(m[1] === "-attr" ? p.slice(p.indexOf(":") + 1) : p, f);
  for (const f of [...readdirSync(join(ROOT, "assets")).filter((f) => f.endsWith(".js")).map((f) => "assets/" + f), "docs-render.mjs"]) for (const m of read(f).matchAll(new RegExp(String.raw`\bt(n?)\(\s*"(${KEY})"`, "g")))
    for (const end of m[1] ? [".one", ".other"] : [""]) need(m[2] + end, f);
  assert.deepEqual([...missing], []); assert.ok(n > 2000, "nur " + n + " Stellen gefunden");
});

test("i18n-extract und -check: sammlung, widersprüche, missing, stale, invalid, orphan, zwei wörterbücher", async () => {
  const dir = mkdtempSync(join(tmpdir(), "entrosana-i18n-"));
  try {
    mkdirSync(join(dir, "assets", "i18n"), { recursive: true }); mkdirSync(join(dir, "api", "i18n"), { recursive: true });
    writeFileSync(join(dir, "a.html"), `<a data-i18n="rail.tools">Tools</a><b data-i18n="top.search">Search</b>`);
    writeFileSync(join(dir, "b.html"), `<a data-i18n="rail.tools">Tools</a>`);
    writeFileSync(join(dir, "assets", "x.js"), `t("x.hello", "Hello {name}");`);
    writeFileSync(join(dir, "assets", "catalogue.js"), `window.__catalogue = { tools: { title: "Tools", list: [{ slug: "a", track: "x", title: "A tool" }] } };`);
    writeFileSync(join(dir, "api", "mails.mjs"), `export const MAIL_EN = { "mail.hi.subject": "Hi {name}" };`);
    let r = await collect(dir);
    assert.deepEqual(r.errors, []);
    assert.deepEqual(Object.keys(r.entries), ["cat.tools.a.title", "cat.tools.title", "mail.hi.subject", "rail.tools", "top.search", "x.hello"]);
    assert.deepEqual(r.entries["rail.tools"], { text: "Tools", src: hashOf("Tools"), where: ["a.html", "b.html"], part: "shell", bundle: "ui", how: "text", ctx: "a", at: "a.html:1" });
    assert.equal(r.entries["cat.tools.a.title"].part, "content");
    assert.equal(r.entries["mail.hi.subject"].bundle, "mail");
    writeFileSync(join(dir, "assets", "i18n", "de.json"), JSON.stringify({
      "rail.tools": tr("Werkzeuge", "Tools"), "top.search": tr("Suche", "Find"), "x.hello": tr("Hallo {nom}", "Hello {name}"), "gone.key": "Weg", "mail.hi.subject": tr("Hallo {name}", "Hi {name}") }));
    writeFileSync(join(dir, "api", "i18n", "de.json"), JSON.stringify({ "mail.hi.subject": tr("Hallo {name}", "Hi {name}") }));
    const c = await check(dir);
    assert.equal(c.enStale, true);
    const de = c.report.de;
    assert.deepEqual([de.ok.sort(), de.missing.sort(), de.stale, de.orphan.sort()], [["mail.hi.subject", "rail.tools"], ["cat.tools.a.title", "cat.tools.title"], ["top.search"], ["gone.key", "mail.hi.subject"]]);
    assert.deepEqual(de.invalid.map((i) => i.key), ["x.hello"]);   // falscher Platzhalter
    assert.deepEqual(compare(r.entries, { "rail.tools": "Werkzeuge" }).stale, ["rail.tools"]);   // ohne src: veraltet
    writeFileSync(join(dir, "b.html"), `<a data-i18n="rail.tools">Werkzeuge</a>`);   // Konsole schrieb nur eine Seite um
    r = await collect(dir);
    assert.equal(r.errors.length, 1); assert.match(r.errors[0], /rail\.tools.*differs/);
  } finally { rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); }
});

// Nur die Form der Schlüssel an den echten Seiten; ob jeder Text einen hat, prüft node tools/i18n-lint.mjs
// (kein Test: eine Zeile, die die Konsole mit <br> teilt, darf den Neustart der API nicht aufhalten).
test("i18n: schlüssel in den echten seiten sind wohlgeformt, wörterbücher sind json", async () => {
  for (const f of readdirSync(ROOT).filter((f) => f.endsWith(".html"))) {
    const src = readFileSync(join(ROOT, f), "utf8");
    for (const m of src.matchAll(/\sdata-i18n(?:-rich)?="([^"]*)"/g)) assert.match(m[1], KEY_RE, f);
    for (const m of src.matchAll(/\sdata-i18n-attr="([^"]*)"/g)) for (const p of m[1].split(";")) assert.match(p, /^[a-z-]+:[a-z][a-zA-Z0-9]*(\.[a-zA-Z0-9_-]+)+$/, f);
  }
  for (const dir of [join(ROOT, "assets", "i18n"), join(ROOT, "api", "i18n")]) if (existsSync(dir))
    for (const f of readdirSync(dir).filter((f) => f.endsWith(".json"))) assert.equal(typeof JSON.parse(readFileSync(join(dir, f), "utf8")), "object", f);
});
