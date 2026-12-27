// stored-switches.test.mjs — ein Schalter zeigt, was gespeichert ist, auch nach «Zurück» (2026-12-27).
// Anlass: Die Durchsicht des Bretts fand, dass Chrome beim Zurückgehen die alten Inhalte in die neu gezeichneten Felder
// füllt. Bei einem Schalter wie «Show my public page» stünde dann die frühere Stellung da, nicht die gespeicherte.
// autocomplete «off» nimmt ein Feld davon aus.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");

test("konto und status: jeder schalter mit gespeichertem stand ist vom wiederherstellen ausgenommen", () => {
  for (const [file, expected] of [["me.js", 2], ["status.js", 2]]) {
    const boxes = [...readFileSync(join(ROOT, "assets", file), "utf8").matchAll(/(\w+)\.type = "checkbox";(.{0,30})/g)].filter((m) => m[1] !== "age");   // «age» wird jedes Mal neu beantwortet
    assert.equal(boxes.length, expected, file + ": Schalter gefunden " + boxes.length);
    for (const m of boxes) assert.ok(m[2].includes(m[1] + '.autocomplete = "off"'), file + ": " + m[0]);
  }
});
