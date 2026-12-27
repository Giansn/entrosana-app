// services-guard.test.mjs — der Zielschutz der Dienstprüfungen (Audit 2026-12-27, Fund 2). Drei Lücken waren es:
//   1. Adressen wurden als Text verglichen: «::ffff:7f00:1» (127.0.0.1 in IPv6-Schreibweise) und
//      «0:0:0:0:0:0:0:1» galten als öffentlich.
//   2. Weiterleitungen wurden ungeprüft verfolgt.
//   3. Geprüft wurde nur beim Anlegen; jede spätere Prüfung löste den Namen neu auf und verband, wohin er dann zeigte.
// Gestellte Gegenstellen auf 127.0.0.1 und 127.0.0.2, kein Netz. Wo ein «öffentlicher» erster Schritt gebraucht
// wird, bekommt runCheck() einen gestellten Zielschutz (vet), wie dormantSweep() seine Mail- und Löschfunktion.
import { test } from "node:test";
import os from "node:os";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { open } from "../db.mjs";
import { issueToken } from "../auth.mjs";
import { guardTarget, vetTarget, runCheck } from "../services.mjs";

import { freePort, plain } from "./api-stand-in.mjs";   // ein freier Port vom System, kein gewürfelter (vierte Runde)
const SERVER = join(dirname(fileURLToPath(import.meta.url)), "..", "server.mjs");
const listen = (srv, host = "127.0.0.1") => new Promise((ok, bad) => { srv.once("error", bad); srv.listen(0, host, () => ok(srv.address().port)); });
const stop = (...srvs) => { for (const s of srvs) { s.closeAllConnections(); s.close(); } };
const PRIVATE = "private address: only the owner may watch it from here";
// Gestellter Zielschutz: 127.0.0.1 gilt als das öffentliche Ziel, alles andere als privat.
const onlyFirst = async (host) => host === "127.0.0.1" ? { addresses: [{ address: "127.0.0.1", family: 4 }] } : { error: PRIVATE };

test("zielschutz: die adresse zählt, nicht ihre schreibweise", async () => {
  for (const a of ["::ffff:7f00:1", "[::ffff:7f00:1]", "::ffff:127.0.0.1", "::ffff:a00:1", "0:0:0:0:0:0:0:1", "::1", "::", "::127.0.0.1",
                   "fe80::1", "febf::1", "fec0::1", "fd00::1", "fc00::1", "ff02::1", "64:ff9b::7f00:1", "2002:7f00:1::1", "2001:db8::1",
                   "0.0.0.0", "100.64.0.1", "169.254.169.254", "172.31.255.255", "192.0.2.1", "198.18.0.1", "224.0.0.1", "255.255.255.255",
                   // zweite Runde (A6): Teredo (2001::/23 ohne das Dokumentationsnetz) und ein nach RFC 2765 übersetztes IPv4
                   "2001:0:4136:e378:8000:63bf:3fff:fdd2", "::ffff:0:7f00:1", "::ffff:0:127.0.0.1"]) {
    assert.equal(await guardTarget(a, false), PRIVATE, a);
  }
  for (const a of ["8.8.8.8", "172.32.0.1", "100.128.0.1", "2606:4700:4700::1111", "::ffff:8.8.8.8"]) assert.equal(await guardTarget(a, false), null, a);
  assert.equal(await guardTarget("::ffff:7f00:1", true), null);                       // der Eigentümer darf
  assert.deepEqual(await vetTarget("8.8.8.8", false), { addresses: [{ address: "8.8.8.8", family: 4 }] });
});

