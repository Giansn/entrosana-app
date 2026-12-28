// ui-lang.test.mjs — Sprache der Oberfläche eines Kontos (i18n, 2026-12-01): Migration,
// PATCH und GET /api/me, Export, Löschung, und die Mail in der Sprache des Kontos.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync, readFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { open } from "../db.mjs";
import { issueToken } from "../auth.mjs";
import { UI_LANGS, uiLang, parseUiLang } from "../i18n.mjs";

import { page } from "./page-stand-in.mjs";
import { freePort, ended, up } from "./api-stand-in.mjs";   // ein freier Port vom System, kein gewürfelter (vierte Runde)
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const SERVER = join(ROOT, "api", "server.mjs");

test("ui_lang: hilfen", () => {
  assert.deepEqual(UI_LANGS, ["en", "de", "es"]);
  assert.equal(uiLang("de"), "de"); assert.equal(uiLang("ES"), "es"); assert.equal(uiLang("fr"), "en"); assert.equal(uiLang(null), "en");
  assert.equal(parseUiLang("de"), "de"); assert.equal(parseUiLang(""), null); assert.equal(parseUiLang(null), null); assert.equal(parseUiLang("fr"), undefined);
});

test("ui_lang: migration, PATCH und GET /api/me, export, löschung", async () => {
  const dir = mkdtempSync(join(tmpdir(), "entrosana-uilang-"));
  let { db } = open(join(dir, "hub.sqlite"));
  assert.ok(db.prepare("PRAGMA table_info(actors)").all().some(c => c.name === "ui_lang"));
  const me = db.prepare("INSERT INTO actors(kind,email,name,created) VALUES ('email','me@example.org','Me',?)").run(new Date().toISOString()).lastInsertRowid;
  const { token } = issueToken(db, me);
  db.close();
  const stub = join(dir, "mail-stub.py"), out = join(dir, "mails.jsonl");
  writeFileSync(stub, 'import os, sys\nwith open(os.environ["MAIL_OUT"], "a", encoding="utf-8") as f:\n    f.write(sys.stdin.read() + "\\n")\n');
  const port = await freePort();
  const child = spawn(process.execPath, [SERVER], { stdio: "ignore", env: { ...process.env, HOME: dir, PORT: String(port),
    DB_PATH: join(dir, "hub.sqlite"), LOG: join(dir, "api.log"), MAIL_SEND: stub, MAIL_OUT: out, CATALOGUE: join(dir, "catalogue.js"), CATALOGUE_BACKUPS: join(dir, "bak") } });
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; ; i++) { try { await fetch(base + "/api/healthz"); break; } catch { if (i > 100) throw new Error("server did not start"); await new Promise(r => setTimeout(r, 50)); } }
  const auth = { Authorization: "Bearer " + token };
  const patch = body => fetch(base + "/api/me", { method: "PATCH", headers: { ...auth, "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const getMe = async () => (await fetch(base + "/api/me", { headers: auth })).json();
  try {
    assert.equal((await getMe()).ui_lang, null);                          // nichts gewählt: null, die Seite nimmt Englisch
    let r = await patch({ ui_lang: "de" });
    assert.equal(r.status, 200); assert.equal((await r.json()).ui_lang, "de");
    assert.equal((await getMe()).ui_lang, "de");
    r = await patch({ ui_lang: "ES" }); assert.equal((await r.json()).ui_lang, "es");
    r = await patch({ ui_lang: "fr" }); assert.equal(r.status, 400); assert.match((await r.json()).error, /ui_lang/);
    r = await patch({ ui_lang: 7 }); assert.equal(r.status, 400);
    assert.equal((await getMe()).ui_lang, "es");                          // abgewiesene Werte ändern nichts
    r = await patch({ ui_lang: "de" }); assert.equal(r.status, 200);
    const ex = await (await fetch(base + "/api/me/export", { headers: auth })).json();
    assert.equal(ex.actor.ui_lang, "de");
    // Die Mail an ein Konto mit de: Deutsch, seit es die deutschen Briefe gibt.
    r = await fetch(base + "/api/verify/request", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: "me@example.org", purpose: "login", age_ok: true }) });
    assert.equal(r.status, 202);
    for (let i = 0; i < 100 && !existsSync(out); i++) await new Promise(r => setTimeout(r, 25));
    const m = JSON.parse(readFileSync(out, "utf8").trim().split("\n")[0]);
    assert.equal(m.subject, "entrosana-Plattform: Dein Anmeldelink");
    r = await patch({ ui_lang: "" }); assert.equal((await r.json()).ui_lang, null);   // leer löscht die Wahl
    await patch({ ui_lang: "es" });
    const d = await fetch(base + "/api/me", { method: "DELETE", headers: { ...auth, "Content-Type": "application/json" }, body: '{"account":"me@example.org"}' });
    assert.equal(d.status, 200);
  } finally { child.kill(); await ended(child); }
  ({ db } = open(join(dir, "hub.sqlite")));
  assert.equal(db.prepare("SELECT ui_lang FROM actors WHERE id = ?").get(me).ui_lang, null);   // geht mit der Löschung
  db.close();
  rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
});

