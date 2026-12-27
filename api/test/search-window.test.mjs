// Das Suchfenster ohne Treffer (2026-12-27, sechste Durchsicht). Der Satz «Nothing matches …» stand in der Liste der Treffer: eine Liste
// ohne einen einzigen Eintrag, die ein Screenreader als kaputt meldet und deren Satz niemand vorliest. Ausserdem nannte das Feld weiter
// den Treffer, den es nicht mehr gab.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { page } from "./page-stand-in.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
async function open() {
  const p = await page({ script: "assets/search.js", clock: true, globals: { __catalogue: {} }, api: { "GET /api/search": () => [200, { people: [], journal: [], modules: [] }] } });
  assert.deepEqual(p.errors, []);
  const create = p.document.createElement; p.document.createElement = (tag) => { const n = create(tag); if (tag === "dialog") { n.open = false; n.showModal = () => { n.open = true; }; n.close = () => { n.open = false; n.fire("close"); }; } return n; };
  p.window.__search.open(); await p.settle();
  const input = p.document.querySelector(".palette__in"), list = p.document.querySelector(".palette__list"), says = p.document.querySelector(".palette__none");
  const type = async (q) => { input.value = q; input.fire("input"); await p.advance(400); assert.deepEqual(p.errors, []); };
  return { p, input, list, says, type, rows: () => list.querySelectorAll("a") };
}

test("suche: ohne treffer ist die liste weg, der satz steht in einem bereich, der vorgelesen wird, und das feld nennt keinen treffer", async () => {
  const { input, list, says, type, rows } = await open();
  assert.ok(rows().length > 0); assert.equal(list.hidden, false); assert.equal(input.getAttribute("aria-expanded"), "true"); assert.equal(input.getAttribute("aria-activedescendant"), rows()[0].id);
  assert.equal(says.getAttribute("role"), "status"); assert.equal(says.textContent, ""); assert.equal(says.closest(".palette__list"), null, "der Satz steht in der Liste der Treffer");
  await type("zzqqxx");
  assert.equal(rows().length, 0); assert.equal(list.hidden, true); assert.equal(input.getAttribute("aria-expanded"), "false"); assert.equal(input.hasAttribute("aria-activedescendant"), false);
  assert.match(says.textContent, /^Nothing matches «zzqqxx» yet\./);
  input.fire("keydown", { key: "Enter" }); input.fire("keydown", { key: "ArrowDown" });   // nichts zu öffnen, nichts zu markieren, und nichts wirft
  await type("tools"); assert.equal(says.textContent, ""); assert.equal(list.hidden, false); assert.equal(input.getAttribute("aria-expanded"), "true"); assert.equal(input.getAttribute("aria-activedescendant"), rows()[0].id);
});

test("suche: jede gruppe von treffern sagt, was sie ist", async () => {
  const { list } = await open(); const groups = list.querySelectorAll(".palette__group");
  assert.ok(groups.length > 0); for (const g of groups) { assert.equal(g.getAttribute("role"), "group"); assert.equal(g.getAttribute("aria-label"), g.querySelector(".eyebrow").textContent); }
  assert.ok(list.getAttribute("aria-label"));
});

test("stil: eine verborgene trefferliste ist wirklich weg, und die gruppentitel der leiste sind nicht blass", () => {
  const css = readFileSync(join(ROOT, "assets", "app.css"), "utf8");
  assert.match(css, /\.palette__list\[hidden\]\{ display:none \}/);   // display:grid gilt sonst auch für hidden
  for (const rule of css.match(/^\.rail__group\{[^}]*\}/gm)) assert.ok(!/opacity/.test(rule), rule);
});

test("verwaltung: jedes feld eines textes hängt an seiner beschriftung", () => {
  const ux = readFileSync(join(ROOT, "admin-modules-ux.py"), "utf8");
  for (const id of ["in-p-{i}", "in-c-{_esc(slug)}-{k}", "in-s-{ord_i}"]) { assert.equal(ux.split(`<label for="${id}">`).length, 2, id); assert.equal(ux.split(` id="${id}"`).length, 3, id + ": Zeile und Textfeld"); }
  const app = readFileSync(join(ROOT, "admin-app.py"), "utf8"), review = readFileSync(join(ROOT, "assets", "review.js"), "utf8");
  assert.ok(app.includes("<select id='next' aria-label=")); assert.match(review, /sel\.setAttribute\("aria-label"/);
});
