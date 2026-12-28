// public-page.test.mjs — die öffentliche Seite ist für neue Konten aus, bis die Person sie einschaltet
// (Audit 2026-12-27, Fund 10; Entscheid: neue Konten wählen selbst, bestehende behalten ihre Seite). Vorher hatte
// jedes Konto mit einem Namen eine öffentliche Seite, stand in der Personensuche, und ohne Namen ging weder eine
// Bewerbung noch eine Einladung: wer die Plattform benutzen wollte, wurde öffentlich. 027 bringt actors.public_page;
// /api/profiles, die Suche und die Karten der Module richten sich danach, und serve.mjs gibt eine Profilseite nur
// dann für Suchmaschinen frei, wenn sie eingeschaltet ist.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { mkdtempSync, rmSync, writeFileSync, readFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { open, migrate } from "../db.mjs";
import { issueToken } from "../auth.mjs";
import { oldShape } from "./old-shape.mjs";
import { page } from "./page-stand-in.mjs";

import { freePort } from "./api-stand-in.mjs";   // ein freier Port vom System, kein gewürfelter (vierte Runde)
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const NOW = new Date().toISOString();

test("migration 027: wer heute eine seite hat, behält sie; alle anderen und alle neuen beginnen ohne", () => {
  const db = oldShape(26);
  const add = (kind, email, name, confirmed) => Number(db.prepare("INSERT INTO actors(kind,email,name,created,confirmed) VALUES (?,?,?,?,?)").run(kind, email, name, NOW, confirmed).lastInsertRowid);
  const named = add("email", "anna@example.org", "Anna Meier", NOW);          // bestätigt und benannt: hat heute eine Seite
  const unnamed = add("email", "still@example.org", null, NOW);               // bestätigt, ohne Namen: hat keine
  const placeholder = add("email", "platz@example.org", null, null);          // nie bestätigt
  const erased = add("email", null, "(erased)", NOW);                         // gelöschtes Konto
  const service = add("service", null, "probe", null);
  assert.ok(migrate(db).applied >= 1);
  const page = (id) => db.prepare("SELECT public_page FROM actors WHERE id = ?").get(id).public_page;
  assert.deepEqual([named, unnamed, placeholder, erased, service].map(page), [1, 0, 0, 0, 0]);
  assert.equal(page(add("email", "neu@example.org", "Neu Dabei", NOW)), 0);   // die Vorgabe für alles, was danach entsteht
  assert.throws(() => db.prepare("UPDATE actors SET public_page = 2 WHERE id = ?").run(named), /CHECK constraint failed/);
  db.close();
});

