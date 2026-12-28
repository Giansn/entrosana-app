// hold.test.mjs — das Team nimmt aus der Öffentlichkeit, was ein Konto öffentlich gestellt hat, und gibt es wieder frei
// (029, 2026-12-27). Geprüft mit dem echten Dienst und dem echten Befehl (admin.mjs hold, lift):
//   - jeder öffentliche Weg antwortet währenddessen wie bei einem Konto, das es nie gab, auch die Adresse einer Datei, die
//     jemand schon hat; danach ist alles Byte für Byte wieder wie zuvor
//   - kein Aufruf im Netz setzt oder löst es, auch nicht einer des Teams
//   - das Konto selbst liest, ändert, exportiert und löscht wie zuvor und sieht den Grund
//   - die Kette nennt Nummer und Art, nie den Grund oder den Namen
// Kein Netz ausser 127.0.0.1; freier Port, eigenes HOME, Briefe in eine Datei (api-stand-in.mjs).
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { open, migrate } from "../db.mjs";
import { setHold, liftHold, holdOf, holdView, REASON_MAX } from "../hold.mjs";
import { savePortfolio } from "../portfolio.mjs";
import { publicProfile, publicProfileBySlug, searchPublic } from "../journal.mjs";
import { oldShape } from "./old-shape.mjs";
import { up, SERVER, ADMIN } from "./api-stand-in.mjs";

const NOW = new Date().toISOString();
const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";
const PLAIN_KEY = createHash("sha256").update(Buffer.from(PNG, "base64")).digest("hex").slice(0, 32);   // so ist der gewöhnliche Schlüssel gerechnet
const REASON = "Die Seite spricht für eine Schule, die nichts davon weiss: Grundwort.";
const person = (db, email, name, page = 1) => Number(db.prepare("INSERT INTO actors(kind,email,name,created,confirmed,public_page) VALUES ('email',?,?,?,?,?)").run(email, name, NOW, NOW, page).lastInsertRowid);

test("migration 029: bestehende konten bleiben, wie sie sind; niemand ist zurückgehalten", () => {
  const db = oldShape(28), a = person(db, "anna@example.org", "Anna Meier");
  const rows = db.prepare("SELECT * FROM actors").all(), was = Object.keys(rows[0]), page = () => publicProfile(db, a);   // verglichen werden die Spalten von damals
  assert.ok(migrate(db).applied >= 1);
  assert.deepEqual(db.prepare(`SELECT ${was.join(", ")} FROM actors`).all(), rows);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM holds").get().n, 0); assert.equal(holdOf(db, a), null); assert.equal(holdView(null), null);
  assert.equal(page().name, "Anna Meier");
  // Geht die Zeile eines Kontos je ganz, geht die hier mit: wer später dieselbe Nummer bekommt, beginnt frei.
  setHold(db, a, "Grund"); assert.equal(page(), null);
  db.prepare("DELETE FROM actors WHERE id = ?").run(a); assert.equal(db.prepare("SELECT COUNT(*) n FROM holds").get().n, 0);
  assert.throws(() => setHold(db, 99999, "Grund"), /FOREIGN KEY constraint failed/);
  db.close();
});

test("die regel: ein grund muss sein, höchstens 600 zeichen; ein zweites mal ersetzt ihn und behält den beginn", () => {
  const { db } = open(":memory:"), a = person(db, "anna@example.org", "Anna Meier"), b = person(db, "ben@example.org", "Ben Meier");
  for (const bad of ["", "   \n ", null, undefined]) assert.throws(() => setHold(db, a, bad), (e) => e.status === 400 && /a reason is needed/.test(e.message));
  assert.throws(() => setHold(db, a, "x".repeat(REASON_MAX + 1)), (e) => e.status === 400 && /at most 600 characters/.test(e.message));
  assert.equal(holdOf(db, a), null, "eine Absage darf nichts setzen"); assert.equal(db.prepare("SELECT COUNT(*) n FROM audit").get().n, 0);
  const first = setHold(db, a, "x".repeat(REASON_MAX)); assert.equal(first.again, false); assert.match(first.pic, /^[0-9a-f]{32}$/);
  db.prepare("UPDATE holds SET since = '2026-12-01T00:00:00.000Z', mailed = '2026-12-01T00:00:01.000Z'").run();
  const second = setHold(db, a, "Zeile eins\r\nZeile zwei\u0007\u202e "); assert.equal(second.again, true);
  assert.deepEqual([second.since, second.pic, second.reason, second.mailed], ["2026-12-01T00:00:00.000Z", first.pic, "Zeile eins\nZeile zwei", null]);
  assert.deepEqual(holdView(second), { since: second.since, reason: second.reason }, "der Teil des Bildschlüssels bleibt hier");
  // Nur dieses Konto; und wieder frei, einmal.
  assert.equal(publicProfile(db, a), null); assert.equal(publicProfile(db, b).name, "Ben Meier");
  assert.deepEqual(searchPublic(db, "Meier").people.map((p) => p.name), ["Ben Meier"]);
  // Der Name in der Adresse ist solange frei: ein späteres Konto gleichen Namens steht unter ihm, danach wieder mit Nummer.
  const twin = person(db, "anna2@example.org", "Anna Meier"); assert.equal(publicProfile(db, twin).slug, "anna_meier"); assert.equal(publicProfileBySlug(db, "anna_meier").id, twin);
  assert.equal(liftHold(db, a), true); assert.equal(liftHold(db, a), false); assert.equal(publicProfile(db, a).name, "Anna Meier");
  assert.equal(publicProfileBySlug(db, "anna_meier").id, a); assert.equal(publicProfile(db, twin).slug, "anna_meier_" + twin);
  assert.deepEqual(db.prepare("SELECT kind, actor_id, resource, text FROM audit ORDER BY seq").all().map((l) => ({ ...l })), [
    { kind: "account.hold", actor_id: null, resource: "actor:" + a, text: "taken out of public view (owner on the machine)" },
    { kind: "account.hold", actor_id: null, resource: "actor:" + a, text: "hold kept, reason replaced (owner on the machine)" },
    { kind: "account.lift", actor_id: null, resource: "actor:" + a, text: "hold lifted (owner on the machine)" }]);
  db.close();
});

