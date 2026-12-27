// age-required.test.mjs — wo die Bestätigung des Alters fehlt, trägt die Antwort das Feld «age_required» (2026-12-27,
// vierte Runde, N9; aus der Nachprüfung der Seiten). Die Einladung trug es schon (409); der Vorschlag ohne Sitzung
// antwortete 400 nur mit dem englischen Satz, und die Seite musste ihn lesen, um die Frage zu zeigen.
import { test } from "node:test";
import assert from "node:assert/strict";
import { up } from "./api-stand-in.mjs";

const ASK = { error: "confirm that you are 13 or older, or register on behalf of a younger learner", age_required: true };
const proposal = (email, more = {}) => ({ email, name: "Anna Meier", title: "Ein Modul", area: "social", summary: "Was es tut.", ...more });

test("ohne die bestätigung des alters: 400 mit dem satz und dem feld age_required, beim vorschlag und bei der anmeldung", async () => {
  const s = await up({ prepare: (db, { account }) => ({ anna: account("anna@example.org", "Anna Meier"), bea: account("bea@example.org", "Bea Beispiel") }) });
  try {
    // Der Vorschlag ohne Sitzung, mit jedem Wert, der nicht true ist; und mit der Sitzung eines anderen Kontos.
    for (const age_ok of [undefined, false, "true", 1, null]) { const r = await s.call("POST", "/api/contributions", proposal("neu@example.org", { age_ok })); assert.deepEqual([r.s, r.j], [400, ASK], JSON.stringify(age_ok)); }
    const other = await s.call("POST", "/api/contributions", proposal("neu@example.org"), s.bea.token);
    assert.deepEqual([other.s, other.j], [400, ASK]);
    // Die Anmeldung: derselbe Satz, dasselbe Feld.
    const signIn = await s.call("POST", "/api/verify/request", { email: "neu@example.org", purpose: "login" });
    assert.deepEqual([signIn.s, signIn.j], [400, ASK]);
    // Nichts ist entstanden, und keine Grenze ist verbraucht: mit der Bestätigung geht beides.
    assert.deepEqual(s.read((db) => [db.prepare("SELECT COUNT(*) n FROM contributions").get().n, db.prepare("SELECT COUNT(*) n FROM verifications").get().n, db.prepare("SELECT COUNT(*) n FROM actors WHERE email = 'neu@example.org'").get().n]), [0, 0, 0]);
    assert.equal(s.mails().length, 0);
    // Wer mit der Adresse des Vorschlags angemeldet ist, wird nicht gefragt (die Frage ist beim Anmelden beantwortet).
    assert.equal((await s.call("POST", "/api/contributions", proposal("anna@example.org"), s.anna.token)).s, 202);
    const ok = await s.call("POST", "/api/contributions", proposal("neu@example.org", { age_ok: true }));
    assert.deepEqual([ok.s, ok.j.age_required], [202, undefined]);
  } finally { await s.down(); s.clean(); }
});

test("die einladung fragt wie bisher: 409 mit demselben satz und feld, und der verweis bleibt gültig", async () => {
  const s = await up({ prepare: (db, { account }) => ({ anna: account("anna@example.org", "Anna Meier") }) });
  try {
    assert.equal((await s.call("POST", "/api/me/invites", { email: "gast@example.net" }, s.anna.token)).s, 200);
    const token = await s.link("gast@example.net");
    const first = await s.call("GET", "/api/verify?token=" + token);
    assert.deepEqual([first.s, first.j], [409, ASK]);
    const second = await s.call("GET", "/api/verify?token=" + token + "&age_ok=1");
    assert.equal(second.s, 200); assert.ok(second.j.token);
  } finally { await s.down(); s.clean(); }
});
