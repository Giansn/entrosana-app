// typed-text.test.mjs — EN und DE fragen, bevor getippter Text verloren geht (2026-12-28).
// Ein Wechsel der Sprache lädt die Seite neu. Was im Formular für einen Vorschlag oder eine Anfrage stand, auf der Seite der eigenen Module, in der Zeile «Add a task»
// oder in einer Begründung des Teams, war danach weg, und niemand hatte gefragt (gefunden von der unabhängigen Durchsicht). Jetzt fragt der Umschalter selbst, an einer
// Stelle für alle Seiten (assets/i18n.js), und nur, wenn es etwas zu verlieren gibt. Die Skripte der Seiten laufen ganz, im Seitenersatz (page-stand-in.mjs); wie es in
// drei Browsern aussieht, prüft launch/pruefung-release/text-verloren.cjs vor einer Auslieferung.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { page, sameBrowser } from "./page-stand-in.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const LANG = "entrosana-app:lang", TOKEN = "entrosana-app:token", BOARD = "entrosana-todo-demo:v3", LATER = new Date(Date.now() + 30 * 86400e3).toISOString();
const BOOK = JSON.parse(readFileSync(join(ROOT, "assets", "i18n", "de.json"), "utf8"));
const EN = "What you typed on this page is not saved yet. If you change the language now, it is lost. Change it all the same?", DE = BOOK["lang.typed"].text;
const signed = (more = {}) => ({ [TOKEN]: JSON.stringify({ token: "tok", expires: LATER, id: 3, name: "Anna Meier", email: "anna@example.org", standing: "contributor", ui_lang: "en", ...more }) });
const later = () => { let go; const wait = new Promise((ok) => { go = ok; }); return { wait, go }; };

// Eine Seite mit dem Umschalter, wie i18n.js ihn in die Leiste zeichnet. asked: was gefragt wurde; answer: was die Person antwortet (auch als Funktion).
async function open(scripts, { answer = true, prepare = null, api = {}, globals = {}, attrs = {}, ...more } = {}) {
  const asked = [], p = await page({ script: ["assets/i18n.js", ...scripts], clock: true, ready: true, ...more,
    globals: { CustomEvent: class {}, Event: class { constructor(type) { this.type = type; } }, confirm: (q) => { asked.push(q); return typeof answer === "function" ? answer() : answer; }, ...globals },
    api: { "GET /assets/i18n/de.json": () => [200, {}], "PATCH /api/me": () => [200, { ok: true }], ...api },
    prepare: (body, el) => { for (const [k, v] of Object.entries({ "data-i18n-on": "en,de", ...attrs })) body.parentNode.setAttribute(k, v); body.appendChild(el("div", { class: "rail__end" })); if (prepare) prepare(body, el); } });
  assert.deepEqual(p.errors, []);
  const press = async (l) => { p.all((n) => n.className === "rail__langbtn" && n.lang === l)[0].click(); await p.settle(); };
  const button = (re) => p.withText(re, "button")[0], fields = (tag) => p.all((n) => n.tag === tag);
  return { ...p, asked, press, button, fields, sent: () => p.calls.filter((c) => c.method === "PATCH" && c.path === "/api/me").map((c) => c.body.ui_lang) };
}
// Drückt DE und sagt, wie oft gefragt wurde. Mit answer: false bleibt die Seite, wie sie ist, und lässt sich weiter prüfen.
const asks = async (p) => { const before = p.asked.length; await p.press("de"); return p.asked.length - before; };
const area = ({ was = "", tag = "textarea", type, ...more } = {}) => ({ prepare: (body, el) => { const box = body.appendChild(el("div")), f = box.appendChild(el(tag)); f.value = was; if (type) f.type = type; }, ...more });   // was: was die Seite selbst hineinschreibt

// ---------------------------------------------------------------- der Umschalter

test("sprache wechseln: steht getipptes da, wird zuerst gefragt; ohne ein ja ist nichts gemerkt, nichts geschickt und nichts neu geladen", async () => {
  const german = { [LANG]: "de", "entrosana-app:i18n:de": JSON.stringify({ v: "0", d: BOOK }) };
  for (const [store, to, question] of [[{}, "de", EN], [signed(), "de", EN], [german, "en", DE]]) {
    const no = await open([], area({ store, answer: false })), f = no.fields("textarea")[0]; no.type(f, "Ein langer Text"); const before = JSON.stringify(no.storage);
    await no.press(to); await no.advance(2000);
    assert.deepEqual([no.asked, no.reloads(), JSON.stringify(no.storage), no.calls, f.value, no.window.__cleared], [[question], 0, before, [], "Ein langer Text", undefined], to + ", abgelehnt");
    const yes = await open([], area({ store })); yes.type(yes.fields("textarea")[0], "Ein langer Text"); await yes.press(to); await yes.advance(2000);
    assert.deepEqual([yes.asked, yes.reloads(), yes.storage[LANG], yes.window.__cleared], [[question], 1, to, true], to + ": einmal gefragt, dann gewechselt; die Seite fragt nicht noch einmal");
    assert.equal(yes.calls.filter((c) => c.method === "PATCH").length, store[TOKEN] ? 1 : 0);
  }
});

test("sprache wechseln: auch «auf deutsch lesen» in der hinweiszeile fragt; steht die seite schon in der gewählten sprache, lädt nichts neu, und niemand fragt", async () => {
  const hint = await open([], area({ answer: false, attrs: { "data-i18n-suggest": "de" }, api: { "GET /assets/i18n/de.json": () => [200, BOOK] } })); await hint.settle();
  hint.type(hint.fields("textarea")[0], "Ein langer Text"); const go = hint.withText(/^Auf Deutsch lesen$/)[0]; assert.ok(go, "die Hinweiszeile fehlt"); go.click(); await hint.settle();
  assert.deepEqual([hint.asked, hint.reloads(), hint.storage[LANG]], [[EN], 0, undefined]);
  // Das Konto steht auf Englisch, die Adresse verlangte Deutsch: DE merkt sich Deutsch und nimmt ?lang= aus der Adresse, der Text bleibt.
  const same = await open([], area({ answer: false, search: "?lang=de", store: signed() })); same.type(same.fields("textarea")[0], "Ein langer Text"); await same.press("de"); await same.advance(2000);
  assert.deepEqual([same.asked, same.reloads(), same.storage[LANG], JSON.parse(same.storage[TOKEN]).ui_lang, same.sent(), same.history.replaced, same.fields("textarea")[0].value], [[], 0, "de", "de", ["de"], ["/"], "Ein langer Text"]);
});

