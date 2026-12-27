// services-check.test.mjs — eine Prüfung liest nur, was sie braucht, und hält den Dienst nicht in einer Schleife
// (Audit 2026-12-27, Fund 3). Vorher las die «mcp:»-Prüfung jede Antwort ganz (r.text()), auch wenige Kilobyte
// gzip, die sich zu Hunderten Megabyte entfalten: der Dienst lief aus seinem Speicher (MemoryMax=256M). Weil
// last_checked erst nach der Prüfung geschrieben wurde, kam derselbe Eintrag nach jedem Neustart wieder als
// erster dran. Gestellte Gegenstellen auf 127.0.0.1, kein Netz.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { createServer as createRawServer } from "node:net";
import { createGzip, gzipSync } from "node:zlib";
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";
import { open } from "../db.mjs";
import { issueToken } from "../auth.mjs";
import { runCheck } from "../services.mjs";
import { apart } from "./own-process.mjs";

import { freePort } from "./api-stand-in.mjs";   // ein freier Port vom System, kein gewürfelter (vierte Runde)
const SERVER = join(dirname(fileURLToPath(import.meta.url)), "..", "server.mjs");
const MB = 1024 * 1024;
const listen = (srv) => new Promise(r => srv.listen(0, "127.0.0.1", () => r(srv.address().port)));
// Eine Prüfung, wie der Dienst sie für das Konto des Eigentümers fährt (er darf 127.0.0.1 messen lassen).
const check = (svc) => runCheck(svc, { owner: true });

test("mcp-prüfung: eine riesige antwort wird nach der obergrenze abgebrochen, nicht zu ende gelesen", async () => {
  const TOTAL = 64 * MB; let sent = 0, early = false, enc = null;
  const srv = createServer((req, res) => {
    enc = req.headers["accept-encoding"] || null;
    req.resume(); req.on("end", () => {
      res.writeHead(200, { "Content-Type": "application/json" });
      const chunk = Buffer.alloc(MB, 0x20);
      res.on("close", () => { if (!res.writableFinished) early = true; });
      const pump = () => { while (sent < TOTAL && !res.destroyed) { sent += chunk.length; if (!res.write(chunk)) return res.once("drain", pump); } if (!res.destroyed) res.end(); };
      pump();
    });
  });
  const port = await listen(srv);
  try {
    const out = await check({ kind: "mcp", target: `http://127.0.0.1:${port}/` });
    assert.equal(out.state, "off"); assert.match(out.status, /not an MCP endpoint \(200\)/);
    assert.equal(enc, "identity", "die Prüfung bittet um eine unkomprimierte Antwort");
    for (let i = 0; i < 100 && !early; i++) await new Promise(r => setTimeout(r, 20));
    assert.ok(early, "die Gegenstelle konnte ihre ganze Antwort loswerden");
    assert.ok(sent < TOTAL / 2, `abgeholt wurden rund ${Math.round(sent / MB)} von ${TOTAL / MB} MB`);
  } finally { srv.closeAllConnections(); srv.close(); }
});

test("mcp-prüfung: wenige kilobyte gzip, die sich zu 96 MB entfalten, kosten den dienst keinen speicher", async () => {
  const INFLATED = 96; let wire = 0;
  const srv = createServer((req, res) => {
    req.resume(); req.on("end", () => {
      res.writeHead(200, { "Content-Type": "application/json", "Content-Encoding": "gzip" });   // auch ungefragt
      const gz = createGzip({ level: 9 }); gz.on("data", c => { wire += c.length; }); gz.on("error", () => {}); gz.pipe(res);
      res.on("close", () => gz.destroy());
      const chunk = Buffer.alloc(MB, 0x20); let i = 0;
      const pump = () => { while (i < INFLATED && !gz.destroyed) { i++; if (!gz.write(chunk)) return gz.once("drain", pump); } if (!gz.destroyed) gz.end(); };
      pump();
    });
  });
  const port = await listen(srv);
  try {
    const before = process.resourceUsage().maxRSS;                    // Höchststand des Prozesses bisher, in KB
    const out = await check({ kind: "mcp", target: `http://127.0.0.1:${port}/` });
    const grown = (process.resourceUsage().maxRSS - before) / 1024;
    assert.equal(out.state, "off");
    assert.ok(wire < MB, `auf der Leitung waren es ${Math.round(wire / 1024)} KB`);
    assert.ok(grown < 48, `der Höchststand an Speicher stieg um ${Math.round(grown)} MB`);
  } finally { srv.closeAllConnections(); srv.close(); }
});

