// account-budget.test.mjs — ein Konto, eine Stunde, ein Topf für alles, was eine Zeile in die Kette schreibt
// (2026-12-27, vierte Runde, N1b; Befund der dritten unabhängigen Prüfung).
//   Mit einer Sitzung, die jeder mit einer Anmeldung bekommt, schrieben 400 von 400 Aufrufen eine Zeile, 800 bis 2500
//   in der Sekunde: Export, Profil speichern, «andere Geräte abmelden», Bild setzen, Bild entfernen. Keine Grenze.
// Jetzt: 120 je Stunde für ein gewöhnliches Konto, 1200 für Eigentümer und Prüfende. Ist der Topf leer, antwortet der
// Aufruf 429, und nichts ist geschrieben oder geändert. Das Abmelden und das Löschen des Kontos hängen nicht daran.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { issueToken } from "../auth.mjs";
import { up, waitFor } from "./api-stand-in.mjs";

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3, 4]).toString("base64");
const CHANGES = { error: "too many changes this hour; try again later" };
const proposal = (email) => ({ email, name: "Vera Voll", title: "Ein Modul", area: "social", summary: "Was es tut, in einem Satz, der lang genug ist.", age_ok: true });
async function many(n, fn) {
  const by = {};
  for (let i = 0; i < n; i += 20) for (const r of await Promise.all(Array.from({ length: Math.min(20, n - i) }, (_, k) => fn(i + k)))) by[r.s] = (by[r.s] || 0) + 1;
  return by;
}
const kinds = (lines) => { const by = {}; for (const l of lines) by[l.kind] = (by[l.kind] || 0) + 1; return by; };
const mine = (s, id) => s.lines().filter((l) => l.actor_id === id);
// Den Topf eines Kontos leeren: so viele Profilspeicherungen, wie er fasst.
const empty = async (s, x, n = 120) => assert.deepEqual(await many(n, (i) => s.call("PATCH", "/api/me", { about: "Stand " + i }, x.token)), { 200: n });
// Alles, was der Dienst hält: jede Tabelle (ohne «zuletzt benutzt» der Sitzungen, das jede Anfrage setzt), der Katalog,
// die Dateien der Konten, die Zahl der Briefe.
function everything(s) {
  const tables = s.read((db) => Object.fromEntries(db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all().map(({ name }) =>
    [name, db.prepare(`SELECT * FROM ${name} ORDER BY rowid`).all().map((r) => { if (name === "actor_tokens") delete r.last_used; return r; })])));
  const files = existsSync(join(s.dir, "files")) ? readdirSync(join(s.dir, "files"), { recursive: true }).sort() : [];
  return JSON.stringify({ tables, files, catalogue: s.catalogue(), mails: s.mails().length }, (k, v) => v instanceof Uint8Array ? Buffer.from(v).toString("hex") : v);
}

test("400 aufrufe mit einer sitzung, für export, profil, bild und «andere geräte abmelden»: 120 zeilen in der stunde", async () => {
  const s = await up({ prepare: (db, { account }) => ({ anna: account("anna@example.org", "Anna Meier") }) });
  try {
    const t = s.anna.token;
    assert.deepEqual(await many(400, (i) => s.call("PATCH", "/api/me", { about: "Stand " + i }, t)), { 200: 120, 429: 280 });
    assert.deepEqual(await many(400, () => s.call("GET", "/api/me/export", undefined, t)), { 429: 400 });
    assert.deepEqual(await many(400, () => s.call("POST", "/api/me/avatar", { data: PNG }, t)), { 429: 400 });
    assert.deepEqual(await many(400, () => s.call("DELETE", "/api/me/avatar", undefined, t)), { 429: 400 });
    // «Andere Geräte abmelden» wird nie abgewiesen; gibt es keines, endet keine Sitzung, und es entsteht keine Zeile.
    assert.deepEqual(await many(400, () => s.call("DELETE", "/api/me/devices", undefined, t)), { 200: 400 });
    assert.deepEqual(kinds(s.lines().filter((l) => l.kind !== "bootstrap")), { "profile.update": 120 });
    const r = await s.call("PATCH", "/api/me", { about: "danach" }, t);
    assert.deepEqual([r.s, r.j], [429, CHANGES]);
    const me = (await s.call("GET", "/api/me", undefined, t)).j;
    assert.match(me.profile.about, /^Stand \d+$/); assert.equal(me.avatar, null);
    // Lesen kostet nichts und geht weiter; ein anderes Konto hat seinen eigenen Topf.
    assert.equal((await s.call("GET", "/api/me/journal", undefined, t)).s, 200);
  } finally { await s.down(); s.clean(); }
});

