// board.test.mjs — das Brett eines Projekts (/project), 2026-12-27.
// Anlass: Der Eigentümer bat um eine Durchsicht der Projekte. Gefunden wurde: zwei Reiter überschrieben sich gegenseitig,
// ein voller Speicher verlor Änderungen ohne ein Wort, Unlesbares wurde überschrieben, ein Projekt ohne
// Liste blieb leer, ein geleerter Titel blieb leer, Escape brachte nichts zurück, Enter auf «Cancel» löschte das Projekt,
// und Abhaken schrieb keine Zeile in die Aufzeichnung, obwohl es auf den Seiten der Werkzeuge steht. Die unabhängige
// Durchsicht fand dazu: die Zeile unter dem Brett nahm Wörter aus dem Titel, das Fenster einer Karte warf Getipptes weg, und
// Links zu einem Projekt öffneten ein anderes.
// Hier läuft das Skript ohne Browser (page-stand-in.mjs). Masse, Ziehen und Tasten im echten Browser prüft
// launch/pruefung-release/brett-wege.cjs in drei Browsern vor einer Auslieferung.
import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { page, sameBrowser, sealing } from "./page-stand-in.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const read = (...p) => readFileSync(join(ROOT, ...p), "utf8");
const KEY = "entrosana-todo-demo:v3";
const card = (id, content, section_id, order) => ({ id, content, section_id, order, priority: 1, labels: [], description: "", instructions: "" });
const project = (id, name, tasks) => ({ id, name, view: "board", sort: "manual", showDone: true, tasks });
const two = () => ({ active: "x", projects: { x: project("x", "Class trip", [card("x1", "Book the bus", "pending", 0), card("x2", "Ask the parents", "pending", 1)]), y: project("y", "Reading week", [card("y1", "Choose the books", "pending", 0)]) } });

