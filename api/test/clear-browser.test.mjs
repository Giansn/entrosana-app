// clear-browser.test.mjs — «Sign out and clear this browser» auf /me (T24, 2026-12-27).
// Projekte und Spur bleiben nach dem Abmelden in diesem Browser liegen; auf einem Schulrechner sah sie die nächste Person, und viele können
// die Daten einer Seite dort nicht selbst löschen. Der Knopf fragt einmal, leert den Speicher und meldet das Gerät ab. Gelöscht heisst hier auch:
// nichts, was noch offen ist, schreibt es zurück. Vor dieser Fassung tat das jeder andere Reiter mit seinem nächsten Schritt (gefunden von COM).
// Die Skripte der Seite laufen ganz, im Seitenersatz (page-stand-in.mjs), zwei Seiten im selben Browser wie zwei Reiter.
// 2026-12-28, nach dem zweiten Blick: «Zurück» zeigte nach dem Leeren wieder Name, Adresse und Getipptes; das Konto stand bis zu zehn Sekunden da oder kam mit
// einer späten Antwort wieder; abgemeldet wurde, ohne nach Getipptem zu fragen; und ein Reiter, der ein Abmelden und Anmelden im anderen überstand, legte keine
// Zeile mehr ab. Wie echte Browser sich mit «Zurück» verhalten, prüft launch/pruefung-release/zurueck-taste.cjs vor einer Auslieferung; was Firefox in einem wieder
// geöffneten Reiter von sich aus einträgt, prüfen dort tab-wieder.cjs (ohne Konto), reiter-felder.cjs (jede Stelle, an der jemand tippt) und leeren-selbst.cjs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { page, sameBrowser, sealing } from "./page-stand-in.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", ".."), read = (...p) => readFileSync(join(ROOT, ...p), "utf8");
const TOKEN = "entrosana-app:token", TRAIL = "entrosana-app:v1", BOARD = "entrosana-todo-demo:v3", LATER = new Date(Date.now() + 30 * 86400e3).toISOString();
const ASK = "This deletes all projects and the record trail in this browser for good, including those of other people who used it. They are kept nowhere else. You can export the record trail first, but not the projects. Anything typed and not yet saved is lost too, here and in other open tabs of the platform.";
const STAYS = "Only the time of the clearing stays, so that «Back» shows nothing from before. ";
const DONE = "Signed out, and everything entrosana.app kept in this browser is deleted. " + STAYS + "Other devices stay signed in.";
const WAIT = "Everything entrosana.app kept in this browser is deleted. Signing this device out…";
const LOSES = "What you typed on this page is not saved yet. If you sign out now, it is lost. Sign out all the same?";
const UNSURE = "Everything entrosana.app kept in this browser is deleted. " + STAYS + "The server did not confirm the sign-out: this device may still be listed under «Devices and sign-out». If it is, you can sign it out there the next time you sign in.";
const none = { ok: true, items: [] }, SEEDS = { "hub/001": { title: "One", steps: [{ t: "First", n: "why" }, { t: "Second", n: "" }] }, "hub/002": { title: "Two", steps: [{ t: "Only", n: "" }] } };
const hash = (s) => createHash("sha256").update(s).digest("hex");
// Eine Spur, wie app.js sie schreibt: jede Zeile an die vorige gesiegelt.
function trail(...texts) {
  let prev = ""; return texts.map((text, i) => { const r = { t: `2026-12-2${i}T09:00:00.000Z`, kind: "done", text, project: null }; r.h = prev = hash(prev + "|" + [r.t, r.kind, "", text].join("|")); return r; });
}
const filled = () => ({ [TOKEN]: JSON.stringify({ token: "tok", expires: LATER, id: 3, standing: "collector", name: "Anna Meier" }),
  [TRAIL]: JSON.stringify({ created: "2026-12-20T09:00:00.000Z", projects: { "hub/001": { id: "hub/001", title: "One", steps: [] } }, records: trail("old one", "old two", "old three") }),
  [BOARD]: JSON.stringify({ projects: { x: { name: "Class trip", tasks: [{ id: "x1", content: "Book the bus" }] } } }),
  "entrosana-theme": "light", "entrosana-services:v1": JSON.stringify({ items: [{ name: "Old service" }] }), "entrosana-from-next-year:v1": "{}" });
const globals = (more = {}) => ({ crypto: sealing().crypto, TextEncoder, __seeds: SEEDS, ...more });
const tab = (browser, path = "/contribute", crypto = sealing().crypto) => page({ script: ["assets/theme.js", "assets/app.js"], path, browser, globals: globals({ crypto }) });
const texts = (browser) => (JSON.parse(browser.storage[TRAIL] || "{}").records || []).map((r) => r.text);
// Nach dem Leeren liegt genau eines da: seine Zeit, und sonst nichts.
const MARK = "entrosana-cleared", emptied = (browser, why) => { assert.deepEqual(Object.keys(browser.storage), [MARK], why); assert.match(browser.storage[MARK], /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/); };

// /me, wie die Seite es lädt; signOut ist die Antwort des Dienstes auf DELETE /api/me/token, asks sammelt die Fragen, yes die Antwort darauf (auch als Funktion).
// api: weitere oder andere Antworten; ME, was der Dienst über das Konto sagt. saved: was als Datei beim Browser ankam. bar: der Knopf «Sign out» in der Leiste oben.
const ME = { id: 3, kind: "email", email: "anna@example.org", name: "Anna Meier", created: "2026-12-01T10:00:00.000Z", roles: [], standing: "collector", slug: "anna_meier", ui_lang: null, public_page: false,
  profile: { org: "", role: "", about: "", bio: "", place: "", contact: "", website: "", langs: [] }, avatar: null, application: null };