// Ein Konto mit allem, woran die Aufrufe der Tabelle unten etwas ändern.
function person(db, account, now, email, name) {
  const a = account(email, name);
  const ins = (sql, ...args) => Number(db.prepare(sql).run(...args).lastInsertRowid);
  const j = [1, 2].map((n) => ins("INSERT INTO journal(actor_id, text, public, created) VALUES (?,?,0,?)", a.id, "Eintrag " + n, now));
  const f = [1, 2].map((n) => ins("INSERT INTO files(actor_id, name, ext, type, size, sha256, public, created, label) VALUES (?,?,'txt','text/plain; charset=utf-8',5,'',0,?,'')", a.id, `datei${n}.txt`, now));
  const v = [1, 2].map((n) => ins("INSERT INTO services(actor_id, name, kind, hook_hash, created, updated) VALUES (?,?,'webhook',?,?,?)", a.id, "Dienst " + n, `hook-${a.id}-${n}`, now, now));
  const c = ["confirmed", "confirmed", "published"].map((status, n) => ins("INSERT INTO contributions(kind,status,actor_id,title,area,summary,created,confirmed,attribution,slug) VALUES ('module',?,?,?,'social','Worum es geht.',?,?,'keep',?)",
    status, a.id, "Titel " + n, now, now, status === "published" ? "eigenes-" + a.id : null));
  db.prepare("INSERT INTO module_contributors(slug, actor_id, added, added_by) VALUES ('probe-modul', ?, ?, ?)").run(a.id, now, a.id);
  return { ...a, j, f, v, c };
}
// Jeder Aufruf eines gewöhnlichen Kontos, der eine Zeile in die Kette schreibt: Name, Antwort bei vollem Topf, Aufruf.
const table = (s, x, karl) => [
  ["PATCH /api/me", 200, () => s.call("PATCH", "/api/me", { place: "Basel" }, x.token)],
  ["POST /api/me/avatar", 200, () => s.call("POST", "/api/me/avatar", { data: PNG }, x.token)],
  ["DELETE /api/me/avatar", 200, () => s.call("DELETE", "/api/me/avatar", undefined, x.token)],
  ["GET /api/me/export", 200, () => s.call("GET", "/api/me/export", undefined, x.token)],
  ["POST /api/me/journal", 201, () => s.call("POST", "/api/me/journal", { text: "Neu" }, x.token)],
  ["PATCH /api/me/journal/:id", 200, () => s.call("PATCH", "/api/me/journal/" + x.j[0], { text: "Anders" }, x.token)],
  ["DELETE /api/me/journal/:id", 200, () => s.call("DELETE", "/api/me/journal/" + x.j[1], undefined, x.token)],
  ["PUT /api/me/files", 201, () => s.raw("PUT", "/api/me/files", { token: x.token, headers: { "X-File-Name": "neu.txt", "Content-Type": "text/plain" }, body: "hallo" })],
  ["PATCH /api/me/files/:id", 200, () => s.call("PATCH", "/api/me/files/" + x.f[0], { label: "Titel" }, x.token)],
  ["DELETE /api/me/files/:id", 200, () => s.call("DELETE", "/api/me/files/" + x.f[1], undefined, x.token)],
  ["POST /api/me/services", 200, () => s.call("POST", "/api/me/services", { name: "Neuer Dienst", check: "webhook:" }, x.token)],
  ["POST /api/me/services/:id/rotate", 200, () => s.call("POST", `/api/me/services/${x.v[0]}/rotate`, undefined, x.token)],
  ["DELETE /api/me/services/:id", 200, () => s.call("DELETE", "/api/me/services/" + x.v[1], undefined, x.token)],
  ["POST /api/me/invites", 200, () => s.call("POST", "/api/me/invites", { email: `gast-${x.id}@example.net` }, x.token)],
  ["POST /api/me/apply", 202, () => s.call("POST", "/api/me/apply", { text: "Ich möchte beitragen, weil ich Material habe." }, x.token)],
  ["POST /api/requests (mit Sitzung)", 202, () => s.call("POST", "/api/requests", { name: "Vera", email: x.email, kind: "other", text: "Eine Anfrage mit Worten." }, x.token)],
  ["POST /api/contributions (eigene Adresse)", 202, () => s.call("POST", "/api/contributions", proposal(x.email), x.token)],
  ["DELETE /api/contributions/:id", 200, () => s.call("DELETE", "/api/contributions/" + x.c[1], undefined, x.token)],
  ["PATCH /api/contributions/:id {attribution}", 200, () => s.call("PATCH", "/api/contributions/" + x.c[2], { attribution: "remove" }, x.token)],
  ["PATCH /api/contributions/:id {withdrawn}", 200, () => s.call("PATCH", "/api/contributions/" + x.c[0], { status: "withdrawn" }, x.token)],
  ["PATCH /api/me/modules/:slug", 200, () => s.call("PATCH", "/api/me/modules/probe-modul", { lede: "Ein anderer Satz." }, x.token)],
  ["POST /api/me/modules/:slug/contributors", 200, () => s.call("POST", "/api/me/modules/probe-modul/contributors", { email: karl.email }, x.token)],
  ["DELETE /api/me/modules/:slug/contributors/:id", 200, () => s.call("DELETE", "/api/me/modules/probe-modul/contributors/" + karl.id, undefined, x.token)],
];
// Die Arten von Zeilen, die diese Aufrufe für das Konto schreiben, wenn sie durchgehen.
const KINDS = ["profile.update", "profile.avatar", "export", "journal.add", "journal.edit", "journal.delete", "file.add", "file.change", "file.delete", "service.add", "service.rotate", "service.remove",
  "invite.sent", "application.open", "request.received", "contribution.confirmed", "contribution.deleted", "attribution", "contribution.withdrawn", "module.edit", "module.contributor"];