test("neues konto: keine seite und kein treffer, bis es sie einschaltet; ausschalten nimmt beides wieder weg", async () => {
  const dir = mkdtempSync(join(tmpdir(), "entrosana-page-"));
  const { db } = open(join(dir, "hub.sqlite"));
  // Ein Konto von vor dem Entscheid (seine Seite bleibt) und zwei Beitragende eines Moduls, eine mit, einer ohne Seite.
  const ins = db.prepare("INSERT INTO actors(kind,email,name,created,confirmed,public_page,about) VALUES ('email',?,?,?,?,?,?)");
  const old = Number(ins.run("frueher@example.org", "Frieda Früher", NOW, NOW, 1, "seit dem Anfang dabei").lastInsertRowid);
  const quiet = Number(ins.run("leise@example.org", "Leo Leise", NOW, NOW, 0, null).lastInsertRowid);
  for (const a of [old, quiet]) db.prepare("INSERT INTO module_contributors(slug, actor_id, added) VALUES ('ein-modul', ?, ?)").run(a, NOW);
  db.close();
  const stub = join(dir, "mail-stub.py"), out = join(dir, "mails.jsonl");
  writeFileSync(stub, 'import os, sys\nwith open(os.environ["MAIL_OUT"], "a", encoding="utf-8") as f:\n    f.write(sys.stdin.read().replace("\\n", " ") + "\\n")\n');
  const port = await freePort(), base = `http://127.0.0.1:${port}`;
  const child = spawn(process.execPath, [join(ROOT, "api", "server.mjs")], { stdio: "ignore", env: { ...process.env, HOME: dir, PORT: String(port), DB_PATH: join(dir, "hub.sqlite"), LOG: join(dir, "api.log"), MAIL_SEND: stub, MAIL_OUT: out } });
  let ip = 0;
  const call = async (method, path, body, token) => {
    const h = { "CF-Connecting-IP": `203.0.113.${++ip}` }; if (body !== undefined) h["Content-Type"] = "application/json"; if (token) h.Authorization = "Bearer " + token;
    const r = await fetch(base + path, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) });
    return { s: r.status, j: await r.json().catch(() => ({})) };
  };
  try {
    for (let i = 0; ; i++) { try { await fetch(base + "/api/healthz"); break; } catch { if (i > 600) throw new Error("server did not start"); await new Promise(r => setTimeout(r, 50)); } }
    // Registrieren mit Namen, wie das Anmeldeformular es schickt.
    await call("POST", "/api/verify/request", { email: "nina@example.org", purpose: "login", age_ok: true, name: "Nina Neu" });
    const link = /verify=([A-Za-z0-9_-]{20,})/.exec(JSON.parse(readFileSync(out, "utf8").trim().split("\n").at(-1)).text)[1];
    let r = await call("GET", "/api/verify?token=" + link);
    const nina = r.j.token, id = r.j.actor.id;
    r = await call("GET", "/api/me", undefined, nina); assert.equal(r.j.name, "Nina Neu"); assert.equal(r.j.public_page, false);
    await call("PATCH", "/api/me", { about: "unterrichtet Gartenbau", org: "Schule am Hang" }, nina);
    assert.equal((await call("POST", "/api/me/journal", { text: "Erste Stunde im Garten, öffentlich gemeint.", public: true }, nina)).s, 201);
    assert.equal((await call("GET", "/api/profiles/" + id)).s, 404);
    assert.equal((await call("GET", "/api/profiles/slug/nina_neu")).s, 404);
    for (const q of ["Nina", "Gartenbau", "am Hang"]) assert.deepEqual((await call("GET", "/api/search?q=" + encodeURIComponent(q))).j.people, [], q);
    assert.deepEqual((await call("GET", "/api/search?q=Garten")).j.journal, []);
    // Einschalten.
    assert.equal((await call("PATCH", "/api/me", { public_page: "yes" }, nina)).s, 400);
    r = await call("PATCH", "/api/me", { public_page: true }, nina); assert.equal(r.s, 200); assert.equal(r.j.public_page, true);
    assert.equal((await call("GET", "/api/me", undefined, nina)).j.public_page, true);
    assert.equal((await call("GET", "/api/profiles/" + id)).j.profile.name, "Nina Neu");
    assert.equal((await call("GET", "/api/profiles/slug/nina_neu")).j.profile.id, id);
    assert.deepEqual((await call("GET", "/api/search?q=Gartenbau")).j.people.map(p => p.name), ["Nina Neu"]);
    assert.equal((await call("GET", "/api/search?q=Garten")).j.journal.length, 1);
    assert.equal((await (await fetch(base + "/api/me/export", { headers: { Authorization: "Bearer " + nina } })).json()).actor.public_page, true);
    // Ausschalten.
    r = await call("PATCH", "/api/me", { public_page: false }, nina); assert.equal(r.j.public_page, false);
    assert.equal((await call("GET", "/api/profiles/" + id)).s, 404);
    assert.deepEqual((await call("GET", "/api/search?q=Nina")).j.people, []);
    // Das Konto von früher ist da wie zuvor, und die Karte eines Moduls verweist nur, wo es eine Seite gibt.
    assert.equal((await call("GET", "/api/profiles/" + old)).j.profile.name, "Frieda Früher");
    assert.deepEqual((await call("GET", "/api/search?q=Anfang")).j.people.map(p => p.name), ["Frieda Früher"]);
    assert.deepEqual((await call("GET", "/api/modules/meta")).j.items["ein-modul"].contributors, [{ id: old, name: "Frieda Früher", page: true, kind: "person" }, { name: "Leo Leise", page: false }]);
  } finally { child.kill(); await new Promise(r => setTimeout(r, 150)); rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); }
});