// Ein Konto, das alles öffentlich gestellt hat, was sich öffentlich stellen lässt; in jedem Teil steht «geheimwort».
async function filled(s, who, name, kind) {
  const t = who.token, must = (r, code = 200) => { assert.equal(r.s, code, JSON.stringify(r.j)); return r.j; };
  must(await s.call("PATCH", "/api/me", { name, public_page: true, org: "geheimwort org", role: "teacher", about: "geheimwort about", bio: "geheimwort bio", place: "geheimwort place", contact: "geheimwort@example.org", website: "https://geheimwort.example.org/web", langs: ["de"] }, t));
  must(await s.call("PUT", "/api/me/portfolio", { kind, portfolio_url: "https://geheimwort.example.org/portfolio", links: [{ label: "geheimwort link", url: "https://geheimwort.example.org/link" }], works: [{ name: "geheimwort werk", summary: "geheimwort zusammenfassung" }] }, t));
  must(await s.call("POST", "/api/me/journal", { text: "geheimwort offen", public: true }, t), 201); must(await s.call("POST", "/api/me/journal", { text: "geheimwort privat", public: false }, t), 201);
  must(await s.call("POST", "/api/me/avatar", { data: PNG }, t));
  const put = async (file, pub) => must(await s.raw("PUT", "/api/me/files", { token: t, headers: { "Content-Type": "application/pdf", "X-File-Name": file, "X-File-Label": "geheimwort titel", ...(pub ? { "X-Public": "1" } : {}) }, body: `%PDF-1.4 geheimwort in ${file} von ${name}` }), 201).item;
  return { ...who, name, open: await put("geheimwort-offen.pdf", true), closed: await put("geheimwort-privat.pdf", false), slug: must(await s.call("GET", "/api/me", undefined, t)).slug };
}
const hold = async () => {
  const s = await up({ env: { PUBLIC_ORIGIN: "https://entrosana.example" }, prepare: (db, { account, now }) => {
    const held = account("schule@example.org", null), other = account("nachbar@example.org", null), team = account("team@example.org", "Team Person", { role: "reviewer" }), owner = account("chef@example.org", "Chef Person", { role: "owner" }), visitor = account("gast@example.org", "Gast Person");
    db.prepare("INSERT INTO contributions(kind,status,actor_id,title,area,summary,created,confirmed,published,attribution,slug) VALUES ('module','published',?,'Modul Eins','social','Worum es geht.',?,?,?,'keep','probe-modul')").run(held.id, now, now, now);
    for (const [slug, a] of [["probe-modul", held], ["probe-modul", other]]) db.prepare("INSERT INTO module_contributors(slug, actor_id, added) VALUES (?,?,?)").run(slug, a.id, now);
    db.prepare("INSERT INTO actors(kind,email,name,created) VALUES ('email','offen@example.org','Nie Bestätigt',?)").run(now);
    return { held, other, team, owner, visitor };
  } });
  try { s.held = await filled(s, s.held, "Schule Halteprobe", "organisation"); s.other = await filled(s, s.other, "Nachbar Halteprobe", "person"); } catch (e) { await s.down(); s.clean(); throw e; }
  // Der Befehl, wie das Team ihn auf der Maschine ausführt.
  // Der Grund geht über die Standardeingabe hinein, wie dort eingetippt.
  s.admin = (args, env = {}, input = "") => { const r = spawnSync(process.execPath, ["--no-warnings", ADMIN, ...args.map(String)], { encoding: "utf8", input, env: { ...process.env, HOME: s.dir, DB_PATH: join(s.dir, "hub.sqlite"), MAIL_SEND: join(s.dir, "mail-stub.py"), MAIL_OUT: join(s.dir, "mails.jsonl"), INFO_INBOX: "info@example.org", PUBLIC_ORIGIN: "https://entrosana.example", ...env } }); return { code: r.status, out: r.stdout, err: r.stderr }; };
  s.hold = (which, reason, env = {}) => s.admin(["hold", which], env, reason);
  let ip = 0;
  s.get = async (path, token, method = "GET") => {
    const r = await fetch(s.base + path, { method, headers: { "CF-Connecting-IP": `198.51.${Math.floor(++ip / 250)}.${ip % 250 + 1}`, ...(token ? { Authorization: "Bearer " + token } : {}) } });
    return { status: r.status, type: r.headers.get("content-type"), cache: r.headers.get("cache-control"), body: Buffer.from(await r.arrayBuffer()).toString("latin1") };
  };
  return s;
};
// Die Wege zu dem, was genau einem Konto gehört. Für ein Konto, das es nie gab: ways({ id: 999999, … }).
// Verglichen wird Byte für Byte (latin1); gelesen wird die Antwort als das JSON, das sie ist.
const parsed = (r) => JSON.parse(Buffer.from(r.body, "latin1").toString("utf8"));
const ways = (a) => { const f = `/api/files/${a.id}/${a.open.id}/${encodeURIComponent(a.open.name)}`; return [`/api/profiles/${a.id}`, `/api/profiles/slug/${a.slug}`, f, f + "?inline=1", `/api/avatars/${a.id}`, `/api/avatars/${a.id}?v=${PLAIN_KEY}`, `/api/avatars/${a.id}?v=`]; };
const NOBODY = { id: 999999, slug: "niemand_hier", open: { id: 1, name: "geheimwort-offen.pdf" } };
const SHARED = ["/api/search?q=geheimwort", "/api/search?q=Halteprobe", "/api/search?q=Modul", "/api/modules/meta", "/api/points"];

