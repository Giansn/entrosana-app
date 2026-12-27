// team-list-width.test.mjs — auf der Teamseite behält die Spalte mit Name und Titel bei jeder Breite ihren Platz (2026-12-27).
// Anlass: gleich über 760 px kam die Leiste dazu, und die festen Spalten der Kästen (.rev) brauchten mehr, als daneben übrig
// war. Bis etwa 900 px hatte die Hauptspalte keine Breite: jedes Wort brach nach jedem Buchstaben um, ein Kasten wurde über
// 5000 px hoch, und die Seite liess sich seitwärts schieben. Gerechnet wird hier, gemessen wurde in drei Browsern.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const CSS = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "..", "assets", "app.css"), "utf8");
const BESIDE = 357;   // px, die Leiste, Ränder, Innenabstand des Kastens und Rollbalken vom Fenster nehmen (gemessen bei 1140 und 1280 px)

test("teamseite: wo die spalten eines kastens nebeneinander stehen, bleiben der hauptspalte mindestens 13rem", () => {
  const [, columns, gap] = /^\.rev\{[^}]*grid-template-columns:([^;]+);\s*gap:([\d.]+)rem/m.exec(CSS);
  const parts = columns.trim().split(/\s+/), fixed = parts.filter((c) => /^[\d.]+rem$/.test(c)).reduce((n, c) => n + parseFloat(c), 0);
  assert.deepEqual(parts.filter((c) => !/^[\d.]+rem$/.test(c)), ["minmax(0,1fr)"], "eine Spalte nimmt, was übrig ist");
  const stacked = Number(/@media \(max-width:(\d+)px\)\{ \.rev\{ grid-template-columns:minmax\(0,1fr\);/.exec(CSS)[1]);
  const left = (stacked + 1 - BESIDE) / 16 - fixed - Number(gap) * (parts.length - 1);
  assert.ok(left >= 13, `bei ${stacked + 1} px bleiben der Hauptspalte ${left.toFixed(1)}rem`);
});

// Textprüfung T17 (2026-12-27): «new address» braucht 97 px und die Zelle .8em Rand je Seite; die Spalte hatte 96 px. Der Knopf ragte
// bei jeder Fensterbreite aus der Gruppe und war angeschnitten. Bei 1280 px misst der Rahmen 967 px (drei Browser).
test("dienste: die letzte spalte fasst ihren knopf, und die liste passt ab 1280 px in ihren rahmen", () => {
  const rem = (n) => Number([...CSS.matchAll(new RegExp(`^\\.grp \\.tbl th:nth-child\\(${n}\\)\\{ width:([\\d.]+)rem \\}`, "gm"))].pop()[1]);   // die letzte Regel gilt
  const min = Number(/^\.grp \.tbl\{ table-layout:fixed; min-width:([\d.]+)rem \}/m.exec(CSS)[1]);
  assert.ok(rem(7) * 16 >= 97 + 2 * 12.8, `die letzte Spalte hat ${rem(7)}rem`);
  assert.ok(min * 16 <= 967, `die Liste ist mindestens ${min * 16} px breit`);
  assert.ok(min - [1, 2, 4, 5, 6, 7].reduce((n, c) => n + rem(c), 0) >= 9, "der Beschreibung bleiben mindestens 9rem");
  assert.match(CSS, /^@media \(min-width:760px\)\{ \.grp \.tbl td\.num \.rowact\{ white-space:normal \} \}/m, "ein längeres Wort bricht um");
});

// Was mit den längeren Wörtern anderer Sprachen über den Rand ging (gemessen auf Deutsch, COM und die Leitung, 2026-12-27).
test("karten, reiter und knopfreihen halten auch längere wörter; die engere startseite gilt nur ausserhalb des englischen", () => {
  const SHELL = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "..", "assets", "project-shell.css"), "utf8");
  const cards = [...CSS.matchAll(/\.cards(?:--2)?\{[^}]*grid-template-columns:([^;}]+?)\s*\}/g)].map((m) => m[1]); assert.equal(cards.length, 5);
  for (const c of cards) assert.match(c, /^(repeat\([23],minmax\(0,1fr\)\)|minmax\(0,1fr\))$/, c);
  assert.match(CSS, /\.pf__main > \.tabs \.tabs__b\{ flex:1 1 auto; min-width:0;/); assert.match(CSS, /\.hero__act \.btn\{ white-space:normal \}/);
  assert.match(SHELL, /\.view__tools\{ flex:1 1 100%; gap:\.4rem; flex-wrap:wrap \} \.view__tools \.seg\{ flex:none \}/); assert.match(SHELL, /^\.modal__row\{[^}]*flex-wrap:wrap \}\n\.modal__foot\{ flex-wrap:wrap \}/m);
  const narrow = /@media \(max-width:399\.98px\)\{\n([\s\S]*?)\n\}/.exec(CSS)[1].split("\n"); assert.equal(narrow.length, 4); for (const l of narrow) assert.match(l, /^  html:not\(:lang\(en\)\) \.solo__top/);
});
