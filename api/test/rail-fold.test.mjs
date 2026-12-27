// Die Leiste: «Record trail» ist zugeklappt, bis jemand die Gruppe öffnet, und die Aufzeichnung steht nur noch dort
// (2026-12-27, Wunsch des Eigentümers: «make the record trail folded in by default» und «remove this section from the
// app. the record should only be found in the fold out»). Dazu der Schalter für hell und dunkel auf der Projektseite,
// der sein Zeichen zweimal zeigte.
//   1. Jede Seite mit der Leiste trägt die Gruppe als <details> ohne «open», mit den vier Einträgen darin.
//   2. Das Skript der Leiste: zu, solange nichts gewählt ist; offen, wenn es so gespeichert ist oder der aktive
//      Eintrag darin liegt; gespeichert wird nur nach einem Klick auf den Titel.
//   3. Der Arbeitsplatz hat den Abschnitt «The record» nicht mehr, und weder die Kontoseite noch die Suche führen
//      zur Aufzeichnung.
//   4. Die Regeln, die Teile der Leiste verbergen (kurzes Menü für Besuchende, zugeklappte Leiste am Telefon), fassen
//      die Gruppe; die Regel für den Schalter hält auch gegen eine später geladene Regel für .iconbtn.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { page } from "./page-stand-in.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const read = (...p) => readFileSync(join(ROOT, ...p), "utf8");
const PAGES = readdirSync(ROOT).filter((f) => f.endsWith(".html") && read(f).includes('data-i18n="rail.records.all"'));

