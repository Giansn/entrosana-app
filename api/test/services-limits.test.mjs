// services-limits.test.mjs — eine Prüfung endet immer, und sie endet in ihrer Frist (zweite Runde nach der
// unabhängigen Prüfung vom 2026-12-27, Punkte A2 bis A4). Gestellte Gegenstellen auf 127.0.0.1, kein Netz.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:net";
import { lookup } from "node:dns/promises";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { runCheck, guardTarget, vetTarget, resolveOutside, defaultResolver, gate } from "../services.mjs";
import * as svc from "../services.mjs";
import { dnsStandIn } from "./dns-stand-in.mjs";
import { program } from "./own-process.mjs";
import { api } from "./services-api.mjs";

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

// Dritte Runde (S6): dieser Resolver wartete, bis A und AAAA beide beantwortet oder aufgegeben waren, und aufgegeben
// wurde nach rund sieben Sekunden. Ein Name, dessen AAAA-Frage niemand beantwortet, liess sich so gar nicht prüfen:
// das Anlegen dauerte 14 bis 15 Sekunden und endete «no answer within 8 s», und ein ehrlicher Dienst stand als «off»
// da. Jetzt gilt die Antwort der einen Familie, wenn die andere anderthalb Sekunden später noch fehlt, und ein Name,
// den gar niemand beantwortet, ist nach rund drei Sekunden abgewiesen.
test("zielschutz: ein name, dessen AAAA-frage niemand beantwortet, lässt sich prüfen, und zwar bald", async () => {
  const V4 = "93.184.216.34", V6 = "2606:2800:220:1:248:1893:25c8:1946";
  const dns = await dnsStandIn((name, family) => name.startsWith("nur4") ? (family === 4 ? [V4] : "stall") : name.startsWith("nur6") ? (family === 6 ? [V6] : "stall")
    : name.startsWith("stumm") ? "stall" : name.startsWith("beide") ? [family === 4 ? V4 : V6] : undefined);
  const via = (n, o) => resolveOutside(n, { ...o, servers: [dns.server] });
  const timed = async (p) => { const t0 = Date.now(), out = await within(6500, p); return { out, ms: Date.now() - t0 }; };
  try {
    // Alle zugleich, wie sie im Dienst auch nebeneinander laufen; jede Frage wird für sich gemessen.
    const [only4, only6, both, create, silent] = await Promise.all([
      timed(vetTarget("nur4.test", false, via)), timed(vetTarget("nur6.test", false, via)), timed(vetTarget("beide.test", false, via)),
      timed(guardTarget("nur4-neu.test", false, { resolve: via })),          // beim Anlegen, mit der Frist des Dienstes (acht Sekunden)
      timed(guardTarget("stumm.test", false, { resolve: via })) ]);
    // A sofort, AAAA nie (und umgekehrt): die eine Antwort gilt, rund anderthalb Sekunden nachdem sie da ist.
    assert.deepEqual(only4.out, { addresses: [{ address: V4, family: 4 }] });
    assert.deepEqual(only6.out, { addresses: [{ address: V6, family: 6 }] });
    for (const [what, r] of [["A ohne AAAA", only4], ["AAAA ohne A", only6]]) assert.ok(r.ms >= 1300 && r.ms < 2800, `${what}: die Antwort galt nach ${r.ms} ms`);
    // Antworten beide, wird auf nichts gewartet.
    assert.deepEqual(both.out, { addresses: [{ address: V4, family: 4 }, { address: V6, family: 6 }] }); assert.ok(both.ms < 600, `beide Familien: ${both.ms} ms`);
    // Ein neuer Eintrag mit einem solchen Namen wird angenommen, lange vor der Frist; einer, den niemand beantwortet,
    // ist nach rund drei Sekunden abgewiesen, nicht erst mit der Frist.
    assert.equal(create.out, null); assert.ok(create.ms < 2800, `das Anlegen wartete ${create.ms} ms auf den Namen`);
    assert.equal(silent.out, "name does not resolve"); assert.ok(silent.ms < 5000, `ein Name ohne jede Antwort hielt das Anlegen ${silent.ms} ms auf`);
  } finally { await dns.close(); }
});

