// erase-account.test.mjs — das eigene Konto löschen, auch ohne je etwas vorgeschlagen zu haben (2026-12-27, abends).
// «Erase my data» auf der Kontoseite führt alle auf /contribute/status, und nur dort steht der Knopf. Bei leerer Liste hörte die Seite aber
// nach «Nothing submitted from this address yet.» auf: wer nie einen Vorschlag geschickt hatte, konnte sein Konto nicht selbst löschen.
// Die Seite läuft im Seitenersatz und spricht mit dem echten Dienst: so ist der ganze Weg geprüft, vom Knopf bis zur Marke, die nicht mehr gilt.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { up, waitFor } from "./api-stand-in.mjs";
import { page, sealing } from "./page-stand-in.mjs";

const KEY = "entrosana-app:token", LATER = new Date(Date.now() + 30 * 86400e3).toISOString();
const s = await up({ prepare: (_db, { account }) => ({ anna: account("anna@example.org", "Anna Meier"), bea: account("bea@example.org", "Bea Frei"), berta: account("berta@example.org", "Berta Huber"), cora: account("cora@example.org", "Cora Wyss"), olga: account("olga@example.org", "Olga Keller", { role: "owner" }) }) });
after(async () => { await s.down(); s.clean(); });

// scripts, store, prepare: für den Test des geleerten Browsers läuft auch das Skript der Plattform mit, das ihn leert; yes: die Antwort auf jede Rückfrage.
async function status(who, standing, { scripts = ["assets/status.js"], store = { "entrosana-todo-demo:v3": "{}", "entrosana-app:v1": "{}" }, prepare = null, globals = {}, yes = () => true } = {}) {
  const asked = [];
  // Jede Anfrage der Seite geht an den Dienst, mit der Marke, die die Seite selbst mitschickt.
  const pass = async (req) => { const r = await s.call(req.method, req.url, req.body, (req.headers.Authorization || "").replace(/^Bearer /, "")); return [r.s, r.j]; };
  const p = await page({ script: scripts, hosts: ["status"], path: "/contribute/status", prepare, store: { ...store, [KEY]: JSON.stringify({ token: who.token, expires: LATER, id: who.id, email: who.email, standing }) },
    globals: { confirm: (text) => { asked.push(text); return yes(asked.length); }, ...globals }, api: { "GET /api/contributions": pass, "DELETE /api/me": pass } });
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
  assert.ok("entrosana-todo-demo:v3" in p.storage && "entrosana-app:v1" in p.storage); assert.ok(p.withText(/^What is stored in this browser, such as projects and the record trail, is still here\.$/)[0]); assert.equal(p.withText(/^Clear this browser$/).length, 0, "das Skript, das leert, läuft hier nicht mit: dann gibt es auch keinen Knopf"); assert.doesNotMatch(p.text(), /data is gone/);
  assert.equal(asked.length, 1, "gelöscht ohne Rückfrage"); assert.match(asked[0], /^anna@example\.org\n\nErase your data now\? This cannot be undone\./, "die Frage nennt das Konto"); assert.deepEqual(p.calls.at(-1).body, { account: "anna@example.org", keep: [], remove: [] });
  assert.equal(KEY in p.storage, false, "die Marke liegt noch im Browser");
  assert.equal((await s.call("GET", "/api/me", undefined, s.anna.token)).s, 401);
  const left = s.read((db) => db.prepare("SELECT email, name FROM actors WHERE id=?").get(s.anna.id));
  assert.ok(!/anna|meier/i.test(JSON.stringify(left)), "im Konto steht noch " + JSON.stringify(left));
});

