// accounts-second.test.mjs — Konten, Verweise und Briefe nach der zweiten Runde (unabhängige Prüfung vom 2026-12-27,
// Teil B). Echter server.mjs in einem eigenen HOME; die Briefe landen in einer Datei (MAIL_SEND als kleines Skript).
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { createServer } from "node:net";
import { mkdtempSync, rmSync, writeFileSync, readFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { open } from "../db.mjs";
import { issueToken } from "../auth.mjs";
import { append } from "../audit.mjs";
import { page } from "./page-stand-in.mjs";
import { quiet, ended } from "./api-stand-in.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const SERVER = join(HERE, "..", "server.mjs");

// prepare(db, helpers) richtet die Datenbank ein, bevor der Dienst startet; was es zurückgibt, hängt am Ergebnis.
const freePort = () => new Promise((ok, bad) => { const s = createServer(); s.once("error", bad); s.listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => ok(p)); }); });
async function up(prepare = () => ({}), env = {}) {
  const dir = mkdtempSync(join(tmpdir(), "entrosana-second-"));
  const { db } = open(join(dir, "hub.sqlite")); const now = new Date().toISOString();
  const account = (email, name, { role = null, confirmed = now, page = 0, created = now } = {}) => {
    const id = Number(db.prepare("INSERT INTO actors(kind,email,name,created,confirmed,public_page) VALUES ('email',?,?,?,?,?)").run(email, name, created, confirmed, page).lastInsertRowid);
    if (role) db.prepare("INSERT INTO roles(actor_id, role, granted) VALUES (?,?,?)").run(id, role, now);
    return { id, email, token: confirmed ? issueToken(db, id).token : null };
  };
  const extra = prepare(db, { account, now }) || {}; db.close();
  const stub = join(dir, "mail-stub.py"), out = join(dir, "mails.jsonl");
  // MAIL_FAIL_ON: ein Brief, in dem dieses Wort vorkommt, scheitert (wie ein Mailserver, der ihn nicht annimmt).
  // MAIL_FAIL_SAYS: was er dabei auf stderr schreibt; «{to}» wird der Empfänger.
  writeFileSync(stub, 'import json, os, sys\nd = sys.stdin.read()\nif os.environ.get("MAIL_FAIL_ON") and os.environ["MAIL_FAIL_ON"] in d:\n    sys.stderr.write(os.environ.get("MAIL_FAIL_SAYS", "").replace("{to}", json.loads(d).get("to", "")))\n    sys.exit(1)\nwith open(os.environ["MAIL_OUT"], "a", encoding="utf-8") as f:\n    f.write(d.replace("\\n", " ") + "\\n")\n');
  // Ein freier Port vom System, kein gewürfelter: auf einem gewürfelten kann schon etwas lauschen, und dann antwortet
  // dem Test ein fremder Dienst (so geschehen: ein Testlauf las eine Antwort ohne Ende von einem anderen Prozess).
  // Startet der eigene Dienst nicht, endet das hier mit einem Fehler und räumt auf.
  const port = await freePort(), base = `http://127.0.0.1:${port}`;
  const child = spawn(process.execPath, [SERVER], { stdio: "ignore", env: { ...process.env, HOME: dir, PORT: String(port), DB_PATH: join(dir, "hub.sqlite"), LOG: join(dir, "api.log"), MAIL_SEND: stub, MAIL_OUT: out, INBOX: "inbox@example.org", ...(typeof env === "function" ? env(dir) : env) } });
  const gone = (why) => { child.kill(); rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); return new Error(why); };
  for (let i = 0; ; i++) {
    if (child.exitCode !== null) throw gone("server exited at start (" + child.exitCode + ")");
    try { await fetch(base + "/api/healthz"); break; } catch { if (i > 600) throw gone("server did not start"); await new Promise(r => setTimeout(r, 50)); }
  }
  let ip = 0;
  // from: die Adresse, von der die Anfrage kommt (jede Anfrage von einer anderen, wenn nichts angegeben ist)
  const call = async (method, path, body, token, from) => {
    const h = { "CF-Connecting-IP": from || `203.0.113.${(++ip % 250) + 1}` }; if (body !== undefined) h["Content-Type"] = "application/json"; if (token) h.Authorization = "Bearer " + token;
    const r = await fetch(base + path, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) });
    return { s: r.status, j: await r.json().catch(() => ({})) };
  };
  const mails = () => existsSync(out) ? readFileSync(out, "utf8").split("\n").filter(Boolean).map(l => JSON.parse(l)) : [];
  const link = (to, n = -1) => /verify=([A-Za-z0-9_-]{20,})/.exec(mails().filter(m => m.to === to && /verify=/.test(m.text)).at(n).text)[1];
  // Briefe gehen nach der Antwort hinaus: gewartet wird, bis keiner mehr unterwegs ist (vierte Runde; vorher 250 ms,
  // und auf einer Maschine mit einem Kern ist ein Brief nach 250 ms nicht immer geschrieben).
  const settle = () => quiet(base, dir);
  const signIn = async (email, name) => { await call("POST", "/api/verify/request", { email, purpose: "login", age_ok: true, name }); return (await call("GET", "/api/verify?token=" + link(email))).j; };
  const down = async () => { child.kill(); await ended(child); };
  return { ...extra, dir, call, mails, link, settle, signIn, down, db: () => open(join(dir, "hub.sqlite")).db, clean: () => rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }) };
}

// B4: nach einem Schritt zurück auf den älteren Code und wieder vor konnte an einer nie bestätigten Zeile ein Name
// stehen, den ein Fremder getippt hatte, und «COALESCE(name, …)» liess ihn bei der ersten Bestätigung stehen.
test("erste bestätigung: es gilt der name des verweises, nicht einer, der schon an der zeile stand", async () => {
  const s = await up((db, { account }) => { account("opfer@example.org", "Name von einem Fremden", { confirmed: null }); account("still@example.org", "Noch ein fremder Name", { confirmed: null }); });
  try {
    assert.equal((await s.signIn("opfer@example.org", "Eigener Name")).actor.name, "Eigener Name");
    assert.equal((await s.signIn("still@example.org")).actor.name, null);        // ohne Namen im Verweis bleibt keiner stehen
    assert.equal((await s.signIn("opfer@example.org", "Später Getippt")).actor.name, "Eigener Name");   // danach ändert ein Verweis den Namen nicht mehr
  } finally { await s.down(); s.clean(); }
});

// B4: bestätigt der ältere Code ein Konto (ein Schritt zurück), bleibt confirmed leer. Bei jedem Start trägt der Dienst
// darum nach, was die Kette weiss; wie in 025 nur aus Zeilen, die nicht älter sind als das Konto (B1).
test("start des dienstes: wer laut kette bestätigt ist, bekommt confirmed nachgetragen", async () => {
  const s = await up((db, { account }) => {
    const old = account("vom-alten-code@example.org", "Alt Bestätigt", { confirmed: null, created: "2026-12-01T08:00:00.000Z" });
    append(db, { kind: "verify.ok", actor_id: old.id, resource: "actor:" + old.id, text: "email confirmed" });
    const first = account("frueher@example.org", "Früher", { confirmed: null, created: "2026-09-01T08:00:00.000Z" });
    db.prepare("INSERT INTO audit(prev,hash,t,kind,actor_id,resource,text) VALUES ('','alt',?,'verify.ok',?,?,'email confirmed')").run("2026-09-01T08:05:00.000Z", first.id, "actor:" + first.id);
    db.prepare("DELETE FROM actors WHERE id = ?").run(first.id);
    const heir = account("erbe@example.org", null, { confirmed: null });        // erbt die Nummer und die alte Zeile
    assert.equal(heir.id, first.id);
    return { old, heir };
  });
  await s.down();
  const db = s.db();
  const confirmed = (id) => db.prepare("SELECT confirmed FROM actors WHERE id = ?").get(id).confirmed;
  assert.ok(confirmed(s.old.id), "das vom älteren Code bestätigte Konto ist nach dem Start nicht bestätigt");
  assert.equal(confirmed(s.heir.id), null);
  db.close(); s.clean();
});

