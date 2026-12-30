// english-left.test.mjs — was es in der Sprache der Seite noch nicht gibt, steht englisch da und sagt es (2026-12-29).
// Anlass: Spanisch kommt, die Texte der Module noch nicht. Ohne eine Angabe am Element liest eine Vorlesestimme die englischen Sätze mit spanischer Aussprache. Hier laufen
// i18n.js und die Skripte der Seiten selbst, mit einem erfundenen Katalog: ein Werkzeug und eine Checkliste sind übersetzt, ein Modul und seine Checkliste nicht. Geprüft wird
// beides: jeder Text, den es nur englisch gibt, trägt lang="en", und nichts anderes trägt es.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { page } from "./page-stand-in.mjs";
import { hashOf } from "../../i18n-html.mjs";
import { contentKeys } from "../../tools/i18n-extract.mjs";

const CAT = {
  modules: { title: "Modules", tracks: [{ id: "available", name: "Available now", short: "run it yourself" }, { id: "onrequest", name: "On request", short: "on request" }], list: [
    { slug: "forest", title: "Forest day", who: "ecology and play", lede: "Out of the classroom, into the forest.", about: "What the day is about.", note: "Bring boots.", meta: "two pages", track: "available", state: "finished", area: "nature-based", by: "entrosana", updated: "2026-12-01",
      seed: "modules/900", facts: [["Cost", "None at all"]], gets: ["A plan for the day"], downloads: [{ lang: "In English", files: [["Slides as PDF", "https://example.org/a.pdf"], ["Sheet as PDF", "https://example.org/b.pdf"]] }] },
    { slug: "nature-based", title: "Nature first", who: "", lede: "How we work outdoors.", about: "", meta: "", track: "onrequest", area: "nature-based", by: "entrosana" }] },
  tools: { title: "Tools", tracks: [{ id: "run", name: "Running", short: "runs" }], list: [{ slug: "quote", title: "Quote well", who: "teachers", lede: "A quotation with its source.", about: "What it does.", meta: "a program", track: "run", state: "running", by: "entrosana", updated: "2026-12-01", seed: "tools/001", facts: [["Price", "Free of charge"]], gets: ["A source"] }] },
};
const SEEDS = { "modules/900": { title: "Plan a day outside", section: "modules", steps: [{ t: "Pick the place", n: "Once, before the day.", i: "Walk it first.\n\nThen write it down." }, { t: "Pack the bags", n: "The evening before.", i: "" }] },
  "tools/001": { title: "Quote a text", section: "tools", steps: [{ t: "Find the source", n: "In the book.", i: "Look twice." }] } };
const all = []; contentKeys("cat", CAT, (k, en) => all.push([k, en])); contentKeys("seed", SEEDS, (k, en) => all.push([k, en]));
const waits = (k) => /^(cat|seed)\.modules\./.test(k), ES = Object.fromEntries(all.filter(([k]) => !waits(k)).map(([k, en]) => [k, { text: "es: " + en, src: hashOf(en) }]));
const flat = (x) => String(x).replace(/\s+/g, " ").trim(), LEFT = new Set(all.filter(([k]) => waits(k)).map((r) => flat(r[1])));
const TOKEN = JSON.stringify({ token: "t", id: 1, name: "Anna", email: "anna@example.org", standing: "contributor", expires: "2999-01-01T00:00:00.000Z", ui_lang: "es" });

async function open(scripts, path, { lang = "es", store = {}, prepare = () => {}, ...rest } = {}) {
  const p = await page({ script: ["assets/i18n.js", { name: "catalogue.js", text: "window.__catalogue = " + JSON.stringify(CAT) + ";" }, { name: "seeds.js", text: "window.__seeds = " + JSON.stringify(SEEDS) + ";" }, ...scripts], path, clock: true,
    store: { "entrosana-app:lang": lang, "entrosana-app:i18n:es": JSON.stringify({ v: "v1", d: ES }), ...store }, prepare: (body, make) => { body.parentNode.setAttribute("data-i18n-on", "en,de,es"); body.parentNode.setAttribute("data-i18n-v", "v1"); prepare(body, make); },
    ...rest, globals: { CustomEvent: class {}, Event: class { constructor(type) { this.type = type; } }, getComputedStyle: () => ({ lineHeight: "20px", paddingTop: "0", paddingBottom: "0" }), scrollY: 0, scrollTo() {}, confirm: () => true, ...rest.globals } });
  assert.deepEqual(p.errors, []); return p;
}
// Was auf der Seite steht: [Text, trägt lang="en"]. Ein Element zählt mit dem Text, den es selbst zeigt; ein Feld mit seinem Wert.
const shown = (p) => p.all(() => true).map((n) => { let x = n, l = ""; while (x && !l) { l = x.getAttribute ? x.getAttribute("lang") || "" : ""; x = x.parentNode; }
  return [flat(/^(input|textarea)$/.test(n.tag) ? n.value : n._text || (n.children.length === 1 && n.children[0].nodeType === 3 ? n.children[0]._text : "")), l === "en"]; }).filter((r) => r[0]);