// 2026-12-28 (Fund von COM): eine Sprache bekam ein Konto nur, wenn jemand angemeldet den Umschalter drückte. Wer sich auf einer deutschen Seite
// registrierte, bekam den ersten Brief auf Deutsch und jeden späteren auf Englisch.
test("ui_lang: ein konto ohne sprache nimmt bei der anmeldung die der seite; eines mit sprache behält sie", async () => {
  const s = await up({ prepare: (db, { account }) => { account("alt@example.org", "Alt"); const eng = account("eng@example.org", "Eng"); db.prepare("UPDATE actors SET ui_lang = 'en' WHERE id = ?").run(eng.id); } });
  try {
    const signIn = async (email, more = "") => {
      assert.equal((await s.call("POST", "/api/verify/request", { email, purpose: "login", age_ok: true })).s, 202);
      assert.equal((await s.call("GET", "/api/verify?token=" + await s.link(email) + more)).s, 200);
      return s.read((db) => db.prepare("SELECT ui_lang FROM actors WHERE email = ?").get(email).ui_lang);
    };
    assert.equal(await signIn("neu@example.org", "&ui_lang=de"), "de");                       // ein neues Konto
    assert.equal(await signIn("alt@example.org", "&ui_lang=de"), "de");                       // eines von früher, ohne Sprache
    assert.equal(await signIn("alt@example.org", "&ui_lang=es"), "de");                       // hat eine: sie bleibt
    assert.equal(await signIn("eng@example.org", "&ui_lang=de"), "en");                       // Englisch gewählt ist auch eine Wahl
    for (const more of ["", "&ui_lang=en", "&ui_lang=xx", "&ui_lang="]) assert.equal(await signIn("leer@example.org", more), null, more);   // nichts gewählt: weiter leer
  } finally { await s.down(); s.clean(); }
});
test("ui_lang: die seite schickt ihre sprache mit dem verweis aus dem brief, wenn sie nicht englisch ist", async () => {
  const asked = async (script, host, words) => {
    let url = null; const p = await page({ script, hosts: [host], search: "?verify=abc", words, api: { "GET /api/verify": (r) => { url = r.url; return [410, { error: "link invalid or expired", reason: "used" }]; } } });
    assert.deepEqual(p.errors, []); return url;
  };
  for (const [script, host] of [["assets/me.js", "me"], ["assets/status.js", "status"]]) {
    assert.equal(await asked(script, host, null), "/api/verify?token=abc", script);
    assert.equal(await asked(script, host, {}), "/api/verify?token=abc&ui_lang=de", script);
  }
});
// 2026-12-28 (fünfter Leser): drei Briefe hingen an keinem Test. Wer ein Konto hat, bekommt sie in der Sprache des Kontos, egal in welcher
// Sprache die Seite steht, auf der gerade jemand die Adresse eintippt; eine eingeladene Person in der Sprache derer, die einlädt.
test("ui_lang: anmeldelink, hinweis auf ein neues gerät und einladung kommen in der sprache des kontos", async () => {
  const s = await up({ prepare: (db, { account }) => Object.fromEntries([["dora", "de"], ["emil", "en"], ["leo", null]].map(([name, l]) => { const a = account(name + "@example.org", name); db.prepare("UPDATE actors SET ui_lang = ? WHERE id = ?").run(l, a.id); return [name, a]; })) });
  const LINK = { de: "entrosana-Plattform: Dein Anmeldelink", en: "entrosana platform: your sign-in link" };
  const DEVICE = { de: "entrosana-Plattform: Ein neues Gerät hat sich bei deinem Konto angemeldet", en: "entrosana platform: a new device signed in to your account" };
  try {
    // [Adresse, Sprache der Seite, Sprache der Briefe]; neu@ hat noch kein Konto, leo eines ohne Sprache.
    for (const [who, page, want] of [["dora", "en", "de"], ["emil", "de", "en"], ["leo", "de", "de"], ["neu", "de", "de"], ["frisch", null, "en"]]) {
      const to = who + "@example.org", isLink = (m) => /verify=/.test(m.text);
      assert.equal((await s.call("POST", "/api/verify/request", { email: to, purpose: "login", age_ok: true, ...(page ? { ui_lang: page } : {}) })).s, 202);
      assert.equal((await s.letter(to, isLink)).subject, LINK[want], who + ": der Anmeldelink");
      assert.equal((await s.call("GET", "/api/verify?token=" + await s.link(to) + (page ? "&ui_lang=" + page : ""))).s, 200);
      if (s[who]) assert.equal((await s.letter(to, (m) => !isLink(m))).subject, DEVICE[want], who + ": der Hinweis auf das neue Gerät");
    }
    for (const [who, want] of [["dora", "dora lädt dich auf die entrosana-Plattform ein"], ["emil", "emil invites you to the entrosana platform"]]) {
      assert.equal((await s.call("POST", "/api/me/invites", { email: "gast-" + who + "@example.org" }, s[who].token)).s, 200);
      assert.equal((await s.letter("gast-" + who + "@example.org")).subject, want);
    }
  } finally { await s.down(); s.clean(); }
});
test("ui_lang: das formular für die anmeldung schickt die sprache der seite mit, wenn sie nicht englisch ist", async () => {
  for (const [words, want] of [[null, undefined], [{}, "de"]]) {
    const p = await page({ script: "assets/me.js", hosts: ["me"], path: "/me", words, api: { "POST /api/verify/request": () => [202, { ok: true }] } }); assert.deepEqual(p.errors, []);
    const form = p.all((n) => n.tag === "form")[0], inputs = form.querySelectorAll("input"); inputs.find((i) => i.type === "email").value = "neu@example.org"; inputs.find((i) => i.type === "text").value = "Neu"; inputs.find((i) => i.type === "checkbox").checked = true;
    form.fire("submit"); await p.settle();
    const sent = p.calls.filter((c) => /verify\/request/.test(c.url)); assert.equal(sent.length, 1); assert.equal(sent[0].body.ui_lang, want); assert.equal(sent[0].body.email, "neu@example.org");
  }
});