test("sprache wechseln: gibt es nichts zu verlieren, fragt niemand", async () => {
  const cases = {
    "nichts getippt": () => {}, "getippt und wieder geleert": (p, f) => { p.type(f, "x"); p.type(f, ""); }, "nur Leerzeichen": (p, f) => p.type(f, "  \n"),
    "zurück auf das, was dastand": (p, f) => { p.type(f, "Anna B"); p.type(f, "Anna "); }, "das Suchfeld": (p, f) => { p.type(f, "wasser"); },
    "das Feld ist nicht mehr da": (p, f) => { p.type(f, "x"); f.remove(); }, "das Feld ist versteckt": (p, f) => { p.type(f, "x"); f.parentNode.hidden = true; },
    "gesendet": (p, f) => { p.type(f, "x"); p.window.I18N.sending(f.parentNode)(); }, "gesendet, das Feld allein": (p, f) => { p.type(f, "x"); p.window.I18N.sending(f)(); },
    "eine Auswahl": (p, f) => { p.type(f, "2"); }, "die Seite weiss es genauer": (p, f) => { p.type(f, "x"); p.window.__typed = () => false; },
    // Beide kamen erst nach dem Laden, und niemand hat sie berührt, bevor ihr Ereignis kam: Safari gibt einem Kästchen beim Klick keinen Fokus, und das unsichtbare Feld füllt nur ein Programm.
    "ein Kästchen, ohne Fokus angekreuzt": (p, f) => quiet(p, f, { type: "checkbox", value: "on" }), "ein Knopf einer Auswahl, ohne Fokus": (p, f) => quiet(p, f, { type: "radio", value: "person" }), "das Feld, das niemand sieht": (p, f) => quiet(p, f, { type: "text", value: "https://example.org", hidden: true }),
  };
  function quiet(p, f, { hidden, ...more }) { const g = f.parentNode.appendChild(p.document.createElement("input")); Object.assign(g, more); if (hidden) g.setAttribute("aria-hidden", "true"); for (const fn of p.document.listeners.input) fn({ type: "input", target: g }); }
  const other = { "das Suchfeld": { tag: "input", type: "search" }, "eine Auswahl": { tag: "select" } };
  for (const [why, act] of Object.entries(cases)) { const p = await open([], area({ was: /dastand/.test(why) ? "Anna" : "", ...other[why] })); act(p, p.fields((other[why] || {}).tag || "textarea")[0]); await p.press("de"); await p.advance(2000); assert.deepEqual([p.asked, p.reloads(), p.storage[LANG]], [[], 1, "de"], why); }
  const p = await open([], area()); p.type(p.fields("textarea")[0], "x"); await p.press("en"); await p.advance(2000); assert.deepEqual([p.asked, p.reloads()], [[], 0], "dieselbe Sprache lädt nichts neu");
});

test("getippt in einem formular: nach einem anderen gefragt, ist nichts offen", async () => {
  const p = await open([], { prepare: (body, el) => { for (const id of ["a", "b"]) body.appendChild(el("form", { id })).appendChild(el("textarea")); } }), form = (id) => p.document.getElementById(id);
  p.type(form("a").querySelector("textarea"), "Text"); assert.deepEqual(["a", "b"].map((id) => p.window.I18N.typed(form(id))), [true, false]);
});

test("sprache wechseln: offen bleibt, was nach dem senden dazukam, was nicht ankam und was der browser selbst eingesetzt hat", async () => {
  const cases = {
    "nach dem Senden weitergetippt": (p, f) => { p.type(f, "x"); p.window.I18N.sending(f)(); p.type(f, "x und y"); }, "zwischen Senden und Zusage weitergetippt": (p, f) => { p.type(f, "x"); const kept = p.window.I18N.sending(f.parentNode); p.type(f, "x und y"); kept(); },
    "gesendet, ohne Zusage": (p, f) => { p.type(f, "x"); p.window.I18N.sending(f.parentNode); }, "geändert, was dastand": (p, f) => { p.type(f, "Berta"); }, "geleert, was dastand": (p, f) => { p.type(f, ""); },
    "ohne Fokus ausgefüllt": (p, f) => { f.value = "anna@example.org"; for (const fn of p.document.listeners.input) fn({ type: "input", target: f }); }, "ohne Fokus ausgefüllt, das Feld kam erst nach dem Laden": (p, f) => { const g = f.parentNode.appendChild(p.document.createElement("textarea")); g.value = "x"; for (const fn of p.document.listeners.input) fn({ type: "input", target: g }); },
    "die Seite weiss es genauer": (p) => { p.window.__typed = () => true; },
  };
  for (const [why, act] of Object.entries(cases)) { const p = await open([], area({ answer: false, was: /dastand/.test(why) ? "Anna" : "" })); act(p, p.fields("textarea")[0]); assert.equal(await asks(p), 1, why); assert.equal(p.reloads(), 0, why); }
});

test("sprache wechseln: wer zu tippen beginnt, während das wörterbuch noch unterwegs ist, wird vor dem laden gefragt; wer schon ja sagte, nicht noch einmal", async () => {
  for (const [answer, reloads] of [[false, 0], [true, 1]]) {
    const p = await open([], area({ answer, api: { "GET /assets/i18n/de.json": () => new Promise(() => {}) } })), f = p.fields("textarea")[0];
    await p.press("de"); assert.deepEqual([p.asked, p.reloads()], [[], 0]); p.type(f, "Ein Satz"); await p.advance(1500);
    assert.deepEqual([p.asked, p.reloads(), f.value], [[EN], reloads, "Ein Satz"], String(answer));
  }
  const p = await open([], area({ api: { "GET /assets/i18n/de.json": () => new Promise(() => {}) } })), f = p.fields("textarea")[0];
  p.type(f, "x"); await p.press("de"); p.type(f, "x und y"); await p.advance(1500); assert.deepEqual([p.asked, p.reloads()], [[EN], 1]);
});