// Dritte Runde (S8): SVC_DNS ging ungeprüft an den Resolver. «adresse:0» beendete den ganzen Prozess bei der ersten
// Namensprüfung (eine Zusicherung in Nodes cares_wrap, SIGABRT), und ein einziger Schreibfehler neben einem guten
// Eintrag machte jede Namensprüfung zu «name does not resolve». Jetzt wird die Angabe beim Start geprüft: was nicht
// brauchbar ist, wird übergangen und in einer Zeile auf stderr genannt.
test("zielschutz: SVC_DNS wird beim start geprüft, unbrauchbares übergangen und genannt, und der dienst endet nie daran", async () => {
  const dns = await dnsStandIn((name, family) => family === 4 ? ["93.184.216.34"] : []);
  const MODULE = pathToFileURL(join(dirname(fileURLToPath(import.meta.url)), "..", "services.mjs")).href;
  // Der Dienst mit dieser Einstellung: eine Namensprüfung für ein fremdes Konto, wie beim Anlegen eines Eintrags.
  const start = (value) => program(`const s = await import(${JSON.stringify(MODULE)}); console.log(JSON.stringify(await s.guardTarget("oeffentlich.test", false)));`, { SVC_DNS: value });
  try {
    for (const value of ["127.0.0.1:0," + dns.server, dns.server + ",127.0.0.1:0", "unsinn," + dns.server]) {
      const r = await start(value), what = value.replace(dns.server, "<gut>");
      assert.deepEqual([r.code, r.signal, r.out], [0, null, "null"], `SVC_DNS=${what}: der Prozess endete mit ${r.signal || r.code}, die Namensprüfung sagte ${r.out || "nichts"}`);
      assert.match(r.err, /^SVC_DNS: "(127\.0\.0\.1:0|unsinn)" ignored \(an entry is an address, optionally with a port from 1 to 65535\); name servers for checks: 127\.0\.0\.1:\d+$/, what);
    }
    const fine = await start(dns.server); assert.deepEqual([fine.code, fine.out, fine.err], [0, "null", ""]);     // eine brauchbare Angabe: keine Zeile
  } finally { await dns.close(); }
  // Die Regel für sich: eine Adresse, wahlweise mit Port von 1 bis 65535; alles andere fällt heraus, in einer Zeile.
  const lines = [], rule = (value) => svc.dnsServers(value, (line) => lines.push(line));
  assert.deepEqual(rule("192.0.2.53, 192.0.2.54:5353 ,[2001:db8::53]:53,2001:db8::54,[2001:db8::55]"), ["192.0.2.53:53", "192.0.2.54:5353", "[2001:db8::53]:53", "[2001:db8::54]:53", "[2001:db8::55]:53"]);
  assert.deepEqual([rule(""), rule(undefined), rule(" , "), lines], [[], [], [], []]);
  for (const bad of ["192.0.2.53:0", "192.0.2.53:65536", "192.0.2.53:99999", "192.0.2.53:-1", "192.0.2.53:1e3", "192.0.2.53:", "192.0.2.53:53:53", "[2001:db8::53]:0", ":53", "256.1.1.1", "localhost", "ns.example.org:53", "192.0.2.53;rm"]) {
    lines.length = 0; assert.deepEqual(rule(bad), [], bad); assert.equal(lines.length, 1, bad); assert.match(lines[0], /; name servers for checks: the system's$/);
  }
  lines.length = 0; assert.deepEqual(rule("a,192.0.2.53,b,c"), ["192.0.2.53:53"]); assert.deepEqual(lines, ['SVC_DNS: "a", "b", "c" ignored (an entry is an address, optionally with a port from 1 to 65535); name servers for checks: 192.0.2.53:53']);
});

// A4: nichts begrenzte, wie viele Prüfungen zugleich laufen; das Anlegen hatte keine Stundengrenze, und die Zahl der
// Einträge wurde vor einem await gelesen, sodass parallele Anfragen zusammen an der Grenze vorbeikamen.
test("schleuse: sechs zugleich; wer nicht warten will, bekommt nein, wer wartet, kommt nach", async () => {
  const g = gate(6);
  for (let i = 0; i < 6; i++) assert.equal(await g.enter(), true);
  assert.equal(await g.enter(), false); assert.equal(g.running, 6);                    // «check now»: nein, sofort
  let got = false; const waiting = g.enter(true).then(() => { got = true; });          // die Prüfuhr wartet
  await new Promise(r => setTimeout(r, 30)); assert.equal(got, false);
  g.leave(); await waiting; assert.equal(got, true); assert.equal(g.running, 6);        // der frei gewordene Platz geht an sie
  for (let i = 0; i < 6; i++) g.leave();
  assert.equal(g.running, 0); assert.equal(await g.enter(), true);
});

test("dienst: höchstens sechs prüfungen zugleich, eine stundengrenze für neue einträge, und die zahl der einträge hält auch bei parallelen anfragen", async () => {
  // Eine Gegenstelle, die jede Verbindung offen hält, bis der Test sie loslässt.
  const held = []; const hold = createServer((c) => { c.on("error", () => {}); held.push(c); });
  // Alles, was hier lauscht, wird im finally geschlossen, auch wenn schon der Aufbau scheitert: sonst hielte ein
  // offener Port den Prozess dieser Datei am Leben, und der ganze Lauf bliebe stehen statt zu scheitern.
  let dns = null, s = null;
  try {
  const holdPort = await listen(hold);
  // Ein Nameserver, der langsam antwortet (so liegt im Anlegen ein echtes Warten) und jeden Namen beim ersten Mal
  // öffentlich nennt, danach privat: der Zielschutz beim Anlegen lässt ihn durch, jede spätere Prüfung weist ihn ab,
  // und nichts verlässt die Maschine.
  dns = await dnsStandIn((name, family, n) => family === 6 ? [] : n === 1 ? ["93.184.216.34"] : ["10.0.0.7"], { delay: 120 });
  // SVC_OUTBOUND=all (dritte Runde, S11): das gewöhnliche Konto dieses Tests legt Prüfungen an, die vom Server aus
  // verbinden; ohne die Angabe stünden sie nur dem Team offen, und die Grenzen hier blieben für solche Konten ungeprüft.
  s = await api({ env: { SVC_DNS: dns.server, SVC_OUTBOUND: "all" }, prepare: ({ account, service }) => {
    const owner = account("eigentum@example.org", "owner"), user = account("nutzerin@example.org");
    const mine = Array.from({ length: 7 }, (_, i) => service(owner, "url", `http://127.0.0.1:${holdPort}/h${i}`));
    for (let i = 0; i < 28; i++) service(user, "tcp", "192.0.2.1:9");                 // 28 von 30 Einträgen sind schon da
    return { owner, user, mine };
  } });
    // Sieben «check now» zugleich: sechs laufen (und hängen an der Gegenstelle), das siebte bekommt 429.
    const answers = []; const checks = s.mine.map((id) => s.call(s.owner, "POST", `/api/me/services/${id}/check`).then((r) => { answers.push(r.s); return r; }));
    for (let i = 0; held.length < 6 && i < 100; i++) await new Promise(r => setTimeout(r, 30));
    await new Promise(r => setTimeout(r, 300));
    assert.equal(held.length, 6, "an der Gegenstelle hängen " + held.length + " Prüfungen");
    assert.deepEqual(answers, [429]);
    // Ein neuer Eintrag wird trotzdem angelegt; seine erste Prüfung übernimmt die Prüfuhr.
    let r = await s.call(s.owner, "POST", "/api/me/services", { name: "später", check: `url:http://127.0.0.1:${holdPort}/neu` });
    assert.equal(r.s, 200); assert.deepEqual([r.j.item.state, r.j.item.status], ["wait", "not checked yet"]); assert.equal(held.length, 6);
    // Sechs parallele neue Einträge bei 28 von 30: genau zwei kommen durch.
    const made = await Promise.all(Array.from({ length: 6 }, (_, i) => s.call(s.user, "POST", "/api/me/services", { name: "neu " + i, check: `tcp:svc${i}.test:80` })));
    assert.deepEqual(made.map(x => x.s).sort(), [200, 200, 409, 409, 409, 409]);
    assert.equal(s.rows("SELECT COUNT(*) n FROM services WHERE actor_id = ?", s.user.id)[0].n, 30);
    // Die Stundengrenze zählt jeden Versuch: nach dreissig ist für diese Stunde Schluss, auch wenn wieder Platz wäre.
    for (let i = 0; i < 24; i++) assert.equal((await s.call(s.user, "POST", "/api/me/services", { name: "unsinn", check: "nichts" })).s, 400);
    const one = s.rows("SELECT id FROM services WHERE actor_id = ? LIMIT 1", s.user.id)[0].id;
    assert.equal((await s.call(s.user, "DELETE", `/api/me/services/${one}`)).s, 200);
    r = await s.call(s.user, "POST", "/api/me/services", { name: "noch einer", check: "webhook:" });
    assert.equal(r.s, 429); assert.match(r.j.error, /too many new services this hour/);
    // Loslassen: die sechs hängenden Prüfungen enden.
    for (const c of held) c.end("HTTP/1.1 204 No Content\r\nConnection: close\r\n\r\n");
    assert.deepEqual((await Promise.all(checks)).map(x => x.s).sort(), [200, 200, 200, 200, 200, 200, 429]);
  } finally { for (const c of held) c.destroy(); hold.close(); if (s) await s.stop(); if (dns) await dns.close(); }
});

// Dritte Runde (S9): wer einen Eintrag löschte, während dessen «check now» lief, bekam auf die Prüfung 500: der Dienst
// wollte den Eintrag nach der Prüfung noch einmal zeigen, und den gab es nicht mehr. Dasselbe beim Anlegen, wenn der
// neue Eintrag während seiner ersten Prüfung gelöscht wird. Jetzt 404, wie für jeden Eintrag, den es nicht gibt.
test("dienst: ein eintrag, der während seiner prüfung gelöscht wird, ist danach nicht gefunden, kein fehler des dienstes", async () => {
  const held = [], hold = createServer((c) => { c.on("error", () => {}); held.push(c); });
  const release = () => { for (const c of held.splice(0)) c.end("HTTP/1.1 204 No Content\r\nConnection: close\r\n\r\n"); };
  const until = async (what) => { for (let i = 0; i < 100 && !what(); i++) await new Promise(r => setTimeout(r, 30)); };
  let s = null;
  try {
    const holdPort = await listen(hold);
    s = await api({ prepare: ({ account, service }) => { const owner = account("eigentum@example.org", "owner"); return { owner, id: service(owner, "url", `http://127.0.0.1:${holdPort}/alt`) }; } });
    // «check now» läuft und hängt an der Gegenstelle; der Eintrag wird gelöscht; die Prüfung endet.
    const check = s.call(s.owner, "POST", `/api/me/services/${s.id}/check`);
    await until(() => held.length === 1); assert.equal(held.length, 1);
    assert.equal((await s.call(s.owner, "DELETE", `/api/me/services/${s.id}`)).s, 200);
    release();
    assert.deepEqual(await check, { s: 404, j: { error: "service not found" } });
    // Ein neuer Eintrag, während seiner ersten Prüfung gelöscht.
    const made = s.call(s.owner, "POST", "/api/me/services", { name: "kurz", check: `url:http://127.0.0.1:${holdPort}/neu` });
    await until(() => held.length === 1); assert.equal(held.length, 1);
    const fresh = s.rows("SELECT id FROM services WHERE actor_id = ?", s.owner.id); assert.equal(fresh.length, 1);
    assert.equal((await s.call(s.owner, "DELETE", `/api/me/services/${fresh[0].id}`)).s, 200);
    release();
    assert.deepEqual(await made, { s: 404, j: { error: "service not found" } });
    assert.doesNotMatch(s.log(), /"ev":"error"/, "der Dienst hat einen eigenen Fehler protokolliert");
  } finally { release(); hold.close(); if (s) await s.stop(); }
});

// Dritte Runde (S10): zwei Dinge fielen keinem Test auf. Erstens, wenn der Dienst einen Platz der Schleuse nach einer
// Prüfung nicht zurückgibt (die Schleuse selbst war geprüft, ihr Gebrauch im Dienst nicht). Zweitens, wenn die Prüfuhr
// nicht auf einen freien Platz wartet, sondern die fälligen Einträge einfach auslässt.
// Eine Gegenstelle, die jede Verbindung hält, bis der Test sie loslässt, und eine, die sofort mit 204 antwortet.
const holding = () => { const held = [], srv = createServer((c) => { c.on("error", () => {}); held.push(c); });
  return { srv, held, release: () => { for (const c of held.splice(0)) c.end("HTTP/1.1 204 No Content\r\nConnection: close\r\n\r\n"); } }; };
const answering = () => { const seen = [], srv = createServer((c) => { seen.push(Date.now()); c.on("error", () => {}); c.once("data", () => c.end("HTTP/1.1 204 No Content\r\nConnection: close\r\n\r\n")); }); return { srv, seen }; };
const until = async (what, ms = 3000) => { for (let i = 0; i < ms / 30 && !what(); i++) await new Promise(r => setTimeout(r, 30)); return what(); };

test("dienst: nach jeder prüfung ist ihr platz wieder frei, auch nach einer gescheiterten und nach einer, deren eintrag mittendrin gelöscht wurde", async () => {
  const h = holding(), a = answering(); let s = null;
  try {
    const [holdPort, okPort] = [await listen(h.srv), await listen(a.srv)];
    // Ein Port, an dem nichts lauscht. Vorher einer vom System, gleich wieder geschlossen: am 28.12.2026 bekam ihn ein anderer Vorgang, und die Prüfung
    // sagte acht Mal «port open». Ports unter 1024 vergibt das System nicht von selbst.
    const closedPort = 1;
    s = await api({ prepare: ({ account, service }) => { const owner = account("eigentum@example.org", "owner");
      return { owner, good: Array.from({ length: 8 }, (_, i) => service(owner, "url", `http://127.0.0.1:${okPort}/${i}`)), bad: Array.from({ length: 8 }, () => service(owner, "tcp", `127.0.0.1:${closedPort}`)),
        hang: Array.from({ length: 8 }, (_, i) => service(owner, "url", `http://127.0.0.1:${holdPort}/${i}`)) }; } });
    const now = (id) => s.call(s.owner, "POST", `/api/me/services/${id}/check`);
    // Acht Prüfungen nacheinander, die gelingen, und acht, die scheitern: gäbe der Dienst einen Platz nicht zurück, bekäme die siebte 429.
    const good = []; for (const id of s.good) { const r = await now(id); good.push(r.s + " " + (r.j.item ? r.j.item.state : r.j.error)); }
    assert.deepEqual(good, Array(8).fill("200 ok"));
    const bad = []; for (const id of s.bad) { const r = await now(id); bad.push(r.s + " " + (r.j.item ? r.j.item.state + " " + r.j.item.status : r.j.error)); }
    assert.deepEqual(bad, Array(8).fill("200 off closed: ECONNREFUSED"));
    // Eine, deren Eintrag gelöscht wird, während sie hängt.
    const gone = now(s.hang[7]); assert.ok(await until(() => h.held.length === 1));
    assert.equal((await s.call(s.owner, "DELETE", `/api/me/services/${s.hang[7]}`)).s, 200); h.release(); assert.equal((await gone).s, 404);
    // Danach sind es wieder genau sechs Plätze: von sieben zugleich hängen sechs an der Gegenstelle, die siebte bekommt 429.
    const answers = [], seven = s.hang.slice(0, 7).map((id) => now(id).then((r) => { answers.push(r.s); return r.s; }));
    assert.ok(await until(() => h.held.length === 6 && answers.length === 1), `an der Gegenstelle hängen ${h.held.length} Prüfungen, beantwortet sind ${JSON.stringify(answers)}`);
    await new Promise(r => setTimeout(r, 200)); assert.equal(h.held.length, 6); assert.deepEqual(answers, [429]);
    h.release(); assert.deepEqual((await Promise.all(seven)).sort(), [200, 200, 200, 200, 200, 200, 429]);
  } finally { h.release(); h.srv.close(); a.srv.close(); if (s) await s.stop(); }
});

// Die Prüfuhr läuft zum ersten Mal 20 Sekunden nach dem Start des Dienstes; so lange dauert dieser Test. Kurz davor
// belegt «check now» alle sechs Plätze mit Prüfungen, die an einer Gegenstelle hängen. Neun Einträge sind fällig.
// Dazu (S11): vierzig fällige Einträge eines gewöhnlichen Kontos. Ihm stehen Prüfungen vom Server aus nicht offen, die
// Prüfuhr lässt sie aus, und sie nehmen den Einträgen des Teams auch keinen der dreissig Plätze einer Runde. Ein
// zweiter Dienst läuft daneben mit SVC_OUTBOUND=all: dort prüft die Prüfuhr auch die Einträge des gewöhnlichen Kontos.
test("dienst: die prüfuhr wartet, bis ein platz frei ist, prüft dann alle fälligen einträge des teams und lässt die anderer konten aus", async () => {
  // Der Versuch gilt nur, wenn alle sechs Plätze belegt sind, bevor die Prüfuhr anläuft. War die Maschine dafür zu
  // langsam, sagt er nichts über den Dienst: dann noch einmal, höchstens dreimal.
  const late = [];
  for (let turn = 1; turn <= 3; turn++) { const ms = await watchClock(); if (ms === null) return; late.push(ms); }
  assert.fail("die Maschine war dreimal zu langsam: die Schleuse war erst " + late.join(", ") + " ms nach dem Start voll");
});
// Gibt null zurück, wenn der Versuch galt, sonst die Millisekunden, nach denen die Schleuse voll war.
async function watchClock() {
  const h = holding(), a = answering(); let s = null, open = null;
  try {
    const [holdPort, okPort] = [await listen(h.srv), await listen(a.srv)];
    const user = (account, service, n) => { const u = account("nutzerin@example.org"); return Array.from({ length: n }, () => service(u, "tcp", `127.0.0.1:${okPort}`, { checked: null })); };
    [s, open] = await Promise.all([
      // Die vierzig stehen vor den neun in der Tabelle: kämen sie in die Runde der Prüfuhr, füllten sie deren dreissig Plätze allein.
      api({ prepare: ({ account, service }) => { const others = user(account, service, 40), owner = account("eigentum@example.org", "owner");
        return { owner, others, hang: Array.from({ length: 6 }, (_, i) => service(owner, "url", `http://127.0.0.1:${holdPort}/${i}`)), due: Array.from({ length: 9 }, (_, i) => service(owner, "url", `http://127.0.0.1:${okPort}/${i}`, { checked: null })) }; } }),
      api({ env: { SVC_OUTBOUND: "all" }, prepare: ({ account, service }) => ({ others: user(account, service, 3) }) }) ]);
    const at = (ms) => new Promise(r => setTimeout(r, Math.max(0, s.started + ms - Date.now())));
    const checked = () => s.rows("SELECT COUNT(*) n FROM services WHERE last_state IS NOT NULL AND id IN (" + s.due.join(",") + ")")[0].n;
    await at(17000);
    const hanging = s.hang.map((id) => s.call(s.owner, "POST", `/api/me/services/${id}/check`));       // sie hängen bis zum Loslassen, höchstens acht Sekunden
    assert.ok(await until(() => h.held.length === 6), "die Schleuse wurde nicht voll: " + h.held.length);
    const full = Date.now() - s.started; if (full >= 19500) { h.release(); await Promise.all(hanging); return full; }
    await at(22000);                                                                                  // die Prüfuhr lief bei rund 20 Sekunden an
    assert.deepEqual([a.seen.length, checked()], [0, 0], "die Prüfuhr hat fällige Einträge geprüft, während alle sechs Plätze belegt waren");
    const released = Date.now(); h.release();
    assert.ok(await until(() => checked() === 9, 8000), `nach dem Freiwerden der Plätze sind ${checked()} von 9 fälligen Einträgen geprüft`);
    assert.ok(a.seen.every((t) => t >= released)); assert.equal(a.seen.length, 9);
    assert.deepEqual(s.rows("SELECT DISTINCT last_state FROM services WHERE id IN (" + s.due.join(",") + ")").map((r) => r.last_state), ["ok"]);
    assert.deepEqual((await Promise.all(hanging)).map((r) => r.s), Array(6).fill(200));
    // Die vierzig Einträge des gewöhnlichen Kontos hat die Prüfuhr nicht angefasst ...
    assert.deepEqual(s.rows("SELECT COUNT(*) n, COUNT(last_checked) checked, COUNT(last_state) states FROM services WHERE id IN (" + s.others.join(",") + ")").map((r) => [r.n, r.checked, r.states]), [[40, 0, 0]]);
    // ... und mit SVC_OUTBOUND=all hat sie sie geprüft: der Zielschutz weist 127.0.0.1 für ein fremdes Konto ab, verbunden wurde nie.
    assert.ok(await until(() => open.rows("SELECT COUNT(last_state) n FROM services")[0].n === 3, 4000));
    assert.deepEqual(open.rows("SELECT DISTINCT last_state, last_status FROM services").map((r) => [r.last_state, r.last_status]), [["off", "private address: only the owner may watch it from here"]]);
    return null;
  } finally { h.release(); h.srv.close(); a.srv.close(); if (s) await s.stop(); if (open) await open.stop(); }
}

// Zusatz der zweiten Runde: auch die Arbeit an einer Antwort ist begrenzt, nicht nur ihr Speicher. Jedes Stück und
// jede Zwischenantwort (1xx) geht einzeln durch Nodes HTTP-Leser. Eine Antwort in Ein-Byte-Stücken kostete je Prüfung
// rund eine Sekunde Rechenzeit, ein endloser Strom von «100 Continue» die ganze Frist von acht Sekunden, und so lange
// tut der Dienst wenig anderes. Gezählt werden darum die Stücke (16384) und die Zwischenantworten (8).
const mcpAnswer = '{"jsonrpc":"2.0","id":1,"result":{"serverInfo":{"name":"demo"},"tools":[]}}';
const inPieces = (n) => createServer((c) => { c.on("error", () => {}); let got = "";
  const head = (d) => { got += d.toString("latin1"); if (!got.includes("\r\n\r\n")) return; c.off("data", head);
    // n Stücke zu je einem Leerzeichen, dann die Antwort in einem Stück, dann das Ende
    c.end("HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nTransfer-Encoding: chunked\r\nConnection: close\r\n\r\n" + "1\r\n \r\n".repeat(n) + mcpAnswer.length.toString(16) + "\r\n" + mcpAnswer + "\r\n0\r\n\r\n"); };
  c.on("data", head); });
const withInterim = (n) => createServer((c) => { c.on("error", () => {}); c.once("data", () => c.end("HTTP/1.1 100 Continue\r\n\r\n".repeat(n) + "HTTP/1.1 204 No Content\r\nConnection: close\r\n\r\n")); });
// Zwischenantworten ohne Ende, so schnell die Prüfung liest.
const endlessInterim = () => createServer((c) => { c.on("error", () => {}); const piece = Buffer.from("HTTP/1.1 100 Continue\r\n\r\n".repeat(2000));
  c.once("data", () => { const pump = () => { while (!c.destroyed) { if (!c.write(piece)) return c.once("drain", pump); } }; pump(); }); });

test("prüfung: stücke und zwischenantworten sind gezählt; was darüber hinausgeht, wird nicht mehr gelesen", async () => {
  const few = inPieces(2000), many = inPieces(20000), three = withInterim(3), endless = endlessInterim();
  const [pFew, pMany, pThree, pEndless] = [await listen(few), await listen(many), await listen(three), await listen(endless)];
  // Frist 1,5 s: ohne die Zählung endet die letzte Prüfung erst mit ihr («no answer within 8 s»), mit ihr sofort.
  const run = (kind, port) => within(4000, runCheck({ kind, target: `http://127.0.0.1:${port}/` }, { owner: true, timeout: 1500 }));
  try {
    assert.match((await run("mcp", pFew)).status, /^demo · /);                                   // kleinteilig, aber im Rahmen: gelesen
    assert.equal((await run("mcp", pMany)).status, "not an MCP endpoint (200)");                // nach 16384 Stücken ist Schluss
    assert.match((await run("url", pThree)).status, /^204 · /);                                  // ein paar Zwischenantworten sind normal
    for (const kind of ["url", "mcp"]) { const out = await run(kind, pEndless); assert.deepEqual([out.state, out.status], ["off", "unreachable: too many interim answers"], kind); }
  } finally { for (const s of [few, many, three, endless]) s.close(); }
});

// Dritte Runde (S4): die Zähler oben sehen den Rumpf und seine Stücke. Was davor und dazwischen auf der Leitung
// steht, liest Nodes HTTP-Leser, ohne dass ein Byte davon bei ihnen ankommt: Zeilenenden vor der Statuszeile (ein
// Prozessorkern die ganze Frist lang voll beschäftigt) und Erweiterungen an jedem Stück (256 MB für eine Antwort).
// Jetzt wird je Anfrage gezählt, was auf der Leitung ankommt.
// Zeilenenden ohne Ende, so schnell die Prüfung liest; sent zählt, was die Gegenstelle loswurde.
const endlessLineEnds = (sent) => createServer((c) => { c.on("error", () => {}); const piece = Buffer.from("\r\n".repeat(32768));
  c.once("data", () => { const pump = () => { while (!c.destroyed) { sent.n += piece.length; if (!c.write(piece)) return c.once("drain", pump); } }; pump(); }); });
// n Stücke zu je einem Byte, jedes mit einer Erweiterung von ext Bytes, dann die Antwort in einem Stück.
const withExtensions = (n, ext, sent) => createServer((c) => { c.on("error", () => {}); let got = "";
  const head = (d) => { got += d.toString("latin1"); if (!got.includes("\r\n\r\n")) return; c.off("data", head);
    c.write("HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nTransfer-Encoding: chunked\r\nConnection: close\r\n\r\n");
    const one = Buffer.from("1;" + "a".repeat(ext) + "\r\n \r\n"); let k = 0;
    const pump = () => { while (!c.destroyed && k < n) { k++; sent.n += one.length; if (!c.write(one)) return c.once("drain", pump); } if (!c.destroyed) c.end(mcpAnswer.length.toString(16) + "\r\n" + mcpAnswer + "\r\n0\r\n\r\n"); };
    pump(); };
  c.on("data", head); });

test("prüfung: gezählt wird, was auf der leitung ankommt, nicht nur der rumpf", async () => {
  const MB = 1024 * 1024, lines = { n: 0 }, heavy = { n: 0 }, light = { n: 0 };
  // 4000 Stücke mit je 8 KB Erweiterung: 32 MB auf der Leitung für eine Antwort von 75 Bytes, und eine mcp-Prüfung
  // stellt drei Anfragen. 2000 Stücke mit je 100 Bytes: ein Vielfaches des Rumpfs, aber im Rahmen dessen, was neben
  // einer ehrlichen Antwort Platz hat.
  const pre = endlessLineEnds(lines), ext = withExtensions(4000, 8000, heavy), fine = withExtensions(2000, 100, light);
  const [pPre, pExt, pFine] = [await listen(pre), await listen(ext), await listen(fine)];
  const run = (kind, port) => within(4000, runCheck({ kind, target: `http://127.0.0.1:${port}/` }, { owner: true, timeout: 1500 }));
  const said = (out) => out === "pending" ? out : out.state + " · " + String(out.status).replace(/\d+ ms/, "N ms");
  try {
    // Beide Formen in einem Vergleich, damit ein Lauf ohne die Zählung zeigt, was jede von ihnen kostet.
    const seen = {};
    for (const kind of ["url", "mcp"]) seen[kind + ": Zeilenenden vor der Statuszeile"] = said(await run(kind, pPre));
    seen["mcp: Erweiterungen an jedem Stück"] = said(await run("mcp", pExt));
    seen["mcp: kleine Erweiterungen"] = said(await run("mcp", pFine));
    seen["Erweiterungen: die Gegenstelle wurde los"] = heavy.n < 8 * MB ? "weniger als 8 MB" : Math.round(heavy.n / MB) + " MB";
    assert.deepEqual(seen, { "url: Zeilenenden vor der Statuszeile": "off · unreachable: answer too large", "mcp: Zeilenenden vor der Statuszeile": "off · unreachable: answer too large",
      "mcp: Erweiterungen an jedem Stück": "off · unreachable: answer too large", "mcp: kleine Erweiterungen": "ok · demo · 0 tools · N ms", "Erweiterungen: die Gegenstelle wurde los": "weniger als 8 MB" });
    assert.ok(lines.n < 32 * MB, `Zeilenenden: die Gegenstelle wurde in zwei Prüfungen ${Math.round(lines.n / MB)} MB los`);
  } finally { for (const s of [pre, ext, fine]) s.close(); }
});
