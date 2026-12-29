// words.test.mjs — was der Dienst als Kürzel oder als feste englische Zeile speichert, steht auf der Seite als Wort in ihrer Sprache
// (T9e bis T9h, K5, K11, K14, G6 und D7 der Durchsichten vom 2026-12-27 und 28): Gebiete, Rollen, der Titel eines Moduls unter «My work», die festen
// Zeilen an einem Modul von Beitragenden, «(erased)». Die Worte einer Person werden nie übersetzt.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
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
const DE = { "status.area.social": "Soziales", "status.area.natureBased": "Natur", "status.area.technical": "Technik", "status.area.other": "Anderes", "me.erased": "(gelöscht)", "review.standing.contributor": "Beitragende", "review.standing.reviewer": "Prüfende",
  "me.standing.contributor": "Beitragende", "cat.modules.value-system.title": "Dein Titel", "me.id.since": "{standing} · seit {date}" };

// Der Katalog in i18n.js selbst, mit einer Übersetzung zu jedem festen Text.
function german(catalogue) {
  const dict = {}; for (const k of Object.keys(EN)) if (/^(contributed|status\.area)\./.test(k)) dict[k] = { text: "DE " + EN[k].text, src: hashOf(EN[k].text) };
  const store = { "entrosana-app:lang": "de", "entrosana-app:i18n:de": JSON.stringify({ v: "v1", d: dict }) }, attrs = { "data-i18n-v": "v1", "data-i18n-on": "en,de" }, window = { addEventListener() {} };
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
  assert.deepEqual(JSON.parse(JSON.stringify(e.downloads)), [{ lang: "DE Files", files: [["Plan", "https://example.org/plan.pdf"]] }]);   // die Überschrift, nicht der Name der Datei
  // Mehrere Beitragende: by zählt alle auf, die Zeile nennt weiter die erste Person. Ein Teil eines Namens ist kein Name.
  const line = (by, name = "Anna Meier") => german({ modules: { title: "Modules", tracks: [], list: [{ ...made, by, facts: [["Contributed by", name]] }] } })[0].facts[0].join(": ");
  for (const by of ["Anna Meier, Nemo Muster", "Nemo Muster, Anna Meier", "Olga, Anna Meier, Nemo"]) assert.equal(line(by), "DE Contributed by: Anna Meier", by);
  assert.equal(line("Meier, Anna, Nemo", "Meier, Anna"), "DE Contributed by: Meier, Anna"); assert.equal(line("Anna Meierhans, Nemo"), "Contributed by: Anna Meier"); assert.equal(line("Nemo", ""), "Contributed by: ");
  // Dieselben Worte an einem Eintrag, der nicht von Beitragenden kommt, sind keine festen Zeilen des Dienstes.
  const ours = { ...made, track: "onrequest" }; assert.deepEqual(JSON.parse(JSON.stringify(german({ modules: { title: "Modules", tracks: [], list: [ours] } })[0])), JSON.parse(JSON.stringify(ours)));
  // Hat die Person eine Zeile geändert, ist es ihr Text; ein eigener «Status» oder «Area» bleibt.
  const own = { ...made, who: "social · for a school class", meta: "one afternoon", facts: [["Area", "30 square metres"], ["Status", "tried twice"], ["Contributed by", "the whole class"], ["Tools", "spade"]] };
  const [o] = german({ modules: { title: "Modules", tracks: [], list: [own] } }); assert.deepEqual([o.who, o.meta, JSON.parse(JSON.stringify(o.facts))], [own.who, own.meta, own.facts]);
  // Die Einträge, die heute im Katalog stehen: keine feste Zeile bleibt englisch, und die Datei selbst ist unberührt.
  const real = readGlobal(join(ROOT, "assets", "catalogue.js"), "__catalogue"), list = german(real).filter((x) => x.track === "contributed"); assert.ok(list.length >= 2);
  for (const x of list) { assert.match(x.who, /^DE /, x.slug); assert.match(x.meta, /^DE /, x.slug); for (const f of x.facts) if (/^(DE )?(Area|Contributed by|Status|Record trail)$/.test(f[0])) assert.match(f[0], /^DE /, x.slug); for (const g of x.downloads || []) assert.notEqual(g.lang, "Files", x.slug); }
});