// Zweite Runde (2026-12-27, Prüfung A1): die Obergrenze zählte Bytes, gehalten wurde aber jedes Stück einzeln. Eine
// Antwort in Ein-Byte-Stücken (chunked) brachte den Prozess mit einem einzigen «check now» auf rund 490 MB, über
// MemoryMax=256M hinaus. Jetzt wird in einen einzigen Puffer kopiert, der höchstens so gross wird wie die Obergrenze.
test("mcp-prüfung: eine antwort in ein-byte-stücken kostet den dienst keinen speicher", async () => {
  let wire = 0;
  const srv = createRawServer((c) => {
    c.on("error", () => {}); let got = "";
    const head = (d) => { got += d.toString("latin1"); if (!got.includes("\r\n\r\n")) return; c.off("data", head);
      c.write("HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nTransfer-Encoding: chunked\r\n\r\n");
      const piece = Buffer.from("1\r\n \r\n".repeat(16384));                 // 16384 Stücke zu je einem Byte, so schnell die Prüfung liest
      const pump = () => { while (!c.destroyed) { wire += piece.length; if (!c.write(piece)) return c.once("drain", pump); } }; pump(); };
    c.on("data", head);
  });
  const port = await listen(srv);
  try {
    const before = process.resourceUsage().maxRSS;
    const out = await check({ kind: "mcp", target: `http://127.0.0.1:${port}/` });
    const grown = (process.resourceUsage().maxRSS - before) / 1024;
    assert.equal(out.state, "off"); assert.match(out.status, /not an MCP endpoint \(200\)/);
    assert.ok(wire > 16384 * 6, `die Gegenstelle hat nur ${Math.round(wire / 1024)} KB gesendet: die Prüfung las weniger als ihre 16384 Stücke`);
    assert.ok(grown < 64, `der Höchststand an Speicher stieg um ${Math.round(grown)} MB`);
  } finally { srv.close(); }
});

// Zweite Runde (A6): ein ehrlicher Server, der gzip schickt, obwohl um identity gebeten war, galt seit Fund 3 als
// «not an MCP endpoint». Jetzt wird eine solche Antwort entpackt, mit einer festen Obergrenze für das Entpackte
// (dieselbe wie für das Gelesene); die Bombe aus dem Test oben bleibt abgewiesen.
test("mcp-prüfung: eine antwort, die ungefragt gzip-gepackt kommt, wird unter der obergrenze entpackt", async () => {
  const srv = createServer((req, res) => {
    let b = ""; req.on("data", d => { b += d; }); req.on("end", () => {
      let j = {}; try { j = JSON.parse(b); } catch { /* leer */ }
      if (j.method === "notifications/initialized") { res.writeHead(202); return res.end(); }
      const out = j.method === "initialize" ? { jsonrpc: "2.0", id: 1, result: { serverInfo: { name: "demo" } } } : { jsonrpc: "2.0", id: j.id, result: { tools: [{ name: "a" }, { name: "b" }] } };
      res.writeHead(200, { "Content-Type": "application/json", "Content-Encoding": "gzip" }); res.end(gzipSync(JSON.stringify(out)));
    });
  });
  const port = await listen(srv);
  try {
    const out = await check({ kind: "mcp", target: `http://127.0.0.1:${port}/mcp` });
    assert.equal(out.state, "ok"); assert.match(out.status, /^demo · 2 tools · \d+ ms$/);
  } finally { srv.closeAllConnections(); srv.close(); }
});

