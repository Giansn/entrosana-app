// other-account.test.mjs — eine offene Seite bleibt bei dem Konto, für das sie gezeichnet ist (2026-12-28).
// Jede Seite liest die Anmeldung erst beim Senden. Meldete sich in einem zweiten Tab jemand anderes an, ging darum alles, was die erste Seite noch schickte, in dessen
// Konto: der Eintrag im Journal, das Profil, die Links, und auf /contribute/status auch «Erase my data». Dort löschte der Knopf das Konto der anderen Person, und deren
// Anmeldung war frisch genug dafür. Jetzt geht eine solche Anfrage ohne Anmeldung hinaus; der Dienst lehnt sie ab, und die Seite sagt dasselbe wie nach einer beendeten
// Anmeldung. Wer sich selbst neu anmeldet, wie die Meldung es rät, macht mit demselben Knopf weiter. Gelöscht wird hier nichts: der Dienst ist ersetzt, geprüft wird, was
// die Seite schickt. Was der Dienst selbst verlangt, steht in erase-account.test.mjs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { page } from "./page-stand-in.mjs";
import { formFromPage } from "./services-form.mjs";

const TOKEN = "entrosana-app:token", LATER = new Date(Date.now() + 30 * 86400e3).toISOString(), T = "Lange geschrieben.";
const sign = (token, id, name, more = {}) => ({ token, expires: LATER, id, name, email: name.toLowerCase() + "@example.org", standing: "contributor", ui_lang: "en", ...more });
const ENDED = /[Yy]our sign-in on this device has ended; (sign in again in a second tab, then try again here|open your account page and sign in again)\./;
const none = { ok: true, items: [] }, ok = () => [200, { ok: true }], who = (r) => (r.headers.Authorization || "").replace(/^Bearer /, "") || null;
const ME = { id: 3, kind: "email", email: "anna@example.org", name: "Anna", created: "2026-12-01T10:00:00.000Z", roles: [], standing: "contributor", slug: "anna", ui_lang: "en", public_page: false, avatar: null, application: null,
  profile: { org: "", role: "", about: "", bio: "", place: "", contact: "", website: "", langs: [] } };

// Eine Seite, von Anna geöffnet. Der Dienst nimmt nur ihre Anmeldungen an («anna», nach dem zweiten Anmelden «neu»). sent: was unter answer ankam, und mit welcher Anmeldung.
// foreign(): jede Anfrage der Seite mit der Anmeldung von Bruno, auch eine, die nur liest. saved: was als Datei beim Browser ankam.
async function open(scripts, { answer = {}, reads = {}, standing = "contributor", stored = sign("anna", 3, "Anna", { standing }), ...more }) {
  const sent = [], saved = [], URL_ = class extends URL { static createObjectURL(b) { saved.push(b); return "blob:probe"; } static revokeObjectURL() {} };
  const guard = (key, fine) => (r) => { sent.push([key, who(r)]); return who(r) ? fine(r) : [401, { error: "no actor" }]; };
  const p = await page({ script: scripts, store: { [TOKEN]: JSON.stringify(stored) }, ready: true, ...more,
    globals: { CustomEvent: class {}, Event: class { constructor(type) { this.type = type; } }, confirm: () => true, URL: URL_, Blob: class { constructor(parts) { this.parts = parts; } }, ...more.globals },
    api: { ...reads, ...Object.fromEntries(Object.entries(answer).map(([key, fine]) => [key, guard(key, fine)])) } });
  await p.settle(); assert.deepEqual(p.errors, []);
  const signIn = (x) => { p.storage[TOKEN] = JSON.stringify(x); };
  return { p, sent, saved, other: () => signIn(sign("bruno", 4, "Bruno", { standing })), again: () => signIn(sign("neu", 3, "Anna", { standing })), stored: () => JSON.parse(p.storage[TOKEN] || "null"),
    foreign: () => p.calls.filter((r) => who(r) === "bruno").map((r) => r.method + " " + r.path) };
}
const named = (p, re) => p.all((n) => (n.tag === "input" || n.tag === "textarea") && p.all((l) => l.tag === "label" && l.htmlFor === n.id && re.test(l.textContent)).length)[0];
const button = (p, re) => { const b = p.withText(re, "button")[0]; assert.ok(b, "kein Knopf " + re + " in: " + p.text().slice(0, 300)); return b; };

