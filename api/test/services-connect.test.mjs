// services-connect.test.mjs — wie eine Prüfung verbindet (dritte Runde nach der zweiten unabhängigen Prüfung vom
// 2026-12-27, Punkt S1). Ein Verbindungsversuch, der sofort scheitert, beendete den ganzen Dienst: die feste Auflösung
// (pinned) antwortete im selben Aufruf, die Verbindung war zerstört, bevor http, https oder tls ihren «error»-Abnehmer
// angehängt hatten, und ein «error» ohne Abnehmer beendet den Prozess. Ein einziger neuer Eintrag eines beliebigen
// Kontos genügte, und die Prüfuhr wiederholte es nach jedem Neustart.
// Kein Netz: 255.255.255.255 weist der Kern schon im connect() ab (ENETUNREACH), es geht kein Paket hinaus. Weil der
// Fehler den Prozess beendet, läuft jede Probe in einem eigenen Prozess.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import * as svc from "../services.mjs";
import { tlsStandIn } from "./tls-stand-in.mjs";

const MODULE = pathToFileURL(join(dirname(fileURLToPath(import.meta.url)), "..", "services.mjs")).href;
// Ein Programm in einem eigenen Prozess: was es ausgibt, und wie es endete.
const own = (program) => new Promise((done) => {
  const child = spawn(process.execPath, ["--no-warnings", "--input-type=module", "-e", `import * as svc from ${JSON.stringify(MODULE)};\n${program}`], { stdio: ["ignore", "pipe", "pipe"] });
  let out = "", err = ""; child.stdout.on("data", (d) => { out += d; }); child.stderr.on("data", (d) => { err += d; });
  child.on("close", (code) => done({ code, out: out.trim(), why: (/Unhandled '\w+' event|\w*Error[^\n]*/.exec(err) || [err.trim().slice(0, 120)])[0] }));
});
// Der Zielschutz hat für den Namen eine Adresse geprüft, zu der kein Verbindungsversuch auch nur beginnt.
const AT_ONCE = `const vet = async () => ({ addresses: [{ address: "255.255.255.255", family: 4 }] });`;
const KINDS = [["url", "http://sofort.test:9/"], ["url", "https://sofort.test:9/"], ["mcp", "http://sofort.test:9/mcp"], ["mcp", "https://sofort.test:9/mcp"], ["tls", "sofort.test:9"], ["tcp", "sofort.test:9"]];

test("prüfung: ein verbindungsversuch, der sofort scheitert, beendet den dienst nicht", async () => {
  const died = [], results = [];
  for (const [kind, target] of KINDS) {
    const r = await own(`${AT_ONCE}
      const out = await svc.runCheck({ kind: ${JSON.stringify(kind)}, target: ${JSON.stringify(target)} }, { vet, timeout: 3000 });
      await new Promise((r) => setTimeout(r, 100));          // ein Fehler ohne Abnehmer käme im nächsten Tick
      console.log(out.state + " · " + out.status);`);
    if (r.code !== 0) died.push(`${kind}:${target} beendet den Prozess mit ${r.code} (${r.why})`); else results.push(r.out);
  }
  assert.deepEqual(died, []);
  // Und die Prüfung nennt den Grund, statt bis zur Frist zu warten.
  assert.deepEqual(results, ["off · unreachable: ENETUNREACH", "off · unreachable: ENETUNREACH", "off · unreachable: ENETUNREACH", "off · unreachable: ENETUNREACH", "off · unreachable: ENETUNREACH", "off · closed: ENETUNREACH"]);
});

// Die erste Sicherung: die feste Auflösung antwortet wie jede echte in einem späteren Tick, nie im selben Aufruf.
test("prüfung: die feste auflösung antwortet nie im selben aufruf", async () => {
  const v = { addresses: [{ address: "192.0.2.1", family: 4 }, { address: "2001:db8::1", family: 6 }] };
  const ask = (...before) => new Promise((done) => { let inside = true; svc.pinned(v)("name.test", ...before, (...answer) => done({ inside, answer })); inside = false; });
  assert.deepEqual(await ask({ all: true }), { inside: false, answer: [null, v.addresses] });           // Happy Eyeballs fragt mit all
  assert.deepEqual(await ask({}), { inside: false, answer: [null, "192.0.2.1", 4] });
  assert.deepEqual(await ask(), { inside: false, answer: [null, "192.0.2.1", 4] });                      // lookup(host, cb)
});