// Dritte Runde (2026-12-27, Prüfung S2): die Obergrenze zählt Bytes auf der Leitung, aber ausgewertet wächst eine
// Antwort. 1 MB «[[[[…» wurde zu 29 MB, 1 MB «{},{},…» zu 22 MB, und die Prüfung hielt die Antwort auf initialize fest,
// während sie die nächste holte: sechs solche Prüfungen zugleich brachten den Prozess auf 400 bis 500 MB. Jetzt wird
// eine Antwort mit mehr als 50 000 Objekten und Arrays gar nicht ausgewertet, und von jeder anderen bleiben nur der
// Name des Servers und die Zahl der Werkzeuge.
// Eine MCP-Gegenstelle mit gestellten Antworten. Den Schritt zwischen initialize und tools/list hält sie fest: hold
// Millisekunden lang, oder (hold = null) bis /release; /held sagt, wie viele sie gerade festhält.
function mcpStandIn({ init, tools, hold = null }) {
  const held = []; let open = false;
  const accept = (res) => { res.writeHead(202); res.end(); };
  return createServer((req, res) => {
    if (req.url === "/held") return res.end(String(held.length));
    if (req.url === "/release") { open = true; for (const h of held.splice(0)) accept(h); return res.end("ok"); }
    let b = ""; req.on("data", (d) => { b += d; }); req.on("end", () => {
      const method = (/"method":"([^"]+)"/.exec(b) || [])[1] || "";
      if (method.startsWith("notifications/")) return open ? accept(res) : hold == null ? void held.push(res) : void setTimeout(accept, hold, res);
      res.writeHead(200, { "Content-Type": "application/json" }); res.end(method === "initialize" ? init : tools);
    });
  });
}
const six = (port) => Array.from({ length: 6 }, (_, i) => ({ kind: "mcp", target: `http://127.0.0.1:${port}/mcp?${i}` }));
const INIT = '{"jsonrpc":"2.0","id":1,"result":{"serverInfo":{"name":"demo"}}}';

test("mcp-prüfung: eine antwort, die beim auswerten wächst, wird nicht ausgewertet", async () => {
  const deep = Math.floor((MB - 100) / 2), nest = "[".repeat(deep) + "]".repeat(deep);                    // 1 MB ineinander liegende Arrays
  const objs = "[{}" + ",{}".repeat(Math.floor((MB - 100) / 3)) + "]";                                     // 1 MB leere Objekte
  const a = mcpStandIn({ init: `{"jsonrpc":"2.0","id":1,"result":{"serverInfo":{"name":"big"},"pad":${nest}}}`, tools: `{"jsonrpc":"2.0","id":2,"result":{"tools":[${nest}]}}`, hold: 1500 });
  const b = mcpStandIn({ init: INIT, tools: `{"jsonrpc":"2.0","id":2,"result":{"tools":${objs}}}`, hold: 0 });
  const [pa, pb] = [await listen(a), await listen(b)];
  try {
    // Sechs zugleich, in einem eigenen Prozess: die Antwort auf initialize ist zu gross und wird nicht ausgewertet.
    const out = await apart({ checks: six(pa) });
    assert.ok(out.peak_mb < 160, `sechs Prüfungen zugleich: Höchststand an Speicher ${out.peak_mb} MB`);
    assert.deepEqual(out.results, Array(6).fill("off · not an MCP endpoint (200)"));
    // Ist erst die Liste der Werkzeuge zu gross, steht der Server trotzdem als erreichbar da, nur ohne Zahl.
    assert.deepEqual((await apart({ checks: six(pb) })).results, Array(6).fill("ok · demo · tools not listed · N ms"));
  } finally { for (const s of [a, b]) { s.closeAllConnections(); s.close(); } }
});