test("leiste: auf jeder seite ist «record trail» eine zugeklappte gruppe mit ihren vier einträgen", () => {
  assert.equal(PAGES.length, 16, "seiten mit der leiste: " + PAGES.join(", "));
  for (const f of PAGES) {
    const s = read(f);
    const m = /<details class="rail__fold" id="rail-records">\s*<summary class="rail__group" data-i18n="rail\.group\.records">Record trail<\/summary>([\s\S]*?)<\/details>/.exec(s);
    assert.ok(m, f + ": die Gruppe ist kein <details class=\"rail__fold\"> ohne «open»");
    assert.equal((s.match(/rail\.group\.records/g) || []).length, 1, f + ": der Titel steht mehr als einmal da");
    assert.equal((s.match(/<details class="rail__fold"/g) || []).length, 1, f);
    const inside = m[1];
    for (const mark of ['href="/records" ', 'href="/records?when=today"', 'data-act="verify"', 'data-act="export"']) {
      assert.ok(inside.includes(mark), f + ": in der Gruppe fehlt " + mark);
      assert.equal(s.split(mark).length - 1, 1, f + ": " + mark + " steht auch ausserhalb der Gruppe");
    }
    assert.equal((inside.match(/class="rail__item/g) || []).length, 4, f + ": in der Gruppe stehen nicht genau vier Einträge");
  }
});

// Das Stück des Leistenskripts, das die Gruppe verdrahtet (das ganze Skript braucht mehr, als der Ersatz kennt).
const SCRIPT = read("assets", "rail-projects.js");
const A = SCRIPT.indexOf("  var fold = document.querySelector(\".rail__fold\");"), B = SCRIPT.indexOf("  // Der Burger unter 760 px");
const PIECE = { name: "rail-projects.js (Gruppe «Record trail»)", text: "(function () {\n" + SCRIPT.slice(A, B) + "\n})();" };
const rail = (store, active) => page({ script: PIECE, store, prepare: (body, make) => {
  const fold = make("details", { class: "rail__fold", id: "rail-records" }), sum = make("summary", { class: "rail__group" });
  fold.open = false; fold.appendChild(sum);
  for (const [i, href] of ["/records", "/records?when=today"].entries()) fold.appendChild(make("a", { class: "rail__item" + (active && i === 0 ? " is-active" : ""), href }));
  body.appendChild(fold);
} });
const parts = (p) => { const fold = p.all((n) => n.tag === "details")[0]; return { fold, sum: fold.children[0] }; };
// Was der Browser bei einem Klick auf den Titel tut: «click» am Titel, dann wechselt «open», dann «toggle».
const press = (fold, sum) => { sum.fire("click"); fold.open = !fold.open; fold.fire("toggle"); };

test("leiste: das stück des skripts ist gefunden", () => { assert.ok(A > 0 && B > A, "die Marken im Skript der Leiste fehlen"); });

test("leiste: die gruppe ist zu, bis jemand sie öffnet, und merkt sich die wahl", async () => {
  let p = await rail({}); let { fold, sum } = parts(p);
  assert.deepEqual(p.errors, []);
  assert.equal(fold.open, false, "ohne gespeicherte Wahl steht die Gruppe offen");
  assert.equal(p.storage["entrosana-rail:records"], undefined, "es wurde etwas gespeichert, ohne dass jemand gewählt hat");
  press(fold, sum);
  assert.equal(fold.open, true); assert.equal(p.storage["entrosana-rail:records"], "open", "das Öffnen von Hand ist nicht gespeichert");
  press(fold, sum);
  assert.equal(fold.open, false); assert.equal(p.storage["entrosana-rail:records"], "closed", "das Schliessen von Hand ist nicht gespeichert");
  // Die nächste Seite: gespeichert «open» → offen; gespeichert «closed» → zu.
  p = await rail({ "entrosana-rail:records": "open" }); assert.equal(parts(p).fold.open, true, "die gespeicherte Wahl «open» gilt auf der nächsten Seite nicht");
  p = await rail({ "entrosana-rail:records": "closed" }); assert.equal(parts(p).fold.open, false);
});

test("leiste: auf der seite der aufzeichnungen steht die gruppe offen, ohne dass das als wahl gilt", async () => {
  const p = await rail({}, true); const { fold } = parts(p);
  assert.equal(fold.open, true, "der aktive Eintrag liegt in einer zugeklappten Gruppe");
  fold.fire("toggle");   // der Browser meldet auch das Öffnen durch das Skript
  assert.equal(p.storage["entrosana-rail:records"], undefined, "das Öffnen durch das Skript wurde als Wahl gespeichert: die Gruppe bliebe danach überall offen");
  // Auch mit gespeichertem «closed» bleibt sie hier offen, und die Wahl bleibt, wie sie war.
  const q = await rail({ "entrosana-rail:records": "closed" }, true); parts(q).fold.fire("toggle");
  assert.equal(parts(q).fold.open, true); assert.equal(q.storage["entrosana-rail:records"], "closed");
});

test("leiste: ein gesperrter speicher lässt die gruppe trotzdem klappen", async () => {
  const p = await page({ script: { name: PIECE.name, text: "var localStorage = { getItem: function () { throw new Error('gesperrt'); }, setItem: function () { throw new Error('gesperrt'); } };\n" + PIECE.text },
    prepare: (body, make) => { const fold = make("details", { class: "rail__fold" }); fold.open = false; fold.appendChild(make("summary", {})); body.appendChild(fold); } });
  const { fold, sum } = parts(p);
  assert.deepEqual(p.errors, []); assert.equal(fold.open, false);
  assert.doesNotThrow(() => press(fold, sum)); assert.equal(fold.open, true);
});

test("aufzeichnung: der arbeitsplatz hat keinen abschnitt mehr dazu, konto und suche führen nicht mehr hin", () => {
  const index = read("index.html"), app = read("assets", "app.js");
  for (const gone of ["chain-receipt", "chain-note", "page.workspace.theRecord", "page.workspace.thisBrowserLogsEach"]) assert.ok(!index.includes(gone), "index.html: " + gone + " steht noch da");
  for (const gone of ["paintChain", "chain-receipt", "chain-note", "app.chain."]) assert.ok(!app.includes(gone), "app.js: " + gone + " steht noch da");
  assert.ok(!read("assets", "me.js").includes('"/records"'), "die Kontoseite führt noch zur Aufzeichnung");
  assert.ok(!read("assets", "search.js").includes('"/records"'), "die Suche führt noch zur Aufzeichnung");
  assert.ok(!read("assets", "app.css").includes(".receipt"), "app.css: die Regeln der Quittung stehen noch da");
  // Prüfen und herunterladen bleiben: die beiden Handlungen der Gruppe sagen ihr Ergebnis in der Meldezeile.
  assert.ok(app.includes('act === "verify"') && app.includes('act === "export"') && app.includes("entrosana-record-trail.md"));
  const EN = JSON.parse(read("assets", "i18n", "en.json"));
  assert.ok(!/the record\b/i.test(read("assets", "search.js") + EN["search.page.workspaceLine"].text), "die Suche verspricht die Aufzeichnung noch auf dem Arbeitsplatz");
  for (const k of Object.keys(EN)) assert.ok(!/^(app\.chain\.|page\.workspace\.(theRecord|thisBrowserLogsEach|nothingRecordedYet)$|search\.page\.records|me\.docs\.trail$)/.test(k), "en.json: " + k + " steht noch da");
});

test("stilregeln: die gruppe ist verborgen, wo die leiste kurz oder zu ist; der schalter für hell und dunkel hält", () => {
  const css = read("assets", "app.css").replace(/\s+/g, " ");
  assert.ok(css.includes('html[data-rail="short"] .rail > .rail__fold{ display:none }'), "im kurzen Menü für Besuchende bliebe die Gruppe stehen");
  assert.ok(css.includes(".rail:not(.is-open) .rail__fold,"), "in der zugeklappten Leiste am Telefon bliebe die Gruppe stehen");
  assert.ok(!css.includes(".rail > .rail__group ~ .rail__group ~ .rail__item"), "die alte Regel für die Einträge hinter dem zweiten Gruppentitel steht noch da");
  assert.ok(/\.rail__fold > summary::-webkit-details-marker\{ display:none \}/.test(css) && /\.rail__fold\[open\] > summary::after\{ transform:rotate\(90deg\) \}/.test(css));
  // Am Telefon ist der Titel ein Fingerziel von 44 px: die Regel muss hinter der Grundregel stehen, sonst gilt deren
  // kleinere Mindesthöhe (die unabhängige Prüfung mass 43,9 px).
  const base = css.indexOf("min-height:1.5rem; border-radius:var(--radius); opacity:1;"), phone = css.lastIndexOf("@media (max-width:759.98px){ .rail__fold > summary{ min-height:2.75rem } }");
  assert.ok(base > 0 && phone > base, "die Mindesthöhe am Telefon steht nicht hinter der Grundregel des Titels");
  assert.equal(css.split(".rail__fold > summary{ min-height").length - 1, 1, "die Mindesthöhe des Titels steht ein zweites Mal da");
  // project.css wird nach app.css geladen und setzt für .iconbtn Schriftgrösse und Raster: die Regel für den Schalter
  // muss schwerer wiegen als eine Klasse allein, sonst steht das Zeichen als Schrift unter der Zeichnung.
  assert.match(read("assets", "project.css"), /\.iconbtn\{[^}]*display:grid[^}]*font-size:1\.1rem/, "project.css setzt die Regel nicht mehr, gegen die hier geprüft wird");
  assert.ok(css.includes("[data-theme-toggle], button.iconbtn[data-theme-toggle]{ font-size:0; line-height:0 }"), "die Schriftgrösse 0 des Schalters hält nicht gegen .iconbtn");
  assert.ok(css.includes("[data-theme-toggle], button.iconbtn[data-theme-toggle]{ display:inline-flex;"), "die Anordnung des Schalters hält nicht gegen .iconbtn");
  for (const f of readdirSync(ROOT).filter((x) => x.endsWith(".html"))) for (const m of read(f).match(/<[a-z]+[^>]*data-theme-toggle[^>]*>/g) || []) assert.match(m, /^<button class="iconbtn"/, f + ": der Schalter ist kein button.iconbtn, die Regel fasst ihn nicht: " + m.slice(0, 80));
});
