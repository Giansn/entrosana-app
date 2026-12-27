// statements.test.mjs — Sätze, mit denen die Plattform sich festlegt (2026-12-27, zweite Runde, Punkte D3, D4, D7).
// Sie stehen an mehreren Orten (Seiten, beide Doku-Ordner, die verbindliche Datenschutzerklärung auf entrosana.com) und
// müssen überall dasselbe sagen. Diese Tests halten den Wortlaut fest, den die Plattform selbst trägt.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const read = (...p) => readFileSync(join(ROOT, ...p), "utf8");
const both = (rel) => ["docs-site", "docs-dev"].map(d => [d + "/" + rel, read(d, rel)]);

// D7: dieselbe Zusage, die entrosana.com seit dem 27.12. macht.
test("richtlinien: ein mensch aus dem team entscheidet über jeden vorschlag; nichts, was menschenrechte verletzt, wird veröffentlicht", () => {
  const sentence = "A person on our team decides on every proposal; we publish nothing that violates human rights.";
  const html = read("guidelines.html");
  assert.ok(html.includes(`<p class="fold__body" data-i18n="page.guidelines.aPersonOnOurTeam">${sentence}</p>`), "der Satz steht nicht in guidelines.html");
  assert.equal(JSON.parse(read("assets", "i18n", "en.json"))["page.guidelines.aPersonOnOurTeam"].text, sentence);
});