const account = (answer, { reads = {}, ...more } = {}) => open(["assets/app.js", "assets/portfolio.js", "assets/me.js"], { hosts: ["me"], path: "/me", answer, ...more, reads: {
  "GET /api/me": (r) => (who(r) ? [200, who(r) === "bruno" ? { ...ME, id: 4, name: "Bruno", email: "bruno@example.org", public_page: true } : ME] : [401, { error: "no actor" }]),
  "GET /api/me/services": () => [200, none], "GET /api/me/journal": () => [200, none], "GET /api/me/files": () => [200, { ...none, used: 0, quota: 1, max_file: 1 }], "GET /api/contributions": () => [200, none], "GET /api/me/invites": () => [200, none],
  "GET /api/me/devices": () => [200, none], "GET /api/me/modules": () => [200, none], "GET /api/me/portfolio": () => [200, { ok: true, kind: "person", portfolio_url: "", sections: [], links: [], works: [] }], ...reads } });
const own = { id: 7, title: "Wasser", status: "received", attribution: "keep", created: "2026-12-20T10:00:00.000Z", summary: "…", area: "social", files: [], name: "Anna", email: "anna@example.org" };
const mod = { slug: "water", title: "Water", who: "", lede: "", about: "", note: "", state: "finished", meta: "", facts: [], gets: [], track: "contributed", area: "social", url: "/modules/water", by: "Anna", points: 0, contributors: [{ id: 3, name: "Anna" }, { id: 5, name: "Carla" }] };
const status = (answer, { reads = {}, ...more } = {}) => open(["assets/status.js"], { hosts: ["status"], path: "/contribute/status", answer, ...more, reads: { "GET /api/contributions": () => [200, none], "GET /api/contributions/7": () => [200, { ok: true, item: own, decisions: [], events: [], records: [] }], ...reads } });
const modules = (answer) => open(["assets/module.js"], { hosts: ["mymods"], path: "/me/modules", answer, reads: { "GET /api/me/modules": () => [200, { ok: true, items: [mod] }] } });
const LISTS = { team: false, machine: null, kinds: ["webhook"], outbound: false, groups: ["Public"], places: ["via tunnel"], intervals: [60], max: 30 };

