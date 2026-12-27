// request-target.test.mjs — ein Anfrageziel, das sich nicht lesen lässt, ist eine schlechte Anfrage und kein
// Grund, den Dienst zu beenden (Audit 2026-12-27, Fund 7). Vorher stand new URL(req.url) vor dem try: «GET //[»
// warf dort, und die unbehandelte Ablehnung beendete den Prozess. Echter server.mjs, rohe Anfragezeilen über
// node:net, weil fetch solche Ziele gar nicht erst abschickt.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { connect } from "node:net";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { readTarget } from "../target.mjs";

import { freePort } from "./api-stand-in.mjs";   // ein freier Port vom System, kein gewürfelter (vierte Runde)
const SERVER = join(dirname(fileURLToPath(import.meta.url)), "..", "server.mjs");

async function up(dir, port) {
  const child = spawn(process.execPath, [SERVER], { stdio: "ignore", env: { ...process.env, HOME: dir, PORT: String(port),
    DB_PATH: join(dir, "hub.sqlite"), LOG: join(dir, "api.log"), MAIL_SEND: "/bin/true" } });
  for (let i = 0; i < 600; i++) {
    try { await fetch(`http://127.0.0.1:${port}/api/healthz`); return child; } catch { await new Promise(r => setTimeout(r, 50)); }
  }
  child.kill(); throw new Error("server did not start");
}
// Eine Anfragezeile wörtlich schicken; zurück kommt die Statuszeile, oder "" wenn die Verbindung ohne Antwort endet.
function raw(port, target) {
  return new Promise((resolve) => {
    let buf = "";
    const s = connect(port, "127.0.0.1", () => s.write(`GET ${target} HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n`));
    s.on("data", d => { buf += d; });
    s.on("error", () => resolve(buf.split("\r\n")[0]));
    s.on("close", () => resolve(buf.split("\r\n")[0]));
  });
}

test("anfrageziel: «//[» und verwandte bekommen 400, und der dienst läuft weiter", async () => {
  const dir = mkdtempSync(join(tmpdir(), "entrosana-target-"));
  const port = await freePort();
  const child = await up(dir, port);
  try {
    // Unlesbar («//[», «//», Port ausser Bereich) oder als fremder Rechner lesbar («//x/api/healthz» wäre der Pfad /api/healthz).
    for (const target of ["//[", "//", "//x:99999/", "/\\[", "//x/api/healthz", "/\\x/api/healthz", "http://[/"]) {
      assert.match(await raw(port, target), /^HTTP\/1\.1 400 /, target);
    }
    assert.match(await raw(port, "/api/healthz"), /^HTTP\/1\.1 200 /);           // die Pfadform geht wie immer
    assert.match(await raw(port, "/api/healthz?x=//["), /^HTTP\/1\.1 200 /);     // in der Abfrage stört «//» niemanden
    assert.equal(child.exitCode, null, "der Dienst hat sich beendet");
    assert.equal((await fetch(`http://127.0.0.1:${port}/api/healthz`)).status, 200);
  } finally { child.kill(); await new Promise(r => setTimeout(r, 150)); rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); }
});

// Zweite Runde (A6): new URL() streicht Tabulator und Zeilenenden, bevor es liest. «/<Tab>/x/api/me» bestand die
// Prüfung auf die Pfadform (es beginnt mit genau einem «/») und wurde dann als «//x/api/me» gelesen: Rechner x, Pfad
// /api/me. Heute weist schon Nodes HTTP-Leser ein solches Ziel ab; die Prüfung des Dienstes verlässt sich nicht mehr darauf.
test("anfrageziel: gelesen wird nur die pfadform, ohne tabulator und zeilenende", () => {
  for (const t of ["/\t/x/api/me", "/\t\t//x/api/healthz", "/api/hea\tlthz", "/\n/x/api/me", "/\r/x", "//[", "//x/api/me", "/\\x/api/me", "http://x/api/me", "*", "", null, undefined]) {
    assert.equal(readTarget(t), null, JSON.stringify(t));
  }
  const u = readTarget("/api/contributions/7?status=open&x=//[");
  assert.equal(u.pathname, "/api/contributions/7"); assert.equal(u.searchParams.get("status"), "open"); assert.equal(u.host, "x");
  assert.equal(readTarget("/").pathname, "/");
});
