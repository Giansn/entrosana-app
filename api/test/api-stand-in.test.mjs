// api-stand-in.test.mjs — der Helfer, der den Dienst für einen Test startet (2026-12-27, vierte Runde).
//   Sechzehn Testdateien würfelten ihren Port zwischen 40000 und 59999, im Bereich, aus dem das System die Ports
//   ausgehender Verbindungen nimmt. War der gewürfelte Port vergeben, endete der Dienst beim Start, und der Test wartete
//   vergeblich oder sprach mit einem fremden Prozess (gesehen, als zwei Testläufe zugleich auf der Maschine liefen:
//   drei Läufe von http.test.mjs und link-purpose.test.mjs scheiterten, ihr Dienst hatte keine einzige Anfrage gesehen).
import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:net";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { up, freePort, waitFor, quiet, ended } from "./api-stand-in.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));

test("ist der port vergeben, wenn der dienst startet, nimmt der helfer einen neuen", async () => {
  // Ein fremder Prozess lauscht schon auf dem Port, den der erste Versuch bekommt.
  const open = new Set(), other = createServer((c) => { open.add(c); c.on("close", () => open.delete(c)); c.on("error", () => {}); c.end("fremd\n"); });
  await new Promise((r) => other.listen(0, "127.0.0.1", r));
  const taken = other.address().port, asked = [];
  const s = await up({ port: async (attempt) => { const p = attempt === 1 ? taken : await freePort(); asked.push(p); return p; } });
  try {
    assert.equal(asked.length, 2); assert.equal(asked[0], taken); assert.notEqual(s.port, taken);
    assert.equal((await s.call("GET", "/api/healthz")).s, 200); assert.ok(s.alive());
  } finally { await s.down(); s.clean(); for (const c of open) c.destroy(); other.close(); }
});

test("scheitert der start aus einem anderen grund, sagt der helfer es und lässt nichts zurück", async () => {
  // In einem eigenen Ordner gezählt: im gemeinsamen /tmp legen andere Testdateien zur selben Zeit Ordner an und räumen sie weg.
  const own = mkdtempSync(join(tmpdir(), "entrosana-leer-")), was = process.env.TMPDIR;
  try {
    process.env.TMPDIR = own;
    await assert.rejects(up({ env: { PORT: "kein-port" } }), /der Dienst endete beim Start \(1\)/);        // der Dienst kann nicht lauschen
    assert.deepEqual(readdirSync(own), []);
    const s = await up(); try { assert.equal(readdirSync(own).filter((f) => f.startsWith("entrosana-api-")).length, 1); } finally { await s.down(); s.clean(); }   // die Zählung sieht, was der Helfer anlegt
  } finally { if (was === undefined) delete process.env.TMPDIR; else process.env.TMPDIR = was; rmSync(own, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); }
});

test("keine testdatei würfelt ihren port, und warten heisst: mit einer frist auf das, was erwartet wird", async () => {
  for (const f of readdirSync(HERE).filter((f) => f.endsWith(".mjs"))) {
    const src = readFileSync(join(HERE, f), "utf8");
    if (f !== "api-stand-in.test.mjs") assert.ok(!/Math\.random\(\)\s*\*\s*\d{4,}/.test(src), f + " würfelt einen Port");
  }
  // waitFor nennt, worauf es gewartet hat; ended und quiet kommen zurück, auch wenn nichts mehr läuft.
  await assert.rejects(waitFor(() => false, "etwas, das nie kommt", 60), /nach 60 ms nicht eingetreten: etwas, das nie kommt/);
  assert.equal(await waitFor(() => 7, "sofort"), 7);
  await ended({ exitCode: 0, signalCode: null, once() {} });
  await quiet("http://127.0.0.1:9", "/kein/solcher/ordner-" + process.pid);
});
