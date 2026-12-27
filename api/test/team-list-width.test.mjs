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
