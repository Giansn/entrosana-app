// other-account.test.mjs — eine offene Seite bleibt bei dem Konto, für das sie gezeichnet ist (2026-12-28).
// Jede Seite liest die Anmeldung erst beim Senden. Meldete sich in einem zweiten Tab jemand anderes an, ging darum alles, was die erste Seite noch schickte, in dessen
// Konto: der Eintrag im Journal, das Profil, die Links, und auf /contribute/status auch «Erase my data». Dort löschte der Knopf das Konto der anderen Person, und deren
// Anmeldung war frisch genug dafür. Jetzt geht eine solche Anfrage ohne Anmeldung hinaus; der Dienst lehnt sie ab, und die Seite sagt, dass ein anderes Konto angemeldet
// ist und als wer man sich wieder anmeldet. Wer das tut, macht mit demselben Knopf weiter. Gelöscht wird hier nichts: der Dienst ist ersetzt, geprüft wird, was
// die Seite schickt. Was der Dienst selbst verlangt, steht in erase-account.test.mjs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { page } from "./page-stand-in.mjs";
import { formFromPage } from "./services-form.mjs";
import { readFileSync } from "node:fs";

const TOKEN = "entrosana-app:token", LATER = new Date(Date.now() + 30 * 86400e3).toISOString(), T = "Lange geschrieben.";
const sign = (token, id, name, more = {}) => ({ token, expires: LATER, id, name, email: name.toLowerCase() + "@example.org", standing: "contributor", ui_lang: "en", ...more });
const ENDED = /[Yy]our sign-in on this device has ended; (sign in again in a second tab, then try again here|open your account page and sign in again)\./;
const OTHER = /[Tt]his browser is now signed in with another account; in a second tab, sign out and sign in as anna@example\.org, then try again here\./;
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
// Der Satz nennt eine Adresse, und die kann lang sein. Umbrechen darf sie nur, wo app.css es erlaubt: in einem p.note, in der Zeile neben einem Knopf (page-style.test.mjs)
// und in den Zeilen eines Vorschlags (.status__row).
const breaks = (n) => (n.tag === "p" && /(^| )note( |$)/.test(n.className)) || (/(^| )fine( |$)/.test(n.className) && /(^| )actions( |$)/.test(n.parentNode.className)) || !!n.closest(".status__row");
const button = (p, re) => { const b = p.withText(re, "button")[0]; assert.ok(b, "kein Knopf " + re + " in: " + p.text().slice(0, 300)); return b; };

const account = (answer, { reads = {}, ...more } = {}) => open(["assets/app.js", "assets/portfolio.js", "assets/me.js"], { hosts: ["me"], path: "/me", answer, ...more, reads: {
  "GET /api/me": (r) => (who(r) ? [200, who(r) === "bruno" ? { ...ME, id: 4, name: "Bruno", email: "bruno@example.org", public_page: true } : ME] : [401, { error: "no actor" }]),
  "GET /api/me/services": () => [200, none], "GET /api/me/journal": () => [200, none], "GET /api/me/files": () => [200, { ...none, used: 0, quota: 1, max_file: 1 }], "GET /api/contributions": () => [200, none], "GET /api/me/invites": () => [200, none],
  "GET /api/me/devices": () => [200, none], "GET /api/me/modules": () => [200, none], "GET /api/me/portfolio": () => [200, { ok: true, kind: "person", portfolio_url: "", sections: [], links: [], works: [] }], ...reads } });
