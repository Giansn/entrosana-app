// export-long.test.mjs — der Dienst mit einem langen Export (2026-12-27, vierte Runde, N2; Befund der dritten
// unabhängigen Prüfung, deren Beweis hier als Test steht).
//   Ein Konto mit 400 000 eigenen Zeilen in der Kette fragte nach seinem Export: 200 in 1,7 Sekunden, 53 MB Antwort,
//   der Speicher des Dienstes von 70 auf 574 MB (er darf 256 haben), und solange antwortete er niemandem.
// Dass der Text Zeichen für Zeichen derselbe ist wie zuvor, prüft export-pieces.test.mjs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { spawn } from "node:child_process";
import { up, waitFor } from "./api-stand-in.mjs";

const hwm = (pid) => { try { return Number(/VmHWM:\s+(\d+) kB/.exec(readFileSync(`/proc/${pid}/status`, "utf8"))[1]) / 1024; } catch { return null; } };
// Ein anderer Besucher, in einem eigenen Prozess (dieser hier ist mit dem Empfang des Exports beschäftigt): fragt alle
// zehn Millisekunden den Zustand ab, bis seine Eingabe schliesst, und nennt dann zu jeder Frage Beginn und Wartezeit.
const VISITOR = `const base = process.argv[1], waits = []; let on = true; process.stdin.on("data", () => {}); process.stdin.on("end", () => { on = false; });
(async () => { while (on) { const t = Date.now(); let ok = false; try { ok = (await fetch(base + "/api/healthz")).ok; } catch {} waits.push([t, Date.now() - t, ok]); await new Promise((r) => setTimeout(r, 10)); } console.log(JSON.stringify(waits)); })();`;

