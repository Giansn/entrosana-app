// headers.test.mjs — zwei Kopfzeilen aus dem Audit vom 2026-12-27.
//   Fund 18: die Seiten schicken eine Permissions-Policy (Kamera, Mikrofon, Standort und ähnliches sind aus).
//   Fund 10, der Teil mit den Kopfzeilen: was der Dienst unter /api/ ausliefert, trägt «X-Robots-Tag: noindex»,
//   auch öffentliche Dateien und Profilbilder. Der Schalter INDEXABLE in serve.mjs erreicht diese Antworten nicht;
//   ein öffentlicher Lebenslauf unter /api/files/… war damit für Suchmaschinen freigegeben, sobald jemand ihn verlinkt.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { open } from "../db.mjs";
import { issueToken } from "../auth.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const freePort = () => new Promise((ok) => { const s = createServer().listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => ok(p)); }); });

test("seiten: Permissions-Policy auf der plattform, den docs und dem atrium", async () => {
  const port = await freePort();
  const p = spawn(process.execPath, [join(ROOT, "serve.mjs")], { env: { ...process.env, PORT: String(port), HOST: "127.0.0.1", DOCS_HOST: "docs.test", ATRIUM_HOST: "atrium.test", I18N_ENABLED: "" }, stdio: ["ignore", "pipe", "pipe"] });
  try {
    await new Promise((ok, bad) => {
      let out = ""; const late = setTimeout(() => bad(new Error("serve.mjs did not start")), 30000);   // abgeräumt, sobald er läuft
      p.stdout.on("data", (d) => { out += d; if (/serving/.test(out)) { clearTimeout(late); ok(); } });
      p.on("exit", (c) => { clearTimeout(late); bad(new Error("serve.mjs exited " + c)); });
    });
    for (const [path, host] of [["/start", null], ["/me", null], ["/p/1", null], ["/gibt-es-nicht", null], ["/assets/app.js", null], ["/", "docs.test"], ["/reference/files", "docs.test"], ["/", "atrium.test"]]) {
      const r = await fetch(`http://127.0.0.1:${port}${path}`, { redirect: "manual", headers: host ? { "X-Forwarded-Host": host } : {} });
      const pp = r.headers.get("permissions-policy") || "";
      for (const f of ["camera=()", "microphone=()", "geolocation=()", "payment=()"]) assert.ok(pp.includes(f), `${host || "plattform"}${path}: ${f} fehlt in «${pp}»`);
      assert.ok(r.headers.get("content-security-policy"), path);                 // die übrigen Köpfe stehen weiter da
    }
  } finally { p.kill(); }
});