function check(p, want, what) {
  const rows = shown(p), left = rows.filter((r) => LEFT.has(r[0]));
  assert.deepEqual(left.filter((r) => !r[1]).map((r) => r[0]), [], what + ": englisch und ohne Angabe"); assert.deepEqual(rows.filter((r) => r[1] && !LEFT.has(r[0])).map((r) => r[0]), [], what + ": als englisch bezeichnet, obwohl es das nicht ist");
  for (const x of want) assert.ok(left.some((r) => r[0] === flat(x)), what + ": «" + x + "» steht nicht auf der Seite"); return rows;
}
const M = CAT.modules.list[0], S = SEEDS["modules/900"];

test("die seite eines moduls: jeder text des moduls und seiner checkliste sagt, dass er englisch ist; der rahmen und die seite eines übersetzten werkzeugs nicht", async () => {
  const one = await open(["assets/detail.js"], "/modules/forest", { hosts: ["detail"], prepare: (body, make) => { body.appendChild(make("span", { class: "crumb" })); }, api: { "GET /api/modules/meta": () => [200, { items: {} }], "GET /api/points": () => [200, { counts: {}, mine: [] }] } });
  check(one, ["Modules", "run it yourself", M.title, M.who, M.lede, M.about, M.note, "Cost", "None at all", "A plan for the day", "In English", "Slides as PDF", "Sheet as PDF", S.steps[0].t, S.steps[0].n, S.steps[1].t, "Nature first"], "Modul");
  assert.ok(shown(one).filter((r) => r[1]).length >= 20, "zu wenig bezeichnet");
  const two = await open(["assets/detail.js"], "/tools/quote", { hosts: ["detail"], api: { "GET /api/points": () => [200, { counts: {}, mine: [] }] } });
  const rows = check(two, [], "Werkzeug"); assert.ok(rows.some((r) => r[0] === "es: Quote well")); assert.equal(rows.filter((r) => r[1]).length, 0);
});

test("die karten: titel, gebiet, einleitung und angaben eines moduls, auch die einleitung des gebiets; die zahl der schritte davor nicht", async () => {
  const p = await open(["assets/cards.js"], "/modules", { api: { "GET /api/modules/meta": () => [200, { items: {} }] }, prepare: (body, make) => { for (const s of ["modules", "tools"]) body.appendChild(make("div", { "data-cards": s })); body.appendChild(make("div", { "data-area-tabs": "" })); body.appendChild(make("div", { "data-area-panel": "" })); } });
  const rows = check(p, ["run it yourself", M.title, M.who, M.lede, M.meta, "Nature first", "How we work outdoors."], "Karten");
  assert.ok(rows.some((r) => r[0] === "es: a program" && !r[1])); assert.ok(p.all((n) => /mcard__m/.test(n.className)).some((n) => /^2 steps · two pages/.test(n.textContent)), "die Zeile sagt nicht mehr dasselbe wie vorher");
});

