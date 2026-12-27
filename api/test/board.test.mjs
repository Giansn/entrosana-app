// board.test.mjs — das Brett eines Projekts (/project), 2026-12-27.
// Anlass: Der Eigentümer bat um eine Durchsicht der Projekte. Gefunden wurde: zwei Reiter überschrieben sich gegenseitig,
// ein voller Speicher verlor Änderungen ohne ein Wort, Unlesbares wurde mit dem Beispiel überschrieben, ein Projekt ohne
// Liste blieb leer, ein geleerter Titel blieb leer, Escape brachte nichts zurück, Enter auf «Cancel» löschte das Projekt,
// und Abhaken schrieb keine Zeile in die Aufzeichnung, obwohl es auf den Seiten der Werkzeuge steht.
// Hier läuft das Skript ohne Browser (page-stand-in.mjs). Masse, Ziehen und Tasten im echten Browser prüft
// launch/pruefung-release/brett-wege.cjs in drei Browsern vor einer Auslieferung.
import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { page } from "./page-stand-in.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const read = (...p) => readFileSync(join(ROOT, ...p), "utf8");
const KEY = "entrosana-todo-demo:v3";
const card = (id, content, section_id, order) => ({ id, content, section_id, order, priority: 1, labels: [], description: "", instructions: "" });
const project = (id, name, tasks) => ({ id, name, view: "board", sort: "manual", showDone: true, tasks });
const two = () => ({ active: "x", projects: { x: project("x", "Class trip", [card("x1", "Book the bus", "pending", 0), card("x2", "Ask the parents", "pending", 1)]), y: project("y", "Reading week", [card("y1", "Choose the books", "pending", 0)]) } });

async function board(stored, { full = false } = {}) {
  const lines = [], asked = [];
  const p = await page({
    script: "assets/project.js", hosts: ["projects", "main"], clock: true,
    store: stored === undefined ? {} : { [KEY]: typeof stored === "string" ? stored : JSON.stringify(stored) },
    globals: {
      getComputedStyle: () => ({ lineHeight: "20px", paddingTop: "0", paddingBottom: "0" }), Event: class { constructor(type) { this.type = type; } },
      confirm: (q) => { asked.push(q); return true; }, scrollY: 0, scrollTo() {},
      __hub: { state: () => ({ projects: {} }), record: (kind, text) => { lines.push(kind + ": " + text); } },
    },
  });
  const at = (cls, id) => p.all((n) => n.className.split(" ").includes(cls) && (!id || n.closest("[data-id=" + id + "]")))[0];
  return { ...p, lines, asked, at, stored: () => JSON.parse(p.storage[KEY]), other: (change) => { const s = JSON.parse(p.storage[KEY]); change(s); p.storage[KEY] = JSON.stringify(s); } };
}
const type = (field, text) => { field.focus(); field.value = text; field.fire("input"); };

test("brett: ein zweiter reiter überschreibt nichts, und seine änderung steht gleich da", async () => {
  const p = await board(two());
  assert.deepEqual(p.errors, []);
  p.other((s) => { s.projects.y.tasks.push(card("y2", "From the other tab", "pending", 1)); s.active = "y"; });
  p.at("prio", "x1").click();                       // vor dem Ereignis «storage», wie wenn beide im selben Augenblick speichern
  let s = p.stored();
  assert.equal(s.projects.y.tasks.length, 2, "die Karte aus dem anderen Reiter ist weg");
  assert.notEqual(s.projects.x.tasks[0].priority, 1, "die eigene Änderung ist nicht gespeichert");
  p.other((x) => { x.projects.x.tasks[1].content = "Ask all parents"; x.active = "y"; });
  p.fireWindow("storage", { key: KEY });
  assert.equal(p.at("task__content", "x2").value, "Ask all parents", "die Änderung aus dem anderen Reiter steht nicht da");
  assert.equal(p.body.querySelector("#main").dataset.project, "x", "der Reiter hat das Projekt gewechselt, das im anderen offen ist");
  p.at("check", "x1").click(); s = p.stored();
  assert.equal(s.projects.x.tasks.find((t) => t.id === "x2").content, "Ask all parents");
  assert.equal(s.projects.x.tasks.find((t) => t.id === "x1").section_id, "done");
});

test("brett: halb getippter text übersteht das neuzeichnen und wird danach gespeichert", async () => {
  const p = await board(two());
  type(p.at("task__content", "x1"), "Book the bus tomorrow");
  p.other((s) => { s.projects.y.name = "Reading days"; });
  p.fireWindow("storage", { key: KEY });
  const f = p.at("task__content", "x1");
  assert.equal(f.value, "Book the bus tomorrow"); assert.equal(p.focused(), f, "der Fokus ist weg");
  f.fire("keydown", { key: "Enter" });
  assert.equal(p.stored().projects.x.tasks[0].content, "Book the bus tomorrow");
  assert.equal(p.stored().projects.y.name, "Reading days");
});