test("ist der topf leer, antwortet jeder aufruf, der eine zeile schriebe, 429, und nichts ist geschrieben oder geändert", async () => {
  const s = await up({ prepare: (db, { account, now }) => ({ karl: account("karl@example.org", "Karl Karte", { role: "contributor" }),
    voll: person(db, account, now, "voll@example.org", "Vera Voll"), frei: person(db, account, now, "frei@example.org", "Frieda Frei") }) });
  try {
    await empty(s, s.voll);
    const before = everything(s);
    // Was etwas zurücknimmt, geht auch bei leerem Topf (der Test darunter); alles andere wird abgewiesen.
    const refused = table(s, s.voll, s.karl).filter(([n]) => !(n.startsWith("DELETE ") && n !== "DELETE /api/me/avatar") && !/\{(attribution|withdrawn)\}$/.test(n)); assert.equal(refused.length, 16);
    for (const [name, , call] of refused) { const r = await call(); assert.deepEqual([r.s, r.j], [429, CHANGES], name); }
    assert.equal(everything(s), before, "ein abgewiesener Aufruf hat etwas geschrieben oder geändert");
    assert.deepEqual(kinds(mine(s, s.voll.id)), { "profile.update": 120 });
    // Dieselben Aufrufe eines Kontos mit vollem Topf gehen durch, jeder mit seiner Zeile: die Tabelle prüft, was sie nennt.
    for (const [name, status, call] of table(s, s.frei, s.karl)) { const r = await call(); assert.equal(r.s, status, name + ": " + JSON.stringify(r.j)); }
    await waitFor(() => s.mails().some((m) => m.to === `gast-${s.frei.id}@example.net`), "die Einladung");
    assert.deepEqual(Object.keys(kinds(mine(s, s.frei.id))).sort(), [...KINDS].sort());
    assert.equal(mine(s, s.frei.id).length, 23);
    // Eine eigene Grenze der Route gilt daneben weiter, mit ihrer eigenen Absage (hier: 60 neue Journaleinträge).
    assert.deepEqual(await many(70, () => s.call("POST", "/api/me/journal", { text: "Noch einer" }, s.frei.token)), { 201: 59, 429: 11 });
    assert.deepEqual((await s.call("POST", "/api/me/journal", { text: "Noch einer" }, s.frei.token)).j, { error: "too many entries this hour" });
  } finally { await s.down(); s.clean(); }
});