// serve.mjs kennt die Konten nicht: es fragt den Dienst, bevor es eine Profilseite für Suchmaschinen freigibt.
const listen = (srv) => new Promise(r => srv.listen(0, "127.0.0.1", () => r(srv.address().port)));
async function serve(env) {
  const probe = createServer(); const port = await listen(probe); await new Promise(r => probe.close(r));
  const p = spawn(process.execPath, [join(ROOT, "serve.mjs")], { env: { ...process.env, PORT: String(port), HOST: "127.0.0.1", I18N_ENABLED: "", ...env }, stdio: ["ignore", "pipe", "pipe"] });
  await new Promise((ok, bad) => {
    let out = ""; const late = setTimeout(() => bad(new Error("serve.mjs did not start")), 30000);
    p.stdout.on("data", (d) => { out += d; if (/serving/.test(out)) { clearTimeout(late); ok(); } });
    p.on("exit", (c) => { clearTimeout(late); bad(new Error("serve.mjs exited " + c)); });
  });
  const robots = async (path, headers = {}) => { const r = await fetch(`http://127.0.0.1:${port}${path}`, { headers }); await r.arrayBuffer(); return [r.status, r.headers.get("x-robots-tag"), r.headers.get("etag")]; };
  return { p, robots };
}

test("suchmaschinen: eine profilseite ist nur freigegeben, wenn der dienst sie als eingeschaltet meldet", async () => {
  const asked = [];
  const api = createServer((req, res) => { asked.push(req.url); const on = ["/api/profiles/1", "/api/profiles/slug/anna_meier"].includes(req.url); res.writeHead(on ? 200 : 404, { "Content-Type": "application/json" }); res.end(on ? '{"ok":true,"profile":{}}' : '{"error":"no public profile"}'); });
  const apiPort = await listen(api);
  const NO = "noindex, nofollow";
  let s = null;
  try {
  // 1. Wie veröffentlicht (INDEXABLE aus): alles noindex, und niemand fragt den Dienst.
  s = await serve({ API_ORIGIN: `http://127.0.0.1:${apiPort}` });
  try {
    for (const path of ["/p/1", "/p/2", "/start"]) assert.equal((await s.robots(path))[1], NO, path);
    assert.deepEqual(asked, []);
  } finally { s.p.kill(); }
  // 2. Testbau mit INDEXABLE_TEST=1: die Seiten sind freigegeben, private Routen nie, Profile nur eingeschaltet.
  s = await serve({ INDEXABLE_TEST: "1", API_ORIGIN: `http://127.0.0.1:${apiPort}` });
  try {
    assert.deepEqual((await s.robots("/start")).slice(0, 2), [200, null]);
    assert.deepEqual((await s.robots("/me")).slice(0, 2), [200, NO]);
    const on = await s.robots("/p/1"), off = await s.robots("/p/2");
    assert.deepEqual(on.slice(0, 2), [200, null]); assert.deepEqual(off.slice(0, 2), [200, NO]);
    assert.deepEqual((await s.robots("/contributors/anna_meier")).slice(0, 2), [200, null]);
    assert.deepEqual((await s.robots("/contributors/niemand")).slice(0, 2), [200, NO]);
    assert.deepEqual(asked, ["/api/profiles/1", "/api/profiles/2", "/api/profiles/slug/anna_meier", "/api/profiles/slug/niemand"]);
    // Der Stand steckt im ETag: wer mit dem ETag der freigegebenen Fassung nachfragt, bekommt nach dem Ausschalten die ganze Antwort mit noindex.
    assert.notEqual(on[2], off[2]);
    assert.deepEqual((await s.robots("/p/1", { "If-None-Match": on[2] })).slice(0, 2), [304, null]);
    assert.deepEqual((await s.robots("/p/2", { "If-None-Match": on[2] })).slice(0, 2), [200, NO]);
    assert.equal(asked.length, 4, "die Antwort des Dienstes wird eine Minute gehalten");
  } finally { s.p.kill(); }
  api.closeAllConnections(); await new Promise(r => api.close(r));
  // 3. Antwortet der Dienst nicht, bleibt die Profilseite draussen.
  s = await serve({ INDEXABLE_TEST: "1", API_ORIGIN: `http://127.0.0.1:${apiPort}` });
  try { assert.deepEqual((await s.robots("/p/1")).slice(0, 2), [200, NO]); assert.deepEqual((await s.robots("/start")).slice(0, 2), [200, null]); } finally { s.p.kill(); }
  } finally { if (s) s.p.kill(); api.closeAllConnections(); api.close(); }   // auch wenn oben etwas nicht stimmt: nichts offen lassen
});

