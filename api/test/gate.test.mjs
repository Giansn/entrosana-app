// gate.test.mjs — ein veröffentlichtes Modul zurücknehmen (gate.mjs, 2026-12-27, Textprüfung T6), geprüft mit dem echten Dienst
// und dem echten Befehl:
//   - auf der Prüfseite und auf der Maschine geschieht dasselbe: das Modul geht aus dem Katalog, Beitragende und Punkte gehen
//     mit, der Beitrag trägt den neuen Grund, und die Person bekommt denselben Brief
//   - ohne Grund geschieht nichts; auf der Maschine steht er nie auf der Zeile
//   - lässt sich der Katalog nicht ändern, bleibt alles, wie es war, und niemand bekommt einen Brief
//   - einen fremden Vorschlag zieht niemand zurück, auch der Eigentümer nicht (T6b)
// Kein Netz ausser 127.0.0.1; freier Port, eigenes HOME, Briefe in eine Datei (api-stand-in.mjs).
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { request } from "node:http";
import { DatabaseSync } from "node:sqlite";
import { readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { up, ADMIN } from "./api-stand-in.mjs";

const REASON = "Der Ablauf nennt eine Schule,\ndie nichts davon weiss: Grundwort.";
const entry = (slug, track, title) => `   {\n    "slug":"${slug}",\n    "track":"${track}",\n    "title":"${title}",\n    "lede":"Ein Satz."\n   }`;
const catalogue = (...entries) => `window.__catalogue = {\n "modules": {\n  "title": "Modules",\n  "list": [\n${entries.join(",\n")}\n  ]\n }\n};\n`;
const FULL = catalogue(entry("garten", "contributed", "Garten"), entry("wald", "contributed", "Wald"), entry("original", "modules", "Original"));

// Olga Eigentümerin, Rita prüft, Anna hat drei Module, an «garten» wirkt Ben mit; Cleo hat ihr Konto gelöscht und ihr Modul behalten.
const lab = async (env = {}) => {
  const s = await up({ env, prepare: (db, { account, now }) => {
    const olga = account("olga@example.org", "Olga Owner", { role: "owner" }), rita = account("rita@example.org", "Rita Reviewer", { role: "reviewer" });
    const anna = account("anna@example.org", "Anna Meier", { role: "contributor" }), ben = account("ben@example.org", "Ben Muster"), cleo = account("cleo@example.org", "Cleo Kern", { role: "contributor" });
    const put = (who, title, status, slug) => Number(db.prepare("INSERT INTO contributions(actor_id, kind, title, area, summary, status, created, confirmed, decided, decided_by, reason, slug, published, published_by) VALUES (?, 'module', ?, 'social', 'Ein Ablauf in klaren Schritten, mit einem Protokoll zu jedem.', ?, ?, ?, ?, ?, 'Passt gut.', ?, ?, ?)")
      .run(who.id, title, status, now, now, now, olga.id, slug, slug ? now : null, slug ? olga.id : null).lastInsertRowid);
    const c = { garten: put(anna, "Garten", "published", "garten"), wald: put(anna, "Wald", "published", "wald"), original: put(anna, "Original", "published", "original"), cleo: put(cleo, "Teich", "published", "teich"), open: put(anna, "Offen", "reviewing", null), own: put(olga, "Eigenes", "reviewing", null) };
    for (const [slug, who] of [["garten", anna], ["garten", ben], ["wald", anna], ["original", anna]]) db.prepare("INSERT INTO module_contributors(slug, actor_id, added) VALUES (?,?,?)").run(slug, who.id, "2026-12-01");
    for (const [slug, who] of [["garten", ben], ["garten", rita], ["wald", ben]]) db.prepare("INSERT INTO points(slug, actor_id, created) VALUES (?,?,?)").run(slug, who.id, "2026-12-01");
    db.prepare("UPDATE actors SET email = NULL WHERE id = ?").run(cleo.id);
    return { olga, rita, anna, ben, c };
  } });
  s.write = (text) => writeFileSync(join(s.dir, "catalogue.js"), text); s.write(FULL);
  s.admin = (args, input = "", more = {}) => { const r = spawnSync(process.execPath, ["--no-warnings", ADMIN, ...args.map(String)], { encoding: "utf8", input, env: { ...process.env, HOME: s.dir, DB_PATH: join(s.dir, "hub.sqlite"), MAIL_SEND: join(s.dir, "mail-stub.py"), MAIL_OUT: join(s.dir, "mails.jsonl"), CATALOGUE: join(s.dir, "catalogue.js"), CATALOGUE_BACKUPS: join(s.dir, "backups"), PYTHONDONTWRITEBYTECODE: "1", ...more } }); return { code: r.status, out: r.stdout, err: r.stderr }; };
  s.net = (id, reason, who = s.olga) => s.call("PATCH", "/api/contributions/" + id, { status: "admitted", reason }, who.token);
  // Alles, was ein Rückweg ändern kann, ohne die Zeiten des Anlegens.
  s.state = () => ({ file: s.catalogue(), mails: s.mails(), ...s.read((db) => ({
    contributions: db.prepare("SELECT id, status, slug, reason, published IS NULL AS unpublished, published_by, decided_by FROM contributions ORDER BY id").all().map((r) => ({ ...r })),
    contributors: db.prepare("SELECT slug, actor_id FROM module_contributors ORDER BY slug, actor_id").all().map((r) => ({ ...r })), points: db.prepare("SELECT slug, actor_id FROM points ORDER BY slug, actor_id").all().map((r) => ({ ...r })) })) });
  s.chain = () => s.lines().filter((l) => /^(unpublish|decision)/.test(l.kind)).map((l) => [l.kind, l.actor_id, l.resource, l.text]);
  return s;
};
const end = async (...all) => { for (const s of all) { await s.down(); s.clean(); } };

test("zurücknehmen: die prüfseite und die maschine tun dasselbe, bis auf das wort in der kette", async () => {
  const net = await lab(), machine = await lab();
  try {
    const r = await net.net(net.c.garten, REASON); assert.equal(r.s, 200, JSON.stringify(r.j)); assert.deepEqual([r.j.item.status, r.j.item.reason, r.j.item.slug], ["admitted", REASON, null]);
    await net.letter("anna@example.org"); await net.line("decision.mail");
    const m = machine.admin(["unpublish", machine.c.garten], REASON + "\n"); assert.equal(m.code, 0, m.err);
    const a = net.state(), b = machine.state(); assert.deepEqual(b, a, "die Maschine lässt etwas anderes zurück als die Prüfseite");
    // Das eine Modul ist weg, das andere steht noch, mit seinen Leuten und Punkten.
    assert.ok(!a.file.includes('"garten"') && a.file.includes('"wald"') && a.file.includes('"original"'));
    assert.deepEqual([...new Set(a.contributors.map((x) => x.slug))], ["original", "wald"]); assert.deepEqual(a.points, [{ slug: "wald", actor_id: net.ben.id }]);
    assert.deepEqual(a.contributions.filter((c) => c.reason !== "Passt gut."), [{ id: net.c.garten, status: "admitted", slug: null, reason: REASON, unpublished: 1, published_by: null, decided_by: net.olga.id }]);
    // Der Brief: einer, an die Person, mit dem Grund; im Betreff die Nummer, nicht der Titel; ohne eigene Antwortadresse wie jeder Entscheid.
    assert.equal(a.mails.length, 1); const { to, subject, text, ...rest } = a.mails[0]; assert.deepEqual([to, Object.keys(rest)], ["anna@example.org", []]);
    assert.equal(subject, `entrosana platform: the module from your contribution #${net.c.garten} was taken back`);
    assert.equal(text, `Hello,\n\nthe module from your contribution #${net.c.garten} was taken back: it is no longer in the catalogue.\n\nIts title:\nGarten\n\nReason given by the team:\n${REASON}\n\nIts page with all later changes to the text, its points and its list of contributors went with it. Your contribution stays as you sent it; it is still admitted, but no longer published.\n\nIts status page: https://entrosana.app/contribute/status?id=${net.c.garten}\n\nentrosana`);
    assert.ok(m.out.includes(text), "der Befehl zeigt nicht, was er verschickt hat");
    // Die Kette: wer im Netz, der Eigentümer auf der Maschine; nie der Grund.
    const of = "contribution:" + net.c.garten;
    assert.deepEqual(net.chain(), [["unpublish", net.olga.id, of, "taken back from the catalogue (reason on the contribution)"], ["decision.mail", null, of, "taken back: decision mail sent"]]);
    assert.deepEqual(machine.chain(), [["unpublish", null, of, "taken back from the catalogue via cli (owner on the machine) (reason on the contribution)"], ["decision.mail", null, of, "taken back: decision mail sent"]]);
    assert.ok(!JSON.stringify([...net.lines(), ...machine.lines()]).includes("Grundwort"));
    // Und die Person liest auf ihrer Statusseite den neuen Grund, nicht den der Veröffentlichung.
    for (const s of [net, machine]) { const own = await s.call("GET", "/api/contributions/" + s.c.garten, undefined, s.anna.token); assert.deepEqual([own.s, own.j.item.status, own.j.item.reason], [200, "admitted", REASON]); }
  } finally { await end(net, machine); }
});

test("zurücknehmen: ohne grund, ohne recht, ein original des katalogs, ein zweites mal: nichts ändert sich, kein brief", async () => {
  const s = await lab();
  try {
    const before = JSON.stringify([s.state(), s.lines().length]), same = (what) => assert.equal(JSON.stringify([s.state(), s.lines().length]), before, what + " hat etwas geändert");
    for (const bad of [undefined, "", "  \n ", "ab"]) { const r = await s.net(s.c.garten, bad); assert.deepEqual([r.s, r.j], [400, { error: "reason required" }]); same("ein leerer Grund im Netz"); }
    for (const who of [s.rita, s.anna, s.ben]) { assert.equal((await s.net(s.c.garten, REASON, who)).s, 403); same("ein Konto ohne das Recht"); }
    const orig = await s.net(s.c.original, REASON); assert.equal(orig.s, 409); assert.match(orig.j.error, /^original catalogue entry/); same("ein Original des Katalogs im Netz");
    for (const [args, input, say] of [[["unpublish", s.c.garten], "", /der Grund fehlt/], [["unpublish", s.c.garten], " \n", /der Grund fehlt/], [["unpublish", s.c.garten], "ab", /reason required/], [["unpublish", s.c.garten, "Spam"], REASON, /der Grund gehört nicht auf die Zeile.*«unpublish <nummer>»/],
      [["unpublish", s.c.original], REASON, /original catalogue entry/], [["unpublish", s.c.open], REASON, /nicht veröffentlicht \(Stand: reviewing\)/], [["unpublish", 999], REASON, /kein Beitrag #999/], [["unpublish", "garten"], REASON, /kein Beitrag #garten/], [["unpublish"], REASON, /kein Beitrag/]]) {
      const r = s.admin(args, input); assert.equal(r.code, 1, args.join(" ") + ": " + r.out); assert.match(r.err, say); same(args.join(" ") + " auf der Maschine");
    }
    // Veröffentlicht wird nur auf der Prüfseite: den Befehl dafür gibt es nicht mehr, er schrieb niemandem.
    const gone = s.admin(["publish", s.c.open]); assert.equal(gone.code, 2); assert.match(gone.out, /^Befehle: /); assert.doesNotMatch(gone.out, /\| publish/); same("publish");
  } finally { await end(s); }
});

test("zurücknehmen: lässt sich der katalog nicht ändern, bleibt alles, wie es war, und niemand bekommt einen brief", async () => {
  const s = await lab();
  try {
    // Zweimal ein Fehler der Datei: ein Eintrag, der anders geschrieben ist, als removeEntry ihn sucht; und keine Sicherungskopie möglich.
    const odd = FULL.replace('"slug":"garten"', '"slug" : "garten"');
    for (const [name, prepare] of [["anders geschrieben", () => s.write(odd)], ["keine Sicherung", () => { s.write(FULL); rmSync(join(s.dir, "backups"), { recursive: true, force: true }); writeFileSync(join(s.dir, "backups"), "eine Datei, kein Ordner"); }]]) {
      prepare(); const before = JSON.stringify(s.state()), n = s.lines().length;
      const r = await s.net(s.c.garten, REASON); assert.deepEqual([r.s, r.j], [500, { error: "the catalogue file could not be changed; the module is still published" }], name);
      const m = s.admin(["unpublish", s.c.garten], REASON); assert.equal(m.code, 1); assert.match(m.err, /the module is still published/);
      assert.equal(JSON.stringify(s.state()), before, name + ": etwas ist trotzdem geschehen"); assert.deepEqual(s.lines().slice(n).map((l) => l.kind), ["unpublish.failed", "unpublish.failed"]);
    }
    await s.quiet(); assert.equal(s.mails().length, 0);
    // Steht der Eintrag nicht mehr in der Datei (jemand hat ihn von Hand entfernt), geht der Rest trotzdem.
    rmSync(join(s.dir, "backups")); s.write(catalogue(entry("wald", "contributed", "Wald")));
    const m = s.admin(["unpublish", s.c.garten], REASON); assert.equal(m.code, 0, m.err); assert.match(m.out, /stand schon nicht mehr in der Datei/);
    assert.ok(!s.state().contributors.some((x) => x.slug === "garten")); assert.equal(s.mails().length, 1);
  } finally { await end(s); }
});

test("zurücknehmen auf der maschine: ein brief, der nicht hinausgeht, und ein konto ohne adresse", async () => {
  const s = await lab();
  try {
    const m = s.admin(["unpublish", s.c.garten], REASON, { MAIL_FAIL_ON: "Grundwort" }); assert.equal(m.code, 1);
    assert.match(m.err, /Der Brief ging NICHT hinaus \(SMTPDataError 554\)\. Zurückgenommen ist das Modul trotzdem\. Von Hand schicken:/); assert.ok(m.err.includes(REASON), "der Text zum Schicken von Hand fehlt");
    assert.deepEqual(s.chain().map((l) => l[3]), ["taken back from the catalogue via cli (owner on the machine) (reason on the contribution)", "taken back: decision mail failed"]);
    assert.ok(!s.catalogue().includes('"garten"')); assert.equal(s.state().contributions.find((c) => c.id === s.c.garten).status, "admitted");
    // Cleo hat ihr Konto gelöscht und das Modul unter ihrem Namen behalten: es gibt niemanden, dem man schreiben könnte.
    s.write(catalogue(entry("teich", "contributed", "Teich"), entry("wald", "contributed", "Wald")));
    const c = s.admin(["unpublish", s.c.cleo], REASON); assert.equal(c.code, 0, c.err); assert.match(c.out, /Kein Brief: das Konto \d+ ist gelöscht\./); assert.equal(s.mails().length, 0);
    assert.match(c.out, new RegExp(`Der Beitrag ${s.c.cleo} ist gelöscht, sein Konto gibt es nicht mehr\\.`)); assert.ok(!s.state().contributions.some((x) => x.id === s.c.cleo));
  } finally { await end(s); }
});

// Wer sein Konto löscht, darf ein veröffentlichtes Modul unter seinem Namen stehen lassen. Kommt es später doch aus dem Katalog,
// blieben Name, Titel und Text für immer: niemand durfte den Vorschlag mehr löschen (zweite Durchsicht, 2026-12-27).
test("zurücknehmen: hat die person ihr konto gelöscht, gehen ihr vorschlag und zuletzt ihr name mit", async () => {
  const s = await lab();
  try {
    const cleo = () => s.read((db) => ({ ...db.prepare("SELECT id, name, email FROM actors WHERE id = (SELECT MAX(id) FROM actors WHERE kind = 'email' AND email IS NULL)").get() })), id = cleo().id;
    const second = s.read((db) => Number(db.prepare("INSERT INTO contributions(actor_id, kind, title, area, summary, status, created, slug, published) SELECT actor_id, kind, 'Bach', area, summary, status, created, 'bach', published FROM contributions WHERE id = ?").run(s.c.cleo).lastInsertRowid));
    s.write(catalogue(entry("teich", "contributed", "Teich"), entry("bach", "contributed", "Bach"), entry("wald", "contributed", "Wald")));
    let r = await s.net(s.c.cleo, REASON); assert.deepEqual([r.s, r.j], [200, { ok: true, item: null, deleted: s.c.cleo }]);
    assert.deepEqual(cleo(), { id, name: "Cleo Kern", email: null }, "ein zweites Modul steht noch unter dem Namen"); assert.ok(!s.catalogue().includes('"teich"') && s.catalogue().includes('"bach"'));
    r = await s.net(second, REASON); assert.equal(r.s, 200); assert.deepEqual(cleo(), { id, name: "(erased)", email: null }); assert.ok(!s.state().contributions.some((x) => x.id === s.c.cleo || x.id === second));
    assert.deepEqual(s.chain().map((l) => l[3]), Array(2).fill("taken back from the catalogue; proposal deleted, its account was erased before")); assert.equal(s.mails().length, 0);
    assert.equal((await s.call("GET", "/api/contributions/" + second, undefined, s.olga.token)).s, 404);
    // Bei allen anderen bleibt der Vorschlag, wie bisher.
    r = await s.net(s.c.wald, REASON); assert.deepEqual([r.s, r.j.item.status], [200, "admitted"]);
  } finally { await end(s); }
});

// Wer an fremden Modulen mitwirkt und sein Konto löscht, stand weiter mit Namen auf deren Seite: die Zeile «Contributed by …» liegt in
// der Datei des Katalogs, und die rechnete beim Löschen niemand neu (zweite Durchsicht). Jeder Brief und jede Seite verspricht das Gegenteil.
test("konto löschen: der name geht auch von den modulen, an denen die person nur mitwirkte; geht das nicht, steht es in der kette", async () => {
  const s = await lab();
  try {
    const by = (slug) => new RegExp(`"slug": ?"${slug}"[^}]*?"by": ?"([^"]*)"`).exec(s.catalogue())?.[1];
    s.write(catalogue(entry("garten", "contributed", "Garten").replace('"lede"', '"by":"Anna Meier, Ben Muster",\n    "lede"'), entry("wald", "contributed", "Wald").replace('"lede"', '"by":"Anna Meier",\n    "lede"'))); assert.equal(by("garten"), "Anna Meier, Ben Muster");
    const r = await s.call("DELETE", "/api/me", { account: s.ben.email }, s.ben.token); assert.equal(r.s, 200, JSON.stringify(r.j));
    assert.deepEqual([by("garten"), by("wald")], ["Anna Meier", "Anna Meier"]); assert.doesNotMatch(s.catalogue(), /Ben Muster/); assert.equal(s.lines().filter((l) => l.kind === "erase.name.failed").length, 0);
  } finally { await end(s); }
  const t = await lab();
  try {   // ein Eintrag, der anders geschrieben ist, als ihn das Programm sucht: gelöscht wird trotzdem, und das Team erfährt, wo der Name noch steht
    t.write(FULL.replace('"slug":"garten"', '"slug" : "garten"')); assert.equal((await t.call("DELETE", "/api/me", { account: t.ben.email }, t.ben.token)).s, 200);
    assert.deepEqual(t.lines().filter((l) => l.kind === "erase.name.failed").map((l) => [l.resource, l.text]), [["module:garten", "the catalogue file could not be changed; the module's page still shows the name of an erased account"]]);
  } finally { await end(t); }
});

// Zwei Entscheide zugleich (zweite Durchsicht): die Zeile wurde gelesen, bevor der Rumpf da war. Entschied inzwischen jemand anders,
// galten beide: der Vorschlag hiess «rejected», das Modul stand im Katalog, und zwei Briefe gingen hinaus.
test("entscheiden: kommt der rumpf einer anfrage erst nach einem anderen entscheid, gilt der erste, und der zweite hört 409", async () => {
  const s = await lab();
  try {
    let go; const begun = new Promise((ok) => { go = ok; });
    const late = new Promise((ok, bad) => { const r = request(s.base + "/api/contributions/" + s.c.open, { method: "PATCH", headers: { "Content-Type": "application/json", Authorization: "Bearer " + s.olga.token, Expect: "100-continue", "CF-Connecting-IP": "203.0.113.7" } },
      (res) => { let t = ""; res.on("data", (d) => { t += d; }); res.on("end", () => ok({ s: res.statusCode, j: JSON.parse(t) })); }); r.on("error", bad); r.on("continue", () => go(r)); r.flushHeaders(); });
    const held = await begun;                                  // der Dienst hat den Kopf und wartet auf den Rumpf
    const first = await s.call("PATCH", "/api/contributions/" + s.c.open, { status: "published", reason: "Passt gut." }, s.olga.token); assert.equal(first.s, 200, JSON.stringify(first.j));
    held.end(JSON.stringify({ status: "rejected", reason: "Der Ablauf fehlt." })); const second = await late;
    assert.deepEqual([second.s, second.j.error], [409, "no transition published → rejected"]); assert.equal(s.state().contributions.find((c) => c.id === s.c.open).status, "published");
    await s.quiet(); assert.deepEqual(s.mails().map((m) => /published|rejected/.exec(m.text)[0]), ["published"]);
  } finally { await end(s); }
});

// Erst die Sperre der Datenbank, dann die Datei (zweite Durchsicht): war die Datenbank belegt, stand das Modul schon nicht mehr im
// Katalog (oder schon darin), und die Zeile sagte noch das Alte. Ein zweiter Versuch schrieb dann einen zweiten Eintrag.
test("tor: ist die datenbank belegt, ändert weder das veröffentlichen noch das zurücknehmen den katalog", async () => {
  const s = await lab();
  try {
    const token = readFileSync(join(s.dir, ".config", "entrosana-api.token"), "utf8").trim();   // die Konsole: sie schreibt beim Anmelden nichts in die Datenbank
    s.read((db) => db.prepare("INSERT OR IGNORE INTO roles(actor_id, role, granted) SELECT id, 'owner', created FROM actors WHERE kind = 'service'").run());
    const patch = (id, body) => fetch(s.base + "/api/contributions/" + id, { method: "PATCH", headers: { "X-Entrosana-Token": token, "Content-Type": "application/json" }, body: JSON.stringify(body) }).then((r) => r.status);
    const before = JSON.stringify(s.state()), other = new DatabaseSync(join(s.dir, "hub.sqlite")); other.exec("BEGIN IMMEDIATE");
    let codes; try { codes = await Promise.all([patch(s.c.open, { status: "published", reason: "Passt gut." }), patch(s.c.garten, { status: "admitted", reason: REASON })]); assert.equal(s.catalogue(), FULL, "die Datei ist schon geändert"); }
    finally { other.exec("ROLLBACK"); other.close(); }
    assert.deepEqual(codes, [500, 500]); await s.quiet(); assert.equal(JSON.stringify(s.state()), before);
    // Danach geht beides, je einmal.
    assert.deepEqual([await patch(s.c.open, { status: "published", reason: "Passt gut." }), await patch(s.c.garten, { status: "admitted", reason: REASON })], [200, 200]);
    assert.equal(s.catalogue().split('"title":"Offen"').length, 2); assert.ok(!s.catalogue().includes('"garten"'));
  } finally { await end(s); }
});

// Die Statusseite und das Konto zeigen, was jemand selbst geschickt hat. Für das Team stand dort die ganze Schlange unter «What you
// sent», mit Knöpfen zum Zurückziehen und Löschen fremder Vorschläge, ohne Grund und ohne Brief (zweite Durchsicht).
test("liste der vorschläge: «mine» gibt nur eigene, auch dem team; ein einzelner sagt, ob er der eigene ist", async () => {
  const s = await lab();
  try {
    const ids = async (who, q = "") => (await s.call("GET", "/api/contributions" + q, undefined, who.token)).j.items.map((c) => c.id).sort((a, b) => a - b), all = Object.values(s.c).sort((a, b) => a - b);
    assert.deepEqual(await ids(s.olga), all); assert.deepEqual(await ids(s.olga, "?mine=1"), [s.c.own]); assert.deepEqual(await ids(s.rita, "?mine=1"), []);
    assert.deepEqual(await ids(s.anna, "?mine=1"), await ids(s.anna)); assert.deepEqual(await ids(s.anna, "?mine=1&status=reviewing"), [s.c.open]);
    const own = async (who, id) => (await s.call("GET", "/api/contributions/" + id, undefined, who.token)).j.item.own;
    assert.deepEqual([await own(s.olga, s.c.open), await own(s.olga, s.c.own), await own(s.anna, s.c.open), await own(s.rita, s.c.open)], [false, true, true, false]);
  } finally { await end(s); }
});

test("zurückziehen: nur, wer eingereicht hat; der eigentümer lehnt einen fremden vorschlag ab, mit grund und brief", async () => {
  const s = await lab(), withdraw = (id, who) => s.call("PATCH", "/api/contributions/" + id, { status: "withdrawn" }, who.token);
  try {
    for (const who of [s.olga, s.rita, s.ben]) { const r = await withdraw(s.c.open, who); assert.equal(r.s, 403, JSON.stringify(r.j)); }
    assert.equal(s.state().contributions.find((c) => c.id === s.c.open).status, "reviewing"); assert.equal(s.lines().filter((l) => l.kind === "contribution.withdrawn").length, 0);
    assert.equal((await withdraw(s.c.own, s.olga)).s, 200, "den eigenen Vorschlag zieht auch der Eigentümer zurück");
    const no = await s.call("PATCH", "/api/contributions/" + s.c.open, { status: "rejected", reason: "Es fehlt der Ablauf." }, s.olga.token); assert.equal(no.s, 200);
    assert.match((await s.letter("anna@example.org")).text, /was rejected[^]*Reason given by the reviewer:\nEs fehlt der Ablauf\./);
  } finally { await end(s); }
});

// Textprüfung T11: «in Prüfung nehmen» verlangte einen Grund, und die Seite versprach, jeder Grund gehe per Brief hinaus. Zu
// diesem Schritt ging nie einer; der Grund stand nur auf der Statusseite. Es ist ein Schritt, kein Entscheid.
test("in prüfung nehmen: ohne grund und ohne brief; ein mitgeschickter grund bleibt nirgends, und jeder entscheid verlangt ihn weiter", async () => {
  const s = await lab();
  try {
    s.read((db) => db.prepare("UPDATE contributions SET status = 'confirmed', reason = NULL, decided = NULL, decided_by = NULL WHERE id IN (?, ?)").run(s.c.open, s.c.own));
    const patch = (id, body, who = s.rita) => s.call("PATCH", "/api/contributions/" + id, body, who.token), row = (id) => { const r = s.state().contributions.find((c) => c.id === id); return [r.status, r.reason, r.decided_by]; };
    for (const [id, body] of [[s.c.open, { status: "reviewing" }], [s.c.own, { status: "reviewing", reason: "Das Kennwort Sichtung." }]]) {
      const r = await patch(id, body); assert.equal(r.s, 200, JSON.stringify(r.j)); assert.deepEqual([r.j.item.status, r.j.item.reason || null], ["reviewing", null]); assert.deepEqual(row(id), ["reviewing", null, null]);
    }
    const chain = s.lines().filter((l) => l.kind === "contribution.reviewing"); assert.deepEqual(chain.map((l) => [l.actor_id, l.text]), [[s.rita.id, "reviewing"], [s.rita.id, "reviewing"]]);
    assert.ok(!s.lines().some((l) => /Kennwort/.test(l.text)));
    // Die Entscheide: ohne Grund geschieht nichts, mit Grund geht er per Brief an die Person.
    for (const [status, who] of [["admitted", s.rita], ["rejected", s.rita], ["published", s.olga]]) for (const reason of [undefined, "", " ab "]) { const r = await patch(s.c.open, { status, reason }, who); assert.deepEqual([r.s, r.j.error], [400, "reason required"], status); }
    assert.deepEqual(row(s.c.open), ["reviewing", null, null]);
    assert.equal((await patch(s.c.open, { status: "rejected", reason: "Es fehlt der Ablauf." })).s, 200); await s.letter("anna@example.org"); await s.line("decision.mail");
    assert.deepEqual(s.mails().map((m) => [m.to, m.subject]), [["anna@example.org", `entrosana platform: your contribution #${s.c.open} was rejected`]], "zu «in Prüfung nehmen» ging ein Brief hinaus");
  } finally { await end(s); }
});

// Gefunden beim Ansehen der Prüfseite (2026-12-27): «admit and publish», seit dem 9. September ein Schritt und die erste Wahl des
// Eigentümers, wurde immer mit «no admission on record» abgewiesen, und jeder Vorschlag in Prüfung zeigte ein geschlossenes Tor.
test("annehmen und veröffentlichen in einem schritt geht; ohne annahme bleibt das tor für «admitted» zu, und alle anderen prüfungen gelten", async () => {
  const s = await lab();
  try {
    const patch = (id, body) => s.call("PATCH", "/api/contributions/" + id, body, s.olga.token), checks = async (id) => (await s.call("GET", "/api/contributions/" + id, undefined, s.olga.token)).j.item.checks;
    s.read((db) => db.prepare("UPDATE contributions SET status = 'confirmed', reason = NULL, decided = NULL, decided_by = NULL WHERE id = ?").run(s.c.open));
    assert.equal((await patch(s.c.open, { status: "reviewing" })).s, 200); assert.deepEqual(await checks(s.c.open), []);
    const r = await patch(s.c.open, { status: "published", reason: "Passt gut." }); assert.equal(r.s, 200, JSON.stringify(r.j)); assert.deepEqual([r.j.item.status, r.j.item.slug, r.j.item.decided_by, r.j.second_reading], ["published", "offen", s.olga.id, false]);
    assert.ok(s.catalogue().includes('"offen"')); assert.match((await s.letter("anna@example.org")).text, /Passt gut\./);
    assert.deepEqual(s.lines().filter((l) => l.resource === "contribution:" + s.c.open && /admitted|publish/.test(l.kind)).map((l) => [l.kind, l.actor_id]), [["contribution.admitted", s.olga.id], ["publish", s.olga.id]]);
    // Ein angenommener Beitrag ohne Annahme in den Büchern geht weiter nicht hinaus, und die übrigen Prüfungen gelten auch im einen Schritt.
    s.read((db) => { db.prepare("UPDATE contributions SET status = 'admitted', decided_by = NULL WHERE id = ?").run(s.c.own); });
    assert.deepEqual(await checks(s.c.own), ["no admission on record"]); assert.equal((await patch(s.c.own, { status: "published", reason: "Passt gut." })).s, 409);
    s.read((db) => { db.prepare("UPDATE contributions SET status = 'reviewing', summary = 'Kurz.' WHERE id = ?").run(s.c.own); });
    const no = await patch(s.c.own, { status: "published", reason: "Passt gut." }); assert.deepEqual([no.s, no.j.error], [409, "publication blocked: proposal shorter than 40 characters"]);
  } finally { await end(s); }
});
