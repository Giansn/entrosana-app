// export-pieces.test.mjs — der Export in Stücken, mit begrenztem Speicher (2026-12-27, vierte Runde, N2; Befund der
// dritten unabhängigen Prüfung).
//   Ein Konto mit 400 000 eigenen Zeilen in der Kette fragte nach seinem Export: 200 in 1,7 Sekunden, 53 MB Antwort,
//   der Speicher des Dienstes von 70 auf 574 MB (er darf 256 haben), und solange antwortete er niemandem. Die Bedingung
//   von E8 (nur Zeilen aus der eigenen Zeit) wurde erst nach dem Laden angewandt.
// Hier die Stücke selbst (maintenance.mjs, exportPieces); der Dienst mit einem langen Export steht in export-long.test.mjs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { open } from "../db.mjs";
import { exportPieces, exportActor } from "../maintenance.mjs";
import { exportTexts } from "../profile-texts.mjs";
import { readPortfolio } from "../portfolio.mjs";
import { holdOf, holdView } from "../hold.mjs";

// Der Export, wie er bis zur vierten Runde dastand (maintenance.mjs, exportActor), als Massstab: Wort für Wort.
function reference(db, actor) {
  const contributions = db.prepare("SELECT * FROM contributions WHERE actor_id = ? ORDER BY id").all(actor.id)
    .map(c => ({ ...c, files: JSON.parse(c.files_json || "[]"), records: JSON.parse(c.trail_json || "[]"), files_json: undefined, trail_json: undefined }));
  const ids = contributions.map(c => "contribution:" + c.id);
  const since = new Map(contributions.map(c => ["contribution:" + c.id, c.created]));
  since.set("actor:" + actor.id, (db.prepare("SELECT created FROM actors WHERE id = ?").get(actor.id) || actor).created);
  const audit = (ids.length
    ? db.prepare(`SELECT seq, t, kind, actor_id, resource, text FROM audit WHERE resource IN (${ids.map(() => "?").join(",")}) OR resource = ? ORDER BY seq`).all(...ids, "actor:" + actor.id)
    : db.prepare("SELECT seq, t, kind, actor_id, resource, text FROM audit WHERE resource = ? ORDER BY seq").all("actor:" + actor.id))
    .filter(l => l.t >= (since.get(l.resource) || ""));
  const tokens = db.prepare("SELECT created, expires, last_used FROM actor_tokens WHERE actor_id = ?").all(actor.id);
  const applications = db.prepare("SELECT id, text, created, decided, outcome, reason FROM applications WHERE actor_id = ? ORDER BY id").all(actor.id);
  const requests = actor.email ? db.prepare("SELECT id, name, org, kind, text, created FROM requests WHERE email = ? ORDER BY id").all(actor.email) : [];
  const journal = db.prepare("SELECT id, text, public, created, updated FROM journal WHERE actor_id = ? ORDER BY id").all(actor.id);
  const invites = db.prepare("SELECT id, email, message, created, accepted FROM invites WHERE inviter_id = ? ORDER BY id").all(actor.id);
  const services = db.prepare("SELECT id, name, what, grp, place, kind, target, interval_min, created, last_state, last_status, last_checked, last_beat FROM services WHERE actor_id = ? ORDER BY id").all(actor.id);
  const row = db.prepare("SELECT * FROM actors WHERE id = ?").get(actor.id) || actor;
  const langs = String(row.langs || "").split(",").filter(Boolean);
  const avatar = row.avatar ? { type: row.avatar_type, updated: row.avatar_updated, base64: Buffer.from(row.avatar).toString("base64") } : null;
  const files = db.prepare("SELECT id, name, label, type, size, sha256, public, created FROM files WHERE actor_id = ? ORDER BY id").all(actor.id)
    .map(f => ({ ...f, public: !!f.public, download: `/api/files/${actor.id}/${f.id}/${encodeURIComponent(f.name)}` }));
  const points = db.prepare("SELECT slug, created FROM points WHERE actor_id = ? ORDER BY created").all(actor.id);
  const modules = db.prepare("SELECT slug, added FROM module_contributors WHERE actor_id = ? ORDER BY added").all(actor.id);
  return { exported: new Date().toISOString(), actor: { id: actor.id, kind: row.kind, email: row.email, name: row.name, created: row.created, confirmed: row.confirmed || null, public_page: !!row.public_page, org: row.org || null, role: row.role || null, about: row.about || null, bio: row.bio || null, place: row.place || null, text_lang: row.text_lang || null, texts: exportTexts(db, actor.id), contact_email: row.contact_email || null, website: row.website || null, langs, ui_lang: row.ui_lang || null, roles: [...(actor.roles || [])], avatar },
           contributions, applications, requests, journal, invites, services, files, points, modules, audit, tokens,
           portfolio: readPortfolio(db, actor.id), hold: holdView(holdOf(db, actor.id)) };   // seit 028 und 029, am Ende
}

