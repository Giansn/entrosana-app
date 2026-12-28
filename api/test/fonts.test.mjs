// Schriften, die die Seiten laden: auf allen drei Namen ausgeliefert, und der Lizenztext liegt daneben. Die SIL Open Font
// License verlangt in Bedingung 2, dass jede Kopie den Urheber und die Lizenz bei sich hat. Bis 2026-12-28 antwortete der
// Seitenserver auf die Textdatei mit 404, und in den Schriftdateien steht nur ein Verweis auf die Lizenz.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const css = readFileSync(join(ROOT, "assets/app.css"), "utf8");
const faces = [...css.matchAll(/@font-face\s*\{([^}]*)\}/g)].map((m) => ({
  family: (m[1].match(/font-family:\s*"([^"]+)"/) || [])[1], files: [...m[1].matchAll(/url\(([^)]+)\)/g)].map((u) => u[1]),
}));

test("jede schrift kommt auf allen drei namen an, und ihr lizenztext auch", async () => {
  assert.ok(faces.length && faces.every((f) => f.family && f.files.length), "keine Schrift in app.css gefunden");
  const probe = createServer(); const port = await new Promise((r) => probe.listen(0, "127.0.0.1", () => r(probe.address().port))); await new Promise((r) => probe.close(r));
  const child = spawn(process.execPath, [join(ROOT, "serve.mjs")], { env: { ...process.env, PORT: String(port), HOST: "127.0.0.1" }, stdio: ["ignore", "pipe", "pipe"] });
  try {
    await new Promise((ok, bad) => {
      let out = ""; const late = setTimeout(() => bad(new Error("serve.mjs did not start")), 30000);
      child.stdout.on("data", (d) => { out += d; if (/serving/.test(out)) { clearTimeout(late); ok(); } });
      child.on("exit", (c) => { clearTimeout(late); bad(new Error("serve.mjs exited " + c)); });
    });
    for (const host of ["entrosana.app", "docs.entrosana.app", "atrium.entrosana.com"]) {
      const get = async (path) => { const r = await fetch(`http://127.0.0.1:${port}${path}`, { headers: { "X-Forwarded-Host": host, "X-Forwarded-Proto": "https" }, redirect: "manual" }); return { status: r.status, type: r.headers.get("content-type"), body: Buffer.from(await r.arrayBuffer()) }; };
      for (const face of faces) {
        for (const file of face.files) {
          const r = await get(file); assert.equal(r.status, 200, host + file); assert.equal(r.type, "font/woff2", host + file);
          assert.ok(r.body.equals(readFileSync(join(ROOT, file))), host + file + ": nicht die Datei aus dem Repo");
        }
        const path = `/assets/fonts/${face.family}-OFL.txt`, r = await get(path), text = r.body.toString("utf8");
        assert.equal(r.status, 200, host + path); assert.match(r.type, /^text\/plain; charset=utf-8$/, host + path);
        assert.match(text, /^Copyright .*Inconsolata/, host + path); assert.match(text, /SIL OPEN FONT LICENSE Version 1\.1/, host + path); assert.match(text, /PERMISSION & CONDITIONS/, host + path);
      }
    }
  } finally { child.kill(); }
});

test("wer das stilblatt liest, findet den lizenztext", () => {
  for (const f of new Set(faces.map((x) => x.family))) assert.ok(css.includes(`/assets/fonts/${f}-OFL.txt`), f);
});
