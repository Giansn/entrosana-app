// hooks-log.test.mjs — der Schlüssel eines Lebenszeichens steht nicht im Anfrageprotokoll des Dienstes (dritte Runde,
// 2026-12-27, Punkt S13). Die Adresse eines Lebenszeichens ist /api/hooks/<schlüssel>, und das Protokoll schrieb den
// Pfad jeder Anfrage ganz: jeder Schlüssel stand dort bei jeder Meldung im Klartext, und wer das Protokoll liest,
// hätte im Namen jedes Dienstes melden können. Jetzt steht dort «/api/hooks/-». Durch den echten Dienst.
import { test } from "node:test";
import assert from "node:assert/strict";
import { api } from "./services-api.mjs";

test("lebenszeichen: nach einer meldung steht kein schlüssel im protokoll des dienstes", async () => {
  let s = null;
  try {
    s = await api({ prepare: ({ account }) => ({ user: account("nutzerin@example.org") }) });
    const made = await s.call(s.user, "POST", "/api/me/services", { name: "nachtlauf", check: "webhook:" });
    assert.equal(made.s, 200);
    const path = new URL(made.j.hook_url).pathname, key = path.slice("/api/hooks/".length);
    assert.match(key, /^[A-Za-z0-9_-]{20,80}$/);
    // Melden, wie es ein Dienst tut: GET mit Statustext, POST mit Rumpf. Dazu, was danebengehen kann: ein Zeichen zu
    // viel, ein fremder Schlüssel, ein angehängter Pfad, Grossschreibung, und ein Ziel, das gar kein Pfad ist.
    const wrong = key.slice(0, -4) + "XXXX", calls = {};
    for (const [label, method, target, body] of [["GET", "GET", path + "?status=ok"], ["POST", "POST", path, { status: "fertig" }], ["falscher Schlüssel", "GET", "/api/hooks/" + wrong],
      ["angehängt", "GET", path + "/mehr"], ["gross", "GET", "/API/HOOKS/" + key], ["kein Pfad", "GET", "//fremd.example/api/hooks/" + key]]) calls[label] = (await s.call(null, method, target, body)).s;
    assert.deepEqual(calls, { GET: 200, POST: 200, "falscher Schlüssel": 404, "angehängt": 404, gross: 404, "kein Pfad": 400 });
    assert.equal((await s.call(s.user, "GET", "/api/me/services")).j.items[0].state, "ok");               // die Meldungen sind angekommen
    await new Promise((r) => setTimeout(r, 100));
    const log = s.log(), lines = log.trim().split("\n").map((l) => JSON.parse(l)).filter((l) => l.m);
    for (const secret of [key, wrong, key.slice(0, 12), key.slice(-12)]) assert.ok(!log.includes(secret), "im Protokoll steht ein Schlüssel oder ein Stück davon");
    // Die sechs Anfragen stehen mit ihrem Ergebnis da, nur ohne Schlüssel; andere Pfade bleiben, wie sie sind.
    assert.deepEqual(lines.filter((l) => /hooks/i.test(l.p)).map((l) => [l.m, l.p, l.s]), [["GET", "/api/hooks/-", 200], ["POST", "/api/hooks/-", 200], ["GET", "/api/hooks/-", 404], ["GET", "/api/hooks/-", 404], ["GET", "/api/hooks/-", 404], ["GET", "//fremd.example/api/hooks/-", 400]]);
    assert.deepEqual(lines.filter((l) => l.p === "/api/me/services").map((l) => [l.m, l.s]), [["POST", 200], ["GET", 200]]);
  } finally { if (s) await s.stop(); }
});
