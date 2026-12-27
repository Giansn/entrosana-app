// Was der Dienst nicht annimmt, sagt die Seite (2026-12-27, sechste Durchsicht, P1 bis P3). Vorher zeichnete die Kontoseite nach jeder
// Antwort neu: ein geänderter Eintrag, den die Stundengrenze ablehnte, war samt dem getippten Text weg, «Sign out everywhere» sah nach
// einem Fehler aus wie nach einem Erfolg, und wer die Seite beim Neustart des Dienstes öffnete, war abgemeldet.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { page } from "./page-stand-in.mjs";

const KEY = "entrosana-app:token", LATER = new Date(Date.now() + 30 * 86400e3).toISOString(), none = { ok: true, items: [] };
const ENTRY = { id: 5, text: "Alter Text", public: false, created: "2026-12-01T10:00:00.000Z" };
const FILE = { id: 7, name: "plan.pdf", label: "Plan", size: 2048, type: "application/pdf", public: false, created: "2026-12-01T10:00:00.000Z" };
const DEVICES = [{ id: 1, created: "2026-12-01T10:00:00.000Z", current: true }, { id: 2, created: "2026-12-02T10:00:00.000Z", current: false }];
const ME = [200, { id: 3, kind: "email", email: "anna@example.org", name: "Anna Meier", created: "2026-12-01T10:00:00.000Z", roles: [], standing: "collector",
  slug: "anna_meier", ui_lang: null, public_page: false, profile: { org: "", role: "", about: "", bio: "", place: "", contact: "", website: "", langs: [] }, avatar: null, application: null }];
const FULL = [429, { error: "too many changes this hour; try again later" }], DOWN = [502, {}];
const store = () => ({ [KEY]: JSON.stringify({ token: "tok", expires: LATER, id: 3, standing: "collector" }) });
async function account(api = {}, more = {}) {
  const p = await page({ script: "assets/me.js", hosts: ["me"], clock: true, store: store(), globals: { confirm: () => true }, ...more, api: {
    "GET /api/me": () => ME, "GET /api/me/services": () => [200, none], "GET /api/me/journal": () => [200, { ok: true, items: [ENTRY] }],
    "GET /api/me/files": () => [200, { ok: true, items: [FILE], used: 1, quota: 1, max_file: 1, where: "Switzerland" }], "GET /api/contributions": () => [200, none],
    "GET /api/me/invites": () => [200, none], "GET /api/me/devices": () => [200, { ok: true, items: DEVICES }], "GET /api/me/modules": () => [200, none], ...api } });
  assert.deepEqual(p.errors, []);
  const button = (text, inside = p.body) => inside.querySelectorAll("button").find((b) => b.textContent === text);
  const press = async (b) => { b.fire("click"); await p.settle(); };
  const send = async (form) => { form.fire("submit"); await p.settle(); };
  return { p, button, press, send, panel: () => p.body.querySelectorAll("form.edit-panel").find((f) => !f.hidden && f.children.length) };
}

test("konto: ein eintrag, den der dienst nicht annimmt, bleibt mit seinem text im formular, und der grund steht da", async () => {
  let answer = FULL; const a = await account({ "PATCH /api/me/journal/5": () => answer === null ? Promise.reject(new Error("weg")) : answer });
  await a.press(a.button("Edit", a.p.document.querySelector("#j5"))); const form = a.panel(), text = form.querySelector("textarea");
  for (const [next, says] of [[FULL, /^Not saved: too many changes this hour; try again later\.$/], [DOWN, /^Not saved: the platform did not answer as expected; try again in a moment\.$/], [null, /not reachable right now/], [[401, { error: "no actor" }], /your sign-in on this device has ended/]]) {
    answer = next; text.value = "Lange neu getippt"; await a.send(form);
    assert.equal(a.panel(), form, String(says)); assert.equal(text.value, "Lange neu getippt"); assert.equal(a.button("Save", form).disabled, false);
    assert.equal(a.p.withText(says).length > 0, true, String(says));
  }
  answer = [200, { ok: true }]; await a.send(form); assert.equal(a.panel(), undefined);   // angenommen: das Formular ist zu
  assert.equal(a.p.calls.filter((c) => c.method === "PATCH").at(-1).body.text, "Lange neu getippt");
});

