// docs-redirect.test.mjs — die Weiterleitung hinter einem ausgeschalteten Sprachstück führt nie auf einen fremden
// Rechner (Audit 2026-12-27, Fund 12). Vorher: docs.entrosana.app/de//fremd.example antwortete mit
// «Location: //fremd.example», und das liest ein Browser als https://fremd.example; mit «/de/\fremd.example»
// ebenso. Echter serve.mjs, wie veröffentlicht (nur en); rohe Pfade über node:http, weil fetch «\» umschreibt.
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
  const p = spawn(process.execPath, [join(ROOT, "serve.mjs")], { env: Object.assign({}, process.env, { PORT: String(port), HOST: "127.0.0.1", DOCS_HOST: "docs.test", ATRIUM_HOST: "atrium.test" }, env), stdio: ["ignore", "pipe", "pipe"] });
  return new Promise((ok, bad) => {
    let out = "";
    const late = setTimeout(() => bad(new Error("serve.mjs did not start: " + out)), 30000);   // abgeräumt, sobald er läuft: sonst hält die Uhr den Testlauf 30 s offen
    p.stdout.on("data", (d) => { out += d; if (/serving/.test(out)) { clearTimeout(late); ok({ p, port }); } });
    p.on("exit", (c) => { clearTimeout(late); bad(new Error("serve.mjs exited " + c + " " + out)); });
  });
}
// Status und Location für einen Pfad, wörtlich geschickt.
const head = (port, path, host) => new Promise((ok, bad) => {
  const r = request({ host: "127.0.0.1", port, path, method: "GET", headers: { "X-Forwarded-Host": host } }, (res) => { res.resume(); ok([res.statusCode, res.headers.location]); });
  r.on("error", bad); r.end();
});

test("docs und atrium: hinter /de/ und /es/ bleibt die weiterleitung auf dem eigenen rechner", async () => {
  const { p, port } = await start({ I18N_ENABLED: "" });
  try {
    for (const [host, path, to] of [
      ["docs.test", "/de//fremd.example", "/fremd.example"],
      ["docs.test", "/de//fremd.example/pfad", "/fremd.example/pfad"],
      ["docs.test", "/es///fremd.example", "/fremd.example"],
      ["docs.test", "/de/\\fremd.example", "/fremd.example"],
      ["docs.test", "/de/\\/\\fremd.example", "/fremd.example"],
      ["atrium.test", "/de//fremd.example", "/fremd.example"],
      ["atrium.test", "/de/\\fremd.example", "/fremd.example"],
      ["atrium.test", "/docs/de//fremd.example", "/docs/fremd.example"],
      ["docs.test", "/de/how-to/propose-a-module", "/how-to/propose-a-module"],     // der gewöhnliche Fall, wie bisher
      ["docs.test", "/de", "/"],
      ["atrium.test", "/docs/de/how-to/propose-a-module", "/docs/how-to/propose-a-module"],
    ]) {
      const [status, location] = await head(port, path, host);
      assert.equal(status, 302, host + path);
      assert.equal(location, to, host + path);
      assert.match(location, /^\/(?![\/\\])/, "die Weiterleitung beginnt nicht mit genau einem Schrägstrich: " + location);
    }
  } finally { p.kill(); }
});
