// too-long.test.mjs — ein zu langer Text wird abgewiesen, nicht gekürzt (29.12.2026).
// Bis dahin schnitt der Dienst ab, was über der Grenze lag, und die Seite sagte «Saved»: ein Titel, der als Vorschlag 160 Zeichen haben durfte, behielt beim
// Bearbeiten 120; eine lange Angabe, eine lange Begründung, der Name eines Dienstes verloren ihr Ende. Geprüft wird mit dem echten Dienst und dem echten Befehl:
//   - genau so viel, wie erlaubt ist, geht durch und bleibt ganz, ein Zeichen mehr nicht
//   - kein Feld dieser Seiten hat selbst eine Grenze: der Browser schnitte einen eingefügten Text ohne ein Wort ab, und die Absage käme nie (gemessen von der
//     Sitzung für entrosana.com in drei Browsern). Der ganze Text geht hinaus, die Absage steht als Satz da, und im Feld fehlt nichts
//   - die Absage nennt den Text, der zu lang ist, und nichts ist geändert: kein Katalog, kein Entscheid, kein Brief
//   - eine Zeile ohne «Label: value» fiel beim Speichern weg; jetzt nennt die Seite sie, und nichts geht hinaus
// Kein Netz ausser 127.0.0.1; freier Port, eigenes HOME, Briefe in eine Datei (api-stand-in.mjs).
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { up, ADMIN } from "./api-stand-in.mjs";
import { page } from "./page-stand-in.mjs";
import { LIMITS } from "../contributions.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", ".."), LATER = new Date(Date.now() + 30 * 86400e3).toISOString();
const store = (standing) => ({ "entrosana-app:token": JSON.stringify({ token: "tok", expires: LATER, id: 3, standing }) });
const CATALOGUE = `window.__catalogue = {\n "modules": {\n  "title": "Modules",\n  "list": [\n   {\n    "slug":"garten",\n    "track":"contributed",\n    "title":"Garten",\n    "lede":"Ein Satz."\n   }\n  ]\n }\n};\n`;
// Olga Eigentümerin, Rita prüft, Anna hat ein Modul und einen offenen Vorschlag, Cara hat sich beworben.
const lab = async () => {
  const s = await up({ prepare: (db, { account, now }) => {
    const olga = account("olga@example.org", "Olga Owner", { role: "owner" }), rita = account("rita@example.org", "Rita Reviewer", { role: "reviewer" }), anna = account("anna@example.org", "Anna Meier", { role: "contributor" }), cara = account("cara@example.org", "Cara Muster");
    const put = (title, status, slug) => Number(db.prepare("INSERT INTO contributions(actor_id, kind, title, area, summary, status, created, confirmed, slug, published, published_by) VALUES (?, 'module', ?, 'social', 'Ein Ablauf in klaren Schritten, mit einem Protokoll zu jedem.', ?, ?, ?, ?, ?, ?)")
      .run(anna.id, title, status, now, now, slug, slug ? now : null, slug ? olga.id : null).lastInsertRowid);
    const garten = put("Garten", "published", "garten"), open = put("Offen", "reviewing", null);
    db.prepare("INSERT INTO module_contributors(slug, actor_id, added) VALUES ('garten',?,'2026-12-01')").run(anna.id);
    return { olga, rita, anna, cara, garten, open, application: Number(db.prepare("INSERT INTO applications(actor_id, text, created) VALUES (?,?,?)").run(cara.id, "Ich möchte Unterlagen für den Unterricht im Wald beitragen.", now).lastInsertRowid) };
  } });
  writeFileSync(join(s.dir, "catalogue.js"), CATALOGUE);
  s.all = () => JSON.stringify([s.catalogue(), s.mails(), s.read((db) => ["contributions", "applications", "services", "roles", "module_contributors"].map((t) => db.prepare(`SELECT * FROM ${t}`).all()))]);
  return s;
};
const mod = { slug: "garten", title: "Garten", who: "", lede: "Ein Satz.", about: "", note: "", state: "finished", meta: "", facts: [["Age", "12 to 16"]], gets: ["Slides"], track: "contributed", area: "social", url: "/modules/garten", by: "Anna Meier", points: 0, contributors: [{ id: 3, name: "Anna Meier" }] };
// Das Formular eines Moduls: seine Felder nach ihrer Beschriftung, und was beim Speichern hinausgeht.
const form = async (answer = () => [200, { ok: true, item: mod }]) => {
  const sent = [], p = await page({ script: "assets/module.js", hosts: ["mymods"], path: "/me/modules", store: store("contributor"), api: { "GET /api/me/modules": () => [200, { ok: true, items: [mod] }], "PATCH /api/me/modules/garten": (r) => { sent.push(r.body); return answer(r); } } });
  assert.deepEqual([p.errors, p.unanswered], [[], []]);
  const field = (label) => p.all((n) => n.id === p.all((l) => l.tag === "label" && l.textContent === label)[0].htmlFor)[0];
  return { p, sent, field, save: async () => { p.withText(/^Save$/, "button")[0].click(); await p.settle(); return p.all((n) => n.getAttribute("role") === "status")[0].textContent; } };
};
const over = (r, what, n, why) => { assert.deepEqual([r.s, r.j], [400, { error: `${what} has at most ${n} characters` }], why); assert.ok(r.say, why + ": ohne einen Satz für Menschen"); return r.say; };