test("team: gebiete und rollen stehen als wort da, in der liste, auf der seite eines vorschlags und bei den mitgliedern", async () => {
  const item = { id: 7, title: "Garten", status: "confirmed", area: "nature-based", created: "2026-12-01T10:00:00.000Z", actor_id: 2, files: [], records: [], checks: [], trail_ok: null };
  const open = (search, api, words) => page({ script: "assets/review.js", hosts: ["review"], path: "/review", search, store: signed("owner"), words, api });
  let p = await open("", { "GET /api/contributions": () => [200, { ok: true, items: [item] }] }, DE); assert.deepEqual(p.errors, []); assert.match(p.text(), /GartenNatur/); assert.doesNotMatch(p.text(), /nature-based/);
  p = await open("?c=7", { "GET /api/contributions/7": () => [200, { ok: true, item }] }, DE); assert.deepEqual(p.errors, []); assert.match(p.text(), /AreaNatur/); assert.doesNotMatch(p.text(), /nature-based/);
  const members = () => [200, { ok: true, items: [{ id: 5, kind: "email", name: "(erased)", email: null, created: "2026-12-01T10:00:00.000Z", standing: "contributor", roles: ["contributor", "reviewer"], langs: [] }] }];
  p = await open("?tab=members", { "GET /api/actors": members }, DE); assert.deepEqual(p.errors, []); assert.match(p.text(), /\(gelöscht\)/); assert.match(p.text(), /roles: Beitragende, Prüfende/);
  p = await open("?tab=members", { "GET /api/actors": members }, null); assert.match(p.text(), /\(erased\)/); assert.match(p.text(), /roles: contributor, reviewer/);
});

test("konto: «My work» nennt das modul wie der katalog, das gebiet als wort; eine gelöschte adresse steht in der sprache da", async () => {
  const me = { id: 1, name: "Anna", email: "anna@example.org", created: "2026-12-01T10:00:00.000Z", standing: "contributor", roles: ["contributor"], profile: {}, ui_lang: null };
  const open = async (words) => { const p = await page({ script: "assets/me.js", hosts: ["me"], path: "/me", store: signed("contributor"), words, api: { "GET /api/me": () => [200, me], "GET /api/me/journal": () => [200, none], "GET /api/me/files": () => [200, { ...none, used: 0, quota: 1, max_file: 1 }],
    "GET /api/me/services": () => [200, none], "GET /api/contributions": () => [200, none], "GET /api/me/devices": () => [200, none], "GET /api/me/portfolio": () => [200, { sections: [], links: [], works: [] }],
    "GET /api/me/invites": () => [200, { ok: true, items: [{ id: 1, email: "(erased)", created: "2026-12-01T10:00:00.000Z", accepted: "2026-12-02T10:00:00.000Z" }] }],
    "GET /api/me/modules": () => [200, { ok: true, items: [{ slug: "value-system", url: "/modules/value-system", title: "Value System", area: "social", points: 0, state: "running" }, { slug: "eigenes", url: "/modules/eigenes", title: "Mein Garten", area: "other", points: 0, state: "idea" }] }] } }); assert.deepEqual(p.errors, []); return p.text(); };
  const de = await open(DE); assert.match(de, /Dein TitelSoziales · 0 points/); assert.match(de, /Mein GartenAnderes · 0 points/); assert.match(de, /\(gelöscht\)/); assert.match(de, /Beitragende · seit/, "ein Hauptwort steht im Deutschen gross");
  const en = await open(null); assert.match(en, /Value Systemsocial · 0 points/); assert.match(en, /\(erased\)/); assert.match(en, /contributor · since/);
});

test("module: «alle module» und die liste der checklisten nennen den bereich, wie er in der sprache heisst", async () => {
  const entry = (slug, title) => ({ slug, title, track: "available", state: "running", area: "social", who: "x", lede: "y", meta: "z", facts: [] }), cat = (title) => ({ modules: { title, tracks: [], list: [entry("eins", "Eins"), entry("zwei", "Zwei")] }, tools: { title: "Werkzeuge", list: [] } });
  const detail = async (title, words) => { const p = await page({ script: "assets/detail.js", path: "/modules/eins", hosts: ["detail"], words, globals: { __catalogue: cat(title) }, api: { "GET /api/modules/meta": () => [200, { items: {} }], "GET /api/points": () => [200, none], "GET /api/points/eins": () => [200, none] } }); assert.deepEqual(p.errors, []); return p.text(); };
  assert.match(await detail("Werkstücke", { "detail.backAll": "‹ Alle {section}", "detail.more": "Mehr: {section}" }), /‹ Alle Werkstücke.*Mehr: Werkstücke/s); assert.match(await detail("Modules", null), /‹ All modules.*More in modules/s);
  const p = await page({ script: "assets/app.js", path: "/contribute", prepare: (body, make) => body.appendChild(make("div", { "data-seed-list": "tools" })), words: DE, globals: { __catalogue: cat("Module"), __seeds: { "tools/000": { section: "tools", title: "Prüfen", steps: [{ t: "a", n: "" }] } } } });
  assert.deepEqual(p.errors, []); assert.deepEqual(p.all((n) => n.className === "pick__sec").map((n) => n.textContent), ["Werkzeuge"]);
});

