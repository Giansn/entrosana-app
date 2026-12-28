// proposal-age.test.mjs — die Altersfrage auf dem Vorschlagsformular (dritte Runde nach der zweiten Prüfung vom
// 2026-12-27, Punkt U8; in der Prüfung der Texte F16).
// Wer einen Vorschlag ohne Konto schickt und den Verweis aus dem Brief öffnet, hat damit ein Konto: bestätigt, ohne dass
// je jemand nach dem Alter gefragt hat. Das Anmeldeformular fragt seit September, die Einladung seit der zweiten Runde;
// dieser dritte Weg zu einem Konto fragte nicht. Jetzt zeigt /contribute/submit, wenn niemand angemeldet ist, denselben
// Satz und dasselbe Feld wie das Anmeldeformular und schickt «age_ok: true» mit; ohne das Häkchen geht nichts hinaus.
// Der Dienst weist einen Vorschlag ohne «age_ok» ab, wenn niemand angemeldet ist (das ist nicht Teil dieser Änderung);
// hält die Seite jemanden für angemeldet und der Dienst nicht, zeigt sie die Frage nach seiner Antwort.
// Vierte Runde (dritte Prüfung, kleiner Punkt): die Seite erkannte die Absage des Dienstes an seinem englischen Satz.
// Der Dienst nennt jetzt daneben das Feld «age_required: true»; die Seite liest das Feld, und der Satz zählt nur noch,
// wenn das Feld ganz fehlt (ein Dienst von vorher).
// Das Skript der Seite läuft im Seitenersatz (page-stand-in.mjs) gegen vorbereitete Antworten des Dienstes.
import { test } from "node:test";
import assert from "node:assert/strict";
import { page } from "./page-stand-in.mjs";

const KEY = "entrosana-app:token", LATER = new Date(Date.now() + 30 * 86400e3).toISOString();
const AGE = /^I am 13 or older\.$/;
async function form({ store = {}, answer = null } = {}) {
  const posts = []; let n = 6;
  const p = await page({ script: "assets/submit.js", hosts: ["submit"], store, api: {
    "POST /api/contributions": (r) => { posts.push(r.body); return answer ? answer(r, posts) : [202, { ok: true, id: ++n, status: "received", mail: true, trail_ok: null }]; } } });
  assert.deepEqual(p.errors, []);
  const f = p.all(x => x.tag === "form")[0], inputs = f.querySelectorAll("input"), by = (type) => inputs.filter(i => i.type === type);
  const fill = () => { by("text")[0].value = "Anna Meier"; by("email")[0].value = "anna@example.org"; by("text")[1].value = "Honest records"; f.querySelectorAll("textarea")[0].value = "What it does, in enough words."; for (const s of f.querySelectorAll("select")) if (!s.value) s.value = "social"; };
  // Die Frage, wie sie gerade im Formular steht (oder nicht): der Satz, das Feld, die Zeile für den Fehler.
  const ask = () => { const label = p.withText(AGE, "span"), box = label.length ? label[0].parentNode.querySelector("input") : null, field = box ? box.closest(".field") : null;
    return { label, box, field, alert: field ? field.querySelectorAll("[role=alert]") : [] }; };
  return { p, posts, f, fill, ask, ...ask(), send: async () => { f.fire("submit"); await p.settle(); } };
}