test("dienst: jede antwort unter /api/ trägt noindex, auch öffentliche dateien und profilbilder", async () => {
  const dir = mkdtempSync(join(tmpdir(), "entrosana-headers-"));
  const { db } = open(join(dir, "hub.sqlite"));
  const me = db.prepare("INSERT INTO actors(kind,email,name,created) VALUES ('email','me@example.org','Mia Test',?)").run(new Date().toISOString()).lastInsertRowid;
  const { token } = issueToken(db, me);
  db.close();
  const port = 40000 + Math.floor(Math.random() * 20000), base = `http://127.0.0.1:${port}`;
  const child = spawn(process.execPath, [join(ROOT, "api", "server.mjs")], { stdio: "ignore", env: { ...process.env, HOME: dir, PORT: String(port), DB_PATH: join(dir, "hub.sqlite"), LOG: join(dir, "api.log"), MAIL_SEND: "/bin/true" } });
  const auth = { Authorization: "Bearer " + token };
  const robots = async (path, init) => { const r = await fetch(base + path, init); await r.arrayBuffer(); return [r.status, r.headers.get("x-robots-tag")]; };
  try {
    for (let i = 0; ; i++) { try { await fetch(base + "/api/healthz"); break; } catch { if (i > 600) throw new Error("server did not start"); await new Promise(r => setTimeout(r, 50)); } }
    assert.deepEqual(await robots("/api/healthz"), [200, "noindex"]);
    assert.deepEqual(await robots("/api/search?q=mia"), [200, "noindex"]);
    assert.deepEqual(await robots("/api/gibt-es-nicht"), [404, "noindex"]);
    assert.deepEqual(await robots("/api/me"), [401, "noindex"]);
    // Eine öffentliche Datei, wie ein Lebenslauf auf der Profilseite.
    let r = await fetch(base + "/api/me/files", { method: "PUT", headers: { ...auth, "X-File-Name": "cv.pdf", "X-Public": "1", "Content-Type": "application/pdf" }, body: Buffer.from("%PDF-1.4 probe") });
    assert.equal(r.status, 201); const file = (await r.json()).item;
    assert.deepEqual(await robots(`/api/files/${me}/${file.id}/cv.pdf`), [200, "noindex"]);
    assert.deepEqual(await robots(`/api/files/${me}/${file.id}/cv.pdf?inline=1`), [200, "noindex"]);
    // Ein Profilbild (kleinstes PNG), frisch und als 304.
    const png = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";
    r = await fetch(base + "/api/me/avatar", { method: "POST", headers: { ...auth, "Content-Type": "application/json" }, body: JSON.stringify({ data: png }) });
    assert.equal(r.status, 200); const key = (await r.json()).avatar;   // ohne öffentliche Seite kommt das Bild nur mit seinem Schlüssel (picture.test.mjs)
    r = await fetch(`${base}/api/avatars/${me}?v=${key}`); await r.arrayBuffer();
    assert.equal(r.status, 200); assert.equal(r.headers.get("x-robots-tag"), "noindex");
    assert.deepEqual(await robots(`/api/avatars/${me}?v=${key}`, { headers: { "If-None-Match": r.headers.get("etag") } }), [304, "noindex"]);
    assert.deepEqual(await robots(`/api/avatars/${me}`), [404, "noindex"]);
  } finally { child.kill(); await new Promise(r => setTimeout(r, 150)); rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); }
});

// Zweite Runde (D6): /.well-known/security.txt (RFC 9116) auf den drei Rechnernamen der Plattform: wohin eine
// Sicherheitsmeldung geht, bis wann die Angabe gilt, und je Rechnername die eigene kanonische Adresse.
test("security.txt: auf der plattform, den docs und dem atrium, je mit der eigenen kanonischen adresse", async () => {
  const port = await freePort();
  const p = spawn(process.execPath, [join(ROOT, "serve.mjs")], { env: { ...process.env, PORT: String(port), HOST: "127.0.0.1", DOCS_HOST: "docs.test", ATRIUM_HOST: "atrium.test", I18N_ENABLED: "" }, stdio: ["ignore", "pipe", "pipe"] });
  try {
    await new Promise((ok, bad) => {
      let out = ""; const late = setTimeout(() => bad(new Error("serve.mjs did not start")), 30000);
      p.stdout.on("data", (d) => { out += d; if (/serving/.test(out)) { clearTimeout(late); ok(); } });
      p.on("exit", (c) => { clearTimeout(late); bad(new Error("serve.mjs exited " + c)); });
    });
    for (const [host, canonical] of [[null, "entrosana.app"], ["entrosana.app", "entrosana.app"], ["docs.test", "docs.test"], ["atrium.test", "atrium.test"]]) {
      for (const path of ["/.well-known/security.txt", "/.well-known/security.txt?x=1"]) {
        const r = await fetch(`http://127.0.0.1:${port}${path}`, { redirect: "manual", headers: host ? { "X-Forwarded-Host": host, "X-Forwarded-Proto": "https" } : {} });
        assert.equal(r.status, 200, `${host || "ohne Namen"}${path}`);
        assert.equal(r.headers.get("content-type"), "text/plain; charset=utf-8");
        assert.equal(await r.text(), `Contact: mailto:info@entrosana.com\nExpires: 2027-12-27T00:00:00.000Z\nPreferred-Languages: en, de\nCanonical: https://${canonical}/.well-known/security.txt\n`);
      }
    }
    // Nur genau diese Adresse: daneben bleibt alles, wie es war.
    assert.equal((await fetch(`http://127.0.0.1:${port}/.well-known/anderes.txt`, { redirect: "manual" })).status, 404);
    const head = await fetch(`http://127.0.0.1:${port}/.well-known/security.txt`, { method: "HEAD" }); assert.equal(head.status, 200); assert.equal(await head.text(), "");
  } finally { p.kill(); }
});
