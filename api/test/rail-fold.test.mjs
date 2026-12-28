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
  assert.ok(css.includes('html[data-rail="short"] .rail__list > .rail__fold{ display:none }'), "im kurzen Menü für Besuchende bliebe die Gruppe stehen");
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

// ---------------------------------------------------------------- Die Leiste passt ins Fenster (Eigentümer, 2026-12-28)
// Auf einem Laptop mit 1255 x 631 px lagen auf Deutsch 177 px der Leiste unter dem Rand, auch der Umschalter EN/DE. Gemessen ist in Chromium, Firefox und WebKit auf vierzehn Seiten, in
// dreizehn Fenstern und beiden Sprachen; hier steht, was sich ohne Browser prüfen lässt: der Aufbau, die Regeln, an denen es hängt, und das Skript.
const SHELLS = [join("docs-site", "shell.html"), join("atrium-site", "shell.html")];
const parted = (f) => {   // die Leiste einer Seite in drei Teilen: vor der Liste, darin, danach
  const s = read(f), rail = s.slice(s.indexOf('<aside class="rail'), s.indexOf("</aside>")), from = rail.indexOf('<div class="rail__list">'); assert.ok(from > 0, f + ": die Liste fehlt");
  let depth = 0; for (const m of rail.slice(from).matchAll(/<(\/?)div\b/g)) { depth += m[1] ? -1 : 1; if (!depth) return [rail.slice(0, from), rail.slice(from, from + m.index), rail.slice(from + m.index)]; }
  assert.fail(f + ": die Liste ist nicht geschlossen");
};
test("leiste: was rollen darf, liegt in der liste; marke, konto und fuss liegen ausserhalb, auf jeder seite, in den docs und im atrium", () => {
  for (const f of [...PAGES, ...SHELLS]) {
    const [before, inside, after] = parted(f);
    assert.ok(before.includes("rail__brand") && before.includes("rail__burger") && before.includes("rail__rule"), f); assert.ok(after.includes('class="rail__end"'), f + ": der Fuss mit dem Umschalter rollte mit");
    for (const part of [before, after]) assert.doesNotMatch(part, /rail__(item|group|row|proj|fold)\b/, f + ": ein Eintrag liegt neben der Liste");
    assert.match(inside, SHELLS.includes(f) ? /\{\{nav\}\}/ : /href="\/workspace"[\s\S]*href="\/contribute"[\s\S]*id="rail-records"/, f);
  }
});

