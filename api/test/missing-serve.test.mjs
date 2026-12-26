// missing-serve.test.mjs — unbekannte Adresse (2026-12-26). serve.mjs liefert für sie die Arbeitsfläche mit 404; seither
// sagt die Seite es auch: der Hinweis aus index.html (data-missing) verliert nur dort sein hidden. Auf /workspace selbst
// bleibt er verborgen, und die Länge im Kopf passt zum veränderten Rumpf.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const freePort = () => new Promise((ok) => { const s = createServer().listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => ok(p)); }); });
async function start() {
  const port = await freePort();
  const p = spawn(process.execPath, [join(ROOT, "serve.mjs")], { env: Object.assign({}, process.env, { PORT: String(port), HOST: "127.0.0.1", I18N_ENABLED: "" }), stdio: ["ignore", "pipe", "pipe"] });
  return new Promise((ok, bad) => {
    let out = "";
    p.stdout.on("data", (d) => { out += d; if (/serving/.test(out)) ok({ p, base: `http://127.0.0.1:${port}` }); });
    p.on("exit", (c) => bad(new Error("serve.mjs exited " + c + " " + out)));
    setTimeout(() => bad(new Error("serve.mjs did not start: " + out)), 8000);
  });
}

test("serve: unbekannte adresse — 404 und die seite sagt es; auf /workspace bleibt der hinweis verborgen", async () => {
  const { p, base } = await start();
  try {
    const hidden = /<p class="missing" data-missing hidden /, shown = /<p class="missing" data-missing role="status"/;
    let r = await fetch(base + "/gibt-es-nicht"), h = await r.text();
    assert.equal(r.status, 404);
    assert.match(h, shown); assert.ok(!hidden.test(h));
    assert.match(h, /There is no page at this address/);
    assert.equal(Number(r.headers.get("content-length")), Buffer.byteLength(h));
    r = await fetch(base + "/workspace"); h = await r.text();
    assert.equal(r.status, 200);
    assert.match(h, hidden); assert.ok(!shown.test(h));
    r = await fetch(base + "/start"); h = await r.text();
    assert.equal(r.status, 200); assert.ok(!/data-missing/.test(h));
  } finally { p.kill(); }
});