// Dritte Runde (S10): ein Nameserver kann mit Tausenden Adressen antworten, und alle gingen an die Verbindung, die
// sie der Reihe nach versucht. Jetzt sind es höchstens acht. Zwölf Adressen auf 127.0.0.x, nur an der neunten lauscht
// etwas: wer dort ankommt, hat mehr als acht versucht.
test("prüfung: höchstens acht adressen eines namens gehen an eine verbindung", async (t) => {
  const twelve = Array.from({ length: 12 }, (_, i) => ({ address: `127.0.0.${21 + i}`, family: 4 }));
  const srv = createServer((c) => { c.on("error", () => {}); c.once("data", () => c.end("HTTP/1.1 204 No Content\r\nConnection: close\r\n\r\n")); });
  try { await new Promise((ok, bad) => { srv.once("error", bad); srv.listen(0, twelve[8].address, ok); }); } catch { return t.skip(twelve[8].address + " lässt sich hier nicht binden"); }
  const port = srv.address().port, vet = async () => ({ addresses: twelve });
  try {
    const seen = {};
    for (const [kind, target] of [["tcp", `viele.test:${port}`], ["url", `http://viele.test:${port}/`]]) { const out = await svc.runCheck({ kind, target }, { vet, timeout: 5000 }); seen[kind] = out.state + " · " + out.status.replace(/\d+ ms/, "N ms"); }
    assert.deepEqual(seen, { tcp: "off · closed: ECONNREFUSED", url: "off · unreachable: ECONNREFUSED" });
    // Mit neun Adressen, die neunte zuerst genannt, kommt die Prüfung an: die Grenze zählt, sie sucht nicht aus.
    const first = async () => ({ addresses: [twelve[8], ...twelve.slice(0, 8)] });
    assert.equal((await svc.runCheck({ kind: "tcp", target: `viele.test:${port}` }, { vet: first, timeout: 5000 })).state, "ok");
    // Die feste Auflösung selbst: acht von zwölf, in der Reihenfolge des Zielschutzes.
    assert.deepEqual(await new Promise((done) => svc.pinned({ addresses: twelve })("viele.test", { all: true }, (e, list) => done(list))), twelve.slice(0, 8));
  } finally { srv.close(); }
});

// Die zweite Sicherung, unabhängig von der ersten: jede Verbindung einer Prüfung entsteht in connectVetted(), und dort
// hängt der «error»-Abnehmer, bevor connect() gerufen wird. Hier antwortet die Auflösung absichtlich im selben Aufruf,
// wie vor der dritten Runde: der Fehler kommt trotzdem an, bei einer einfachen und bei einer verschlüsselten
// Verbindung, und der Prozess lebt.
test("prüfung: jede verbindung hat ihren fehler-abnehmer, bevor sie verbindet, was immer die auflösung tut", async () => {
  const r = await own(`const v = { addresses: [{ address: "255.255.255.255", family: 4 }] };
    const sameCall = (host, opts, cb) => { if (typeof opts === "function") { cb = opts; opts = {}; } if (opts.all) cb(null, v.addresses); else cb(null, v.addresses[0].address, 4); };
    const said = [];
    for (const secure of [null, { host: "sofort.test", servername: "sofort.test", rejectUnauthorized: false }]) {
      said.push(await new Promise((done) => svc.connectVetted(v, "sofort.test", 9, new AbortController().signal, secure, (e, s) => done(e ? e.code : "verbunden"), sameCall)));
    }
    await new Promise((r) => setTimeout(r, 100));
    console.log(JSON.stringify(said));`);
  assert.equal(r.code, 0, "der Prozess endet mit " + r.code + " (" + r.why + ")");
  assert.deepEqual(JSON.parse(r.out), ["ENETUNREACH", "ENETUNREACH"]);
});