test("ein modul bearbeiten: ein zeichen zu viel geht ganz hinaus und wird abgewiesen; der satz auf der seite nennt das feld, und der text bleibt darin", async () => {
  const s = await lab();
  try {
    const save = (fields) => s.call("PATCH", "/api/me/modules/garten", fields, s.anna.token), was = s.all();
    const fields = [["title", "Title", 160, "the title"], ["who", "One line under the title", 160, "the line under the title"], ["lede", "Lead sentence", 300, "the lead sentence"], ["about", "What it is", 4000, "the text under «What it is»"], ["note", "Closing note", 2000, "the closing note"], ["meta", "Footer line", 160, "the footer line"]];
    assert.equal(LIMITS.title[1], 160, "ein Vorschlag hat eine andere Grenze für den Titel als sein Modul");
    for (const [key, label, n, what] of fields) {
      const long = "ä".repeat(n + 1), r = await save({ [key]: long }), say = over(r, what, n, key); assert.deepEqual([say.key, say.vars.n, say.vars.what.text], ["msg.link.long", n, what]);
      assert.equal(s.all(), was, key + ": eine Absage hat etwas geändert");
      const f = await form(() => [400, r.j]); assert.equal(f.field(label).maxLength, undefined, label + ": hier schneidet der Browser ab"); f.field(label).value = long;
      assert.equal(await f.save(), what[0].toUpperCase() + what.slice(1) + ` has at most ${n} characters.`); assert.deepEqual([f.sent[0][key], f.field(label).value], [long, long], label + ": gekürzt");
    }
    // Zwei Felder nehmen je Zeile eine Angabe: die Absage nennt die Zeile.
    for (const [body, what, n] of [[{ facts: [["Alter", "12"], ["b".repeat(61), "1"]] }, "fact 2: the label", 60], [{ facts: [["Alter", "12"], ["Dauer", "2"], ["Ort", "w".repeat(201)]] }, "fact 3: the value", 200], [{ gets: ["Folien", "z".repeat(201)] }, "line 2 under «What you get»", 200]]) {
      const say = over(await save({ title: "Neu", ...body }), what, n, what); assert.equal(say.vars.what.vars.n, Number(/\d/.exec(what)[0])); assert.equal(s.all(), was, what + ": eine Absage hat etwas geändert");
    }
    const full = Object.fromEntries(fields.map(([key, , n]) => [key, "ä".repeat(n)])), lists = { facts: [["b".repeat(60), "w".repeat(200)]], gets: ["z".repeat(200)] };
    const r = await save({ ...full, ...lists }); assert.equal(r.s, 200, JSON.stringify(r.j)); assert.deepEqual(Object.fromEntries(Object.keys({ ...full, ...lists }).map((k) => [k, r.j.item[k]])), { ...full, ...lists }, "genau an der Grenze fehlt etwas");
  } finally { await s.down(); s.clean(); }
});