test("brett: escape holt den alten titel zurück, ein leerer titel bleibt nicht", async () => {
  const p = await board(two());
  let f = p.at("task__content", "x1");
  type(f, "Something else"); f.fire("keydown", { key: "Escape" });
  assert.equal(f.value, "Book the bus"); assert.equal(p.stored().projects.x.tasks[0].content, "Book the bus");
  type(f, "   "); f.fire("keydown", { key: "Enter" });
  assert.equal(f.value, "Book the bus"); p.at("prio", "x2").click();
  assert.equal(p.stored().projects.x.tasks[0].content, "Book the bus", "ein leerer Titel wurde gespeichert");
  const name = p.body.querySelector(".view__title").querySelector("input");
  type(name, "Trip to the lake"); name.fire("keydown", { key: "Enter" });
  assert.equal(p.stored().projects.x.name, "Trip to the lake");
});

test("brett: nimmt der browser nichts an, steht es da, und es verschwindet, wenn es wieder geht", async () => {
  const p = await board(two());
  assert.equal(p.body.querySelector("#unsaved"), null);
  const store = p.storage[KEY]; Object.defineProperty(p.storage, KEY, { configurable: true, get: () => store, set() { throw new Error("full"); } });
  p.at("prio", "x1").click();
  assert.match(p.body.querySelector("#unsaved").textContent, /not storing your changes/); assert.equal(p.body.querySelector("#unsaved").getAttribute("role"), "alert");
  let stopped = 0; p.fireWindow("beforeunload", { preventDefault() { stopped++; } }); assert.equal(stopped, 1, "die Seite lässt sich ohne Nachfrage verlassen");
  Object.defineProperty(p.storage, KEY, { configurable: true, enumerable: true, writable: true, value: store });
  p.at("prio", "x1").click();
  assert.equal(p.body.querySelector("#unsaved"), null); assert.equal(p.stored().projects.x.tasks[0].priority, 3, "beide Klicks zählen");
  stopped = 0; p.fireWindow("beforeunload", { preventDefault() { stopped++; } }); assert.equal(stopped, 0);
});

test("brett: unlesbares bleibt erhalten, ein projekt ohne liste öffnet sich", async () => {
  const cut = '{"active":"x","projects":{"x":{"name":"Cut o';
  let p = await board(cut);
  assert.deepEqual(p.errors, []); assert.equal(p.storage[KEY + ":unreadable"], cut, "der unlesbare Text ist weg");
  assert.equal(p.all((n) => n.className === "col").length, 4);
  const s = two(); delete s.projects.x.tasks; s.active = "gone";
  p = await board(s);
  assert.deepEqual(p.errors, []); assert.equal(p.body.querySelector("#main").dataset.project, "x"); assert.equal(p.all((n) => n.className === "col").length, 4);
});

test("brett: jeder schritt ist eine zeile der aufzeichnung", async () => {
  const p = await board(two());
  p.at("check", "x1").click(); p.at("check", "x1").click();
  const move = p.at("move-sel", "x2"); move.value = "in_progress"; move.fire("change");
  p.at("prio", "x2").click();                       // der Rang ist kein Schritt
  assert.deepEqual(p.lines, ["done: Step done — Book the bus", "undone: Step reopened — Book the bus", "lane: Task moved — Ask the parents: Pending → In progress"]);
});

test("brett: im fenster steht der titel einmal, die position lässt sich wählen, löschen fragt nach", async () => {
  const p = await board(two());
  p.at("pill--detail", "x2").click();
  const w = p.body.querySelector("#task-modal"); assert.equal(w.querySelectorAll("textarea").filter((n) => n.value === "Ask the parents").length, 1);
  for (const l of w.querySelectorAll("label")) assert.ok(l.htmlFor && w.querySelector("#" + l.htmlFor), "Beschriftung ohne Feld: " + l.textContent);
  w.querySelector("#task-position").value = "0"; w.querySelector(".btn-primary").click();
  assert.equal(p.body.querySelector("#task-modal"), null);
  assert.deepEqual(p.stored().projects.x.tasks.slice().sort((a, b) => a.order - b.order).map((t) => t.id), ["x2", "x1"]);
  p.at("pill--detail", "x1").click(); p.body.querySelector(".btn-cancel--del").click();
  assert.deepEqual(p.asked, ["Delete “Book the bus”?"]); assert.deepEqual(p.stored().projects.x.tasks.map((t) => t.id), ["x2"]);
});