test("zielschutz: ein name gilt mit allen seinen adressen, und genau diese kommen zurück", async () => {
  const dns = (list) => async () => list;
  const pub = [{ address: "93.184.216.34", family: 4 }, { address: "2606:2800:220:1:248:1893:25c8:1946", family: 6 }];
  assert.deepEqual(await vetTarget("beides.test", false, dns(pub)), { addresses: pub });
  assert.deepEqual(await vetTarget("gemischt.test", false, dns([pub[0], { address: "10.0.0.5", family: 4 }])), { error: "the name points into a private network" });
  assert.deepEqual(await vetTarget("eingepackt.test", false, dns([{ address: "::ffff:7f00:1", family: 6 }])), { error: "the name points into a private network" });
  assert.deepEqual(await vetTarget("leer.test", false, dns([])), { error: "name does not resolve" });
  assert.deepEqual(await vetTarget("weg.test", false, async () => { throw new Error("ENOTFOUND"); }), { error: "name does not resolve" });
  assert.deepEqual(await vetTarget("intern.test", true, dns([{ address: "10.0.0.5", family: 4 }])), { addresses: [{ address: "10.0.0.5", family: 4 }] });   // Eigentümer
  assert.deepEqual(await vetTarget("drucker.local", false, dns(pub)), { error: PRIVATE });   // solche Namen gar nicht erst auflösen
});

// Dritte Runde (S7): die Regel für interne Namen sah nur die Schreibweise ohne Punkt am Ende. «x.ts.net.» und
// «x.internal.» gingen an den Nameserver; die Adressprüfung hielt, aber die zwei verschiedenen Abweisungen sagten
// einem Konto, ob es einen internen Namen gibt.
test("zielschutz: ein interner name wird gleich abgewiesen, mit oder ohne punkt am ende, ob es ihn gibt oder nicht", async () => {
  // Ein Nameserver, der es verriete: «gibts.…» zeigt nach innen, alles andere gibt es nicht.
  const asked = [], dns = async (name) => { asked.push(name); if (name.startsWith("gibts.")) return [{ address: "10.0.0.5", family: 4 }]; throw new Error("ENOTFOUND"); };
  const said = {};
  for (const name of ["gibts.ts.net.", "gibtsnicht.ts.net.", "gibts.internal.", "gibtsnicht.internal.", "gibts.local.", "gibtsnicht.local.", "gibts.home.arpa.", "gibtsnicht.home.arpa.",
                      "gibts.localhost.", "gibtsnicht.localhost.", "localhost.", "LOCALHOST.", "Gibts.TS.Net.", "gibts.ts.net", "gibtsnicht.internal"]) said[name] = (await vetTarget(name, false, dns)).error;
  assert.deepEqual(said, Object.fromEntries(Object.keys(said).map((name) => [name, PRIVATE])));
  assert.deepEqual(asked, [], "für einen internen Namen wurde der Nameserver gefragt");
  assert.equal(await guardTarget("gibts.internal.", false, { resolve: dns }), PRIVATE);                    // beim Anlegen ebenso
  // Ein gewöhnlicher Name mit Punkt wird aufgelöst wie ohne, und der Eigentümer darf interne Namen wie bisher.
  assert.deepEqual(await vetTarget("oeffentlich.test.", false, async () => [{ address: "93.184.216.34", family: 4 }]), { addresses: [{ address: "93.184.216.34", family: 4 }] });
  assert.deepEqual(await vetTarget("gibts.internal.", true, dns), { addresses: [{ address: "10.0.0.5", family: 4 }] });
});

test("prüfung: ohne eigentümerrecht verbindet keine art zu einer privaten adresse, auch nicht für einen alten eintrag", async () => {
  let conns = 0;
  const srv = createServer((req, res) => { res.writeHead(204); res.end(); }); srv.on("connection", () => { conns++; });
  const port = await listen(srv);
  try {
    for (const svc of [{ kind: "url", target: `http://127.0.0.1:${port}/` }, { kind: "url", target: `http://[::ffff:7f00:1]:${port}/` },
                       { kind: "mcp", target: `http://[::ffff:7f00:1]:${port}/` }, { kind: "tcp", target: `127.0.0.1:${port}` },
                       { kind: "tcp", target: `::ffff:7f00:1:${port}` }, { kind: "tcp", target: `0:0:0:0:0:0:0:1:${port}` }, { kind: "tls", target: `127.0.0.1:${port}` }]) {
      assert.deepEqual(await runCheck(svc), { state: "off", status: PRIVATE, ms: 0 }, JSON.stringify(svc));
    }
    assert.equal(conns, 0, "eine Prüfung hat trotzdem verbunden");
    // Der Eigentümer darf: dieselbe Adresse antwortet.
    assert.match((await runCheck({ kind: "url", target: `http://[::ffff:7f00:1]:${port}/` }, { owner: true })).status, /^204 · /);
    assert.equal((await runCheck({ kind: "tcp", target: `127.0.0.1:${port}` }, { owner: true })).state, "ok");
    assert.equal(conns, 2);
  } finally { stop(srv); }
});

