// clear-browser.test.mjs — «Sign out and clear this browser» auf /me (T24, 2026-12-27).
// Projekte und Spur bleiben nach dem Abmelden in diesem Browser liegen; auf einem Schulrechner sah sie die nächste Person, und viele können
// die Daten einer Seite dort nicht selbst löschen. Der Knopf fragt einmal, leert den Speicher und meldet das Gerät ab. Gelöscht heisst hier auch:
// nichts, was noch offen ist, schreibt es zurück. Vor dieser Fassung tat das jeder andere Reiter mit seinem nächsten Schritt (gefunden von COM).
// Die Skripte der Seite laufen ganz, im Seitenersatz (page-stand-in.mjs), zwei Seiten im selben Browser wie zwei Reiter.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { page, sameBrowser, sealing } from "./page-stand-in.mjs";

const TOKEN = "entrosana-app:token", TRAIL = "entrosana-app:v1", BOARD = "entrosana-todo-demo:v3", LATER = new Date(Date.now() + 30 * 86400e3).toISOString();
const ASK = "This deletes all projects and the record trail in this browser for good, including those of other people who used it. They are kept nowhere else. You can export the record trail first, but not the projects.";
const DONE = "Signed out, and everything entrosana.app kept in this browser is deleted. Other devices stay signed in.";
const UNSURE = "Everything entrosana.app kept in this browser is deleted. The server did not confirm the sign-out: this device may still be listed under «Devices and sign-out». If it is, you can sign it out there the next time you sign in.";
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

// /me, wie die Seite es lädt; signOut ist die Antwort des Dienstes auf DELETE /api/me/token, asks sammelt die Fragen.
async function account({ browser = sameBrowser(filled()), signOut = () => [200, { ok: true, revoked: true }], yes = true, clock = false, standing = "collector" } = {}) {
  const asks = [];
  const p = await page({ script: ["assets/theme.js", "assets/app.js", "assets/portfolio.js", "assets/me.js"], hosts: ["me"], path: "/me", browser, clock, globals: globals({ confirm: (q) => { asks.push(q); return yes; } }), api: {
    "GET /api/me": () => [200, { id: 3, kind: "email", email: "anna@example.org", name: "Anna Meier", created: "2026-12-01T10:00:00.000Z", roles: [], standing, slug: "anna_meier", ui_lang: null, public_page: false,
      profile: { org: "", role: "", about: "", bio: "", place: "", contact: "", website: "", langs: [] }, avatar: null, application: null }],
    "GET /api/me/services": () => [200, none], "GET /api/me/journal": () => [200, none], "GET /api/me/files": () => [200, { ...none, used: 0, quota: 1, max_file: 1 }], "GET /api/contributions": () => [200, none],
    "GET /api/me/invites": () => [200, none], "GET /api/me/devices": () => [200, none], "GET /api/me/modules": () => [200, none], "GET /api/me/portfolio": () => [200, { sections: [], links: [], works: [] }],
    "DELETE /api/me/token": signOut } });
  assert.deepEqual(p.errors, []); assert.deepEqual(p.unanswered, []);
  const button = (t) => p.all((n) => n.tag === "button" && n.textContent === t)[0], sent = () => p.calls.filter((c) => c.method === "DELETE");
  return { p, browser, asks, sent, plain: button("Sign out on this device"), clear: button("Sign out and clear this browser"), said: () => p.all((n) => n.tag === "p" && /(^| )note( |$)/.test(n.className)).map((n) => [n.className, n.textContent]) };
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
  assert.deepEqual(s.browser.storage, {}, "geleert wird sofort, nicht erst nach der Antwort");
  await s.p.settle(); assert.equal(s.asks.length, 1); assert.deepEqual(s.browser.storage, {});
  const [req, ...more] = s.sent(); assert.deepEqual(more, []); assert.equal(req.path, "/api/me/token"); assert.equal(req.headers.Authorization, "Bearer tok"); assert.equal(req.keepalive, true, "wer die Seite gleich schliesst, bleibt sonst angemeldet");
  assert.deepEqual(s.said(), [["note note--ok", DONE]]); assert.equal(s.p.focused().textContent, DONE); assert.equal(s.p.focused().tabIndex, -1);
  assert.equal(!!s.p.document.getElementById("me-pane-account"), false, "Name und Adresse stehen noch da"); assert.deepEqual(s.p.errors, []);
  // Auch diese Seite vergisst: ein weiterer Schritt legt keine Zeile und kein altes Projekt ab.
  await s.p.window.__hub.record("done", "later"); assert.deepEqual(JSON.parse(s.browser.storage[TRAIL]), { created: null, projects: {}, records: [] });
});