// Bei einem Modul aus einem Vorschlag liegen die Dateien dort, wo die Person sie abgelegt hat; der Satz nannte immer entrosana.com (2026-12-28).
test("module: der satz über den dateien nennt, wo sie liegen", async () => {
  const open = async (groups, words = null) => {
    const eins = { slug: "eins", title: "Eins", track: "contributed", state: "running", area: "social", who: "x", lede: "y", meta: "z", facts: [], downloads: groups.map((files, i) => ({ lang: "L" + i, files })) };
    const p = await page({ script: "assets/detail.js", path: "/modules/eins", hosts: ["detail"], words, globals: { __catalogue: { modules: { title: "Modules", tracks: [], list: [eins] }, tools: { title: "Tools", list: [] } } }, api: { "GET /api/modules/meta": () => [200, { items: {} }], "GET /api/points": () => [200, none], "GET /api/points/eins": () => [200, none] } });
    assert.deepEqual(p.errors, []); return p.all((n) => n.tag === "p" && /^(The files sit|Die Dateien liegen)/.test(n.textContent)).map((n) => n.textContent);
  };
  const a = ["Slides", "https://entrosana.com/a.pdf"], b = ["Sheet", "https://entrosana.com/b.pdf"], c = ["Data", "https://files.example.org/c.zip"];
  assert.deepEqual(await open([[a, b], [a]]), ["The files sit on entrosana.com."]); assert.deepEqual(await open([[c]]), ["The files sit on files.example.org."]); assert.deepEqual(await open([[a], [c, b]]), ["The files sit on entrosana.com, files.example.org."]);
  assert.deepEqual(await open([[["Own", "/api/files/3/1/x.pdf"]]]), ["The files sit on entrosana.app."]); assert.deepEqual(await open([[["Mail", "mailto:x"]]]), [], "keine Adresse mit einem Rechner");
  assert.deepEqual(await open([[c]], { "detail.downloads.where": "Die Dateien liegen auf {hosts}." }), ["Die Dateien liegen auf files.example.org."]);
});

test("eigene module: das gebiet steht als wort im kopf der karte", async () => {
  const mod = { slug: "water", url: "/modules/water", title: "Water", track: "contributed", area: "nature-based", state: "development", lede: "", about: "", who: "", meta: "", facts: [], downloads: [], contributors: [], points: [] };
  const open = async (words) => (await page({ script: "assets/module.js", hosts: ["mymods"], store: signed("contributor"), words, api: { "GET /api/me/modules": () => [200, { ok: true, items: [mod] }] } })).text();
  assert.match(await open(DE), /contributedNatur/); assert.match(await open(null), /contributednature-based/);
});

// Das Schild daneben nannte das Gleis mit seinem Kürzel: «available» stand auf der deutschen Seite (vom Manager gesehen, 2026-12-28).
test("eigene module: das gleis heisst im kopf der karte wie im katalog, in der sprache der seite", async () => {
  const mod = (track) => ({ slug: "water", url: "/modules/water", title: "Water", track, area: "", state: "development", lede: "", about: "", who: "", meta: "", facts: [], downloads: [], contributors: [], points: [] });
  const open = async (track, name, words = null) => { const p = await page({ script: "assets/module.js", hosts: ["mymods"], store: signed("contributor"), words, globals: { __catalogue: name ? { modules: { tracks: [{ id: "available", name }, { id: "development", name: "x" }] } } : undefined }, api: { "GET /api/me/modules": () => [200, { ok: true, items: [mod(track)] }] } }); assert.deepEqual(p.errors, []); return p.all((n) => n.className === "chip")[0].textContent; };
  assert.equal(await open("available", "Jetzt verfügbar"), "Jetzt verfügbar"); assert.equal(await open("available", "Available now"), "Available now"); assert.equal(await open("available", null), "available", "ohne Katalog bleibt das Kürzel, statt nichts");
  assert.equal(await open("contributed", "Jetzt verfügbar", { "module.card.contributed": "von Beitragenden" }), "von Beitragenden"); assert.equal(await open("", "Jetzt verfügbar"), "module");
  assert.match(readFileSync(join(ROOT, "module.html"), "utf8"), /src="\/assets\/catalogue\.js"[\s\S]*src="\/assets\/module\.js"/, "die Seite lädt den Katalog vor ihrem Skript");
});