test("eine offene seite ändert nichts in dem konto, das sich in einem zweiten tab angemeldet hat, und sagt es; nach der eigenen anmeldung geht derselbe knopf", async () => {
  const cases = {
    "Konto löschen": { call: "DELETE /api/me", fine: () => [200, { ok: true, kept: 0, unpublished: 0, deleted: 0 }], open: status, act: (p) => button(p, /^Erase my data$/).click(), body: { account: "anna@example.org", keep: [], remove: [] }, done: /Your account is erased/ },
    "einen Vorschlag löschen": { call: "DELETE /api/contributions/7", open: (a) => status(a, { search: "?id=7" }), act: (p) => button(p, /^Delete this contribution$/).click() },
    "einen Vorschlag zurückziehen": { call: "PATCH /api/contributions/7", open: (a) => status(a, { search: "?id=7" }), act: (p) => button(p, /^Withdraw$/).click() },
    "die Namensnennung": { call: "PATCH /api/contributions/7", open: (a) => status(a, { search: "?id=7" }), act: (p) => p.all((n) => n.type === "checkbox")[0].fire("change") },
    "das Profil": { call: "PATCH /api/me", open: account, type: (p) => p.document.getElementById("me-pane-profile").querySelectorAll("textarea")[0], act: (p, f) => f.closest("form").fire("submit") },
    "ein Eintrag": { call: "POST /api/me/journal", fine: () => [201, { ok: true, item: { id: 1, text: T, public: false, created: "2026-12-28T08:00:00.000Z" } }], open: account, type: (p) => named(p, /^New entry/), act: (p, f) => f.closest("form").fire("submit") },
    "eine Einladung": { call: "POST /api/me/invites", fine: () => [201, { ok: true, mail: true }], open: account, type: (p) => p.all((n) => n.tag === "textarea" && /A line from you/.test(n.placeholder || ""))[0], act: (p, f) => { const form = f.closest("form"); form.querySelectorAll("input").filter((n) => n.type === "email")[0].value = "dora@example.org"; form.fire("submit"); } },
    "überall abmelden": { call: "DELETE /api/me/devices", fine: () => [200, { ok: true, removed: 1 }], open: account, act: (p) => button(p, /^Sign out everywhere else$/).click() },
    "ein eigenes Modul": { call: "PATCH /api/me/modules/water", fine: () => [200, { ok: true, item: mod }], open: modules, type: (p) => p.all((n) => n.tag === "textarea")[1], act: (p) => button(p, /^Save$/).click() },
    "jemanden zum Modul": { call: "POST /api/me/modules/water/contributors", fine: () => [200, { ok: true, item: mod }], open: modules, act: (p) => { p.all((n) => n.type === "email")[0].value = "dora@example.org"; button(p, /^Add contributor$/).click(); } },
    "eine Bewerbung entscheiden": { call: "PATCH /api/applications/1", open: (a) => open(["assets/review.js"], { hosts: ["review"], path: "/review", search: "?tab=applications", standing: "reviewer", answer: a, reads: { "GET /api/applications": () => [200, { items: [{ id: 1, actor_name: "Dora", actor_email: "dora@example.org", text: "…", created: own.created, decided: null }] }] } }), type: (p) => p.all((n) => n.tag === "textarea")[0], act: (p) => button(p, /^approve$/).click() },
    "ein Dienst": { call: "POST /api/me/services", fine: () => [200, { ok: true, item: { id: 9, name: "Dienst", kind: "webhook", state: "wait", status: "…", group: "Public", place: "via tunnel", interval: 60 } }], open: (a) => open(["assets/services-ui.js"], { hosts: ["svc-ui"], path: "/services", prepare: formFromPage, answer: a, reads: { "GET /api/me/services": () => [200, { ...none, ...LISTS }] } }),
      act: (p) => { const d = p.body.querySelector("#svc-add"); if (!d.open) button(p, /^\+ Add a service$/).click(); d.querySelector("#svc-name").value = "Dienst"; d.querySelector("[data-act='svc-save']").click(); } },
  };
  for (const [why, c] of Object.entries(cases)) {
    const k = await c.open({ [c.call]: c.fine || ok }), f = c.type ? c.type(k.p) : null; if (c.type) { assert.ok(f, why + ": kein Feld"); k.p.type(f, T); }
    k.other(); c.act(k.p, f); await k.p.settle();
    assert.deepEqual([k.sent, k.foreign()], [[[c.call, null]], []], why + ": die Seite gehört Anna"); assert.match(k.p.text(), ENDED, why + ": die Seite sagt nicht, warum"); assert.equal((k.stored() || {}).token, "bruno", why + ": die Anmeldung im zweiten Tab bleibt");
    if (f) assert.deepEqual([f.isConnected, f.value], [true, T], why + ": der Text bleibt");
    k.again(); c.act(k.p, f); await k.p.settle(); assert.deepEqual([k.sent.at(-1), k.foreign()], [[c.call, "neu"], []], why + ": wieder als Anna angemeldet"); if (c.done) assert.match(k.p.text(), c.done, why);
    if (c.body) assert.deepEqual(k.p.calls.filter((r) => r.method + " " + r.path === c.call).map((r) => r.body), [c.body, c.body], why + ": beide Anfragen nennen das Konto der Seite"); assert.deepEqual(k.p.errors, [], why);
  }
});