test("prüfung: jede weiterleitung wird geprüft, bevor ihr jemand folgt", async (t) => {
  const seenB = [];
  const b = createServer((req, res) => { seenB.push(req.method + " " + req.url); res.writeHead(200, { "Content-Type": "application/json" }); res.end('{"jsonrpc":"2.0","id":1,"result":{"serverInfo":{"name":"innen"}}}'); });
  let portB; try { portB = await listen(b, "127.0.0.2"); } catch { return t.skip("127.0.0.2 lässt sich hier nicht binden"); }
  const a = createServer((req, res) => {
    req.resume();
    const to = (code, loc) => { res.writeHead(code, { Location: loc }); res.end(); };
    if (req.url === "/nach-innen") return to(302, `http://127.0.0.2:${portB}/geheim`);
    if (req.url === "/nach-innen-post") return to(307, `http://127.0.0.2:${portB}/mcp`);
    if (req.url === "/ohne-http") return to(302, "ftp://127.0.0.1/x");
    if (req.url.startsWith("/kette/")) { const n = Number(req.url.slice(7)); return n > 0 ? to(302, `/kette/${n - 1}`) : (res.writeHead(204), res.end()); }
    res.writeHead(404); res.end();
  });
  const portA = await listen(a), base = `http://127.0.0.1:${portA}`;
  try {
    let out = await runCheck({ kind: "url", target: base + "/nach-innen" }, { vet: onlyFirst });
    assert.equal(out.state, "off"); assert.equal(out.status, "redirect refused: " + PRIVATE);
    out = await runCheck({ kind: "mcp", target: base + "/nach-innen-post" }, { vet: onlyFirst });
    assert.equal(out.state, "off"); assert.equal(out.status, "redirect refused: " + PRIVATE);
    assert.deepEqual(seenB, [], "die innere Gegenstelle wurde erreicht");
    out = await runCheck({ kind: "url", target: base + "/ohne-http" }, { vet: onlyFirst });
    assert.equal(out.state, "off"); assert.match(out.status, /^redirect refused: /);
    // Erlaubte Schritte gehen weiter wie bisher, bis zu fünf.
    assert.match((await runCheck({ kind: "url", target: base + "/kette/5" }, { vet: onlyFirst })).status, /^204 · /);
    assert.deepEqual(await runCheck({ kind: "url", target: base + "/kette/6" }, { vet: onlyFirst }).then(o => [o.state, o.status]), ["off", "too many redirects"]);
    // Mit Eigentümerrecht (echter Zielschutz) darf die Kette nach innen führen.
    assert.match((await runCheck({ kind: "url", target: base + "/nach-innen" }, { owner: true })).status, /^200 · /);
    assert.deepEqual(seenB, ["GET /geheim"]);
  } finally { stop(a, b); }
});

test("prüfung: verbunden wird zur geprüften adresse, der name wird kein zweites mal aufgelöst", async () => {
  const hosts = []; let asked = 0;
  const srv = createServer((req, res) => { hosts.push(req.headers.host); res.writeHead(204); res.end(); });
  const port = await listen(srv);
  // «umzug.test» gibt es im DNS nicht: nur wer die Adresse aus vet() nimmt, kommt an.
  const vet = async (host) => { asked++; return host === "umzug.test" ? { addresses: [{ address: "127.0.0.1", family: 4 }] } : { error: PRIVATE }; };
  try {
    const out = await runCheck({ kind: "url", target: `http://umzug.test:${port}/x` }, { vet });
    assert.match(out.status, /^204 · /); assert.deepEqual(hosts, [`umzug.test:${port}`]);   // Host-Kopf bleibt der Name
    assert.equal(asked, 1);
    assert.equal((await runCheck({ kind: "tcp", target: `umzug.test:${port}` }, { vet })).state, "ok");
    assert.equal(asked, 2);
    // Auch die Zertifikatsprüfung verbindet zur geprüften Adresse (zweite Runde, A6): die Gegenstelle spricht kein TLS,
    // aber die Verbindung kommt bei ihr an. Löste Node den Namen selbst auf, käme sie nirgends an (ENOTFOUND).
    let arrived = 0; srv.on("connection", () => { arrived++; });
    const tls = await runCheck({ kind: "tls", target: `umzug.test:${port}` }, { vet });
    assert.equal(arrived, 1, "die tls-Prüfung kam nicht bei der geprüften Adresse an: " + tls.status); assert.doesNotMatch(tls.status, /ENOTFOUND|EAI_AGAIN/);
  } finally { stop(srv); }
});

