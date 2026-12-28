// country-serve.test.mjs — serve.mjs und die Länder-Erkennung (2026-12-01, vorbereitet, aus). Echte Server wie in
// i18n-serve.test.mjs, Anfragen mit Accept-Language und CF-IPCountry wie von curl. Geprüft: ausgeschaltet (oder nur
// en) ändert sich nichts; eingeschaltet trägt eine englische Seite data-i18n-suggest nach der gemeinsamen Regel; das
// Land gilt nur von 127.0.0.1 (nginx), nicht von einer anderen Adresse; nie eine Umleitung; Vary und ETag stimmen.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { request } from "node:http";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const freePort = () => new Promise((ok) => { const s = createServer().listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => ok(p)); }); });
async function start(env) {
  const port = await freePort();
  const p = spawn(process.execPath, [join(ROOT, "serve.mjs")], { env: Object.assign({}, process.env, { PORT: String(port), HOST: "127.0.0.1", DOCS_HOST: "docs.test", I18N_ENABLED: "", I18N_COUNTRY: "" }, env), stdio: ["ignore", "pipe", "pipe"] });
  return new Promise((ok, bad) => {
    let out = "";
    p.stdout.on("data", (d) => { out += d; if (/serving/.test(out)) ok({ p, port }); });
    p.on("exit", (c) => bad(new Error("serve.mjs exited " + c + " " + out)));
    setTimeout(() => bad(new Error("serve.mjs did not start: " + out)), 8000);
  });
}
// GET wie curl -H …; from: Absenderadresse (127.0.0.2 ist für serve.mjs nicht nginx, also nicht vertrauenswürdig).
function get(port, path, headers = {}, from = "127.0.0.1") {
  return new Promise((ok, bad) => {
    const r = request({ host: "127.0.0.1", port, path, headers, localAddress: from }, (res) => {
      let body = ""; res.setEncoding("utf8"); res.on("data", (d) => { body += d; }); res.on("end", () => ok({ status: res.statusCode, h: res.headers, body }));
    });
    r.on("error", bad); r.end();
  });
}
const suggest = (r) => (/<html [^>]*data-i18n-suggest="([a-z]{2})"/.exec(r.body) || [])[1] || null;
const CH_DE = { "Accept-Language": "de-CH,de;q=0.9,en;q=0.8", "CF-IPCountry": "CH" };

test("länder-erkennung: aus (vorgabe) mit en,de — kein hinweis, kein Vary", async () => {
  const { p, port } = await start({ I18N_ENABLED: "en,de" });
  try {
    const r = await get(port, "/start", CH_DE);
    assert.equal(r.status, 200);
    assert.equal(suggest(r), null);
    assert.equal(r.h.vary, undefined);
  } finally { p.kill(); }
});

test("länder-erkennung: an, aber nur en veröffentlicht — nichts sichtbar", async () => {
  const { p, port } = await start({ I18N_COUNTRY: "1", I18N_ENABLED: "en" });
  try {
    for (const path of ["/start", "/modules", "/nope"]) {
      const r = await get(port, path, CH_DE);
      assert.equal(suggest(r), null, path);
      assert.equal(r.h.vary, undefined, path);
      assert.ok(!/data-i18n-suggest/.test(r.body), path);
    }
  } finally { p.kill(); }
});