async function board(stored, { search = "", words = null, globals = {} } = {}) {
  const lines = [], asked = [];
  const p = await page({
    script: "assets/project.js", hosts: ["projects", "main"], clock: true, path: "/project", search, words,
    store: stored === undefined ? {} : { [KEY]: typeof stored === "string" ? stored : JSON.stringify(stored) },
    globals: {
      getComputedStyle: () => ({ lineHeight: "20px", paddingTop: "0", paddingBottom: "0" }), Event: class { constructor(type) { this.type = type; } },
      confirm: (q) => { asked.push(q); return asked.answer !== false; }, scrollY: 0, scrollTo() {},
      __hub: { state: () => ({ projects: {} }), record: (kind, text) => { lines.push(kind + ": " + text); } }, ...globals,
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

test("brett: ein cursor in einem titel, in dem niemand tippt, überschreibt nichts", async () => {
  // Der zweite Reiter und die spät geladene Übersetzung ändern den Titel im Speicher, während hier nur der Cursor darin steht.
  for (const event of ["storage", "entrosana:i18n"]) {
    const p = await board(two()); p.at("task__content", "x2").focus();
    p.other((s) => { s.projects.x.tasks[1].content = "Ask all parents"; }); p.fireWindow(event, { key: KEY });
    const f = p.at("task__content", "x2"); assert.equal(f.value, "Ask all parents", event + ": der alte Titel steht noch da"); assert.equal(p.focused(), f, "der Fokus ist weg");
    f.blur(); assert.equal(p.stored().projects.x.tasks[1].content, "Ask all parents", event + ": das Verlassen hat den neuen Titel überschrieben");
  }
  // Ohne neu zu zeichnen: das Umbenennen einer Karte speichert und übernimmt dabei, was der andere Reiter eben geschrieben hat. Die andere Karte zeigt noch den alten Titel.
  const p = await board(two()); type(p.at("task__content", "x1"), "Book two buses");
  p.other((s) => { s.projects.x.tasks[1].content = "Ask everybody"; }); p.at("task__content", "x1").blur();
  const f = p.at("task__content", "x2"); assert.equal(f.value, "Ask the parents"); f.focus(); f.blur();
  assert.deepEqual(p.stored().projects.x.tasks.map((t) => t.content), ["Book two buses", "Ask everybody"]); assert.equal(f.value, "Ask everybody", "nach dem Verlassen steht der gespeicherte Titel da");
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

test("brett: nach «zurück» bekommt keine karte den titel einer anderen", async () => {
  // Der Browser füllt beim Zurückgehen die alten Inhalte der Reihe nach in die Felder der neu gezeichneten Seite, ausser
  // wo autocomplete «off» ist. Das Verlassen eines so gefüllten Feldes speicherte den Titel aus einem anderen Projekt.
  const p = await board(two()), fields = p.all((n) => ["input", "textarea", "select"].includes(n.tag) && n.closest("#main"));
  assert.ok(fields.length >= 7, "Felder gefunden: " + fields.length);
  assert.deepEqual(fields.filter((n) => n.autocomplete !== "off").map((n) => n.className || n.tag), []);
});

test("brett: der klick, der das umbenennen beendet, kommt an", async () => {
  // blur kommt vor dem Klick. Zeichnete das Verlassen neu, träfe der Klick ein Element, das es nicht mehr gibt.
  const p = await board(two()), circle = p.at("check", "x1"), name = p.body.querySelector(".view__title").querySelector("input");
  type(name, "Trip to the lake"); name.blur();
  assert.ok(circle.isConnected, "das Brett wurde neu gezeichnet, der Klick geht ins Leere");
  assert.equal(p.stored().projects.x.name, "Trip to the lake");
  assert.deepEqual(p.all((n) => n.className === "navitem__t").map((n) => n.textContent), ["Trip to the lake", "Reading week"]);
  circle.click(); assert.equal(p.stored().projects.x.tasks[0].section_id, "done");
});

test("brett: nach einer wahl in einer liste bleibt der fokus bei der liste", async () => {
  // In Chrome liegt der Fokus während der Wahl auf dem Eintrag in der Liste, nicht auf der Liste.
  const p = await board(two()), move = p.at("move-sel", "x1"), choice = move.children[1];
  choice.focus(); move.value = "in_progress"; move.fire("change");
  assert.equal(p.stored().projects.x.tasks[0].section_id, "in_progress");
  assert.equal(p.focused(), p.at("move-sel", "x1"), "der Fokus ging verloren");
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
  assert.match(p.body.querySelector("#main").textContent, /set aside here, not deleted/, "niemand erfährt, wo die Projekte sind");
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

test("brett: ohne projekt steht ein weg weiter da und nichts, was niemand angelegt hat; «?new» fragt nach dem namen", async () => {
  let p = await board();
  assert.deepEqual(p.errors, []); assert.deepEqual(p.stored(), { active: null, projects: {} });
  const main = () => p.body.querySelector("#main"); assert.match(main().textContent, /No projects yet\./); assert.doesNotMatch(main().textContent, /set aside/); assert.equal(p.body.querySelector("#ask-modal"), null);
  main().querySelector("button").click(); assert.ok(p.body.querySelector("#ask-modal"), "der Knopf fragt nicht nach dem Namen");
  p = await board(two(), { search: "?new=1" });
  const w = p.body.querySelector("#ask-modal"); assert.ok(w, "«New project» auf einer anderen Seite fragt nicht nach dem Namen");
  assert.equal(p.history.replaced.at(-1), "/project?p=x", "nach dem Neuladen fragte die Seite noch einmal");
  w.querySelector("input").value = "Sports day"; w.querySelector(".btn-primary").click();
  const s = p.stored(), made = Object.values(s.projects).find((x) => x.name === "Sports day"); assert.equal(s.active, made.id); assert.equal(Object.keys(s.projects).length, 3); assert.ok(made.updated_at);
  assert.equal(p.history.replaced.at(-1), "/project?p=" + made.id);
});

test("brett: die adresse öffnet das projekt, das sie nennt, und nur ein eigenes", async () => {
  let p = await board(two(), { search: "?p=y" });
  assert.deepEqual(p.errors, []); assert.equal(p.body.querySelector("#main").dataset.project, "y"); assert.equal(p.stored().active, "y");
  for (const search of ["?p=constructor", "?p=__proto__", "?p=gone"]) {
    p = await board(two(), { search }); assert.deepEqual(p.errors, [], search); assert.equal(p.body.querySelector("#main").dataset.project, "x", search); assert.equal(p.stored().active, "x", search);
  }
});

test("links: jeder link zu einem projekt sagt, zu welchem, oder legt ein neues an", () => {
  const files = [...readdirSync(ROOT).filter((f) => f.endsWith(".html")), ...readdirSync(join(ROOT, "assets")).filter((f) => f.endsWith(".js")).map((f) => "assets/" + f)];
  const bare = files.filter((f) => /["']\/project["']/.test(read(f))); assert.deepEqual(bare, [], "«/project» allein öffnet irgendein Projekt");
});

test("brett: was in der zeile getippt wird, ist der titel", async () => {
  const p = await board(two()), typed = ["Get the review done", "Write to anna@school.ch", "Plan today's lesson p1", "Pending bills 2027-01-31", "Done"];
  for (const text of typed) { const line = p.at("addbar__input"); type(line, "  " + text + " "); line.fire("keydown", { key: "Enter" }); }
  const added = p.stored().projects.x.tasks.slice(2); assert.deepEqual(added.map((x) => x.content), typed);
  assert.deepEqual([...new Set(added.map((x) => [x.section_id, x.priority, x.due, x.labels.length].join()))], ["pending,1,,0"]);
});

test("brett: ein fenster mit getipptem text geht nicht ohne nachfrage zu", async () => {
  const p = await board(two()), open = () => { p.at("pill--detail", "x1").click(); return p.body.querySelector("#task-modal"); }, there = () => !!p.body.querySelector("#task-modal");
  const escape = () => p.document.listeners.keydown.at(-1).call(p.document, { key: "Escape", preventDefault() {} }), leave = () => { let held = 0; p.fireWindow("beforeunload", { preventDefault() { held++; } }); return held; };
  let w = open(); escape(); assert.equal(there(), false, "ohne Änderung fragt es nicht"); assert.deepEqual(p.asked, []);
  p.asked.answer = false;
  w = open(); assert.equal(leave(), 0); w.querySelector("#task-instructions").value = "Two offers, then ask the head"; assert.equal(leave(), 1, "die Seite lässt sich ohne Nachfrage verlassen");
  p.window.__cleared = true; assert.equal(leave(), 0, "ein geleerter Browser (T24, theme.js) lädt nicht neu, weil hier Text steht"); delete p.window.__cleared;
  escape(); assert.ok(there()); w.querySelector(".modal__x").click(); assert.ok(there());
  w.fire("pointerdown"); w.fire("click"); assert.ok(there()); assert.equal(p.asked.length, 3);
  w.fire("pointerdown", { target: w.querySelector("textarea") }); w.fire("click"); assert.equal(p.asked.length, 3, "wer Text markiert und hinausfährt, wird gefragt");
  w.querySelector(".btn-primary").click(); assert.equal(there(), false); assert.equal(p.stored().projects.x.tasks[0].instructions, "Two offers, then ask the head"); assert.equal(leave(), 0);
  w = open(); w.querySelector("#task-description").value = "x"; w.querySelectorAll(".btn-cancel").find((b) => b.textContent === "Cancel").click(); assert.equal(there(), false); assert.equal(p.asked.length, 3, "Abbrechen heisst abbrechen");
});

test("brett: ein termin steht auf der karte, solange sie offen ist, und meldungen erreichen vorleser", async () => {
  const s = two(); for (const x of s.projects.x.tasks) x.due = { date: "2020-01-31", string: "2020-01-31" };
  const p = await board(s); assert.equal(p.body.querySelector("#toast").getAttribute("role"), "status");
  assert.ok(p.at("pill--over", "x1")); p.at("check", "x1").click(); assert.equal(p.at("pill--over", "x1"), undefined); assert.equal(p.at("pill--due", "x1"), undefined); assert.ok(p.at("pill--over", "x2"));
});

// ---------------------------------------------------------------- Durchsicht vom Abend (launch/pruefung-release/review-board.md, 13 Punkte)
test("brett: dieselbe karte in zwei reitern: das spätere speichern überschreibt nur, was dort geändert wurde", async () => {
  const s = two(); Object.assign(s.projects.x.tasks[0], { description: "alt", instructions: "alt", due: { date: "2027-01-31", string: "2027-01-31", is_recurring: false } });
  const p = await board(s), save = () => p.body.querySelector("#task-modal").querySelector(".btn-primary").click();
  p.at("pill--detail", "x1").click();
  p.other((o) => { Object.assign(o.projects.x.tasks[0], { content: "Book two buses", description: "Two offers", instructions: "Ask the head first", due: { date: "2027-02-14", string: "2027-02-14", is_recurring: false } }); });
  p.fireWindow("storage", { key: KEY });
  p.body.querySelector("#task-description").value = "Three offers"; save();
  let c = p.stored().projects.x.tasks[0]; assert.deepEqual([c.content, c.description, c.instructions, c.due.date], ["Book two buses", "Three offers", "Ask the head first", "2027-02-14"]);
  p.at("pill--detail", "x1").click(); p.other((o) => { o.projects.x.tasks[0].description = "Four offers"; }); p.fireWindow("storage", { key: KEY });
  const w = p.body.querySelector("#task-modal"); w.querySelector(".modal__title").value = "Book a train"; w.querySelector("#task-instructions").value = ""; w.querySelector("#task-due").value = ""; save();
  c = p.stored().projects.x.tasks[0]; assert.deepEqual([c.content, c.description, c.instructions, c.due], ["Book a train", "Four offers", "", null], "geleert ist auch geändert");
});

test("brett: ein angefangener titel unter dem brett übersteht das abhaken einer karte, aber keinen wechsel des projekts", async () => {
  const p = await board(two());
  type(p.at("addbar__input"), "Write to the par"); p.at("check", "x1").focus(); p.at("check", "x1").click();
  assert.equal(p.at("addbar__input").value, "Write to the par", "der angefangene Titel ist weg");
  p.all((n) => n.dataset.k === "project:y")[0].click(); assert.equal(p.at("addbar__input").value, "", "er gehört zum anderen Projekt");
});

test("brett: ein projekt, das ein anderer reiter löscht, während hier jemand tippt", async () => {
  // Der halbe Name bleibt nicht beim nächsten Projekt, das Fenster meldet nicht «gespeichert», und «+ Add» legt nichts ins Leere.
  const gone = (p) => { p.other((s) => { delete s.projects.x; s.active = "y"; }); p.fireWindow("storage", { key: KEY }); }, toast = (p) => p.body.querySelector("#toast").textContent;
  let p = await board(two()); type(p.body.querySelector(".view__title").querySelector("input"), "Class tripX"); gone(p);
  const name = p.body.querySelector(".view__title").querySelector("input"); assert.equal(name.value, "Reading week"); name.blur(); assert.equal(p.stored().projects.y.name, "Reading week");
  p = await board(two()); p.at("pill--detail", "x1").click(); p.body.querySelector("#task-description").value = "Two offers"; gone(p); p.body.querySelector("#task-modal").querySelector(".btn-primary").click();
  assert.equal(toast(p), "This task was deleted in another tab"); assert.ok(p.body.querySelector("#task-modal"), "das Fenster mit dem Text ist zu"); assert.deepEqual(Object.keys(p.stored().projects), ["y"]);
  p = await board(two()); p.all((n) => n.dataset.k === "add:pending")[0].click(); gone(p); p.body.querySelector("#toast").textContent = ""; const w = p.body.querySelector("#ask-modal"); w.querySelector("input").value = "Ask the driver"; w.querySelector(".btn-primary").click();
  assert.equal(toast(p), "This project was removed in another tab"); assert.deepEqual(p.stored().projects.y.tasks.map((t) => t.id), ["y1"]);
});

test("brett: mit vollem speicher gehen änderungen in zwei projekten mit, sobald wieder platz ist, auch nach einem zweiten reiter", async () => {
  const p = await board(two()), open = (id) => p.all((n) => n.dataset.k === "project:" + id)[0].click();
  let store = p.storage[KEY]; Object.defineProperty(p.storage, KEY, { configurable: true, get: () => store, set() { throw new Error("full"); } });
  p.at("prio", "x1").click(); open("y"); p.at("prio", "y1").click(); assert.ok(p.body.querySelector("#unsaved"));
  const other = JSON.parse(store); other.projects.z = project("z", "From the other tab", []); store = JSON.stringify(other);
  Object.defineProperty(p.storage, KEY, { configurable: true, enumerable: true, writable: true, value: store });
  p.at("check", "y1").click(); assert.equal(p.body.querySelector("#unsaved"), null);
  const s = p.stored().projects; assert.notEqual(s.x.tasks[0].priority, 1, "die Änderung im Projekt, das nicht offen ist, ist weg"); assert.notEqual(s.y.tasks[0].priority, 1); assert.equal(s.y.tasks[0].section_id, "done"); assert.equal(s.z.name, "From the other tab");
  // Danach ist nichts mehr offen: was der andere Reiter in x ändert, bleibt.
  p.other((o) => { o.projects.x.name = "Trip"; }); p.at("prio", "y1").click(); assert.equal(p.stored().projects.x.name, "Trip");
});

// Zweite Durchsicht (2026-12-27). Bei vollem Speicher hält ein Reiter seinen Stand für sich; sobald wieder Platz war, schrieb er
// seine Projekte ganz, und was der andere Reiter inzwischen darin gespeichert hatte, war weg. Jetzt geht nur mit, was hier geändert wurde.
const full = (p) => { let store = p.storage[KEY]; const shut = () => Object.defineProperty(p.storage, KEY, { configurable: true, enumerable: true, get: () => store, set() { throw new Error("full"); } }); shut();
  return { other: (change) => { const s = JSON.parse(store); change(s); store = JSON.stringify(s); }, room: () => Object.defineProperty(p.storage, KEY, { configurable: true, enumerable: true, writable: true, value: store }), shut }; };
const byId = (list) => Object.fromEntries(list.map((t) => [t.id, t]));
const measured = (p) => { Object.getPrototypeOf(p.body).getBoundingClientRect = () => ({ left: 0, top: 0, width: 200, height: 60, right: 200 }); return p; };   // der Ersatz kennt keine Masse; läuft die Uhr, misst das Brett
test("brett: nach vollem speicher bleibt, was ein zweiter reiter im selben projekt geändert, gelöscht und angelegt hat", async () => {
  const s = two(); s.projects.x.tasks.push(card("x3", "Pack lunch", "pending", 2), card("x4", "Collect money", "pending", 3), card("x5", "Count heads", "pending", 4)); const p = await board(s), store = full(p);
  // Hier: x1 eine andere Stufe, x3 gelöscht, eine neue Karte, der Name des Projekts.
  p.at("prio", "x1").click(); type(p.at("addbar__input"), "Buy tickets"); p.at("addbar__input").fire("keydown", { key: "Enter" });
  p.at("pill--detail", "x3").click(); p.withText(/^Delete/, "button").pop().click(); const inp = p.body.querySelector(".view__title").querySelector("input"); type(inp, "Trip to the lake"); inp.blur();
  assert.ok(p.body.querySelector("#unsaved")); assert.equal(byId(JSON.parse(p.storage[KEY]).projects.x.tasks).x1.priority, 1);
  // Dort: derselben Karte x1 ein anderer Titel, x2 geändert, x4 gelöscht, eine neue Karte, eine andere Ansicht.
  store.other((o) => { const x = o.projects.x, t = byId(x.tasks); t.x1.content = "Book two buses"; t.x2.section_id = "done"; t.x2.checked = true; x.tasks = x.tasks.filter((c) => c.id !== "x4"); x.tasks.push(card("x6", "From the other tab", "audit", 0)); x.sort = "priority"; });
  store.room(); p.at("prio", "x5").click(); assert.ok(!p.body.querySelector("#unsaved")); assert.deepEqual(p.errors, []);
  const x = p.stored().projects.x, t = byId(x.tasks), added = x.tasks.find((c) => c.content === "Buy tickets"); assert.ok(added, "die neue Karte von hier fehlt");
  assert.deepEqual([x.name, x.sort], ["Trip to the lake", "priority"]); assert.deepEqual([t.x1.content, t.x1.priority !== 1], ["Book two buses", true], "eine Karte, an zwei Stellen geändert: beides gilt");
  assert.deepEqual([t.x2.section_id, t.x3, t.x4, t.x6?.content, t.x5.priority !== 1], ["done", undefined, undefined, "From the other tab", true]); assert.equal(x.tasks.length, 5);
  assert.equal(p.at("task__content", "x1").value, "Book two buses", "die Seite zeigt noch den alten Stand"); assert.ok(p.at("task__content", "x6"));
});

test("brett: was ein zweiter reiter löscht, kommt nach vollem speicher nicht zurück, auch das offene projekt nicht", async () => {
  let p = await board(two()), store = full(p); const open = (id) => p.all((n) => n.dataset.k === "project:" + id)[0].click();
  open("y"); p.at("prio", "y1").click(); open("x"); store.other((o) => { delete o.projects.y; }); store.room(); p.at("prio", "x1").click();
  assert.deepEqual(Object.keys(p.stored().projects), ["x"], "das gelöschte Projekt ist wieder da"); assert.notEqual(p.stored().projects.x.tasks[0].priority, 1);
  p = measured(await board(two())); store = full(p); p.at("prio", "x1").click(); store.other((o) => { delete o.projects.x; o.active = "y"; }); store.room(); p.at("prio", "x1").click(); await p.advance(0);
  assert.deepEqual([Object.keys(p.stored().projects), p.stored().active, p.body.querySelector("#main").dataset.project], [["y"], "y", "y"]); assert.equal(p.body.querySelector("#toast").textContent, "This project was removed in another tab");
  assert.deepEqual([p.errors, !!p.body.querySelector("#unsaved")], [[], false]);
});

test("brett: was der andere reiter zweimal ändert, während hier kein platz ist, gilt in der letzten fassung; eine karte unter einer gelöschten bleibt zu sehen", async () => {
  const s = two(); const p = measured(await board(s)), store = full(p); p.at("prio", "x1").click();
  store.other((o) => { o.projects.y.name = "Books, first list"; }); p.at("prio", "x1").click(); assert.ok(p.withText(/^Books, first list$/).length, "das Neue von dort steht da, auch wenn hier nichts gespeichert ist"); assert.ok(p.body.querySelector("#unsaved"));
  store.other((o) => { o.projects.y.name = "Books, second list"; }); store.room(); p.at("prio", "x1").click(); assert.equal(p.stored().projects.y.name, "Books, second list");
  store.shut(); const again = full(p); p.at("pill--detail", "x1").click(); p.withText(/^Delete/, "button").pop().click();
  again.other((o) => { o.projects.x.tasks.push({ ...card("x7", "Ask for a second driver", "pending", 5), parent_id: "x1" }); }); again.room(); p.at("prio", "x2").click();
  const t = byId(p.stored().projects.x.tasks); assert.deepEqual([t.x1, t.x7.parent_id], [undefined, null]); assert.ok(p.at("task__content", "x7"), "die Karte ist gespeichert, aber nirgends zu sehen"); assert.deepEqual(p.errors, []);
});

// Der Manager fand es (B1): zwei Reiter verschieben dieselbe Karte, ehe der eine vom andern hört. Feld für Feld genommen stand sie in
// «In progress» und trug von dort das Häkchen, bis die Seite neu geladen war. Es gilt die Spalte, wie beim Lesen (migrate).
test("brett: eine karte, die zwei reiter verschieben, hat das häkchen ihrer spalte", async () => {
  const DAY = "2026-12-20T10:00:00.000Z", lane = (p, to) => { const move = p.at("move-sel", "x1"); move.value = to; move.fire("change"); };
  for (const [here, there] of [["in_progress", "done"], ["done", "in_progress"], ["audit", "done"]]) {
    const p = measured(await board(two())), store = full(p); lane(p, here);
    store.other((o) => { const t = o.projects.x.tasks[0]; t.section_id = there; t.checked = there === "done"; t.completed_at = there === "done" ? DAY : null; }); store.room(); p.at("prio", "x2").click(); assert.deepEqual(p.errors, []);
    const t = byId(p.stored().projects.x.tasks).x1; assert.deepEqual([t.section_id, t.checked, !!t.completed_at], [here, here === "done", here === "done"], here + " hier, " + there + " dort");
  }
  // Nur dort verschoben: dann gilt das dort, mit der Zeit von dort.
  const p = measured(await board(two())), store = full(p); p.at("prio", "x1").click(); store.other((o) => { Object.assign(o.projects.x.tasks[0], { section_id: "done", checked: true, completed_at: DAY }); }); store.room(); p.at("prio", "x2").click();
  const t = byId(p.stored().projects.x.tasks).x1; assert.deepEqual([t.section_id, t.checked, t.completed_at], ["done", true, DAY]);
});

// Die Seite «What's new» sagt es: ist wieder Platz, wird gespeichert, solange die Seite offen ist. Bis dahin geschah es erst mit der nächsten Änderung.
test("brett: ist wieder platz, wird von selbst gespeichert: nach einem ereignis des anderen reiters, beim zurückkommen und sonst nach ein paar sekunden", async () => {
  for (const [name, wake] of [["ein anderer Schlüssel", (p) => p.fireWindow("storage", { key: "entrosana-files" })], ["zurück auf der Seite", (p) => { for (const fn of p.document.listeners.visibilitychange) fn.call(p.document, {}); }], ["nach einer Weile", (p) => p.advance(5000)]]) {
    const p = measured(await board(two())), store = full(p); p.at("prio", "x1").click(); assert.ok(p.body.querySelector("#unsaved"));
    await wake(p); assert.ok(p.body.querySelector("#unsaved"), name + ": noch voll"); store.other((o) => { o.projects.y.name = "Books"; }); store.room(); await wake(p); assert.deepEqual(p.errors, []);
    assert.ok(!p.body.querySelector("#unsaved"), name); const s = p.stored().projects; assert.deepEqual([s.x.tasks[0].priority !== 1, s.y.name], [true, "Books"], name); assert.ok(p.withText(/^Books$/).length, name + ": die Leiste zeigt den alten Namen");
    let stopped = 0; p.fireWindow("beforeunload", { preventDefault() { stopped++; } }); assert.equal(stopped, 0, name);
  }
});

test("brett: unlesbares und kein platz für die kopie: überschrieben wird nichts, und ist wieder platz, sind kopie und änderung da", async () => {
  const cut = '{"active":"x","projects":{"x":{"name":"Cut o', data = { [KEY]: cut }; let room = false;
  const p = await page({ script: "assets/project.js", hosts: ["projects", "main"], clock: true, path: "/project", search: "?new=1", globals: { Event: class { constructor(type) { this.type = type; } }, confirm: () => true, scrollY: 0, scrollTo() {}, getComputedStyle: () => ({ lineHeight: "20px", paddingTop: "0", paddingBottom: "0" }),
    localStorage: { getItem: (k) => (k in data ? data[k] : null), setItem: (k, v) => { if (!room) throw new Error("full"); data[k] = String(v); }, removeItem: (k) => { delete data[k]; } } } });
  const w = measured(p).body.querySelector("#ask-modal"); w.querySelector("input").value = "School garden"; w.querySelector(".btn-primary").click(); await p.advance(12000);
  assert.deepEqual([p.errors, data, !!p.body.querySelector("#unsaved")], [[], { [KEY]: cut }, true]);
  room = true; await p.advance(5000); assert.equal(data[KEY + ":unreadable"], cut); assert.deepEqual([Object.values(JSON.parse(data[KEY]).projects).map((x) => x.name), !!p.body.querySelector("#unsaved")], [["School garden"], false]);
});

test("brett: in der listenansicht lässt sich eine karte mit dem finger auch ablegen", async () => {
  for (const [view, cls] of [["list", "sec__body"], ["board", "col"]]) {
    const s = two(); s.projects.x.view = view; const p = await board(s);
    const row = p.all((n) => n.dataset.id === "x1")[0], goal = p.all((n) => n.className.split(" ").includes(cls) && n.dataset.section === "audit")[0]; assert.ok(row && goal, view);
    Object.getPrototypeOf(row).getBoundingClientRect = () => ({ left: 0, top: 0, width: 200, height: 60, right: 200 }); row.cloneNode = () => p.document.createElement("div");   // der Ersatz kennt keine Masse
    p.document.elementFromPoint = () => goal.querySelector(".sec__empty") || goal;
    const ev = (x, y) => ({ pointerType: "touch", pointerId: 1, clientX: x, clientY: y, cancelable: true });
    row.fire("pointerdown", ev(50, 20)); await p.advance(400); row.fire("pointermove", ev(60, 300)); row.fire("pointerup", ev(60, 300));
    assert.deepEqual(p.errors, []); assert.equal(p.stored().projects.x.tasks.find((t) => t.id === "x1").section_id, "audit", view + ": die Karte liess sich nicht ablegen");
  }
});

test("brett: eine gehaltene eingabetaste legt kein projekt an", async () => {
  const p = await board(two(), { search: "?new=1" }), inp = p.body.querySelector("#ask-modal").querySelector("input"); inp.value = "New project";
  inp.fire("keydown", { key: "Enter", repeat: true }); assert.equal(Object.keys(p.stored().projects).length, 2); assert.ok(p.body.querySelector("#ask-modal"));
  inp.fire("keydown", { key: "Enter", repeat: false }); assert.equal(Object.keys(p.stored().projects).length, 3);
  // Dieselbe Taste drückt den Knopf mehrmals, bevor der Fokus im Fenster ist: es gibt trotzdem nur eines.
  const q = await board(two()), windows = () => q.all((n) => n.className === "modal-back").length, add = q.all((n) => n.dataset.k === "add:pending")[0], details = q.at("pill--detail", "x1");
  add.click(); add.click(); assert.equal(windows(), 1); q.body.querySelector(".modal__x").click(); assert.equal(windows(), 0); details.click(); details.click(); assert.equal(windows(), 1);
});

test("brett: die adresse eines projekts, das nicht in diesem browser ist, sagt das, lange genug zum lesen", async () => {
  let p = await board(two(), { search: "?p=gone" }); const n = p.body.querySelector("#toast");
  assert.equal(n.textContent, "That project is not in this browser"); await p.advance(5000); assert.ok(n.classList.contains("on")); await p.advance(4000); assert.equal(n.classList.contains("on"), false);
  for (const search of ["", "?p=y", "?new=1"]) { p = await board(two(), { search }); assert.equal(p.body.querySelector("#toast").textContent, "", search); }
});

test("brett: gleich nach dem umbenennen fragt das löschen nach dem neuen namen, und «zurück» führt nicht zum gelöschten projekt", async () => {
  const went = [], p = await page({ script: ["assets/dialog.js", "assets/project-head.js"], path: "/project", clock: true, store: { [KEY]: JSON.stringify(two()) }, globals: { MutationObserver: class { observe() {} } },
    prepare: (body, make) => { body.appendChild(make("header", { class: "top" })); const crumb = make("span", { id: "proj-name" }); body.appendChild(crumb); const main = make("div", { id: "main" }); main.dataset.project = "x"; body.appendChild(main);
      const head = make("div", { class: "view__head" }), title = make("div", { class: "view__title" }), input = make("input"); input.value = "Class trip"; title.appendChild(input); head.appendChild(title); main.appendChild(head); } });
  assert.deepEqual(p.errors, []); p.window.location.replace = (to) => went.push("replace " + to); Object.defineProperty(p.window.location, "href", { set: (to) => went.push("href " + to), get: () => "" });
  p.document.getElementById("proj-name").textContent = "Trip to the lake";          // was renamed() in project.js tut
  p.body.querySelector(".top__more").click(); p.withText(/^Delete project$/, "button")[0].click();
  assert.equal(p.body.querySelector(".dlg__title").textContent, "Delete “Trip to the lake”?"); p.body.querySelector(".dlg__ok").click();
  assert.deepEqual([Object.keys(JSON.parse(p.storage[KEY]).projects), went], [["y"], ["replace /projects"]]);
});

test("brett: gestaltung: die bahnen am telefon stehen in einer reihe, der titel zeigt den fokus, der pfeil ist 24 px gross", () => {
  const shell = read("assets", "project-shell.css").replace(/\/\*[\s\S]*?\*\//g, ""), css = read("assets", "project.css").replace(/\/\*[\s\S]*?\*\//g, "");
  for (const [, body] of shell.matchAll(/\.lanebar\{([^}]*)\}/g)) assert.doesNotMatch(body, /flex-wrap\s*:\s*wrap/);
  assert.match(/\.task__content:focus\{([^}]*)\}/.exec(css)[1], /box-shadow:[^;]*var\(--seal\)/);
  assert.match(/\.sec__chev\{([^}]*)\}/.exec(css)[1], /width:1\.5rem; height:1\.5rem/);
});

test("nachfrage: enter auf «cancel» löscht nichts, und tab bleibt im fenster", async () => {
  const p = await page({ script: "assets/dialog.js", clock: true }); assert.deepEqual(p.errors, []);
  let done = 0; const ask = () => p.window.__dlg.frage({ titel: "Delete “Class trip”?", knopf: "Delete", gefahr: true, weiter: () => { done++; } });
  const press = (key, repeat = false) => { let held = false; for (const fn of (p.document.listeners.keydown || []).slice()) fn.call(p.document, { key, repeat, preventDefault() { held = true; } }); return held; };
  const cancel = () => p.body.querySelector(".dlg__cancel"), ok = () => p.body.querySelector(".dlg__ok");
  ask(); await p.advance(50); assert.equal(p.focused(), cancel(), "wird etwas gelöscht, steht der Fokus auf «Cancel»");
  assert.equal(press("Enter", true), true, "eine gehaltene Taste beantwortet die Frage"); assert.equal(press("Enter"), false); assert.equal(done, 0, "Enter auf «Cancel» hat die Handlung ausgelöst");
  assert.equal(press("Tab"), true); assert.equal(p.focused(), ok()); press("Tab"); assert.equal(p.focused(), cancel(), "Tab verlässt das Fenster");
  cancel().click(); assert.equal(done, 0); assert.equal(ok(), null);
  ask(); ok().click(); assert.equal(done, 1); assert.equal(ok(), null);
});

test("aufzeichnung: zwei schritte im selben augenblick und ein zweiter reiter lassen die kette ganz", async () => {
  const later = new Date(Date.now() + 86400e3).toISOString(), b = sameBrowser({ "entrosana-app:token": JSON.stringify({ token: "tok", expires: later }) });
  const tab = async () => { const p = await page({ script: "assets/app.js", path: "/tools", browser: b, globals: { crypto: sealing().crypto, TextEncoder, __seeds: {} } }); assert.deepEqual(p.errors, []); return p.window.__hub; };
  const one = await tab(), two = await tab(); await Promise.all(["one", "two", "three"].map((x) => one.record("done", x))); await two.record("done", "other tab"); await one.record("done", "five");
  const all = JSON.parse(b.storage["entrosana-app:v1"]).records; assert.deepEqual(all.filter((r) => r.kind === "done").map((r) => r.text), ["one", "two", "three", "other tab", "five"]);
  let prev = ""; for (const r of all) { assert.equal(r.h, createHash("sha256").update(prev + "|" + [r.t, r.kind, r.project || "", r.text].join("|")).digest("hex"), "die Kette bricht bei «" + r.text + "»"); prev = r.h; }
});

// T24 (2026-12-28): leert jemand den Browser, holt ein Reiter, dessen Änderungen keinen Platz fanden, sie nicht nach.
test("brett: wurde der browser geleert, schreibt ein reiter mit nicht gespeicherten änderungen nichts zurück", async () => {
  // Der dritte Weg (2026-12-28): der Browser hielt die Seite aufbewahrt, sie hörte nichts vom Leeren und kommt mit «Zurück» wieder.
  for (const [type, event] of [["storage", { key: null, newValue: null }], ["storage", { key: KEY, newValue: null }], ["pageshow", { persisted: true }]]) {
    const p = await board(two()), f = full(p); p.at("prio", "x1").click(); assert.ok(p.body.querySelector("#unsaved")); f.room(); delete p.storage[KEY]; p.fireWindow(type, event); await p.advance(60000);
    assert.doesNotMatch(p.storage[KEY] || "", /Class trip|Reading week/); assert.doesNotMatch(p.text(), /Book the bus/); let asked = 0; p.fireWindow("beforeunload", { preventDefault() { asked++; } }); assert.equal(asked, 0); assert.deepEqual(p.errors, []);
  }
});