// Kam die Frage erst vor dem Laden, war die Wahl schon gemerkt und ans Konto geschickt: nach dem Nein blieb die Seite englisch, die nächste war deutsch, und die Briefe auch.
// Und wer zweimal gedrückt hatte, wurde zweimal gefragt (dritte Durchsicht, 28.12.).
test("sprache wechseln: ein nein kurz vor dem laden stellt alles zurück, hier und im konto; gefragt wird einmal, auch nach zwei drücken", async () => {
  const slow = { "GET /assets/i18n/de.json": () => new Promise(() => {}) }, ES = { [LANG]: "es" };
  for (const [why, store, back, here] of [["ohne Konto", {}, []], ["ohne Konto, gemerkt war eine andere", ES, []], ["mit Konto", signed(), ["de", "en"]], ["mit Konto, das noch keine Sprache hatte", signed({ ui_lang: null }), ["de", null]],
    ["mit Konto, und auf diesem Gerät gilt die Sprache aus einer Adresse", signed({ ui_lang: "de", ui_lang_here: "en" }), ["de", "de"], "en"]]) for (const presses of [1, 2]) {
    const p = await open([], area({ store: { ...store }, answer: false, api: slow })), f = p.fields("textarea")[0]; for (let i = 0; i < presses; i++) await p.press("de"); assert.equal(p.storage[LANG], "de", why);
    p.type(f, "Ein Satz"); await p.advance(2000); await p.settle(); const mark = JSON.parse(p.storage[TOKEN] || "{}");
    assert.deepEqual([p.asked, p.reloads(), f.value, p.storage[LANG], mark.ui_lang, mark.ui_lang_open, mark.ui_lang_here], [[EN], 0, "Ein Satz", store[LANG], store[TOKEN] ? back[1] : undefined, undefined, here], why + ", " + presses); assert.deepEqual(p.sent(), presses === 2 && back.length ? ["de", ...back] : back, why);
    p.type(f, ""); await p.press("de"); await p.advance(2000); assert.deepEqual([p.asked.length, p.reloads(), p.storage[LANG]], [1, 1, "de"], why + ": danach geht es wie immer");
  }
  // Das Nein gilt auch, wenn es beim zweiten Druck kommt: der erste ist noch unterwegs und lädt nun nicht mehr. Ein Ja gilt für beide.
  for (const answer of [false, true]) { const p = await open([], area({ answer, store: signed(), api: slow })); await p.press("de"); p.type(p.fields("textarea")[0], "Ein Satz"); await p.press("de"); await p.advance(2000); await p.settle(); assert.deepEqual([p.asked, p.reloads(), JSON.parse(p.storage[TOKEN]).ui_lang], answer ? [[EN], 1, "de"] : [[EN], 0, "en"]); }
  // Wer es sich anders überlegt und die Sprache der Seite drückt, bleibt auf ihr, ohne Frage und ohne Laden.
  const p = await open([], area({ store: signed(), answer: false, api: slow })); await p.press("de"); p.type(p.fields("textarea")[0], "Ein Satz"); await p.press("en"); await p.advance(2000); await p.settle(); assert.deepEqual([p.asked, p.reloads(), p.storage[LANG], p.sent()], [[], 0, "en", ["de", "en"]]);
  await p.press("de"); await p.advance(2000); assert.deepEqual([p.asked, p.reloads(), p.storage[LANG], p.sent()], [[EN], 0, "en", ["de", "en"]], "das war eine Wahl: ein Nein danach nimmt sie nicht zurück");
  // Inzwischen ist in einem zweiten Tab jemand anderes angemeldet: dessen Konto bleibt, wie es ist.
  const q = await open([], area({ store: signed(), answer: false, api: slow })); await q.press("de"); const other = signed({ token: "anders", id: 4, ui_lang: "de" })[TOKEN]; q.storage[TOKEN] = other; q.type(q.fields("textarea")[0], "Ein Satz"); await q.advance(2000); await q.settle(); assert.deepEqual([q.storage[TOKEN], q.sent()], [other, ["de"]]);
});

// Chromium setzt nach «Zurück» den Text wieder ein, erst nach dem Laden und ohne ein Ereignis. Was die Seite selbst eingetragen hat (Name und Adresse des Kontos), zählt nicht.
test("sprache wechseln: text, den der browser nach «zurück» wieder einsetzt, gilt als getippt; was die seite selbst einträgt, nicht", async () => {
  for (const [name, path, store] of [["submit", "/contribute/submit", signed()], ["submit", "/contribute/submit", {}], ["request", "/request", {}]]) {
    const p = await open(["assets/" + name + ".js"], { hosts: [name], path, store, answer: false }), f = p.fields("textarea")[0]; assert.equal(p.fields("input")[0].value, store[TOKEN] ? "Anna Meier" : "", name);
    f.value = "Vor dem Weggehen geschrieben."; assert.equal(await asks(p), 1, name + ": der Text kam ohne Ereignis zurück"); assert.deepEqual([p.reloads(), f.value], [0, "Vor dem Weggehen geschrieben."]);
    p.document.listeners.focusin.forEach((fn) => fn({ type: "focusin", target: f })); assert.equal(await asks(p), 1, name + ": ein Klick ins Feld macht ihn nicht zu dem, was dastand");
    const q = await open(["assets/" + name + ".js"], { hosts: [name], path, store, answer: false }); assert.equal(await asks(q), 0, name + ": niemand hat getippt");
  }
});

// ---------------------------------------------------------------- die Seiten, auf denen jemand tippt

test("vorschlag und anfrage: getippt wird gefragt, gesendet nicht mehr; kam die sendung nicht an, bleibt die frage", async () => {
  const fill = (p) => { const [name, email] = p.fields("input"), text = p.fields("textarea")[0]; p.type(name, "Anna Meier"); p.type(email, "anna@example.org"); const title = p.fields("input").find((n) => n.maxLength === 160); if (title) p.type(title, "Wasser"); p.type(text, "Ein langer Text für den Versand."); const age = p.fields("input").find((n) => n.id === "age-ok"); if (age) age.checked = true; };
  const pages = [["submit", "/contribute/submit", "POST /api/contributions", () => [202, { id: 7, status: "received", mail: true }]], ["request", "/request", "POST /api/requests", () => [202, { ok: true, id: 12 }]]];
  for (const [name, path, call, fine] of pages) {
    const go = async (answer) => { const p = await open(["assets/" + name + ".js"], { hosts: [name], path, answer: false, api: { [call]: answer } }); fill(p); return p; };
    const send = async (p) => { p.fields("form")[0].fire("submit"); await p.settle(); assert.equal(p.calls.filter((c) => c.method === "POST").length, 1, name + ": nichts gesendet: " + p.text().slice(-200)); };
    const typed = await go(fine); assert.equal(await asks(typed), 1, name); assert.equal(typed.fields("textarea")[0].value, "Ein langer Text für den Versand.", name);
    const sent = await go(fine); await send(sent); assert.equal(await asks(sent), 0, name + ": gesendet"); assert.equal(sent.storage[LANG], "de");
    for (const answer of [() => [429, { error: "x" }], () => [400, { error: "x" }], () => [503, {}], () => Promise.reject(new Error("offline"))]) { const p = await go(answer); await send(p); assert.equal(await asks(p), 1, name + ": nicht angenommen"); }
  }
  // Gespeichert, aber der Brief zur Bestätigung ging nicht hinaus: der Vorschlag zählt so nie, das Formular steht zum zweiten Versuch da.
  const p = await open(["assets/submit.js"], { hosts: ["submit"], path: "/contribute/submit", answer: false, api: { "POST /api/contributions": () => [202, { id: 7, status: "received", mail: false }] } }); fill(p); p.fields("form")[0].fire("submit"); await p.settle();
  assert.match(p.text(), /Send again/); assert.equal(await asks(p), 1, "ohne Bestätigung ist nichts erledigt");
});