const pageSwitch = (p, on) => { const label = p.withText(/^Show my public page$/, "span")[0]; assert.ok(label, "kein Schalter"); const box = label.parentNode.querySelector("input"); box.checked = on; box.fire("change"); };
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
    "überall abmelden, auch hier": { call: "DELETE /api/me/devices", fine: () => [200, { ok: true, removed: 2 }], open: account, act: (p) => button(p, /^Sign out everywhere$/).click() },
    "die öffentliche Seite": { call: "PATCH /api/me", open: account, act: (p) => pageSwitch(p, true) },
    "das Bild entfernen": { call: "DELETE /api/me/avatar", open: (a) => account(a, { reads: { "GET /api/me": (r) => (who(r) ? [200, { ...ME, avatar: "k1" }] : [401, { error: "no actor" }]) } }), act: (p) => button(p, /^Remove picture$/).click() },
    "eine Datei": { call: "PUT /api/me/files", fine: () => [201, { ok: true, item: { id: 9, name: "cv.pdf", label: T, size: 10, public: false, created: own.created } }], open: account,
      type: (p) => { const i = p.all((n) => n.type === "file" && /\.pdf/.test(n.accept || ""))[0]; i.files = [{ name: "cv.pdf", size: 10 }]; i.fire("change"); return named(p, /^Title on your page/); }, act: (p, f) => f.closest("form").onsubmit({ preventDefault() {} }) },
    "ein eigenes Modul": { call: "PATCH /api/me/modules/water", fine: () => [200, { ok: true, item: mod }], open: modules, type: (p) => p.all((n) => n.tag === "textarea")[1], act: (p) => button(p, /^Save$/).click() },
    "jemanden zum Modul": { call: "POST /api/me/modules/water/contributors", fine: () => [200, { ok: true, item: mod }], open: modules, act: (p) => { p.all((n) => n.type === "email")[0].value = "dora@example.org"; button(p, /^Add contributor$/).click(); } },
    "eine Bewerbung entscheiden": { call: "PATCH /api/applications/1", open: (a) => open(["assets/review.js"], { hosts: ["review"], path: "/review", search: "?tab=applications", standing: "reviewer", answer: a, reads: { "GET /api/applications": () => [200, { items: [{ id: 1, actor_name: "Dora", actor_email: "dora@example.org", text: "…", created: own.created, decided: null }] }] } }), type: (p) => p.all((n) => n.tag === "textarea")[0], act: (p) => button(p, /^approve$/).click() },
    "ein Dienst": { call: "POST /api/me/services", fine: () => [200, { ok: true, item: { id: 9, name: "Dienst", kind: "webhook", state: "wait", status: "…", group: "Public", place: "via tunnel", interval: 60 } }], open: (a) => open(["assets/services-ui.js"], { hosts: ["svc-ui"], path: "/services", prepare: formFromPage, answer: a, reads: { "GET /api/me/services": () => [200, { ...none, ...LISTS }] } }),
      act: (p) => { const d = p.body.querySelector("#svc-add"); if (!d.open) button(p, /^\+ Add a service$/).click(); d.querySelector("#svc-name").value = "Dienst"; d.querySelector("[data-act='svc-save']").click(); } },
  };
  for (const [why, c] of Object.entries(cases)) {
    const k = await c.open({ [c.call]: c.fine || ok }), f = c.type ? c.type(k.p) : null; if (c.type) { assert.ok(f, why + ": kein Feld"); k.p.type(f, T); }
    k.other(); c.act(k.p, f); await k.p.settle();
    assert.deepEqual([k.sent, k.foreign()], [[[c.call, null]], []], why + ": die Seite gehört Anna"); assert.match(k.p.text(), OTHER, why + ": die Seite sagt nicht, warum"); assert.doesNotMatch(k.p.text(), ENDED, why);
    const at = k.p.all((n) => OTHER.test(n.textContent)).filter((n, i, all) => !all.some((m) => m !== n && n.contains(m))); assert.ok(at.length && at.every(breaks), why + ": eine lange Adresse schiebt hier die Seite seitwärts: " + at.map((n) => n.tag + "." + n.className));
    assert.equal((k.stored() || {}).token, "bruno", why + ": die Anmeldung im zweiten Tab bleibt");
    if (f) assert.deepEqual([f.isConnected, f.value], [true, T], why + ": der Text bleibt");
    k.again(); c.act(k.p, f); await k.p.settle(); assert.deepEqual([k.sent.at(-1), k.foreign()], [[c.call, "neu"], []], why + ": wieder als Anna angemeldet"); if (c.done) assert.match(k.p.text(), c.done, why);
    if (c.body) assert.deepEqual(k.p.calls.filter((r) => r.method + " " + r.path === c.call).map((r) => r.body), [c.body, c.body], why + ": beide Anfragen nennen das Konto der Seite"); assert.deepEqual(k.p.errors, [], why);
  }
});