test("das suchfenster: titel und zeile eines moduls; zeile eines werkzeugs und namen von personen nicht", async () => {
  const p = await open(["assets/search.js"], "/modules", { api: { "GET /api/search": (req) => [200, { people: /forest/.test(req.url) ? [{ id: 2, name: "Forest day", line: "ranger", href: "/p/2" }] : [], journal: [], modules: [] }] } });
  const create = p.document.createElement; p.document.createElement = (tag) => { const n = create(tag); if (tag === "dialog") { n.open = false; n.showModal = () => { n.open = true; }; n.close = () => { n.open = false; }; } return n; };
  p.window.__search.open(); await p.settle(); const type = async (q) => { const i = p.document.querySelector(".palette__in"); i.value = q; i.fire("input"); await p.advance(400); return p.document.querySelector(".palette__list").querySelectorAll("a").map((a) => a.children.map((n) => [n.textContent, n.getAttribute("lang")])); };
  assert.deepEqual(await type("forest"), [[[M.title, "en"], ["by entrosana", null], [M.who + " · " + M.lede, "en"]], [["Forest day", null], ["ranger", null]]]);
  assert.deepEqual(await type("quote well"), [[["es: Quote well", null], ["by entrosana", null], ["es: teachers · es: A quotation with its source.", null]]]);
});

const BOARD = "entrosana-todo-demo:v3", task = (i, s) => ({ id: "t" + i, content: s.t, description: s.n, instructions: s.i, section_id: "pending", parent_id: null, child_order: i, priority: 1, labels: [], checked: false });
// Die Schritte sind offen, wenn die Seite kommt (2026-12-30); die übrigen Zeilen zum Aufklappen bleiben zu. Ob die Zeile offen nur die Zahl zeigt, sagt das Stylesheet.
test("die seite eines moduls und eines werkzeugs: die schritte stehen offen da, in der zeile darüber der erste und die zahl, und offen zeigt sie nur die zahl", async () => {
  for (const [path, seed, count] of [["/modules/forest", S, "2 steps"], ["/tools/quote", SEEDS["tools/001"], "one step"]]) {
    const p = await open(["assets/detail.js"], path, { lang: "en", hosts: ["detail"], api: { "GET /api/modules/meta": () => [200, { items: {} }], "GET /api/points": () => [200, { counts: {}, mine: [] }] } }), folds = p.all((n) => n.tag === "details");
    assert.equal(folds.length, 1, path); const [f] = folds, [row, steps] = f.children; assert.equal(f.open, true, path); assert.equal(f.className, "fold fold--steps"); assert.equal(row.tag, "summary"); assert.deepEqual(row.children.map((n) => [n.tag, n.textContent]), [["b", "1. " + seed.steps[0].t], ["span", count]]);
    assert.deepEqual(steps.children.map((li) => li.children.map((n) => n.textContent)), seed.steps.map((s) => [s.t, s.n])); }
  const read = (f) => readFileSync(new URL("../../" + f, import.meta.url), "utf8"); assert.match(read("assets/app.css"), /^\.fold--steps\[open\] > summary b\{ display:none \}/m);
  for (const file of ["contribute.html", "guidelines.html"]) { const all = read(file).match(/<details class="fold"[^>]*>/g); assert.ok(all.length >= 4, file); assert.deepEqual([...new Set(all)], ['<details class="fold">'], file); } assert.doesNotMatch(read("assets/me.js"), /fold--steps|fold\.open/);
});

const list = (id, name, seed, more = {}) => ({ id, name, seed: id, created_at: "2026-12-01T00:00:00.000Z", updated_at: "2026-12-01T00:00:00.000Z", sort: "manual", view: "board", showDone: true, tasks: seed.steps.map((s, i) => task(i, s)), ...more });
const stored = () => JSON.stringify({ projects: { "modules/900": list("modules/900", S.title, S), "own/1": list("own/1", "Mi proyecto", { steps: [{ t: "Una tarea", n: "", i: "" }] }), "own/2": list("own/2", S.title, S, { is_archived: true, archived_at: "2026-12-02T00:00:00.000Z" }) }, active: "modules/900" });