async function account({ browser = sameBrowser(filled()), signOut = () => [200, { ok: true, revoked: true }], yes = true, clock = false, standing = "collector", api = {}, search = "" } = {}) {
  const asks = [], saved = [], URL_ = class extends URL { static createObjectURL(b) { saved.push(b.parts.join("")); return "blob:probe"; } static revokeObjectURL() {} };
  const top = (body, make) => { const bar = make("div", { class: "top__acct" }), a = make("a", { class: "rail__acct" }); for (const c of ["rail__avatar", "rail__acctname", "rail__acctsub"]) a.appendChild(make("span", { class: c })); bar.appendChild(a); body.appendChild(bar); };
  const p = await page({ script: ["assets/theme.js", "assets/app.js", "assets/portfolio.js", "assets/me.js"], hosts: ["me"], prepare: top, path: "/me", search, browser, clock,
    globals: globals({ confirm: (q) => { asks.push(q); return typeof yes === "function" ? yes() : yes; }, URL: URL_, Blob: class { constructor(parts) { this.parts = parts; } } }), api: {
    "GET /api/me": () => [200, { ...ME, standing }],
    "GET /api/me/services": () => [200, none], "GET /api/me/journal": () => [200, none], "GET /api/me/files": () => [200, { ...none, used: 0, quota: 1, max_file: 1 }], "GET /api/contributions": () => [200, none],
    "GET /api/me/invites": () => [200, none], "GET /api/me/devices": () => [200, none], "GET /api/me/modules": () => [200, none], "GET /api/me/portfolio": () => [200, { sections: [], links: [], works: [] }],
    "DELETE /api/me/token": signOut, ...api } });
  assert.deepEqual(p.errors, []); assert.deepEqual(p.unanswered, []);
  const button = (t) => p.all((n) => n.tag === "button" && n.textContent === t)[0], sent = () => p.calls.filter((c) => c.method === "DELETE");
  const about = () => p.document.getElementById("me-pane-profile").querySelectorAll("textarea")[0], type = (field, text) => { field.value = text; field.fire("input"); };
  const leave = () => { let n = 0; p.fireWindow("beforeunload", { preventDefault() { n++; } }); return n; };   // fragt die Seite, wenn jemand sie verlässt?
  return { p, browser, asks, saved, sent, button, about, type, leave, bar: p.all((n) => n.className.includes("rail__authbtn"))[0], plain: button("Sign out on this device"), clear: button("Sign out and clear this browser"), said: () => p.all((n) => n.tag === "p" && /(^| )note( |$)/.test(n.className)).map((n) => [n.className, n.textContent]) };
}

test("browser leeren: der knopf steht neben «Sign out on this device», fragt einmal, und bei «nein» geschieht nichts", async () => {
  const s = await account({ yes: false }), before = JSON.stringify(s.browser.storage);
  assert.ok(!!s.clear, "der Knopf fehlt"); assert.equal(s.clear.type, "button"); assert.equal(s.plain.nextSibling === s.clear, true, "der Knopf steht nicht neben dem anderen");
  s.clear.click(); await s.p.settle();
  assert.deepEqual(s.asks, [ASK + " It also deletes 1 entry from the earlier version of «Running services» that was never moved to an account."]); assert.deepEqual(s.sent(), []); assert.equal(JSON.stringify(s.browser.storage), before); assert.ok(s.p.window.document.getElementById("me-pane-account"), "die Seite ist weg");
});

test("browser leeren: die frage nennt alte einträge der dienste, wenn es welche gibt, und zählt sie wie die seite der dienste", async () => {
  const OLD = "entrosana-services:v1", ask = async (value) => { const b = sameBrowser(filled()); if (value === null) delete b.storage[OLD]; else b.storage[OLD] = value; const s = await account({ browser: b, yes: false }); s.clear.click(); assert.deepEqual(s.p.errors, []); return s.asks[0]; };
  for (const none of [null, "null", "{}", '{"items":[]}', '{"items":[null,{"name":""}]}', "{kaputt"]) assert.equal(await ask(none), ASK, String(none));
  assert.equal(await ask(JSON.stringify({ items: [{ name: "a" }, { name: "b" }, {}] })), ASK + " It also deletes 2 entries from the earlier version of «Running services» that were never moved to an account.");
});

test("browser leeren: jeder schlüssel ist weg, das gerät ist mit seiner marke abgemeldet, und der satz darüber hat den fokus", async () => {
  const s = await account(); s.clear.click();
  emptied(s.browser, "geleert wird sofort, nicht erst nach der Antwort");
  await s.p.settle(); assert.equal(s.asks.length, 1); emptied(s.browser);
  const [req, ...more] = s.sent(); assert.deepEqual(more, []); assert.equal(req.path, "/api/me/token"); assert.equal(req.headers.Authorization, "Bearer tok"); assert.equal(req.keepalive, true, "wer die Seite gleich schliesst, bleibt sonst angemeldet");
  assert.deepEqual(s.said(), [["note note--ok", DONE]]); assert.equal(s.p.focused().textContent, DONE); assert.equal(s.p.focused().tabIndex, -1);
  assert.equal(!!s.p.document.getElementById("me-pane-account"), false, "Name und Adresse stehen noch da"); assert.deepEqual(s.p.errors, []);
  // Auch diese Seite vergisst: ein weiterer Schritt legt keine Zeile und kein altes Projekt ab.
  await s.p.window.__hub.record("done", "later"); assert.deepEqual(JSON.parse(s.browser.storage[TRAIL]), { created: null, projects: {}, records: [] });
  // Das Abmelden gilt dem Gerät: hat sich in einem zweiten Tab jemand anderes angemeldet, endet dessen Anmeldung, sonst bliebe sie beim Dienst stehen.
  const o = await account(); o.browser.storage[TOKEN] = JSON.stringify({ ...JSON.parse(o.browser.storage[TOKEN]), token: "fremd", id: 4, email: "bruno@example.org" }); o.clear.click(); await o.p.settle(); assert.deepEqual(o.sent().map((r) => r.headers.Authorization), ["Bearer fremd"]);
});

test("browser leeren: bestätigt der dienst das abmelden nicht, ist trotzdem alles weg, und die seite sagt es", async () => {
  const say = async (signOut) => { const s = await account({ signOut }); s.clear.click(); await s.p.settle(); emptied(s.browser); assert.deepEqual(s.p.errors, []); return s.said(); };
  assert.deepEqual(await say(() => [500, { error: "internal" }]), [["note note--warn", UNSURE]]); assert.deepEqual(await say(() => [429, { error: "too many" }]), [["note note--warn", UNSURE]]);
  assert.deepEqual(await say(() => Promise.reject(new TypeError("offline"))), [["note note--warn", UNSURE]]);
  // 401: die Marke gilt nicht mehr, das Gerät ist also abgemeldet.
  assert.deepEqual(await say(() => [401, { error: "no actor" }]), [["note note--ok", DONE]]);
  // Keine Antwort: nach zehn Sekunden steht der Satz da; was danach noch kommt, ändert nichts mehr.
  let answer; const s = await account({ clock: true, signOut: () => new Promise((go) => { answer = go; }) }); s.clear.click(); await s.p.advance(9900); assert.deepEqual(s.said(), [["note note--idle", WAIT]]); emptied(s.browser);
  await s.p.advance(200); assert.deepEqual(s.said(), [["note note--warn", UNSURE]]); answer([200, { ok: true }]); await s.p.settle(); assert.deepEqual(s.said(), [["note note--warn", UNSURE]]);
});