test("dienst: «check now» fragt den zielschutz auch für einen eintrag, der schon in der liste steht", async () => {
  let conns = 0;
  const srv = createServer((req, res) => { res.writeHead(204); res.end(); }); srv.on("connection", () => { conns++; });
  const target = await listen(srv);
  const dir = mkdtempSync(join(tmpdir(), "entrosana-guard-"));
  const { db } = open(join(dir, "hub.sqlite"));
  const now = new Date().toISOString();
  const add = (email) => Number(db.prepare("INSERT INTO actors(kind,email,name,created) VALUES ('email',?,?,?)").run(email, "N", now).lastInsertRowid);
  const user = add("user@example.org"), owner = add("owner@example.org");
  db.prepare("INSERT INTO roles(actor_id, role, granted) VALUES (?, 'owner', ?)").run(owner, now);
  // Einträge, wie sie vor dem Fund entstehen konnten (oder deren Name inzwischen nach innen zeigt): direkt in die Tabelle.
  const svc = (actor, kind, tgt) => Number(db.prepare("INSERT INTO services(actor_id,name,kind,target,interval_min,created,updated) VALUES (?,?,?,?,1440,?,?)").run(actor, "alt", kind, tgt, now, now).lastInsertRowid);
  const sUrl = svc(user, "url", `http://[::ffff:7f00:1]:${target}/`), sTcp = svc(user, "tcp", `127.0.0.1:${target}`), sOwner = svc(owner, "tcp", `127.0.0.1:${target}`);
  // Vor Kurzem geprüft: die Prüfuhr des Dienstes (20 s nach dem Start) lässt sie während des Tests in Ruhe.
  db.prepare("UPDATE services SET last_checked = ?").run(now);
  const tUser = issueToken(db, user).token, tOwner = issueToken(db, owner).token;
  db.close();
  const port = await freePort();
  // SVC_OUTBOUND=all (dritte Runde, S11): der Zielschutz soll für ein gewöhnliches Konto geprüft bleiben; ohne die
  // Angabe bekäme es schon vorher 403, weil Prüfungen vom Server aus dann nur dem Team offenstehen.
  const child = spawn(process.execPath, [SERVER], { stdio: "ignore", env: { ...process.env, HOME: dir, PORT: String(port),
    DB_PATH: join(dir, "hub.sqlite"), LOG: join(dir, "api.log"), MAIL_SEND: "/bin/true", SVC_OUTBOUND: "all" } });
  const base = `http://127.0.0.1:${port}`;
  const checkNow = async (id, token) => { const r = await fetch(`${base}/api/me/services/${id}/check`, { method: "POST", headers: { Authorization: "Bearer " + token } }); assert.equal(r.status, 200); return (await r.json()).item; };
  try {
    for (let i = 0; ; i++) { try { await fetch(base + "/api/healthz"); break; } catch { if (i > 600) throw new Error("server did not start"); await new Promise(r => setTimeout(r, 50)); } }
    for (const id of [sUrl, sTcp]) { const item = await checkNow(id, tUser); assert.equal(item.state, "off"); assert.equal(item.status, PRIVATE); }
    assert.equal(conns, 0, "der Dienst hat für ein Konto ohne Eigentümerrecht nach innen verbunden");
    const mine = await checkNow(sOwner, tOwner); assert.equal(mine.state, "ok"); assert.equal(conns, 1);
    // Anlegen weist dieselbe Schreibweise ab (400), wie bisher die punktierte.
    const r = await fetch(base + "/api/me/services", { method: "POST", headers: { Authorization: "Bearer " + tUser, "Content-Type": "application/json" }, body: JSON.stringify({ name: "neu", check: `url:http://[::ffff:127.0.0.1]:${target}/` }) });
    assert.equal(r.status, 400); assert.deepEqual(plain(await r.json()), { error: PRIVATE });
  } finally { child.kill(); stop(srv); await new Promise(r => setTimeout(r, 150)); rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); }
});