// Befund R1 der fünften Prüfung: mit einer fremden Sitzung liess sich eine Seite einschalten, eine Datei und ein Eintrag öffentlich
// machen und der Topf leeren; die Person konnte danach eine Stunde lang nichts davon zurücknehmen.
test("etwas zurücknehmen geht auch bei leerem topf, und nur das", async () => {
  const s = await up({ prepare: (db, { account, now }) => { const x = person(db, account, now, "xenia@example.org", "Xenia Xanten"), karl = account("karl@example.org", "Karl Karte", { role: "contributor" });
    db.prepare("INSERT INTO module_contributors(slug, actor_id, added, added_by) VALUES ('probe-modul', ?, ?, ?)").run(karl.id, now, x.id); return { x, karl }; } });
  try {
    const { x } = s, go = (m, path, body) => s.call(m, path, body, x.token);
    for (const [m, path, body] of [["PATCH", "/api/me", { public_page: true }], ["PATCH", "/api/me/journal/" + x.j[0], { public: true }], ["PATCH", "/api/me/files/" + x.f[0], { public: true }], ["POST", "/api/me/avatar", { data: PNG }]])
      assert.equal((await go(m, path, body)).s, 200, path);
    await empty(s, x, 116);
    const n = mine(s, x.id).length;
    // Wer zurücknimmt und zugleich etwas anderes ändert, oder wieder einschaltet, wird abgewiesen, und nichts ändert sich.
    for (const [m, path, body] of [["PATCH", "/api/me", { public_page: false, about: "neu" }], ["PATCH", "/api/me/journal/" + x.j[0], { public: false, text: "neu" }], ["PATCH", "/api/me/files/" + x.f[0], { public: false, label: "neu" }]])
      assert.deepEqual((await go(m, path, body)).j, CHANGES, path);
    assert.equal(mine(s, x.id).length, n);
    for (const [m, path, body] of [["PATCH", "/api/me", { public_page: false }], ["PATCH", "/api/me/journal/" + x.j[0], { public: false }], ["DELETE", "/api/me/journal/" + x.j[1]],
      ["PATCH", "/api/me/files/" + x.f[0], { public: false }], ["DELETE", "/api/me/files/" + x.f[1]], ["DELETE", "/api/me/avatar"]])
      assert.equal((await go(m, path, body)).s, 200, m + " " + path);
    assert.equal(mine(s, x.id).length, n + 6, "jede Rücknahme hat ihre Zeile");
    // Zweimal dasselbe ist keine Rücknahme mehr; wieder einschalten auch nicht. So bleibt die Zahl der Zeilen am Topf hängen.
    for (const [m, path, body] of [["PATCH", "/api/me", { public_page: false }], ["PATCH", "/api/me", { public_page: true }], ["PATCH", "/api/me/journal/" + x.j[0], { public: true }], ["PATCH", "/api/me/files/" + x.f[0], { public: true }], ["DELETE", "/api/me/avatar"]])
      assert.equal((await go(m, path, body)).s, 429, m + " " + path);
    assert.equal(mine(s, x.id).length, n + 6);
    // Sechste Prüfung, F4: auch diese nehmen etwas zurück. Jede geht einmal und schreibt ihre Zeile, die zweite Rücknahme derselben Sache nicht.
    const more = [["DELETE", "/api/me/services/" + x.v[0], undefined, 404], ["PATCH", "/api/contributions/" + x.c[0], { status: "withdrawn" }, 409], ["DELETE", "/api/contributions/" + x.c[1], undefined, 404],
      ["PATCH", "/api/contributions/" + x.c[2], { attribution: "remove" }, 429], ["DELETE", "/api/me/modules/probe-modul/contributors/" + s.karl.id, undefined, 404]];
    // Niemanden wegzunehmen schreibt keine Zeile: sonst wäre das der Aufruf, der bei leerem Topf beliebig viele schriebe.
    for (let i = 0; i < 5; i++) assert.equal((await go("DELETE", "/api/me/modules/probe-modul/contributors/999")).s, 404);
    assert.equal(mine(s, x.id).length, n + 6);
    for (const [m, path, body] of more) { const r = await go(m, path, body); assert.equal(r.s, 200, m + " " + path + ": " + JSON.stringify(r.j)); }
    assert.equal(mine(s, x.id).length, n + 11, "jede dieser Rücknahmen hat ihre Zeile");
    for (const [m, path, body, again] of more) assert.equal((await go(m, path, body)).s, again, "zum zweiten Mal: " + m + " " + path);
    assert.equal((await go("PATCH", "/api/contributions/" + x.c[2], { attribution: "keep" })).s, 429, "den Namen wieder hinzusetzen ist keine Rücknahme");
    assert.equal(mine(s, x.id).length, n + 11);
  } finally { await s.down(); s.clean(); }
});