// Die Seiten: der Schalter im Reiter «Profile», und ein Verweis auf eine Profilseite nur, wo es eine gibt. Die Skripte
// selbst laufen gegen vorbereitete Antworten des Dienstes (page-stand-in.mjs).
const KEY = "entrosana-app:token", LATER = new Date(Date.now() + 30 * 86400e3).toISOString();
const signedIn = (standing) => ({ [KEY]: JSON.stringify({ token: "tok", expires: LATER, id: 3, standing }) });
const none = { ok: true, items: [] };

// Zweite Runde (C5): der Schalter galt erst mit «Save profile», neun Felder weiter unten, und nichts sagte das. Wer
// ausschaltete und die Seite verliess, blieb öffentlich. Jetzt speichert der Schalter sofort und für sich, sagt es, und
// springt zurück, wenn das Speichern scheitert; «Save profile» schickt ihn nicht mehr mit.
test("kontoseite: der schalter speichert sofort und für sich, sagt es, und springt zurück, wenn das speichern scheitert", async () => {
  const me = { id: 3, kind: "email", email: "anna@example.org", name: "Anna Meier", created: "2026-12-01T10:00:00.000Z", roles: [], standing: "collector", slug: "anna_meier", ui_lang: null, public_page: false,
    profile: { org: "", role: "", about: "", bio: "", place: "", contact: "", website: "", langs: [] }, avatar: null, application: null };
  const sent = []; let fail = false;
  const p = await page({ script: "assets/me.js", hosts: ["me"], store: signedIn("collector"), api: {
    "GET /api/me": () => [200, me],
    "PATCH /api/me": (r) => { sent.push(r.body); if (fail) return [500, { error: "internal error" }]; if ("public_page" in r.body) me.public_page = r.body.public_page; return [200, { ok: true, name: me.name, public_page: me.public_page }]; },
    "GET /api/me/services": () => [200, none], "GET /api/me/journal": () => [200, none], "GET /api/me/files": () => [200, { ...none, used: 0, quota: 1, max_file: 1 }],
    "GET /api/contributions": () => [200, none], "GET /api/me/invites": () => [200, none], "GET /api/me/devices": () => [200, none] } });
  const now = () => { const label = p.withText(/^Show my public page$/, "span"); assert.equal(label.length, 1, "genau ein Schalter");
    return { box: label[0].parentNode.querySelector("input"), view: p.withText(/^View public page/, "a").map(a => a.href) }; };
  assert.deepEqual(p.errors, []); assert.deepEqual(p.unanswered, []);
  let v = now();
  assert.equal(v.box.type, "checkbox"); assert.equal(v.box.checked, false); assert.deepEqual(v.view, []);
  assert.match(p.text(), /Off: nobody outside the platform's team can open your profile, and the platform's search does not find you\./);
  assert.match(p.text(), /This switch saves at once/);
  // Einschalten: ein eigener Aufruf nur mit public_page, eine sichtbare Bestätigung, und der Knopf zur Seite erscheint.
  v.box.checked = true; v.box.fire("change");
  // Dritte Runde: der Schalter ist während des Speicherns nicht gesperrt. «disabled» nahm ihm in Chromium und Firefox
  // den Tastaturfokus; wer mit der Tastatur umschaltete, stand danach am Seitenanfang.
  assert.notEqual(v.box.disabled, true, "der Schalter ist während des Speicherns gesperrt und verliert so den Tastaturfokus");
  assert.equal(v.box.getAttribute("aria-busy"), "true", "während des Speicherns sagt der Schalter nicht, dass er beschäftigt ist");
  await p.settle(); v = now();
  assert.equal(v.box.getAttribute("aria-busy"), null);
  assert.deepEqual(sent, [{ public_page: true }]);
  assert.equal(v.box.checked, true); assert.deepEqual(v.view, ["/contributors/anna_meier"]); assert.match(p.text(), /Saved: your public page is on\./);
  // Ausschalten ebenso.
  v.box.checked = false; v.box.fire("change"); await p.settle(); v = now();
  assert.deepEqual(sent[1], { public_page: false }); assert.deepEqual(v.view, []); assert.match(p.text(), /Saved: your public page is off\./);
  // Zweimal schnell hintereinander: es gilt, was der Schalter am Ende zeigt, und genau das ist gespeichert.
  sent.length = 0; v.box.checked = true; v.box.fire("change"); v.box.checked = false; v.box.fire("change"); await p.settle(); v = now();
  assert.deepEqual(sent, [{ public_page: true }, { public_page: false }], "schnelles Umschalten: der zweite Stand wurde nicht gespeichert");
  assert.equal(me.public_page, false); assert.equal(v.box.checked, false); assert.deepEqual(v.view, []); assert.match(p.text(), /Saved: your public page is off\./);
  sent.length = 0;
  // Scheitert das Speichern, liest die Seite nach, zeigt, was gespeichert ist, und sagt es (dritte Runde; vorher «The
  // switch is back where it was.», ohne nachzusehen: die Fälle dazu stehen in public-page-switch.test.mjs).
  fail = true; v.box.checked = true; v.box.fire("change"); await p.settle(); v = now();
  assert.equal(v.box.checked, false); assert.deepEqual(v.view, []); assert.match(p.text(), /Not saved: internal error\. Your public page is off\./);
  // «Save profile» schickt den Schalter nicht mehr mit.
  fail = false; sent.length = 0;
  const form = p.withText(/^Save profile$/, "button")[0].closest("form"); form.querySelectorAll("textarea")[0].value = "A new line"; form.fire("submit"); await p.settle();
  assert.deepEqual(sent, [{ about: "A new line", text_lang_was: null }], "«Save profile» schickt public_page noch mit, oder Felder, die niemand geändert hat");
  assert.deepEqual(p.errors, []); assert.deepEqual(p.unanswered, []);
});