test("eine offene seite liest auch nichts mit der anmeldung von jemand anderem: nicht die daten zum herunterladen, keine datei, und kein neuer link geht an dessen adresse", async () => {
  const all = { "GET /api/me/export": () => [200, { account: "anna" }] }, file = { id: 7, name: "cv.pdf", label: "CV", size: 2048, type: "application/pdf", public: false, created: own.created }, download = (p) => p.withText(/^Download my data$/)[0].click();
  for (const [why, k, act] of [["alle Daten, auf /me", await account(all), download], ["alle Daten, auf /contribute/status", await status(all), download],
    ["eine eigene Datei", await account({ "GET /api/files/3/7/cv.pdf": () => [200, "Inhalt"] }, { clock: true, reads: { "GET /api/me/files": () => [200, { ok: true, items: [file], used: 1, quota: 1, max_file: 1 }] } }), (p) => p.all((n) => n.tag === "a" && String(n.href).startsWith("/api/files/3/7/"))[0].click()]]) {
    k.other(); act(k.p); await k.p.settle(); assert.deepEqual([k.sent.map((x) => x[1]), k.foreign(), k.saved.length], [[null], [], 0], why); assert.match(k.p.text(), ENDED, why);
    k.again(); act(k.p); await k.p.settle(); assert.deepEqual([k.sent.map((x) => x[1]), k.foreign(), k.saved.length], [[null, "neu"], [], 1], why); assert.deepEqual(k.p.errors, [], why);
  }
  const k = await status({ "DELETE /api/me": () => [409, { error: "…", fresh_required: true }], "GET /api/me": () => [200, ME], "POST /api/verify/request": () => [202, { ok: true }] });
  button(k.p, /^Erase my data$/).click(); await k.p.settle(); const link = button(k.p, /^Send me a fresh link$/);
  k.other(); link.click(); await k.p.settle(); assert.deepEqual([k.sent, k.foreign(), link.textContent], [[["DELETE /api/me", "anna"], ["GET /api/me", null]], [], "Sign in first"]); assert.doesNotMatch(k.p.text(), /bruno/i);
});

test("abmelden gilt dem gerät: «Sign out on this device» beendet die anmeldung, die jetzt da ist, auch die von jemand anderem", async () => {
  const k = await account({ "DELETE /api/me/token": ok }); k.other(); button(k.p, /^Sign out on this device$/).click(); await k.p.settle();
  assert.deepEqual([k.sent, k.stored()], [[["DELETE /api/me/token", "bruno"]], null]); assert.match(k.p.text(), /Signed out on this device\./); assert.deepEqual(k.p.errors, []);
});

