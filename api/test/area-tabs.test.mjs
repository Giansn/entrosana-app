// area-tabs.test.mjs — die Gebiete auf /modules (2026-12-29).
// Ein Gebiet öffnet sich, sobald es etwas zu zeigen hat: ein Modul oder einen eigenen Text, seine Einleitung (der Eintrag
// «on request» des Katalogs). Seit dem 2026-10-31 war jeder Reiter ohne Modul aus: wer die Einleitung eines Gebiets suchte,
// das noch kein Modul hat, fand auf der Seite keinen Weg dorthin. Ein Gebiet ohne beides bleibt grau, und die Pfeiltasten
// überspringen es; die Seite beginnt weiterhin mit dem ersten Gebiet, das ein Modul hat.
// Das Skript der Seite läuft im Seitenersatz (page-stand-in.mjs) mit einem erfundenen Katalog.
import { test } from "node:test";
import assert from "node:assert/strict";
import { page } from "./page-stand-in.mjs";

const TEXT = (area) => ({ slug: area, title: area, area, track: "onrequest", lede: `What ${area} is about.`, meta: "on request", by: "entrosana" });
const MODULE = (area) => ({ slug: "a-" + area + "-module", title: `A ${area} module`, area, track: "available", lede: "", meta: "", by: "entrosana" });

async function modules(list, more = {}) {
  const p = await page({ script: "assets/cards.js", path: "/modules", globals: { __catalogue: { modules: { title: "Modules", tracks: [], list }, tools: { title: "Tools", tracks: [], list: [] } } }, api: { "GET /api/modules/meta": () => [200, { items: {} }] },
    prepare: (body, make) => { body.appendChild(make("div", { "data-area-tabs": "" })); body.appendChild(make("div", { "data-area-panel": "" })); }, ...more });
  assert.deepEqual(p.errors, []);
  const tabs = p.all((n) => n.getAttribute("role") === "tab"), panel = p.all((n) => n.getAttribute("role") === "tabpanel")[0];
  // Ein Knopf, der aus ist, meldet im Browser weder Klick noch Taste; der Seitenersatz täte beides.
  const on = (t) => { assert.equal(t.disabled, false, `«${t.textContent}» ist aus`); return t; };
  return { p, tabs, panel, state: () => tabs.map((t) => (t.disabled ? `(${t.textContent})` : t.getAttribute("aria-selected") === "true" ? `[${t.textContent}]` : t.textContent)).join(" "),
    click: (i) => on(tabs[i]).click(), key: (i, k) => on(tabs[i]).fire("keydown", { key: k }) };
}

test("gebiete: eines mit text und ohne modul öffnet sich mit der maus; text, verweis und «noch keines» stehen da, die 0 bleibt", async () => {
  const { p, tabs, panel, state, click } = await modules([TEXT("nature-based"), TEXT("social"), MODULE("social"), TEXT("technical"), MODULE("technical")]);
  assert.equal(state(), "Nature0 [Social1] Technical1", "die Seite beginnt nicht mit dem ersten Gebiet, das ein Modul hat");
  assert.ok(!tabs[0].title, "ein Gebiet, das sich öffnen lässt, trägt noch den Hinweis der ausgegrauten");
  click(0);
  assert.equal(state(), "[Nature0] Social1 Technical1"); assert.equal(panel.getAttribute("aria-labelledby"), tabs[0].id);
  assert.match(panel.textContent, /^What nature-based is about\./); assert.match(panel.textContent, /No nature module yet\. Propose one, or ask for one\.$/);
  assert.deepEqual(p.all((n) => n.tag === "a").map((a) => a.href), ["/modules/nature-based"], "der Verweis auf die Seite des Gebiets fehlt");
  assert.equal(p.history.replaced.at(-1), "/modules?area=nature-based");
});

test("gebiete: die pfeiltasten gehen auch zu einem gebiet, das nur einen text hat, in beide richtungen und mit pos1", async () => {
  const { p, tabs, state, key } = await modules([TEXT("nature-based"), TEXT("social"), MODULE("social"), TEXT("technical")]);
  const at = () => [state(), tabs.indexOf(p.focused())];
  key(1, "ArrowRight"); assert.deepEqual(at(), ["Nature0 Social1 [Technical0]", 2]);
  key(2, "ArrowRight"); assert.deepEqual(at(), ["[Nature0] Social1 Technical0", 0]);
  key(0, "ArrowLeft"); assert.deepEqual(at(), ["Nature0 Social1 [Technical0]", 2]);
  key(2, "Home"); assert.deepEqual(at(), ["[Nature0] Social1 Technical0", 0]);
  key(0, "End"); assert.deepEqual(at(), ["Nature0 Social1 [Technical0]", 2]);
});

test("gebiete: eines ohne modul und ohne text bleibt grau, sagt warum, und die pfeiltasten überspringen es", async () => {
  const { p, tabs, state, key } = await modules([MODULE("social"), TEXT("technical")]);
  const at = () => [state(), tabs.indexOf(p.focused())];
  assert.equal(state(), "(Nature0) [Social1] Technical0"); assert.equal(tabs[0].title, "No module in this area yet");
  key(1, "ArrowLeft"); assert.deepEqual(at(), ["(Nature0) Social1 [Technical0]", 2], "Pfeil links bleibt am grauen Gebiet hängen");
  key(2, "ArrowRight"); assert.deepEqual(at(), ["(Nature0) [Social1] Technical0", 1], "Pfeil rechts bleibt am grauen Gebiet hängen");
  key(1, "Home"); assert.deepEqual(at(), ["(Nature0) [Social1] Technical0", 1]);
  // Hat nur ein Gebiet etwas, bleibt jede Taste dort.
  const one = await modules([MODULE("social")]);
  for (const k of ["ArrowLeft", "ArrowRight", "Home", "End"]) { one.key(1, k); assert.equal(one.state(), "(Nature0) [Social1] (Technical0)", k); }
});