// Zweite Runde (C6, B3): dieselbe Seite sagte an zwei Stellen noch die alte Regel («Public: your profile page …»,
// «Public entries appear on your profile page»), und «nobody else can open your profile» stimmt für das Team nicht.
test("kontoseite: was öffentlich ist, steht überall unter der bedingung «if your public page is on»", async () => {
  const me = { id: 3, kind: "email", email: "anna@example.org", name: "Anna Meier", created: "2026-12-01T10:00:00.000Z", roles: [], standing: "collector", slug: "anna_meier", ui_lang: null, public_page: false,
    profile: { org: "", role: "", about: "", bio: "", place: "", contact: "", website: "", langs: [] }, avatar: null, application: null };
  const p = await page({ script: "assets/me.js", hosts: ["me"], store: signedIn("collector"), api: { "GET /api/me": () => [200, me],
    "GET /api/me/services": () => [200, none], "GET /api/me/journal": () => [200, none], "GET /api/me/files": () => [200, { ...none, used: 0, quota: 1, max_file: 1 }],
    "GET /api/contributions": () => [200, none], "GET /api/me/invites": () => [200, none], "GET /api/me/devices": () => [200, none] } });
  assert.deepEqual(p.errors, []);
  assert.match(p.text(), /Public entries appear on your public page while the page and its section «Journal» are on; private ones stay with your account\./);
  assert.match(p.text(), /Public, if your public page is on: your profile page with name/);
  // Dritte Runde: die Liste ist vollständig (Stand, Datum, veröffentlichte Module und öffentliche Dateien fehlten), und
  // eine öffentliche Datei ist über ihren Verweis offen, ob die Seite an ist oder aus.
  assert.match(p.text(), /your profile page with name, standing, picture, organisation, role, the one line about you, the biography and the place in every language you give them, the public e-mail if you set one, website, the address of your portfolio, your links, your works and papers, languages, the date you joined, your published modules, and the journal entries and files you mark public\./);
  // 028: die Liste nennt auch Links und Werke, und sie sagt, was eine Organisationsseite und ein ausgeschalteter Abschnitt ändern.
  assert.match(p.text(), /A page that presents an organisation says so, says that entrosana has not checked it, and leaves out organisation and role; a section you switch off is left out\./);
  assert.match(p.text(), /Public either way: modules published under your name; a file you mark public, for anyone who has its link; points as a count, never by name\./);
  assert.doesNotMatch(p.text(), /nobody else can open your profile|Public: your profile page|Public entries appear on your profile page/);
});

