// page-style.test.mjs — Regeln der Gestaltung, an denen ein Fehler hing (zweite Runde nach der unabhängigen Prüfung
// vom 2026-12-27, Punkt C1). Ohne Browser lässt sich nur prüfen, dass die Regel dasteht; gemessen wurde in Chromium,
// Firefox und WebKit bei 1024, 1366 und 390 px (siehe launch/SECURITY-FIXES-20261227.md, «Second round»).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const css = readFileSync(join(ROOT, "assets", "app.css"), "utf8");
// Die Erklärungen einer Regel als Text, ohne Leerraum, oder null, wenn es die Regel nicht gibt.
const rule = (selector) => { const i = css.indexOf("\n" + selector + "{"); return i < 0 ? null : css.slice(css.indexOf("{", i) + 1, css.indexOf("}", i)).replace(/\s+/g, ""); };

// Der Schalter «Show my public page» steht in einem .field. Dort gilt für jedes input «width:100%»: das unsichtbare,
// absolut gesetzte Kästchen des Schalters wurde so breit wie das Feld, und die Kontoseite liess sich im Reiter
// «Profile» ab 1024 px um 345 px zur Seite schieben.
test("gestaltung: das kästchen eines schalters in einem feld nimmt nicht die breite des feldes", () => {
  const field = rule(".field input, .field select, .field textarea"), toggle = rule(".field .toggle input");
  assert.ok(field && /width:100%/.test(field), "die Regel für Felder hat sich geändert: dieser Test muss neu überlegt werden");
  assert.ok(toggle, "es fehlt die Regel «.field .toggle input»");
  assert.match(toggle, /width:auto/); assert.match(toggle, /min-height:0/);
  assert.ok(css.indexOf("\n.field .toggle input{") > css.indexOf("\n.field input, .field select, .field textarea{"), "die Ausnahme muss nach der Regel stehen, sonst gewinnt die Regel");
});
