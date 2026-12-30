// language-picker.test.mjs — der Sprachwähler im Reiter «Profile» von /me (vierte Runde nach der dritten Prüfung vom
// 2026-12-27, N5: «aria-input-field-name», eine listbox ohne Namen).
// Das Feld ist eine combobox: Tippen filtert, die Pfeiltasten markieren einen Treffer, Enter nimmt ihn. Die Liste der
// Treffer hatte keinen Namen, das Feld nannte sie nicht, und welcher Treffer markiert ist, stand nur in einer
// CSS-Klasse: wer die Seite hört, erfuhr weder, wozu die Liste gehört, noch was die Pfeiltasten gerade gewählt haben.
// Jetzt trägt die Liste die Worte, die über dem Feld stehen («Languages»), das Feld nennt sie (aria-controls) und den
// markierten Treffer (aria-activedescendant), jeder Treffer sagt, ob er markiert ist (aria-selected), und auch der
// Satz «kein Treffer» ist ein Eintrag der Liste (eine listbox enthält nur Einträge), einer, den man nicht wählen kann.
// Das Skript der Seite läuft im Seitenersatz (page-stand-in.mjs) gegen vorbereitete Antworten des Dienstes.
import { test } from "node:test";
import assert from "node:assert/strict";
import { page } from "./page-stand-in.mjs";

const KEY = "entrosana-app:token", LATER = new Date(Date.now() + 30 * 86400e3).toISOString(), none = { ok: true, items: [] };

// Die Liste der Sprachen, wie assets/languages.js sie der Seite mitgibt (hier ein Ausschnitt): Kürzel, englischer Name, eigener Name.
const LANGUAGES = [["de", "German", "Deutsch"], ["en", "English", "English"], ["fr", "French", "Français"], ["sm", "Samoan", "Gagana Samoa"], ["sr", "Serbian", "Српски"], ["es", "Spanish", "Español"], ["sw", "Swahili", "Kiswahili"], ["sv", "Swedish", "Svenska"]];
async function picker(langs = []) {
  const p = await page({ script: "assets/me.js", hosts: ["me"], hash: "#profile", globals: { __languages: LANGUAGES }, store: { [KEY]: JSON.stringify({ token: "tok", expires: LATER, id: 3, standing: "collector" }) }, api: {
    "GET /api/me": () => [200, { id: 3, kind: "email", email: "anna@example.org", name: "Anna Meier", created: "2026-12-01T10:00:00.000Z", roles: [], standing: "collector", slug: "anna_meier", ui_lang: null, public_page: false,
      profile: { org: "", role: "", about: "", bio: "", place: "", contact: "", website: "", langs }, avatar: null, application: null }],
    "GET /api/me/services": () => [200, none], "GET /api/me/journal": () => [200, none], "GET /api/me/files": () => [200, { ...none, used: 0, quota: 1, max_file: 1 }],
    "GET /api/contributions": () => [200, none], "GET /api/me/invites": () => [200, none], "GET /api/me/devices": () => [200, none] } });
  assert.deepEqual(p.errors, []);
  const boxes = p.all((n) => n.getAttribute("role") === "combobox"), lists = p.all((n) => n.getAttribute("role") === "listbox");
  assert.equal(boxes.length, 1); assert.equal(lists.length, 1);
  const input = boxes[0], list = lists[0];
  const type = (text) => { input.value = text; input.fire("input"); };
  const key = (k) => input.fire("keydown", { key: k, preventDefault() {} });
  const options = () => list.children.filter((n) => n.getAttribute("role") === "option");
  return { p, input, list, type, key, options };
}

test("sprachwähler: die liste der treffer hat den namen des feldes, und das feld nennt sie", async () => {
  const { p, input, list } = await picker();
  assert.equal(list.getAttribute("aria-label"), "Languages", "die listbox hat keinen Namen");
  // Dieselben Worte stehen über dem Feld, und das Feld gehört zu ihnen.
  const label = p.all((n) => n.tag === "label" && n.htmlFor === input.id);
  assert.equal(label.length, 1, "das Feld hat keine Beschriftung"); assert.match(label[0].textContent, /^Languages/);
  assert.ok(list.id, "die Liste hat keine id"); assert.equal(input.getAttribute("aria-controls"), list.id, "das Feld nennt seine Liste nicht");
  assert.equal(p.all((n) => n.id === list.id).length, 1);
  // Zu: nichts ist markiert.
  assert.equal(list.hidden, true); assert.equal(input.getAttribute("aria-expanded"), "false"); assert.equal(input.getAttribute("aria-activedescendant"), null);
});