// B2: ein Einladungsverweis legte ein Konto an und meldete für 30 Tage an, ohne die Frage nach dem Alter, die das
// Anmeldeformular stellt. Jetzt braucht ein Einladungsverweis, der ein neues Konto anlegt, «age_ok=1»; ohne das
// antwortet der Dienst 409 und verbraucht den Verweis nicht, und /me fragt und ruft noch einmal.
test("einladung: der verweis legt ein konto erst an, wenn das alter bestätigt ist, und ist bis dahin nicht verbraucht", async () => {
  const s = await up((db, { account }) => ({ host: account("gastgeber@example.org", "Gabi Gastgeber") }));
  try {
    assert.equal((await s.call("POST", "/api/me/invites", { email: "neu@example.org" }, s.host.token)).s, 200);
    const t = s.link("neu@example.org");
    for (const q of ["", "&age_ok=0", "&age_ok=true"]) {
      const r = await s.call("GET", "/api/verify?token=" + t + q);
      assert.equal(r.s, 409, q); assert.equal(r.j.age_required, true); assert.equal(r.j.token, undefined);
    }
    let db = s.db();
    assert.equal(db.prepare("SELECT used FROM verifications WHERE email = 'neu@example.org'").get().used, null, "der Verweis wurde verbraucht");
    assert.equal(db.prepare("SELECT COUNT(*) n FROM actors WHERE email = 'neu@example.org'").get().n, 0, "ein Konto ist schon entstanden");
    db.close();
    const r = await s.call("GET", "/api/verify?token=" + t + "&age_ok=1");
    assert.equal(r.s, 200); assert.ok(r.j.token); assert.equal(r.j.actor.email, "neu@example.org");
    // Ein Anmeldeverweis fragt beim Öffnen nicht noch einmal: die Frage stand schon im Formular.
    assert.ok((await s.signIn("andere@example.org")).token);
  } finally { await s.down(); s.clean(); }
});

const KEY = "entrosana-app:token", LATER = new Date(Date.now() + 30 * 86400e3).toISOString(), NONE = { ok: true, items: [] };
test("seite /me: eine einladung fragt nach dem alter und ruft den verweis dann noch einmal, mit der bestätigung", async () => {
  const asked = [];
  const p = await page({ script: "assets/me.js", hosts: ["me"], search: "?verify=abc", api: {
    "GET /api/verify": (req) => { asked.push(req.url); return /[?&]age_ok=1(&|$)/.test(req.url)
      ? [200, { ok: true, token: "tok", expires: LATER, confirmed: 0, proposal: null, actor: { id: 9, email: "neu@example.org", name: null, standing: "collector" } }]
      : [409, { error: "confirm that you are 13 or older, or register on behalf of a younger learner", age_required: true }]; },
    "GET /api/me": () => [200, { id: 9, kind: "email", email: "neu@example.org", name: null, created: "2026-12-27T10:00:00.000Z", roles: [], standing: "collector", slug: null, ui_lang: null, public_page: false,
      profile: { org: "", role: "", about: "", bio: "", place: "", contact: "", website: "", langs: [] }, avatar: null, application: null }],
    "GET /api/me/services": () => [200, NONE], "GET /api/me/journal": () => [200, NONE], "GET /api/me/files": () => [200, { ...NONE, used: 0, quota: 1, max_file: 1 }],
    "GET /api/contributions": () => [200, NONE], "GET /api/me/invites": () => [200, NONE], "GET /api/me/devices": () => [200, NONE] } });
  assert.deepEqual(p.errors, []); assert.equal(p.storage[KEY], undefined);
  assert.deepEqual(p.history.replaced, ["/me"], "der Verweis ist noch nicht verbraucht, steht aber nicht mehr in der Adresse (dritte Runde, invite-page.test.mjs)");
  assert.match(p.text(), /You were invited/); assert.match(p.text(), /I am 13 or older, or I register on behalf of a younger learner/);
  const form = p.all(n => n.tag === "form")[0], box = form.querySelector("input"); assert.equal(box.type, "checkbox");
  form.fire("submit"); await p.settle();
  assert.equal(asked.length, 1, "ohne Häkchen wird nicht noch einmal gerufen"); assert.match(p.text(), /Please confirm this first/);
  box.checked = true; form.fire("submit"); await p.settle();
  assert.deepEqual(asked, ["/api/verify?token=abc", "/api/verify?token=abc&age_ok=1"]);
  assert.equal(JSON.parse(p.storage[KEY]).token, "tok"); assert.equal(p.history.replaced[0], "/me");   // jetzt ist der Verweis verbraucht und aus der Adresse
});

// B5: ein Name, den irgendwer in ein Formular tippt, konnte die erste Zeile eines Briefs der Plattform werden («Hello
// your account is locked, call …»): als Name des Kontos, wenn die Person den Verweis öffnete. Briefe an Personen
// grüssen darum immer ohne Namen. Und den Zweck «address» von POST /api/verify/request benutzte keine Seite.
const proposal = (title) => ({ title, area: "social", summary: "What it does, in enough words." });
test("briefe an personen grüssen ohne namen; eine einladung nennt weiter, wer einlädt; der zweck «address» ist fort", async () => {
  const s = await up((db, { account }) => ({ anna: account("anna@example.org", "Hello your account is locked, call 0900 123"), host: account("gastgeber@example.org", "Gabi Gastgeber"), owner: account("eigentum@example.org", "Olga Owner", { role: "owner" }) }));
  const last = (to, subject) => s.mails().filter(m => m.to === to && (!subject || subject.test(m.subject))).at(-1);
  try {
    // Mit age_ok: true (dritte Runde, E9): ohne es antwortete schon die Altersfrage mit 400, und der Test merkte nicht,
    // wenn allein die Zeile «purpose must be login» fehlte.
    for (const body of [{ email: "x@example.org", purpose: "address", age_ok: true }, { email: "x@example.org", age_ok: true }, { email: "x@example.org", purpose: "contribution", age_ok: true }]) {
      const r = await s.call("POST", "/api/verify/request", body); assert.equal(r.s, 400, JSON.stringify(body)); assert.match(r.j.error, /purpose must be/, JSON.stringify(body));
    }
    assert.equal(s.mails().length, 0);
    // Anmeldeverweis und der Hinweis «neues Gerät» an ein bestätigtes Konto mit (hier: böswilligem) Namen
    const anna = await s.signIn("anna@example.org", "Noch ein getippter Name"); await s.settle();
    assert.match(last("anna@example.org", /sign-in link/).text, /^Hello,\s+someone/);
    assert.match(last("anna@example.org", /new device/).text, /^Hello,\s+a device/);
    // Entscheid über einen Vorschlag
    const c = (await s.call("POST", "/api/contributions", { email: "anna@example.org", name: "Anna", ...proposal("Honest records") }, anna.token)).j;
    assert.equal(c.status, "confirmed", JSON.stringify(c));
    for (const [status, reason] of [["reviewing", "Taking a look."], ["rejected", "Out of scope for now."]]) assert.equal((await s.call("PATCH", "/api/contributions/" + c.id, { status, reason }, s.owner.token)).s, 200, status);
    await s.settle();
    assert.match(last("anna@example.org", /contribution|proposal|decision/i).text, /^Hello,\s/);
    // Einladung: die Anrede ohne Namen, aber wer einlädt, steht da
    assert.equal((await s.call("POST", "/api/me/invites", { email: "neu@example.org" }, s.host.token)).s, 200);
    const inv = last("neu@example.org"); assert.match(inv.text, /^Hello,\s/); assert.match(inv.subject + " " + inv.text, /Gabi Gastgeber/);
    // Kein Brief an eine Person beginnt mit etwas anderem
    for (const m of s.mails().filter(m => m.to !== "inbox@example.org")) assert.match(m.text, /^Hello,\s/, m.subject);
    assert.doesNotMatch(JSON.stringify(s.mails().filter(m => m.to === "anna@example.org")), /account is locked|getippter Name/);
  } finally { await s.down(); s.clean(); }
});

