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
    // Dasselbe /64 ist auch für die Anfrage und den Kontakt verbraucht; die Anmeldung zählt seit der fünften Prüfung für sich.
    assert.equal((await s.call("POST", "/api/verify/request", { email: "x1@example.org", purpose: "login", age_ok: true }, undefined, v6(700))).s, 202);
    assert.equal((await s.call("POST", "/api/requests", { name: "Rita", email: "x2@example.org", kind: "module", text: "bitte ein Modul über x" }, undefined, v6(701))).s, 429);
    assert.equal((await s.call("POST", "/api/contact", { name: "Rita", email: "x3@example.org", interest: "x", msg: "hallo" }, undefined, v6(702))).s, 429);
    // Das nächste /64 ist ein anderes Netz; derselbe Anschluss (die ersten 48 Bit) hat zusammen fünfzehn.
    const more = await many(40, (i) => s.call("POST", "/api/requests", { name: "Rita", email: `x${i + 10}@example.org`, kind: "module", text: "bitte ein Modul über x" }, undefined, `2001:db8:1:${(i + 16).toString(16)}::1`));
    assert.deepEqual(more, { 202: 10, 429: 30 });
    assert.equal((await s.call("POST", "/api/requests", { name: "Rita", email: "y@example.org", kind: "module", text: "bitte ein Modul über x" }, undefined, "2001:db8:2:3::1")).s, 202);
  } finally { await s.down(); s.clean(); }
});

// Fünfte Prüfung: eine Klasse hinter einem Anschluss bekam 5 von 25 Anmeldelinks. Jetzt fünf je Anschluss und dreissig
// weitere, die alle Anschlüsse teilen; ein einzelner Anschluss braucht nie alle sechzig Briefe der Stunde auf.
test("anmeldung: eine klasse hinter einem anschluss kommt hinein, und ein anschluss sperrt die anderen nicht aus", async () => {
  const s = await up();
  try {
    const ask = (i, from, name = "schule") => s.call("POST", "/api/verify/request", { email: `${name}${i}@example.org`, purpose: "login", age_ok: true }, undefined, from);
    assert.deepEqual(await many(25, (i) => ask(i, "203.0.113.77")), { 202: 25 });
    // Ein Anschluss mit einem ganzen /48: aus 200 Netzen darin zusammen fünf und der Rest des geteilten Topfs (30 − 20).
    assert.deepEqual(await many(200, (i) => ask(i, `2001:db8:7:${i.toString(16)}::1`, "flut")), { 202: 15, 429: 185 });
    // Der geteilte Topf ist leer, der Topf aller Briefe nicht: jeder andere Anschluss hat noch seine fünf.
    for (const from of ["198.51.100.7", "2001:db8:8::1"]) assert.deepEqual(await many(8, (i) => ask(i, from, "x" + from.length)), { 202: 5, 429: 3 });
    assert.equal(s.mails().length, 50);
    assert.equal(s.lines().filter((l) => l.kind === "mail.capped").length, 0);
  } finally { await s.down(); s.clean(); }
});

test("anmeldung: höchstens drei links in 20 minuten an ein postfach, und jeder davon geht", async () => {
  const s = await up();
  try {
    const ask = () => s.call("POST", "/api/verify/request", { email: "vera@example.org", purpose: "login", age_ok: true });
    for (let i = 0; i < 3; i++) assert.equal((await ask()).s, 202);
    const r = await ask(); assert.equal(r.s, 429); assert.equal(r.j.reason, "address"); assert.match(r.j.error, /^three sign-in links went to this address within 20 minutes/);
    // Wer für eine fremde Adresse fragt, hat ihr damit gültige Links ins Postfach gelegt: die Person kommt mit jedem hinein.
    const links = s.mails().filter((m) => m.to === "vera@example.org").map((m) => /verify=([A-Za-z0-9_-]{20,})/.exec(m.text)[1]);
    assert.equal(links.length, 3);
    for (const token of links) assert.equal((await s.call("GET", "/api/verify?token=" + token)).s, 200);
  } finally { await s.down(); s.clean(); }
});

// Fünfte Prüfung, R4: 42 000 Suchen aus einem /48 füllten die gemeinsame Tabelle, und jedes neue Netz bekam 429, auch
// an der Anmeldung. Hier genügen etwas mehr als die Plätze, die die Suche jetzt für sich hat.
test("suche: eine flut aus vielen netzen sperrt niemanden aus, weder an der suche noch an den formularen", async () => {
  const s = await up();
  try {
    assert.deepEqual(await many(10500, (i) => s.call("GET", "/api/search?q=modul", undefined, undefined, `2001:db8:${(i >> 8).toString(16)}:${(i & 255).toString(16)}::1`)), { 200: 10500 });
    assert.equal((await s.call("GET", "/api/search?q=modul", undefined, undefined, "198.51.100.9")).s, 200);
    assert.equal((await s.call("POST", "/api/verify/request", { email: "neu@example.org", purpose: "login", age_ok: true }, undefined, "198.51.100.9")).s, 202);
    assert.equal((await s.call("POST", "/api/requests", { name: "Rita", email: "neu@example.org", kind: "module", text: "bitte ein Modul über x" }, undefined, "198.51.100.9")).s, 202);
  } finally { await s.down(); s.clean(); }
});