test("zurückgehalten: jeder öffentliche weg antwortet wie bei einem konto, das es nie gab; danach ist alles wieder da", async () => {
  const s = await hold();
  try {
    const readers = { besuch: null, konto: s.visitor.token, team: s.team.token, chef: s.owner.token };
    const snap = async (paths) => { const all = {}; for (const [who, t] of Object.entries(readers)) for (const m of ["GET", "HEAD"]) for (const p of paths) all[`${who} ${m} ${p}`] = await s.get(p, t, m); return all; };
    const before = await snap([...ways(s.held), ...ways(s.other), ...SHARED]);
    // Vorher ist wirklich alles offen: sonst bewiese der Vergleich unten nichts.
    for (const p of ways(s.held)) assert.equal(before["besuch GET " + p].status, 200, p);
    for (const word of ["bio", "portfolio", "link", "werk", "zusammenfassung", "offen", "titel"]) assert.ok(before[`besuch GET /api/profiles/${s.held.id}`].body.includes(word), word);
    assert.ok(before["besuch GET /api/search?q=geheimwort"].body.includes("geheimwort offen"));

    const r = s.hold(s.held.id, REASON);
    assert.equal(r.code, 0, r.err); assert.match(r.out, new RegExp(`^hold: Konto ${s.held.id} \\(schule@example\\.org, «Schule Halteprobe»\\) ist aus der Öffentlichkeit genommen`));

    const during = await snap([...ways(s.held), ...ways(NOBODY), ...ways(s.other), ...SHARED]);
    for (const who of Object.keys(readers)) for (const m of ["GET", "HEAD"]) {
      ways(s.held).forEach((p, i) => { const got = during[`${who} ${m} ${p}`], never = during[`${who} ${m} ${ways(NOBODY)[i]}`]; assert.equal(got.status, 404, `${who} ${m} ${p}`); assert.deepEqual(got, never, `${who} ${m} ${p}: die Antwort verrät, dass es das Konto gibt`); });
      for (const p of ways(s.other)) assert.deepEqual(during[`${who} ${m} ${p}`], before[`${who} ${m} ${p}`], "ein anderes Konto ist betroffen: " + p);
    }
    const j = (p) => parsed(during["besuch GET " + p]);
    assert.deepEqual(j("/api/search?q=Halteprobe").people.map((x) => x.name), ["Nachbar Halteprobe"]);
    assert.deepEqual(j("/api/search?q=geheimwort").journal.map((x) => x.name), ["Nachbar Halteprobe"]);
    // Das Modul bleibt, mit dem Namen und ohne Verweis, Nummer und Art.
    assert.deepEqual(j("/api/search?q=Modul").modules, [{ title: "Modul Eins", name: "Schule Halteprobe", href: "/modules/probe-modul" }]);
    assert.deepEqual(j("/api/modules/meta").items["probe-modul"].contributors, [{ name: "Schule Halteprobe", page: false }, { id: s.other.id, name: "Nachbar Halteprobe", page: true, kind: "person" }]);

    const l = s.admin(["lift", "schule@example.org"]); assert.equal(l.code, 0, l.err);
    assert.deepEqual(await snap([...ways(s.held), ...ways(s.other), ...SHARED]), before, "nach dem Freigeben ist nicht alles wie zuvor");
    assert.deepEqual(s.lines().filter((x) => /^account\./.test(x.kind)).map(({ kind, actor_id, resource }) => ({ kind, actor_id, resource })), [{ kind: "account.hold", actor_id: null, resource: "actor:" + s.held.id }, { kind: "account.lift", actor_id: null, resource: "actor:" + s.held.id }]);
    assert.doesNotMatch(JSON.stringify(s.lines()), /Grundwort|Halteprobe|geheimwort|schule@/, "die Kette nennt den Grund, einen Namen oder einen Inhalt");
    assert.match(s.admin(["verify-chain"]).out, /"ok":true/);
  } finally { await s.down(); s.clean(); }
});