test("mcp-prüfung: von einer antwort bleiben nur der name des servers und die zahl der werkzeuge", async () => {
  // Unter der Grenze: 40 000 kleine Objekte in einem halben Megabyte, ausgewertet rund 7 MB je Antwort.
  const pad = "[" + Array.from({ length: 40000 }, (_, i) => `{"k${i}":1}`).join(",") + "]", name = "n".repeat(200);
  const srv = mcpStandIn({ init: `{"jsonrpc":"2.0","id":1,"result":{"serverInfo":{"name":"${name}"},"pad":${pad}}}`, tools: `{"jsonrpc":"2.0","id":2,"result":{"tools":[{"name":"a"},{"name":"b"},{"name":"c"}],"pad":${pad}}}` });
  const port = await listen(srv);
  try {
    // Die Gegenstelle hält alle sechs zwischen initialize und tools/list fest: was hält der Prozess in diesem Augenblick?
    const out = await apart({ checks: six(port), held: `http://127.0.0.1:${port}` });
    assert.ok(out.kept_mb < 12, `sechs Prüfungen halten zwischen ihren Schritten ${out.kept_mb} MB fest`);
    assert.deepEqual(out.results, Array(6).fill(`ok · ${"n".repeat(80)} · 3 tools · N ms`));               // der Name ist auf 80 Zeichen gekürzt
  } finally { srv.closeAllConnections(); srv.close(); }
});

// Dritte Runde (S3): ein Ereignisstrom (text/event-stream) aus 1 MB Zeilen «data:» waren rund 170 000 gescheiterte
// JSON.parse in einem Zug: 2,8 Sekunden Rechenzeit je Prüfung, knapp eine davon am Stück, und sechs zugleich hielten
// den Dienst neun Sekunden lang fest. Jetzt werden höchstens 64 Datenzeilen ausgewertet.
const TOOLS = '{"jsonrpc":"2.0","id":2,"result":{"tools":[{"name":"a"},{"name":"b"}]}}';
// Ein Strom: erst lines (Zeilen ohne Antwort), dann die Antwort als Datenzeile.
const stream = (lines) => createServer((req, res) => {
  let b = ""; req.on("data", (d) => { b += d; }); req.on("end", () => {
    const method = (/"method":"([^"]+)"/.exec(b) || [])[1] || "";
    if (method.startsWith("notifications/")) { res.writeHead(202); return res.end(); }
    res.writeHead(200, { "Content-Type": "text/event-stream" }); res.end(lines + "data: " + (method === "initialize" ? INIT : TOOLS) + "\n\n");
  });
});

test("mcp-prüfung: aus einem ereignisstrom werden höchstens 64 datenzeilen ausgewertet", async () => {
  // Knapp 1 MB Datenzeilen ohne Inhalt, und mit einem halben; die Antwort steht dahinter, noch unter der Obergrenze für das Gelesene.
  const empty = "data:\n".repeat(Math.floor((MB - 256) / 6)), brace = "data:{\n".repeat(Math.floor((MB - 256) / 7));
  const some = "event: message\n: Kommentar\ndata: {\"jsonrpc\":\"2.0\",\"method\":\"notifications/message\"}\n\n".repeat(21);   // 21 Meldungen vor der Antwort
  const servers = [stream(empty), stream(brace), stream(some), stream("data:\n".repeat(63)), stream("data:\n".repeat(64)), stream("\n".repeat(MB - 4096))];
  const [pEmpty, pBrace, pSome, p63, p64, pBlank] = await Promise.all(servers.map(listen));
  const one = (port) => apart({ checks: [{ kind: "mcp", target: `http://127.0.0.1:${port}/mcp` }] });
  try {
    for (const [what, port] of [["leere Datenzeilen", pEmpty], ["halbe Datenzeilen", pBrace]]) {
      const out = await one(port);
      assert.ok(out.cpu_ms < 400, `1 MB ${what}: die Prüfung kostete ${out.cpu_ms} ms Rechenzeit`);
      assert.deepEqual(out.results, ["off · not an MCP endpoint (200)"], what);
    }
    // Ein ehrlicher Strom mit Meldungen vor der Antwort wird gelesen wie bisher, auch mit 63 Datenzeilen davor; mit 64 nicht mehr.
    assert.deepEqual((await one(pSome)).results, ["ok · demo · 2 tools · N ms"]);
    assert.deepEqual((await one(p63)).results, ["ok · demo · 2 tools · N ms"]);
    assert.deepEqual((await one(p64)).results, ["off · not an MCP endpoint (200)"]);
    // Zeilen, die keine Datenzeilen sind, zählen nicht mit, und kosten auch zu einer Million nichts (die Antwort steht
    // hier am Ende, knapp unter der Obergrenze von 1 MB für das Gelesene).
    const blank = await one(pBlank);
    assert.deepEqual(blank.results, ["ok · demo · 2 tools · N ms"]); assert.ok(blank.cpu_ms < 400, `1 MB leere Zeilen: ${blank.cpu_ms} ms Rechenzeit`);
  } finally { for (const s of servers) { s.closeAllConnections(); s.close(); } }
});