test("ein konto mit 400 000 zeilen bekommt seinen ganzen export; der speicher bleibt begrenzt, und andere werden bedient", async () => {
  const N = 400000;
  const s = await up({ prepare: (db, { account, now }) => {
    const wera = account("wera@example.org", "Wera Writer"), otto = account("otto@example.org", "Otto Other");
    const t0 = Date.parse(now);
    db.exec("BEGIN");
    const ins = db.prepare("INSERT INTO audit(prev,hash,t,kind,actor_id,resource,text) VALUES ('',?,?,'profile.update',?,?,'profile fields set: about')");
    for (let i = 0; i < 1000; i++) ins.run("alt" + i, new Date(t0 - 86400e3 - i).toISOString(), wera.id, "actor:" + wera.id);          // aus der Zeit vor dem Konto
    for (let i = 0; i < N; i++) { ins.run("w" + i, new Date(t0 + i).toISOString(), wera.id, "actor:" + wera.id); if (i % 400 === 0) ins.run("o" + i, new Date(t0 + i).toISOString(), otto.id, "actor:" + otto.id); }
    db.exec("COMMIT"); db.exec("PRAGMA wal_checkpoint(TRUNCATE)");
    return { wera, otto };
  } });
  try {
    assert.equal((await s.call("GET", "/api/healthz")).s, 200);
    const visitor = spawn(process.execPath, ["-e", VISITOR, s.base], { stdio: ["pipe", "pipe", "inherit"] }); let said = ""; visitor.stdout.on("data", (d) => { said += d; });
    const closed = new Promise((r) => visitor.once("close", r));
    let before, t0, res, text, t1, ms;
    try {
      await waitFor(() => s.log().filter((l) => l.p === "/api/healthz").length >= 5, "der andere Besucher fragt");
      before = hwm(s.child.pid);
      t0 = Date.now();
      res = await fetch(s.base + "/api/me/export", { headers: { Authorization: "Bearer " + s.wera.token, "CF-Connecting-IP": "203.0.113.50" } });
      text = await res.text(); t1 = Date.now(); ms = t1 - t0;
      visitor.stdin.end(); await closed;
    } finally { visitor.kill(); await closed; }                                             // auch wenn der Dienst unterwegs endet: der Besucher bleibt nicht zurück
    const asked = JSON.parse(said).filter(([t]) => t >= t0 && t <= t1); const waits = asked.map(([, w]) => w), during = waits.length;
    assert.ok(asked.every(([, , ok]) => ok));
    assert.equal(res.status, 200);
    assert.equal(res.headers.get("content-disposition"), `attachment; filename="entrosana-export-${s.wera.id}.json"`);
    assert.equal(res.headers.get("content-type"), "application/json; charset=utf-8"); assert.equal(res.headers.get("cache-control"), "no-store");
    // Ganz und gültig: jede der 400 000 Zeilen, dazu die Zeile dieses Exports, in der Folge der Kette; nichts aus der Zeit davor, nichts von anderen.
    const out = JSON.parse(text);
    assert.deepEqual(Object.keys(out), ["exported", "actor", "contributions", "applications", "requests", "journal", "invites", "services", "files", "points", "modules", "audit", "tokens", "portfolio", "hold"]);
    assert.equal(out.audit.length, N + 1);
    assert.deepEqual([out.audit.at(-1).kind, out.audit.at(-1).text], ["export", "self-service export"]);
    let last = 0; for (const l of out.audit) { assert.ok(l.seq > last && l.resource === "actor:" + s.wera.id && l.t >= out.actor.created, JSON.stringify(l)); last = l.seq; }
    assert.equal(out.actor.email, "wera@example.org"); assert.equal(out.tokens.length, 1);
    // Der Speicher des Dienstes (vorher wuchs er für diesen Export um 500 MB) und die anderen Anfragen (vorher wartete
    // jede, bis der Export fertig gerechnet war): beides zusammen genannt, damit eine Absage alles sagt.
    const after = hwm(s.child.pid), longest = Math.max(0, ...waits), wrong = [];
    if (before !== null && !(after - before < 150)) wrong.push(`der Dienst wuchs von ${Math.round(before)} auf ${Math.round(after)} MB`);
    if (!(during >= 10)) wrong.push(`nur ${during} andere Anfragen wurden beantwortet, während der Export lief (${ms} ms)`);
    if (!(longest < 400)) wrong.push(`eine andere Anfrage wartete ${longest} ms`);
    assert.deepEqual(wrong, []);
    // Ein kleines Konto daneben: dieselbe Antwort wie zuvor (hier nur die Form; Zeichen für Zeichen prüft der Test oben).
    const small = await s.call("GET", "/api/me/export", undefined, s.otto.token);
    assert.equal(small.s, 200); assert.equal(small.j.audit.length, N / 400 + 1);
    console.log(`# export: ${(text.length / 1048576).toFixed(1)} MB in ${ms} ms; Speicher des Dienstes ${before === null ? "?" : Math.round(before)} → ${after === null ? "?" : Math.round(after)} MB; ${during} andere Anfragen währenddessen, die längste wartete ${Math.max(...waits)} ms`);
  } finally { await s.down(); s.clean(); }
});

test("export: bricht die gegenseite ab, hört der dienst auf zu lesen, und er lebt", async () => {
  const s = await up({ prepare: (db, { account, now }) => {
    const wera = account("wera@example.org", "Wera Writer");
    db.exec("BEGIN"); const ins = db.prepare("INSERT INTO audit(prev,hash,t,kind,actor_id,resource,text) VALUES ('',?,?,'profile.update',?,?,'profile fields set: about')");
    for (let i = 0; i < 60000; i++) ins.run("w" + i, new Date(Date.parse(now) + i).toISOString(), wera.id, "actor:" + wera.id);
    db.exec("COMMIT");
    return { wera };
  } });
  try {
    const stop = new AbortController();
    const res = await fetch(s.base + "/api/me/export", { headers: { Authorization: "Bearer " + s.wera.token }, signal: stop.signal });
    const reader = res.body.getReader(); await reader.read(); stop.abort();
    await assert.rejects(reader.read());
    assert.equal((await s.call("GET", "/api/healthz")).s, 200);
    const again = await s.call("GET", "/api/me/export", undefined, s.wera.token);
    assert.equal(again.s, 200); assert.equal(again.j.audit.length, 60000 + 2);
    assert.ok(s.alive()); assert.equal(s.log().filter((l) => l.ev === "error").length, 0);
  } finally { await s.down(); s.clean(); }
});
