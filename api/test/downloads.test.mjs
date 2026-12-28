// Dateien herunterladen (2026-12-27, sechste Prüfung, F6): hundert Downloads einer Datei von 50 MB zugleich beendeten den
// Dienst, und ein abgebrochener Download liess seine Datei offen, für immer. Jetzt laufen höchstens vierzig zugleich, der
// nächste bekommt 503 mit «Retry-After», und wer abbricht, gibt seinen Platz und die Datei frei.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readlinkSync } from "node:fs";
import { request } from "node:http";
import { connect } from "node:net";
import { up, waitFor } from "./api-stand-in.mjs";

const MB = 1024 * 1024, SIZE = 20 * MB;
// Ein Download, der nach dem ersten Stück nicht weiterliest: Status, Köpfe und die Verbindung, die er offen hält.
const slow = (s, path) => new Promise((done, bad) => {
  const r = request(s.base + path, { headers: { "CF-Connecting-IP": "203.0.113.9" }, agent: false }, (res) => { res.once("readable", () => { res.read(1); done({ s: res.statusCode, h: res.headers, end: () => r.destroy() }); }); });
  r.on("error", bad); r.end();
});
// Wie oft der Dienst die abgelegten Dateien gerade offen hält (nur auf Linux abzulesen).
const held = (s, name) => { let n = 0; for (const fd of readdirSync(`/proc/${s.child.pid}/fd`)) { try { if (readlinkSync(`/proc/${s.child.pid}/fd/${fd}`).includes(name)) n++; } catch { /* gerade geschlossen */ } } return n; };

test("downloads: vierzig zugleich, der nächste hört wann wieder; wer abbricht, gibt platz und datei frei", { skip: process.platform !== "linux" && "liest /proc" }, async () => {
  const s = await up({ prepare: (_db, { account }) => ({ anna: account("anna@example.org", "Anna Autorin", { page: 1 }) }) });
  try {
    const put = await s.raw("PUT", "/api/me/files", { token: s.anna.token, body: Buffer.concat([Buffer.from("%PDF-1.4\n"), Buffer.alloc(SIZE - 9, 32)]), headers: { "Content-Type": "application/pdf", "X-File-Name": "gross.pdf" } });
    assert.equal(put.s, 201, JSON.stringify(put.j));
    const id = put.j.item.id; assert.equal((await s.call("PATCH", "/api/me/files/" + id, { public: true }, s.anna.token)).s, 200);
    const path = `/api/files/${s.anna.id}/${id}/gross.pdf`;
    const open = await Promise.all(Array.from({ length: 40 }, () => slow(s, path)));
    assert.deepEqual([...new Set(open.map((x) => x.s))], [200]); assert.equal(held(s, "/files/"), 40);
    const next = await s.raw("GET", path); assert.equal(next.s, 503); assert.match(next.j.error, /downloads/);
    const r = await fetch(s.base + path); assert.equal(r.status, 503); assert.equal(r.headers.get("retry-after"), "10"); await r.body.cancel();
    // Der Rest der Plattform antwortet weiter, und wer nur die Köpfe will, braucht keinen Platz.
    assert.equal((await s.call("GET", "/api/healthz")).s, 200); assert.equal((await fetch(s.base + path, { method: "HEAD" })).status, 200);
    for (const x of open) x.end();
    await waitFor(() => held(s, "/files/") === 0, "die Dateien abgebrochener Downloads sind geschlossen", 10000);
    // Zweihundert Abbrüche nacheinander hinterlassen nichts, und ein ganzer Download kommt danach vollständig an.
    for (let i = 1; i <= 5; i++) {
      for (const x of await Promise.all(Array.from({ length: 40 }, () => slow(s, path)))) { assert.equal(x.s, 200, "Runde " + i); x.end(); await new Promise((ok) => setTimeout(ok, 1)); }
      // Die nächste Runde braucht alle vierzig Plätze: ohne dieses Warten bekam sie auf einer beschäftigten Maschine 503 (2026-12-28).
      await waitFor(() => held(s, "/files/") === 0, `nach ${i * 40} Abbrüchen ist nichts offen`, 10000);
    }
    const whole = await fetch(s.base + path); assert.equal(whole.status, 200); assert.equal((await whole.arrayBuffer()).byteLength, SIZE);
    await waitFor(() => held(s, "/files/") === 0, "auch der ganze Download schliesst seine Datei", 10000); assert.ok(s.alive());
  } finally { await s.down(); s.clean(); }
});

// Nachprüfung, S1: wer 45 Anfragen in einem Zug auf eine Leitung legte und auflegte, belegte alle Plätze, bis der Dienst neu startete.
// Node meldet das Ende der Antworten nicht, die beim Auflegen noch anstanden.
test("downloads: viele anfragen in einem zug, dann aufgelegt: alle plätze und dateien sind wieder frei", { skip: process.platform !== "linux" && "liest /proc" }, async () => {
  const s = await up({ prepare: (_db, { account }) => ({ anna: account("anna@example.org", "Anna Autorin", { page: 1 }) }) });
  try {
    const put = await s.raw("PUT", "/api/me/files", { token: s.anna.token, body: Buffer.concat([Buffer.from("%PDF-1.4\n"), Buffer.alloc(SIZE - 9, 32)]), headers: { "Content-Type": "application/pdf", "X-File-Name": "zug.pdf" } });
    assert.equal(put.s, 201, JSON.stringify(put.j));
    const id = put.j.item.id; assert.equal((await s.call("PATCH", "/api/me/files/" + id, { public: true }, s.anna.token)).s, 200);
    const path = `/api/files/${s.anna.id}/${id}/zug.pdf`, u = new URL(s.base);
    for (let i = 1; i <= 2; i++) {
      const line = connect({ host: u.hostname, port: Number(u.port) }); line.on("error", () => {});
      line.write(`GET ${path} HTTP/1.1\r\nHost: ${u.host}\r\nCF-Connecting-IP: 203.0.113.9\r\n\r\n`.repeat(45));
      await waitFor(() => held(s, "/files/") === 40, "vierzig Dateien sind offen, Zug " + i, 10000);
      line.destroy();
      await waitFor(() => held(s, "/files/") === 0, "aufgelegt: keine Datei bleibt offen, Zug " + i, 10000);
    }
    const open = await Promise.all(Array.from({ length: 40 }, () => slow(s, path)));
    assert.deepEqual([...new Set(open.map((x) => x.s))], [200]); for (const x of open) x.end();
    await waitFor(() => held(s, "/files/") === 0, "danach ist nichts offen", 10000); assert.ok(s.alive());
  } finally { await s.down(); s.clean(); }
});