test("konto löschen: der dienst löscht nur das konto, das die anfrage nennt, und nur, wenn es das der anmeldung ist; davor fragt er nichts anderes", async () => {
  // Eine Seite, die noch das Skript von vor dem 28.12.2026 hat, nennt keines. Mit der Anmeldung von jemand anderem löschte sie dessen Konto, bis jemand sie neu lädt.
  const NO = "account must name the account of this sign-in", ask = (body) => s.call("DELETE", "/api/me", body, s.bea.token), fresh = (since) => s.read((db) => db.prepare("UPDATE actor_tokens SET created = ? WHERE actor_id = ?").run(new Date(Date.now() - since).toISOString(), s.bea.id));
  for (const age of [0, 20 * 60e3]) { fresh(age);   // auch mit einer alten Anmeldung zuerst diese Absage: sonst ginge erst ein neuer Link ins fremde Postfach
    for (const [why, body] of [["keines", { keep: [], remove: [] }], ["gar kein Inhalt", undefined], ["das Konto einer anderen Person", { account: s.anna.email }], ["die Nummer", { account: s.bea.id }], ["eine Liste", { account: [s.bea.email] }], ["leer", { account: "" }], ["null", null]]) {
      const r = await ask(body); assert.deepEqual([r.s, r.j.error, (r.say || {}).key, r.j.fresh_required], [409, NO, "msg.signedOut", undefined], why);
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

// Hier läuft auch das Skript der Plattform mit, mit der Leiste und allem, was sie im Browser hält.
const KEPT = { "entrosana-todo-demo:v3": '{"projects":{"x":{"name":"Schulreise"}}}', "entrosana-app:v1": '{"created":null,"projects":{},"records":[{"text":"Seite"}]}', "entrosana-services:v1": '{"items":[{"name":"alt"}]}', "entrosana-app:lang": "en" };
const bar = (body, make) => { const top = make("div", { class: "top__acct" }), a = make("a", { class: "rail__acct" }); for (const c of ["rail__avatar", "rail__acctname", "rail__acctsub"]) a.appendChild(make("span", { class: c })); top.appendChild(a); body.appendChild(top); };
const whole = (who, more = {}) => status(who, "collector", { scripts: ["assets/theme.js", "assets/app.js", "assets/status.js"], store: KEPT, prepare: bar, globals: { crypto: sealing().crypto, TextEncoder, __seeds: {} }, ...more });

// Die Leiste zeigte bis zur nächsten Seite Namen und «Sign out» (2026-12-28).
test("konto löschen: danach ist auch die leiste abgemeldet, der fokus steht auf der überschrift, und projekte und record trail sind noch da", async () => {
  const { p, asked, button } = await whole(s.berta), name = () => p.all((n) => n.className === "rail__acctname")[0].textContent, bars = () => p.all((n) => n.className.includes("rail__authbtn")).map((n) => n.textContent);
  assert.notEqual(name(), "Not signed in"); assert.deepEqual(bars(), ["Sign out"]); button().fire("click"); await waitFor(() => p.withText(/^Your account is erased\.$/)[0], "die Bestätigung");
  assert.equal(name(), "Not signed in"); assert.deepEqual(bars(), ["Login"], "die Leiste zeigt noch die gelöschte Person"); assert.equal(p.focused().tag, "h1"); assert.equal(p.focused().tabIndex, -1);
  for (const k of ["entrosana-todo-demo:v3", "entrosana-services:v1"]) assert.equal(p.storage[k], KEPT[k], k); assert.match(p.storage["entrosana-app:v1"], /"text":"Seite"/); assert.equal(KEY in p.storage, false); assert.deepEqual([asked.length, p.errors], [1, []]);
});

// Wer auch die Projekte weghaben wollte, wurde in die Einstellungen des Browsers geschickt (2026-12-28).
test("konto löschen: ein knopf leert danach den browser", async () => {
  const CLEARED = "entrosana-cleared", { p, asked, button } = await whole(s.cora, { yes: (n) => n !== 2 }), clear = () => p.all((n) => n.tag === "button" && n.textContent === "Clear this browser")[0];
  assert.equal(!!clear(), false, "vor dem Löschen steht der Knopf nicht da"); button().fire("click"); await waitFor(() => p.withText(/^Your account is erased\.$/)[0], "die Bestätigung");
  // Erst nein, dann ja: die Frage sagt, was weg ist, und verspricht keinen Export der Aufzeichnung (ohne Anmeldung zeigt die Plattform sie nicht).
  const before = JSON.stringify(p.storage); clear().click(); assert.equal(JSON.stringify(p.storage), before, "nein, und trotzdem geleert"); assert.ok(clear()); assert.equal(asked.length, 2);
  assert.equal(asked[1], "This deletes all projects and the record trail in this browser for good, including those of other people who used it. They are kept nowhere else. Anything typed and not yet saved in other open tabs of the platform is lost too. It also deletes 1 entry from the earlier version of «Running services» that was never moved to an account.");
  clear().click(); await p.settle(); assert.deepEqual(Object.keys(p.storage), [CLEARED]); assert.equal(!!clear(), false, "der Knopf steht noch da");
  assert.equal(p.focused().textContent, "Everything entrosana.app kept in this browser is deleted. Only the time of the clearing stays, so that «Back» shows nothing from before."); assert.equal(p.focused().tabIndex, -1); assert.equal(p.withText(/is still here/).length, 0);
  assert.ok(p.withText(/^Your account is erased\.$/)[0]); assert.deepEqual(p.errors, []);
});