test("browser leeren: bestätigt der dienst das abmelden nicht, ist trotzdem alles weg, und die seite sagt es", async () => {
  const say = async (signOut) => { const s = await account({ signOut }); s.clear.click(); await s.p.settle(); assert.deepEqual(s.browser.storage, {}); assert.deepEqual(s.p.errors, []); return s.said(); };
  assert.deepEqual(await say(() => [500, { error: "internal" }]), [["note note--warn", UNSURE]]); assert.deepEqual(await say(() => [429, { error: "too many" }]), [["note note--warn", UNSURE]]);
  assert.deepEqual(await say(() => Promise.reject(new TypeError("offline"))), [["note note--warn", UNSURE]]);
  // 401: die Marke gilt nicht mehr, das Gerät ist also abgemeldet.
  assert.deepEqual(await say(() => [401, { error: "no actor" }]), [["note note--ok", DONE]]);
  // Keine Antwort: nach zehn Sekunden steht der Satz da; was danach noch kommt, ändert nichts mehr.
  let answer; const s = await account({ clock: true, signOut: () => new Promise((go) => { answer = go; }) }); s.clear.click(); await s.p.advance(9900); assert.deepEqual(s.said(), []); assert.deepEqual(s.browser.storage, {});
  await s.p.advance(200); assert.deepEqual(s.said(), [["note note--warn", UNSURE]]); answer([200, { ok: true }]); await s.p.settle(); assert.deepEqual(s.said(), [["note note--warn", UNSURE]]);
});

test("browser leeren: ein anderer offener reiter lädt neu, ohne nach getipptem zu fragen, und bringt nichts zurück, auch wenn er schneller ist", async () => {
  const s = await account(), other = await tab(s.browser), hub = other.window.__hub; assert.deepEqual(texts(s.browser).slice(0, 3), ["old one", "old two", "old three"]);
  s.clear.click();
  // Der andere Reiter hat die Meldung noch nicht, und jemand tut dort etwas: nichts von vorher kommt zurück, und auch dieser Schritt bleibt nicht liegen.
  hub.save(); assert.deepEqual(JSON.parse(s.browser.storage[TRAIL]).projects, {}, "die gelöschte Checkliste ist wieder da");
  await hub.record("done", "in between"); assert.deepEqual(texts(s.browser), [], "die gelöschte Spur ist wieder da, oder eine Zeile ohne Anmeldung");
  await other.settle(); assert.ok(other.reloads() >= 1, "der andere Reiter zeigt weiter, was gelöscht ist"); assert.equal(other.document.documentElement.hidden, true);
  assert.deepEqual(other.errors, []);
  // Ein Reiter mit getipptem Text: vorher fragt er, nach dem Leeren nicht mehr. Dasselbe für einen Verweis unter «Links».
  const a = await account(), typed = await account({ browser: a.browser }), asks = () => { let n = 0; typed.p.fireWindow("beforeunload", { preventDefault() { n++; } }); return n; };
  const about = typed.p.document.getElementById("me-pane-profile").querySelectorAll("textarea")[0]; about.value = "half a"; about.fire("input"); assert.equal(asks(), 1, "der getippte Text zählt nicht: der Test prüft nichts");
  typed.p.all((n) => n.tag === "button" && n.textContent === "Add a link")[0].click(); const [label] = typed.p.all((n) => n.tag === "input" && n.closest(".pfo__row--link")); label.value = "Blog"; label.fire("input"); assert.equal(asks(), 2);
  a.clear.click(); await typed.p.settle(); assert.equal(asks(), 0, "die Frage nach getipptem Text hält das Neuladen auf, und der Reiter bleibt mit Namen und Profil stehen"); assert.ok(typed.p.reloads() >= 1);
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
  const md = await write(JSON.stringify({ projects: { "hub/001": { name: "One, for my class", tasks: [card("First", "done", true, 0), card("Second", "pending", false, 0), card("My own step", "done", false, 1)] } } }));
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
  const line = other.window.__hub.record("done", "being sealed"); await other.settle(); s.clear.click(); assert.deepEqual(s.browser.storage, {}); seal.go(); await line; await s.p.settle();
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
