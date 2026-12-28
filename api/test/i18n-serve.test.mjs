// i18n-serve.test.mjs — serve.mjs und die Sprache (i18n, 2026-12-01). Zwei echte Server: einer wie
// veröffentlicht (nur en), einer als Testbau (I18N_ENABLED=en,de) mit einem gestellten Wörterbuch aus
// I18N_EXTRA_DIR. Geprüft: data-i18n-on, Content-Language, ?lang= schon im HTML übersetzt, hreflang,
// canonical, das Wörterbuch selbst, die Docs unter /de/ und dass ausgeschaltet nichts davon sichtbar ist.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { join, dirname } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { hashOf } from "../../i18n-html.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const freePort = () => new Promise((ok) => { const s = createServer().listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => ok(p)); }); });
async function start(env) {
  const port = await freePort();
  const p = spawn(process.execPath, [join(ROOT, "serve.mjs")], { env: Object.assign({}, process.env, { PORT: String(port), HOST: "127.0.0.1", DOCS_HOST: "docs.test" }, env), stdio: ["ignore", "pipe", "pipe"] });
  return new Promise((ok, bad) => {
    let out = "";
    p.stdout.on("data", (d) => { out += d; if (/serving/.test(out)) ok({ p, base: `http://127.0.0.1:${port}` }); });
    p.on("exit", (c) => bad(new Error("serve.mjs exited " + c + " " + out)));
    setTimeout(() => bad(new Error("serve.mjs did not start: " + out)), 8000);
  });
}
const get = (base, path, host) => fetch(base + path, { redirect: "manual", headers: host ? { "X-Forwarded-Host": host } : {} });

test("serve: veröffentlicht nur en — nichts von der sprache sichtbar, ?lang=de bleibt englisch", async () => {
  const { p, base } = await start({ I18N_ENABLED: "" });
  try {
    const r = await get(base, "/start?lang=de"), h = await r.text();
    assert.equal(r.headers.get("content-language"), "en");
    assert.ok(!/data-i18n-on|hreflang/.test(h));
    assert.match(h, /<html data-cv="[^"]*" data-i18n-v="[^"]*" lang="en">/);
    const d = await get(base, "/de/how-to/propose-a-module", "docs.test");
    assert.equal(d.status, 302); assert.equal(d.headers.get("location"), "/how-to/propose-a-module");
    assert.equal((await get(base, "/how-to/propose-a-module", "docs.test")).headers.get("content-language"), "en");
  } finally { p.kill(); }
});

test("serve: testbau mit de — umschalter an, ?lang=de übersetzt im HTML, hreflang, canonical, docs unter /de/", async () => {
  const dir = mkdtempSync(join(tmpdir(), "entrosana-serve-i18n-"));
  writeFileSync(join(dir, "de.json"), JSON.stringify({
    "a11y.skip": { text: "Zum Inhalt", src: hashOf("Skip to content") },
    "rail.end.guidelines": { text: "Richtlinien", src: hashOf("Guidelines") },
    "docs.onThisPage": { text: "Auf dieser Seite", src: hashOf("On this page") },
    "a11y.stale": { text: "x", src: "00000000" },
  }));
  const { p, base } = await start({ I18N_ENABLED: "en,de", I18N_EXTRA_DIR: dir });
  try {
    let r = await get(base, "/start"), h = await r.text();
    assert.equal(r.headers.get("content-language"), "en");
    assert.match(h, /data-i18n-on="en,de"/);
    assert.match(h, /<link rel="alternate" hreflang="de" href="https:\/\/entrosana\.app\/start\?lang=de">/);
    assert.match(h, /<link rel="alternate" hreflang="x-default" href="https:\/\/entrosana\.app\/start">/);
    assert.match(h, />Skip to content</);
    r = await get(base, "/start?lang=de"); h = await r.text();
    assert.equal(r.headers.get("content-language"), "de");
    assert.match(h, /<html [^>]*lang="de"/);
    assert.match(h, /data-i18n="a11y.skip">Zum Inhalt</);
    assert.match(h, /<link rel="canonical" href="https:\/\/entrosana\.app\/start\?lang=de">/);
    assert.match(h, /data-i18n="rail.end.guidelines">Richtlinien</);
    r = await get(base, "/assets/i18n/de.json");
    assert.equal(r.status, 200); assert.equal((await r.json())["a11y.skip"].text, "Zum Inhalt");
    r = await get(base, "/de/how-to/propose-a-module", "docs.test"); h = await r.text();
    assert.equal(r.status, 200); assert.equal(r.headers.get("content-language"), "de");
    assert.match(h, /<html [^>]*lang="de" data-i18n-fixed="de"/);
    assert.match(h, /Auf dieser Seite/);
    assert.doesNotMatch(h, /This page is not translated yet/);   // seit es die deutsche Seite gibt; der Hinweis: Test darunter
    assert.match(h, /href="\/de\/how-to\//);
    assert.match(h, /href="https:\/\/entrosana\.app\/\?lang=de"/);
    assert.match(h, /<a class="rail__langbtn" href="\/how-to\/propose-a-module" hreflang="en"/);
    r = await get(base, "/de/docs-index.json", "docs.test");
    assert.ok((await r.json()).every((x) => x.path.startsWith("/de")));
    r = await get(base, "/es/how-to/propose-a-module", "docs.test");   // es nicht an
    assert.equal(r.status, 302);
  } finally { p.kill(); rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); }
});

test("serve: eine sprache ohne übersetzte docs zeigt die englische seite mit hinweis", async () => {
  const { p, base } = await start({ I18N_ENABLED: "en,es" });
  try {
    const r = await get(base, "/es/how-to/propose-a-module", "docs.test"), h = await r.text();
    assert.equal(r.status, 200); assert.match(h, /This page is not translated yet/);
  } finally { p.kill(); }
});
