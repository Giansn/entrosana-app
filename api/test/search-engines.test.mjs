// Der Schalter für die Suchmaschinen (INDEXABLE in serve.mjs) auf allen drei Namen: aus steht nichts im Index, ein stehen
// die Plattform und die Docs darin, jede mit ihrer eigenen Liste, und Atrium bleibt draussen (dieselben Docs, in Entwicklung).
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const APP = "entrosana.app", DOCS = "docs.entrosana.app", ATRIUM = "atrium.entrosana.com", NO = "noindex, nofollow";
const listen = (srv) => new Promise((r) => srv.listen(0, "127.0.0.1", () => r(srv.address().port)));

async function serve(env) {
  const probe = createServer(); const port = await listen(probe); await new Promise((r) => probe.close(r));
  const child = spawn(process.execPath, [join(ROOT, "serve.mjs")], { env: { ...process.env, PORT: String(port), HOST: "127.0.0.1", I18N_ENABLED: "", INDEXABLE_TEST: "", ...env }, stdio: ["ignore", "pipe", "pipe"] });
  await new Promise((ok, bad) => {
    let out = ""; const late = setTimeout(() => bad(new Error("serve.mjs did not start")), 30000);
    child.stdout.on("data", (d) => { out += d; if (/serving/.test(out)) { clearTimeout(late); ok(); } });
    child.on("exit", (c) => { clearTimeout(late); bad(new Error("serve.mjs exited " + c)); });
  });
  const get = async (host, path, headers = {}) => {
    const r = await fetch(`http://127.0.0.1:${port}${path}`, { headers: { "X-Forwarded-Host": host, "X-Forwarded-Proto": "https", ...headers }, redirect: "manual" });
    return { status: r.status, robots: r.headers.get("x-robots-tag"), type: r.headers.get("content-type"), etag: r.headers.get("etag"), text: await r.text() };
  };
  return { get, stop: () => child.kill() };
}
const locs = (xml) => [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
const canonical = (html) => (html.match(/<link rel="canonical" href="([^"]+)"/) || [])[1];

test("aus: keine seite steht im index, und niemand nennt eine liste", async () => {
  const s = await serve({});
  try {
    for (const [host, path] of [[APP, "/start"], [APP, "/modules"], [DOCS, "/"], [DOCS, "/how-to/keep-files"], [ATRIUM, "/"], [ATRIUM, "/docs"]]) {
      const r = await s.get(host, path); assert.equal(r.status, 200, host + path); assert.equal(r.robots, NO, host + path);
    }
    for (const host of [APP, DOCS, ATRIUM]) {
      assert.equal((await s.get(host, "/robots.txt")).text, "User-agent: *\nAllow: /\n", host);
      assert.equal((await s.get(host, "/sitemap.xml")).status, 404, host);
    }
  } finally { s.stop(); }
});

test("ein: plattform und docs mit eigener liste, atrium bleibt draussen", async () => {
  const s = await serve({ INDEXABLE_TEST: "1" });
  try {
    for (const host of [APP, DOCS]) assert.match((await s.get(host, "/robots.txt")).text, new RegExp("\\nSitemap: https://" + host.replace(/\./g, "\\.") + "/sitemap\\.xml\\n$"), host);
    assert.equal((await s.get(ATRIUM, "/robots.txt")).text, "User-agent: *\nAllow: /\n");
    for (const path of ["/", "/docs", "/docs/how-to/keep-files", "/docs/changelog"]) { const r = await s.get(ATRIUM, path); assert.deepEqual([r.status, r.robots], [200, NO], path); }
    assert.equal((await s.get(ATRIUM, "/sitemap.xml")).status, 404);
    // Auch die Dateien unter dem Namen von Atrium bleiben draussen; dieselbe Datei der Plattform ist offen.
    assert.equal((await s.get(ATRIUM, "/assets/share-1200x630.png")).robots, NO); assert.equal((await s.get(APP, "/assets/share-1200x630.png")).robots, null);
    // Keine Seite, die jemandem gehört, geht je auf, auch wenn der Schalter an ist.
    for (const path of ["/me", "/me/modules", "/review", "/records", "/project", "/projects", "/services", "/contribute/status"]) { const r = await s.get(APP, path); assert.deepEqual([r.status, r.robots], [200, NO], path); }

    // Die Liste der Docs nennt jede Seite aus pages.json genau einmal, die der Plattform keine private.
    const pages = JSON.parse(readFileSync(join(ROOT, "docs-site", "pages.json"), "utf8")).groups.flatMap((g) => g.items.map((i) => i.key));
    const docs = await s.get(DOCS, "/sitemap.xml"); assert.equal(docs.status, 200); assert.match(docs.type, /application\/xml/);
    assert.deepEqual(locs(docs.text), pages.map((k) => "https://" + DOCS + (k === "index" ? "/" : "/" + k)));
    const app = locs((await s.get(APP, "/sitemap.xml")).text); assert.ok(app.includes("https://" + APP + "/start"));
    for (const path of ["/me", "/project", "/projects", "/records", "/services"]) assert.ok(!app.includes("https://" + APP + path), path);

    // Jede genannte Adresse antwortet, ist freigegeben und nennt sich selbst als die gültige.
    for (const url of [...locs(docs.text), ...app]) {
      const u = new URL(url), r = await s.get(u.host, u.pathname);
      assert.deepEqual([r.status, r.robots, canonical(r.text)], [200, null, url], url);
      assert.match(r.text, /<meta property="og:image" content="https:\/\/entrosana\.app\/assets\/share-1200x630\.png">/, url);
    }
  } finally { s.stop(); }
});

test("ein, mit zwei sprachen: die liste der docs trägt die sprache im pfad", async () => {
  const s = await serve({ INDEXABLE_TEST: "1", I18N_ENABLED: "de" });
  try {
    const xml = (await s.get(DOCS, "/sitemap.xml")).text, all = locs(xml);
    assert.ok(all.includes("https://" + DOCS + "/de") && all.includes("https://" + DOCS + "/de/how-to/keep-files"), all.slice(0, 4).join(" "));
    assert.match(xml, /hreflang="x-default" href="https:\/\/docs\.entrosana\.app\/how-to\/keep-files"/);
    const r = await s.get(DOCS, "/de/how-to/keep-files"); assert.deepEqual([r.status, r.robots], [200, null]);
  } finally { s.stop(); }
});

// Durchsicht F5: eine Suchmaschine fragt mit dem ETag nach, den sie beim letzten Besuch bekam. Bekäme sie 304, bliebe bei ihr das alte «noindex»
// stehen (oder, nach dem Ausschalten, die Freigabe).
test("der schalter steckt im etag: wer mit dem alten nachfragt, bekommt die neue antwort ganz", async () => {
  const off = await serve({}), on = await serve({ INDEXABLE_TEST: "1" });
  try {
    for (const [host, path] of [[APP, "/start"], [APP, "/modules"], [DOCS, "/"], [DOCS, "/how-to/keep-files"]]) {
      const a = await off.get(host, path), b = await on.get(host, path), ask = (s, etag) => s.get(host, path, { "If-None-Match": etag });
      assert.deepEqual([(await ask(off, a.etag)).status, (await ask(on, b.etag)).status], [304, 304], host + path);
      const opened = await ask(on, a.etag); assert.deepEqual([opened.status, opened.robots], [200, null], host + path);
      const closed = await ask(off, b.etag); assert.deepEqual([closed.status, closed.robots], [200, NO], host + path);
    }
  } finally { off.stop(); on.stop(); }
});
