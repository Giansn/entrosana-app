// Der Schalter für die Suchmaschinen (INDEXABLE in serve.mjs) auf allen drei Namen: aus steht nichts im Index, ein stehen
// die Plattform und die Docs darin, jede mit ihrer eigenen Liste, und Atrium bleibt draussen (dieselben Docs, in Entwicklung).
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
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
      const txt = (await s.get(host, "/robots.txt")).text; assert.ok(txt.startsWith("User-agent: *\nAllow: /\n"), host); assert.doesNotMatch(txt, /sitemap/i, host);
      assert.equal((await s.get(host, "/sitemap.xml")).status, 404, host);
    }
  } finally { s.stop(); }
});

// Die Bitte an die Roboter, die für das Training grosser Sprachmodelle sammeln (2026-12-28). Gelesen wird robots.txt, wie ein Roboter es tut (RFC 9309): die Gruppe
// mit seinem Namen gilt, sonst die mit dem Stern. Wer keinen Namen hier hat, darf wie immer laden: sonst sähe eine Suchmaschine den noindex-Kopf nicht.
function allowed(txt, robot) {
  const groups = []; let now = null, names = false;
  for (const line of txt.split("\n")) {
    const m = /^([a-z-]+): *(.*)$/i.exec(line); if (!m) continue; const [field, value] = [m[1].toLowerCase(), m[2].trim()];
    if (field === "user-agent") { if (!names) groups.push(now = { who: [], rules: [] }); now.who.push(value.toLowerCase()); names = true; } else if (field === "allow" || field === "disallow") { now.rules.push([field, value]); names = false; }
  }
  const mine = groups.filter((g) => g.who.includes(robot.toLowerCase())), rules = (mine.length ? mine : groups.filter((g) => g.who.includes("*"))).flatMap((g) => g.rules);
  return !rules.some(([field, value]) => field === "disallow" && value === "/");
}
test("robots.txt: wer für das training von sprachmodellen sammelt, soll draussen bleiben, jede suchmaschine darf laden, atrium bleibt, wie es ist", async () => {
  const OUT = ["GPTBot", "ClaudeBot", "anthropic-ai", "Claude-Web", "CCBot", "Google-Extended", "Applebot-Extended", "Amazonbot", "Bytespider", "meta-externalagent", "cohere-ai", "MistralAI-Training", "Diffbot", "omgili"];
  const SEARCH = ["Googlebot", "Googlebot-Image", "Bingbot", "DuckDuckBot", "Applebot", "YandexBot", "Qwantify", "Slurp", "Baiduspider", "OAI-SearchBot", "Claude-SearchBot", "PerplexityBot", "irgendwer"];
  for (const on of ["", "1"]) {
    const s = await serve({ INDEXABLE_TEST: on });
    try {
      for (const host of [APP, DOCS]) {
        const r = await s.get(host, "/robots.txt"); assert.deepEqual([r.status, r.type], [200, "text/plain; charset=utf-8"]);
        assert.deepEqual(OUT.filter((x) => allowed(r.text, x)), [], host + ": darf noch laden"); assert.deepEqual(SEARCH.filter((x) => !allowed(r.text, x)), [], host + ": ausgesperrt");
        assert.equal((r.text.match(/^User-agent: /gm) || []).length, 1 + OUT.length, host);
      }
      assert.equal((await s.get(ATRIUM, "/robots.txt")).text, "User-agent: *\nAllow: /\n");
    } finally { s.stop(); }
  }
});