test("abmelden und das konto löschen hängen nicht am topf: sie werden nie abgewiesen und zählen nicht", async () => {
  const s = await up({ prepare: (db, { account }) => {
    const anna = account("anna@example.org", "Anna Meier"), bea = account("bea@example.org", "Bea Beispiel");
    return { anna, bea, other: [issueToken(db, anna.id).token, issueToken(db, anna.id).token, issueToken(db, anna.id).token] };
  } });
  try {
    await empty(s, s.anna); await empty(s, s.bea);
    assert.equal((await s.call("PATCH", "/api/me", { about: "danach" }, s.anna.token)).s, 429);
    // Ein einzelnes anderes Gerät, dann alle anderen: beides geht, und jede Sitzung, die endet, hat ihre Zeile.
    const devices = (await s.call("GET", "/api/me/devices", undefined, s.anna.token)).j.items;
    assert.equal(devices.length, 4);
    assert.equal((await s.call("DELETE", "/api/me/devices/" + devices.find((d) => !d.current).id, undefined, s.anna.token)).s, 200);
    assert.deepEqual((await s.call("DELETE", "/api/me/devices", undefined, s.anna.token)).j, { ok: true, removed: 2 });
    for (const t of s.other) assert.equal((await s.call("GET", "/api/me", undefined, t)).s, 401);
    // Noch einmal: nichts mehr abzumelden, also keine Zeile, so oft der Aufruf auch kommt.
    for (let i = 0; i < 30; i++) assert.deepEqual((await s.call("DELETE", "/api/me/devices", undefined, s.anna.token)).j, { ok: true, removed: 0 });
    assert.deepEqual(mine(s, s.anna.id).filter((l) => l.kind.startsWith("signout")).map((l) => [l.kind, l.text]), [["signout.device", "one device signed out"], ["signout.all", "2 device(s) signed out"]]);
    // Dieses Gerät abmelden (Bea), und das Konto löschen (Anna): beides bei leerem Topf.
    assert.deepEqual((await s.call("DELETE", "/api/me/token", undefined, s.bea.token)).j, { ok: true, revoked: 1 });
    assert.equal((await s.call("GET", "/api/me", undefined, s.bea.token)).s, 401);
    assert.deepEqual(mine(s, s.bea.id).filter((l) => l.kind !== "profile.update").map((l) => [l.kind, l.text]), [["signout", "token revoked"]]);
    const gone = await s.call("DELETE", "/api/me", { account: s.anna.email }, s.anna.token);
    assert.deepEqual([gone.s, gone.j.ok], [200, true]);
    assert.equal(mine(s, s.anna.id).at(-1).kind, "erase");
    assert.equal(s.read((db) => db.prepare("SELECT email FROM actors WHERE id = ?").get(s.anna.id).email), null);
  } finally { await s.down(); s.clean(); }
});