test("konto: dasselbe für eine datei, und für das löschen", async () => {
  let answer = FULL; const a = await account({ "PATCH /api/me/files/7": () => answer, "DELETE /api/me/files/7": () => answer, "DELETE /api/me/journal/5": () => answer });
  const row = a.p.document.querySelectorAll("a").find((x) => String(x.href).startsWith("/api/files/3/7/"));
  await a.press(a.button("Edit", row)); const form = a.panel(), title = form.querySelector("input"); title.value = "Neuer Titel"; await a.send(form);
  assert.equal(a.panel(), form); assert.equal(title.value, "Neuer Titel"); assert.equal(a.p.withText(/^Not saved: too many changes/).length > 0, true);
  await a.press(a.button("Delete file", form)); assert.equal(a.panel(), form); assert.equal(a.p.withText(/^Not deleted: too many changes/).length > 0, true);
  answer = [200, { ok: true }]; await a.send(form); assert.equal(a.panel(), undefined);
  answer = DOWN; await a.press(a.button("Edit", a.p.document.querySelector("#j5"))); await a.press(a.button("Delete entry", a.panel()));
  assert.equal(a.p.withText(/^Not deleted: the platform did not answer as expected; try again in a moment\.$/).length > 0, true); assert.ok(a.p.document.querySelector("#j5"));
});

test("konto: «überall abmelden» geht nur weiter, wenn der dienst es bestätigt", async () => {
  for (const [answer, says] of [[DOWN, /may still be signed in/], [[500, { error: "internal" }], /may still be signed in/], [null, /may still be signed in/], [[401, { error: "no actor" }], /^Your sign-in on this device has ended; reload this page and sign in again\.$/]]) {
    const a = await account({ "DELETE /api/me/devices": () => answer === null ? Promise.reject(new Error("weg")) : answer });
    await a.press(a.button("Sign out everywhere"));
    assert.equal(KEY in a.p.storage, true, "die Anmeldung ist weg, obwohl nichts bestätigt ist"); assert.equal(a.p.window.location.href, "https://entrosana.app/"); assert.equal(a.p.withText(says).length > 0, true, String(says));
    await a.press(a.button("Sign out everywhere else")); assert.equal(a.p.withText(says).length > 0, true, String(says));
  }
  const a = await account({ "DELETE /api/me/devices": () => [200, { ok: true, removed: 2 }] }); await a.press(a.button("Sign out everywhere"));
  assert.equal(KEY in a.p.storage, false); assert.equal(a.p.window.location.href, "/me");
});

test("konto: ein dienst, der gerade neu startet, meldet niemanden ab", async () => {
  for (const answer of [DOWN, [500, { error: "internal" }], [503, {}]]) {
    const { p } = await account({ "GET /api/me": () => answer }); assert.equal(KEY in p.storage, true, String(answer[0])); assert.equal(p.withText(/^Not reachable$/).length, 1);
  }
  const { p } = await account({ "GET /api/me": () => [401, { error: "no actor" }] }); assert.equal(KEY in p.storage, false); assert.equal(p.withText(/has expired/).length > 0, true);
});

test("konto: antwortet der dienst nicht, heisst es nicht, der verweis aus der mail sei ungültig", async () => {
  for (const answer of [DOWN, [503, {}], [429, { error: "too many requests" }]]) {
    const { p } = await account({ "GET /api/verify": () => answer }, { store: {}, search: "?verify=" + "a".repeat(32) });
    assert.equal(p.withText(/does not work/).length, 0, String(answer[0])); assert.equal(p.withText(/Open the link from the mail again/).length, 1, String(answer[0]));
  }
  const { p } = await account({ "GET /api/verify": () => [410, { error: "gone", reason: "used" }] }, { store: {}, search: "?verify=" + "a".repeat(32) });
  assert.equal(p.withText(/This link was already used/).length > 0, true);
});