test("länder-erkennung: an mit en,de — regel, vertrauen, keine umleitung", async () => {
  const { p, port } = await start({ I18N_COUNTRY: "1", I18N_ENABLED: "en,de" });
  try {
    const cases = [
      [{ "Accept-Language": "de-CH,de;q=0.9" }, "de", "browser de"],
      [CH_DE, "de", "browser de, CH"],
      [{ "Accept-Language": "en-US,en", "CF-IPCountry": "CH" }, null, "browser en, CH"],
      [{ "Accept-Language": "fr-CH,fr;q=0.9,en;q=0.8", "CF-IPCountry": "CH" }, null, "Swiss French"],
      [{ "Accept-Language": "fr-CH,fr;q=0.9", "CF-IPCountry": "CH" }, null, "Swiss French, no en"],
      [{ "Accept-Language": "fr-CH,fr;q=0.9,de;q=0.8", "CF-IPCountry": "CH" }, "de", "Swiss French who lists de"],
      [{ "CF-IPCountry": "DE" }, "de", "no browser language, DE"],
      [{ "CF-IPCountry": "AT" }, "de", "no browser language, AT"],
      [{ "Accept-Language": "*", "CF-IPCountry": "LI" }, "de", "browser *, LI"],
      [{ "CF-IPCountry": "XX" }, null, "XX"],
      [{ "CF-IPCountry": "T1" }, null, "T1"],
      [{ "CF-IPCountry": "MX" }, null, "MX, es not published"],
      [{ "Accept-Language": "es-MX" }, null, "browser es, es not published"],
      [{ "CF-IPCountry": "CH\"><script>" }, null, "junk country"],
      [{}, null, "nothing at all"],
    ];
    for (const [headers, want, name] of cases) {
      const r = await get(port, "/start", headers);
      assert.equal(r.status, 200, name);
      assert.equal(suggest(r), want, name);
      assert.equal(r.h["content-language"], "en", name);
      assert.equal(r.h.vary, "Accept-Language, CF-IPCountry", name);
      assert.equal(r.h.location, undefined, name);
    }
    // the country only from nginx (127.0.0.1): the same header from any other address is ignored
    assert.equal(suggest(await get(port, "/start", { "CF-IPCountry": "DE" }, "127.0.0.2")), null);
    assert.equal(suggest(await get(port, "/start", { "CF-IPCountry": "DE", "Accept-Language": "de" }, "127.0.0.2")), "de");   // the browser still counts
    // explicit ?lang= wins: no hint on a German page, and ?lang=en is an English page without a choice in the address
    let r = await get(port, "/start?lang=de", CH_DE);
    assert.equal(r.h["content-language"], "de"); assert.equal(suggest(r), null);
    // ETag per variant; 304 only for the matching one, with Vary
    const a = await get(port, "/modules", CH_DE), b = await get(port, "/modules", { "Accept-Language": "en" });
    assert.notEqual(a.h.etag, b.h.etag);
    assert.equal(a.body.replace(' data-i18n-suggest="de"', ""), b.body);   // nothing else differs
    r = await get(port, "/modules", Object.assign({ "If-None-Match": a.h.etag }, CH_DE));
    assert.equal(r.status, 304); assert.equal(r.h.vary, "Accept-Language, CF-IPCountry");
    r = await get(port, "/modules", { "If-None-Match": a.h.etag, "Accept-Language": "en" });
    assert.equal(r.status, 200);
    // assets and docs: never
    r = await get(port, "/assets/app.css", CH_DE); assert.equal(r.h.vary, undefined);
    r = await get(port, "/how-to/propose-a-module", Object.assign({ "X-Forwarded-Host": "docs.test" }, CH_DE));
    assert.equal(suggest(r), null);
    // / still goes to /start, with no language added
    r = await get(port, "/", CH_DE); assert.equal(r.status, 302); assert.equal(r.h.location, "/start");
  } finally { p.kill(); }
});

test("länder-erkennung: an mit en,de,es — Mexiko und Spanien", async () => {
  const { p, port } = await start({ I18N_COUNTRY: "1", I18N_ENABLED: "en,de,es" });
  try {
    assert.equal(suggest(await get(port, "/start", { "CF-IPCountry": "MX" })), "es");
    assert.equal(suggest(await get(port, "/start", { "CF-IPCountry": "ES" })), "es");
    assert.equal(suggest(await get(port, "/start", { "Accept-Language": "es-419,es;q=0.9", "CF-IPCountry": "MX" })), "es");
    assert.equal(suggest(await get(port, "/start", { "Accept-Language": "en-US", "CF-IPCountry": "MX" })), null);
    assert.equal(suggest(await get(port, "/start", { "Accept-Language": "de-DE", "CF-IPCountry": "ES" })), "de");
  } finally { p.kill(); }
});