test("das formular eines moduls: eine angabe ohne «Label: value» fällt nicht mehr weg, die seite nennt sie; eine absage steht als satz da, und der text bleibt", async () => {
  for (const [text, n] of [["Age: 12 to 16\n\nohne Doppelpunkt", 2], ["Age:", 1], [": 12", 1], ["  \nAge: 12\n Ort :  \nDauer: 2", 2]]) {
    const f = await form(), facts = f.field("Facts"); facts.value = text;
    assert.equal(await f.save(), `Not saved: fact ${n} needs the form «Label: value».`, JSON.stringify(text));
    assert.deepEqual([f.sent, facts.value, f.p.document.activeElement === facts], [[], text, true], "gesendet, verloren, oder der Zeiger steht nicht im Feld");
  }
  // Leere Zeilen zählen nicht; ein Doppelpunkt im Wert gehört zum Wert.
  let f = await form(); f.field("Facts").value = "\nAge: 12\n\n Zeit : 10:15 bis 11:00 \n"; assert.equal(await f.save(), "Saved. Live within seconds."); assert.deepEqual(f.sent[0].facts, [["Age", "12"], ["Zeit", "10:15 bis 11:00"]]);
  f = await form(); f.field("Facts").value = ""; assert.equal(await f.save(), "Saved. Live within seconds."); assert.deepEqual(f.sent[0].facts, []);
  const long = "Ort: " + "w".repeat(201); f = await form(() => [400, { error: "fact 1: the value has at most 200 characters", say: { key: "msg.link.long", text: "{what} has at most {n} characters", vars: { what: { key: "msg.at.factValue", text: "fact {n}: the value", vars: { n: 1 } }, n: 200 } } }]);
  f.field("Facts").value = long; assert.equal(await f.save(), "Fact 1: the value has at most 200 characters."); assert.equal(f.field("Facts").value, long);
});

test("eine begründung: mehr als 2000 zeichen werden abgewiesen, im netz und auf der maschine, und nichts ist entschieden; 2000 kommen ganz an", async () => {
  const s = await lab(), n = LIMITS.reason; assert.equal(n, 2000);
  try {
    const was = s.all(), long = "g".repeat(n + 1), most = "G" + "g".repeat(n - 1), proposal = "/api/contributions/" + s.open, module = "/api/contributions/" + s.garten, application = "/api/applications/" + s.application;
    const unpublish = (reason) => spawnSync(process.execPath, ["--no-warnings", ADMIN, "unpublish", String(s.garten)], { encoding: "utf8", input: reason, env: { ...process.env, HOME: s.dir, DB_PATH: join(s.dir, "hub.sqlite"), MAIL_SEND: join(s.dir, "mail-stub.py"), MAIL_OUT: join(s.dir, "mails.jsonl"), CATALOGUE: join(s.dir, "catalogue.js"), CATALOGUE_BACKUPS: join(s.dir, "backups"), PYTHONDONTWRITEBYTECODE: "1" } });
    for (const [path, body, who] of [[proposal, { status: "admitted" }, s.rita], [proposal, { status: "rejected" }, s.rita], [proposal, { status: "published" }, s.olga], [module, { status: "admitted" }, s.olga], [application, { outcome: "approved" }, s.rita], [application, { outcome: "declined" }, s.rita]]) {
      const say = over(await s.call("PATCH", path, { ...body, reason: long }, who.token), "the reason", n, path + JSON.stringify(body)); assert.equal(say.key, "msg.reasonLong"); assert.equal(s.all(), was, path + ": eine Absage hat etwas geändert");
    }
    const m = unpublish(long); assert.notEqual(m.status, 0); assert.match(m.stderr, /the reason has at most 2000 characters/); assert.equal(s.all(), was, "der Befehl hat trotz der Absage etwas geändert");
    // Genau 2000: gespeichert und im Brief, bis zum letzten Zeichen.
    const kept = (table, id) => s.read((db) => db.prepare(`SELECT reason FROM ${table} WHERE id = ?`).get(id).reason);
    for (const [path, body, table, id, to] of [[proposal, { status: "rejected" }, "contributions", s.open, "anna@example.org"], [application, { outcome: "declined" }, "applications", s.application, "cara@example.org"]]) {
      const r = await s.call("PATCH", path, { ...body, reason: most }, s.rita.token); assert.equal(r.s, 200, JSON.stringify(r.j)); assert.equal(kept(table, id), most, path); assert.ok((await s.letter(to)).text.includes(most), to + ": im Brief fehlt etwas");
    }
    const done = unpublish(most); assert.equal(done.status, 0, done.stderr); assert.equal(kept("contributions", s.garten), most);
  } finally { await s.down(); s.clean(); }
});