for (const [name, on, langs] of [["nur mit en", "en", ["en"]], ["wie veröffentlicht, mit en, de und es", "", ["en", "de", "es"]]]) test("ein, " + name + ": plattform und docs mit eigener liste, atrium bleibt draussen", async () => {
  const s = await serve({ INDEXABLE_TEST: "1", I18N_ENABLED: on });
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
    assert.deepEqual(locs(docs.text), pages.flatMap((k) => langs.map((l) => "https://" + DOCS + (l === "en" ? "" : "/" + l) + (k === "index" ? (l === "en" ? "/" : "") : "/" + k))));
    const app = locs((await s.get(APP, "/sitemap.xml")).text); assert.ok(app.includes("https://" + APP + "/start")); for (const l of ["de", "es"]) assert.equal(app.includes("https://" + APP + "/start?lang=" + l), langs.includes(l), l);
    for (const path of ["/me", "/project", "/projects", "/records", "/services"]) assert.ok(!app.some((u) => u.split("?")[0] === "https://" + APP + path), path);

    // Jede genannte Adresse antwortet, ist freigegeben und nennt sich selbst als die gültige.
    for (const url of [...locs(docs.text), ...app]) {
      const u = new URL(url), r = await s.get(u.host, u.pathname + u.search);
      assert.deepEqual([r.status, r.robots, canonical(r.text)], [200, null, url], url);
      assert.match(r.text, /<meta property="og:image" content="https:\/\/entrosana\.app\/assets\/share-1200x630\.png\?v=[\w-]{10}">/, url);
    }
    // Das Vorschaubild trägt das Kürzel seines Inhalts, wie jede andere Datei: wird es ersetzt, holen auch Dienste, die Bilder nach Adresse aufbewahren, das neue. Unter dieser Adresse liegt es.
    const tag = createHash("sha1").update(readFileSync(join(ROOT, "assets", "share-1200x630.png"))).digest("base64url").slice(0, 10), named = new Set();
    for (const [host, path] of [[APP, "/start"], [APP, "/modules/your-value-system"], [APP, "/me"], [DOCS, "/"], [DOCS, "/de/changelog"], [DOCS, "/es/changelog"]]) for (const [, url] of (await s.get(host, path)).text.matchAll(/"(https:\/\/entrosana\.app\/assets\/share[^"]*)"/g)) named.add(url);
    assert.deepEqual([...named], ["https://entrosana.app/assets/share-1200x630.png?v=" + tag]); const pic = await s.get(APP, "/assets/share-1200x630.png?v=" + tag); assert.deepEqual([pic.status, pic.type], [200, "image/png"]);
  } finally { s.stop(); }
});

// F10 (2026-12-28): die Liste nannte jede Seite in jeder eingeschalteten Sprache, auch wo unter /de/ noch der englische Text stand, und eine solche Seite
// nannte sich selbst als gültige Adresse. Deutsch und Spanisch stehen hier für Sprachen, deren Seiten es gibt, Französisch für eine ohne übersetzte Seite.
test("ein, mit mehreren sprachen: die liste der docs nennt eine seite nur in den sprachen, in denen es sie gibt", async () => {
  const s = await serve({ INDEXABLE_TEST: "1", I18N_ENABLED: "de,es,fr" }), D = "https://" + DOCS, at = (key, l) => D + (l === "en" ? "" : "/" + l) + (key === "index" ? (l === "en" ? "/" : "") : "/" + key);
  try {
    const keys = JSON.parse(readFileSync(join(ROOT, "docs-site", "pages.json"), "utf8")).groups.flatMap((g) => g.items.map((i) => i.key));
    const has = (key, l) => l === "en" || existsSync(join(ROOT, "docs-site", l, key + ".md")), langs = (key) => ["en", "de", "es", "fr"].filter((l) => has(key, l));
    const xml = (await s.get(DOCS, "/sitemap.xml")).text; assert.deepEqual(locs(xml), keys.flatMap((k) => langs(k).map((l) => at(k, l)))); assert.ok(!locs(xml).some((u) => u.startsWith(D + "/fr")) && locs(xml).some((u) => u.startsWith(D + "/es/")));
    for (const key of ["index", "how-to/keep-files", "changelog"]) for (const l of ["en", "de", "es", "fr"]) {
      const r = await s.get(DOCS, new URL(at(key, l)).pathname), alt = [...r.text.matchAll(/<link rel="alternate" hreflang="([a-z-]+)" href="([^"]+)">/g)].map((m) => [m[1], m[2]]), own = has(key, l) ? l : "en";
      assert.deepEqual([r.status, r.robots, canonical(r.text), (r.text.match(/<meta property="og:url" content="([^"]+)"/) || [])[1]], [200, null, at(key, own), at(key, own)], key + " " + l);
      assert.deepEqual(alt, langs(key).length < 2 ? [] : [...langs(key).map((x) => [x, at(key, x)]), ["x-default", at(key, "en")]], key + " " + l);
      assert.match(r.text, new RegExp(`<a class="rail__langbtn" href="${new URL(at(key, "fr")).pathname}" hreflang="fr"`), "der Umschalter bleibt: die Hülle gibt es in jeder Sprache");
    }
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