// Zweite Runde, Nachtrag zu C6: seit die öffentliche Seite eine Wahl ist, stimmt «Visible on my public page» für eine
// Datei nicht mehr. Eine öffentliche Datei hat einen Verweis, den jeder öffnen kann, ob die Seite an ist oder aus;
// wer die Seite aus hat und das Häkchen setzt, durfte glauben, die Datei bleibe unter sich.
test("kontoseite: «öffentlich» heisst bei einer datei der verweis, nicht die seite", async () => {
  const me = { id: 3, kind: "email", email: "anna@example.org", name: "Anna Meier", created: "2026-12-01T10:00:00.000Z", roles: [], standing: "collector", slug: "anna_meier", ui_lang: null, public_page: false,
    profile: { org: "", role: "", about: "", bio: "", place: "", contact: "", website: "", langs: [] }, avatar: null, application: null };
  const file = (id, name, pub) => ({ id, name, label: "", type: "application/pdf", size: 1000, public: pub, created: "2026-12-20T10:00:00.000Z", sha256: "x", url: `/api/files/3/${id}/${name}` });
  const p = await page({ script: "assets/me.js", hosts: ["me"], store: signedIn("collector"), api: { "GET /api/me": () => [200, me],
    "GET /api/me/services": () => [200, none], "GET /api/me/journal": () => [200, none],
    "GET /api/me/files": () => [200, { ok: true, items: [file(1, "offen.pdf", true), file(2, "privat.pdf", false)], used: 2000, quota: 419430400, max_file: 52428800, where: "on the platform's server in Switzerland" }],
    "GET /api/contributions": () => [200, none], "GET /api/me/invites": () => [200, none], "GET /api/me/devices": () => [200, none] } });
  assert.deepEqual(p.errors, []);
  assert.equal(p.withText(/^public$/).length, 1, "die Marke «public» an der öffentlichen Datei fehlt"); assert.equal(p.withText(/^private$/).length, 1);
  p.withText(/^Edit$/, "button")[0].click();
  assert.equal(p.withText(/^Public: anyone with the link can open it$/, "span").length, 1, "der Schalter der Datei sagt nicht, was «öffentlich» heisst");
  assert.doesNotMatch(p.text(), /Visible on my public page|visible on your page/); assert.equal(p.withText(/^on your page$/).length, 0);
});

