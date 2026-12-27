// services-limits.test.mjs — eine Prüfung endet immer, und sie endet in ihrer Frist (zweite Runde nach der
// unabhängigen Prüfung vom 2026-12-27, Punkte A2 und A3). Gestellte Gegenstellen auf 127.0.0.1, kein Netz.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:net";
import { runCheck, guardTarget } from "../services.mjs";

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

// A3: die acht Sekunden galten erst ab der Verbindung. Der Zielschutz (die Namensauflösung) lief davor und ohne
// Frist: mit Namen, die langsam auflösen, endeten Prüfungen nach 20 bis 40 Sekunden, und der Stapel der Prüfuhr stand
// so lange. Jetzt gilt eine Frist für die ganze Prüfung; was der Zielschutz danach noch antwortet, verbindet nicht mehr.
test("prüfung: die frist gilt für die ganze prüfung, auch für den zielschutz davor", async () => {
  let hits = 0;
  const srv = createServer((c) => { hits++; c.on("error", () => {}); c.end("HTTP/1.1 204 No Content\r\nConnection: close\r\n\r\n"); });
  const port = await listen(srv);
  try {
    // Ein Zielschutz, der nie antwortet (ein Name, dessen Auflösung hängt): jede Art endet mit der Frist.
    const never = () => new Promise(() => {});
    for (const svc of [{ kind: "url", target: "http://slow.example/" }, { kind: "mcp", target: "http://slow.example/mcp" }, { kind: "tcp", target: "slow.example:80" }, { kind: "tls", target: "slow.example" }]) {
      const t0 = Date.now(), out = await within(2500, runCheck(svc, { vet: never, timeout: 300 }));
      assert.notEqual(out, "pending", svc.kind + ": die Prüfung endet nicht mit ihrer Frist");
      assert.deepEqual([out.state, out.status], ["off", "no answer within 8 s"], svc.kind);
      assert.ok(Date.now() - t0 < 1500, svc.kind + ": die Prüfung dauerte " + (Date.now() - t0) + " ms bei einer Frist von 300 ms");
    }
    // Antwortet der Zielschutz erst nach der Frist, wird danach auch nicht mehr verbunden.
    const late = () => new Promise(r => setTimeout(r, 500, { addresses: [{ address: "127.0.0.1", family: 4 }] }));
    for (const svc of [{ kind: "url", target: `http://late.example:${port}/` }, { kind: "mcp", target: `http://late.example:${port}/` }, { kind: "tcp", target: `late.example:${port}` }, { kind: "tls", target: `late.example:${port}` }]) {
      const out = await within(2500, runCheck(svc, { vet: late, timeout: 300 }));
      assert.deepEqual([out.state, out.status], ["off", "no answer within 8 s"], svc.kind);
    }
    await new Promise(r => setTimeout(r, 500));                          // jetzt hat auch der späte Zielschutz geantwortet
    assert.equal(hits, 0, "nach der Frist wurde noch verbunden");
    // Beim Anlegen eines Eintrags wartet die Anfrage ebenso nicht länger als die Frist auf einen Namen.
    const t0 = Date.now();
    assert.equal(await within(2500, guardTarget("slow.example", false, { resolve: never, timeout: 300 })), "the name does not resolve in time");
    assert.ok(Date.now() - t0 < 1500);
    assert.equal(await guardTarget("public.example", false, { resolve: async () => [{ address: "93.184.216.34", family: 4 }] }), null);
  } finally { srv.close(); }
});