// Die Uhrzeit steht, bevor die Prüfung läuft: stirbt der Dienst mittendrin, ist der Eintrag nicht gleich wieder fällig.
test("dienst anlegen: last_checked ist geschrieben, während die erste prüfung noch läuft", async () => {
  let arrived, release; const reached = new Promise(r => { arrived = r; }), hold = new Promise(r => { release = r; });
  const slow = createServer(async (req, res) => { arrived(); await hold; res.writeHead(204); res.end(); });
  const slowPort = await listen(slow);
  const dir = mkdtempSync(join(tmpdir(), "entrosana-svc-"));
  const { db } = open(join(dir, "hub.sqlite"));
  const now = new Date().toISOString();
  const owner = db.prepare("INSERT INTO actors(kind,email,name,created) VALUES ('email','owner@example.org','Otto',?)").run(now).lastInsertRowid;
  db.prepare("INSERT INTO roles(actor_id, role, granted) VALUES (?, 'owner', ?)").run(owner, now);   // nur der Eigentümer darf 127.0.0.1 eintragen
  const { token } = issueToken(db, owner);
  db.close();
  const port = await freePort();
  const child = spawn(process.execPath, [SERVER], { stdio: "ignore", env: { ...process.env, HOME: dir, PORT: String(port),
    DB_PATH: join(dir, "hub.sqlite"), LOG: join(dir, "api.log"), MAIL_SEND: "/bin/true" } });
  const base = `http://127.0.0.1:${port}`;
  try {
    for (let i = 0; ; i++) { try { await fetch(base + "/api/healthz"); break; } catch { if (i > 600) throw new Error("server did not start"); await new Promise(r => setTimeout(r, 50)); } }
    const pending = fetch(base + "/api/me/services", { method: "POST", headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
      body: JSON.stringify({ name: "langsam", check: `url:http://127.0.0.1:${slowPort}/` }) });
    await reached;                                                    // die Prüfung ist unterwegs und bleibt es, bis release()
    const ro = new DatabaseSync(join(dir, "hub.sqlite"), { readOnly: true });
    const row = ro.prepare("SELECT last_checked, last_state FROM services").get(); ro.close();
    assert.ok(row, "der Eintrag steht noch nicht in der Datenbank");
    assert.ok(row.last_checked, "last_checked ist während der Prüfung noch leer");
    assert.equal(row.last_state, null);                               // das Ergebnis kommt erst danach
    release();
    const r = await pending; assert.equal(r.status, 200);
    const item = (await r.json()).item; assert.equal(item.state, "ok"); assert.match(item.status, /^204 · /);
  } finally { release(); child.kill(); slow.closeAllConnections(); slow.close(); await new Promise(r => setTimeout(r, 150)); rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); }
});
