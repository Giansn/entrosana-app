// erase-account.test.mjs — das eigene Konto löschen, auch ohne je etwas vorgeschlagen zu haben (2026-12-27, abends).
// «Erase my data» auf der Kontoseite führt alle auf /contribute/status, und nur dort steht der Knopf. Bei leerer Liste hörte die Seite aber
// nach «Nothing submitted from this address yet.» auf: wer nie einen Vorschlag geschickt hatte, konnte sein Konto nicht selbst löschen.
// Die Seite läuft im Seitenersatz und spricht mit dem echten Dienst: so ist der ganze Weg geprüft, vom Knopf bis zur Marke, die nicht mehr gilt.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { up, waitFor } from "./api-stand-in.mjs";
import { page } from "./page-stand-in.mjs";

const KEY = "entrosana-app:token", LATER = new Date(Date.now() + 30 * 86400e3).toISOString();
const s = await up({ prepare: (_db, { account }) => ({ anna: account("anna@example.org", "Anna Meier"), bea: account("bea@example.org", "Bea Frei"), olga: account("olga@example.org", "Olga Keller", { role: "owner" }) }) });
after(async () => { await s.down(); s.clean(); });

async function status(who, standing) {
  const asked = [];
  // Jede Anfrage der Seite geht an den Dienst, mit der Marke, die die Seite selbst mitschickt.
  const pass = async (req) => { const r = await s.call(req.method, req.url, req.body, (req.headers.Authorization || "").replace(/^Bearer /, "")); return [r.s, r.j]; };
  const p = await page({ script: "assets/status.js", hosts: ["status"], store: { "entrosana-todo-demo:v3": "{}", "entrosana-app:v1": "{}", [KEY]: JSON.stringify({ token: who.token, expires: LATER, id: who.id, email: who.email, standing }) },
    globals: { confirm: (text) => { asked.push(text); return true; } }, api: { "GET /api/contributions": pass, "DELETE /api/me": pass } });
  await waitFor(() => p.withText(/^Nothing submitted from this address yet\.$/)[0], "die leere Liste");
  assert.deepEqual(p.errors, []);
  return { p, asked, button: () => p.withText(/^Erase my data$/).find((n) => n.tag === "button") };
}

test("konto löschen: wer nie etwas vorgeschlagen hat, sieht den knopf, löscht das konto, und die marke gilt nicht mehr", async () => {
  assert.equal((await s.call("GET", "/api/me", undefined, s.anna.token)).s, 200);
  const { p, asked, button } = await status(s.anna, "collector");
  assert.ok(button(), "der Knopf «Erase my data» fehlt"); assert.ok(p.withText(/^Download my data$/)[0], "ohne den Weg, die Daten vorher zu holen");
  assert.equal(p.all((n) => n.type === "checkbox").length, 0, "die Seite fragt nach einem Modul, das es nicht gibt");
  button().fire("click"); await waitFor(() => p.withText(/^Your account is erased\.$/)[0], "die Bestätigung");
  // Projekte und Record Trail bleiben im Browser liegen, und die Seite sagt es (2026-12-28: «Your data is gone.» stimmte nicht).
  assert.ok("entrosana-todo-demo:v3" in p.storage && "entrosana-app:v1" in p.storage); assert.ok(p.withText(/^What this browser has kept, such as projects and the record trail, is still here\. To remove it, delete the data of entrosana\.app in your browser's settings\.$/)[0]); assert.doesNotMatch(p.text(), /data is gone/);
  assert.equal(asked.length, 1, "gelöscht ohne Rückfrage"); assert.match(asked[0], /^anna@example\.org\n\nErase your data now\? This cannot be undone\./, "die Frage nennt das Konto"); assert.deepEqual(p.calls.at(-1).body, { account: "anna@example.org", keep: [], remove: [] });
  assert.equal(KEY in p.storage, false, "die Marke liegt noch im Browser");
  assert.equal((await s.call("GET", "/api/me", undefined, s.anna.token)).s, 401);
  const left = s.read((db) => db.prepare("SELECT email, name FROM actors WHERE id=?").get(s.anna.id));
  assert.ok(!/anna|meier/i.test(JSON.stringify(left)), "im Konto steht noch " + JSON.stringify(left));
});

test("konto löschen: der dienst löscht nur das konto, das die anfrage nennt, und nur, wenn es das der anmeldung ist; davor fragt er nichts anderes", async () => {
  // Eine Seite, die noch das Skript von vor dem 28.12.2026 hat, nennt keines. Mit der Anmeldung von jemand anderem löschte sie dessen Konto, bis jemand sie neu lädt.
  // Darum rät ihr die Absage genau das, mit einem Satz, den schon das Wörterbuch einer solchen Seite hat («reload the page», auf Deutsch «laden Sie die Seite neu»).
  const NO = "account (in the JSON body) must be the e-mail address of this sign-in", ask = (body) => s.call("DELETE", "/api/me", body, s.bea.token), fresh = (since) => s.read((db) => db.prepare("UPDATE actor_tokens SET created = ? WHERE actor_id = ?").run(new Date(Date.now() - since).toISOString(), s.bea.id));
  for (const age of [0, 20 * 60e3]) { fresh(age);   // auch mit einer alten Anmeldung zuerst diese Absage: sonst ginge erst ein neuer Link ins fremde Postfach
    for (const [why, body] of [["keines", { keep: [], remove: [] }], ["gar kein Inhalt", undefined], ["das Konto einer anderen Person", { account: s.anna.email }], ["die Nummer", { account: s.bea.id }], ["eine Liste", { account: [s.bea.email] }], ["leer", { account: "" }], ["null", null]]) {
      const r = await ask(body); assert.deepEqual([r.s, r.j.error, (r.say || {}).key, r.j.fresh_required], [409, NO, "msg.proposal.step", undefined], why);
    }
  }
  assert.equal((await ask({ account: s.bea.email })).j.fresh_required, true, "danach gilt die Frage nach der frischen Anmeldung wie bisher"); fresh(0);
  assert.equal((await s.call("GET", "/api/me", undefined, s.bea.token)).j.email, s.bea.email, "das Konto steht noch, und die Anmeldung gilt");
  assert.equal((await ask({ account: s.bea.email })).s, 200); assert.equal((await s.call("GET", "/api/me", undefined, s.bea.token)).s, 401);
});

test("konto löschen: das inhaberkonto liest, warum es hier nicht geht, und hat keinen knopf", async () => {
  const { p, button } = await status(s.olga, "owner");
  assert.ok(p.withText(/^The owner account cannot erase itself\./)[0]); assert.equal(!!button(), false);
});