test("browser leeren: ein anderer offener reiter lädt neu, ohne nach getipptem zu fragen, und bringt nichts zurück, auch wenn er schneller ist", async () => {
  const s = await account(), other = await tab(s.browser), hub = other.window.__hub; assert.deepEqual(texts(s.browser).slice(0, 3), ["old one", "old two", "old three"]);
  s.clear.click();
  // Der andere Reiter hat die Meldung noch nicht, und jemand tut dort etwas: nichts von vorher kommt zurück, und auch dieser Schritt bleibt nicht liegen.
  hub.save(); assert.deepEqual(JSON.parse(s.browser.storage[TRAIL]).projects, {}, "die gelöschte Checkliste ist wieder da");
  await hub.record("done", "in between"); assert.deepEqual(texts(s.browser), [], "die gelöschte Spur ist wieder da, oder eine Zeile ohne Anmeldung");
  await other.settle(); assert.deepEqual(other.went(), ["/contribute?fresh=1"], "der andere Reiter zeigt weiter, was gelöscht ist"); assert.equal(other.document.documentElement.hidden, true);
  assert.deepEqual(other.errors, []);
  // Ein Reiter mit getipptem Text: vorher fragt er, nach dem Leeren nicht mehr. Dasselbe für einen Verweis unter «Links».
  const a = await account(), typed = await account({ browser: a.browser }), asks = () => { let n = 0; typed.p.fireWindow("beforeunload", { preventDefault() { n++; } }); return n; };
  const about = typed.p.document.getElementById("me-pane-profile").querySelectorAll("textarea")[0]; about.value = "half a"; about.fire("input"); assert.equal(asks(), 1, "der getippte Text zählt nicht: der Test prüft nichts");
  typed.p.all((n) => n.tag === "button" && n.textContent === "Add a link")[0].click(); const [label] = typed.p.all((n) => n.tag === "input" && n.closest(".pfo__row--link")); label.value = "Blog"; label.fire("input"); assert.equal(asks(), 2);
  a.clear.click(); await typed.p.settle(); assert.equal(asks(), 0, "die Frage nach getipptem Text hält das Neuladen auf, und der Reiter bleibt mit Namen und Profil stehen"); assert.deepEqual(typed.p.went(), ["/me?fresh=1"]);
});

test("abmelden: nach einem getippten verweis unter «Links» fragt die seite beim schliessen nicht mehr, wenn sein formular weg ist", async () => {
  for (const which of ["plain", "clear"]) {
    const s = await account(), leave = () => { let n = 0; s.p.fireWindow("beforeunload", { preventDefault() { n++; } }); return n; }; s.p.all((n) => n.tag === "button" && n.textContent === "Add a link")[0].click();
    const [label] = s.p.all((n) => n.tag === "input" && n.closest(".pfo__row--link")); label.value = "Blog"; label.fire("input"); assert.equal(leave(), 1, "der Entwurf zählt nicht: der Test prüft nichts");
    s[which].click(); await s.p.settle(); assert.equal(leave(), 0, which); assert.deepEqual(s.p.errors, []);
  }
});