const T0 = Date.parse("2026-12-01T10:00:00.000Z"), at = (min) => new Date(T0 + min * 60e3).toISOString();
// Zwei Konten mit allem, was ein Export nennt; Nummern, die schon einmal vergeben waren (Zeilen aus der Zeit davor);
// Zeilen des anderen Kontos dazwischen; ein Text mit allem, was JSON maskieren muss.
function fill(db) {
  let n = 0; const ins = (sql, ...args) => Number(db.prepare(sql).run(...args).lastInsertRowid);
  const line = (t, kind, actorId, resource, text = "x") => db.prepare("INSERT INTO audit(prev,hash,t,kind,actor_id,resource,text) VALUES ('',?,?,?,?,?,?)").run("h" + (++n), t, kind, actorId, resource, text);
  const person = (email, name, created) => {
    const id = ins("INSERT INTO actors(kind,email,name,created,confirmed,public_page,org,about,langs,avatar,avatar_type,avatar_updated) VALUES ('email',?,?,?,?,1,'Schule «Nord»',?,'de,fr',?,'image/png',?)",
      email, name, created, created, "Zeile eins\nZeile \"zwei\" \\ \u2028 \u{1F600} </script>", new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0, 255]), created);
    for (let i = 0; i < 3; i++) line(at(-500 + i), "profile.update", id, "actor:" + id, "aus der Zeit vor dem Konto (frühere Nummer)");
    const c = [];
    for (let i = 0; i < 8; i++) {
      const cid = ins("INSERT INTO contributions(kind,status,actor_id,title,area,summary,files_json,trail_json,created,confirmed,attribution) VALUES ('module','confirmed',?,?,'social','Worum es geht.',?,'[]',?,?,'keep')",
        id, "Titel " + i, JSON.stringify(i % 2 ? [{ name: "a.pdf", url: "https://example.org/a.pdf" }] : []), at(10 + i), at(10 + i));
      c.push(cid);
      line(at(-300), "contribution.received", id, "contribution:" + cid, "ein früherer Vorschlag mit dieser Nummer");
      line(at(10 + i), "contribution.confirmed", id, "contribution:" + cid); line(at(40 + i), "contribution.reviewing", 1, "contribution:" + cid);
    }
    ins("INSERT INTO applications(actor_id, text, created, decided, outcome, reason) VALUES (?,?,?,?,?,?)", id, "Ich möchte beitragen.", at(5), at(6), "declined", "Noch nicht."); ins("INSERT INTO applications(actor_id, text, created) VALUES (?,?,?)", id, "Noch einmal.", at(7));
    for (let i = 0; i < 7; i++) ins("INSERT INTO requests(name, email, org, kind, text, created) VALUES (?,?,?,?,?,?)", name, i % 3 === 2 ? "andere@example.org" : email, i % 2 ? "Org" : null, "other", "Anfrage " + i, at(20 + i));
    for (let i = 0; i < 11; i++) ins("INSERT INTO journal(actor_id, text, public, created, updated) VALUES (?,?,?,?,?)", id, "Eintrag " + i, i % 2, at(60 + i), i % 3 ? null : at(70 + i));
    for (let i = 0; i < 5; i++) ins("INSERT INTO invites(inviter_id, email, message, created, accepted) VALUES (?,?,?,?,?)", id, `gast${i}-${id}@example.net`, i % 2 ? "Komm dazu." : null, at(80 + i), i === 0 ? at(90) : null);
    for (let i = 0; i < 2; i++) ins("INSERT INTO services(actor_id, name, what, kind, target, hook_hash, created, updated, last_state) VALUES (?,?,?,?,?,?,?,?,?)", id, "Dienst " + i, null, i ? "webhook" : "url", i ? null : "https://example.org/", "hh" + id + i, at(100), at(100), "up");
    for (let i = 0; i < 3; i++) ins("INSERT INTO files(actor_id, name, ext, type, size, sha256, public, created, label) VALUES (?,?,'pdf','application/pdf',?,?,?,?,?)", id, `Blatt ${i} «ä».pdf`, 100 + i, "ab" + i, i % 2, at(110 + i), i ? "Titel" : "");
    for (const slug of ["m-b", "m-a"]) { db.prepare("INSERT INTO points(slug, actor_id, created) VALUES (?,?,?)").run(slug, id, at(slug === "m-a" ? 120 : 121)); db.prepare("INSERT INTO module_contributors(slug, actor_id, added, added_by) VALUES (?,?,?,?)").run(slug, id, at(slug === "m-a" ? 131 : 130), id); }
    for (let i = 0; i < 2; i++) db.prepare("INSERT INTO actor_tokens(actor_id, token_hash, created, expires, last_used) VALUES (?,?,?,?,?)").run(id, "tok" + id + i, at(140 + i), at(50000), i ? at(150) : null);
    db.prepare("INSERT INTO portfolio_links(actor_id, pos, label, url) VALUES (?,0,?,?)").run(id, "Blog «" + id + "»", "https://blog.example.org/" + id); db.prepare("INSERT INTO portfolio_works(actor_id, pos, name) VALUES (?,0,?)").run(id, "Werk \"" + id + "\"");
    for (let i = 0; i < 23; i++) { line(at(200 + i), i % 4 ? "profile.update" : "export", id, "actor:" + id, "Zeile " + i); if (i % 5 === 0) line(at(200 + i), "noise", null, null); }
    return { id, kind: "email", email, name, created, roles: new Set(id % 2 ? ["contributor"] : []), c };
  };
  const a = person("anna@example.org", "Anna Meier", at(0)), b = person("bea@example.org", "Bea «B» Beispiel", at(1));
  // Ein Vorschlag wechselt nicht das Konto: Zeilen zu Annas Vorschlag stehen nie in Beas Export, und «contribution:07» ist kein Vorschlag 7.
  line(at(300), "contribution.note", b.id, "contribution:0" + a.c[0]); line(at(300), "contribution.note", b.id, "contribution:" + a.c[0] + "x"); line(at(301), "attribution", a.id, "contribution:" + a.c[0]);
  return [a, b];
}
const same = (db, actor, options) => { const now = new Date("2026-12-27T12:00:00.000Z"); const want = reference(db, actor); want.exported = now.toISOString(); return [[...exportPieces(db, actor, { now, ...options })], JSON.stringify(want)]; };