// Zweite Runde (A5): die eigenen öffentlichen Adressen der Maschine galten als öffentlich wie jede andere. Über sie
// erreicht eine Prüfung aber alles, was auf allen Schnittstellen lauscht, auch das, was die Firewall von aussen nicht
// durchlässt. Für Konten ohne Eigentümerrecht sind sie darum gesperrt wie private Adressen.
test("zielschutz: die eigenen adressen der maschine sind für fremde konten gesperrt, auch die öffentlichen", async () => {
  const real = os.networkInterfaces;
  os.networkInterfaces = () => ({ lo: [{ address: "127.0.0.1", family: "IPv4" }], eth0: [{ address: "203.0.114.7", family: "IPv4" }, { address: "2a01:4f8:0:0:0:0:0:7", family: "IPv6" }] });
  try {
    for (const a of ["203.0.114.7", "2a01:4f8::7", "[2A01:4F8:0::7]", "::ffff:203.0.114.7"]) assert.equal(await guardTarget(a, false), PRIVATE, a);
    assert.deepEqual(await vetTarget("eigen.test", false, async () => [{ address: "203.0.114.7", family: 4 }]), { error: "the name points into a private network" });
    for (const a of ["203.0.114.8", "2a01:4f8::8"]) assert.equal(await guardTarget(a, false), null, a);          // die Nachbarn nicht
    assert.equal(await guardTarget("203.0.114.7", true), null);                                                   // der Eigentümer darf
  } finally { os.networkInterfaces = real; }
});

// Dritte Runde, Zusatz zu S10: an die Verbindung gehen höchstens acht Adressen, geprüft werden aber alle, und jede
// einzelne las die Schnittstellen der Maschine neu. Ein Name mit 8000 Adressen (so viele passen in eine Antwort eines
// Nameservers) kostete den Zielschutz so 0,4 Sekunden Rechenzeit am Stück, und eine Prüfung fragt ihn bei jedem
// Schritt, bis zu achtzehnmal. Jetzt werden die eigenen Adressen je Name einmal gelesen.
test("zielschutz: für einen namen mit tausenden adressen werden die eigenen adressen einmal gelesen, und alle sind geprüft", async () => {
  const many = Array.from({ length: 8000 }, (_, i) => i % 2 ? { address: `45.${(i >> 16) & 255}.${(i >> 8) & 255}.${i & 255}`, family: 4 } : { address: `2a0e:1::${(i >> 8).toString(16)}:${(i & 255).toString(16)}`, family: 6 });
  const real = os.networkInterfaces; let read = 0;
  os.networkInterfaces = () => { read++; return { eth0: [{ address: "203.0.114.7", family: "IPv4" }] }; };
  try {
    const v = await vetTarget("viele.test", false, async () => many);
    assert.equal(v.addresses.length, 8000);
    assert.equal(read, 1, `für 8000 Adressen eines Namens wurden die Schnittstellen der Maschine ${read}-mal gelesen`);
    // Geprüft sind wirklich alle: eine private als letzte, und der Name gilt nicht; ebenso eine eigene Adresse der Maschine.
    assert.deepEqual(await vetTarget("viele.test", false, async () => [...many, { address: "10.0.0.5", family: 4 }]), { error: "the name points into a private network" });
    assert.deepEqual(await vetTarget("viele.test", false, async () => [...many, { address: "203.0.114.7", family: 4 }]), { error: "the name points into a private network" });
    // Und bei jeder Namensprüfung frisch: eine Adresse, die dazukommt, gilt beim nächsten Mal.
    os.networkInterfaces = () => ({ eth0: [{ address: "45.0.0.1", family: "IPv4" }] });
    assert.deepEqual(await vetTarget("viele.test", false, async () => many), { error: "the name points into a private network" });
  } finally { os.networkInterfaces = real; }
});