// Zweite Runde (C12): ein Verweis, der nicht mehr geht, bekam immer denselben Satz («already used, or older than an
// hour»), auch eine nichtige Einladung, und gleich darunter stand «works for 20 minutes».
test("kontoseite: jede art von verweis, der nicht mehr geht, bekommt ihren eigenen, wahren satz", async () => {
  const say = async (reason) => (await page({ script: "assets/me.js", hosts: ["me"], search: "?verify=abc", api: { "GET /api/verify": () => [410, { error: "x", reason }] } })).text();
  assert.match(await say("void"), /This invitation no longer works: this address has an account already\. Ask for a sign-in link below\./);
  assert.match(await say("used"), /This link was already used; a link works once\. Ask for a new one below\./);
  assert.match(await say("expired"), /This link has expired\. Ask for a new one below\./);
  assert.match(await say("unknown"), /This link does not work\. Ask for a new one below\./);
  assert.match(await say(undefined), /This link does not work\. Ask for a new one below\./);
  for (const r of ["void", "used", "expired", "unknown"]) assert.doesNotMatch(await say(r), /older than an hour/);
});

test("karten der module und liste des teams: ein name ist nur dort ein verweis, wo es eine öffentliche seite gibt", async () => {
  // /modules: die Zeile der Beitragenden unter einer Karte.
  const catalogue = { modules: { title: "Modules", tracks: [{ id: "available", name: "Available now", short: "self-implementation" }],
    list: [{ slug: "ein-modul", by: "Frieda Früher", track: "available", area: "social", updated: "2026-09-09", state: "development", title: "Ein Modul", who: "social · 9 slides", lede: "Worum es geht.", meta: "open to build on it" }] } };
  let p = await page({ script: "assets/cards.js", globals: { __catalogue: catalogue },
    prepare: (body, make) => { body.appendChild(make("div", { "data-area-tabs": "" })); body.appendChild(make("div", { "data-area-panel": "" })); },
    api: { "GET /api/modules/meta": () => [200, { items: { "ein-modul": { contributors: [{ id: 4, name: "Frieda Früher", page: true }, { id: 9, name: "Leo Leise", page: false }], points: 3 } } }] } });
  assert.deepEqual(p.errors, []); assert.deepEqual(p.unanswered, []);
  const who = (re) => p.withText(re).map(n => [n.tag, n.href || null]);
  assert.match(p.all(n => n.className === "mcard__contact")[0].textContent, /^Contributors: Frieda Früher, Leo Leise/);
  assert.deepEqual(who(/^Frieda Früher$/), [["a", "/p/4"]]); assert.deepEqual(who(/^Leo Leise$/), [["span", null]]);
  // /review?tab=members: Name und Knopf «Profile».
  const row = { kind: "email", created: "2026-12-01T10:00:00.000Z", roles: [], standing: "collector", profile: {} };
  p = await page({ script: "assets/review.js", hosts: ["review"], search: "?tab=members", store: signedIn("owner"), api: { "GET /api/actors": () => [200, { ok: true, items: [
    { ...row, id: 4, email: "frieda@example.org", name: "Frieda Früher", public_page: true },
    { ...row, id: 9, email: "leo@example.org", name: "Leo Leise", public_page: false },
    { ...row, id: 11, email: "ohne@example.org", name: null, public_page: true }] }] } });
  assert.deepEqual(p.errors, []); assert.deepEqual(p.unanswered, []);
  const who2 = (re) => p.withText(re).map(n => [n.tag, n.href || null]);
  assert.deepEqual(who2(/^Frieda Früher$/), [["a", "/p/4"]]); assert.deepEqual(who2(/^Leo Leise$/), [["span", null]]); assert.deepEqual(who2(/^\(no name yet\)$/), [["span", null]]);
  assert.deepEqual(who2(/^Profile$/), [["a", "/p/4"]]);
  assert.equal(p.withText(/^no public page$/, "span").length, 2);
});