test("brett: ein fenster, das offen ist, trifft auch nach einem anderen reiter die richtige karte", async () => {
  const p = await board(two());
  p.at("pill--detail", "x1").click();
  p.other((s) => { s.projects.x.tasks[1].content = "Ask all parents"; }); p.fireWindow("storage", { key: KEY });
  const w = p.body.querySelector("#task-modal"); w.querySelector("#task-description").value = "Two offers"; w.querySelector(".btn-primary").click();
  const tasks = p.stored().projects.x.tasks; assert.equal(tasks[0].description, "Two offers", "die Beschreibung ging verloren"); assert.equal(tasks[1].content, "Ask all parents");
});

test("brett: das beispiel ist übersetzbar und beschreibt die karte, auf der es steht", async () => {
  const p = await board();
  assert.deepEqual(p.errors, []); const s = p.stored(); assert.equal(Object.keys(s.projects).join(), "demo"); assert.equal(s.projects.demo.tasks.length, 5);
  const src = read("assets", "project.js"), a = src.indexOf("  function seed() {"), seed = src.slice(a, src.indexOf("  function migrate(", a));
  assert.equal((seed.match(/(content|description|instructions): t\("/g) || []).length, 11, "ein Text des Beispiels steht nicht im Wörterbuch");
  assert.ok(!/(left rail|coloured flag|Square p#)/.test(src), "ein Text beschreibt noch die alte Karte");
});

test("nachfrage: enter auf «cancel» löscht nichts, und tab bleibt im fenster", async () => {
  const p = await page({ script: "assets/dialog.js", clock: true }); assert.deepEqual(p.errors, []);
  let done = 0; const ask = () => p.window.__dlg.frage({ titel: "Delete “Class trip”?", knopf: "Delete", gefahr: true, weiter: () => { done++; } });
  const press = (key) => { let held = false; for (const fn of (p.document.listeners.keydown || []).slice()) fn.call(p.document, { key, preventDefault() { held = true; } }); return held; };
  const cancel = () => p.body.querySelector(".dlg__cancel"), ok = () => p.body.querySelector(".dlg__ok");
  ask(); await p.advance(50); assert.equal(p.focused(), ok(), "der Fokus steht beim Öffnen nicht im Fenster");
  cancel().focus(); assert.equal(press("Enter"), false); assert.equal(done, 0, "Enter auf «Cancel» hat die Handlung ausgelöst");
  assert.equal(press("Tab"), true); assert.equal(p.focused(), ok()); press("Tab"); assert.equal(p.focused(), cancel(), "Tab verlässt das Fenster");
  cancel().click(); assert.equal(done, 0); assert.equal(ok(), null);
  ask(); ok().click(); assert.equal(done, 1); assert.equal(ok(), null);
});

test("aufzeichnung: zwei schritte im selben augenblick und ein zweiter reiter lassen die kette ganz", async () => {
  const src = read("assets", "app.js"), a = src.indexOf("  var line = Promise.resolve();"), b = src.indexOf("  // true: jede Zeile passt.");
  assert.ok(a > 0 && b > a, "das Stück von record() ist nicht gefunden");
  const hash = (s) => createHash("sha256").update(s).digest("hex"), K = "k";
  const p = await page({ script: { name: "record", text: `var KEY = "k", KEEP = true, state = { records: [] };
    function payload(r) { return [r.t, r.kind, r.project || "", r.text].join("|"); }
    function sha256(s) { return Promise.resolve(HASH(s)); } function say() {} function save(s) { localStorage.setItem(KEY, JSON.stringify(s)); }
    ${src.slice(a, b)}; window.REC = record;` }, globals: { HASH: hash } });
  assert.deepEqual(p.errors, []);
  const { REC } = p.window; await Promise.all([REC("done", "one"), REC("done", "two"), REC("done", "three")]);
  const stored = JSON.parse(p.storage[K]); const t = "2026-12-27T12:00:00.000Z";
  stored.records.push({ t, kind: "done", text: "other tab", project: null, h: hash(stored.records[2].h + "|" + [t, "done", "", "other tab"].join("|")) }); p.storage[K] = JSON.stringify(stored);
  await REC("done", "five"); const all = JSON.parse(p.storage[K]).records;
  assert.deepEqual(all.map((r) => r.text), ["one", "two", "three", "other tab", "five"]);
  let prev = ""; for (const r of all) { assert.equal(r.h, hash(prev + "|" + [r.t, r.kind, r.project || "", r.text].join("|")), "die Kette bricht bei «" + r.text + "»"); prev = r.h; }
});
