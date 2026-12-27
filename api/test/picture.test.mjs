// picture.test.mjs — das Profilbild gehört zur öffentlichen Seite (Audit 2026-12-27, Fund 10, der Punkt «Bilder»).
// Vorher gab /api/avatars/<nummer> jedes Bild jedem, der die Nummer eines Kontos kannte oder durchzählte, auch von
// Konten ohne Namen und, seit die öffentliche Seite eine Wahl ist (027), von Konten, die sie nie eingeschaltet haben.
// Jetzt: für alle nur bei eingeschalteter Seite; sonst nur mit dem Schlüssel des Bildes (?v=…), den nur das Konto
// selbst erfährt. Die Seiten hängen ?v= schon immer an; an ihnen ändert sich nichts.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { open } from "../db.mjs";
import { issueToken } from "../auth.mjs";
import { page } from "./page-stand-in.mjs";

import { freePort } from "./api-stand-in.mjs";   // ein freier Port vom System, kein gewürfelter (vierte Runde)
const SERVER = join(dirname(fileURLToPath(import.meta.url)), "..", "server.mjs");
// Zwei verschiedene Bytefolgen mit PNG-Kopf (der Dienst prüft den Kopf, nicht das Bild), damit ein neues Bild einen
// neuen Schlüssel haben kann.
const PNG1 = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";
const PNG2 = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

