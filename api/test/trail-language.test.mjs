// trail-language.test.mjs — die Zeilen der Aufzeichnung im Browser (T9d, 2026-12-28).
// Eine Zeile entsteht in der Sprache, die die Seite in dem Moment hat, und wird so gesiegelt; ältere Zeilen werden nie umgeschrieben, sonst bräche die
// Kette. Vorher standen auf einer deutschen Seite englische Sätze, und die Spalte «kind» zeigte das Kürzel, mit dem die Zeile gespeichert ist.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { page, sameBrowser, sealing } from "./page-stand-in.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const TOKEN = "entrosana-app:token", TRAIL = "entrosana-app:v1", BOARD = "entrosana-todo-demo:v3", LATER = new Date(Date.now() + 30 * 86400e3).toISOString();
const SIGNED = { [TOKEN]: JSON.stringify({ token: "tok", expires: LATER, id: 3, standing: "collector", name: "Anna Meier" }) };
const hash = (s) => createHash("sha256").update(s).digest("hex"), payload = (r) => [r.t, r.kind, r.project || "", r.text].join("|");
const chain = (...lines) => { let prev = ""; return lines.map(([kind, text], i) => { const r = { t: `2026-12-2${i}T09:00:00.000Z`, kind, text, project: null }; r.h = prev = hash(prev + "|" + payload(r)); return r; }); };
const DE = { "app.line.page": "Seite geöffnet — {path}", "app.line.opened": "Projekt aus der Checkliste «{title}» eröffnet", "app.kind.view": "Seite", "app.kind.done": "erledigt", "app.kind.lane": "verschoben",
  "project.line.done": "Schritt erledigt — {step}", "project.line.undone": "Schritt wieder offen — {step}", "project.line.lane": "Aufgabe verschoben — {step}: {from} → {to}", "project.lane.pending": "Ausstehend", "project.lane.inProgress": "In Arbeit" };
const globals = () => ({ crypto: sealing().crypto, TextEncoder, __seeds: { "hub/001": { title: "Klassenreise", steps: [{ t: "Bus buchen", n: "" }] } } });

test("aufzeichnung: eine neue zeile steht in der sprache der seite, die alten bleiben, die kette hält, die spalte zeigt ein wort", async () => {
  const old = chain(["view", "Page opened — /tools"], ["done", "Step done — Book the bus"], ["lane", "Task moved — Ask: Pending → Done"], ["rename", "Project renamed"]);
  const browser = sameBrowser({ ...SIGNED, [TRAIL]: JSON.stringify({ projects: {}, records: old }) });
  const p = await page({ script: "assets/app.js", path: "/records", hosts: ["trail"], browser, words: DE, globals: globals() }); assert.deepEqual(p.errors, []);
  const now = JSON.parse(browser.storage[TRAIL]).records;
  assert.deepEqual(now.slice(0, 4), old); assert.deepEqual(now.map((r) => r.text).slice(4), ["Seite geöffnet — /records"]); assert.equal(now[4].kind, "view");
  assert.equal(now[4].h, hash(old[3].h + "|" + payload(now[4]))); assert.match(p.text(), /chain verified · 5 records/); assert.equal(p.text().split("chain verified").length, 2, "die Zeile über die Kette steht einmal da, auch wenn die Seite zweimal zeichnet");
  assert.deepEqual(p.all((n) => n.className === "svc__s").map((n) => n.textContent), ["Seite", "rename", "verschoben", "erledigt", "Seite"]);
  // Englisch: die Wörter der Spalte, und die Zeile wie bisher.
  const en = sameBrowser({ ...SIGNED, [TRAIL]: JSON.stringify({ projects: {}, records: chain(["undone", "a"], ["open", "b"], ["lane", "c"]) }) }), q = await page({ script: "assets/app.js", path: "/records", hosts: ["trail"], browser: en, globals: globals() });
  assert.deepEqual(q.all((n) => n.className === "svc__s").map((n) => n.textContent), ["page", "moved", "project", "reopened"]); assert.equal(JSON.parse(en.storage[TRAIL]).records[3].text, "Page opened — /records");
});