test("sprachwähler: die pfeiltasten sagen, welchen treffer sie markieren; enter nimmt ihn", async () => {
  const { p, input, list, type, key, options } = await picker();
  type("ger");
  assert.equal(list.hidden, false); assert.equal(input.getAttribute("aria-expanded"), "true");
  let opts = options(); assert.ok(opts.length >= 1, "kein Treffer für «ger»"); assert.match(opts[0].textContent, /German/);
  for (const o of opts) { assert.ok(o.id, "ein Treffer ohne id"); assert.equal(o.getAttribute("aria-selected"), "false"); assert.equal(o.parentNode, list); }
  assert.equal(new Set(opts.map((o) => o.id)).size, opts.length, "zwei Treffer mit derselben id");
  assert.equal(input.getAttribute("aria-activedescendant"), null, "vor der ersten Pfeiltaste ist nichts markiert");
  key("ArrowDown");
  assert.equal(input.getAttribute("aria-activedescendant"), opts[0].id, "das Feld sagt nicht, welcher Treffer markiert ist");
  assert.deepEqual(opts.map((o) => o.getAttribute("aria-selected")), ["true", ...opts.slice(1).map(() => "false")]);
  assert.equal(p.focused() === opts[0], false, "der Fokus bleibt im Feld");
  // Ein Buchstabe mit vielen Treffern: hinunter, hinunter, hinauf.
  type("s"); opts = options(); assert.ok(opts.length >= 3, "zu wenige Treffer für «s»: " + opts.length); assert.equal(input.getAttribute("aria-activedescendant"), null, "eine neue Liste, und der alte Treffer gilt noch als markiert");
  key("ArrowDown"); key("ArrowDown"); assert.equal(input.getAttribute("aria-activedescendant"), opts[1].id); assert.equal(opts[1].getAttribute("aria-selected"), "true"); assert.equal(opts[0].getAttribute("aria-selected"), "false");
  key("ArrowUp"); assert.equal(input.getAttribute("aria-activedescendant"), opts[0].id);
  // Enter nimmt den markierten Treffer; die Liste ist wieder zu, und nichts ist mehr markiert.
  const taken = opts[0].textContent; key("Enter");
  assert.equal(list.hidden, true); assert.equal(input.getAttribute("aria-expanded"), "false"); assert.equal(input.getAttribute("aria-activedescendant"), null);
  assert.ok(p.all((n) => /langpick__chip/.test(n.className)).some((c) => taken.split(" · ").some((part) => c.textContent.startsWith(part))), "die gewählte Sprache steht nicht bei den gewählten: " + taken);
  // Escape leert das Feld und schliesst die Liste.
  type("fr"); assert.equal(list.hidden, false); key("ArrowDown"); assert.notEqual(input.getAttribute("aria-activedescendant"), null); key("Escape");
  assert.equal(list.hidden, true); assert.equal(input.value, ""); assert.equal(input.getAttribute("aria-activedescendant"), null);
});

test("sprachwähler: «kein treffer» ist ein eintrag der liste, den man nicht wählen kann", async () => {
  const { input, list, type, key, options } = await picker();
  type("zzzzqq");
  assert.equal(list.hidden, false); assert.equal(list.children.length, 1); assert.match(list.textContent, /^No language matches «zzzzqq»\.$/);
  // Eine listbox enthält nur Einträge (aria-required-children).
  for (const c of list.children) assert.equal(c.getAttribute("role"), "option", "in der listbox steht etwas, das kein Eintrag ist: " + c.tag + "." + c.className);
  assert.equal(options()[0].getAttribute("aria-disabled"), "true");
  key("ArrowDown"); assert.equal(input.getAttribute("aria-activedescendant"), null, "der Satz «kein Treffer» lässt sich markieren");
  key("Enter"); assert.equal(input.value, "zzzzqq", "Enter ohne Treffer hat etwas getan");
});