test("eine ipv4-adresse zählt wie bisher für sich, auch in ipv6-schreibweise; die suche zählt je netz", async () => {
  const s = await up();
  try {
    const ask = (i, from) => s.call("POST", "/api/requests", { name: "Rita", email: `p${i}@example.org`, kind: "module", text: "bitte ein Modul über x" }, undefined, from);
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

//   Mit vielen Netzen statt einem /64 hielt nur noch der Topf der Briefe: war er leer, schrieb jede weitere
//   Anmeldeanfrage eine Zeile «mail.capped», und jeder weitere Vorschlag blieb mit Platzhalter und Zeile liegen.
const rows = (s) => s.read((db) => Object.fromEntries(["actors", "contributions", "verifications", "requests"].map((t) => [t, db.prepare(`SELECT COUNT(*) n FROM ${t}${t === "actors" ? " WHERE kind = 'email'" : ""}`).get().n])));

test("600 vorschläge aus 600 netzen: ist der topf der briefe leer, wird abgewiesen, bevor etwas entsteht", async () => {
  const s = await up();
  try {
    const by = await many(600, (i) => s.call("POST", "/api/contributions", proposal(`n${i}@example.org`)));
    assert.deepEqual(by, { 202: 60, 429: 540 });
    assert.equal(s.mails().length, 60);                                                   // die Antwort wartet auf den Brief
    assert.deepEqual(kinds(s.lines().filter((l) => l.kind !== "bootstrap")), { "contribution.received": 60, "verify.request": 60, "mail.capped": 1 });
    assert.equal(s.lines().find((l) => l.kind === "mail.capped").text, "global mail cap 60/h reached, verification not sent");
    assert.deepEqual(rows(s), { actors: 60, contributions: 60, verifications: 60, requests: 0 });
    // Die Absage sagt, woran es liegt, und sie hat weder das Netz noch das Postfach etwas gekostet: nichts wurde hinzugefügt.
    const r = await s.call("POST", "/api/contributions", proposal("spaeter@example.org"), undefined, "198.51.100.7");
    assert.deepEqual([r.s, r.j], [429, { error: "too many proposals this hour; try again later" }]);
    // Die Anmeldung hat ihren eigenen Topf und geht weiter.
    assert.equal((await s.call("POST", "/api/verify/request", { email: "spaeter@example.org", purpose: "login", age_ok: true }, undefined, "198.51.100.7")).s, 202);
  } finally { await s.down(); s.clean(); }
});

test("600 anmeldeanfragen aus 600 netzen: 60 briefe, eine zeile «mail.capped», nicht 540", async () => {
  const s = await up();
  try {
    const by = await many(600, (i) => s.call("POST", "/api/verify/request", { email: `a${i}@example.org`, purpose: "login", age_ok: true }));
    assert.deepEqual(by, { 202: 60, 429: 540 });
    assert.equal(s.mails().length, 60);
    assert.deepEqual(kinds(s.lines().filter((l) => l.kind !== "bootstrap")), { "verify.request": 60, "mail.capped": 1 });
    assert.equal(s.lines().find((l) => l.kind === "mail.capped").text, "sign-in mail cap 60/h reached, verification not sent");
    assert.deepEqual(rows(s), { actors: 0, contributions: 0, verifications: 60, requests: 0 });
    const r = await s.call("POST", "/api/verify/request", { email: "spaeter@example.org", purpose: "login", age_ok: true }, undefined, "198.51.100.7");
    assert.deepEqual([r.s, r.j], [429, { error: "too many sign-in requests this hour; try again later" }]);
    // Der andere Topf ist unberührt, und er bekommt seine eigene Zeile, wenn er leer ist: eine je Art.
    assert.equal((await s.call("POST", "/api/contributions", proposal("spaeter@example.org"), undefined, "198.51.100.7")).s, 202);
  } finally { await s.down(); s.clean(); }
});

test("600 anfragen aus 600 netzen: 200 werden in einer stunde gespeichert", async () => {
  const s = await up();
  try {
    const by = await many(600, (i) => s.call("POST", "/api/requests", { name: "Rita", email: `r${i}@example.org`, kind: "module", text: "bitte ein Modul über x" }));
    assert.deepEqual(by, { 202: 200, 429: 400 });
    assert.deepEqual(rows(s), { actors: 0, contributions: 0, verifications: 0, requests: 200 });
    // Briefe gehen, solange ihr Topf reicht (60 Anfragen, je zwei Briefe); gespeichert und gelesen wird jede der 200.
    await waitFor(() => s.lines().filter((l) => l.kind === "request.mail").length === 60, "die Zeilen zu den Briefen ans Team");
    await waitFor(() => s.mails().length === 120, "die 120 Briefe");
    assert.deepEqual(kinds(s.lines().filter((l) => l.kind !== "bootstrap")), { "request.received": 200, "request.mail": 60 });
    // Das Kontaktformular speichert nichts und behält seine Grenzen: es ist vom Topf der Briefe abhängig, der jetzt leer ist.
    const c = await s.call("POST", "/api/contact", { name: "Rita", email: "kontakt@example.org", interest: "x", msg: "hallo" }, undefined, "198.51.100.8");
    assert.deepEqual([c.s, c.j], [429, { error: "mail cap reached; try again later" }]);
  } finally { await s.down(); s.clean(); }
});