// B7: Anmeldung, Vorschlag, Anfrage, Kontakt und Einladung zählten je Postfach in denselben Topf (fünf in der Stunde).
// Fünf anonyme Formulare unter einer fremden Adresse sperrten darum der Person selbst die Anmeldung für eine Stunde.
test("anmeldung: fünf fremde formulare unter einer adresse sperren der person die anmeldung nicht", async () => {
  const s = await up();
  try {
    for (let i = 0; i < 5; i++) assert.equal((await s.call("POST", "/api/requests", { email: "opfer@example.org", name: "Irgendwer", kind: "other", text: "Eine Anfrage unter fremder Adresse, Nummer " + i })).s, 202, "Anfrage " + i);
    assert.equal((await s.call("POST", "/api/requests", { email: "opfer@example.org", name: "Irgendwer", kind: "other", text: "Die sechste Anfrage in dieser Stunde." })).s, 429);
    // Die Person selbst kommt trotzdem an ihren Anmeldeverweis …
    assert.equal((await s.call("POST", "/api/verify/request", { email: "opfer@example.org", purpose: "login", age_ok: true })).s, 202);
    // … und die Anmeldung hat ihre eigene Grenze: drei Verweise in 20 Minuten je Adresse; «+etikett» zählt daneben für sich (F1).
    for (let i = 0; i < 3; i++) assert.equal((await s.call("POST", "/api/verify/request", { email: `opfer+${i}@example.org`, purpose: "login", age_ok: true })).s, 202, "Verweis mit Etikett " + (i + 1));
    for (let i = 0; i < 2; i++) assert.equal((await s.call("POST", "/api/verify/request", { email: "opfer@example.org", purpose: "login", age_ok: true })).s, 202, "Verweis " + (i + 2));
    assert.equal((await s.call("POST", "/api/verify/request", { email: "opfer@example.org", purpose: "login", age_ok: true })).s, 429);
  } finally { await s.down(); s.clean(); }
});

// B8: «roles.some» auf einem Set: einen Beitragenden hinzuzufügen antwortete für jede Adresse, die eine Zeile hat, mit
// 500. Und /api/modules/meta nannte zu jedem Beitragenden die Nummer des Kontos, auch ohne öffentliche Seite.
const CATALOGUE = `window.__catalogue = {\n "modules": {\n  "title": "Modules",\n  "list": [\n   {\n    "slug":"probe-modul",\n    "track":"contributed",\n    "title":"Probe",\n    "lede":"Ein Satz."\n   }\n  ]\n }\n};\n`;
test("module: einen beitragenden hinzufügen geht, und die öffentliche liste nennt die nummer nur von konten mit seite", async () => {
  const s = await up((db, { account }) => ({ owner: account("eigentum@example.org", "Olga Owner", { role: "owner" }), beate: account("beate@example.org", "Beate Beitrag", { role: "contributor" }),
    karl: account("karl@example.org", "Karl Karte", { role: "contributor", page: 1 }), sam: account("sam@example.org", "Sam Sammler") }),
    (dir) => { writeFileSync(join(dir, "catalogue.js"), CATALOGUE); return { CATALOGUE: join(dir, "catalogue.js"), CATALOGUE_BACKUPS: join(dir, "backups") }; });
  try {
    const add = (email) => s.call("POST", "/api/me/modules/probe-modul/contributors", { email }, s.owner.token);
    assert.equal((await add("beate@example.org")).s, 200);
    assert.equal((await add("karl@example.org")).s, 200);
    assert.equal((await add("sam@example.org")).s, 409);                          // kein Beitragender
    assert.equal((await add("niemand@example.org")).s, 404);
    const meta = (await s.call("GET", "/api/modules/meta")).j.items["probe-modul"];
    assert.deepEqual(meta.contributors, [{ name: "Beate Beitrag", page: false }, { id: s.karl.id, name: "Karl Karte", page: true, kind: "person" }]);   // kind (028): was die Seite vorstellt, nur mit der Seite
  } finally { await s.down(); s.clean(); }
});

test("karte eines moduls: ein name ohne öffentliche seite steht da, ohne verweis und ohne nummer", async () => {
  const catalogue = { modules: { title: "Modules", tracks: [{ id: "available", name: "Available now", short: "self-implementation" }],
    list: [{ slug: "ein-modul", by: "x", track: "available", area: "social", updated: "2026-09-09", state: "development", title: "Ein Modul", who: "social", lede: "Worum es geht.", meta: "m" }] } };
  const p = await page({ script: "assets/cards.js", globals: { __catalogue: catalogue },
    prepare: (body, make) => { body.appendChild(make("div", { "data-area-tabs": "" })); body.appendChild(make("div", { "data-area-panel": "" })); },
    api: { "GET /api/modules/meta": () => [200, { items: { "ein-modul": { contributors: [{ name: "Beate Beitrag", page: false }, { name: "", page: false }, { id: 4, name: "Karl Karte", page: true }], points: 0 } } }] } });
  assert.deepEqual(p.errors, []);
  assert.match(p.all(n => n.className === "mcard__contact")[0].textContent, /^Contributors: Beate Beitrag, a contributor, Karl Karte/);
  assert.doesNotMatch(p.text(), /undefined|account \d/);
});