test("export: dasselbe json wie zuvor, zeichen für zeichen, in welchen stücken auch immer", () => {
  const { db } = open(":memory:"); const [a, b] = fill(db);
  db.prepare("INSERT INTO holds(actor_id, since, reason, pic) VALUES (?,?,?,'geheim')").run(b.id, at(400), "Grund «eins»\nund \"zwei\" \u2028");   // zurückgehalten: b
  for (const actor of [a, b, { id: 9999, kind: "email", email: null, name: null, created: at(0), roles: new Set() }])
    for (const options of [{}, { page: 1, span: 1, piece: 1 }, { page: 3, span: 7, piece: 300 }, { page: 8, span: 100000, piece: 1e9 }]) {
      const [pieces, want] = same(db, actor, options);
      assert.equal(pieces.join(""), want, `Konto ${actor.id}, ${JSON.stringify(options)}`);
      assert.ok(pieces.every((p) => typeof p === "string"));
    }
  // Das Objekt für alles, was klein ist: dasselbe.
  const want = reference(db, a); const got = exportActor(db, a); want.exported = got.exported;
  assert.deepEqual(got, JSON.parse(JSON.stringify(want)));
  assert.equal(got.audit.length, 23 + 16 + 1); assert.equal(got.requests.length, 5); assert.equal(got.journal.length, 11);
  db.close();
});