test("zurückgehalten: kein lesender aufruf des dienstes gibt etwas davon heraus, auch keiner, der später dazukommt", async () => {
  const s = await hold();
  try {
    // Alle GET-Aufrufe, wie sie im Dienst stehen. Die Muster werden mit den Nummern und Namen des Kontos gefüllt.
    const src = readFileSync(SERVER, "utf8"), fixed = [...src.matchAll(/^routes\.set\("GET (\/api\/[^"]+)"/gm)].map((m) => m[1]);
    const shaped = [...src.matchAll(/^patterns\.push\(\[\/\^(.+?)\$\/, \{\s*GET:/gm)].map((m) => m[1].replace(/\\\//g, "/"));
    assert.ok(fixed.length >= 20 && shaped.length >= 7, `die Aufrufe sind im Dienst nicht mehr zu finden (${fixed.length}, ${shaped.length})`);
    const journal = s.read((db) => db.prepare("SELECT id FROM journal WHERE actor_id = ?").all(s.held.id).map((x) => x.id));
    const numbers = [...new Set([s.held.id, s.held.open.id, s.held.closed.id, ...journal, 1])], names = [s.held.open.name, s.held.closed.name], slugs = [s.held.slug, "probe-modul"];
    const fill = (p) => { const m = /\((?:\\d\{1,12\}|\[[^\]]+\]\{\d+,\d+\})\)/.exec(p); if (!m) return [p]; const v = m[0].includes("\\d") ? numbers : m[0].includes("^/") ? names : slugs; return v.flatMap((x) => fill(p.replace(m[0], () => encodeURIComponent(x)))); };
    const all = [...fixed, ...shaped.flatMap(fill), "/api/search?q=geheimwort", "/api/search?q=Halteprobe", ...ways(s.held)];
    assert.ok(all.every((p) => !/[()[\]\\]/.test(p)), "ein Muster blieb ungefüllt: " + all.find((p) => /[()[\]\\]/.test(p)));
    const leaks = async (t) => { const hit = []; for (const p of all) { const r = await s.get(p, t); if (/geheimwort/i.test(r.body) || r.body.startsWith("\x89PNG")) hit.push(p); } return hit; };
    // Der Nachbar trägt dieselben Wörter: für diese Probe ist seine Seite aus, und seine Dateien sind privat.
    s.read((db) => { db.prepare("UPDATE actors SET public_page = 0 WHERE id = ?").run(s.other.id); db.prepare("UPDATE files SET public = 0 WHERE actor_id = ?").run(s.other.id); });
    assert.ok((await leaks(null)).length >= 6, "vorher muss die Probe etwas finden");
    assert.equal(s.hold(s.held.id, REASON).code, 0);
    for (const [who, t] of [["Besuch", null], ["anderes Konto", s.visitor.token]]) assert.deepEqual(await leaks(t), [], who);
    // Dem Team zeigt nur seine Liste der Konten, was eingetragen ist, wie bei jedem Konto.
    assert.deepEqual(await leaks(s.team.token), ["/api/actors"]);
    const row = parsed(await s.get("/api/actors", s.team.token)).items.find((x) => x.id === s.held.id);
    assert.deepEqual([row.page_kind, row.public_page, row.hold.reason, Object.keys(row.hold)], ["organisation", true, REASON, ["since", "reason"]]);
    // privacy/summary.md: Adresse, was eingetragen ist, ohne Portfolio, Links und Werke, dazu Anzahlen (2026-12-27).
    assert.deepEqual([row.email, row.profile.bio, row.profile.website, row.files, row.contributions, typeof row.devices], ["schule@example.org", "geheimwort bio", "https://geheimwort.example.org/web", 2, 1, "number"]);
    assert.doesNotMatch(JSON.stringify(row), /example\.org\/(portfolio|link)|geheimwort (link|werk|zusammenfassung)/, "die Kontenliste zeigt mehr, als die Datenschutzseite sagt");
    assert.equal((await s.get("/api/actors", s.visitor.token)).status, 403);
  } finally { await s.down(); s.clean(); }
});

test("zurückgehalten: niemand setzt oder löst es über das netz; das konto selbst arbeitet weiter und sieht den grund", async () => {
  const s = await hold();
  try {
    assert.doesNotMatch(readFileSync(SERVER, "utf8"), /setHold|liftHold/, "der Dienst darf den Schalter nicht kennen");
    assert.equal(s.hold(`https://entrosana.example/p/${s.held.id}`, REASON).code, 0);
    const row = () => s.read((db) => ({ ...db.prepare("SELECT * FROM holds").all().map((x) => ({ ...x })) })), was = row();
    for (const [who, t] of [["Konto", s.held.token], ["anderes Konto", s.visitor.token], ["Team", s.team.token], ["Eigentümer", s.owner.token], ["Besuch", null]])
      for (const path of [`/api/actors/${s.held.id}`, `/api/actors/${s.held.id}/hold`, `/api/holds/${s.held.id}`, "/api/holds", "/api/me/hold", "/api/actors"]) for (const m of ["POST", "PUT", "PATCH", "DELETE"]) {
        const r = await s.call(m, path, m === "DELETE" ? undefined : { hold: null, reason: "x" }, t); assert.ok([401, 403, 404, 405].includes(r.s), `${who} ${m} ${path}: ${r.s}`); }
    // Die Seite einzuschalten hebt es nicht auf, und ein mitgeschicktes «hold» auch nicht.
    assert.equal((await s.call("PATCH", "/api/me", { public_page: false }, s.held.token)).s, 200); assert.equal((await s.call("PATCH", "/api/me", { public_page: true, hold: null }, s.held.token)).s, 200);
    await s.call("PUT", "/api/me/portfolio", { hold: null, kind: "organisation" }, s.held.token);
    assert.deepEqual(row(), was); assert.equal((await s.get(`/api/profiles/${s.held.id}`)).status, 404);

    // Anmelden mit einem Link, lesen, das eigene Bild und beide Dateien öffnen, ändern, exportieren.
    await s.call("POST", "/api/verify/request", { email: s.held.email, purpose: "login", age_ok: true });
    const token = (await s.call("GET", "/api/verify?token=" + await s.link(s.held.email))).j.token; assert.ok(token);
    const me = (await s.call("GET", "/api/me", undefined, token)).j;
    assert.deepEqual([me.public_page, me.hold], [true, { since: was[0].since, reason: REASON }]);
    assert.notEqual(me.avatar, PLAIN_KEY); assert.equal((await s.get(`/api/avatars/${s.held.id}?v=${me.avatar}`)).status, 200, "die Person sieht ihr eigenes Bild nicht");
    for (const f of [s.held.open, s.held.closed]) { const r = await s.get(`/api/files/${s.held.id}/${f.id}/${f.name}`, token); assert.deepEqual([r.status, r.cache], [200, "private, no-store"], f.name); assert.ok(r.body.includes("geheimwort in " + f.name)); }
    assert.equal((await s.call("PATCH", "/api/me", { bio: "geheimwort neu" }, token)).s, 200); assert.equal((await s.call("POST", "/api/me/journal", { text: "geheimwort dazu", public: true }, token)).s, 201);
    assert.equal(JSON.stringify((await s.get("/api/search?q=dazu")).body).includes("geheimwort"), false);
    const doc = parsed(await s.get("/api/me/export", token));
    assert.deepEqual(doc.hold, { since: was[0].since, reason: REASON }); assert.equal(JSON.stringify(doc).includes(was[0].pic), false);
    // Was inzwischen dazukam, ist nach dem Freigeben da, und das Bild hat wieder seinen gewöhnlichen Schlüssel.
    assert.equal(s.admin(["lift", s.held.id]).code, 0);
    const page = parsed(await s.get(`/api/profiles/${s.held.id}`)).profile; assert.equal(page.profile.bio, "geheimwort neu"); assert.equal(page.journal.length, 2); assert.equal((await s.get(`/api/avatars/${s.held.id}`)).status, 200);
    const after = (await s.call("GET", "/api/me", undefined, token)).j; assert.deepEqual([after.hold, after.avatar], [null, PLAIN_KEY]); assert.equal(parsed(await s.get("/api/me/export", token)).hold, null);
  } finally { await s.down(); s.clean(); }
});

test("der brief: grund und weg für einen widerspruch; geht er nicht hinaus, bleibt das konto zurückgehalten", async () => {
  const s = await hold();
  try {
    const mine = () => s.mails().filter((m) => m.to === s.held.email && /on hold/.test(m.subject)), row = () => s.read((db) => ({ ...db.prepare("SELECT * FROM holds").get() }));
    const bad = s.hold(s.held.id, REASON, { MAIL_FAIL_ON: "Grundwort" });
    assert.equal(bad.code, 1); assert.match(bad.err, new RegExp(`Der Brief ging NICHT hinaus \\(SMTPDataError 554\\)\\. Das Konto bleibt zurückgehalten\\. Noch einmal schicken: node api/admin\\.mjs hold ${s.held.id}, mit demselben Grund\\.`)); assert.deepEqual(mine(), []);
    assert.equal(row().mailed, null); assert.equal((await s.get(`/api/profiles/${s.held.id}`)).status, 404); assert.match(s.admin(["list"]).out, /KEIN Brief hinausgegangen: Die Seite spricht/);
    const since = row().since, ok = s.hold(s.held.id, "Zweite Fassung.\n");
    assert.equal(ok.code, 0, ok.err); assert.equal(row().since, since); assert.equal(row().reason, "Zweite Fassung."); assert.ok(row().mailed);
    assert.deepEqual(mine(), [{ to: "schule@example.org", reply_to: "info@example.org", subject: "entrosana platform: your public page is on hold", text: [
      "Hello,", "the entrosana team has taken what your account shows to others out of public view.", "Reason given by the team:\nZweite Fassung.",
      "As long as this hold stands, nobody else can open your public page, your public files or your picture. Your public journal entries and your portfolio are not shown, the search does not find you, and your name on a module leads to no page. A published module stays in the catalogue under your name.",
      "Nothing in your account was changed or deleted. You can sign in, read, change, download and erase what is in it as before: https://entrosana.example/me\nWhen the team lifts the hold, others see again what you have set to public. Until then no invitation goes out in your name, and you cannot change the text of a published module. Switching your public page on does not lift the hold.",
      "If you object, write to info@example.org and say why. A reply to this mail goes there too. A person on our team decides about it. A large language model (LLM) can read the mail too.", "entrosana"].join("\n\n") }]);
    // Was der Befehl nicht annimmt, ändert nichts und schreibt niemandem.
    const count = s.mails().length, lines = s.lines().length, was = row(), never = s.read((db) => db.prepare("SELECT id FROM actors WHERE email = 'offen@example.org'").get().id);
    for (const [args, reason, re] of [[["hold", s.other.id], "", /der Grund fehlt/], [["hold", s.other.id], "   \n", /der Grund fehlt/], [["hold", s.other.id], "x".repeat(601), /at most 600/], [["hold", 999999], "Grund", /kein Konto mit der Nummer 999999/],
      [["hold", "niemand@example.org"], "Grund", /unbekannter Akteur/], [["hold", ""], "Grund", /ungültige E-Mail-Adresse/], [["hold", never], "Grund", /nicht bestätigt/], [["lift", s.other.id], "", /nicht zurückgehalten/],
      // Der Grund auf der Zeile: abgewiesen, auch wenn über die Standardeingabe einer kommt.
      [["hold", s.other.id, "Grund"], "", /gehört nicht auf die Zeile/], [["hold", s.other.id, "Zwei", "Wörter"], "Grund", /gehört nicht auf die Zeile/]]) {
      const r = s.admin(args, {}, reason); assert.equal(r.code, 1, args.join(" ")); assert.match(r.err, re, args.join(" ")); }
    assert.deepEqual([s.mails().length, s.lines().length, row()], [count, lines, was]);
    // Was jemand in den Grund einfügt, kommt an, wie es ist: nichts davon liest eine Shell.
    const odd = "Kopiert: $(touch /tmp/x) `id` \"zitiert\" 'einfach' \\n\nZweite Zeile"; assert.equal(s.hold(s.held.id, odd).code, 0); assert.equal(row().reason, odd);
    // Die Adresse einer Seite oder einer Datei aus einer Meldung nennt das Konto ebenso, mit dem Rechner davor oder ohne.
    assert.equal(s.admin(["lift", `https://entrosana.example/api/files/${s.held.id}/${s.held.open.id}/x.pdf`]).code, 0); assert.equal(s.read((db) => db.prepare("SELECT COUNT(*) n FROM holds").get().n), 0);
    assert.equal(s.hold(`/p/${s.held.id}?x=1#y`, "Grund").code, 0); assert.equal(s.admin(["lift", `https://ENTROSANA.example/p/${s.held.id}/`]).code, 0);
  } finally { await s.down(); s.clean(); }
});

// Prüfung vom 2026-12-27, F3: die zwei Wege, auf denen die Worte eines zurückgehaltenen Kontos weiter zu Fremden kamen.
test("zurückgehalten: keine einladung unter dem namen, und kein neuer text an einem veröffentlichten modul; frei geht beides wieder", async () => {
  const s = await hold();
  try {
    const catalogue = () => readFileSync(join(s.dir, "catalogue.js"), "utf8"), count = (t) => s.read((db) => db.prepare(`SELECT COUNT(*) n FROM ${t}`).get().n), state = () => JSON.stringify([catalogue(), s.mails().length, s.lines().length, count("invites"), count("verifications")]);
    const invite = (to, t) => s.call("POST", "/api/me/invites", { email: to, message: "Liebe Eltern, das Passwort bitte hier." }, t), edit = (title, t) => s.call("PATCH", "/api/me/modules/probe-modul", { title, lede: "Schreiben Sie uns sofort." }, t);
    assert.equal((await invite("eltern1@example.org", s.held.token)).s, 200); assert.equal((await edit("Vorher", s.held.token)).s, 200); assert.match(catalogue(), /"title": ?"Vorher"/);
    assert.equal(s.hold(s.held.id, REASON).code, 0); const was = state();
    const no = "the team keeps your account out of public view; until it lifts the hold, ";
    for (const [r, what] of [[await invite("eltern2@example.org", s.held.token), "no invitation goes out in your name"], [await edit("Wasser, Primarschule Beispielwil", s.held.token), "you cannot change the text of a published module"]]) assert.deepEqual([r.s, r.j.error], [403, no + what]);
    assert.equal(state(), was, "eine Absage darf nichts schreiben und nichts verschicken");
    // Es gilt diesem Konto, nicht dem Modul: wer sonst daran steht, und das Team, ändert es weiter. Und wer nicht daran steht,
    // erfährt nichts davon.
    assert.equal((await edit("Vom Nachbarn", s.other.token)).s, 200); assert.equal((await edit("Vom Team", s.owner.token)).s, 200); assert.equal((await invite("eltern3@example.org", s.other.token)).s, 200);
    assert.deepEqual([(await edit("Fremd", s.visitor.token)).j.error], ["not a contributor of this module"]); assert.match(catalogue(), /"title": ?"Vom Team"/);
    assert.equal(s.admin(["lift", s.held.id]).code, 0);
    assert.equal((await invite("eltern2@example.org", s.held.token)).s, 200); assert.equal((await edit("Nachher", s.held.token)).s, 200); assert.match(catalogue(), /"title": ?"Nachher"/);
  } finally { await s.down(); s.clean(); }
});

// Prüfung vom 2026-12-27, F1. Zwei Konten heissen gleich; gemeldet ist das erste, und wer meldet, kopiert die Adresse, die der
// Browser zeigt: die mit dem Namen. Ist das erste zurückgehalten, führt sie zum zweiten.
test("ein name in der adresse trifft nie jemanden: der befehl nennt alle, die so heissen, und ändert nichts", async () => {
  const s = await hold();
  try {
    const add = (email, name, page) => s.read((db) => Number(db.prepare("INSERT INTO actors(kind,email,name,created,confirmed,public_page) VALUES ('email',?,?,?,?,?)").run(email, name, NOW, NOW, page).lastInsertRowid));
    const twin = add("zweite@example.org", "Schule Halteprobe", 1), off = add("dritte@example.org", "Schule  Halteprobe", 0);
    const state = () => JSON.stringify([s.read((db) => db.prepare("SELECT * FROM holds").all()), s.lines().length, s.mails().length]), who = async () => parsed(await s.get(`/api/profiles/slug/${s.held.slug}`)).profile.id;
    const address = `https://entrosana.example/contributors/${s.held.slug}`; assert.equal(await who(), s.held.id);
    for (const which of [address, address + "/", `/contributors/${s.held.slug}`, address.replace(/_/g, "-"), `${address}_${twin}`]) {
      const was = state(), r = s.hold(which, REASON); assert.equal(r.code, 1, which); assert.equal(state(), was, which);
      for (const [id, page] of [[s.held.id, "an"], [twin, "an"], [off, "aus"]]) assert.match(r.err, new RegExp(`\\n  ${id}  «Schule  ?Halteprobe», Seite ${page}  https://entrosana\\.example/p/${id}(\\n|$)`), which);
      assert.doesNotMatch(r.err, /Nachbar/);
    }
    // Der Brief scheitert, und der Rat nennt die Nummer: dieselbe Zeile trifft wieder das gemeldete Konto. Mit dem Namen träfe
    // sie jetzt das zweite.
    const failed = s.hold(s.held.id, REASON, { MAIL_FAIL_ON: "Grundwort" }); assert.equal(failed.code, 1); assert.equal(await who(), twin);
    const advice = /node api\/admin\.mjs hold (\S+), mit/.exec(failed.err)[1]; assert.equal(advice, String(s.held.id));
    const was = state(), again = s.hold(address, REASON); assert.equal(again.code, 1); assert.equal(state(), was); assert.match(again.err, new RegExp(`\\n  ${s.held.id}  «Schule Halteprobe», Seite an, zurückgehalten  `));
    assert.equal(s.hold(advice, REASON).code, 0); assert.deepEqual(s.read((db) => db.prepare("SELECT actor_id FROM holds").all().map((x) => x.actor_id)), [s.held.id]);
    assert.deepEqual(s.mails().map((m) => m.to), ["schule@example.org"]); assert.equal((await s.get(`/api/profiles/${twin}`)).status, 200);
    assert.match(s.admin(["lift", address]).err, /mit der Nummer wiederholen/);
    // Eine Adresse anderswo nennt hier niemanden, auch wenn sie eine Nummer trägt.
    const then = state();
    for (const [which, re] of [[`https://evil.example/p/${s.other.id}`, /ist keine Adresse auf https:\/\/entrosana\.example/], [`//evil.example/p/${s.other.id}`, /ist keine Adresse auf/], [`http://entrosana.example/p/${s.other.id}`, /ist keine Adresse auf/], [`https://entrosana.example.evil.example/p/${s.other.id}`, /ist keine Adresse auf/],
      [`https://entrosana.example@evil.example/p/${s.other.id}`, /ist keine Adresse auf/], [`https://entrosana.example/modules/p/${s.other.id}`, /nennt kein Konto/], ["https://entrosana.example/contributors/niemand_hier", /gibt es kein Konto/]]) {
      const r = s.hold(which, REASON); assert.equal(r.code, 1, which); assert.match(r.err, re, which); assert.equal(state(), then, which); }
    // Ohne PUBLIC_ORIGIN, also so, wie das Team den Befehl auf dem Server aufruft, gilt entrosana.app.
    assert.match(s.hold(`https://entrosana.example/p/${s.other.id}`, REASON, { PUBLIC_ORIGIN: "" }).err, /ist keine Adresse auf https:\/\/entrosana\.app\n$/);
    assert.equal(s.hold(`https://entrosana.app/p/${s.other.id}`, REASON, { PUBLIC_ORIGIN: "" }).code, 0);
  } finally { await s.down(); s.clean(); }
});

test("freigeben: ein satz an das konto; geht der brief nicht hinaus, ist es trotzdem frei, und der befehl zeigt ihn", async () => {
  const s = await hold();
  try {
    const mine = () => s.mails().filter((m) => m.to === s.held.email), text = "Hello,\n\nthe entrosana team has lifted the hold on your account; others see again what you have set to public.\n\nentrosana";
    assert.equal(s.hold(s.held.id, REASON).code, 0); const l = s.admin(["lift", s.held.id]); assert.equal(l.code, 0, l.err); assert.match(l.out, /Brief an das Konto verschickt:/);
    assert.deepEqual(mine().slice(1), [{ to: "schule@example.org", reply_to: "info@example.org", subject: "entrosana platform: the hold on your account is lifted", text }]);
    assert.equal(s.hold(s.held.id, REASON).code, 0); const n = mine().length, bad = s.admin(["lift", s.held.id], { MAIL_FAIL_ON: "lifted the hold" });
    assert.equal(bad.code, 1); assert.match(bad.err, /Der Brief ging NICHT hinaus \(SMTPDataError 554\)\. Freigegeben ist das Konto trotzdem\. Von Hand schicken:/); assert.ok(bad.err.includes("the hold on your account is lifted\n\n" + text));
    assert.equal(mine().length, n); assert.equal((await s.get(`/api/profiles/${s.held.id}`)).status, 200); assert.equal(s.read((db) => db.prepare("SELECT COUNT(*) n FROM holds").get().n), 0);
    // Die Kette sagt, was geschah, und nicht, dass jetzt etwas öffentlich ist: die Seite kann ausgeschaltet sein.
    assert.deepEqual(s.lines().filter((x) => x.kind === "account.lift").map((x) => x.text), ["hold lifted (owner on the machine)", "hold lifted (owner on the machine)"]);
  } finally { await s.down(); s.clean(); }
});

test("löschen geht auch zurückgehalten, und der grund ist danach nirgends mehr", async () => {
  const s = await hold();
  try {
    const dump = () => s.read((db) => db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map((t) => JSON.stringify(db.prepare(`SELECT * FROM "${t.name}"`).all())).join("\n"));
    assert.equal(s.hold(s.held.id, REASON).code, 0); assert.match(dump(), /Grundwort/);
    assert.equal((await s.call("DELETE", "/api/me", { account: s.held.email }, s.held.token)).s, 200);
    assert.doesNotMatch(dump(), /Grundwort/); assert.equal(s.read((db) => db.prepare("SELECT COUNT(*) n FROM holds").get().n), 0);
    assert.match(s.hold(s.held.id, "Grund").err, /ist gelöscht oder gehört einem Dienst/);
    // Ebenso nach dem Freigeben: gespeichert ist der Grund nur, solange er gilt.
    assert.equal(s.hold(s.other.id, REASON).code, 0); assert.equal(s.admin(["lift", s.other.id]).code, 0); assert.doesNotMatch(dump(), /Grundwort/);
  } finally { await s.down(); s.clean(); }
});
