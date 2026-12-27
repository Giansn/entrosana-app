// after-the-answer.test.mjs — was nach einer Antwort noch läuft, beendet den Dienst nicht (2026-12-27, vierte Runde, N3;
// Befund der dritten unabhängigen Prüfung).
//   Ein Brief geht hinaus, wenn die Anfrage schon beantwortet ist. Kam er zurück, während das nächtliche Aufräumen die
//   Datenbank hielt, warf seine Zeile für die Kette «database is locked» in einem Aufruf, an dem keine Anfrage mehr
//   hing: eine unbehandelte Ablehnung, und der Dienst endete mit Code 1 (und mit ihm jede Stundengrenze im Speicher).
//   Liess sich der Mailbefehl gar nicht starten (keine freie Dateinummer), endete der Dienst an dessen «error».
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { open } from "../db.mjs";
import { up, waitFor } from "./api-stand-in.mjs";

const REQUEST = { name: "Eva Muster", kind: "other", text: "Eine Anfrage mit genug Worten." };

test("ein brief, der während einer schreibsperre zurückkommt, beendet den dienst nicht", async () => {
  // Der Brief an das Team ist unterwegs (der Mailbefehl wartet), die Antwort auf die Anfrage ist schon draussen. Kommt er
  // zurück, während jemand anderes die Datenbank länger sperrt, als der Dienst wartet (fünf Sekunden; im Betrieb war es
  // das Aufräumen), dann wirft die Zeile «request.mail» in einem Aufruf, an dem keine Anfrage mehr hängt.
  const s = await up({ env: (dir) => ({ MAIL_HOLD: join(dir, "hold") }) });
  try {
    writeFileSync(join(s.dir, "hold"), "");
    const r = await s.call("POST", "/api/requests", { ...REQUEST, email: "eva@example.net" });
    assert.equal(r.s, 202);
    const { db } = open(join(s.dir, "hub.sqlite")); db.exec("BEGIN IMMEDIATE");
    let first;
    try {
      rmSync(join(s.dir, "hold"));
      first = await Promise.race([s.exited.then((e) => ({ exited: e })), waitFor(() => s.log().find((l) => l.ev === "error" && l.where), "der Fehler im Protokoll des Dienstes").then((l) => ({ logged: l }))]);
    } finally { db.exec("ROLLBACK"); db.close(); }
    assert.ok(!first.exited, `der Dienst endete mit Code ${first.exited && first.exited.code}: ${(/Error: [^\n]*/.exec(s.said()) || [s.said().slice(-200)])[0]}`);
    assert.deepEqual({ where: first.logged.where, err: first.logged.err }, { where: "request.mail", err: "database is locked" });
    await waitFor(() => s.mails().length === 2, "beide Briefe sind hinaus");
    // Der Dienst lebt und arbeitet weiter: die nächste Anfrage bekommt ihre Briefe und ihre Zeilen.
    assert.equal((await s.call("GET", "/api/healthz")).s, 200); assert.ok(s.alive());
    const again = await s.call("POST", "/api/requests", { ...REQUEST, email: "eva2@example.net" });
    assert.equal(again.s, 202);
    assert.equal((await s.line("request.mail", (l) => l.resource === "request:" + again.j.id)).text, "info inbox notified");
    await s.letter("eva2@example.net"); assert.ok(s.alive());
    assert.equal(s.log().filter((l) => l.ev === "error").length, 1);
  } finally { await s.down(); s.clean(); }
});

// Die Grenze für offene Dateien dieses einen Prozesses, über prlimit (util-linux) und /proc: wo es eines davon nicht
// gibt, fällt der Test aus. Gesenkt wird nur die weiche Grenze, damit sie sich wieder heben lässt.
function fileLimit(pid) {
  try {
    const m = /^Max open files\s+(\d+)\s+(\d+|unlimited)/m.exec(readFileSync(`/proc/${pid}/limits`, "utf8"));
    const open = readdirSync(`/proc/${pid}/fd`).length;
    const set = (soft) => execFileSync("prlimit", ["--pid", String(pid), `--nofile=${soft}:${m[2]}`], { stdio: "pipe" });
    set(m[1]);
    return { open, soft: m[1], set };
  } catch { return null; }
}

test("lässt sich der mailbefehl nicht starten, ist das ein gescheiterter brief, und der dienst lebt", async (t) => {
  const s = await up();
  try {
    assert.equal((await s.call("GET", "/api/healthz")).s, 200);
    const limit = fileLimit(s.child.pid);
    if (!limit) return t.skip("ohne prlimit und /proc lässt sich die Grenze für offene Dateien nicht setzen");
    // Zwei Dateinummern frei: genug für eine neue Verbindung, zu wenig für die drei Ströme des Mailbefehls (EMFILE).
    limit.set(limit.open + 2);
    let r, first;
    try {
      r = await s.call("POST", "/api/requests", { ...REQUEST, email: "eva@example.net" });
      first = await Promise.race([s.exited.then((e) => ({ exited: e })), waitFor(() => s.lines().find((l) => l.kind === "request.mail"), "die Zeile «request.mail»").then((l) => ({ line: l }))]);
    } finally { if (s.alive()) limit.set(limit.soft); }
    assert.ok(!first.exited, `der Dienst endete mit Code ${first.exited && first.exited.code}: ${(/Error: [^\n]*/.exec(s.said()) || [s.said().slice(-200)])[0]}`);
    assert.equal(r.s, 202);
    assert.equal(first.line.text, "info mail failed: EMFILE");
    await waitFor(() => s.log().filter((l) => l.ev === "mail.failed").length === 2, "beide Briefe stehen als gescheitert im Protokoll");
    assert.deepEqual(s.log().filter((l) => l.ev === "mail.failed").map((l) => [l.code, l.err]), [[-1, "EMFILE"], [-1, "EMFILE"]]);
    assert.equal(s.log().filter((l) => l.ev === "error").length, 0); assert.equal(s.mails().length, 0);
    // Mit freien Dateinummern geht der nächste Brief wieder hinaus; auch dort, wo die Anfrage auf ihn wartet.
    assert.equal((await s.call("POST", "/api/verify/request", { email: "neu@example.net", purpose: "login", age_ok: true })).s, 202);
    await s.letter("neu@example.net"); assert.ok(s.alive());
  } finally { await s.down(); s.clean(); }
});

test("wartet die anfrage auf den brief, bekommt sie ohne mailbefehl ihre gewohnte absage", async (t) => {
  const s = await up();
  try {
    assert.equal((await s.call("GET", "/api/healthz")).s, 200);
    const limit = fileLimit(s.child.pid);
    if (!limit) return t.skip("ohne prlimit und /proc lässt sich die Grenze für offene Dateien nicht setzen");
    limit.set(limit.open + 2);
    let r;
    try { r = await Promise.race([s.exited.then((e) => ({ exited: e })), s.call("POST", "/api/verify/request", { email: "neu@example.net", purpose: "login", age_ok: true })]); }
    finally { if (s.alive()) limit.set(limit.soft); }
    assert.ok(!r.exited, `der Dienst endete mit Code ${r.exited && r.exited.code}: ${(/Error: [^\n]*/.exec(s.said()) || [s.said().slice(-200)])[0]}`);
    assert.deepEqual([r.s, r.j.error], [502, "mail failed"]);
    assert.equal((await s.line("verify.request")).text, "verification mail failed: EMFILE");
    assert.equal((await s.call("GET", "/api/healthz")).s, 200); assert.ok(s.alive());
  } finally { await s.down(); s.clean(); }
});