test("eigene module: getippt wird gefragt, gespeichert nicht mehr, und nach einer absage wieder", async () => {
  const mod = { slug: "water", title: "Water", who: "social", lede: "A lead sentence.", about: "What it is.", note: "", state: "finished", meta: "", facts: [], gets: [], track: "contributed", area: "social", url: "/modules/water", by: "Anna Meier", points: 2, contributors: [{ id: 3, name: "Anna Meier" }] };
  const go = (answer) => open(["assets/module.js"], { hosts: ["mymods"], path: "/me/modules", store: signed(), answer: false, api: { "GET /api/me/modules": () => [200, { ok: true, items: [mod] }], "PATCH /api/me/modules/water": () => answer } });
  const save = async (p) => { p.button(/^Save$/).click(); await p.settle(); };
  const p = await go([200, { ok: true, item: mod }]), about = p.fields("textarea")[1]; assert.equal(about.value, "What it is."); p.type(about, "What it is, in more words."); assert.equal(await asks(p), 1); await save(p); assert.match(p.text(), /Saved\. Live within seconds\./); assert.equal(await asks(p), 0, "gespeichert");
  const no = await go([409, { error: "x" }]); no.type(no.fields("textarea")[1], "Anders."); await save(no); assert.equal(await asks(no), 1, "nicht gespeichert");
  const mail = await go([200, {}]); mail.type(mail.all((n) => n.type === "email")[0], "bruno@example.org"); assert.equal(await asks(mail), 1, "eine Adresse, die noch nicht hinzugefügt ist");
  const both = await go([200, { ok: true, item: mod }]); both.type(both.fields("textarea")[1], "Mehr Worte."); both.type(both.all((n) => n.type === "email")[0], "bruno@example.org"); await save(both); assert.match(both.text(), /Saved\./); assert.equal(await asks(both), 1, "gespeichert ist das Modul, nicht die Adresse daneben");
});

test("teamseite: eine angefangene begründung geht nicht ohne frage verloren, bei einem vorschlag und bei einer bewerbung", async () => {
  const item = { id: 5, status: "reviewing", title: "Wasser", name: "Bruno", email: "bruno@example.org", summary: "…", area: "social", files: [], created: "2026-12-20T10:00:00.000Z", confirmed: "2026-12-20T10:01:00.000Z" };
  const views = [["?c=5", { "GET /api/contributions/5": () => [200, { ok: true, item, decisions: [], events: [], records: [] }] }], ["?tab=applications", { "GET /api/applications": () => [200, { items: [{ id: 1, actor_name: "Bruno", actor_email: "bruno@example.org", text: "…", created: item.created, decided: null }] }] }]];
  for (const [search, api] of views) { const p = await open(["assets/review.js"], { hosts: ["review"], path: "/review", search, store: signed({ standing: "owner" }), answer: false, api }); const reason = p.fields("textarea")[0]; assert.ok(reason, search + ": " + p.text().slice(0, 200)); p.type(reason, "Der zweite Teil fehlt noch."); assert.equal(await asks(p), 1, search); assert.equal(reason.value, "Der zweite Teil fehlt noch."); }
});

// Bis 28.12. wurde die Karte nach jeder Änderung an den Beitragenden neu gezeichnet, und was im Formular darüber noch nicht gespeichert war, war weg (siebter Leser).
test("eigene module: kommt jemand dazu oder geht, bleibt ungespeichertes stehen; neu sind nur die liste und die zeile am schluss", async () => {
  const people = [[3, "Anna Meier"], [4, "Bruno"], [5, "Carla"]].map(([id, name]) => ({ id, name })), mod = (n, by, points) => ({ slug: "water", title: "Water", who: "", lede: "", about: "What it is.", note: "", state: "finished", meta: "", facts: [], gets: [], track: "contributed", area: "social", url: "/modules/water", by, points, contributors: people.slice(0, n) });
  const at = "/api/me/modules/water/contributors", said = [], p = await open(["assets/module.js"], { hosts: ["mymods"], path: "/me/modules", store: signed(), answer: false, api: { "GET /api/me/modules": () => [200, { ok: true, items: [mod(1, "Anna Meier", 1)] }],
    ["POST " + at]: (r) => { said.push(r.body.email); return [200, { ok: true, item: mod(3, "Anna Meier, Bruno, Carla", 2) }]; }, ["DELETE " + at + "/4"]: () => [200, { ok: true, item: { ...mod(3, "Anna Meier, Carla", 3), contributors: [people[0], people[2]] } }], ["DELETE " + at + "/5"]: () => [200, { ok: true, item: mod(1, "Anna Meier", 3) }] } });
  const names = () => p.fields("li").map((n) => n.textContent.replace(/ remove$/, "")), about = p.fields("textarea")[1], mail = p.all((n) => n.type === "email")[0], add = p.button(/^Add contributor$/), last = () => p.withText(/^Everyone listed may edit/)[0].textContent, removes = () => p.withText(/^remove$/, "button");
  assert.deepEqual([names(), removes().length], [["Anna Meier"], 0]); p.type(about, "Noch nicht gespeichert."); p.type(mail, "bruno@example.org"); add.click(); await p.settle();
  assert.deepEqual([said, names(), removes().length, mail.value, about.value, about.isConnected, add.isConnected], [["bruno@example.org"], ["Anna Meier", "Bruno", "Carla"], 3, "", "Noch nicht gespeichert.", true, true]); assert.match(last(), /«by Anna Meier, Bruno, Carla»\. 2 points given so far\.$/); assert.doesNotMatch(p.text(), /…/, "die Zeile neben dem Knopf wartet noch");
  assert.equal(await asks(p), 1, "der Text im Formular ist noch offen"); p.type(mail, "dora@example.org");
  // Entfernen: die Adresse, die schon getippt ist, bleibt auch, und der Fokus steht nicht auf der leeren Seite. Beim letzten Namen gibt es nichts mehr zu entfernen.
  removes()[1].focus(); removes()[1].click(); await p.settle(); assert.deepEqual([names(), mail.value, about.value, p.focused() === add], [["Anna Meier", "Carla"], "dora@example.org", "Noch nicht gespeichert.", true]); assert.match(last(), /«by Anna Meier, Carla»\. 3 points/);
  about.focus(); removes()[1].click(); about.focus(); await p.settle(); assert.deepEqual([names(), removes().length, p.focused() === about], [["Anna Meier"], 0, true], "wer schon weiterschreibt, behält den Fokus"); assert.deepEqual([p.errors, p.unanswered, p.calls.filter((c) => c.method === "GET" && c.path === "/api/me/modules").length], [[], [], 1]);
});