test("kommt die antwort über das eigene konto erst, wenn in einem zweiten tab schon jemand anderes angemeldet ist, bleibt dessen anmeldung, wie sie ist", async () => {
  for (const [answer, text] of [[[200, ME], /anna@example\.org/], [[401, { error: "no actor" }], /Your sign-in on this device has expired\. Ask for a new link\./]]) {
    let go; const k = await account({ "POST /api/me/journal": ok }, { reads: { "GET /api/me": () => new Promise((done) => { go = done; }) } });
    k.other(); go(answer); await k.p.settle(); assert.deepEqual([k.stored(), k.p.window.I18N.heardOf], [sign("bruno", 4, "Bruno"), []], String(answer[0])); assert.match(k.p.text(), text); assert.doesNotMatch(k.p.text(), /bruno/i);
    assert.deepEqual(k.p.calls.filter((r) => who(r)).map(who), ["anna"], "nach dem zweiten Anmelden fragt die Seite nichts mehr mit einer Anmeldung");
    if (answer[0] === 200) { const f = named(k.p, /^New entry/); k.p.type(f, T); f.closest("form").fire("submit"); await k.p.settle(); assert.deepEqual(k.sent, [["POST /api/me/journal", null]]); }
  }
  // Gespeichert ist noch im eigenen Konto; der Name daraus kommt nicht in die Anmeldung der anderen Person.
  let go; const k = await account({ "PATCH /api/me": () => new Promise((done) => { go = done; }) }); const about = k.p.document.getElementById("me-pane-profile").querySelectorAll("textarea")[0]; k.p.type(about, T); about.closest("form").fire("submit"); await k.p.settle();
  k.other(); go([200, { ok: true }]); await k.p.settle(); assert.deepEqual([k.sent, k.stored(), k.foreign()], [[["PATCH /api/me", "anna"]], sign("bruno", 4, "Bruno"), []]);
  // Dasselbe nach dem Löschen (der Dienst ist ersetzt, gelöscht wird nichts): mit dem Konto geht nur die eigene Anmeldung aus dem Browser.
  for (const switched of [true, false]) {
    let go; const k = await status({ "DELETE /api/me": () => new Promise((done) => { go = done; }) }); button(k.p, /^Erase my data$/).click(); await k.p.settle(); assert.ok(go, "die Anfrage ging nicht hinaus: " + JSON.stringify(k.sent));
    if (switched) k.other(); go([200, { ok: true, kept: 0, unpublished: 0, deleted: 1 }]); await k.p.settle(); assert.match(k.p.text(), /Your account is erased\./); assert.equal((k.stored() || {}).token, switched ? "bruno" : undefined); assert.deepEqual([k.sent, k.foreign(), k.p.errors], [[["DELETE /api/me", "anna"]], [], []]);
  }
  // Eine späte Absage: weggenommen wird auf jeder Seite nur die eigene Anmeldung, nicht die, die inzwischen da ist.
  for (const [script, host, path, call, standing] of [["assets/me.js", "me", "/me", "GET /api/me"], ["assets/status.js", "status", "/contribute/status", "GET /api/contributions"], ["assets/module.js", "mymods", "/me/modules", "GET /api/me/modules"], ["assets/review.js", "review", "/review", "GET /api/contributions", "reviewer"]])
    for (const switched of [true, false]) {
      let go; const k = await open([script], { hosts: [host], path, standing, reads: { [call]: () => new Promise((done) => { go = done; }) } });
      if (switched) k.other(); go([401, { error: "no actor" }]); await k.p.settle(); assert.equal((k.stored() || {}).token, switched ? "bruno" : undefined, path); assert.match(k.p.text(), /sign-in on this device has expired/, path); assert.deepEqual(k.p.errors, [], path);
    }
});

test("wessen anmeldung es ist, sagt die nummer, auch wenn die adresse gleich ist; ohne nummer, wie /contribute/status sie bis zum 27.12. ablegte, sagt es die adresse; wer sich dort jetzt anmeldet, hat die nummer", async () => {
  const { id, ...old } = sign("anna", 3, "Anna"), k = await status({ "PATCH /api/contributions/7": ok }, { search: "?id=7", stored: old }), press = async () => { button(k.p, /^Withdraw$/).click(); await k.p.settle(); };
  assert.equal(id, 3); await press(); k.other(); await press(); k.again(); await press(); assert.deepEqual(k.sent.map((x) => x[1]), ["anna", null, "neu"]);
  // Gelöscht und mit derselben Adresse neu angelegt ist ein anderes Konto.
  const n = await status({ "PATCH /api/contributions/7": ok }, { search: "?id=7" }); n.p.storage[TOKEN] = JSON.stringify(sign("neues", 9, "Anna")); button(n.p, /^Withdraw$/).click(); await n.p.settle(); assert.deepEqual(n.sent, [["PATCH /api/contributions/7", null]]);
  const v = await status({}, { search: "?verify=abc", stored: sign("bruno", 4, "Bruno"), reads: { "GET /api/verify": () => [200, { ok: true, token: "neu", expires: LATER, actor: { id: 3, email: "anna@example.org", name: "Anna", standing: "contributor" } }] } });
  assert.equal(v.stored().id, 3); assert.deepEqual(v.p.calls.filter((r) => r.path === "/api/contributions").map(who), ["neu"], "die Liste danach gehört dem, der den Link geöffnet hat");
});