// Siebte Durchsicht.
test("konto: die liste der geräte bleibt stehen, wenn der dienst nicht antwortet", async () => {
  let list = [200, { ok: true, items: DEVICES }]; const a = await account({ "GET /api/me/devices": () => list, "DELETE /api/me/devices": () => DOWN, "DELETE /api/me/devices/2": () => [404, { error: "not found" }] });
  const others = a.button("Sign out everywhere else"), lines = () => a.p.withText(/^Signed in /).length;
  const before = lines(); assert.ok(before >= 2); assert.equal(others.hidden, false);
  list = DOWN; await a.press(others); assert.equal(lines(), before); assert.equal(others.hidden, false);
  // Ein Gerät, das schon abgemeldet ist (Doppelklick, oder es hat sich selbst abgemeldet): der Dienst sagt 404, die Zeile geht, kein falscher Satz.
  list = [200, { ok: true, items: DEVICES.filter((d) => d.current) }];
  await a.press(a.button("Sign out")); assert.equal(lines(), 1); assert.equal(a.p.withText(/did not confirm this/).length, 0);
  const b = await account({ "GET /api/me/devices": () => DOWN });   // beim Öffnen: ein Satz statt einer leeren Stelle oder «Loading…»
  assert.ok(b.p.withText(/not reachable right now/).length > 0); assert.equal(b.button("Sign out everywhere else").hidden, true);
});

test("bestätigen: ein fehler des dienstes heisst nicht, dass der link verbraucht ist", async () => {
  const open = async (answer) => { const p = await page({ script: "assets/status.js", search: "?verify=abc", hosts: ["status"], api: { "GET /api/verify": () => answer === null ? Promise.reject(new Error("weg")) : answer } }); await p.settle(); return p.text(); };
  for (const answer of [DOWN, [503, { error: "restarting" }], [429, { error: "too many" }], null]) {
    const says = await open(answer); assert.match(says, /Not reachable/); assert.match(says, /Open the link from the mail again in a moment/); assert.doesNotMatch(says, /already used|does not work/);
  }
  assert.match(await open([410, { error: "link invalid or expired", reason: "used" }]), /This link does not work\..*already used/s);
});

test("«zurück» nach dem abmelden: eine aufbewahrte seite lädt neu, sonst keine", async () => {
  const theme = readFileSync(new URL("../../assets/theme.js", import.meta.url), "utf8"), from = theme.indexOf("// «Zurück» nach dem Abmelden"); assert.ok(from > 0);
  const kept = async (after, persisted = true) => {
    const p = await page({ script: { name: "assets/theme.js (Zurück)", text: theme.slice(from) }, store: store() }); let n = 0; p.window.location.reload = () => { n++; };
    p.fireWindow("pagehide"); if (after === null) delete p.storage[KEY]; else if (after) p.storage[KEY] = JSON.stringify({ token: after, expires: LATER });
    p.fireWindow("pageshow", { persisted }); assert.deepEqual(p.errors, []); return n;
  };
  assert.equal(await kept(null), 1, "abgemeldet"); assert.equal(await kept("jemand-anders"), 1, "jemand anders angemeldet");
  assert.equal(await kept("tok"), 0, "dieselbe Anmeldung: getippter Text bleibt"); assert.equal(await kept(null, false), 0, "keine aufbewahrte Seite");
  // Die Anmeldung geht weg, bevor die Seite verlassen wird: durch einen Klick auf der Seite («überall abmelden»), oder in einem anderen Tab.
  const gone = async ({ clicked, stored = true }) => {
    const s = store(); if (!stored) delete s[KEY];
    const p = await page({ script: { name: "assets/theme.js (Zurück)", text: theme.slice(from) }, store: s }); let n = 0; p.window.location.reload = () => { n++; };
    if (clicked) for (const fn of p.document.listeners.click || []) fn({ type: "click" });
    delete p.storage[KEY]; p.fireWindow("pagehide"); p.fireWindow("pageshow", { persisted: true }); assert.deepEqual(p.errors, []); return [n, p.document.documentElement.hidden === true];
  };
  assert.deepEqual(await gone({ clicked: true }), [1, true], "«überall abmelden», dann «Zurück»"); assert.deepEqual(await gone({ clicked: false }), [1, true], "in einem anderen Tab abgemeldet");
  assert.deepEqual(await gone({ clicked: true, stored: false }), [0, false], "wer nie angemeldet war, behält die Seite und den getippten Text");
});