// In der Schweiz schreibt man «ss». Die Texte der Module (cat.…) schreibt der Eigentümer; in sie redet dieser Test nicht hinein.
test("deutsch: in unseren texten, im handbuch und im atrium steht kein ß", () => {
  const d = JSON.parse(readFileSync(join(ROOT, "assets", "i18n", "de.json"), "utf8")), pages = ["docs-site/de", "docs-dev/de", "atrium-site/de"].flatMap((dir) => readdirSync(join(ROOT, dir), { recursive: true }).filter((f) => /\.(md|html|json)$/.test(f)).map((f) => join(dir, f))); assert.ok(pages.length > 50, "Seiten gefunden: " + pages.length);
  assert.deepEqual([...Object.keys(d).filter((k) => !k.startsWith("cat.") && d[k].text.includes("ß")), ...pages.filter((f) => readFileSync(join(ROOT, f), "utf8").includes("ß"))], []);
});
// Auf Spanisch redet die Plattform mit «usted», nennt ein grosses Sprachmodell nie «IA» und schreibt keine Doppelformen (2026-12-29). Die Texte der Module (cat.modules, seed.modules)
// schreibt der Eigentümer: solange es sie auf Spanisch nicht gibt, stehen sie auf spanischen Seiten englisch, und sonst fehlt nichts.
test("spanisch: «usted», «LLM», keine doppelformen, und ausser den modulen ist alles übersetzt", () => {
  const read = (f) => readFileSync(join(ROOT, f), "utf8"), books = ["assets/i18n/es.json", "api/i18n/es.json"].map((f) => Object.entries(JSON.parse(read(f))).map(([k, v]) => [k, v.text])), all = new Map(books.flat());
  const pages = ["docs-site/es", "docs-dev/es", "atrium-site/es"].flatMap((dir) => readdirSync(join(ROOT, dir), { recursive: true }).filter((f) => f.endsWith(".md")).map((f) => [join(dir, f), read(join(dir, f)).replace(/```[\s\S]*?```|`[^`]*`|\]\([^)]*\)/g, " ")])); assert.equal(pages.length, 59);
  const RULES = { "IA": /(?<![\p{L}.])(IA|I\.A\.)(?!\p{L})|inteligencia artificial/u, "tú, vosotros": /(?<!\p{L})(tú|tus?|ti|contigo|vosotr[oa]s|vuestr[oa]s?)(?!\p{L})/iu, "Doppelform": /\p{L}(\/a|\/as|\(a\)|\(as\)|@s?)(?![\p{L}.])|(?<!\p{L})(\p{L}+)[oe]s y \2as(?!\p{L})/u, "gerade Anführungszeichen": /["“”]/ };
  for (const [name, re] of Object.entries(RULES)) assert.deepEqual([...all, ...pages].filter(([, x]) => re.test(x.replace(/\S+@\S+/g, " "))).map(([k, x]) => k + ": " + re.exec(x.replace(/\S+@\S+/g, " "))[0]), [], name);
  assert.deepEqual(Object.keys(EN).filter((k) => !all.has(k) && !/^(cat|seed)\.modules\./.test(k)), []); for (const at of ["account", "me", "profile", "review"]) assert.match(all.get(at + ".standing.owner"), /^[Ff]undador$/, at);
});
// Eigentümer 2026-12-28: «nimm genderung weg. ich bin gründer. ersetzte inhaber mit gründer», und wo es alle meint, die Mehrzahl statt der Doppelform.
test("bezeichnungen auf deutsch: stand und rolle stehen in einer form da, und wer die plattform führt, heisst «Gründer»", () => {
  const d = JSON.parse(readFileSync(join(ROOT, "assets", "i18n", "de.json"), "utf8")), say = (k) => d[k].text, names = Object.keys(d).filter((k) => /^(account|me|profile|review)\.(standing|role)\.\w+$/.test(k)); assert.equal(names.length, 32);
  for (const k of [...names, "cards.contact.contributors.one", "page.contributor.title", "docs.callout.owner"]) assert.doesNotMatch(say(k), /\/|\*|:|_|\bInhaber|[a-zäöü]In(nen)?\b|(er|or)in(nen)?\b/, k);
  // Auch kein anderer Text besteht nur aus solchen Bezeichnungen; die Überschrift «Inhaber/in» im Handbuch fehlte hier zuerst (von COM gesehen).
  assert.deepEqual(Object.keys(d).filter((k) => /^([A-ZÄÖÜ][a-zäöüß]+(\/(in|innen|r|n)|\*in|:in)(, |\.?$))+$/.test(say(k))), []); assert.equal(say("docs.callout.owner"), "Gründer");
  for (const h of ["docs", "dev"]) assert.equal(say(h + ".nav.concepts.standings-and-roles.desc"), ["collector", "contributor", "reviewer", "owner"].map((k) => say((k === "reviewer" ? "review" : "me") + ".standing." + k)).join(", ") + ".", h);
  for (const at of ["account", "me", "profile", "review"]) assert.deepEqual(["owner", "collector", "contributor", "reviewer"].map((k) => say(at + ".standing." + k)), ["Gründer", "Sammler", "Beitragende", at === "review" ? "Prüfende" : "Team"], at);
  for (const at of ["me", "profile"]) assert.deepEqual(["developer", "researcher", "socialWorker", "student", "teacher"].map((k) => say(at + ".role." + k)), ["Entwickler", "Forscher", "Sozialarbeiter", "Lernende", "Lehrperson"], at);
  // Das Handbuch zählt die Auswahl der Kontoseite auf: in derselben Reihenfolge und mit denselben Worten, in jeder Sprache.
  const me = readFileSync(join(ROOT, "assets", "me.js"), "utf8"), keys = [...me.slice(me.indexOf("var ROLES"), me.indexOf("var ROLES") + 1500).matchAll(/t\("(me\.role\.\w+)"/g)].map((m) => m[1]); assert.equal(keys.length, 8, "die Auswahl der Rollen steht nicht mehr, wo dieser Test sie sucht");
  for (const h of ["docs-site", "docs-dev"]) for (const [file, words, start] of [["get-started/set-up-your-profile.md", EN, "| Role |"], ["de/get-started/set-up-your-profile.md", d, "| Rolle |"], ["es/get-started/set-up-your-profile.md", JSON.parse(readFileSync(join(ROOT, "assets", "i18n", "es.json"), "utf8")), "| Función |"]]) {
    const row = readFileSync(join(ROOT, h, file), "utf8").split("\n").find((l) => l.startsWith(start)); assert.ok(row, h + "/" + file); assert.ok(row.toLowerCase().includes(keys.map((k) => words[k].text).join(", ").toLowerCase()), h + "/" + file + ": " + row);
  }
});

// G3: beim zweiten Besuch ist das Wörterbuch da, bevor die Seite selbst übersetzt ist. Die Übersicht nahm die Worte verborgener Absätze aus dem Element
// und zeigte darum das Englische, das dort noch stand.
test("übersicht: die worte der verborgenen absätze kommen aus dem wörterbuch, nicht aus dem noch englischen element", async () => {
  const html = readFileSync(join(ROOT, "index.html"), "utf8"), ids = ["greeting-resume", "lede-resume-one", "lede-resume-many", "lede-resume", "greeting-suggest", "lede-suggest"];
  const parts = ids.map((id) => { const m = html.match(new RegExp('<(\\w+)[^>]*id="' + id + '"[^>]*>([^<]*)<')); return { tag: m[1], id, key: (m[0].match(/data-i18n="([^"]+)"/) || [])[1], text: m[2] }; });
  const words = Object.fromEntries(parts.filter((x) => x.key).map((x) => [x.key, "DE " + x.text])), task = (id, done) => ({ id, content: "Schritt " + id, section_id: done ? "done" : "pending", order: 0 });
  const board = (...ps) => JSON.stringify({ active: null, projects: Object.fromEntries(ps.map((p) => [p.id, p])) });
  const open = async (store, w) => { const p = await page({ script: "assets/app.js", path: "/", words: w, hosts: ["state-empty", "state-resume", "resume"], store: { "entrosana-todo-demo:v3": store }, globals: { crypto: null, TextEncoder, __seeds: {} },
    prepare: (body, make) => { for (const x of parts) { const n = make(x.tag, { id: x.id, ...(x.key ? { "data-i18n": x.key } : {}) }); n.textContent = x.text; body.appendChild(n); } } }); assert.deepEqual(p.errors, []); return (id) => p.all((n) => n.getAttribute("id") === id)[0].textContent; };
  const one = { id: "eins", name: "Garten", tasks: [task("a", true), task("b", false)] }, two = { id: "zwei", name: "Chor", tasks: [task("c", true)] }, fresh = { id: "hub/004", name: "Beitragen", tasks: [task("d", false)] };
  let at = await open(board(one), words); assert.equal(at("lede-resume"), "DE One project open"); assert.equal(at("greeting-resume"), "DE Continue and track your projects"); assert.match(at("resume"), /Garten/);
  at = await open(board(one, two), words); assert.equal(at("lede-resume"), "DE 2 projects open"); assert.equal(at("greeting-resume"), "DE Continue and track your projects");
  at = await open(board(fresh), words); assert.equal(at("greeting-resume"), "DE Projects you can join"); assert.match(at("lede-resume"), /^DE Three checklists/);
  at = await open(board(one, two), null); assert.equal(at("lede-resume"), "2 projects open"); assert.equal(at("greeting-resume"), "Continue and track your projects");
});

// G5: auf der ersten Seite nach der Wahl einer Sprache kommt das Wörterbuch erst nach der Leiste an.
test("leiste: «none yet» wird neu gezeichnet, sobald die texte da sind; auf /project zeichnet das brett selbst", async () => {
  let dict = {}; const waiting = [], late = () => ({ lang: "de", t: (k, en) => dict[k] || en, ready: (fn) => waiting.push(fn) });
  const open = async (prepare) => { dict = {}; waiting.length = 0; const p = await page({ script: "assets/rail-projects.js", hosts: ["projects"], prepare, globals: { I18N: late() } }); assert.deepEqual(p.errors, []); return p; };
  let p = await open(); assert.equal(p.text(), "none yet"); dict = { "rail.projectsNone": "noch keine" }; for (const f of waiting) f(); assert.equal(p.text(), "noch keine");
  p = await open((body, make) => { const m = make("div", { id: "main" }); m.dataset.project = ""; body.appendChild(m); }); dict = { "rail.projectsNone": "noch keine" }; for (const f of waiting) f(); assert.equal(p.text(), "none yet", "auf /project gehört die Gruppe project.js");
});

// G4: steht im Quelltext «&rarr;», sieht die Übersetzung ein anderes Englisch als der Browser und gilt dort als veraltet.
test("texte: kein englischer text trägt eine benannte entität", () => {
  for (const [k, v] of Object.entries(EN)) assert.doesNotMatch(v.text, /&[a-z]+;/i, k);
});

// G10 und G8: kein Schild ohne Wort, kein Kasten ohne Inhalt.
test("karte: ein modul, das der katalog der seite nicht kennt, bekommt kein leeres schild; die leere sprachliste ist zu", async () => {
  const p = await page({ script: "assets/cards.js", globals: { __catalogue: { modules: { title: "Modules", tracks: [{ id: "available", short: "now" }], list: [] }, tools: { title: "Tools", tracks: [], list: [] } } }, api: { "GET /api/modules/meta": () => [200, { items: {} }] } });
  const chips = (track) => { const c = p.window.__moduleCard("modules", { slug: "x", title: "X", lede: "", meta: "", track }), out = []; const walk = (n) => { for (const k of n.children || []) { if (k.className === "chip") out.push(k.textContent); walk(k); } }; walk(c); return out; };
  assert.deepEqual(chips(""), []); assert.deepEqual(chips("available"), ["now"]); assert.deepEqual(p.errors, []);
  assert.match(readFileSync(join(ROOT, "assets", "app.css"), "utf8"), /\.langpick__list\[hidden\]\{ display:none \}/);
});

// Regeln, die nur ein Browser zeigt, am Wortlaut der Datei gehalten: auf dem Telefon darf die Zeile eines Dienstes nicht so breit bleiben wie die Tabelle
// (Prüfung und Knöpfe lagen rechts ausserhalb).
test("schmale fenster: die zeile eines dienstes behält die breite der tabelle nicht", () => {
  const css = readFileSync(join(ROOT, "assets", "app.css"), "utf8"), at = css.indexOf("@media (max-width:1219.98px){\n  .grp .tbl{ table-layout:auto; min-width:0 }"); assert.ok(at > 0, "neben der Leiste hat die Tabelle erst ab rund 1217 px Platz");
  assert.ok(css.indexOf(".grp .tbl{ table-layout:fixed; min-width:56.5rem }") < css.indexOf(".grp .tbl{ table-layout:auto; min-width:0 }"), "die Regel für schmale Fenster steht nach der für die Tabelle");
});