test("vorschlag ohne konto: das formular fragt nach dem alter wie das anmeldeformular; ohne das häkchen geht nichts hinaus", async () => {
  const k = await form();
  assert.equal(k.label.length, 1, "der Satz des Anmeldeformulars steht nicht auf dem Formular"); assert.equal(k.box.type, "checkbox"); assert.equal(k.box.checked, false);
  assert.ok(k.f.contains(k.field), "die Frage steht nicht im Formular"); assert.notEqual(k.field.hidden, true);
  assert.match(k.field.textContent, /Required: opening the confirmation link creates your account\. The platform stores no age; it only asks\./);
  // Die Zeile für den Fehler: von Anfang an da und leer, und das Feld verweist auf sie.
  assert.equal(k.alert.length, 1); assert.equal(k.alert[0].textContent, ""); assert.ok(k.box.getAttribute("aria-describedby").split(" ").includes(k.alert[0].id));
  k.fill(); await k.send();
  assert.equal(k.posts.length, 0, "ohne das Häkchen ging der Vorschlag hinaus");
  assert.equal(k.alert[0].textContent, "Please confirm this first."); assert.equal(k.box.getAttribute("aria-invalid"), "true"); assert.equal(k.p.focused(), k.box, "der Fokus steht nicht auf dem Feld");
  assert.match(k.p.text(), /One field needs attention\./);
  // Mit dem Häkchen: der Vorschlag geht hinaus und trägt die Bestätigung.
  k.box.checked = true; k.box.fire("change"); assert.equal(k.alert[0].textContent, ""); assert.equal(k.box.getAttribute("aria-invalid"), null);
  await k.send();
  assert.equal(k.posts.length, 1); assert.equal(k.posts[0].age_ok, true, "der Vorschlag trägt die Bestätigung des Alters nicht"); assert.equal(k.posts[0].title, "Honest records");
  assert.match(k.p.text(), /Received as #7\. We sent a link to anna@example\.org/);
  // Fehlt auch anderes, steht der Fokus auf dem ersten Feld, das fehlt, und die Frage ist trotzdem markiert.
  const m = await form(); await m.send();
  assert.equal(m.posts.length, 0); assert.equal(m.alert[0].textContent, "Please confirm this first."); assert.notEqual(m.p.focused(), m.box); assert.match(m.p.text(), /fields need attention\./);
});

// T22: unter welcher Lizenz ein Vorschlag erscheint, stand nur im Kleingedruckten der Leiste, auf /contribute, in den Leitlinien und der Doku.
test("vorschlag: direkt über dem knopf steht, unter welcher lizenz er erscheint, in normaler schrift und ohne neues feld", async () => {
  for (const store of [{}, { [KEY]: JSON.stringify({ token: "tok", expires: LATER, id: 3, standing: "collector", email: "anna@example.org", name: "Anna Meier" }) }]) {
    const { p, f } = await form({ store }), line = p.withText(/^By sending it you agree that your proposal, if it is published, appears under the licence AGPL-3\.0 and under your name: .* If you are under 18, a parent or guardian has to agree too\. .* no personal data of children\.$/, "p"); assert.equal(line.length, 1);
    const send = p.withText(/^Send to the platform$/, "button")[0], rows = [...f.children], at = rows.indexOf(line[0]); assert.ok(at >= 0 && rows[at + 1] === send.parentNode, "der Satz steht nicht direkt über dem Knopf");
    assert.doesNotMatch(line[0].className, /\b(?:help|fine|quiet|submit__rule)\b/); assert.equal(send.getAttribute("aria-describedby"), line[0].id); assert.equal(line[0].querySelectorAll("input").length, 0);
  }
});

test("vorschlag mit konto: wer angemeldet ist, wird nicht noch einmal gefragt; sagt der dienst, es sei niemand angemeldet, kommt die frage", async () => {
  const store = { [KEY]: JSON.stringify({ token: "tok", expires: LATER, id: 3, standing: "collector", email: "anna@example.org", name: "Anna Meier" }) };
  let k = await form({ store, answer: (r) => [202, { ok: true, id: 7, status: "confirmed", mail: null, trail_ok: null }] });
  assert.equal(k.label.length, 0, "wer angemeldet ist, sieht die Frage nach dem Alter");
  k.fill(); await k.send();
  assert.equal(k.posts.length, 1); assert.equal("age_ok" in k.posts[0], false, "angemeldet geht keine Bestätigung des Alters mit");
  assert.match(k.p.text(), /Received and confirmed as contribution #7\./);
  // Die Seite hält jemanden für angemeldet (die Marke liegt noch auf dem Gerät), der Dienst nicht mehr: er weist den
  // Vorschlag ab, weil die Bestätigung fehlt. Dann erscheint die Frage; mit dem Häkchen geht der Vorschlag hinaus.
  k = await form({ store, answer: (r, posts) => r.body.age_ok === true ? [202, { ok: true, id: 9, status: "received", mail: true, trail_ok: null }]
    : [400, { error: "confirm that you are 13 or older", age_required: true }] });
  assert.equal(k.label.length, 0); k.fill(); await k.send();
  const q = k.ask();
  assert.equal(k.posts.length, 1); assert.equal(q.label.length, 1, "der Dienst verlangt die Bestätigung, aber die Seite zeigt die Frage nicht"); assert.ok(k.f.contains(q.field));
  assert.equal(q.alert[0].textContent, "Please confirm this first."); assert.equal(k.p.focused(), q.box); assert.equal(k.p.all(x => x.tag === "button" && x.type === "submit")[0].disabled, false);
  assert.doesNotMatch(k.p.text(), /Not sent: confirm that you are 13/);
  q.box.checked = true; q.box.fire("change"); await k.send();
  assert.equal(k.posts.length, 2); assert.equal(k.posts[1].age_ok, true); assert.match(k.p.text(), /Received as #9\./);
});

// Woran die Seite erkennt, dass die Bestätigung des Alters fehlt: am Feld age_required der Antwort. Der Satz daneben
// ist für Menschen; der Dienst darf ihn ändern oder übersetzen, ohne dass die Frage ausbleibt. Nur ein Dienst von vor
// der vierten Runde nennt das Feld nicht: dann, und nur dann, zählt sein englischer Satz.
test("vorschlag: ob die bestätigung des alters fehlt, sagt das feld age_required; der englische satz zählt nur, wenn das feld fehlt", async () => {
  const store = { [KEY]: JSON.stringify({ token: "tok", expires: LATER, id: 3, standing: "collector", email: "anna@example.org", name: "Anna Meier" }) };
  const SENTENCE = "confirm that you are 13 or older";
  const refusing = (body) => (r) => r.body.age_ok === true ? [202, { ok: true, id: 9, status: "received", mail: true, trail_ok: null }] : [400, body];
  const asked = async (body, what) => {
    const k = await form({ store, answer: refusing(body) }); assert.equal(k.label.length, 0); k.fill(); await k.send(); const q = k.ask();
    assert.equal(k.posts.length, 1); assert.equal(q.label.length, 1, what + ": die Seite zeigt die Frage nicht"); assert.equal(q.alert[0].textContent, "Please confirm this first."); assert.equal(k.p.focused(), q.box, what);
    assert.doesNotMatch(k.p.text(), /Not sent/, what); assert.match(k.p.text(), /Your sign-in on this device has ended; sign in again in a second tab, then try again here\./);   // seit 28.12. steht da auch, warum gefragt wird
    q.box.checked = true; q.box.fire("change"); await k.send(); assert.equal(k.posts.length, 2, what); assert.equal(k.posts[1].age_ok, true); assert.match(k.p.text(), /Received as #9\./);
  };
  const notAsked = async (body, says, what) => {
    const k = await form({ store, answer: refusing(body) }); k.fill(); await k.send();
    assert.equal(k.ask().label.length, 0, what + ": die Seite zeigt die Frage nach dem Alter"); assert.equal(k.posts.length, 1); assert.match(k.p.text(), says, what);
  };
  // Das Feld, mit dem Satz des Dienstes, mit einem anderen Satz, in einer anderen Sprache, ganz ohne Satz.
  await asked({ error: SENTENCE, age_required: true }, "Feld und Satz");
  await asked({ error: "please tell us first that you are old enough", age_required: true }, "das Feld mit einem anderen Satz");
  await asked({ error: "Bitte zuerst das Alter bestätigen", age_required: true }, "das Feld mit einem deutschen Satz");
  await asked({ age_required: true }, "das Feld ohne Satz");
  // Ein Dienst von vorher: kein Feld, nur der Satz.
  await asked({ error: SENTENCE }, "ein älterer Dienst, nur der Satz");
  // Nennt der Dienst das Feld und sagt nein, ist es etwas anderes, auch wenn sein Satz dieselben Wörter trägt: die Seite
  // sagt, was der Dienst sagt, und fragt nicht nach dem Alter.
  await notAsked({ error: "the summary must not promise «13 or older»", age_required: false }, /Not sent: the summary must not promise «13 or older»\./, "age_required: false");
  // Nur true heisst ja.
  await notAsked({ error: "something else", age_required: "no" }, /Not sent: something else\./, "age_required: «no»");
  // Jede andere Absage bleibt, wie sie war.
  await notAsked({ error: "title missing or shorter than 3" }, /Not sent: title missing or shorter than 3\./, "eine andere Absage");
});