test("export: kein stück hält mehr als eine seite, und aus der kette kommt nur, was in den export gehört", () => {
  const { db } = open(":memory:"); const [a] = fill(db);
  // Jede Abfrage mit der Zahl ihrer Zeilen, und zwischen zwei Stücken ist keine offen (es gibt nur .all und .get).
  const asked = []; let open_ = 0;
  const watch = new Proxy(db, { get: (t, k) => k === "prepare" ? (sql) => { const st = t.prepare(sql); return new Proxy(st, { get: (s, m) => {
    if (m === "iterate") return () => { open_++; return s.iterate(); };
    if (m === "all") return (...args) => { const rows = s.all(...args); asked.push({ sql: sql.replace(/\s+/g, " "), rows: rows.length }); return rows; };
    return typeof s[m] === "function" ? s[m].bind(s) : s[m]; } }); } : typeof t[k] === "function" ? t[k].bind(t) : t[k] });
  const pieces = [...exportPieces(watch, a, { page: 3, span: 7 })];
  const out = JSON.parse(pieces.join(""));
  assert.equal(open_, 0, "eine Abfrage blieb zwischen zwei Stücken offen");
  assert.ok(Math.max(...asked.map((q) => q.rows)) <= 7, "eine Abfrage holte " + Math.max(...asked.map((q) => q.rows)) + " Zeilen");
  // Die Bedingung von E8 steht in der Abfrage: was aus der Kette geholt wird, steht im Export, nichts wird danach aussortiert.
  const chain = asked.filter((q) => / FROM audit /.test(q.sql) && !/MAX\(/.test(q.sql));
  assert.equal(chain.reduce((n, q) => n + q.rows, 0), out.audit.length, "aus der Kette kam mehr, als im Export steht");
  assert.equal(out.audit.length, 40); assert.ok(out.audit.every((l) => l.t >= a.created && !/früher/.test(l.text)));
  assert.ok(chain.length >= Math.floor(db.prepare("SELECT MAX(seq) n FROM audit").get().n / 7), "die Kette wurde nicht in Abschnitten gelesen");
  // Kein Stück ist grösser als eine Seite seiner Liste; und mit einer Grenze für die Länge höchstens diese und eine Zeile.
  for (const p of pieces) { const rows = (p.match(/"seq":/g) || []).length; assert.ok(rows <= 7, "ein Stück hielt " + rows + " Zeilen der Kette"); }
  const longest = Math.max(...db.prepare("SELECT * FROM contributions").all().map((c) => JSON.stringify(c).length + 40));
  const small = [...exportPieces(db, a, { piece: 200 })]; assert.equal(JSON.stringify(JSON.parse(small.join(""))), JSON.stringify(out).replace(out.exported, JSON.parse(small.join("")).exported));
  for (const p of small.slice(1)) assert.ok(p.length <= 200 + longest, "ein Stück von " + p.length + " Zeichen");
  db.close();
});