test("teamseite: eine zu lange begründung geht ganz hinaus; die absage steht da, und der text bleibt im feld", async () => {
  const s = await lab(), long = "g".repeat(LIMITS.reason + 1); let no;
  try { no = await s.call("PATCH", "/api/contributions/" + s.open, { status: "rejected", reason: long }, s.rita.token); } finally { await s.down(); s.clean(); }
  const one = { id: 5, title: "Garten", area: "social", status: "reviewing", summary: "Ein Ablauf.", created: "2026-12-20T10:00:00.000Z", confirmed: "2026-12-20T10:00:00.000Z", submitter: { id: 9, name: "Anna Meier", email: "anna@example.org" }, files: [], checks: [] };
  const sent = [], refuse = (r) => { sent.push(r.body.reason); return [no.s, no.j]; };
  for (const [search, button, api] of [["?c=5", /^Decide$/, { "GET /api/contributions/5": () => [200, { ok: true, item: one }], "PATCH /api/contributions/5": refuse }], ["?tab=applications", /^decline$/, { "GET /api/applications": () => [200, { items: [{ id: 1, actor_name: "Cara", actor_email: "cara@example.org", text: "…", created: one.created, decided: null }] }], "PATCH /api/applications/1": refuse }]]) {
    const p = await page({ script: "assets/review.js", hosts: ["review"], path: "/review", search, store: store("owner"), api }); assert.deepEqual([p.errors, p.unanswered], [[], []], search);
    const fields = p.all((x) => x.tag === "textarea"); assert.deepEqual(fields.map((x) => [x.getAttribute("aria-label"), x.maxLength]), [["Reason", undefined]], search);
    for (const x of p.all((n) => n.tag === "select")) x.value = "rejected"; fields[0].value = long; p.withText(button, "button")[0].click(); await p.settle();
    assert.deepEqual([sent.pop(), fields[0].value], [long, long], search + ": gekürzt"); assert.equal(p.withText(/^The reason has at most 2000 characters\.$/).length > 0, true, search + ": die Absage steht nicht da");
  }
});

test("ein dienst: name und beschreibung mit einem zeichen zu viel werden abgewiesen, das formular schneidet nichts ab", async () => {
  assert.doesNotMatch(readFileSync(join(ROOT, "services.html"), "utf8"), /maxlength=/i);   // was die Seite nach der Absage zeigt: services-page.test.mjs
  const s = await lab();
  try {
    const was = s.all(), add = (more) => s.call("POST", "/api/me/services", { name: "Sicherung", check: "webhook:", ...more }, s.anna.token), bad = [["name", 80, "the name"], ["what", 160, "the text under «What it serves»"]];
    for (const [key, n, what] of bad) { over(await add({ [key]: "s".repeat(n + 1) }), what, n, key); assert.equal(s.all(), was, key + ": trotz der Absage eingetragen"); }
    const r = await add({ name: "n".repeat(80), what: "w".repeat(160) }); assert.equal(r.s, 200, JSON.stringify(r.j)); assert.deepEqual([r.j.item.name, r.j.item.what], ["n".repeat(80), "w".repeat(160)]);
    const now = s.all(); for (const [key, n, what] of bad) { over(await s.call("PATCH", "/api/me/services/" + r.j.item.id, { [key]: "s".repeat(n + 1) }, s.anna.token), what, n, key + ", ändern"); assert.equal(s.all(), now, key + ": trotz der Absage geändert"); }
  } finally { await s.down(); s.clean(); }
});