test("aufzeichnung: das brett schreibt seine schritte und ein geöffnetes projekt in der sprache der seite, mit den worten der bahnen", async () => {
  const card = (id, content, order) => ({ id, content, section_id: "pending", order, priority: 1, labels: [], description: "", instructions: "" }), lines = [];
  const stored = { active: "x", projects: { x: { id: "x", name: "Reise", view: "board", sort: "manual", showDone: true, tasks: [card("x1", "Bus {step} buchen", 0), card("x2", "Eltern fragen", 1)] } } };
  const open = (search, words) => page({ script: "assets/project.js", hosts: ["projects", "main"], clock: true, path: "/project", search, words, store: { [BOARD]: JSON.stringify(stored) },
    globals: { ...globals(), getComputedStyle: () => ({ lineHeight: "20px", paddingTop: "0", paddingBottom: "0" }), Event: class { constructor(type) { this.type = type; } }, confirm: () => true, scrollY: 0, scrollTo() {}, __hub: { state: () => ({ projects: {} }), record: (kind, text, project) => { lines.push([kind, text, project]); } } } });
  const p = await open("", DE), at = (cls, id) => p.all((n) => n.className.split(" ").includes(cls) && n.closest("[data-id=" + id + "]"))[0]; assert.deepEqual(p.errors, []);
  at("check", "x1").click(); at("check", "x1").click(); const move = at("move-sel", "x2"); move.value = "in_progress"; move.fire("change");
  assert.deepEqual(lines.splice(0), [["done", "Schritt erledigt — Bus {step} buchen", "x"], ["undone", "Schritt wieder offen — Bus {step} buchen", "x"], ["lane", "Aufgabe verschoben — Eltern fragen: Ausstehend → In Arbeit", "x"]]);
  await open("?p=hub%2F001", DE); assert.deepEqual(lines.splice(0), [["open", "Projekt aus der Checkliste «Klassenreise» eröffnet", "hub/001"]]);
  await open("?p=hub%2F001", null); assert.deepEqual(lines.splice(0), [["open", "Project opened from the checklist «Klassenreise»", "hub/001"]]);
});

test("aufzeichnung: nach dem senden eines vorschlags steht der schritt mit seinen eigenen worten da", async () => {
  const lines = [], steps = [{ t: "Write it down" }, { t: "Submit to the Hub", n: "" }];
  const p = await page({ script: "assets/submit.js", hosts: ["submit"], path: "/contribute/submit", search: "?seed=contribute/000", store: SIGNED, words: DE, api: { "POST /api/contributions": () => [202, { ok: true, id: 7, status: "confirmed", mail: false, trail_ok: null }], "GET /api/me": () => [200, { id: 3, email: "anna@example.org", name: "Anna Meier", standing: "collector", roles: [] }] },
    globals: { __hub: { state: () => ({ projects: { "contribute/000": { id: "contribute/000", seed: "contribute/000", title: "Ein Vorschlag", steps } }, records: [] }), save() {}, say() {}, record: (kind, text) => lines.push([kind, text]), markdown: () => "" } } });
  assert.deepEqual(p.errors, []); const f = p.all((x) => x.tag === "form")[0];
  for (const i of f.querySelectorAll("input")) { if (i.type === "text" && !i.value) i.value = "Honest records"; if (i.type === "email") i.value = "anna@example.org"; if (i.type === "checkbox") i.checked = true; }
  f.querySelectorAll("textarea")[0].value = "What it does, in enough words, and how it is checked."; for (const x of f.querySelectorAll("select")) if (!x.value) x.value = "social";
  f.fire("submit"); await p.settle();
  assert.deepEqual(lines, [["done", "Schritt erledigt — Submit to the Hub"]], p.text().slice(-500)); assert.equal(steps[1].checked, true);
});

test("aufzeichnung: keine zeile hat einen festen englischen satz", () => {
  for (const f of readdirSync(join(ROOT, "assets")).filter((x) => x.endsWith(".js"))) for (const m of readFileSync(join(ROOT, "assets", f), "utf8").matchAll(/\brecord\("(\w+)", ([^,)]+)/g)) assert.match(m[2], /^(?:I\.|I18N\.)?t\("[a-z]+\.line\.\w+"$/, `${f}: ${m[0]}`);
});