test("leiste: ein niedriges fenster nimmt den abständen, nicht der schrift und nicht den zielen; reicht es nicht, rollt allein die liste, und am telefon bleibt alles im fluss", () => {
  const css = read("assets", "app.css").replace(/\/\*[\s\S]*?\*\//g, "").replace(/\s+/g, " ");
  const from = css.indexOf("@supports (height:100dvh){ @media (min-width:760px){"), block = css.slice(from, css.indexOf("} }", css.indexOf(".rail__end a:not(.rail__langbtn){", from))); assert.ok(from > 0, "der Block für die Höhe fehlt");
  assert.ok(css.slice(0, from).trimEnd().endsWith(".rail__list{ display:contents }"), "am Telefon wäre die Liste ein eigener Kasten");
  assert.doesNotMatch(block, /font-size|line-height/); const rule = (sel) => { const i = block.indexOf(" " + sel + "{"); assert.ok(i >= 0, "keine Regel " + sel); return block.slice(block.indexOf("{", i) + 1, block.indexOf("}", i)); };
  assert.match(rule(".rail"), /overflow:hidden;/); assert.match(rule(".rail__list"), /min-height:0; overflow:hidden auto;/);
  // Das kleinste Ziel: die Zeile eines Eintrags ist so hoch wie sein Zeichen (1.4rem), dazu zweimal der kleinste Abstand; ein Verweis am Fuss ist eine Zeile von .7rem mal 1.55.
  const least = (sel, base) => base + 2 * Number(/padding-block:calc\((\.\d+)rem \+ var\(--luft\)/.exec(rule(sel))[1]) * 16; assert.match(css, /\.rail__glyph\{ width:1\.4rem; height:1\.4rem;/);
  assert.ok(least(".rail__item, .nav__projects .navitem", 22.4) >= 23.3, "ein Eintrag wäre zu niedrig"); assert.match(rule(".rail__end a:not(.rail__langbtn)"), /min-width:1\.5rem/, "«Docs» ist kürzer als 24 px");
  // Mit dem vollen Mass sind die Abstände die von vorher: am grossen Bildschirm ändert sich nichts.
  const full = (sel, prop) => { const m = new RegExp(prop + ":calc\\((?:([\\d.]+)rem \\+ )?var\\(--luft\\) \\* (\\.\\d+)\\)").exec(rule(sel)); assert.ok(m, sel + " " + prop); return Math.round((Number(m[1] || 0) + 12.5 * Number(m[2])) * 100) / 100; };
  assert.deepEqual([full(".rail__item, .nav__projects .navitem", "padding-block"), full(".rail__rule", "margin-bottom"), full(".rail__group", "padding-block"), full(".rail", "padding-block"), full(".rail", " gap")], [.42, 1.15, 1, 1.35, .2]);
  assert.match(block, /\.rail\.is-more \.rail__list\{ --unten:2\.2rem \} \.rail\.is-past \.rail__list\{ --oben:2\.2rem \}/); assert.match(block, /\.rail\.is-more \.rail__list, \.rail\.is-past \.rail__list\{ -webkit-mask-image:linear-gradient\(transparent, #000 var\(--oben, 0rem\), #000 calc\(100% - var\(--unten, 0rem\)\), transparent\);/, "niemand sieht, dass es weitergeht");
  // Der Name neben einem Zähler: ein leerer Zähler nimmt keinen Platz, sonst bricht «Laufende Dienste» um und die Zeile fehlt unten.
  assert.ok(css.includes(".rail__item .rail__count:empty{ display:none }") && css.includes(".rail__item .rail__count{ flex:1 0 auto; margin-left:-.4rem; padding-left:0; text-align:right }"));
});

// Das zweite Stück des Skripts, mit Massen, die der Test vorgibt: hier gibt es kein Layout.
const C = SCRIPT.indexOf('  var rail = document.querySelector(".rail"), list'), ROLL = { name: "rail-projects.js (Liste)", text: "(function () {\n" + SCRIPT.slice(C) };
const rolling = async (inside, outside, { active = false, top = 0 } = {}) => {
  let list, rail, on, scrolled = 0; const seen = [], p = await page({ script: ROLL, clock: true, globals: { ResizeObserver: class { constructor(fn) { this.fn = fn; seen.push(this); this.of = []; } observe(n) { this.of.push(n); } }, addEventListener: (type, fn) => { seen[type] = fn; } },
    prepare: (body, make) => { rail = make("aside", { class: "rail" }); list = make("div", { class: "rail__list" }); rail.appendChild(make("a", { class: "rail__brand" })); rail.appendChild(list); body.appendChild(rail);
      for (let i = 0; i < 3; i++) { const n = make("a", { class: "rail__item" + (active && i === 2 ? " is-active" : "") }); list.appendChild(n); if (active && i === 2) { on = n; n.scrollIntoView = (how) => { scrolled++; assert.deepEqual({ ...how }, { block: "nearest" }); list.scrollTop = list.scrollHeight - list.clientHeight; }; } }
      Object.assign(list, { scrollHeight: inside, clientHeight: outside, scrollTop: top, offsetTop: 90 }); } });
  assert.deepEqual(p.errors, []); const roll = (to) => { list.scrollTop = to; list.fire("scroll"); };
  return { p, list, rail, on, seen, roll, marks: () => ["is-more", "is-past", "has-scroll", "is-scrolling"].filter((c) => rail.classList.contains(c)), moved: () => scrolled };
};
test("leiste: passt alles, ist nichts angezeigt; sonst sagt die liste, wo es weitergeht, und nach dem rollen verschwindet der griff wieder", async () => {
  assert.ok(C > 0, "das Stück für die Liste fehlt"); let k = await rolling(400, 400); assert.deepEqual(k.marks(), []); assert.deepEqual(k.seen[0].of, [k.list, ...k.list.children], "wächst ein Eintrag, sieht die Leiste nach"); assert.equal(k.list.tabIndex, -1, "Firefox hielte mit Tab auch auf dem Kasten, ohne einen Namen dafür");
  k = await rolling(500, 400); assert.deepEqual(k.marks(), ["is-more", "has-scroll"]); k.roll(40); assert.deepEqual(k.marks(), ["is-more", "is-past", "has-scroll", "is-scrolling"]); k.roll(100); assert.deepEqual(k.marks(), ["is-past", "has-scroll", "is-scrolling"], "am Ende kommt nichts mehr");
  const grip = k.rail.children[0].children[0].style; assert.deepEqual([k.rail.children[0].className, grip.height, grip.transform], ["rail__scroll", "320px", "translateY(170px)"], "der Griff steht am Ende der Liste, unter der Marke"); await k.p.advance(800); assert.deepEqual(k.marks(), ["is-past", "has-scroll"]);
  // Das Fenster wird höher, oder eine Gruppe klappt zu: alles passt wieder.
  Object.assign(k.list, { clientHeight: 500, scrollTop: 0 }); k.seen.resize(); assert.deepEqual(k.marks(), []); k.list.scrollHeight = 620; k.seen[0].fn(); assert.deepEqual(k.marks(), ["is-more", "has-scroll"]);
  k = await rolling(0, 0); assert.deepEqual(k.marks(), [], "am Telefon hat die Liste keinen Kasten");
});

test("leiste: der eintrag der seite ist zu sehen, auch wenn der umschalter der liste erst beim fertigen laden eine zeile nimmt; wer schon gerollt hat, bleibt, wo er ist", async () => {
  let k = await rolling(500, 400, { active: true }); assert.deepEqual([k.moved(), k.list.scrollTop], [1, 100]);
  k = await rolling(400, 400, { active: true }); assert.equal(k.moved(), 0, "passt alles, rollt nichts"); k.list.clientHeight = 370; k.seen.load(); assert.deepEqual([k.moved(), k.list.scrollTop], [1, 30]);
  k = await rolling(400, 400, { active: true }); k.list.clientHeight = 370; k.roll(12); k.seen.load(); assert.deepEqual([k.moved(), k.list.scrollTop], [0, 12]);
  k = await rolling(500, 400); k.seen.load(); assert.equal(k.list.scrollTop, 0, "ohne Eintrag dieser Seite bleibt die Liste oben");
});