test("bild: ohne öffentliche seite nur mit dem schlüssel, den das konto erfährt; mit seite für alle; das team bekommt keins", async () => {
  const dir = mkdtempSync(join(tmpdir(), "entrosana-picture-"));
  const { db } = open(join(dir, "hub.sqlite")); const now = new Date().toISOString();
  const add = (email, name, role) => { const id = Number(db.prepare("INSERT INTO actors(kind,email,name,created,confirmed) VALUES ('email',?,?,?,?)").run(email, name, now, now).lastInsertRowid); if (role) db.prepare("INSERT INTO roles(actor_id, role, granted) VALUES (?,?,?)").run(id, role, now); return { id, token: issueToken(db, id).token }; };
  const me = add("ich@example.org", "Ida Ich"), nameless = add("ohne-namen@example.org", null), reviewer = add("pruefend@example.org", "P", "reviewer"), owner = add("eigentum@example.org", "E", "owner");
  db.close();
  const port = await freePort(), base = `http://127.0.0.1:${port}`;
  const child = spawn(process.execPath, [SERVER], { stdio: "ignore", env: { ...process.env, HOME: dir, PORT: String(port), DB_PATH: join(dir, "hub.sqlite"), LOG: join(dir, "api.log"), MAIL_SEND: "/bin/true" } });
  const bearer = (a) => ({ Authorization: "Bearer " + a.token });
  const json = async (method, path, a, body) => { const r = await fetch(base + path, { method, headers: { ...bearer(a), "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) }); return { s: r.status, j: await r.json().catch(() => ({})) }; };
  // Status, Cache-Control und Länge der Antwort auf die Adresse eines Bildes.
  const picture = async (id, v, headers = {}) => { const r = await fetch(`${base}/api/avatars/${id}${v === undefined ? "" : "?v=" + encodeURIComponent(v)}`, { headers }); const b = await r.arrayBuffer(); return [r.status, r.headers.get("cache-control"), r.status === 200 ? b.byteLength : 0]; };
  try {
    for (let i = 0; ; i++) { try { await fetch(base + "/api/healthz"); break; } catch { if (i > 600) throw new Error("server did not start"); await new Promise(r => setTimeout(r, 50)); } }
    const service = { "X-Entrosana-Token": readFileSync(join(dir, ".config", "entrosana-api.token"), "utf8").trim() };
    // Hochladen: die Antwort und GET /api/me nennen dem Konto den Schlüssel seines Bildes.
    let r = await json("POST", "/api/me/avatar", me, { data: PNG1 });
    assert.equal(r.s, 200); const key = r.j.avatar; assert.match(key, /^[0-9a-f]{32}$/);
    assert.equal((await json("GET", "/api/me", me)).j.avatar, key);
    const size = Buffer.from(PNG1, "base64").length;
    // Seite aus (die Vorgabe): ohne Schlüssel gibt es das Bild für niemanden, auch nicht für das Team.
    assert.deepEqual(await picture(me.id, key), [200, "private, max-age=300", size]);
    const NO = [404, "no-store", 0];
    assert.deepEqual(await picture(me.id), NO);
    assert.deepEqual(await picture(me.id, ""), NO);
    assert.deepEqual(await picture(me.id, key.slice(0, 31) + (key.endsWith("0") ? "1" : "0")), NO);
    assert.deepEqual(await picture(me.id, now), NO);                                    // der Wert, der früher an ?v= hing: eine Zeit
    for (const who of [bearer(me), bearer(reviewer), bearer(owner), service]) assert.deepEqual(await picture(me.id, undefined, who), NO);
    const etag = (await fetch(`${base}/api/avatars/${me.id}?v=${key}`)).headers.get("etag");
    assert.deepEqual(await picture(me.id, undefined, { "If-None-Match": etag }), NO);   // auch kein 304, das verriete, dass es ein Bild gibt
    assert.equal((await picture(me.id, key, { "If-None-Match": etag }))[0], 304);
    // Seite ein: das Bild gehört zum öffentlichen Profil und kommt ohne Schlüssel.
    assert.equal((await json("PATCH", "/api/me", me, { public_page: true })).s, 200);
    assert.deepEqual(await picture(me.id), [200, "public, max-age=300", size]);
    const profile = (await (await fetch(`${base}/api/profiles/${me.id}`)).json()).profile;
    assert.ok(profile.avatar); assert.deepEqual(await picture(me.id, profile.avatar), [200, "public, max-age=300", size]);   // wie die Profilseite es lädt
    // Wieder aus: wieder nur mit Schlüssel.
    await json("PATCH", "/api/me", me, { public_page: false });
    assert.deepEqual(await picture(me.id), NO); assert.equal((await picture(me.id, key))[0], 200);
    // Ein neues Bild hat einen neuen Schlüssel; der alte gilt nicht mehr.
    r = await json("POST", "/api/me/avatar", me, { data: PNG2 });
    assert.notEqual(r.j.avatar, key); assert.deepEqual(await picture(me.id, key), NO); assert.equal((await picture(me.id, r.j.avatar))[0], 200);
    // Ohne Namen gibt es keine öffentliche Seite, auch wenn der Schalter an ist: das Bild bleibt beim Konto.
    r = await json("POST", "/api/me/avatar", nameless, { data: PNG1 });
    await json("PATCH", "/api/me", nameless, { public_page: true });
    assert.deepEqual(await picture(nameless.id), NO); assert.equal((await picture(nameless.id, r.j.avatar))[0], 200);
    // Kein Bild: 404 wie zuvor.
    assert.equal((await picture(reviewer.id))[0], 404);
  } finally { child.kill(); await new Promise(r => setTimeout(r, 150)); rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); }
});

// Die Kontoseite hängt den Wert «avatar» aus /api/me als ?v= an die Adresse des Bildes: so kommt der Schlüssel mit,
// ohne dass an den Seiten etwas zu ändern war (das Skript selbst, gegen vorbereitete Antworten: page-stand-in.mjs).
test("seite /me: das eigene bild wird mit dem schlüssel aus /api/me geladen", async () => {
  const none = { ok: true, items: [] };
  const p = await page({ script: "assets/me.js", hosts: ["me"], store: { "entrosana-app:token": JSON.stringify({ token: "tok", expires: new Date(Date.now() + 86400e3).toISOString(), id: 3 }) }, api: {
    "GET /api/me": () => [200, { id: 3, kind: "email", email: "ida@example.org", name: "Ida Ich", created: "2026-12-01T10:00:00.000Z", roles: [], standing: "collector", slug: "ida_ich", ui_lang: null, public_page: false,
      profile: { org: "", role: "", about: "", bio: "", place: "", contact: "", website: "", langs: [] }, avatar: "0123456789abcdef0123456789abcdef", application: null }],
    "GET /api/me/services": () => [200, none], "GET /api/me/journal": () => [200, none], "GET /api/me/files": () => [200, { ...none, used: 0, quota: 1, max_file: 1 }],
    "GET /api/contributions": () => [200, none], "GET /api/me/invites": () => [200, none], "GET /api/me/devices": () => [200, none] } });
  assert.deepEqual(p.errors, []); assert.deepEqual(p.unanswered, []);
  assert.deepEqual(p.all(n => n.tag === "img").map(n => n.src), ["/api/avatars/3?v=0123456789abcdef0123456789abcdef"]);
  assert.equal(JSON.parse(p.storage["entrosana-app:token"]).avatar, "0123456789abcdef0123456789abcdef");   // die Leiste der anderen Seiten liest ihn von hier
});

// Zweite Runde (C11): ein Gerät, das noch den alten Wert des Bildes hält (bis 27.12. eine Zeit, seither der Schlüssel),
// bekommt für ein Konto ohne öffentliche Seite 404, und im Kopf stand das Zeichen für ein kaputtes Bild. Lädt das Bild
// nicht, steht jetzt der Anfangsbuchstabe da, in beiden Skripten, die den Kopf zeichnen.
test("kopf: lädt das bild des kontos nicht, steht der anfangsbuchstabe da (leiste und landeseite)", async () => {
  const store = { "entrosana-app:token": JSON.stringify({ token: "t", expires: "2999-01-01T00:00:00.000Z", id: 3, email: "anna@example.org", name: "anna Meier", standing: "collector", avatar: "2026-12-01T10:00:00.000Z" }) };
  const check = (p, what) => {
    assert.deepEqual(p.errors, [], what);
    const av = p.all(n => n.className.split(" ").includes("rail__avatar"))[0], img = av.querySelector("img");
    assert.ok(img, what + ": kein Bild gezeichnet"); assert.equal(img.src, "/api/avatars/3?v=2026-12-01T10%3A00%3A00.000Z");
    img.fire("error");
    // Der Buchstabe steht seit der vierten Runde als Attribut am Kreis und wird vom Stylesheet gezeichnet (label-in-name.test.mjs).
    assert.equal(av.querySelector("img"), null, what + ": das Bild, das nicht lädt, steht noch da"); assert.equal(av.getAttribute("data-initial"), "A", what); assert.equal(av.textContent, "", what);
  };
  // Die Leiste: der letzte Block von assets/app.js (das ganze Skript läuft im Ersatz nicht).
  const app = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "..", "assets", "app.js"), "utf8"), at = app.indexOf("/* Konto in der Leiste");
  assert.ok(at > 0, "der Block «Konto in der Leiste» in assets/app.js ist nicht zu finden");
  check(await page({ script: { name: "assets/app.js (Konto in der Leiste)", text: app.slice(at) }, store,
    prepare: (body, make) => { const foot = body.appendChild(make("div")), a = foot.appendChild(make("a", { class: "rail__acct" }));
      for (const c of ["rail__avatar", "rail__acctname", "rail__acctsub"]) a.appendChild(make("span", { class: c })); } }), "Leiste");
  // Die Landeseite: der Anmeldeknopf im Kopf, assets/theme.js.
  const theme = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "..", "assets", "theme.js"), "utf8"), from = theme.indexOf("// Anmeldeknopf im Kopf der Landeseite");
  assert.ok(from > 0, "der Block «Anmeldeknopf im Kopf der Landeseite» in assets/theme.js ist nicht zu finden");
  check(await page({ script: { name: "assets/theme.js (Anmeldeknopf)", text: theme.slice(from) }, store, ready: true,
    prepare: (body, make) => { body.appendChild(make("a", { "data-acct": "", href: "/me" })); } }), "Landeseite");
});
