// services-limits.test.mjs — eine Prüfung endet immer, und sie endet in ihrer Frist (zweite Runde nach der
// unabhängigen Prüfung vom 2026-12-27, Punkte A2 und A3). Gestellte Gegenstellen auf 127.0.0.1, kein Netz.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:net";
import { runCheck } from "../services.mjs";

const listen = (srv) => new Promise(r => srv.listen(0, "127.0.0.1", () => r(srv.address().port)));
// Das Ergebnis einer Prüfung, oder «pending», wenn sie nach ms noch läuft (damit ein Test nicht hängt, wenn sie nie endet).
const within = (ms, p) => { let t; return Promise.race([p, new Promise(r => { t = setTimeout(r, ms, "pending"); })]).finally(() => clearTimeout(t)); };

// A2: auf «101 Switching Protocols» gibt Node weder eine Antwort noch einen Fehler heraus, es schliesst nur die
// Verbindung. Die Prüfung wartete darauf für immer: «check now» blieb ohne Antwort, und drei solche Ziele hielten
// den Stapel der Prüfuhr für alle anderen Einträge auf.
test("prüfung: eine antwort «101 Switching Protocols» beendet die prüfung", async () => {
  const srv = createServer((c) => { c.on("error", () => {}); c.once("data", () => c.write("HTTP/1.1 101 Switching Protocols\r\nUpgrade: foo\r\nConnection: Upgrade\r\n\r\n")); });
  const port = await listen(srv);
  try {
    for (const kind of ["url", "mcp"]) {
      const out = await within(3000, runCheck({ kind, target: `http://127.0.0.1:${port}/` }, { owner: true }));
      assert.notEqual(out, "pending", kind + ": die Prüfung endet nicht");
      assert.equal(out.state, "off", kind); assert.match(out.status, /^unreachable: closed without an answer$/, kind);
    }
  } finally { srv.close(); }
});