test("eine offene seite liest auch nichts mit der anmeldung von jemand anderem: nicht die daten zum herunterladen, keine datei, und kein neuer link geht an dessen adresse", async () => {
  const all = { "GET /api/me/export": () => [200, { account: "anna" }] }, file = { id: 7, name: "cv.pdf", label: "CV", size: 2048, type: "application/pdf", public: false, created: own.created }, download = (p) => p.withText(/^Download my data$/)[0].click();
  for (const [why, k, act] of [["alle Daten, auf /me", await account(all), download], ["alle Daten, auf /contribute/status", await status(all), download],
    ["eine eigene Datei", await account({ "GET /api/files/3/7/cv.pdf": () => [200, "Inhalt"] }, { clock: true, reads: { "GET /api/me/files": () => [200, { ok: true, items: [file], used: 1, quota: 1, max_file: 1 }] } }), (p) => p.all((n) => n.tag === "a" && String(n.href).startsWith("/api/files/3/7/"))[0].click()]]) {
    k.other(); act(k.p); await k.p.settle(); assert.deepEqual([k.sent.map((x) => x[1]), k.foreign(), k.saved.length], [[null], [], 0], why); assert.match(k.p.text(), OTHER, why);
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
  // Und nach «Sign out everywhere»: mit den Anmeldungen des Kontos geht nicht die eines anderen aus dem Browser.
  for (const switched of [true, false]) {
    let go; const k = await account({ "DELETE /api/me/devices": () => new Promise((done) => { go = done; }) }); button(k.p, /^Sign out everywhere$/).click(); await k.p.settle();
    if (switched) k.other(); go([200, { ok: true, removed: 2 }]); await k.p.settle(); assert.deepEqual([(k.stored() || {}).token, k.p.window.location.href, k.p.errors], [switched ? "bruno" : undefined, "/me", []]);
  }
  // Eine späte Absage: weggenommen wird auf jeder Seite nur die Anmeldung, mit der sie gefragt hat, nicht die, die inzwischen da ist.
  for (const [script, host, path, call, standing] of [["assets/me.js", "me", "/me", "GET /api/me"], ["assets/status.js", "status", "/contribute/status", "GET /api/contributions"], ["assets/module.js", "mymods", "/me/modules", "GET /api/me/modules"], ["assets/review.js", "review", "/review", "GET /api/contributions", "reviewer"]])
    for (const [then, left] of [["other", "bruno"], ["again", "neu"], [null, undefined]]) {   // again: dieselbe Person hat sich inzwischen neu angemeldet
      let go; const k = await open([script], { hosts: [host], path, standing, reads: { [call]: () => new Promise((done) => { go = done; }) } });
      if (then) k[then](); go([401, { error: "no actor" }]); await k.p.settle(); assert.equal((k.stored() || {}).token, left, path); assert.match(k.p.text(), /sign-in on this device has expired/, path); assert.deepEqual(k.p.errors, [], path);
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

test("womit sich /me das konto merkt, sind nummer und adresse: eine neue anmeldung ohne nummer gilt nach der adresse, eine mit fremder nummer nicht", async () => {
  const m = await account({ "POST /api/me/journal": () => [201, { ok: true, item: { id: 1, text: T, public: false, created: own.created } }] });
  const save = async (x) => { m.p.storage[TOKEN] = JSON.stringify(x); const f = named(m.p, /^New entry/); m.p.type(f, T); f.closest("form").fire("submit"); await m.p.settle(); return m.sent.at(-1)[1]; }, { id, ...bare } = sign("ohne", 3, "Anna"); assert.equal(id, 3);
  assert.deepEqual([await save(bare), await save(sign("neues", 9, "Anna")), await save(sign("umbenannt", 3, "Andere"))], ["ohne", null, "umbenannt"]);
});

test("die frage vor dem löschen nennt das konto der seite, auch wenn inzwischen jemand anderes angemeldet ist", async () => {
  const asks = [], k = await status({ "DELETE /api/me": ok }, { globals: { confirm: (q) => { asks.push(q); return false; } } }), press = async () => { button(k.p, /^Erase my data$/).click(); await k.p.settle(); };
  await press(); k.other(); await press(); assert.equal(asks.length, 2); for (const q of asks) assert.match(q, /^anna@example\.org\n\n/); assert.deepEqual(k.sent, []);
});

test("wer die seite verlässt, während die öffentliche seite noch gespeichert wird, schickt die letzte wahl nicht mit der anmeldung von jemand anderem", async () => {
  for (const [then, by] of [["other", null], ["again", "neu"]]) {
    const k = await account({ "PATCH /api/me": () => new Promise(() => {}) }, { clock: true }); for (const on of [true, false]) { pageSwitch(k.p, on); await k.p.settle(); }
    k[then](); k.p.fireWindow("pagehide"); await k.p.settle(); assert.deepEqual([k.sent, k.foreign(), k.p.calls.at(-1).keepalive, k.p.calls.at(-1).body], [[["PATCH /api/me", "anna"], ["PATCH /api/me", by]], [], true, { public_page: false }], then);
  }
});

test("ein neues oder entferntes bild kommt nur in die eigene anmeldung, auch wenn die antwort erst nach dem wechsel da ist", async () => {
  const image = { FileReader: class { readAsDataURL() { this.result = "data:image/png;base64,AA=="; this.onload(); } }, Image: class { set src(v) { this.width = this.height = 10; this.onload(); } } };
  for (const [call, avatar, act] of [["POST /api/me/avatar", "k9", (p) => { const i = p.all((n) => n.type === "file" && n.accept === "image/*")[0]; i.files = [{ type: "image/png", name: "a.png" }]; i.fire("change"); }], ["DELETE /api/me/avatar", null, (p) => button(p, /^Remove picture$/).click()]])
    for (const switched of [true, false]) {
      let go, kept = "k1"; const k = await account({ [call]: () => new Promise((done) => { go = done; }) }, { globals: image, stored: sign("anna", 3, "Anna", { avatar: "k1" }), reads: { "GET /api/me": (r) => (who(r) ? [200, { ...ME, avatar: kept }] : [401, { error: "no actor" }]) } });
      const make = k.p.document.createElement; k.p.document.createElement = (tag) => { const n = make.call(k.p.document, tag); if (tag === "canvas") { n.getContext = () => ({ fillRect() {}, drawImage() {} }); n.toDataURL = () => "data:image/jpeg;base64,AA=="; } return n; };
      act(k.p); await k.p.settle(); assert.ok(go, call + ": die Anfrage ging nicht hinaus"); const bruno = sign("bruno", 4, "Bruno", { avatar: "b1" }); if (switched) k.p.storage[TOKEN] = JSON.stringify(bruno);
      kept = avatar; go([200, { ok: true, avatar }]); await k.p.settle(); if (switched) assert.deepEqual(k.stored(), bruno, call); else assert.deepEqual([k.stored().token, k.stored().avatar], ["anna", avatar], call);
      assert.deepEqual([k.sent, k.foreign(), k.p.errors], [[[call, "anna"]], [], []], call);
    }
  // Eine Absage und ein Dienst, der nicht antwortet, stehen beim Knopf. Bis zum 28.12. geschah nach «Remove picture» dann nichts, ohne ein Wort.
  for (const [answer, says] of [[[429, { error: "too many changes this hour" }], /^Not saved: too many changes this hour\.$/], [null, /^The platform's server is not reachable right now\.$/]]) {
    const k = await account({ "DELETE /api/me/avatar": () => answer || Promise.reject(new Error("offline")) }, { reads: { "GET /api/me": () => [200, { ...ME, avatar: "k1" }] } }); button(k.p, /^Remove picture$/).click(); await k.p.settle();
    assert.equal(k.p.withText(says, "p").length, 1, String(says)); assert.ok(button(k.p, /^Remove picture$/)); assert.deepEqual(k.p.errors, []);
  }
});

test("«Save profile» ohne eine änderung: lässt sich die seite nicht neu lesen, bleibt sie mit dem angefangenen eintrag stehen und sagt, warum", async () => {
  const DOWN = /The platform's server is not reachable right now\./, FORM = /Sign in or create an account/, dead = () => [401, { error: "no actor" }], silent = () => Promise.reject(new Error("offline")), restart = () => [502, {}];
  for (const [why, answer, switched, says, whenEmpty] of [["ein anderes Konto", null, true, OTHER, OTHER], ["die eigene Anmeldung ist zu Ende", dead, false, ENDED, FORM], ["keine Verbindung", silent, false, DOWN, DOWN], ["der Dienst startet neu", restart, false, DOWN, DOWN]])
    for (const typed of [true, false]) {
      let now = null; const k = await account({}, { reads: { "GET /api/me": (r) => (now ? now(r) : who(r) ? [200, ME] : dead()) } }), entry = () => named(k.p, /^New entry/), first = entry(), save = async () => { button(k.p, /^Save profile$/).closest("form").fire("submit"); await k.p.settle(); };
      if (typed) k.p.type(first, T); now = answer; if (switched) k.other(); await save(); const label = why + (typed ? ", mit Text" : ", ohne Text");
      assert.match(k.p.text(), typed ? says : whenEmpty, label); assert.deepEqual([k.foreign(), k.p.errors], [[], []], label);
      if (!typed && whenEmpty === FORM) { assert.equal(k.stored(), null, label); continue; }   // nichts zu verlieren: wie bisher das Formular zum Anmelden, und die Anmeldung ist weg
      assert.doesNotMatch(k.p.text(), FORM, label); assert.deepEqual([first.isConnected, first.value], [true, typed ? T : ""], label); assert.equal((k.stored() || {}).token, switched ? "bruno" : "anna", label);
      now = null; k.again(); await save(); assert.doesNotMatch(k.p.text(), says, label); assert.equal(entry().value, typed ? T : "", label + ": nach der eigenen Anmeldung geht derselbe Knopf, und der Text ist noch da");
    }
});

test("ist etwas gespeichert und lässt sich die seite danach nicht neu lesen, bleibt der angefangene eintrag stehen, und sie sagt es an der stelle des knopfs", async () => {
  const image = { FileReader: class { readAsDataURL() { this.result = "data:image/png;base64,AA=="; this.onload(); } }, Image: class { set src(v) { this.width = this.height = 10; this.onload(); } } }, about = (p) => p.document.getElementById("me-pane-profile").querySelectorAll("textarea")[0];
  const cases = {
    "das Profil": { call: "PATCH /api/me", done: "Saved.", act: (p) => { p.type(about(p), "Neu."); about(p).closest("form").fire("submit"); }, near: (p) => about(p).closest("form") },
    "das Bild entfernen": { call: "DELETE /api/me/avatar", done: "Saved.", act: (p) => button(p, /^Remove picture$/).click(), near: (p) => button(p, /^Remove picture$/).parentNode.parentNode },
    "ein neues Bild": { call: "POST /api/me/avatar", done: "Saved.", act: (p) => { const i = p.all((n) => n.type === "file" && n.accept === "image/*")[0]; i.files = [{ type: "image/png", name: "a.png" }]; i.fire("change"); }, near: (p) => button(p, /^Remove picture$/).parentNode.parentNode },
    "die Bewerbung": { call: "POST /api/me/apply", done: "Your application has reached the team.", fine: () => [202, { ok: true }], act: (p) => { const f = p.all((n) => n.tag === "textarea" && /Where you work/.test(n.placeholder || ""))[0]; p.type(f, "Ich arbeite an einer Primarschule und möchte unsere Waldtage für andere beschreiben, mit Ablauf, Material und dem, was schiefging."); f.closest("form").fire("submit"); }, near: (p) => p.all((n) => n.tag === "textarea" && /Where you work/.test(n.placeholder || ""))[0].closest("form") },
  };
  for (const [why, c] of Object.entries(cases))
    for (const [answer, says] of [[() => Promise.reject(new Error("offline")), /The platform's server is not reachable right now\./], [() => [401, { error: "no actor" }], ENDED]]) {
      let over = false; const k = await account({ [c.call]: (r) => { over = true; return (c.fine || (() => [200, { ok: true, avatar: "k2" }]))(r); } }, { globals: image, standing: "collector", reads: { "GET /api/me": () => (over ? answer() : [200, { ...ME, standing: "collector", avatar: "k1" }]) } });
      const make = k.p.document.createElement; k.p.document.createElement = (tag) => { const n = make.call(k.p.document, tag); if (tag === "canvas") { n.getContext = () => ({ fillRect() {}, drawImage() {} }); n.toDataURL = () => "data:image/jpeg;base64,AA=="; } return n; };
      const entry = named(k.p, /^New entry/); k.p.type(entry, T); const place = c.near(k.p); c.act(k.p); await k.p.settle();
      assert.deepEqual([k.sent, entry.isConnected, entry.value, k.p.errors], [[[c.call, "anna"]], true, T, []], why); assert.match(place.textContent, says, why); assert.doesNotMatch(k.p.text(), /Saving…|Uploading…|Sending…|Not reachable|Sign in or create an account/, why);
      // Zuerst, dass es gelungen ist: sonst hielt man die Bewerbung für nicht geschickt und schrieb sie noch einmal (zehnter Leser).
      const said = place.textContent.search(says), done = place.textContent.indexOf(c.done); assert.ok(done >= 0 && done < said, why + ": " + place.textContent.slice(0, 300));
    }
});

test("ist das profil gespeichert und lässt sich die seite danach nicht neu lesen, zählt für die felder, was der dienst jetzt hat: der alte text, wieder hingeschrieben, geht hinaus", async () => {
  const about = (p) => p.document.getElementById("me-pane-profile").querySelectorAll("textarea")[0], was = { ...ME, profile: { ...ME.profile, about: "Alter Text." } };
  let over = false; const sent = [], k = await account({ "PATCH /api/me": (r) => { sent.push(r.body); over = true; return [200, { ok: true }]; } }, { reads: { "GET /api/me": () => (over ? Promise.reject(new Error("offline")) : [200, was]) } });
  const f = about(k.p), save = async () => { f.closest("form").fire("submit"); await k.p.settle(); }, asked = () => { let held = false; k.p.fireWindow("beforeunload", { preventDefault: () => { held = true; } }); return held; };
  assert.equal(f.value, "Alter Text."); k.p.type(f, "Neu."); assert.equal(asked(), true); await save(); assert.match(k.p.text(), /Saved\. The platform's server is not reachable right now\./); assert.deepEqual([sent.map((b) => b.about), f.value, asked()], [["Neu."], "Neu.", false], "gespeichert: beim Verlassen fragt niemand");
  k.p.type(f, "Alter Text."); assert.equal(asked(), true, "das ist jetzt eine Änderung"); await save(); assert.deepEqual(sent.map((b) => b.about), ["Neu.", "Alter Text."]);
});

test("ist niemand angemeldet, nennt keine seite ein anderes konto", () => {
  const src = readFileSync(new URL("../../assets/i18n.js", import.meta.url), "utf8"), of = (name) => { const a = src.indexOf("  function " + name + "("); return src.slice(a, src.indexOf("\n  }\n", a) + 5); };
  const other = new Function("t", src.slice(src.indexOf("  function sameAccount("), src.indexOf("\n", src.indexOf("  function sameAccount("))) + "\n" + of("otherAccount") + "\nreturn otherAccount;")((_k, en, v) => en.replace("{email}", v.email));
  const anna = { token: "a", id: 3, email: "anna@example.org" }; for (const now of [null, undefined, anna, { token: "neu", id: 3, email: "anna@example.org" }]) assert.equal(other(now, anna), "", JSON.stringify(now));
  assert.equal(other(anna, null), ""); assert.match(other({ token: "b", id: 4, email: "bruno@example.org" }, anna), /sign in as anna@example\.org/);
});