test("ein teamkonto hat 1200 in der stunde, auch die konsole; darüber weisen auch seine entscheide ab, ausser es nimmt ein modul zurück", async () => {
  const s = await up({ prepare: (db, { account, now }) => {
    const olga = account("olga@example.org", "Olga Owner", { role: "owner" }), otto = account("otto@example.org", "Otto Owner", { role: "owner" });
    const beate = account("beate@example.org", "Beate Beitrag", { role: "contributor" }), sam = account("sam@example.org", "Sam Sammler");
    const ins = (sql, ...args) => Number(db.prepare(sql).run(...args).lastInsertRowid);
    const application = ins("INSERT INTO applications(actor_id, text, created) VALUES (?,?,?)", sam.id, "Ich möchte beitragen, weil ich Material habe.", now);
    const request = ins("INSERT INTO requests(name, email, kind, text, created) VALUES ('Rita','rita@example.org','other','Eine Anfrage mit Worten.',?)", now);
    const c = [["confirmed", null, null], ["admitted", otto.id, null], ["published", otto.id, "probe-modul"]].map(([status, by, slug], n) =>
      ins("INSERT INTO contributions(kind,status,actor_id,title,area,summary,created,confirmed,decided,decided_by,attribution,slug) VALUES ('module',?,?,?,'social','Worum es in diesem Modul geht, in genug Worten.',?,?,?,?,'keep',?)",
        status, beate.id, "Titel " + n, now, now, by ? now : null, by, slug));
    return { olga, otto, application, request, c };
  } });
  const decisions = (x) => [
    ["PATCH /api/applications/:id", () => s.call("PATCH", "/api/applications/" + s.application, { outcome: "declined", reason: "Diesmal nicht." }, x.token)],
    ["PATCH /api/requests/:id", () => s.call("PATCH", "/api/requests/" + s.request, { handled: true }, x.token)],
    ["PATCH /api/contributions/:id {reviewing}", () => s.call("PATCH", "/api/contributions/" + s.c[0], { status: "reviewing", reason: "Wir sehen es an." }, x.token)],
    ["PATCH /api/contributions/:id {published}", () => s.call("PATCH", "/api/contributions/" + s.c[1], { status: "published", reason: "Passt gut." }, x.token)],
    ["PATCH /api/contributions/:id {admitted}", () => s.call("PATCH", "/api/contributions/" + s.c[2], { status: "admitted", reason: "Vorerst zurück." }, x.token)],
  ];
  try {
    assert.deepEqual(await many(1250, (i) => s.call("PATCH", "/api/me", { about: "Stand " + i }, s.olga.token)), { 200: 1200, 429: 50 });
    const before = everything(s);
    for (const [name, call] of decisions(s.olga).slice(0, 4)) { const r = await call(); assert.deepEqual([r.s, r.j], [429, CHANGES], name); }
    assert.equal(everything(s), before, "ein abgewiesener Entscheid hat etwas geschrieben oder geändert");
    for (const [name, call] of decisions(s.otto).slice(0, 4)) { const r = await call(); assert.equal(r.s, 200, name + ": " + JSON.stringify(r.j)); }
    assert.deepEqual(Object.keys(kinds(mine(s, s.otto.id))).sort(), ["application.declined", "contribution.reviewing", "publish", "request.handled"]);
    // Ein Modul aus dem Katalog nehmen geht auch mit leerem Topf (sechste Prüfung, F4).
    const back = await decisions(s.olga)[4][1](); assert.equal(back.s, 200, JSON.stringify(back.j)); assert.equal(mine(s, s.olga.id).at(-1).kind, "unpublish");
    // Die Konsole handelt mit der Marke des Dienstes als Prüfende: derselbe Topf von 1200.
    const token = readFileSync(join(s.dir, ".config", "entrosana-api.token"), "utf8").trim();
    const flip = (i) => s.raw("PATCH", "/api/requests/" + s.request, { headers: { "X-Entrosana-Token": token, "Content-Type": "application/json" }, body: JSON.stringify({ handled: i % 2 === 0 }) });
    assert.deepEqual(await many(1210, flip), { 200: 1200, 429: 10 });
  } finally { await s.down(); s.clean(); }
});

test("die gewöhnliche stunde eines menschen wird nirgends abgewiesen", async () => {
  const s = await up({ prepare: (db, { account }) => ({ anna: account("anna@example.org", "Anna Meier") }) });
  try {
    const t = s.anna.token, answers = [];
    const go = async (r) => { answers.push((await r).s); };
    for (let i = 0; i < 20; i++) await go(s.call("PATCH", "/api/me", { about: "Fassung " + i, place: "Basel" }, t));      // das Profil, zwanzigmal gespeichert
    for (let i = 0; i < 10; i++) await go(s.call("PATCH", "/api/me", { public_page: i % 2 === 0 }, t));                    // der Schalter der öffentlichen Seite, zehnmal
    for (let i = 0; i < 5; i++) await go(s.raw("PUT", "/api/me/files", { token: t, headers: { "X-File-Name": `blatt-${i}.txt`, "Content-Type": "text/plain" }, body: "Inhalt " + i }));
    await go(s.call("POST", "/api/me/avatar", { data: PNG }, t));
    for (let i = 0; i < 3; i++) await go(s.call("POST", "/api/me/journal", { text: "Heute " + i }, t));
    await go(s.call("GET", "/api/me/export", undefined, t));
    assert.deepEqual(answers.filter((a) => a >= 400), [], "abgewiesen: " + answers.join(" "));
    assert.equal(answers.length, 40); assert.equal(mine(s, s.anna.id).length, 40);
    // Danach ist noch Platz für doppelt so viel.
    assert.deepEqual(await many(80, (i) => s.call("PATCH", "/api/me", { about: "Weiter " + i }, t)), { 200: 80 });
    assert.equal((await s.call("PATCH", "/api/me", { about: "zu viel" }, t)).s, 429);
  } finally { await s.down(); s.clean(); }
});