// Die Sprache der Plattform selbst, gewählt mit EN/DE in der Leiste (i18n.js, save): ist sie im Konto noch nicht angekommen, gilt die Wahl und geht noch einmal hinaus (2026-12-28).
test("kontoseite: eine sprachwahl, die das konto noch nicht hat, wird nicht zurückgestellt, sondern noch einmal geschickt", async () => {
  const visit = async (mark, account) => {
    const p = await page({ script: ["assets/i18n.js", "assets/me.js"], path: "/me", hosts: ["me"], hash: "#profile", globals: { __languages: LANGUAGES, CustomEvent: class {} }, prepare: (body) => body.parentNode.setAttribute("data-i18n-on", "en,de"), store: { [KEY]: JSON.stringify({ token: "tok", expires: LATER, id: 3, standing: "collector", ...mark }) }, api: {
      "GET /api/me": () => [200, { id: 3, kind: "email", email: "anna@example.org", name: "Anna Meier", created: "2026-12-01T10:00:00.000Z", roles: [], standing: "collector", slug: "anna_meier", ui_lang: account, public_page: false, profile: { org: "", role: "", about: "", bio: "", place: "", contact: "", website: "", langs: [] }, avatar: null, application: null }],
      "GET /api/me/services": () => [200, none], "GET /api/me/journal": () => [200, none], "GET /api/me/files": () => [200, { ...none, used: 0, quota: 1, max_file: 1 }], "GET /api/contributions": () => [200, none], "GET /api/me/invites": () => [200, none], "GET /api/me/devices": () => [200, none], "GET /api/me/portfolio": () => [200, none], "PATCH /api/me": () => [503, {}], "GET /assets/i18n/de.json": () => [200, {}] } });
    await p.settle(); assert.deepEqual(p.errors, []); const now = JSON.parse(p.storage[KEY]); return [now.ui_lang, now.ui_lang_open, p.calls.filter((c) => c.method === "PATCH").map((c) => c.body.ui_lang), now.name, ...(now.ui_lang_here ? [now.ui_lang_here] : [])];
  };
  assert.deepEqual(await visit({ ui_lang: "de", ui_lang_open: "en" }, "en"), ["de", "en", ["de"], "Anna Meier"]); assert.deepEqual(await visit({ ui_lang: "de", ui_lang_open: "" }, null), ["de", "", ["de"], "Anna Meier"]); assert.deepEqual(await visit({ ui_lang: "de", ui_lang_open: "" }, "en"), ["en", undefined, [], "Anna Meier"], "seither auf einem anderen Gerät gewählt");
  assert.deepEqual(await visit({ ui_lang: "de", ui_lang_open: "en" }, "de"), ["de", undefined, [], "Anna Meier"], "das Konto hat sie schon"); assert.deepEqual(await visit({ ui_lang: "de" }, "en"), ["en", undefined, [], "Anna Meier"], "auf einem anderen Gerät geändert: das Konto gilt");
  assert.deepEqual(await visit({}, null), [null, undefined, [], "Anna Meier"]);
  // Auf diesem Gerät gilt eine Sprache aus einer Adresse (ui_lang_here, 2026-12-30): die Kontoseite schreibt die Marke neu, und der Vermerk bleibt, solange das Konto dieselbe Sprache hat wie zuletzt.
  assert.deepEqual(await visit({ ui_lang: "de", ui_lang_here: "en" }, "de"), ["de", undefined, [], "Anna Meier", "en"]); assert.deepEqual(await visit({ ui_lang: "de", ui_lang_here: "en" }, "es"), ["es", undefined, [], "Anna Meier"]); assert.deepEqual(await visit({ ui_lang: "de", ui_lang_open: "es", ui_lang_here: "en" }, "es"), ["de", "es", ["de"], "Anna Meier", "en"]);
});

// Wer auf einer Tastatur ohne Akzente tippt, findet seine Sprache trotzdem (2026-12-29).
test("sprachwähler: akzente zählen nicht", async () => {
  const { type, options } = await picker();
  for (const [text, want] of [["espanol", ["es"]], ["Español", ["es"]], ["francais", ["fr"]], ["nçai", ["fr"]], ["spän", ["es"]]]) { type(text); assert.deepEqual(options().map((o) => o.getAttribute("data-code")), want, text); }
});