test("teamseite: nach einem entscheid stehen die gründe für die anderen noch da; nur diese zeile zieht um, und nichts lädt neu", async () => {
  const one = (id, name, more = {}) => ({ id, actor_name: name, actor_email: name.toLowerCase() + "@example.org", text: "Ich bin " + name + ".", created: "2026-12-20T10:00:00.000Z", decided: null, ...more }), sent = [];
  const answer = (id) => (r) => { sent.push([id, r.body]); return r.body.reason === "nein nein" ? [409, { error: "already decided", say: { key: "x", text: "already decided" } }] : [200, { ok: true, application: { id, actor_id: id, decided: "2026-12-28T09:00:00.000Z", decided_by: 1, outcome: r.body.outcome, reason: r.body.reason } }]; };
  const start = (items) => open(["assets/review.js"], { hosts: ["review"], path: "/review", search: "?tab=applications", store: signed({ standing: "owner" }), answer: false, api: { "GET /api/applications": () => [200, { items }], "PATCH /api/applications/1": answer(1), "PATCH /api/applications/2": answer(2) } });
  const p = await start([one(2, "Carla"), one(1, "Bruno"), one(9, "Emil", { decided: "2026-12-01T10:00:00.000Z", outcome: "declined", reason: "zu früh" })]), [carla, bruno] = p.fields("textarea"), heads = () => p.withText(/^(Open|Decided) \(\d+\)$/, "span").map((n) => n.textContent), closed = () => p.all((n) => /rev--done/.test(n.className)).map((n) => n.textContent);
  assert.deepEqual([heads(), closed().length], [["Open (2)", "Decided (1)"], 1]); p.type(carla, "Für Carla schon angefangen"); p.type(bruno, "passt gut"); const go = p.withText(/^approve$/, "button")[1]; go.focus(); go.click(); await p.settle();
  assert.deepEqual([sent, heads(), carla.value, carla.isConnected, bruno.isConnected, p.reloads()], [[[1, { outcome: "approved", reason: "passt gut" }]], ["Open (1)", "Decided (2)"], "Für Carla schon angefangen", true, false, 0]);
  assert.match(closed()[0], /^#1Bruno.*approved.*passt gut$/s); assert.match(closed()[1], /^#9Emil.*declined.*zu früh$/s); assert.equal(p.focused().textContent, "Open (1)", "der gedrückte Knopf ist weg, der Fokus stünde auf der leeren Seite");
  assert.equal(await asks(p), 1, "der Grund für Carla ist noch offen"); assert.equal(p.withText(/^none$/).length, 0);
  // Die letzte: danach ist nichts mehr offen, und die Seite sagt es.
  p.withText(/^decline$/, "button")[0].click(); await p.settle(); assert.deepEqual([heads(), closed().length, p.withText(/^none$/).length, await asks(p)], [["Open (0)", "Decided (3)"], 3, 1, 0]); assert.match(closed()[0], /^#2Carla.*declined.*Für Carla schon angefangen$/s);
  assert.deepEqual([p.errors, p.unanswered, p.calls.filter((c) => c.path === "/api/applications").length], [[], [], 1]);
  // Zwei kurz nacheinander: die Absage auf den zweiten steht in seiner Zeile, und wer schon im anderen Feld schreibt, behält den Fokus. War vorher nichts entschieden, steht die zweite Überschrift jetzt da.
  const q = await start([one(2, "Carla"), one(1, "Bruno")]), [c, b] = q.fields("textarea"); assert.deepEqual(q.withText(/^Decided/, "span"), []); q.type(b, "passt gut"); q.type(c, "nein nein"); q.withText(/^approve$/, "button")[1].click(); q.withText(/^approve$/, "button")[0].click(); c.focus(); await q.settle();
  assert.match(q.text(), /Already decided/); assert.deepEqual([q.withText(/^(Open|Decided) \(\d+\)$/, "span").map((n) => n.textContent), c.value, q.focused() === c], [["Open (1)", "Decided (1)"], "nein nein", true]); assert.deepEqual(q.errors, []);
});

test("brett: die zeile «Add a task», ein fenster und ein titel in arbeit fragen; was sich selbst speichert, nicht", async () => {
  const card = (id, content, order) => ({ id, content, section_id: "pending", order, priority: 1, labels: [], description: "", instructions: "" });
  const state = JSON.stringify({ active: "x", projects: { x: { id: "x", name: "Class trip", view: "board", sort: "manual", showDone: true, tasks: [card("x1", "Book the bus", 0), card("x2", "Ask the parents", 1)] } } });
  const go = async (more = {}) => { const p = await open(["assets/project.js"], { hosts: ["projects", "main"], path: "/project", answer: false, store: { [BOARD]: state }, ...more,
    globals: { getComputedStyle: () => ({ lineHeight: "20px", paddingTop: "0", paddingBottom: "0" }), scrollY: 0, scrollTo() {}, __hub: { state: () => ({ projects: {} }), record() {} }, ...more.globals } });
    const at = (cls, id) => p.all((n) => n.className.split(" ").includes(cls) && (!id || n.closest("[data-id=" + id + "]")))[0]; return { ...p, at, stored: () => JSON.parse(p.storage[BOARD]).projects.x }; };
  let p = await go(); assert.equal(await asks(p), 0, "nichts getippt");
  p = await go(); p.type(p.at("addbar__input"), "Pack the lunch"); assert.equal(await asks(p), 1, "die Zeile"); p.at("prio", "x1").click(); assert.equal(p.at("addbar__input").value, "Pack the lunch"); assert.equal(await asks(p), 1, "das Brett hat sich neu gezeichnet, der Text steht noch da");
  p.at("addbar__input").fire("keydown", { key: "Enter" }); assert.equal(p.stored().tasks.length, 3); assert.equal(await asks(p), 0, "die Aufgabe steht auf dem Brett");
  p = await go(); const title = p.at("task__content", "x1"); p.type(title, "Book two buses"); assert.equal(await asks(p), 1, "der Titel ist noch nicht verlassen"); title.blur(); assert.equal(p.stored().tasks[0].content, "Book two buses"); assert.equal(await asks(p), 0, "verlassen heisst gespeichert");
  p = await go(); const name = p.all((n) => n.dataset.k === "name")[0]; p.type(name, "Class trip 2027"); name.blur(); assert.equal(p.stored().name, "Class trip 2027"); assert.equal(await asks(p), 0, "der Name auch");
  p = await go(); p.all((n) => n.dataset.k === "details:x1")[0].click(); p.type(p.at("modal__area"), "Zwei Busse, einer mit Rampe."); assert.equal(await asks(p), 1, "das Fenster einer Karte");
  p = await go(); p.all((n) => n.dataset.k === "details:x1")[0].click(); assert.equal(await asks(p), 0, "das Fenster steht nur offen"); p.fields("select").filter((n) => n.closest(".modal")).pop().value = "1"; assert.equal(await asks(p), 1, "im Fenster ist der Platz auf dem Brett geändert, ohne ein getipptes Zeichen");
  // Der Browser speichert nichts (voll oder abgeschaltet): was seither geändert wurde, steht nur auf der Seite. Solange nichts geändert ist, gibt es nichts zu verlieren.
  const shut = (storage) => Object.defineProperty(storage, BOARD, { configurable: true, enumerable: true, get: () => state, set() { throw new Error("full"); } });
  p = await go(); shut(p.storage); p.at("prio", "x1").click(); assert.ok(p.body.querySelector("#unsaved")); assert.equal(await asks(p), 1, "eine Änderung, die keinen Platz fand");
  const browser = sameBrowser({ [BOARD]: state }); shut(browser.storage); p = await go({ browser }); assert.ok(p.body.querySelector("#unsaved")); assert.equal(await asks(p), 0, "keinen Platz, aber auch keine Änderung");
});

// ---------------------------------------------------------------- die Kontoseite

const none = { ok: true, items: [] }, ME = { id: 3, kind: "email", email: "anna@example.org", name: "Anna Meier", created: "2026-12-01T10:00:00.000Z", roles: [], standing: "contributor", slug: "anna_meier", ui_lang: "en", public_page: false,
  profile: { org: "", role: "", about: "", bio: "", place: "", contact: "", website: "", langs: [] }, avatar: null, application: null };
const account = (more = {}) => open(["assets/app.js", "assets/portfolio.js", "assets/me.js"], { hosts: ["me"], path: "/me", store: signed(), answer: false, ...more, api: {
  "GET /api/me": () => [200, ME], "GET /api/me/services": () => [200, none], "GET /api/me/journal": () => [200, none], "GET /api/me/files": () => [200, { ...none, used: 0, quota: 1, max_file: 1 }], "GET /api/contributions": () => [200, none],
  "GET /api/me/invites": () => [200, none], "GET /api/me/devices": () => [200, none], "GET /api/me/modules": () => [200, none], "GET /api/me/portfolio": () => [200, { sections: [], links: [], works: [] }], ...more.api } });
const named = (p, re) => p.all((n) => (n.tag === "input" || n.tag === "textarea") && p.all((l) => l.tag === "label" && l.htmlFor === n.id && re.test(l.textContent)).length)[0];

test("kontoseite: profil, eintrag und links fragen mit dem satz über die sprache, auch aus einem anderen reiter der seite; nach einem ja fragt der browser nicht noch einmal", async () => {
  const leave = (p) => { let n = 0; p.fireWindow("beforeunload", { preventDefault() { n++; } }); return n; };
  let p = await account(); assert.equal(await asks(p), 0, "nichts getippt");
  p = await account(); p.type(p.document.getElementById("me-pane-profile").querySelectorAll("textarea")[0], "Lehrerin in Chur"); assert.equal(await asks(p), 1); assert.deepEqual([p.asked, p.reloads(), leave(p)], [[EN], 0, 1]);
  p.hashchange("#files"); assert.equal(await asks(p), 1, "das Profil ist nicht zu sehen, der Text steht noch darin");
  p = await account(); p.hashchange("#profile"); const edit = p.button(/^Edit profile$/); if (edit) edit.click(); const pick = p.all((n) => n.placeholder === "Type a letter or a name…")[0]; assert.ok(pick && pick.getClientRects().length, "das Feld für die Sprachen fehlt oder ist nicht zu sehen"); p.type(pick, "Rum"); assert.equal(await asks(p), 0, "Buchstaben, die nur die Liste der Sprachen filtern");
  p = await account({ answer: true }); p.type(p.document.getElementById("me-pane-profile").querySelectorAll("textarea")[0], "Lehrerin in Chur"); await p.press("de"); await p.advance(1500); assert.deepEqual([p.asked, p.reloads(), leave(p)], [[EN], 1, 0]);
  p = await account({ api: { "POST /api/me/journal": () => [201, { ok: true, item: { id: 1, text: "Heute", public: false, created: "2026-12-28T08:00:00.000Z" } }] } });
  const entry = named(p, /^New entry/); assert.ok(entry, "das Feld für einen Eintrag fehlt"); p.type(entry, "Heute"); assert.equal(await asks(p), 1); entry.closest("form").fire("submit"); await p.settle(); assert.equal(await asks(p), 0, "der Eintrag ist gespeichert");
  p = await account(); p.button(/^Add a link$/).click(); const row = p.all((n) => n.tag === "input" && n.closest(".pfo__row--link")); p.type(row[row.length - 1], "https://example.org/"); assert.equal(await asks(p), 1, "ein Link in Arbeit");
  const before = p.asked.length; assert.equal(p.window.__mayLeave(), false); assert.deepEqual(p.asked.slice(before), ["What you typed on this page is not saved yet. If you sign out now, it is lost. Sign out all the same?"], "auch vor dem Abmelden");
});

test("kontoseite, nicht angemeldet: eine getippte adresse fragt, eine gesendete nicht, auch wenn «Other address» das formular zurückholt", async () => {
  const p = await account({ store: {}, api: { "POST /api/verify/request": () => [202, { ok: true }] } }), mail = p.all((n) => n.type === "email")[0]; assert.equal(await asks(p), 0);
  p.type(mail, "anna@example.org"); assert.equal(await asks(p), 1); p.all((n) => n.id === "age-ok")[0].checked = true; mail.closest("form").fire("submit"); await p.settle(); assert.match(p.text(), /Mail sent\. Check your Inbox or Spam\./); assert.equal(await asks(p), 0, "gesendet");
  p.button(/^Other address$/).click(); assert.equal(await asks(p), 0, "es steht noch da, was gesendet ist"); p.type(mail, "anna.meier@example.org"); assert.equal(await asks(p), 1, "eine andere Adresse, noch nicht gesendet");
});

// ---------------------------------------------------------------- die Anmeldung geht zu Ende, während jemand schreibt

// Der Text blieb im Feld, aber der Satz riet, die Seite neu zu laden, und das verwarf ihn. Nötig war es nie: nach der Anmeldung in einem zweiten Tab genügt derselbe Knopf.
const ENDED = /[Yy]our sign-in on this device has ended; sign in again in a second tab, then try again here\./;
const renewed = (fine) => (r) => (r.headers.Authorization === "Bearer neu" ? fine(r) : [401, { error: "no actor" }]);   // der Dienst: es gilt nur noch die zweite Anmeldung
const signInElsewhere = (p) => { p.storage[TOKEN] = JSON.stringify({ ...JSON.parse(p.storage[TOKEN]), token: "neu" }); };

test("anmeldung zu ende: der text bleibt, der satz schickt in einen zweiten tab, und danach speichert derselbe knopf", async () => {
  const mod = { slug: "water", title: "Water", who: "", lede: "", about: "", note: "", state: "finished", meta: "", facts: [], gets: [], track: "contributed", area: "social", url: "/modules/water", by: "Anna Meier", points: 0, contributors: [{ id: 3, name: "Anna Meier" }] };
  const application = { id: 1, actor_name: "Bruno", actor_email: "bruno@example.org", text: "…", created: "2026-12-20T10:00:00.000Z", decided: null }, submit = (f) => f.closest("form").fire("submit"), T = "Lange geschrieben.";
  const cases = {
    "das Profil": { call: "PATCH /api/me", open: (api) => account({ api }), field: (p) => p.document.getElementById("me-pane-profile").querySelectorAll("textarea")[0], save: (p, f) => submit(f), fine: () => [200, { ok: true, name: "Anna Meier", public_page: false, profile: ME.profile }], done: (p, f) => !f.isConnected },
    "ein neuer Eintrag": { call: "POST /api/me/journal", open: (api) => account({ api }), field: (p) => named(p, /^New entry/), save: (p, f) => submit(f), fine: () => [201, { ok: true, item: { id: 1, text: T, public: false, created: "2026-12-28T08:00:00.000Z" } }], done: (p, f) => f.value === "" },
    "ein eigenes Modul": { call: "PATCH /api/me/modules/water", open: (api) => open(["assets/module.js"], { hosts: ["mymods"], path: "/me/modules", store: signed(), api: { "GET /api/me/modules": () => [200, { ok: true, items: [mod] }], ...api } }), field: (p) => p.fields("textarea")[1], save: (p) => p.button(/^Save$/).click(), fine: () => [200, { ok: true, item: mod }], done: (p) => /Saved\. Live within seconds\./.test(p.text()) },
    "eine Begründung": { call: "PATCH /api/applications/1", open: (api) => open(["assets/review.js"], { hosts: ["review"], path: "/review", search: "?tab=applications", store: signed({ standing: "owner" }), api: { "GET /api/applications": () => [200, { items: [application] }], ...api } }), field: (p) => p.fields("textarea")[0], save: (p) => p.button(/^approve$/).click(), fine: () => [200, { ok: true, application: { ...application, decided: "2026-12-28T09:00:00.000Z", outcome: "approved", reason: T } }], done: (p, f) => !f.isConnected && p.reloads() === 0 && /Open \(0\)none.*Decided \(1\)#1Bruno.*approved/s.test(p.text()) },
  };
  for (const [why, c] of Object.entries(cases)) {
    const p = await c.open({ [c.call]: renewed(c.fine) }), f = c.field(p), sent = () => p.calls.filter((x) => x.method + " " + x.path === c.call).map((x) => x.headers.Authorization); p.type(f, T); c.save(p, f); await p.settle();
    assert.deepEqual([sent(), f.value, f.isConnected], [["Bearer tok"], T, true], why); assert.match(p.text(), ENDED, why); assert.doesNotMatch(p.text(), /reload this page|Ask for a new link/i, why);
    signInElsewhere(p); c.save(p, f); await p.settle(); assert.deepEqual([sent(), c.done(p, f)], [["Bearer tok", "Bearer neu"], true], why + ": nach der zweiten Anmeldung"); assert.deepEqual([p.errors, p.unanswered], [[], []], why);
  }
  // Das Fenster für einen Dienst steht in services.html; hier zählt, dass es denselben Satz sagt. Bedient wird es im Browser geprüft.
  assert.match(readFileSync(join(ROOT, "assets", "services-ui.js"), "utf8"), /I\.sentence\(r\.s === 401 \? I\.otherAccount\(token\(\), first\) \|\| I\.t\("me\.why\.signedOut",/);
});

// Der Vorschlag ist der eine Weg, auf dem der Dienst nicht 401 sagt: wer nicht angemeldet ist, darf ihn auch schicken und wird nach dem Alter gefragt. Die Seite las die
// Anmeldung nur beim Öffnen und schickte darum auch nach der zweiten die alte.
const proposal = async ({ store = signed(), answer }) => { const posts = [], p = await open(["assets/submit.js"], { hosts: ["submit"], path: "/contribute/submit", store, api: { "POST /api/contributions": (r) => { posts.push([r.headers.Authorization || null, r.body.age_ok === true]); return answer(r); } } });
  const f = p.all((n) => n.tag === "form")[0], inputs = f.querySelectorAll("input"), text = f.querySelectorAll("textarea")[0], T = "Was es tut, in genug Worten."; const mail = inputs.filter((i) => i.type === "email")[0];
  inputs.filter((i) => i.type === "text")[0].value = "Anna Meier"; mail.value = "anna@example.org"; inputs.filter((i) => i.type === "text")[1].value = "Ein Titel"; for (const s of f.querySelectorAll("select")) s.value = "social"; p.type(text, T);
  const age = () => p.withText(/^I am 13 or older\.$/, "span").map((n) => n.parentNode.querySelector("input"))[0]; return { p, posts, text, T, mail, age, send: async () => { f.fire("submit"); await p.settle(); } }; };
const service = (r) => (r.headers.Authorization === "Bearer neu" ? [202, { ok: true, id: 7, status: "confirmed", mail: null }] : r.body.age_ok === true ? [202, { ok: true, id: 8, status: "received", mail: true }] : [400, { error: "confirm that you are 13 or older", age_required: true }]);

test("vorschlag mit beendeter anmeldung: die seite sagt es, und nach der anmeldung in einem zweiten tab geht er angemeldet hinaus, ohne die frage nach dem alter", async () => {
  let k = await proposal({ answer: service }); assert.equal(k.age(), undefined); await k.send();
  assert.deepEqual([k.posts, k.text.value, !!k.age(), k.p.focused() === k.age()], [[["Bearer tok", false]], k.T, true, true]); assert.match(k.p.text(), ENDED, "warum gefragt wird, steht nicht da");
  signInElsewhere(k.p); await k.send(); assert.deepEqual([k.posts[1], k.age()], [["Bearer neu", false], undefined]); assert.match(k.p.text(), /Received and confirmed as contribution #7\./);
  // Wer sich nicht wieder anmeldet, bestätigt das Alter und sendet mit einem Link per Mail, wie bisher. Ohne das Häkchen geht nichts hinaus: dieselbe beendete Anmeldung zählt nicht als neue.
  k = await proposal({ answer: service }); await k.send(); await k.send(); assert.equal(k.posts.length, 1); assert.ok(k.age()); k.age().checked = true; await k.send(); assert.deepEqual(k.posts[1], ["Bearer tok", true]); assert.match(k.p.text(), /Received as #8\./);
  // Abgemeldet geöffnet und inzwischen angemeldet: dasselbe. Unter einer anderen Adresse als der im Formular bleibt die Frage.
  for (const [email, asked] of [["anna@example.org", false], ["bruno@example.org", true]]) { k = await proposal({ store: {}, answer: service }); assert.ok(k.age()); k.p.storage[TOKEN] = JSON.stringify({ token: "neu", expires: LATER, id: 3, email }); assert.match(k.p.text(), /For the confirmation link and our answer\./); await k.send(); assert.deepEqual([k.posts.length, !!k.age()], asked ? [0, true] : [1, false], email);
    assert.equal(/For the confirmation link/.test(k.p.text()), asked, "unter der Adresse steht noch der Link, den niemand bekommt"); }
  // Eine andere Adresse im Formular: der Dienst fragt nach dem Alter, aber die Anmeldung ist nicht zu Ende, und die Seite behauptet es nicht.
  k = await proposal({ answer: service }); k.mail.value = "bruno@example.org"; await k.send(); assert.ok(k.age()); assert.doesNotMatch(k.p.text(), /has ended/); assert.match(k.p.text(), /One field needs attention\./);
  k = await proposal({ answer: service }); await k.send(); assert.equal(await asks(k.p), 1, "nach der Frage nach dem Alter ist nichts gesendet, also fragt EN/DE weiter");
  // Steht die eigene Adresse wieder da, geht die Frage auch wieder (siebter Leser): die Anmeldung war nie zu Ende.
  const live = (r) => (r.body.email === "anna@example.org" ? [202, { ok: true, id: 9, status: "confirmed", mail: null }] : service(r)); k = await proposal({ answer: live }); k.mail.value = "bruno@example.org"; await k.send(); assert.ok(k.age());
  k.mail.value = "anna@example.org"; await k.send(); assert.deepEqual([k.posts, k.age()], [[["Bearer tok", false], ["Bearer tok", false]], undefined]); assert.match(k.p.text(), /Received and confirmed as contribution #9\./);
  // Abgemeldet geöffnet, und die Anmeldung aus dem zweiten Tab ist auch schon zu Ende: mit dem Häkchen kommt der Vorschlag trotzdem hinaus, statt immer wieder gefragt zu werden.
  k = await proposal({ store: {}, answer: service }); k.p.storage[TOKEN] = JSON.stringify({ token: "tok", expires: LATER, id: 3, email: "anna@example.org" }); await k.send(); assert.deepEqual([k.posts, !!k.age()], [[["Bearer tok", false]], true]); k.age().checked = true; await k.send(); assert.deepEqual(k.posts[1], ["Bearer tok", true]); assert.match(k.p.text(), /Received as #8\./);
  // In einem zweiten Tab abgemeldet: die Seite ging angemeldet auf, und der Satz sagt, warum sie jetzt fragt.
  k = await proposal({ answer: service }); delete k.p.storage[TOKEN]; await k.send(); assert.deepEqual([k.posts, !!k.age()], [[[null, false]], true]); assert.match(k.p.text(), ENDED);
  // Ein 401 gibt der Dienst hier heute nicht; käme eines, stünde derselbe Satz da und keine Zahl.
  k = await proposal({ answer: () => [401, { error: "no actor" }] }); await k.send(); assert.match(k.p.text(), ENDED); assert.doesNotMatch(k.p.text(), /401/); assert.equal(k.text.value, k.T);
});

// Zehnter Leser (2026-12-28): die Anmeldung war nicht zu Ende, ein anderes Konto war angemeldet. Wer dem Satz folgte und die Kontoseite öffnete, fand dort das andere.
test("vorschlag: ist in einem zweiten tab ein anderes konto angemeldet, sagt die seite das und nennt das eigene; danach geht der vorschlag mit der eigenen anmeldung hinaus", async () => {
  const OTHER = /This browser is now signed in with another account; in a second tab, sign out and sign in as anna@example\.org, then try again here\./, as = (k, token, id, email) => { k.p.storage[TOKEN] = JSON.stringify({ token, expires: LATER, id, email, name: "x" }); };
  let k = await proposal({ answer: service }); as(k, "bruno", 4, "bruno@example.org"); await k.send(); assert.match(k.p.text(), OTHER); assert.doesNotMatch(k.p.text(), ENDED); assert.deepEqual([k.text.value, !!k.age()], [k.T, true]);
  as(k, "neu", 3, "anna@example.org"); await k.send(); assert.deepEqual([k.posts[1], k.age()], [["Bearer neu", false], undefined]); assert.match(k.p.text(), /Received and confirmed as contribution #7\./);
  // Ein 401 nennt dasselbe Konto. Wer das Formular schon mit einer fremden Adresse ausfüllte, hört von keinem Konto.
  k = await proposal({ answer: () => [401, { error: "no actor" }] }); as(k, "bruno", 4, "bruno@example.org"); await k.send(); assert.match(k.p.text(), /Not sent: this browser is now signed in with another account; .* anna@example\.org/);
  k = await proposal({ answer: service }); k.mail.value = "carla@example.org"; as(k, "bruno", 4, "bruno@example.org"); await k.send(); assert.doesNotMatch(k.p.text(), /another account|has ended/); assert.match(k.p.text(), /One field needs attention\./);
});

// Füllt ein Passwortmanager das Feld, das niemand sieht, nimmt der Dienst nichts an und antwortet doch mit 202, ohne eine Nummer. Die Anfrage hiess dann «Received as
// request #0», und der Vorschlag kam auch beim zweiten Versuch nicht durch.
test("anfrage und vorschlag: füllt der browser das versteckte feld, sagt die seite, dass nichts ankam, und der zweite versuch geht durch", async () => {
  for (const [name, path, call, trapped, got] of [["request", "/request", "POST /api/requests", { ok: true, id: 0 }, /Received as request #12\./], ["submit", "/contribute/submit", "POST /api/contributions", { ok: true, received: true }, /Received as #12\./]]) {
    const sent = [], p = await open(["assets/" + name + ".js"], { hosts: [name], path, answer: false, api: { [call]: (r) => { sent.push(r.body.website); return [202, r.body.website ? trapped : { ok: true, id: 12, status: "received", mail: true }]; } } });
    const f = p.fields("form")[0], inputs = p.fields("input"), text = p.fields("textarea")[0], hp = inputs.find((n) => n.name === "website"), go = p.all((n) => n.tag === "button" && n.type === "submit")[0]; assert.ok(hp && go, name);
    inputs[0].value = "Anna Meier"; inputs[1].value = "anna@example.org"; const title = inputs.find((n) => n.maxLength === 160); if (title) title.value = "Wasser"; for (const s of p.fields("select")) s.value = name === "request" ? "other" : "social"; for (const c of inputs) if (c.type === "checkbox") c.checked = true;
    p.type(text, "Ein langer Text für den Versand."); hp.value = "https://example.org"; f.fire("submit"); await p.settle();
    assert.deepEqual([sent, go.disabled, text.value, hp.value], [["https://example.org"], false, "Ein langer Text für den Versand.", ""], name); assert.match(p.text(), /Not sent, and nothing was stored\. Try again, or write to info@entrosana\.com, a mailbox that a large language model \(LLM\) can read\./, name);
    assert.doesNotMatch(p.text(), /#0|Received as|\(202\)/, name); assert.equal(p.storage["entrosana-app:submissions"], undefined); assert.equal(await asks(p), 1, name + ": nichts ist gesendet, also fragt EN/DE weiter");
    f.fire("submit"); await p.settle(); assert.deepEqual(sent, ["https://example.org", ""], name); assert.match(p.text(), got, name); assert.equal(await asks(p), 0, name);
  }
});
