// services-limits.test.mjs — eine Prüfung endet immer, und sie endet in ihrer Frist (zweite Runde nach der
// unabhängigen Prüfung vom 2026-12-27, Punkte A2 und A3). Gestellte Gegenstellen auf 127.0.0.1, kein Netz.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:net";
import { lookup } from "node:dns/promises";
import { runCheck, guardTarget, vetTarget, resolveOutside, defaultResolver } from "../services.mjs";
import { dnsStandIn } from "./dns-stand-in.mjs";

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

// Zu A3: die Frist beendet die Prüfung, aber ein langsamer Name hielt weiter einen der vier Threads fest, die sich
// der ganze Prozess teilt (getaddrinfo lässt sich nicht abbrechen): vier solche Namen, und jede andere Prüfung mit
// Namen wurde «no answer within 8 s», Dateien warteten mit. Namen fremder Konten löst darum ein eigener Resolver auf,
// der die Nameserver direkt fragt, ohne diese Threads, und der mit der Frist abgebrochen wird.
test("zielschutz: namen fremder konten löst ein eigener resolver auf, und die frist bricht ihn ab", async () => {
  const dns = await dnsStandIn((name) => name === "public.test" ? ["93.184.216.34"] : name === "inside.test" ? ["93.184.216.34", "10.0.0.7"] : name.startsWith("stall") ? "stall" : undefined);
  const via = (n, o) => resolveOutside(n, { ...o, servers: [dns.server] });
  try {
    assert.deepEqual(await vetTarget("public.test", false, via), { addresses: [{ address: "93.184.216.34", family: 4 }] });
    assert.deepEqual(await vetTarget("inside.test", false, via), { error: "the name points into a private network" });
    assert.deepEqual(await vetTarget("nobody.test", false, via), { error: "name does not resolve" });
    // Ein Name, den kein Nameserver beantwortet: die Frist bricht die Frage ab, sie läuft nicht im Hintergrund weiter.
    const stop = new AbortController(), t0 = Date.now(); setTimeout(() => stop.abort(), 300);
    assert.deepEqual(await within(2500, vetTarget("stall.test", false, via, stop.signal)), { error: "name does not resolve" });
    assert.ok(Date.now() - t0 < 1500, "die Frage lief nach der Frist weiter: " + (Date.now() - t0) + " ms");
    // Acht solche Namen zugleich halten den Systemresolver nicht auf, den der Eigentümer und der Rest des Prozesses brauchen.
    const many = Array.from({ length: 8 }, (_, i) => runCheck({ kind: "tcp", target: `stall${i}.test:9` }, { timeout: 600, vet: (h, o, s) => vetTarget(h, o, via, s) }));
    const t1 = Date.now(), own = await within(2500, lookup("localhost"));
    assert.notEqual(own, "pending"); assert.ok(Date.now() - t1 < 300, "der Systemresolver wartete " + (Date.now() - t1) + " ms");
    for (const out of await Promise.all(many)) assert.deepEqual([out.state, out.status], ["off", "no answer within 8 s"]);
    // Ohne eigene Angabe gehen Namen fremder Konten an diesen Resolver, die des Eigentümers an den des Systems.
    assert.equal(defaultResolver(false), resolveOutside); assert.equal(defaultResolver(true), lookup);
  } finally { await dns.close(); }
});