test("K16: «Download .md» schreibt, was auf dem brett abgehakt ist, mit umbenanntem titel und neuen karten; ohne brett die liste, wie sie geöffnet wurde", async () => {
  const later = filled(), file = { id: "hub/001", seed: "hub/001", title: "One", opened: "2026-12-20T09:00:00.000Z", sections: [], steps: [{ id: "t0", content: "First", labels: [] }, { id: "t1", content: "Second", labels: [] }] };
  later[TRAIL] = JSON.stringify({ created: null, projects: { "hub/001": file }, records: [] }); const write = async (board) => { const b = sameBrowser({ ...later, [BOARD]: board }), p = await tab(b); const hub = p.window.__hub, md = hub.markdown(hub.state().projects["hub/001"]); assert.deepEqual(p.errors, []); return md; };
  const card = (content, section_id, checked, order) => ({ id: content, content, section_id, checked, order, priority: 1, labels: [], description: "", instructions: "" });
  const md = await write(JSON.stringify({ projects: { "hub/001": { name: "One, for my class", tasks: [card("First", "done", true, 1), card("Second", "pending", false, 0), card("My own step", "done", false, 0)] } } }));
  assert.match(md, /^# One, for my class\n/); assert.match(md, /progress: 2\/3/); assert.deepEqual(md.split("\n").filter((l) => l.startsWith("- [")), ["- [x] First", "- [ ] Second", "- [x] My own step"]);
  for (const none of ["null", "{kaputt", JSON.stringify({ projects: {} })]) { const plain = await write(none); assert.match(plain, /^# One\n/); assert.deepEqual(plain.split("\n").filter((l) => l.startsWith("- [")), ["- [ ] First", "- [ ] Second"], none); }
});

test("spur: eine zeile hängt an dem, was gespeichert ist; ein einzelner schlüssel, den ein anderer reiter schreibt, lädt nichts neu", async () => {
  const b = sameBrowser(filled()), a = await tab(b), c = await tab(b, "/tools"); a.window.localStorage.setItem("entrosana-theme", "dark"); await c.settle(); assert.equal(c.reloads(), 0);
  // Eine Checkliste, die ein Reiter öffnet, bleibt, wenn der andere danach schreibt.
  b.storage[TRAIL] = JSON.stringify({ created: null, projects: { "hub/002": { id: "hub/002", title: "Two", steps: [] } }, records: trail("from elsewhere") });
  await c.window.__hub.record("done", "next"); const now = JSON.parse(b.storage[TRAIL]); assert.deepEqual(Object.keys(now.projects), ["hub/002"]); assert.deepEqual(now.records.map((r) => r.text), ["from elsewhere", "next"]);
  let prev = ""; for (const r of now.records) { assert.equal(r.h, hash(prev + "|" + [r.t, r.kind, r.project || "", r.text].join("|"))); prev = r.h; }
});

test("browser leeren: auch eine zeile, die ein anderer reiter gerade siegelt, bringt nichts zurück; und zwei reiter im selben augenblick behalten beide zeilen", async () => {
  const s = await account(), seal = sealing(), other = await tab(s.browser, "/contribute", seal.crypto); seal.hold();
  const line = other.window.__hub.record("done", "being sealed"); await other.settle(); s.clear.click(); emptied(s.browser); seal.go(); await line; await s.p.settle();
  assert.deepEqual(texts(s.browser), [], "die Zeile, die unterwegs war, hat die alte Spur zurückgeschrieben"); assert.doesNotMatch(JSON.stringify(s.browser.storage), /old|Class trip|being sealed|hub\/001/);
  const b = sameBrowser(filled()), x = sealing(), y = sealing(), one = await tab(b, "/tools", x.crypto), two = await tab(b, "/tools", y.crypto); x.hold(); y.hold();
  const both = [one.window.__hub.record("done", "left"), two.window.__hub.record("done", "right")]; await one.settle(); x.go(); y.go(); await Promise.all(both);
  const all = JSON.parse(b.storage[TRAIL]).records; assert.deepEqual(all.map((r) => r.text).slice(-2).sort(), ["left", "right"], "eine Zeile ging verloren");
  let prev = ""; for (const r of all) { assert.equal(r.h, hash(prev + "|" + [r.t, r.kind, r.project || "", r.text].join("|")), "die Kette bricht bei «" + r.text + "»"); prev = r.h; }
});

test("spur: ohne anmeldung bleibt die gespeicherte, wie sie jetzt daliegt; ist sie gelöscht, kommt sie mit keinem schritt zurück", async () => {
  const start = filled(); delete start[TOKEN]; const b = sameBrowser(start), p = await tab(b); assert.deepEqual(texts(b), ["old one", "old two", "old three"]);
  await p.window.__hub.record("done", "only here"); assert.deepEqual(texts(b), ["old one", "old two", "old three"], "eine Zeile ohne Anmeldung ist gespeichert"); assert.equal(p.window.__hub.state().records.at(-1).text, "only here");
  delete b.storage[TRAIL]; await p.window.__hub.record("done", "again"); assert.deepEqual(texts(b), [], "die gelöschte Spur ist wieder da"); assert.deepEqual(JSON.parse(b.storage[TRAIL]).projects, {});
});

test("spur: «zurück» zeigt nicht den stand von damals, und ein voller browser verliert nichts, was diese seite weiss", async () => {
  const start = filled(); delete start[TOKEN]; const b = sameBrowser(start), p = await tab(b); assert.deepEqual(Object.keys(p.window.__hub.state().projects), ["hub/001"]);
  delete b.storage[TRAIL]; p.fireWindow("pageshow", { persisted: false }); assert.deepEqual(Object.keys(p.window.__hub.state().projects), ["hub/001"]);
  p.fireWindow("pageshow", { persisted: true }); assert.deepEqual(Object.keys(p.window.__hub.state().projects), [], "die aufbewahrte Seite zählt noch die gelöschte Checkliste"); assert.deepEqual(p.errors, []);
  // Voll: der Browser nimmt nichts an. Was diese Seite dazugelernt hat, bleibt in ihr und geht mit, sobald wieder Platz ist.
  const f = sameBrowser(filled()), q = await tab(f), put = q.window.localStorage.setItem; q.window.localStorage.setItem = () => { throw new Error("QuotaExceededError"); };
  await q.window.__hub.record("done", "no room"); assert.equal(texts(f).includes("no room"), false); q.window.localStorage.setItem = put;
  await q.window.__hub.record("done", "room again"); assert.deepEqual(texts(f).slice(-2), ["no room", "room again"]);
});

// ---------------------------------------------------------------- der zweite Blick, 2026-12-28
const T1 = "2026-12-28T00:10:00.000Z", T2 = "2026-12-28T00:20:00.000Z";

test("«zurück» nach dem leeren: eine seite von vorher lädt von vorn; eine von danach behält, was getippt ist; wer nie geleert hat, merkt nichts", async () => {
  const open = async ({ mark = T2, state = null, nav = "back_forward", search = "?module=garten", globals = {} } = {}) => {
    const p = await page({ script: "assets/theme.js", path: "/request", search, hash: "#form", store: mark ? { [MARK]: mark } : {}, state, nav, globals });
    assert.deepEqual(p.errors, []); assert.deepEqual(p.storage, mark ? { [MARK]: mark } : {}, "ein gewöhnlicher Besuch hat im Browser etwas abgelegt");
    return [p.went(), p.document.documentElement.hidden === true, p.window.__cleared === true, p.history.state];
  };
  const stays = (state) => [[], false, false, state], fresh = (state = null, n = 1) => [["/request?fresh=" + n], true, true, state];   // ohne den Teil ab «?»: er nennt, was die Person von vorher offen hatte
  for (const nav of ["back_forward", "reload"]) assert.deepEqual(await open({ nav }), fresh(), nav + ": die Seite von vorher bleibt stehen, mit allem, was der Browser wieder einfüllt");
  assert.deepEqual(await open({ nav: "navigate" }), stays({ cleared: T2 }), "ein gewöhnlicher Aufruf gilt als alt: dann lüde die Seite ohne Ende");
  for (const nav of ["back_forward", "reload"]) assert.deepEqual(await open({ nav, state: { cleared: T2 } }), stays({ cleared: T2 }), nav + ": was nach dem Leeren getippt wurde, ist weg");
  assert.deepEqual(await open({ state: { cleared: T1 } }), fresh({ cleared: T1 }), "seither wurde noch einmal geleert");
  assert.deepEqual(await open({ mark: "", state: { cleared: T1 } }), fresh({ cleared: T1 }), "seither wurden die Daten der Seite im Browser gelöscht");
  for (const nav of ["navigate", "back_forward", "reload"]) assert.deepEqual(await open({ mark: "", nav }), stays(null), nav + ": in diesem Browser wurde nie geleert");
  assert.deepEqual(await open({ nav: "navigate", state: { other: 1 } }), stays({ other: 1, cleared: T2 }), "der Vermerk hat einen anderen im selben Eintrag gelöscht");
  // Ältere Browser sagen es nur mit performance.navigation; einer, der gar nichts sagt, lädt nicht ohne Ende.
  assert.deepEqual(await open({ globals: { performance: { navigation: { type: 2 } } } }), fresh()); assert.deepEqual(await open({ globals: { performance: { navigation: { type: 0 } } } }), stays({ cleared: T2 }));
  assert.deepEqual(await open({ globals: { performance: undefined } }), stays({ cleared: T2 }));
  // Nie zweimal dieselbe Adresse: Firefox trägt Getipptes nur unter genau der ein, unter der es getippt wurde. Darum wird gezählt und nicht zwischen 1 und 2 gewechselt.
  for (const [search, n] of [["?fresh=1", 2], ["?fresh=2", 3], ["?fresh=41", 42], ["?area=x&fresh=1", 2], ["?fresh=0", 1], ["?fresh=x", 1]]) assert.deepEqual(await open({ search }), fresh(null, n), search);
});

test("von vorn geladen wird immer auf diesem rechner, auch aus einer adresse mit zwei schrägstrichen", async () => {
  // entrosana.app//anderswo.example/x beantwortet der Dienst mit 404 und einer Seite, die theme.js lädt. Aus dem Pfad allein gebaut führte «von vorn» zum Rechner anderswo.example.
  for (const path of ["//anderswo.example/x", "//anderswo.example", "///anderswo.example/", "/\\anderswo.example/x", "/me"]) for (const how of ["reload", "storage", "pageshow"]) {
    const p = await page({ script: "assets/theme.js", path, store: { [MARK]: T2 }, nav: how === "reload" ? "reload" : "navigate" }); if (how === "storage") p.fireWindow("storage", { key: null }); if (how === "pageshow") { p.storage[MARK] = T1; p.fireWindow("pageshow", { persisted: true }); }
    assert.deepEqual(p.errors, []); assert.equal(p.went().length, 1, path + " " + how); assert.ok(p.went()[0].startsWith("/") && p.went()[0].endsWith("?fresh=1"), path + " " + how + " führt zu " + p.went()[0]);
  }
});

test("firefox: text, den der browser selbst in eine neu aufgerufene seite einträgt, ist nach dem leeren einer von vorher; was jemand tippt, bleibt", async () => {
  // Wer in einem wieder geöffneten Reiter, der noch leer ist, dieselbe Adresse selbst aufruft, bekam den Text der Person von vorher (Fund des unabhängigen Blicks, 2026-12-28).
  // Nachgestellt in Firefox 162 mit einer langsamen Leitung; hier steht, wann es gilt und vor allem, wann nicht.
  const filled = async ({ mark = T2, state = null, search = "", acted = false, trusted = true, focus = false, times = 1, activation = true } = {}) => {
    const p = await page({ script: "assets/theme.js", path: "/request", search, state, store: mark ? { [MARK]: mark } : {}, globals: { navigator: { language: "en", ...(activation ? { userActivation: { hasBeenActive: acted } } : {}) } } });
    const field = p.document.createElement("input"); p.body.appendChild(field); if (focus) field.focus();
    for (let i = 0; i < times; i++) for (const fn of p.document.listeners.input) fn({ type: "input", target: field, isTrusted: trusted }); assert.deepEqual(p.errors, []); return p.went();
  };
  assert.deepEqual(await filled(), ["/request?fresh=1"], "der Text der Person von vorher bleibt stehen"); assert.deepEqual(await filled({ times: 3 }), ["/request?fresh=1"], "je Feld einmal geladen");
  for (const [why, how] of Object.entries({ "nie geleert": { mark: "" }, "die Seite ist von nach dem Leeren, es ist der eigene Text": { state: { cleared: T2 } }, "schon von vorn geladen, sonst lüde sie ohne Ende": { search: "?fresh=1" },
    "jemand hat schon etwas getan, auch wer sich die Felder vom Browser füllen lässt": { acted: true }, "jemand ist in diesem Feld, etwa mit einem Diktat": { focus: true }, "ein Skript der Seite war es": { trusted: false }, "der Browser sagt es nicht": { activation: false } }))
    assert.deepEqual(await filled(how), [], why);
});

test("firefox: eine von vorn geladene seite behält ihre andere adresse, solange sie offen ist, auch wo ein skript sie umschreibt; sonst kommt nirgends etwas dazu", async () => {
  // Firefox hält den Text eines geschlossenen oder entladenen Reiters fest, auch über einen Neustart, und trägt ihn in die erste Seite ein, die unter derselben Adresse fertig
  // lädt. Wann, erfährt keine Seite. Bekäme sie die alte Adresse zurück (die Reiter von /me schreiben sie beim Zeichnen), stünde der Text von vorher im Formular der nächsten Person.
  const rewritten = async (search) => { const p = await page({ script: "assets/theme.js", path: "/me", search, store: { [MARK]: T2 } }), h = p.window.history; for (const to of ["/me", "/me#profile", "/modules?area=social", "/modules?area=social#x", "/me?fresh=1#a"]) h.replaceState(h.state, "", to); h.replaceState({ own: 1 }, ""); assert.deepEqual(p.errors, []); return [...p.history.replaced, p.history.state]; };
  assert.deepEqual(await rewritten("?fresh=1"), ["/me?fresh=1", "/me?fresh=1#profile", "/modules?area=social&fresh=1", "/modules?area=social&fresh=1#x", "/me?fresh=1#a", { own: 1 }]);
  assert.deepEqual(await rewritten("?fresh=2"), ["/me?fresh=2", "/me?fresh=2#profile", "/modules?area=social&fresh=2", "/modules?area=social&fresh=2#x", "/me?fresh=1#a", { own: 1 }]);
  assert.equal((await rewritten("?fresh=12"))[0], "/me?fresh=12");
  for (const search of ["", "?lang=de", "?fresh=0", "?refresh=1", "?fresh=01", "?fresh=1x", "?fresh=1234567890"]) assert.deepEqual(await rewritten(search), ["/me", "/me#profile", "/modules?area=social", "/modules?area=social#x", "/me?fresh=1#a", { own: 1 }], search);
  // Die Kontoseite selbst, angemeldet: jeder ihrer Reiter schreibt die Adresse um.
  const browser = sameBrowser({ ...filled(), [MARK]: T2 }), s = await account({ browser, search: "?fresh=1" }), tabs = s.p.all((n) => n.className.includes("tabs__b")); assert.ok(tabs.length >= 4);
  for (const t of tabs) t.click(); assert.ok(s.p.history.replaced.length >= tabs.length, "die Reiter schreiben die Adresse nicht mehr um: der Test prüft nichts");
  for (const to of s.p.history.replaced) assert.match(to, /^\/me\?fresh=1(#\w+)?$/);
});

test("browser leeren: eine antwort, die einen anderen reiter erst danach erreicht, legt nichts mehr ab: weder die zahl der dienste noch die nummer eines vorschlags", async () => {
  const later = () => { let give; const wait = new Promise((r) => { give = r; }); return { wait, give }; };
  // Ohne das Leeren legt dieselbe Antwort etwas ab: sonst bewiese ein leerer Speicher nichts.
  for (const cleared of [false, true]) {
    const services = later(), a = sameBrowser(filled()), p = await page({ script: ["assets/theme.js", "assets/services-ui.js"], hosts: ["svc-ui"], path: "/services", browser: a, api: { "GET /api/me/services": () => services.wait } });
    if (cleared) { (await tab(a)).window.__hub.clear(); await p.settle(); assert.deepEqual(p.went(), ["/services?fresh=1"]); }
    services.give([200, { items: [{ id: 1, name: "one", kind: "webhook", state: "ok", status: "", group: "Public", place: "cloud", interval: 60 }], team: false, machine: null, kinds: ["webhook"], outbound: false, groups: ["Public"], places: ["cloud"], intervals: [60], max: 30 }]); await p.settle();
    if (cleared) emptied(a, "die Zahl der Dienste liegt wieder da"); else assert.equal(a.storage["entrosana-svc-own:v1"], "1", "die Seite legt keine Zahl mehr ab: der Test prüft nichts"); assert.deepEqual(p.errors, []);

    const sent = later(), b = sameBrowser(filled()), q = await page({ script: ["assets/theme.js", "assets/submit.js"], hosts: ["submit"], path: "/contribute/submit", browser: b, api: { "POST /api/contributions": () => sent.wait, "GET /api/me": () => [200, ME] } });
    const f = q.all((x) => x.tag === "form")[0]; for (const i of f.querySelectorAll("input")) { if (i.type === "text" && !i.value) i.value = "Honest records"; if (i.type === "email") i.value = "anna@example.org"; if (i.type === "checkbox") i.checked = true; }
    f.querySelectorAll("textarea")[0].value = "What it does, in enough words, and how it is checked."; for (const x of f.querySelectorAll("select")) if (!x.value) x.value = "social"; f.fire("submit"); await q.settle();
    if (cleared) { (await tab(b)).window.__hub.clear(); await q.settle(); assert.deepEqual(q.went(), ["/contribute/submit?fresh=1"]); }
    sent.give([202, { ok: true, id: 7, status: "confirmed", mail: false, trail_ok: null }]); await q.settle();
    if (cleared) emptied(b, "die Nummer des Vorschlags liegt wieder da"); else assert.equal(b.storage["entrosana-app:submissions"], "[7]", "der Vorschlag ging nicht hinaus: der Test prüft nichts"); assert.deepEqual(q.errors, []);
  }
});

test("nach dem leeren im selben reiter: erst wer darin tippt, macht den eintrag im verlauf zu einem von danach", async () => {
  // Vorher blieb er für immer einer von vorher: wer dort seine Adresse tippte, einem Verweis folgte und zurückkam, fand das Feld leer (Fund des unabhängigen Blicks, 2026-12-28).
  // Früher als beim Tippen darf es nicht sein: Firefox merkt sich Getipptes nur dann neu, und hält bis dahin für diesen Reiter den Text von vorher fest.
  const s = await account(), typedIn = (f, text) => { f.value = text; f.fire("input"); for (const fn of s.p.document.listeners.input || []) fn({ type: "input", target: f }); };
  s.clear.click(); await s.p.settle(); const mark = s.browser.storage[MARK]; assert.ok(mark); assert.notEqual((s.p.history.state || {}).cleared, mark, "der Eintrag gilt schon als neu, bevor jemand tippt");
  const [mail] = s.p.all((n) => n.tag === "input" && n.type === "email"); typedIn(mail, "next@example.org"); assert.equal(s.p.history.state.cleared, mark, "was hier nach dem Leeren getippt wird, ist nach «Zurück» weg");
  s.p.fireWindow("pagehide", {}); s.p.fireWindow("pageshow", { persisted: true }); assert.deepEqual([s.p.went(), s.p.reloads()], [[], 0], "die aufbewahrte Seite lädt neu, und der Text ist weg");
  assert.deepEqual(s.p.errors, []); emptied(s.browser);
  // Wo nie geleert wurde, schreibt Tippen nichts; und wo schon ein Vermerk steht, auch nicht noch einmal.
  const q = await page({ script: "assets/theme.js", path: "/request" }); for (const fn of q.document.listeners.input || []) fn({ type: "input", target: {} }); assert.equal(q.history.state, null); assert.deepEqual(q.storage, {});
});

test("«zurück» nach dem leeren: auch eine aufbewahrte seite lädt von vorn, auf der nie jemand angemeldet war", async () => {
  for (const [then, now, persisted, old] of [["", T2, true, true], [T1, T2, true, true], [T1, "", true, true], [T2, T2, true, false], ["", "", true, false], ["", T2, false, false]]) {
    const p = await page({ script: "assets/theme.js", path: "/contribute/submit", store: then ? { [MARK]: then } : {} });
    if (now) p.storage[MARK] = now; else delete p.storage[MARK];   // solange der Browser die Seite aufbewahrt, hört sie nichts davon
    p.fireWindow("pageshow", { persisted }); assert.deepEqual(p.errors, []); assert.deepEqual([p.went(), p.reloads()], [old ? ["/contribute/submit?fresh=1"] : [], 0], JSON.stringify([then, now, persisted]));
  }
});

test("der vermerk im verlauf: ein sprung in der seite bekommt ihn auch, und keine stelle, die die adresse umschreibt, löscht ihn", async () => {
  const p = await page({ script: "assets/theme.js", store: { [MARK]: T2 } }); p.history.state = null; p.hashchange("#unten"); assert.deepEqual(p.history.state, { cleared: T2 });
  const q = await page({ script: "assets/theme.js" }); q.hashchange("#unten"); assert.equal(q.history.state, null); assert.deepEqual(q.storage, {});
  let n = 0; for (const f of readdirSync(join(ROOT, "assets")).filter((x) => x.endsWith(".js"))) for (const [call] of read("assets", f).matchAll(/history\.(?:replace|push)State\([^,]*/g)) { n++; assert.match(call, /^history\.replaceState\((?:history\.state|Object\.assign\(\{\})$/, f); }
  assert.ok(n >= 8, "die Suche findet die Stellen nicht mehr: der Test prüft nichts");
});

test("browser leeren: das konto geht sofort vom bildschirm, auch wenn der server nicht antwortet; mit der antwort ändert sich nur der satz, und wer schon tippt, tippt weiter", async () => {
  let answer; const s = await account({ signOut: () => new Promise((go) => { answer = go; }) }); assert.match(s.p.text(), /Anna Meier/); s.clear.click();
  assert.equal(!!s.p.document.getElementById("me-pane-account"), false, "das Konto steht noch da, solange der Server nicht antwortet"); assert.doesNotMatch(s.p.text(), /Anna|example\.org/);
  const line = s.p.focused(); assert.equal(line.textContent, WAIT, "der Fokus ist mit dem Knopf verschwunden"); assert.equal(line.getAttribute("role"), "status", "ändert sich der Satz, hört es niemand");
  const [email] = s.p.all((n) => n.tag === "input" && n.type === "email"); s.type(email, "naechste@example.org"); email.focus(); await s.p.settle(); answer([200, { ok: true }]); await s.p.settle();
  assert.deepEqual(s.said(), [["note note--ok", DONE]]); assert.equal(line.textContent, DONE); assert.equal(line.isConnected, true);
  assert.equal(email.isConnected, true, "mit der Antwort wurde das Formular neu gezeichnet, in dem schon jemand tippt"); assert.equal(email.value, "naechste@example.org"); assert.equal(s.p.focused() === email, true); assert.deepEqual(s.p.errors, []);
});

test("abmelden und leeren: eine antwort, die erst danach kommt, zeichnet das konto nicht wieder und legt nichts ab; nach dem leeren kommt auch keine datei mehr an", async () => {
  const CV = { id: 7, name: "cv.pdf", label: "CV", size: 2048, type: "application/pdf", public: false, created: "2026-12-01T10:00:00.000Z" };
  for (const [which, arrives] of [["plain", true], ["clear", true], ["plain", false], ["clear", false]]) {   // arrives: die Antwort kommt noch, sonst bricht das Netz ab
    const late = [], hold = (answer) => () => new Promise((go, fail) => late.push(() => (arrives ? go([200, answer]) : fail(new TypeError("Failed to fetch"))))); let first = true;
    const s = await account({ clock: true, api: { "GET /api/me": () => { if (!first) return hold(ME)(); first = false; return [200, ME]; }, "PATCH /api/me": hold({ ok: true }), "GET /api/me/export": hold({ account: { id: 3 } }),
      "GET /api/me/files": () => [200, { ok: true, items: [CV], used: 1, quota: 1, max_file: 1 }], "GET /api/files/3/7/cv.pdf": hold("%PDF privat") } });
    const form = s.button("Save profile").closest("form"); form.fire("submit"); s.type(s.about(), "New line"); form.fire("submit");   // ohne Änderung liest die Seite neu (GET), mit einer speichert sie (PATCH)
    s.p.withText(/^Download my data$/)[0].fire("click"); s.p.document.querySelectorAll("a").find((a) => String(a.href).startsWith("/api/files/3/7/")).fire("click", { button: 0 });
    await s.p.settle(); assert.equal(late.length, 4, "es ist nicht alles unterwegs: der Test prüft zu wenig"); s[which].click(); await s.p.settle(); const said = s.said(), kept = JSON.stringify(s.browser.storage); assert.equal(said.length, 1);
    for (const go of late) go(); await s.p.settle();
    assert.equal(!!s.p.document.getElementById("me-pane-account"), false, which + ": die späte Antwort hat das Konto wieder gezeichnet"); assert.doesNotMatch(s.p.text(), /Anna|example\.org/); assert.deepEqual(s.said(), said, which); assert.equal(JSON.stringify(s.browser.storage), kept, which);
    // Wer sich nur abmeldet, bekommt noch, was er eben angefordert hat.
    assert.equal(s.saved.length, arrives && which === "plain" ? 2 : 0, which); assert.deepEqual(s.p.errors, []);
  }
});

test("abmelden mit getipptem: jeder der drei knöpfe fragt, bevor etwas hinausgeht, und genau einmal; «nein» lässt alles stehen; ist nichts getippt, fragt keiner danach", async () => {
  const EVERY = "Sign out on every device, including this one?", every = (s) => s.button("Sign out everywhere"), api = { "DELETE /api/me/devices": () => [200, { ok: true, removed: 1 }] };
  const profile = (s) => s.type(s.about(), "half a"), link = (s) => { s.button("Add a link").click(); const [label] = s.p.all((n) => n.tag === "input" && n.closest(".pfo__row--link")); s.type(label, "Blog"); return label; };
  for (const [name, press, question, after] of [["Leiste", (s) => s.bar, "", (s) => assert.equal(s.p.reloads(), 1)], ["dieses Gerät", (s) => s.plain, "", (s) => assert.match(s.said()[0][1], /^Signed out on this device/)], ["überall", every, EVERY, (s) => assert.equal(s.p.window.location.href, "/me")]]) {
    for (const fill of [profile, link]) {
      let yes = false; const s = await account({ yes: () => yes, api }); assert.equal(press(s).tag, "button", name); fill(s); assert.equal(s.leave(), 1, "der Entwurf zählt nicht: der Test prüft nichts"); const shown = s.p.text();
      press(s).click(); await s.p.settle(); assert.deepEqual(s.asks, [(question + " " + LOSES).trim()], name + ": keine Frage, oder nicht diese"); assert.deepEqual(s.sent(), [], name + ": abgemeldet, bevor die Person geantwortet hat");
      assert.ok(s.browser.storage[TOKEN], name); assert.equal(s.leave(), 1, name + ": der Entwurf ist weg"); assert.equal(s.p.text(), shown); assert.equal(s.p.reloads(), 0);
      yes = true; press(s).click(); await s.p.settle(); assert.equal(s.asks.length, 2, name); assert.equal(s.sent().length, 1); assert.equal(TOKEN in s.browser.storage, false); assert.equal(s.leave(), 0, name + ": der Browser fragt nach dem Abmelden noch einmal"); after(s); assert.deepEqual(s.p.errors, []);
    }
    const s = await account({ api }); press(s).click(); await s.p.settle(); assert.deepEqual(s.asks, question ? [question] : [], name); assert.equal(s.sent().length, 1);
  }
});

// Die kleinen Formulare der Kontoseite (Fund des unabhängigen Blicks, 2026-12-28): ein Eintrag, die Bewerbung und die Einladung gingen beim Abmelden und beim Verlassen der Seite
// ohne ein Wort verloren, und wer unterdessen ein Bild hochlud, fand sie auch nicht mehr.
const ENTRY = { id: 5, text: "An entry", public: false, created: "2026-12-20T09:00:00.000Z", updated: null }, FILE = { id: 7, name: "plan.pdf", label: "Plan", size: 10, public: false, created: "2026-12-20T09:00:00.000Z" };
const lists = { "GET /api/me/journal": () => [200, { ok: true, items: [ENTRY] }], "GET /api/me/files": () => [200, { ok: true, items: [FILE], used: 10, quota: 1000, max_file: 100 }] };
const labelled = (s, text) => { const l = s.p.all((n) => n.tag === "label" && n.textContent.trim().startsWith(text) && n.htmlFor); assert.ok(l.length, "kein Feld «" + text + "»: der Test prüft nichts"); return s.p.document.getElementById(l.at(-1).htmlFor); };
const edits = (s) => s.p.all((n) => n.tag === "button" && n.textContent === "Edit");
const SMALL = { "neuer Eintrag": (s) => labelled(s, "New entry"), "Bewerbung": (s) => labelled(s, "Apply as contributor"), "Adresse der Einladung": (s) => labelled(s, "Address"), "Zeile der Einladung": (s) => labelled(s, "Your message"),
  "Eintrag in Arbeit": (s) => { edits(s)[0].click(); return s.p.all((n) => n.tag === "form" && n.className === "edit-panel")[0].querySelector("textarea"); }, "Titel einer Datei": (s) => { edits(s)[1].click(); return labelled(s, "Title on your page"); } };

test("abmelden mit getipptem: auch ein eintrag, die bewerbung, die einladung und der titel einer datei zählen, beim abmelden wie beim verlassen der seite", async () => {
  const api = { ...lists, "DELETE /api/me/devices": () => [200, { ok: true, removed: 1 }] };
  for (const [name, field] of Object.entries(SMALL)) {
    let yes = false; const s = await account({ yes: () => yes, api }), f = field(s), was = f.value; assert.equal(s.leave(), 0, name + ": das Feld zählt, bevor jemand tippt"); s.type(f, was + " "); assert.equal(s.leave(), 0, name + ": ein Leerzeichen ist kein Text");
    s.type(f, was + " half a"); assert.equal(s.leave(), 1, name + ": wer die Seite verlässt, verliert den Text ohne ein Wort");
    for (const [press, question] of [[s.bar, ""], [s.plain, ""], [s.button("Sign out everywhere"), "Sign out on every device, including this one? "]]) { s.asks.length = 0; press.click(); await s.p.settle(); assert.deepEqual(s.asks, [question + LOSES], name); }
    assert.equal(f.value, was + " half a"); assert.ok(s.browser.storage[TOKEN]); assert.equal(s.sent().length, 0);
    yes = true; s.plain.click(); await s.p.settle(); assert.equal(s.sent().length, 1); assert.equal(s.leave(), 0, name + ": der Browser fragt nach dem Abmelden noch einmal"); assert.deepEqual(s.p.errors, []);
  }
});

test("halb geschriebenes: es übersteht, dass die seite sich neu zeichnet; gesendetes und abgebrochenes kommt nicht wieder, und auch nichts in ein anderes konto", async () => {
  const redraw = async (s) => { s.button("Save profile").closest("form").fire("submit"); await s.p.settle(); };   // ohne Änderung liest die Seite sich nur neu
  const s = await account({ api: lists }), names = ["neuer Eintrag", "Bewerbung", "Adresse der Einladung", "Zeile der Einladung"];
  for (const n of names) s.type(SMALL[n](s), "half " + n); const before = SMALL[names[0]](s); await redraw(s); assert.notEqual(SMALL[names[0]](s), before, "die Seite hat sich nicht neu gezeichnet: der Test prüft nichts");
  for (const n of names) assert.equal(SMALL[n](s).value, "half " + n, n + " ist weg"); await redraw(s); for (const n of names) assert.equal(SMALL[n](s).value, "half " + n, n + ": weg beim zweiten Mal"); assert.equal(s.leave(), 1);
  // Bearbeiten und abbrechen: das zählt nicht mehr, und der alte Text steht wieder da.
  const c = await account({ api: lists }), t = SMALL["Eintrag in Arbeit"](c); c.type(t, "other words"); assert.equal(c.leave(), 1); c.button("Cancel").click(); assert.equal(c.leave(), 0, "abgebrochen und doch noch gezählt"); assert.equal(SMALL["Eintrag in Arbeit"](c).value, "An entry");
  // Gesendet, und die Antwort kommt erst, als die Seite sich schon neu gezeichnet hat: das Feld ist leer, auch das neue.
  let answer; const posted = new Promise((r) => { answer = r; }), w = await account({ api: { ...lists, "POST /api/me/journal": () => posted } }); w.type(SMALL["neuer Eintrag"](w), "A whole entry"); w.button("Add entry").closest("form").fire("submit"); await redraw(w);
  assert.equal(SMALL["neuer Eintrag"](w).value, "A whole entry"); answer([201, { ok: true, item: ENTRY }]); await w.p.settle(); assert.equal(SMALL["neuer Eintrag"](w).value, "", "der gesendete Eintrag steht noch einmal im Feld"); assert.equal(w.leave(), 0);
  // Im anderen Reiter hat sich unterdessen jemand anderes angemeldet: diese Seite zeigt beim nächsten Zeichnen deren Konto, ohne den Text von vorher.
  let me = ME; const o = await account({ api: { ...lists, "GET /api/me": () => [200, me] } }); o.type(SMALL["neuer Eintrag"](o), "of Anna"); me = { ...ME, id: 4, name: "Ben Frei", email: "ben@example.org" }; await redraw(o); assert.equal(SMALL["neuer Eintrag"](o).value, "", "der Text der einen Person steht im Formular der anderen");
  for (const x of [s, c, w, o]) assert.deepEqual(x.p.errors, []);
});

test("spur: meldet sich jemand in einem anderen reiter ab und wieder an, legt ein offener reiter seine zeilen wieder ab, und keine von dazwischen", async () => {
  const chain = (b) => { let prev = ""; for (const r of JSON.parse(b.storage[TRAIL]).records) { assert.equal(r.h, hash(prev + "|" + [r.t, r.kind, r.project || "", r.text].join("|"))); prev = r.h; } };
  const b = sameBrowser(filled()), token = b.storage[TOKEN], p = await tab(b), hub = p.window.__hub; await hub.record("done", "before"); delete b.storage[TOKEN]; await hub.record("done", "in between"); b.storage[TOKEN] = token; await hub.record("done", "after");
  assert.deepEqual(texts(b), ["old one", "old two", "old three", "Page opened — /contribute", "before", "after"]); chain(b);
  const start = filled(); delete start[TOKEN]; const c = sameBrowser(start), q = await tab(c); await q.window.__hub.record("done", "only here"); c.storage[TOKEN] = token; await q.window.__hub.record("done", "kept");
  assert.deepEqual(texts(c), ["old one", "old two", "old three", "kept"]); chain(c); assert.deepEqual([...p.errors, ...q.errors], []);
});

test("spur: ein reiter, für den der browser keinen platz hatte, holt nach dem leeren nichts nach", async () => {
  const f = sameBrowser(filled()), q = await tab(f), put = q.window.localStorage.setItem; q.window.localStorage.setItem = () => { throw new Error("QuotaExceededError"); };
  await q.window.__hub.record("done", "no room"); assert.equal(texts(f).includes("no room"), false); q.window.localStorage.setItem = put;
  for (const k of Object.keys(f.storage)) delete f.storage[k]; f.storage[MARK] = T2;   // im anderen Reiter geleert; dieser hat die Meldung noch nicht
  await q.window.__hub.record("done", "after"); assert.deepEqual(texts(f), []); assert.doesNotMatch(JSON.stringify(f.storage), /old one|no room|hub\/001|Class trip/, "die gelöschte Spur ist wieder da"); assert.deepEqual(q.errors, []);
});

test("K16: unterschritte, termine und kürzel aus dem früheren brett stehen in der datei, auch wenn das heutige brett die liste kennt", async () => {
  const card = (content, checked, order) => ({ id: content, content, section_id: checked ? "done" : "pending", checked, order, priority: 1, labels: [], description: "", instructions: "" });
  const write = async (steps, tasks) => { const b = sameBrowser({ ...filled(), [TRAIL]: JSON.stringify({ created: null, projects: { "hub/001": { id: "hub/001", seed: "hub/001", title: "One", opened: "2026-08-20T09:00:00.000Z", sections: [], steps } }, records: [] }), [BOARD]: JSON.stringify({ projects: { "hub/001": { name: "One", tasks } } }) }), p = await tab(b), hub = p.window.__hub, md = hub.markdown(hub.state().projects["hub/001"]); assert.deepEqual(p.errors, []); return md.split("\n").filter((l) => /^ *- \[/.test(l)); };
  const step = (id, content, more = {}) => ({ id, content, labels: [], ...more }), cards = [card("First", true, 0), card("Second", true, 1)];
  assert.deepEqual(await write([step("t0", "First", { due: { date: "2026-08-30" }, labels: ["class"] }), step("t1", "Ask the caretaker", { parent_id: "t0" }), step("t2", "Second")], cards), ["- [ ] First  2026-08-30 @class", "  - [ ] Ask the caretaker", "- [ ] Second"]);
  // «Erledigt am» allein hält das Brett nicht auf: sonst fehlten in der Datei wieder die Haken, die dort seither dazukamen.
  assert.deepEqual(await write([step("t0", "First", { checked: true, completed_at: "2026-08-21T09:00:00.000Z" }), step("t1", "Second")], cards), ["- [x] First", "- [x] Second"]);
});