// Die Frist schliesst eine Verbindung, die noch nicht steht, und gemeldet wird genau einmal.
test("prüfung: die frist schliesst auch eine verbindung, die noch nicht steht", async () => {
  const v = { addresses: [{ address: "255.255.255.255", family: 4 }] };
  const never = () => {};                                                // eine Auflösung, die nicht antwortet: die Verbindung bleibt im Aufbau
  const stop = new AbortController(); let calls = 0;
  const said = new Promise((done) => svc.connectVetted(v, "haengt.test", 9, stop.signal, null, (e) => { calls++; done(e && e.message); }, never));
  setTimeout(() => stop.abort(), 50);
  // Meldet sie sich nicht, endet der Test nach zwei Sekunden mit «pending», statt zu hängen.
  assert.equal(await Promise.race([said, new Promise((r) => setTimeout(r, 2000, "pending"))]), "closed before it was connected");
  await new Promise((r) => setTimeout(r, 50)); assert.equal(calls, 1);
  // Ist die Frist schon um, wird gar nicht erst verbunden.
  let asked = 0; const gone = new AbortController(); gone.abort();
  assert.equal(await new Promise((done) => svc.connectVetted(v, "zu-spaet.test", 9, gone.signal, null, (e) => done(e && e.message), () => { asked++; })), "closed before it was connected");
  assert.equal(asked, 0);
});

// Dritte Runde (S5): unter TLS 1.2 mit Diffie-Hellman über endliche Körper wählt die Gegenstelle den Modulus, bis
// 10 000 Bit. Ein solcher Handschlag kostete den Dienst 0,7 Sekunden Rechenzeit am Stück, und eine Prüfung über https
// macht bis zu 18 davon. Prüfungen bieten diesen Schlüsseltausch darum nicht mehr an, auch nicht in der Form von
// TLS 1.3 (die Gruppen ffdhe…). Eine Gegenstelle, die nur ihn kann, gilt als nicht erreichbar.
test("prüfung: kein schlüsseltausch nach diffie-hellman über endliche körper", async () => {
  const old12 = await tlsStandIn({ maxVersion: "TLSv1.2", ciphers: "DHE-RSA-AES128-GCM-SHA256", dhparam: "auto" });   // nur DHE
  const old13 = await tlsStandIn({ minVersion: "TLSv1.3", ecdhCurve: "ffdhe2048" });                                 // TLS 1.3, nur eine ffdhe-Gruppe
  const usual12 = await tlsStandIn({ maxVersion: "TLSv1.2" }), usual13 = await tlsStandIn({});
  const run = (kind, port) => svc.runCheck({ kind, target: kind === "tls" ? `127.0.0.1:${port}` : `https://127.0.0.1:${port}/` }, { owner: true, timeout: 3000 });
  try {
    // Was die Prüfung meldet, und was die Gegenstelle dazu sagt: sie fand in keinem der drei Versuche etwas Gemeinsames.
    const seen = {};
    for (const [label, s] of [["nur DHE (TLS 1.2)", old12], ["nur ffdhe2048 (TLS 1.3)", old13]]) {
      for (const kind of ["tls", "url", "mcp"]) seen[`${label}, ${kind}`] = (await run(kind, s.port)).status.replace(/ERR_SSL_\S*HANDSHAKE_FAILURE|EPROTO/, "kein Handschlag");
      await new Promise((r) => setTimeout(r, 50));
      seen[`${label}: nichts Gemeinsames, sagt die Gegenstelle`] = s.seen.refused.filter((code) => /NO_SHARED_CIPHER|NO_SUITABLE_KEY_SHARE/.test(code)).length;
    }
    const none = "unreachable: kein Handschlag";
    assert.deepEqual(seen, { "nur DHE (TLS 1.2), tls": none, "nur DHE (TLS 1.2), url": none, "nur DHE (TLS 1.2), mcp": none, "nur DHE (TLS 1.2): nichts Gemeinsames, sagt die Gegenstelle": 3,
      "nur ffdhe2048 (TLS 1.3), tls": none, "nur ffdhe2048 (TLS 1.3), url": none, "nur ffdhe2048 (TLS 1.3), mcp": none, "nur ffdhe2048 (TLS 1.3): nichts Gemeinsames, sagt die Gegenstelle": 3 });
    // Gewöhnliche Gegenstellen (Kurven, TLS 1.2 und 1.3) werden geprüft wie bisher: das Zertifikat wird gelesen, und
    // url: kommt bis zu der Frage, ob man ihm traut.
    for (const s of [usual12, usual13]) {
      const out = await run("tls", s.port);
      assert.deepEqual([out.state, out.status.replace(/\d+ d left/, "N d left")], ["warn", "certificate not trusted · N d left"]);
      assert.equal((await run("url", s.port)).status, "unreachable: DEPTH_ZERO_SELF_SIGNED_CERT");
    }
  } finally { for (const s of [old12, old13, usual12, usual13]) await s.close(); }
});