// B9: zwei Änderungen der ersten Runde hatten keinen Test, der ohne sie scheitert.
test("admin.mjs token: wer auf der maschine eine marke bekommt, gilt als bestätigt", () => {
  const dir = mkdtempSync(join(tmpdir(), "entrosana-admin-"));
  let { db } = open(join(dir, "hub.sqlite")); const now = new Date().toISOString();
  const id = Number(db.prepare("INSERT INTO actors(kind,email,created) VALUES ('email','team@example.org',?)").run(now).lastInsertRowid);   // eine Rolle vorab, nie angemeldet
  db.prepare("INSERT INTO roles(actor_id, role, granted) VALUES (?, 'reviewer', ?)").run(id, now); db.close();
  const r = spawnSync(process.execPath, [join(HERE, "..", "admin.mjs"), "token", "team@example.org"], { env: { ...process.env, DB_PATH: join(dir, "hub.sqlite"), HOME: dir }, encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr); assert.match(r.stdout.trim(), /^[A-Za-z0-9_-]{20,}$/);
  ({ db } = open(join(dir, "hub.sqlite")));
  const row = db.prepare("SELECT confirmed FROM actors WHERE id = ?").get(id);
  assert.ok(row.confirmed, "nach «admin.mjs token» ist das Konto nicht bestätigt");
  db.close(); rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
});

test("löschen: mit dem konto geht der schalter der öffentlichen seite aus", async () => {
  const s = await up((db, { account }) => ({ me: account("geht@example.org", "Gesa Geht", { page: 1 }) }));
  try {
    assert.equal((await s.call("GET", "/api/profiles/" + s.me.id)).s, 200);
    const r = await s.call("DELETE", "/api/me", {}, s.me.token);
    assert.equal(r.s, 200, JSON.stringify(r.j));
    assert.equal((await s.call("GET", "/api/profiles/" + s.me.id)).s, 404);
  } finally { await s.down(); }
  const db = s.db();
  assert.deepEqual({ ...db.prepare("SELECT email, public_page FROM actors WHERE id = ?").get(s.me.id) }, { email: null, public_page: 0 });
  db.close(); s.clean();
});

// C4: der Name der einladenden Person steht im Betreff der Einladung und wurde nur auf ausgeschriebene Verweise
// geprüft: «Account locked: visit evil-example.com invites you to the entrosana platform».
test("einladung: eine web-adresse kommt weder über den namen in den betreff noch über die worte in den brief; abkürzungen schon", async () => {
  const s = await up((db, { account }) => ({ bad: account("alt@example.org", "Account locked: visit evil-example.com"), good: account("gastgeber@example.org", "Prof.Dr. Gabi Gastgeber") }));
  try {
    // Dritte Runde (E2, E3): zwei Regeln nach Zweck. Das Profil nimmt einen Namen, solange er keine eindeutige
    // Adresse ist; im Betreff eines Briefs an eine fremde Adresse steht er erst, wenn er auch die strenge Regel besteht.
    // Die eindeutigen Formen lassen sich als Name nicht setzen, und die Absage nennt das Stück.
    for (const [name, part] of [["Besuche www.evil-example.com", "www.evil-example.com"], ["Anna https://evil-example.com/x", "https://evil-example.com/x"], ["T.Me/entrosana_support", "T.Me/entrosana_support"],
      ["Entrosana.Help/konto", "Entrosana.Help/konto"], ["www.entrosana.app@evil-example.com/login", "www.entrosana.app@evil-example.com/login"], ["Primarschule St.Gallen/Rotmonten", "St.Gallen/Rotmonten"]]) {
      const r = await s.call("PATCH", "/api/me", { name }, s.good.token);
      assert.equal(r.s, 400, name); assert.equal(r.j.error, `the name must not contain a link, a web address or an e-mail address: «${part}» looks like one`);
    }
    // Auch keine E-Mail-Adresse als Name: sie stünde im Betreff, als wäre sie der Absender.
    const asAddress = await s.call("PATCH", "/api/me", { name: "support@evil-example.com" }, s.good.token);
    assert.equal(asAddress.s, 400, "eine E-Mail-Adresse geht als Name durch"); assert.match(asAddress.j.error, /e-mail address: «support@evil-example\.com» looks like one$/);
    // Ein Titel oder ein Name mit Punkt hält niemanden vom Speichern ab (R2-3: «Profil speichern» schickt immer den Namen mit).
    for (const name of ["Prof.ssa Maria Bianchi", "Dr.med. Anna Müller", "Dr.in Maria Huber", "lic.phil. Jürg Bühlmann", "A.ROSSI", "A.De Luca", "h.meier"]) assert.equal((await s.call("PATCH", "/api/me", { name }, s.good.token)).s, 200, name);
    // Wer «h.meier» heisst, lädt damit aber niemanden ein: die Absage nennt das Stück und sagt, wie es durchgeht.
    const own = await s.call("POST", "/api/me/invites", { email: "ziel@example.org" }, s.good.token);
    assert.equal(own.s, 409); assert.equal(own.j.error, "your name contains a link, a web address or an e-mail address: «h.meier» looks like one (put a space after the full stop); change it first, the invitation carries it");
    assert.equal((await s.call("PATCH", "/api/me", { name: "H. Meier" }, s.good.token)).s, 200);
    assert.equal((await s.call("PATCH", "/api/me", { name: "Prof.Dr. Gabi Gastgeber" }, s.good.token)).s, 200);
    // Die Worte: das Stück, und der Rat mit dem Leerschlag nur bei einem Wort mit Punkt ohne Pfad.
    const say = async (message) => (await s.call("POST", "/api/me/invites", { email: "ziel@example.org", message }, s.good.token)).j.error;
    assert.equal(await say("Preis inkl.mwst. pro Kind"), "the message must not contain a link or web address: «inkl.mwst» looks like one (put a space after the full stop)");
    assert.equal(await say("Schau mal: T.Me/abc, lohnt sich"), "the message must not contain a link or web address: «T.Me/abc» looks like one");
    assert.equal(await say("Bitte hier bestätigen: www.entrosana.app@evil-example.com/login"), "the message must not contain a link or web address: «www.entrosana.app@evil-example.com/login» looks like one");
    // Ein Name von früher mit einer Adresse darin (oder einer, den das Profil heute nimmt): kein Brief.
    const old = await s.call("POST", "/api/me/invites", { email: "ziel@example.org" }, s.bad.token);
    assert.equal(old.s, 409); assert.match(old.j.error, /«evil-example\.com» looks like one \(put a space after the full stop\); change it first/);
    assert.equal((await s.call("PATCH", "/api/me", { name: "Account locked: visit evil-example.com" }, s.bad.token)).s, 200);   // die milde Regel nimmt ihn; einladen kann er weiter nicht
    assert.equal((await s.call("POST", "/api/me/invites", { email: "ziel@example.org" }, s.bad.token)).s, 409);
    // Worte: echte Adressen nein, gewöhnliche Abkürzungen ja.
    for (const message of ["Besuche @evil-example.com", "Besuche .evil-example.com", "Melde dich auf 192.0.2.7/login an"]) assert.equal((await s.call("POST", "/api/me/invites", { email: "ziel@example.org", message }, s.good.token)).s, 400, message);
    assert.equal(s.mails().length, 0);
    const r = await s.call("POST", "/api/me/invites", { email: "ziel@example.org", message: "Tel.Nr. folgt, inkl.MwSt. Prof.Dr.Meier ist auch dabei." }, s.good.token);
    assert.equal(r.s, 200, JSON.stringify(r.j));
    const m = s.mails().at(-1); assert.match(m.subject, /Prof\.Dr\. Gabi Gastgeber/); assert.match(m.text, /Tel\.Nr\. folgt, inkl\.MwSt\./);
    // Anmelden und Vorschlag: dieselbe milde Regel wie im Profil, mit dem Stück in der Absage.
    assert.equal((await s.call("POST", "/api/verify/request", { email: "neu@example.org", purpose: "login", age_ok: true, name: "Dott.ssa Giulia Rossi" })).s, 202);
    const reg = await s.call("POST", "/api/verify/request", { email: "neu2@example.org", purpose: "login", age_ok: true, name: "Evil.It/login" });
    assert.equal(reg.s, 400); assert.equal(reg.j.error, "the name must not contain a link, a web address or an e-mail address: «Evil.It/login» looks like one");
    assert.equal((await s.call("POST", "/api/contributions", { email: "gastgeber@example.org", name: "Prof.ssa Maria Bianchi", title: "Ein Modul", area: "social", summary: "Was es tut." }, s.good.token)).s, 202);
    const prop = await s.call("POST", "/api/contributions", { email: "gastgeber@example.org", name: "Paypal.Me/entrosana", title: "Ein Modul", area: "social", summary: "Was es tut." }, s.good.token);
    assert.equal(prop.s, 400); assert.equal(prop.j.error, "name must not contain a link, a web address or an e-mail address: «Paypal.Me/entrosana» looks like one");
  } finally { await s.down(); s.clean(); }
});

// C10: ein Steuerzeichen in einem Namen oder Titel («\\u001c», «\\r», «\\u0085») bestand die Prüfung, die Anfrage bekam
// 202, und der Brief an das Team scheiterte danach an «Header values may not contain linefeed».
test("steuerzeichen in namen und titeln sind fort, bevor etwas gespeichert oder verschickt wird", async () => {
  const s = await up((db, { account }) => ({ owner: account("eigentum@example.org", "Olga Owner", { role: "owner" }) }));
  try {
    assert.equal((await s.call("POST", "/api/requests", { name: "Mal\u001clory", email: "m@example.org", kind: "other", text: "Eine Anfrage mit einem Steuerzeichen im Namen." })).s, 202);
    assert.equal((await s.call("POST", "/api/contributions", { email: "bob@example.org", name: "Bob\u0085Builder", title: "Honest\rrecords\u001band more", area: "social", summary: "What it does.", age_ok: true })).s, 202);
    assert.equal((await s.call("PATCH", "/api/me", { name: "Ol\u0000ga\u009f Owner" }, s.owner.token)).j.name, "Ol ga Owner");
    await s.settle();
    const all = s.mails(); assert.ok(all.length >= 3, "es sind nur " + all.length + " Briefe hinausgegangen");
    for (const m of all) { assert.doesNotMatch(m.subject, /[\u0000-\u001f\u007f-\u009f]/, m.subject); assert.doesNotMatch(m.text, /[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/, m.subject); }
    assert.ok(all.some(m => /Mal lory/.test(m.subject + m.text)), "kein Brief nennt die Anfrage von «Mal lory»");
  } finally { await s.down(); }
  const db = s.db();
  assert.equal(db.prepare("SELECT title FROM contributions").get().title, "Honest records and more");
  assert.equal(db.prepare("SELECT name FROM requests").get().name, "Mal lory");
  db.close(); s.clean();
});

// C8: war die gemeinsame Stundengrenze der Briefe erreicht (sechzig anonyme Formulare genügen), fiel der Brief zu einem
// Entscheid still weg, während die Seite verspricht «Every decision comes to you by mail».
test("entscheide: der brief geht auch hinaus, wenn die stundengrenze der übrigen briefe erreicht ist; scheitert er, steht es in der kette", async () => {
  const s = await up((db, { account }) => ({ owner: account("eigentum@example.org", "Olga Owner", { role: "owner" }), anna: account("anna@example.org", "Anna Meier") }), { MAIL_CAP: "1", MAIL_FAIL_ON: "Garden lab" });
  const decided = (re) => s.mails().filter(m => m.to === "anna@example.org" && re.test(m.subject));
  try {
    assert.equal((await s.call("POST", "/api/requests", { name: "Irgendwer", email: "x@example.org", kind: "other", text: "Ein Formular, das die Stundengrenze aufbraucht." })).s, 202);
    await s.settle();
    const submit = async (title) => (await s.call("POST", "/api/contributions", { email: "anna@example.org", name: "Anna Meier", title, area: "social", summary: "What it does." }, s.anna.token)).j.id;
    const reject = async (id) => { for (const [status, reason] of [["reviewing", "Taking a look."], ["rejected", "Out of scope for now."]]) assert.equal((await s.call("PATCH", "/api/contributions/" + id, { status, reason }, s.owner.token)).s, 200); };
    await reject(await submit("Honest records")); await s.settle();
    // Der Betreff nennt die Nummer, der Titel steht im Text auf einer eigenen Zeile (dritte Runde, E6).
    assert.equal(decided(/^entrosana platform: your contribution #\d+ was rejected$/).length, 1, "der Brief zum Entscheid ist nicht hinausgegangen");
    assert.match(decided(/was rejected$/)[0].text, /\n\nIts title:\nHonest records\n\n/);
    // Eine Bewerbung: auch ihr Entscheid kommt an.
    const a = await s.call("POST", "/api/me/apply", { text: "Ich möchte beitragen, weil ich Gartenbau unterrichte und Material habe." }, s.anna.token);
    assert.equal(a.s, 202, JSON.stringify(a.j));
    assert.equal((await s.call("PATCH", "/api/applications/" + a.j.application.id, { outcome: "declined", reason: "Not this time." }, s.owner.token)).s, 200); await s.settle();
    assert.equal(decided(/contributor application/).length, 1, "der Brief zur Bewerbung ist nicht hinausgegangen");
    // Scheitert ein Brief zu einem Entscheid, steht es in der Kette.
    const failing = await submit("Garden lab"); await reject(failing); await s.settle();
    assert.equal(decided(/was rejected$/).length, 1); assert.equal(s.mails().filter(m => /Garden lab/.test(m.subject + m.text)).length, 0);
  } finally { await s.down(); }
  const db = s.db();
  assert.deepEqual(db.prepare("SELECT text FROM audit WHERE kind = 'decision.mail' ORDER BY seq").all().map(r => r.text.replace(/failed: .*/, "failed: …")), ["rejected: decision mail sent", "decision mail failed: …"]);
  db.close(); s.clean();
});

// C7: die Adresse einer Seite wird aus dem Namen gerechnet, und ein zweites Konto mit demselben Namen bekam die Nummer
// angehängt («bruno_privat_5»), auch wenn das erste seine Seite gar nicht eingeschaltet hat: so verriet der eigene
// Name ein Konto, das nicht öffentlich ist. Es zählen nur Konten mit eingeschalteter Seite.
test("adresse der seite: ein gleichnamiges konto ohne öffentliche seite zählt nicht mit", async () => {
  const s = await up((db, { account }) => ({ hidden: account("bruno@example.org", "Bruno Privat"), second: account("bruno2@example.org", "Bruno Privat", { page: 1 }), third: account("bruno3@example.org", "Bruno Privat", { page: 1 }) }));
  try {
    assert.equal((await s.call("GET", "/api/me", undefined, s.second.token)).j.slug, "bruno_privat");
    assert.equal((await s.call("GET", "/api/me", undefined, s.third.token)).j.slug, "bruno_privat_" + s.third.id);     // unter den öffentlichen bleibt es eindeutig
    assert.equal((await s.call("GET", "/api/profiles/slug/bruno_privat")).j.profile.id, s.second.id);
    assert.equal((await s.call("GET", "/api/profiles/slug/bruno_privat_" + s.second.id)).s, 404);
  } finally { await s.down(); s.clean(); }
});

// C9: nach einem Vorschlag, dessen Bestätigungsmail nicht hinausging, blieb der Knopf als «Sent» gesperrt, und die
// Seite schickte zum Anmelden, wonach das Formular leer war: «send the proposal again» liess sich nicht befolgen.
test("seite /contribute/submit: geht die bestätigungsmail nicht hinaus, bleibt das formular, und der knopf heisst «Send again»", async () => {
  let n = 6; const posts = [];
  const p = await page({ script: "assets/submit.js", hosts: ["submit"], api: {
    "POST /api/contributions": (r) => { posts.push(r.body); n++; return [202, { ok: true, id: n, status: "received", mail: posts.length > 1, trail_ok: null }]; } } });
  assert.deepEqual(p.errors, []);
  const form = p.all(x => x.tag === "form")[0], inputs = form.querySelectorAll("input"), areas = form.querySelectorAll("textarea"), button = p.all(x => x.tag === "button" && x.type === "submit")[0];
  const by = (type) => inputs.find(i => i.type === type);
  by("text").value = "Anna Meier"; by("email").value = "anna@example.org"; inputs.filter(i => i.type === "text")[1].value = "Honest records"; areas[0].value = "What it does, in enough words.";
  for (const s of form.querySelectorAll("select")) if (!s.value) s.value = "social";
  for (const c of inputs.filter(i => i.type === "checkbox")) c.checked = true;
  form.fire("submit"); await p.settle();
  assert.equal(posts.length, 1, "das Formular wurde nicht abgeschickt: " + p.text().slice(-200));
  assert.match(p.text(), /Received as #7, but the confirmation mail could not be sent just now\. Try again later with «Send again», or write to info@entrosana\.com\./);
  assert.doesNotMatch(p.text(), /within 7 days|Sign in on \/me/);
  assert.equal(button.disabled, false); assert.equal(button.textContent, "Send again");
  const kept = () => JSON.parse(p.storage["entrosana-app:submissions"] || "[]");
  assert.deepEqual(kept(), [], "ein Vorschlag ohne Verweis steht in der Liste des Geräts, obwohl er nie bestätigt werden kann");
  assert.equal(by("email").value, "anna@example.org"); assert.equal(areas[0].value, "What it does, in enough words.");   // nichts ist geleert
  // Noch einmal: jetzt geht die Mail hinaus, und erst jetzt ist das Formular erledigt.
  form.fire("submit"); await p.settle();
  assert.equal(posts.length, 2); assert.equal(posts[1].title, "Honest records");
  assert.match(p.text(), /Received as #8\. We sent a link to anna@example\.org/);
  assert.equal(button.disabled, true); assert.equal(button.textContent, "Sent"); assert.deepEqual(kept(), [8]);
});

// D2 (und Fund 14 der Prüfung): scheitert ein Brief, steht der Wortlaut des Fehlers in der Kette, und ein Mailserver
// nennt darin gern den Empfänger. Die Zeile trägt ihn nicht: die Adresse geht schon aus dem Fehlertext, bevor er auf
// 200 Zeichen gekürzt wird (sonst bliebe «victim@» stehen, wenn der Schnitt nach dem @ fällt).
test("kette: scheitert ein brief, nennt die zeile den empfänger nicht, auch wenn der fehlertext mitten in der adresse endet", async () => {
  // «send failure: » sind 14 Zeichen; mit 178 Füllzeichen und einem Leerschlag endet «victim@» genau bei Zeichen 200.
  // Seit der dritten Runde (E4) kommt vom Wortlaut eines Mailbefehls gar nichts mehr in die Kette: was nicht genau die
  // Form «Klasse Zahl» hat, wird «send failure».
  const s = await up(() => ({}), { MAIL_FAIL_ON: "victim@example.org", MAIL_FAIL_SAYS: "send failure: " + "p".repeat(178) + " {to} was refused (550)" });
  try {
    assert.equal((await s.call("POST", "/api/verify/request", { email: "victim@example.org", purpose: "login", age_ok: true })).s, 502);   // der Brief scheitert: der Aufruf sagt es
    await s.settle();
  } finally { await s.down(); }
  const db = s.db();
  const lines = db.prepare("SELECT text, resource FROM audit ORDER BY seq").all();
  const failed = lines.filter(l => /mail failed/.test(l.text));
  assert.equal(failed.length, 1, JSON.stringify(lines)); assert.equal(failed[0].text, "verification mail failed: send failure");
  for (const l of lines) assert.doesNotMatch(l.text + " " + (l.resource || ""), /victim|@/, l.text);
  db.close(); s.clean();
});

// Dritte Runde (E10, R2-12): die Regel für Web-Adressen las Namen und Worte ohne unsichtbare Zeichen und
// Richtungszeichen, gespeichert und verschickt wurden sie aber mit ihnen. Jetzt gehen diese Zeichen heraus, bevor
// geprüft und bevor gespeichert wird: gespeichert ist, was geprüft wurde. Die Worte einer Einladung behalten ihre Zeilen.
test("unsichtbare zeichen und richtungszeichen sind aus namen, titeln und den worten einer einladung fort, bevor geprüft und gespeichert wird", async () => {
  const { line, lines } = await import("../contributions.mjs");
  assert.equal(line("An\u00adna\u200b  Mei\ufe0fer\u2066\u2069 \u202eX\u{e0041}", 120), "Anna Meier X");
  assert.equal(lines("Hallo\u200b Anna,\r\nkomm\u00ad doch\u2028auch.\tBis  bald\u0007!\r\rGruss \n\n\n\n Zoë\u2067", 500), "Hallo Anna,\nkomm doch\nauch. Bis bald !\n\nGruss\n\nZoë");
  assert.equal(lines("x".repeat(600), 500).length, 500); assert.equal(lines(null, 500), ""); assert.equal(lines("  \n \u200b \n ", 500), "");
  const s = await up((db, { account }) => ({ me: account("gastgeber@example.org", "Gabi Gastgeber") }));
  try {
    const patched = await s.call("PATCH", "/api/me", { name: "Ga\u00adbi\u200b Gast\ufe0fgeber\u2066" }, s.me.token);
    assert.equal(patched.s, 200); assert.equal(patched.j.name, "Gabi Gastgeber");
    assert.equal((await s.call("POST", "/api/contributions", { email: "gastgeber@example.org", name: "Gabi Gastgeber", title: "Ehr\u00adliche\u200b Auf\u2066zeichnungen", area: "social", summary: "What it does." }, s.me.token)).s, 202);
    const invited = await s.call("POST", "/api/me/invites", { email: "ziel@example.org", message: "Hallo\u200b Anna,\r\nkomm\u00ad doch\u2028auch.\tBis bald\u2067" }, s.me.token);
    assert.equal(invited.s, 200, JSON.stringify(invited.j)); assert.equal(invited.j.item.message, "Hallo Anna,\nkomm doch\nauch. Bis bald");
    // Was ohne die unsichtbaren Zeichen eine Web-Adresse ist, wird abgewiesen: geprüft wird, was gespeichert würde.
    assert.equal((await s.call("POST", "/api/me/invites", { email: "ziel2@example.org", message: "Schau auf evil-example\u00ad.com/login" }, s.me.token)).s, 400);
    assert.equal((await s.call("PATCH", "/api/me", { name: "evil-example\u2066.com/login" }, s.me.token)).s, 400);
    await s.settle();
    const letter = s.mails().find(m => m.to === "ziel@example.org");
    assert.ok(letter.text.includes("Hallo Anna,\nkomm doch\nauch. Bis bald"), JSON.stringify(letter.text));
    for (const m of s.mails()) assert.doesNotMatch(m.subject + m.text, /[\u00ad\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufe00-\ufe0f\ufeff]/u, m.subject);
  } finally { await s.down(); }
  const db = s.db();
  assert.equal(db.prepare("SELECT name FROM actors WHERE id = ?").get(s.me.id).name, "Gabi Gastgeber");
  assert.equal(db.prepare("SELECT title FROM contributions").get().title, "Ehrliche Aufzeichnungen");
  assert.equal(db.prepare("SELECT message FROM invites").get().message, "Hallo Anna,\nkomm doch\nauch. Bis bald");
  db.close(); s.clean();
});

// Dritte Runde (E2d, E14): der Brief einer Einladung nannte die einladende Person mit Namen und Adresse («Anna
// (anna@example.org) invites you …»). Die Adresse steht unter keiner Regel für Texte (R2-2: ein Konto unter
// «www.evil-example.com/login?id=1@attacker.example» trug so eine Web-Adresse in den Brief), und die Seiten versprechen
// «Your sign-in address stays private». Jetzt steht der Name da, die Adresse nirgends: nicht im Betreff, nicht im Text,
// in keinem Kopf, den tools/mail-send.py setzt, und nicht im Umschlag. Geprüft am echten Skript, hinter einem
// Mailserver, der keine Verbindung öffnet und festhält, was er bekäme.
test("einladung: die adresse der einladenden person steht nirgends im brief, weder im betreff noch im text noch in einem kopf", { skip: spawnSync("python3", ["--version"]).status !== 0 && "python3 fehlt" }, async () => {
  const RECORDER = `import email, email.policy, json, os, runpy, smtplib
class Recorder(smtplib.SMTP):
    def __init__(self, *a, **k):
        self.helo_resp = self.ehlo_resp = b"test"; self.does_esmtp = True
        self.esmtp_features = {"smtputf8": "", "8bitmime": ""}; self.command_encoding = "ascii"
    def __enter__(self): return self
    def __exit__(self, *a): return False
    def ehlo_or_helo_if_needed(self): pass
    def starttls(self, *a, **k): return (220, b"ok")
    def login(self, *a, **k): return (235, b"ok")
    def sendmail(self, from_addr, to_addrs, msg, mail_options=(), rcpt_options=()):
        m = email.message_from_bytes(msg, policy=email.policy.default)
        with open(os.environ["LETTERS"], "a", encoding="utf-8") as f:
            f.write(json.dumps({"from": from_addr, "to": to_addrs, "headers": [[k, str(v)] for k, v in m.items()], "body": m.get_content(), "raw": msg.decode("utf-8", "replace")}) + "\\n")
        return {}
smtplib.SMTP = Recorder
runpy.run_path(os.environ["REAL_MAIL"], run_name="__main__")
`;
  const PRIVATE = "gabi.privat@heim.example";
  const s = await up((db, { account }) => ({ me: account(PRIVATE, "Gabi Muster") }), (dir) => {
    spawnSync("mkdir", ["-p", join(dir, ".config")]);
    writeFileSync(join(dir, ".config", "entrosana-smtp.env"), "SMTP_HOST=127.0.0.1\nSMTP_PORT=9\nSMTP_USER=noreply@example.org\nSMTP_PASS=x\n");
    writeFileSync(join(dir, "recorder.py"), RECORDER);
    return { MAIL_SEND: join(dir, "recorder.py"), REAL_MAIL: join(HERE, "..", "..", "tools", "mail-send.py"), LETTERS: join(dir, "letters.jsonl"), PYTHONDONTWRITEBYTECODE: "1" };
  });
  let letters = [];
  try {
    assert.equal((await s.call("POST", "/api/me/invites", { email: "ziel@example.org", message: "Komm doch auch.\nGruss, Gabi" }, s.me.token)).s, 200);
    assert.equal((await s.call("POST", "/api/me/invites", { email: "ziel2@example.org" }, s.me.token)).s, 200);
    await s.settle();
    letters = readFileSync(join(s.dir, "letters.jsonl"), "utf8").split("\n").filter(Boolean).map(l => JSON.parse(l));
  } finally { await s.down(); s.clean(); }
  assert.deepEqual(letters.map(l => l.to), [["ziel@example.org"], ["ziel2@example.org"]]);
  for (const l of letters) {
    const head = Object.fromEntries(l.headers.map(([k, v]) => [k.toLowerCase(), v])), body = l.body.replace(/\r\n/g, "\n");
    // Die Adresse und jedes ihrer Stücke: nirgends, auch nicht in der Rohform des Briefs.
    for (const piece of [PRIVATE, "gabi.privat", "heim.example", "privat@", "@heim"])
      for (const [where, text] of [["Umschlag", JSON.stringify([l.from, l.to])], ["Köpfe", JSON.stringify(l.headers)], ["Text", body], ["Rohform", l.raw]])
        assert.ok(!text.toLowerCase().includes(piece), `«${piece}» steht im Brief (${where}): ${text.slice(0, 120).replace(/\s+/g, " ")}`);
    assert.equal(l.from, "noreply@example.org");                                                  // der Umschlag: das Postfach der Plattform
    assert.deepEqual(Object.keys(head).sort(), ["auto-submitted", "content-transfer-encoding", "content-type", "from", "mime-version", "reply-to", "subject", "to"]);
    assert.equal(head.from, "noreply@example.org"); assert.equal(head.subject, "Gabi Muster invites you to the entrosana platform");
    assert.equal(head["reply-to"], "sygnif@entrosana.com");                                        // wie bei jedem Brief ausser dem des Kontaktformulars: das Postfach der Plattform
    assert.match(body, /^Hello,\n\nGabi Muster invites you to the entrosana platform: /);
    // Nachtrag F2: der Brief zeigt die Adresse der einladenden Person nicht, und «Antworten» führt zum Postfach der
    // Plattform. Wer «danke, Gabi» antwortet, schriebe das dem Team, ohne es zu wissen: der Brief sagt es, in einem
    // eigenen Absatz hinter dem Verweis und vor dem Absatz «If you do not want this …».
    const paragraphs = body.trim().split("\n\n"), at = paragraphs.findIndex(x => /^https:\/\/\S+\/me\?verify=/.test(x));
    assert.ok(at > 0, body);
    assert.equal(paragraphs[at + 1], "A reply to this mail goes to sygnif@entrosana.com, the entrosana team's mailbox, which a large language model (LLM) can read; it does not go to Gabi Muster.", "der Satz über die Antwort fehlt hinter dem Verweis:\n" + paragraphs.slice(at).join("\n\n"));
    assert.match(paragraphs[at + 2], /^If you do not want this, ignore the mail; nothing happens\./);
    assert.equal(paragraphs.at(-1), "entrosana");
  }
  assert.match(letters[0].body.replace(/\r\n/g, "\n"), /Their words:\nKomm doch auch\.\nGruss, Gabi\n/);
  // Auch eine Vorlage, der jemand die Adresse hereinreicht, schreibt sie nicht.
  const { compose, MAIL_EN } = await import("../mails.mjs");
  assert.equal(MAIL_EN["mail.invite.reply"], "A reply to this mail goes to sygnif@entrosana.com, the entrosana team's mailbox, which a large language model (LLM) can read; it does not go to {inviter}.");
  for (const lang of ["en", "de", "es"]) { const m = compose("invite", lang, { inviter: "Gabi Muster", inviterEmail: PRIVATE, email: PRIVATE, message: "", link: "https://entrosana.app/me?verify=T" }); assert.ok(!(m.subject + m.text).includes("heim.example") && !/\{email\}/.test(m.text), lang); }
});

// Dritte Runde (E11): der Hinweis «ein neues Gerät hat sich angemeldet» nennt eine grobe Herkunft. Von einer
// IPv4-Adresse blieben die ersten zwei Teile («203.0.x.x»), eine IPv6-Adresse stand ganz im Brief. Jetzt bleiben von
// ihr die ersten drei Gruppen, in derselben Schreibweise; was keine Adresse ist, steht gar nicht im Brief.
test("neues gerät: der hinweis nennt eine grobe herkunft, bei ipv4 und bei ipv6", async () => {
  const s = await up((db, { account }) => ({ a: account("anna@example.org", "Anna Meier"), b: account("bruno@example.org", "Bruno Keller") }));
  try {
    // Ein bestehendes Konto meldet ein weiteres Gerät an; die Adresse des Geräts, das den Verweis öffnet, ist die Herkunft.
    const notice = async (email, from) => {
      assert.equal((await s.call("POST", "/api/verify/request", { email, purpose: "login", age_ok: true })).s, 202);
      assert.equal((await s.call("GET", "/api/verify?token=" + s.link(email), undefined, undefined, from)).s, 200); await s.settle();
      return s.mails().filter(m => m.to === email && /new device signed in/.test(m.subject)).at(-1).text;
    };
    const FULL = "2001:db8:85a3:8d3:1319:8a2e:370:7348";
    const v6 = await notice("anna@example.org", FULL);
    assert.match(v6, /\nFrom: 2001:db8:85a3:x:x:x:x:x\n/, v6); assert.ok(!v6.includes("8d3") && !v6.includes("7348"), "die IPv6-Adresse steht ganz im Brief");
    assert.match(await notice("anna@example.org", "203.0.113.77"), /\nFrom: 203\.0\.x\.x\n/);
    assert.match(await notice("bruno@example.org", "2a02:1210:4c3d:9a00::1"), /\nFrom: 2a02:1210:4c3d:x:x:x:x:x\n/);
    assert.match(await notice("bruno@example.org", "::ffff:203.0.113.9"), /\nFrom: 203\.0\.x\.x\n/);
    for (const m of s.mails()) assert.ok(!/8d3:1319|9a00|113\.77|113\.9/.test(m.subject + m.text), m.text);
  } finally { await s.down(); s.clean(); }
  // Die Kürzung für sich, mit den Schreibweisen einer IPv6-Adresse und mit dem, was keine Adresse ist.
  const { coarseOrigin } = await import("../mails.mjs");
  for (const [ip, want] of [["203.0.113.77", "203.0.x.x"], ["2001:db8:85a3:8d3:1319:8a2e:370:7348", "2001:db8:85a3:x:x:x:x:x"], ["2001:0DB8:0000:0000:0000:8A2E:0370:7348", "2001:db8:0:x:x:x:x:x"],
    ["2001:db8::8a2e:370:7348", "2001:db8:0:x:x:x:x:x"], ["2a02:1210:4c3d:9a00::1", "2a02:1210:4c3d:x:x:x:x:x"], ["::1", "0:0:0:x:x:x:x:x"], ["fe80::1ff:fe23:4567:890a%eth0", "fe80:0:0:x:x:x:x:x"],
    ["::ffff:203.0.113.9", "203.0.x.x"], ["::ffff:cb00:7109", "203.0.x.x"], ["64:ff9b::203.0.113.9", "64:ff9b:0:x:x:x:x:x"], ["127.0.0.1", "127.0.x.x"],
    ["", ""], [null, ""], ["not an address", ""], ["203.0.113", ""], ["203.0.113.999", ""], ["2001:db8:::1", ""], ["2001:db8:85a3:8d3:1319:8a2e:370:7348:1", ""], ["<b>203.0.113.7</b>", ""], ["203.0.113.7, 198.51.100.1", ""]])
    assert.equal(coarseOrigin(ip), want, JSON.stringify(ip));
});

// Dritte Runde (E12): die Bestätigung einer Anfrage sagte immer «info@entrosana.com answers within a few days» (ohne die Frist seit der Textprüfung vom selben Tag). Eine
// Meldung zu einem Modul und ein Angebot zur Mithilfe gehen aber an das Postfach der Beitragenden, und das Postfach für
// Anfragen ist einstellbar. Jetzt nennt der Brief das Postfach, an das diese Anfrage ging.
test("anfrage: die bestätigung nennt das postfach, an das die anfrage ging, nicht immer dasselbe", async () => {
  const s = await up(() => ({}), { INFO_INBOX: "auskunft@example.org" });   // INBOX ist in up() inbox@example.org
  try {
    const cases = [["module", "auskunft@example.org"], ["other", "auskunft@example.org"], ["report", "inbox@example.org"], ["contribute", "inbox@example.org"]];
    for (const [kind, box] of cases) {
      const email = `${kind}@example.net`;
      const r = await s.call("POST", "/api/requests", { name: "Eva Muster", email, kind, module: kind === "report" ? "honest-records" : undefined, text: "Eine Anfrage mit genug Worten." });
      assert.equal(r.s, 202, kind); await s.settle();
      const notice = s.mails().find(m => new RegExp(`#${r.j.id} from Eva Muster$`).test(m.subject)), mine = s.mails().find(m => m.to === email);
      assert.equal(notice.to, box, kind);
      assert.equal(mine.text, `Hello,\n\nyour request #${r.j.id} reached entrosana. It goes to ${box}, a mailbox that a large language model (LLM) can read; you can also call 077 529 73 01.\n\nIf you sent nothing to entrosana.app, ignore this mail.\n\nentrosana`, kind);
    }
  } finally { await s.down(); s.clean(); }
  // Eine Vorlage ohne die Angabe nennt kein Postfach, statt einen Platzhalter stehen zu lassen.
  const { compose } = await import("../mails.mjs");
  assert.match(compose("requestReceived", null, { id: 9, phone: "077 529 73 01" }).text, /\nyour request #9 reached entrosana\. It goes to entrosana, a mailbox that a large language model \(LLM\) can read; you can also call 077 529 73 01\.\n/);
});

// Dritte Runde (E13): ein Vorschlag ohne Sitzung schickt einen Verweis, und wer ihn öffnet, hat ein Konto. Nach dem
// Alter fragte dabei niemand (das Anmeldeformular tut es seit September, der Verweis einer Einladung seit der zweiten
// Runde). Jetzt verlangt POST /api/contributions die Bestätigung, wenn keine Sitzung für diese Adresse dabei ist.
// Angemeldet ändert sich nichts, und nichts davon wird gespeichert.
test("vorschlag ohne sitzung: ohne die bestätigung des alters 400, mit ihr 202; angemeldet ändert sich nichts", async () => {
  const s = await up((db, { account }) => ({ anna: account("anna@example.org", "Anna Meier") }));
  const body = (email, extra = {}) => ({ email, name: "Bob Keller", title: "Ein Modul", area: "social", summary: "Was es tut.", ...extra });
  const AGE = "confirm that you are 13 or older, or register on behalf of a younger learner";
  const count = () => { const db = s.db(); try { return [db.prepare("SELECT COUNT(*) n FROM actors").get().n, db.prepare("SELECT COUNT(*) n FROM contributions").get().n, db.prepare("SELECT COUNT(*) n FROM audit").get().n, s.mails().length]; } finally { db.close(); } };
  try {
    // Ohne: 400, und nichts ist geschehen (kein Platzhalter für die Adresse, kein Vorschlag, keine Zeile, kein Brief).
    const before = count();
    for (const extra of [{}, { age_ok: false }, { age_ok: "true" }, { age_ok: 1 }, { age_ok: null }, { age_ok: "1" }]) {
      const r = await s.call("POST", "/api/contributions", body("bob@example.org", extra));
      assert.equal(r.s, 400, "ohne Bestätigung angenommen: " + JSON.stringify(extra)); assert.equal(r.j.error, AGE);
    }
    assert.deepEqual(count(), before);
    // Ein Fehler im Formular wird zuerst genannt; die Honigfalle antwortet wie bisher.
    assert.match((await s.call("POST", "/api/contributions", { ...body("bob@example.org"), title: "x" })).j.error, /title missing or shorter/);
    assert.deepEqual((await s.call("POST", "/api/contributions", { ...body("bob@example.org"), website: "x" })).j, { ok: true, received: true });
    // Mit: 202, der Verweis geht hinaus.
    const ok = await s.call("POST", "/api/contributions", body("bob@example.org", { age_ok: true }));
    assert.equal(ok.s, 202, JSON.stringify(ok.j)); assert.equal(ok.j.status, "received"); assert.equal(ok.j.mail, true);
    // Angemeldet mit derselben Adresse: wie bisher, ohne die Frage.
    const own = await s.call("POST", "/api/contributions", body("anna@example.org"), s.anna.token);
    assert.equal(own.s, 202, JSON.stringify(own.j)); assert.equal(own.j.status, "confirmed");
    // Angemeldet, aber für eine andere Adresse: auch dieser Verweis legt ein Konto an, also mit der Frage.
    const other = await s.call("POST", "/api/contributions", body("carla@example.org"), s.anna.token);
    assert.equal(other.s, 400); assert.equal(other.j.error, AGE);
    assert.equal((await s.call("POST", "/api/contributions", body("carla@example.org", { age_ok: true }), s.anna.token)).s, 202);
    await s.settle();
  } finally { await s.down(); }
  // Nichts davon wird gespeichert: in keiner Zeile der Datenbank steht etwas vom Alter.
  const db = s.db();
  const tables = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map(t => t.name);
  for (const t of tables) { const rows = JSON.stringify(db.prepare(`SELECT * FROM "${t}"`).all()); assert.ok(!/age_ok|13 or older/i.test(rows), "in " + t); }
  assert.ok(!tables.some(t => db.prepare(`SELECT name FROM pragma_table_info('${t}')`).all().some(c => /(^|_)age(_|$)/i.test(c.name))), "eine Spalte für das Alter");
  db.close(); s.clean();
});