test("das brett: name, titel, erklärung und anleitung einer checkliste, die es nur englisch gibt; was jemand tippt, ist es nicht mehr", async () => {
  const p = await open(["assets/rail-projects.js", "assets/project.js"], "/project", { search: "?p=modules%2F900", hosts: ["projects", "main"], store: { [BOARD]: stored() }, prepare: (body, make) => { body.appendChild(make("b", { id: "proj-name" })); } });
  check(p, [S.title, S.steps[0].t, S.steps[0].n, S.steps[1].t, S.steps[1].n], "Brett");
  const title = p.all((n) => n.tag === "textarea" && /task__content/.test(n.className))[0], name = p.all((n) => n.tag === "input" && n.getAttribute("aria-label") === "Project name")[0], lang = (n) => n.getAttribute("lang");
  assert.deepEqual([lang(title), lang(name)], ["en", "en"]);
  p.type(title, "Elegir el lugar"); assert.equal(lang(title), null, "getippt und noch als englisch bezeichnet"); title.fire("keydown", { key: "Escape", preventDefault() {} }); assert.deepEqual([title.value, lang(title)], [S.steps[0].t, "en"], "nach Escape steht wieder der englische Text da");
  p.type(name, "Al bosque"); name.blur(); await p.settle(); check(p, [], "umbenannt"); assert.deepEqual([lang(name), lang(p.document.getElementById("proj-name")), p.document.getElementById("proj-name").textContent], [null, null, "Al bosque"]);
  p.all((n) => n.tag === "button" && /pill--detail/.test(n.className))[0].click(); await p.settle(); const areas = p.document.getElementById("task-modal").querySelectorAll("textarea");
  assert.deepEqual(areas.map((n) => [n.value, lang(n)]), [S.steps[0].t, S.steps[0].n, S.steps[0].i].map((x) => [x, "en"]), "das Fenster mit den Einzelheiten"); p.type(areas[2], "Primero caminarlo."); assert.equal(lang(areas[2]), null);
});

test("die liste der projekte, das archiv, das menü und der arbeitsplatz nennen die sprache eines namens, den es nur englisch gibt", async () => {
  const p = await open(["assets/rail-projects.js", "assets/dialog.js", "assets/overview.js"], "/projects", { hosts: ["projects", "overview"], store: { [BOARD]: stored() } });
  check(p, [S.title], "Übersicht"); assert.ok(shown(p).filter((r) => r[0] === S.title && r[1]).length >= 3, "Menü, Liste und Archiv");
  const w = await open(["assets/rail-projects.js", "assets/app.js"], "/contribute", { hosts: ["projects"], prepare: (body, make) => { body.appendChild(make("div", { "data-seed-list": "modules,tools" })); } });
  check(w, ["Modules", S.title], "Auswahl der Checklisten"); assert.ok(shown(w).some((r) => r[0] === "es: Quote a text" && !r[1]));
});

test("die eigenen module auf der kontoseite, und auf der englischen seite nirgends eine angabe", async () => {
  const api = { "GET /api/modules/meta": () => [200, { items: {} }], "GET /api/points": () => [200, { counts: {}, mine: [] }] };
  const en = await open(["assets/detail.js"], "/modules/forest", { lang: "en", hosts: ["detail"], api }); assert.equal(shown(en).filter((r) => r[1]).length, 0); assert.ok(shown(en).some((r) => r[0] === M.title));
  const mod = { ...M, url: "/modules/forest", contributors: [], points: 0 }, store = { "entrosana-app:token": TOKEN }, none = { items: [] };
  const m = await open(["assets/module.js"], "/me/modules", { hosts: ["mymods"], store, api: { "GET /api/me/modules": () => [200, { items: [mod] }], "GET /api/me/modules/forest": () => [200, mod] } });
  assert.deepEqual(m.all((n) => n.className === "chip").map((n) => [n.textContent, n.getAttribute("lang")]), [["Available now", "en"]]);
  const a = await open(["assets/languages.js", "assets/portfolio.js", "assets/me.js"], "/me", { hosts: ["me"], store, api: { "GET /api/me": () => [200, { id: 1, name: "Anna", email: "anna@example.org", standing: "contributor", profile: {}, ui_lang: "es" }], "GET /api/contributions": () => [200, none], "GET /api/me/invites": () => [200, none], "GET /api/me/devices": () => [200, none],
    "GET /api/me/portfolio": () => [200, { sections: [], links: [], works: [] }], "GET /api/me/services": () => [200, none], "GET /api/me/files": () => [200, none], "GET /api/me/journal": () => [200, none], "GET /api/me/modules": () => [200, { items: [mod, { ...mod, slug: "own", title: "Mi módulo", url: "/modules/own" }] }] } });
  assert.deepEqual(a.all((n) => n.className === "row2__t" && /Forest day|Mi módulo/.test(n.textContent)).map((n) => [n.textContent, n.getAttribute("lang")]), [["Forest day", "en"], ["Mi módulo", null]]);
});
