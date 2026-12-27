// record-growth.test.mjs — die Kette und die Tabellen lassen sich nicht mehr ohne Grenze füllen (2026-12-27, vierte
// Runde, N1; Befund der dritten unabhängigen Prüfung, deren Beweise hier als Tests stehen).
//   Ohne Sitzung: die Grenze von fünf je Stunde zählte je Netzadresse. Mit jeder Anfrage von einer anderen Adresse
//   desselben IPv6-/64 und einem anderen Postfach wurden 600 von 600 Vorschlägen in 0,6 Sekunden angenommen: 1200
//   Zeilen in der Kette, 600 Platzhalter.
import { test } from "node:test";
import assert from "node:assert/strict";
import { up, waitFor } from "./api-stand-in.mjs";

// Adressen aus einem einzigen /64, wie in der Prüfung: jede Anfrage eine andere.
const v6 = (i) => `2001:db8:1:2:${(i >> 16 & 0xffff).toString(16)}:${(i & 0xffff).toString(16)}:${(i * 7 & 0xffff).toString(16)}:1`;
const proposal = (email, more = {}) => ({ email, name: "Anna Meier", title: "Ein Modul", area: "social", summary: "Was es tut.", age_ok: true, ...more });
// n Aufrufe, je 25 zugleich; die Antworten nach Status gezählt.
async function many(n, fn) {
  const by = {};
  for (let i = 0; i < n; i += 25) for (const r of await Promise.all(Array.from({ length: Math.min(25, n - i) }, (_, k) => fn(i + k)))) by[r.s] = (by[r.s] || 0) + 1;
  return by;
}
const kinds = (lines) => { const by = {}; for (const l of lines) by[l.kind] = (by[l.kind] || 0) + 1; return by; };

test("600 vorschläge von 600 adressen eines /64 und 600 postfächern: das netz hat fünf in der stunde", async () => {
  const s = await up();
  try {
    const by = await many(600, (i) => s.call("POST", "/api/contributions", proposal(`v6a${i}@example.org`), undefined, v6(i)));
    assert.deepEqual(by, { 202: 5, 429: 595 });
    await waitFor(() => s.mails().length === 5, "die fünf Briefe");
    await waitFor(() => s.lines().filter((l) => l.kind === "verify.request").length === 5, "die fünf Zeilen zu den Briefen");
    assert.deepEqual(kinds(s.lines().filter((l) => l.kind !== "bootstrap")), { "contribution.received": 5, "verify.request": 5 });
    assert.deepEqual(s.read((db) => [db.prepare("SELECT COUNT(*) n FROM actors WHERE kind = 'email'").get().n, db.prepare("SELECT COUNT(*) n FROM contributions").get().n, db.prepare("SELECT COUNT(*) n FROM verifications").get().n]), [5, 5, 5]);
    // Dasselbe /64 ist auch für die Anmeldung, die Anfrage und den Kontakt verbraucht; das nächste /64 ist ein anderes Netz.
    assert.equal((await s.call("POST", "/api/verify/request", { email: "x1@example.org", purpose: "login", age_ok: true }, undefined, v6(700))).s, 429);
    assert.equal((await s.call("POST", "/api/requests", { name: "Rita", email: "x2@example.org", kind: "module", text: "bitte ein Modul über x" }, undefined, v6(701))).s, 429);
    assert.equal((await s.call("POST", "/api/contact", { name: "Rita", email: "x3@example.org", interest: "x", msg: "hallo" }, undefined, v6(702))).s, 429);
    assert.equal((await s.call("POST", "/api/verify/request", { email: "x4@example.org", purpose: "login", age_ok: true }, undefined, "2001:db8:1:3::1")).s, 202);
  } finally { await s.down(); s.clean(); }
});

test("eine ipv4-adresse zählt wie bisher für sich, auch in ipv6-schreibweise; die suche zählt je netz", async () => {
  const s = await up();
  try {
    const ask = (i, from) => s.call("POST", "/api/verify/request", { email: `p${i}@example.org`, purpose: "login", age_ok: true }, undefined, from);
    for (let i = 0; i < 3; i++) assert.equal((await ask(i, "203.0.113.77")).s, 202);
    for (let i = 3; i < 5; i++) assert.equal((await ask(i, "::ffff:203.0.113.77")).s, 202);
    assert.equal((await ask(5, "203.0.113.77")).s, 429); assert.equal((await ask(6, "::ffff:203.0.113.77")).s, 429); assert.equal((await ask(7, "::FFFF:cb00:714d")).s, 429);
    assert.equal((await ask(8, "203.0.113.78")).s, 202);                                    // die Nachbaradresse ist ein anderes Netz
    // Die Suche: 1200 je Stunde je Netz, und ein /64 ist ein Netz.
    const by = await many(1210, (i) => s.call("GET", "/api/search?q=modul", undefined, undefined, v6(5000 + i)));
    assert.deepEqual(by, { 200: 1200, 429: 10 });
    assert.equal((await s.call("GET", "/api/search?q=modul", undefined, undefined, "2001:db8:1:3::1")).s, 200);
  } finally { await s.down(); s.clean(); }
});
