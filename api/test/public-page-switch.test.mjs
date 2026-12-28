// public-page-switch.test.mjs — der Schalter «Show my public page» auf /me sagt nur, was er weiss (dritte Runde nach
// der zweiten Prüfung vom 2026-12-27, Punkt U5; die Fälle stammen aus den Proben der beiden Prüfenden).
// Der Schalter speichert sofort und für sich. Bis zur dritten Runde hielt er eine gescheiterte Antwort für «nicht
// gespeichert» und sagte «The switch is back where it was.»: ging nur die Antwort verloren, zeigte die Seite «aus»,
// während der Dienst die Seite öffentlich hielt. Zeichnete «Save profile» die Seite neu, während eine Speicherung
// unterwegs war, blieb der alte Schalter am Werk und schickte später, was die Person längst nicht mehr wollte. Ein
// Konto ohne Namen hörte «on», obwohl es ohne Namen keine Seite gibt. Und «Saving…» hatte kein Ende.
// Jetzt: scheitert die Speicherung oder kommt innert zehn Sekunden keine Antwort, liest die Seite GET /api/me und
// zeigt und sagt, was gespeichert ist. Ein Schalter von vor dem Neuzeichnen handelt nicht mehr; kommt seine Speicherung
// noch an, liest der neue nach. Gewinnt eine ältere Speicherung gegen das, was die Person zuletzt gewählt hat, wird
// ihre Wahl noch einmal gespeichert. Jeder Test endet mit dem, worauf sich eine Person verlässt: was die Seite zeigt,
// ist, was der Dienst hält, und die Zeile unter dem Schalter sagt es.
// Vierte Runde (dritte Prüfung, N2): scheiterten die Speicherung UND das Nachlesen, ging der Schalter zurück, aber die
// Wahl ging beim Verlassen der Seite doch noch hinaus: ein Besucher bekam dann etwas anderes, als der Schalter gezeigt
// hatte. Jetzt ist die Wahl in diesem Fall vergessen, ausser sie ist, was der Schalter nach dem Zurückgehen zeigt. Damit
// dabei keine Wahl verloren geht, überlebt die Speicherung selbst die Seite (keepalive): WebKit gibt die laufenden
// Anfragen einer Seite auf, sobald die Person einem Verweis folgt, und meldet sie der Seite als gescheitert.
// Das Skript der Seite läuft im Seitenersatz (page-stand-in.mjs): Antworten kommen, wann der Test es will, und die Uhr
// der Seite ist gestellt.
import { test } from "node:test";
import assert from "node:assert/strict";
import { page } from "./page-stand-in.mjs";

const KEY = "entrosana-app:token", LATER = new Date(Date.now() + 30 * 86400e3).toISOString();
const signedIn = { [KEY]: JSON.stringify({ token: "tok", expires: LATER, id: 3, standing: "collector" }) };
const none = { ok: true, items: [] };
const ON_THE_WAY = " An earlier save is still on its way; this line changes if it arrives.";

// srv ist, was der Dienst hält. Ein PATCH wird erst beantwortet, wenn der Test es sagt: ok() speichert und antwortet
// 200, status() antwortet, ohne zu speichern, drop() ist eine Anfrage, die nie ankam, lost() speichert, und die
// Antwort geht verloren, apply() speichert nur. GET /api/me antwortet sofort, ausser hold sagt etwas anderes (fail: die
// Anfrage scheitert; status: diese Antwort; silent: gar keine Antwort).
async function open({ stored = false, name = "Anna Meier" } = {}) {
  const srv = { public_page: stored, name };
  const meOf = () => ({ id: 3, kind: "email", email: "anna@example.org", name: srv.name, created: "2026-12-01T10:00:00.000Z", roles: [], standing: "collector",
    slug: srv.name ? "anna_meier" : null, ui_lang: null, public_page: srv.public_page,
    profile: { org: "", role: "", about: "", bio: "", place: "", contact: "", website: "", langs: [] }, avatar: null, application: null });
  const sent = [], patches = [], hold = { fail: false, status: 0, silent: false };
  const p = await page({ script: "assets/me.js", hosts: ["me"], store: signedIn, clock: true, api: {
    "GET /api/me": () => hold.silent ? new Promise(() => {}) : hold.fail ? Promise.reject(new TypeError("Failed to fetch")) : hold.status ? [hold.status, { error: "no actor" }] : [200, meOf()],
    "PATCH /api/me": (r) => { sent.push(r.body); return new Promise((res, rej) => patches.push({ body: r.body, keepalive: r.keepalive, auth: r.headers.Authorization,
      apply() { if ("public_page" in r.body) srv.public_page = r.body.public_page; if ("name" in r.body) srv.name = r.body.name; },
      ok() { this.apply(); res([200, { ok: true, name: srv.name, public_page: srv.public_page }]); },
      status(s, body = {}) { res([s, body]); },
      drop() { rej(new TypeError("Failed to fetch")); },
      lost() { this.apply(); rej(new TypeError("Failed to fetch")); } })); },
    "GET /api/me/services": () => [200, none], "GET /api/me/journal": () => [200, none], "GET /api/me/files": () => [200, { ...none, used: 0, quota: 1, max_file: 1 }],
    "GET /api/contributions": () => [200, none], "GET /api/me/invites": () => [200, none], "GET /api/me/devices": () => [200, none] } });
  assert.deepEqual(p.errors, []);
  const see = () => { const label = p.withText(/^Show my public page$/, "span"); assert.equal(label.length, 1, "genau ein Schalter");
    const box = label[0].parentNode.querySelector("input"), out = label[0].parentNode.parentNode.querySelector(".submit__out");
    return { box, out, checked: box.checked, busy: box.getAttribute("aria-busy"), disabled: box.disabled, view: p.withText(/^View public page/, "a").map(a => a.href), status: out.textContent,
      kind: out.children[0] ? out.children[0].className : "" }; };
  const toggle = (box, to) => { box.checked = to; box.fire("change"); };
  // Was die Zeile unter dem Schalter der Reihe nach sagt (das hört, wer einen Bildschirmleser benutzt).
  const said = []; { const o = see().out, orig = o.appendChild.bind(o); o.appendChild = (n) => { said.push(n.textContent); return orig(n); }; }
  const gotMe = () => p.calls.filter(c => c.method === "GET" && c.path === "/api/me").length;
  const switches = () => sent.filter(b => "public_page" in b).map(b => b.public_page);
  // Hinaus geht nur, was geändert ist (2026-12-28): ohne neuen Namen ändert der Test die Zeile über die Person.
  const saveProfile = async (newName) => { const form = p.withText(/^Save profile$/, "button")[0].closest("form"); if (newName !== undefined) p.withText(/^Your name$/, "label")[0].parentNode.querySelector("input").value = newName; else form.querySelectorAll("textarea")[0].value = "Line " + sent.length; form.fire("submit"); await p.settle(); };
  return { p, srv, sent, patches, hold, see, toggle, said, gotMe, switches, saveProfile };
}
const line = (v, srv) => `zeigt ${v.checked ? "AN" : "AUS"} · gespeichert ${srv.public_page ? "AN" : "AUS"} · Knopf ${v.view.length ? "da" : "weg"} · busy ${v.busy} · «${v.status}»`;
const agree = (v, srv) => assert.equal(v.checked, srv.public_page, "die Seite zeigt etwas anderes, als der Dienst hält: " + line(v, srv));

test("schalter: während der ersten speicherung noch einmal umgeschaltet, beide gelingen: es gilt, was er am ende zeigt", async (t) => {
  const { p, srv, sent, patches, see, toggle, said } = await open({ stored: false });
  const box = see().box;
  toggle(box, true); toggle(box, false); await p.settle();
  let v = see();
  assert.deepEqual(sent, [{ public_page: true }]); assert.equal(v.checked, false); assert.equal(v.busy, "true"); assert.equal(v.disabled, false); assert.match(v.status, /^Saving…$/);
  patches[0].ok(); await p.settle(); v = see();
  assert.deepEqual(sent, [{ public_page: true }, { public_page: false }]); assert.equal(v.busy, "true");
  patches[1].ok(); await p.settle(); v = see(); t.diagnostic(line(v, srv));
  agree(v, srv); assert.equal(srv.public_page, false); assert.deepEqual(v.view, []); assert.equal(v.busy, null); assert.match(v.status, /^Saved: your public page is off\.$/);
  assert.equal(see().box, box, "der Schalter wurde durch ein anderes Element ersetzt"); assert.deepEqual(said, ["Saving…", "Saving…", "Saved: your public page is off."]);
  // Dreimal umgeschaltet während einer Speicherung (an, aus, an): eine Anfrage, an, gespeichert.
  const b = await open({ stored: false }); const box2 = b.see().box;
  b.toggle(box2, true); b.toggle(box2, false); b.toggle(box2, true); await b.p.settle(); b.patches[0].ok(); await b.p.settle(); v = b.see();
  assert.deepEqual(b.sent, [{ public_page: true }]); assert.equal(v.checked, true); assert.equal(b.srv.public_page, true); assert.deepEqual(v.view, ["/contributors/anna_meier"]); assert.match(v.status, /^Saved: your public page is on\.$/);
  assert.deepEqual(p.errors, []); assert.deepEqual(p.unanswered, []); assert.deepEqual(b.p.errors, []);
});

test("schalter: eine speicherung scheitert: die seite liest nach, zeigt, was gespeichert ist, und sagt es", async (t) => {
  // Die zweite scheitert mit 500, die erste hatte eingeschaltet: zuletzt wollte die Person «aus», und die Seite ist an.
  let k = await open({ stored: false }), box = k.see().box;
  k.toggle(box, true); k.toggle(box, false); await k.p.settle();
  k.patches[0].ok(); await k.p.settle(); k.patches[1].status(500, { error: "internal" }); await k.p.settle();
  let v = k.see(); t.diagnostic("zweite scheitert mit 500: " + line(v, k.srv));
  agree(v, k.srv); assert.equal(k.srv.public_page, true); assert.deepEqual(v.view, ["/contributors/anna_meier"]); assert.equal(v.busy, null);
  assert.equal(v.status, "Not saved: internal. Your public page is on."); assert.equal(v.kind, "note note--warn");
  // Dasselbe, wenn die zweite nie ankommt.
  k = await open({ stored: false }); box = k.see().box;
  k.toggle(box, true); k.toggle(box, false); await k.p.settle(); k.patches[0].ok(); await k.p.settle(); k.patches[1].drop(); await k.p.settle();
  v = k.see(); agree(v, k.srv); assert.equal(v.status, "Not saved: the platform's server is not reachable. Your public page is on.");
  // Zwei nacheinander scheitern: jedes Mal steht da, was gespeichert ist.
  k = await open({ stored: true }); box = k.see().box;
  k.toggle(box, false); await k.p.settle(); k.patches[0].drop(); await k.p.settle();
  v = k.see(); agree(v, k.srv); assert.equal(v.status, "Not saved: the platform's server is not reachable. Your public page is on.");
  k.toggle(box, false); await k.p.settle(); k.patches[1].status(502, {}); await k.p.settle();
  v = k.see(); agree(v, k.srv); assert.equal(k.sent.length, 2); assert.equal(v.status, "Not saved: the platform did not answer as expected; try again in a moment. Your public page is on."); assert.deepEqual(v.view, ["/contributors/anna_meier"]); assert.equal(v.busy, null);
  // Antworten, die keine Bestätigung sind: 429, 409, 503, und ein 200 ohne den erwarteten Inhalt (die Seite eines Zwischenrechners).
  for (const [s, why] of [[429, "the platform did not answer as expected; try again in a moment"], [409, "the platform did not answer as expected; try again in a moment"], [503, "the platform did not answer as expected; try again in a moment"], [200, "the platform's answer could not be read"]]) {
    k = await open({ stored: true }); k.toggle(k.see().box, false); await k.p.settle(); k.patches[0].status(s, {}); await k.p.settle();
    v = k.see(); agree(v, k.srv); assert.equal(v.busy, null); assert.equal(v.status, `Not saved: ${why}. Your public page is on.`);
  }
  assert.doesNotMatch(v.status, /back where it was/);
});

test("schalter: die speicherung scheitert, aber die person hatte schon zurückgeschaltet: nichts geht mehr hinaus, und nichts warnt", async (t) => {
  for (const fail of [(x) => x.status(500, { error: "internal" }), (x) => x.drop()]) {
    const { p, srv, sent, patches, see, toggle } = await open({ stored: false });
    const box = see().box;
    toggle(box, true); toggle(box, false); await p.settle();   // aus Versehen an, gleich wieder aus
    fail(patches[0]); await p.settle();
    const v = see(); t.diagnostic(line(v, srv));
    assert.equal(sent.length, 1); agree(v, srv); assert.equal(v.checked, false); assert.equal(v.busy, null); assert.deepEqual(v.view, []);
    assert.equal(v.status, "Your public page is off."); assert.equal(v.kind, "note note--idle", "es ist nichts falsch: keine Warnung");
  }
});

test("schalter: der dienst hat gespeichert und die antwort ging verloren: die seite sagt «gespeichert», nicht «zurück»", async (t) => {
  // Die Antwort kam nie an.
  let k = await open({ stored: false });
  k.toggle(k.see().box, true); await k.p.settle(); k.patches[0].lost(); await k.p.settle();
  let v = k.see(); t.diagnostic("Antwort verloren: " + line(v, k.srv));
  agree(v, k.srv); assert.equal(v.checked, true); assert.equal(v.status, "Saved: your public page is on."); assert.deepEqual(v.view, ["/contributors/anna_meier"]); assert.equal(v.kind, "note note--ok");
  // Der Dienst hat gespeichert und dann 500 geantwortet (die Zeile der Kette danach scheiterte).
  k = await open({ stored: false });
  k.toggle(k.see().box, true); await k.p.settle(); k.patches[0].apply(); k.patches[0].status(500, { error: "internal" }); await k.p.settle();
  v = k.see(); agree(v, k.srv); assert.equal(v.status, "Saved: your public page is on.");
  // Die Antwort ging verloren, und die Person hatte inzwischen zurückgeschaltet: das geht jetzt hinaus.
  k = await open({ stored: false }); const box = k.see().box;
  k.toggle(box, true); k.toggle(box, false); await k.p.settle(); k.patches[0].lost(); await k.p.settle();
  assert.equal(k.patches.length, 2, "die aufgeschobene Speicherung ging nicht hinaus"); k.patches[1].ok(); await k.p.settle();
  v = k.see(); t.diagnostic("verloren und zurückgeschaltet: " + line(v, k.srv));
  agree(v, k.srv); assert.equal(k.srv.public_page, false); assert.equal(v.status, "Saved: your public page is off."); assert.deepEqual(k.switches(), [true, false]);
});

test("schalter: scheitert auch das nachlesen, sagt die seite, dass sie es nicht weiss", async () => {
  const { p, patches, hold, see, toggle } = await open({ stored: false });
  toggle(see().box, true); await p.settle(); hold.fail = true; patches[0].lost(); await p.settle();
  const v = see();
  assert.equal(v.busy, null); assert.equal(v.kind, "note note--warn");
  assert.equal(v.status, "Not saved: the platform's server is not reachable. The platform could not be asked what is stored; reload this page to see whether your public page is on.");
  assert.doesNotMatch(v.status, /Your public page is (on|off)\./, "die Seite behauptet einen Stand, den sie nicht gelesen hat");
  // Antwortet der Dienst auf das Nachlesen gar nicht, wartet die Seite auch darauf nur zehn Sekunden: «Saving…» hat ein Ende.
  let k = await open({ stored: false });
  k.toggle(k.see().box, true); await k.p.settle(); k.hold.silent = true; k.patches[0].status(500, { error: "internal" }); await k.p.settle();
  assert.equal(k.see().status, "Saving…"); assert.equal(k.see().busy, "true"); await k.p.advance(9999); assert.equal(k.see().busy, "true"); await k.p.advance(1);
  assert.equal(k.see().busy, null); assert.equal(k.see().status, "Not saved: internal. The platform could not be asked what is stored; reload this page to see whether your public page is on.");
  // Weder die Speicherung noch das Nachlesen bekommen eine Antwort: nach zweimal zehn Sekunden steht das da.
  k = await open({ stored: false }); k.hold.silent = true; k.toggle(k.see().box, true); await k.p.settle(); await k.p.advance(10000);
  assert.equal(k.see().status, "Saving…"); await k.p.advance(10000);
  assert.equal(k.see().busy, null); assert.equal(k.see().status, "No answer from the platform within 10 seconds. The platform could not be asked what is stored; reload this page to see whether your public page is on.");
  // Danach lässt sich der Schalter wieder bedienen.
  k.hold.silent = false; k.toggle(k.see().box, true); await k.p.settle(); assert.equal(k.patches.length, 2); k.patches[1].ok(); await k.p.settle();
  assert.equal(k.see().checked, true); assert.match(k.see().status, /^Saved: your public page is on\./);
});

test("schalter: ist die anmeldung zu ende, sagt die seite das, nicht «no actor»", async () => {
  // Anderswo abgemeldet oder abgelaufen: das Speichern und das Nachlesen bekommen 401.
  let k = await open({ stored: true });
  k.toggle(k.see().box, false); await k.p.settle(); k.hold.status = 401; k.patches[0].status(401, { error: "no actor" }); await k.p.settle();
  let v = k.see();
  assert.equal(v.status, "Your sign-in on this device has ended, so nothing can be saved or read here. Sign in again in a second tab, then try again here."); assert.equal(v.busy, null); assert.equal(v.checked, true);
  assert.doesNotMatch(k.p.text(), /no actor/);
  // «Save profile» mit beendeter Anmeldung: das Formular bleibt mit dem, was darin steht, und sagt, warum.
  k = await open({ stored: false, name: "Anna Meier" });
  await k.saveProfile("Anna Meier-Huber"); k.patches[0].status(401, { error: "no actor" }); await k.p.settle();
  assert.match(k.p.text(), /Not saved: your sign-in on this device has ended; sign in again in a second tab, then try again here\./); assert.doesNotMatch(k.p.text(), /no actor/);
  assert.equal(k.p.withText(/^Your name$/, "label")[0].parentNode.querySelector("input").value, "Anna Meier-Huber", "das Formular hat verloren, was darin stand");
});

test("schalter: ein konto ohne namen hört, dass die seite erst mit einem namen erscheint; und der name macht sie öffentlich", async (t) => {
  const { p, srv, patches, see, toggle, saveProfile } = await open({ stored: false, name: null });
  assert.match(p.text(), /Your account has no name yet: the page appears only once you have saved a name below\./, "der Hilfetext sagt es nicht");
  assert.equal(see().box.getAttribute("aria-describedby"), "me-page-help");
  toggle(see().box, true); await p.settle(); patches[0].ok(); await p.settle();
  let v = see(); t.diagnostic(line(v, srv));
  assert.equal(v.checked, true); assert.deepEqual(v.view, [], "ohne Namen gibt es keine Seite, also keinen Knopf dorthin");
  assert.equal(v.status, "Saved. Your public page appears once you have saved a name."); assert.doesNotMatch(v.status, /is on\./);
  // Jetzt bekommt das Konto einen Namen, der Schalter steht auf an: die Seite ist damit für alle da, und das wird gesagt.
  await saveProfile("Nemo Neu"); assert.deepEqual(patches[1].body.name, "Nemo Neu"); assert.equal("public_page" in patches[1].body, false);
  patches[1].ok(); await p.settle();
  v = see(); assert.equal(v.status, "", "gesagt wird es einen Augenblick nach dem Zeichnen, damit es vorgelesen wird");
  await p.advance(300); v = see(); t.diagnostic(line(v, srv));
  assert.equal(v.status, "Saved. With your name saved, your public page is public now: anyone can open it at /p/3."); assert.equal(v.kind, "note note--ok");
  assert.equal(v.checked, true); assert.deepEqual(v.view, ["/contributors/anna_meier"]);
  assert.doesNotMatch(p.text(), /Your account has no name yet/);
  // Kein solcher Satz, wenn die Seite aus ist, oder wenn es den Namen schon gab.
  for (const [stored, name] of [[false, null], [true, "Anna Meier"]]) {
    const k = await open({ stored, name }); await k.saveProfile("Anna Neu"); k.patches[0].ok(); await k.p.settle(); await k.p.advance(1000);
    assert.equal(k.see().status, "", `gespeichert ${stored}, Name vorher ${name}`);
  }
  // Ein eingeschalteter Schalter ohne Namen, der scheitert: der Stand wird mit der Bedingung gesagt.
  const k = await open({ stored: true, name: null }); k.toggle(k.see().box, false); await k.p.settle(); k.patches[0].status(500, { error: "internal" }); await k.p.settle();
  assert.equal(k.see().status, "Not saved: internal. Your public page is switched on; it appears once you have saved a name.");
});

test("schalter: «Save profile» zeichnet neu, während eine speicherung unterwegs ist: der neue schalter zeigt am ende, was gespeichert ist", async (t) => {
  const { p, srv, sent, patches, see, toggle, saveProfile } = await open({ stored: false });
  const old = see().box;
  toggle(old, true); await p.settle();                 // A: an, langsam
  await saveProfile(); assert.equal(sent.length, 2);
  patches[1].ok(); await p.settle();                   // das Profil ist gespeichert, die Seite neu gezeichnet: A ist beim Dienst noch nicht angekommen
  let v = see(); assert.notEqual(v.box, old); assert.equal(v.checked, false);
  await p.advance(300); v = see();
  assert.equal(v.status, "Your public page is off." + ON_THE_WAY, "die neue Seite sagt nicht, dass noch eine Speicherung unterwegs ist");
  patches[0].ok(); await p.settle();                   // A kommt an
  v = see(); t.diagnostic(line(v, srv));
  agree(v, srv); assert.equal(v.checked, true); assert.deepEqual(v.view, ["/contributors/anna_meier"]);
  assert.equal(v.status, "An earlier save has arrived. Your public page is on."); assert.equal(v.busy, null);
  assert.deepEqual(p.errors, []);
});

test("schalter: nach dem neuzeichnen handelt der alte schalter nicht mehr und schickt nichts mehr", async (t) => {
  const { p, srv, patches, see, toggle, switches, saveProfile } = await open({ stored: true });
  const old = see().box;
  toggle(old, false); toggle(old, true); await p.settle();   // A: aus (langsam); wieder an, aufgeschoben
  await saveProfile(); patches[1].ok(); await p.settle();    // neu gezeichnet aus GET /api/me: noch an
  const fresh = see().box; assert.notEqual(fresh, old); assert.equal(fresh.checked, true);
  toggle(fresh, false); await p.settle(); patches[2].ok(); await p.settle();   // die Person schaltet am neuen Schalter aus: gespeichert
  assert.equal(srv.public_page, false); assert.equal(see().status, "Saved: your public page is off.");
  patches[0].ok(); await p.settle();                         // A antwortet endlich
  assert.equal(patches.length, 3, "der alte Schalter hat seine aufgeschobene Speicherung («an») noch geschickt");
  const v = see(); t.diagnostic(line(v, srv) + " · geschickt " + JSON.stringify(switches()));
  agree(v, srv); assert.equal(v.checked, false); assert.deepEqual(switches(), [false, false]); assert.equal(v.status, "Saved: your public page is off.");
  // Auch ein Klick auf einen alten, nicht mehr gezeigten Schalter schickt nichts: weder auf den von eben (seine
  // Speicherung war unterwegs) noch auf einen, der beim Neuzeichnen ruhte.
  toggle(old, true); await p.settle(); assert.equal(patches.length, 3);
  const k = await open({ stored: false }), resting = k.see().box;
  await k.saveProfile(); k.patches[0].ok(); await k.p.settle(); assert.notEqual(k.see().box, resting);
  k.toggle(resting, true); await k.p.settle(); assert.equal(k.patches.length, 1, "ein Schalter von vor dem Neuzeichnen hat gespeichert"); assert.equal(k.see().checked, false);
});

test("schalter: gewinnt eine ältere speicherung gegen die letzte wahl der person, wird ihre wahl noch einmal gespeichert", async (t) => {
  const { p, srv, patches, see, toggle, switches, saveProfile } = await open({ stored: false });
  toggle(see().box, true); await p.settle();                 // A: an, langsam
  await saveProfile(); patches[1].ok(); await p.settle();    // neu gezeichnet: aus
  const fresh = see().box;
  toggle(fresh, true); await p.settle(); patches[2].ok(); await p.settle();    // am neuen Schalter an …
  toggle(fresh, false); await p.settle(); patches[3].ok(); await p.settle();   // … und wieder aus: das ist die letzte Wahl
  let v = see(); agree(v, srv); assert.equal(v.status, "Saved: your public page is off." + ON_THE_WAY, "A will «an» und ist noch unterwegs: das steht da");
  patches[0].ok(); await p.settle();                         // A kommt als Letzte beim Dienst an: dort steht jetzt «an»
  assert.equal(srv.public_page, true); assert.equal(patches.length, 5, "die letzte Wahl («aus») wurde nicht noch einmal gespeichert");
  assert.equal(see().status, "Saving…"); patches[4].ok(); await p.settle();
  v = see(); t.diagnostic(line(v, srv) + " · geschickt " + JSON.stringify(switches()));
  agree(v, srv); assert.equal(v.checked, false); assert.equal(v.status, "Saved: your public page is off."); assert.deepEqual(switches(), [true, true, false, false]);
  // Dasselbe, wenn die ältere beim Dienst ankommt, bevor die Seite die Antwort auf die letzte Wahl gelesen hat, und ihre
  // eigene Antwort ausbleibt: der eigenen Antwort («aus») ist dann nicht zu trauen, die Seite liest nach und speichert noch einmal.
  const k = await open({ stored: false });
  k.toggle(k.see().box, true); await k.p.settle(); await k.saveProfile(); k.patches[1].ok(); await k.p.settle();   // A: an, unterwegs; neu gezeichnet
  k.toggle(k.see().box, true); await k.p.settle(); k.patches[2].ok(); await k.p.settle();
  k.toggle(k.see().box, false); await k.p.settle(); k.patches[3].ok(); k.patches[0].apply(); await k.p.settle();   // «aus» beantwortet, gleich danach setzt A «an», ohne Antwort
  assert.equal(k.srv.public_page, true); assert.equal(k.patches.length, 5, "die Seite hat der eigenen Antwort getraut, obwohl eine ältere Speicherung unterwegs war");
  k.patches[4].ok(); await k.p.settle(); v = k.see(); agree(v, k.srv); assert.equal(v.checked, false); assert.equal(v.status, "Saved: your public page is off." + ON_THE_WAY);
  k.patches[0].status(200, { ok: true, public_page: true }); await k.p.settle();                                   // A antwortet endlich; beim Dienst ändert sich nichts mehr
  v = k.see(); agree(v, k.srv); assert.equal(v.status, "Your public page is off."); assert.equal(k.patches.length, 5); assert.equal(v.busy, null);
});

test("schalter: keine antwort innert zehn sekunden: die seite liest nach, sagt, was gespeichert ist, und ändert die zeile, wenn die antwort noch kommt", async (t) => {
  // 1. Nichts ist gespeichert, die Speicherung kommt später doch an.
  let k = await open({ stored: false }), box = k.see().box;
  k.toggle(box, true); await k.p.settle(); await k.p.advance(9999);
  let v = k.see(); assert.equal(v.status, "Saving…"); assert.equal(v.busy, "true"); assert.equal(k.gotMe(), 1);
  await k.p.advance(1); v = k.see(); t.diagnostic("nach zehn Sekunden: " + line(v, k.srv));
  assert.equal(k.gotMe(), 2, "nach der Frist wurde nicht nachgelesen"); agree(v, k.srv); assert.equal(v.checked, false); assert.equal(v.busy, null); assert.equal(v.box, box);
  assert.equal(v.status, "No answer from the platform within 10 seconds. Your public page is off." + ON_THE_WAY); assert.equal(v.kind, "note note--warn");
  k.patches[0].ok(); await k.p.settle(); v = k.see(); t.diagnostic("die Antwort kommt doch: " + line(v, k.srv));
  agree(v, k.srv); assert.equal(v.checked, true); assert.deepEqual(v.view, ["/contributors/anna_meier"]); assert.equal(v.status, "An earlier save has arrived. Your public page is on."); assert.equal(k.patches.length, 1);
  // 2. Der Dienst hat gespeichert, nur die Antwort lässt auf sich warten: gespeichert ist gespeichert.
  k = await open({ stored: false }); k.toggle(k.see().box, true); await k.p.settle(); k.patches[0].apply(); await k.p.advance(10000);
  v = k.see(); agree(v, k.srv); assert.equal(v.status, "Saved: your public page is on."); assert.equal(v.busy, null);
  k.patches[0].status(200, { ok: true, public_page: true }); await k.p.settle(); assert.equal(k.see().status, "Saved: your public page is on."); assert.equal(k.patches.length, 1);
  // 3. Die Antwort kommt spät und ist ein Fehler: die Zeile kündigt nichts mehr an.
  k = await open({ stored: false }); k.toggle(k.see().box, true); await k.p.settle(); await k.p.advance(10000);
  k.patches[0].status(500, { error: "internal" }); await k.p.settle();
  v = k.see(); agree(v, k.srv); assert.equal(v.status, "Your public page is off."); assert.equal(v.busy, null);
  // 4. Zurückgeschaltet, dann die Frist: die späte Speicherung («an») gewinnt nicht gegen die letzte Wahl («aus»).
  k = await open({ stored: false }); box = k.see().box; k.toggle(box, true); k.toggle(box, false); await k.p.settle(); await k.p.advance(10000);
  v = k.see(); assert.equal(v.status, "Your public page is off." + ON_THE_WAY); assert.equal(v.kind, "note note--idle");
  k.patches[0].ok(); await k.p.settle(); assert.equal(k.srv.public_page, true); assert.equal(k.patches.length, 2, "die letzte Wahl («aus») wurde nicht gespeichert"); k.patches[1].ok(); await k.p.settle();
  v = k.see(); agree(v, k.srv); assert.equal(v.checked, false); assert.equal(v.status, "Saved: your public page is off.");
  // 5. Nach der Frist noch einmal eingeschaltet, während die erste unterwegs ist: beide wollen dasselbe, es bleibt dabei.
  k = await open({ stored: false }); box = k.see().box; k.toggle(box, true); await k.p.settle(); await k.p.advance(10000);
  k.toggle(box, true); await k.p.settle(); assert.equal(k.see().status, "Saving…"); k.patches[1].ok(); await k.p.settle();
  v = k.see(); agree(v, k.srv); assert.equal(v.status, "Saved: your public page is on."); k.patches[0].ok(); await k.p.settle(); assert.equal(k.see().status, "Saved: your public page is on."); assert.equal(k.patches.length, 2);
  // 6. Auch das Nachlesen scheitert.
  k = await open({ stored: false }); k.toggle(k.see().box, true); await k.p.settle(); k.hold.fail = true; await k.p.advance(10000);
  v = k.see(); assert.equal(v.busy, null);
  assert.equal(v.status, "No answer from the platform within 10 seconds. The platform could not be asked what is stored; reload this page to see whether your public page is on.");
});

test("schalter: derselbe schalter bleibt stehen, ist nie gesperrt, und seine zeile ist eine zeile für bildschirmleser", async () => {
  const { p, patches, see, toggle, said } = await open({ stored: false });
  const v0 = see(), box = v0.box, form = p.withText(/^Save profile$/, "button")[0];
  assert.equal(v0.out.getAttribute("role"), "status"); assert.equal(v0.out.getAttribute("aria-live"), "polite"); assert.equal(v0.status, "", "die Zeile ist vor der ersten Meldung leer und schon da");
  toggle(box, true); assert.equal(box.disabled, false); await p.settle(); patches[0].ok(); await p.settle();
  toggle(box, false); toggle(box, true); await p.settle(); patches[1].ok(); await p.settle(); patches[2].ok(); await p.settle();
  assert.deepEqual(said, ["Saving…", "Saved: your public page is on.", "Saving…", "Saving…", "Saved: your public page is on."]);
  toggle(box, false); await p.settle(); patches[3].status(500, { error: "internal" }); await p.settle(); assert.equal(box.disabled, false);
  toggle(box, false); await p.settle(); patches[4].drop(); await p.settle(); assert.equal(box.disabled, false);
  assert.equal(see().box, box, "der Schalter wurde ersetzt: der Tastaturfokus wäre weg"); assert.equal(p.withText(/^Save profile$/, "button")[0], form, "eine Speicherung des Schalters hat die Seite neu gezeichnet");
  assert.equal(see().busy, null); assert.equal(see().checked, true);
  // Ein anderer Reiter der Kontoseite, während eine Speicherung unterwegs ist: kein Fehler, der Knopf folgt.
  toggle(box, false); await p.settle(); p.withText(/^Account$/, "button")[0].click(); await p.settle(); patches[5].ok(); await p.settle();
  const v = see(); assert.deepEqual(p.errors, []); assert.equal(v.checked, false); assert.deepEqual(v.view, []); assert.equal(v.status, "Saved: your public page is off.");
});

// Dritte Prüfung, N2, in beiden Richtungen. Die Speicherung scheitert und das Nachlesen auch: der Schalter geht zurück,
// und die Seite sagt, dass sie nicht weiss, was gespeichert ist. Danach ist die Verbindung wieder da, und die Person
// verlässt die Seite. Hinausgehen darf dann nichts mehr: sonst hält der Dienst, was der Schalter nicht gezeigt hat.
test("schalter: nach gescheiterter speicherung und gescheitertem nachlesen ist die wahl vergessen; beim verlassen geht nichts hinaus", async () => {
  const UNKNOWN = "The platform could not be asked what is stored; reload this page to see whether your public page is on.";
  for (const stored of [false, true]) for (const how of ["drop", "lost"]) {
    const dir = `war ${stored ? "an" : "aus"}, die Speicherung ${how === "drop" ? "kam nie an" : "kam an, ihre Antwort ging verloren"}`;
    const k = await open({ stored }), box = k.see().box;
    k.toggle(box, !stored); await k.p.settle(); k.hold.fail = true; k.patches[0][how](); await k.p.settle();
    const v = k.see(); assert.equal(v.checked, stored, dir + ": der Schalter ist nicht zurückgegangen"); assert.equal(v.busy, null);
    assert.equal(v.status, "Not saved: the platform's server is not reachable. " + UNKNOWN, dir);
    k.hold.fail = false; k.p.fireWindow("pagehide");   // die Verbindung ist wieder da, die Person geht
    assert.deepEqual(k.switches(), [!stored], dir + ": beim Verlassen ging die Wahl noch hinaus, der Schalter zeigte " + (stored ? "an" : "aus"));
    assert.deepEqual(k.p.errors, []);
  }
  // Dasselbe, wenn gar keine Antwort kommt: zweimal zehn Sekunden, dann geht der Schalter zurück.
  for (const stored of [false, true]) {
    const k = await open({ stored }); k.hold.silent = true; k.toggle(k.see().box, !stored); await k.p.settle(); await k.p.advance(10000); await k.p.advance(10000);
    assert.equal(k.see().checked, stored); assert.equal(k.see().status, "No answer from the platform within 10 seconds. " + UNKNOWN);
    k.hold.silent = false; k.p.fireWindow("pagehide");
    assert.deepEqual(k.switches(), [!stored], `war ${stored ? "an" : "aus"}, keine Antwort: beim Verlassen ging die Wahl noch hinaus`);
  }
  // Die Wahl bleibt nur, wenn sie ist, was der Schalter nach dem Zurückgehen zeigt: an und gleich wieder aus, solange die
  // erste Speicherung lief. Der Schalter zeigt aus, die Person wollte aus, der Dienst hält vielleicht an: aus geht hinaus.
  for (const stored of [false, true]) {
    const k = await open({ stored }), box = k.see().box;
    k.toggle(box, !stored); k.toggle(box, stored); await k.p.settle(); k.hold.fail = true; k.patches[0].lost(); await k.p.settle();
    assert.equal(k.see().checked, stored); assert.match(k.see().status, /could not be asked what is stored/); k.hold.fail = false; k.p.fireWindow("pagehide");
    assert.deepEqual(k.switches(), [!stored, stored], `war ${stored ? "an" : "aus"}, hin und zurück: der Dienst hält, was der Schalter nicht zeigt, und nichts ging mehr hinaus`);
    assert.equal(k.patches[1].keepalive, true);
  }
  // Nach dem Zurückgehen lässt sich der Schalter bedienen wie vorher, und was dann gespeichert ist, geht nicht noch einmal hinaus.
  const k = await open({ stored: false }), box = k.see().box;
  k.toggle(box, true); await k.p.settle(); k.hold.fail = true; k.patches[0].drop(); await k.p.settle(); k.hold.fail = false;
  k.toggle(box, true); await k.p.settle(); k.patches[1].ok(); await k.p.settle();
  assert.equal(k.see().status, "Saved: your public page is on."); agree(k.see(), k.srv); k.p.fireWindow("pagehide"); assert.equal(k.patches.length, 2);
});

// Die Speicherung des Schalters überlebt die Seite (keepalive). WebKit gibt die laufenden Anfragen einer Seite auf,
// sobald die Person einem Verweis folgt, und meldet sie der Seite als gescheitert, bevor «pagehide» kommt; das Nachlesen
// scheitert dann auch, der Schalter geht zurück, und die Wahl ist vergessen (oben). Ohne keepalive käme «aus» so nie an:
// gemessen in WebKit, die Seite blieb öffentlich.
test("schalter: die speicherung selbst überlebt die seite, auch wenn der browser sie beim verlassen der seite als gescheitert meldet", async () => {
  for (const stored of [true, false]) {
    const k = await open({ stored }), box = k.see().box;
    k.toggle(box, !stored); await k.p.settle();
    assert.equal(k.patches.length, 1); assert.deepEqual(k.patches[0].body, { public_page: !stored }); assert.equal(k.patches[0].auth, "Bearer tok");
    assert.equal(k.patches[0].keepalive, true, `war ${stored ? "an" : "aus"}: die Speicherung endet mit der Seite; meldet der Browser sie beim Verlassen als gescheitert, geht nichts mehr hinaus`);
    // Was WebKit beim Verlassen tut: die Anfrage gilt der Seite als gescheitert, das Nachlesen scheitert, dann «pagehide».
    k.hold.fail = true; k.patches[0].drop(); await k.p.settle(); k.p.fireWindow("pagehide");
    assert.equal(k.patches.length, 1, "die vergessene Wahl ging noch einmal hinaus"); assert.deepEqual(k.p.errors, []);
  }
});

test("schalter: wer die seite verlässt, bevor sie weiss, was aus der letzten wahl geworden ist: die wahl geht noch hinaus", async () => {
  // An aus Versehen, gleich wieder aus, Seite zu: ohne das bliebe «an» gespeichert.
  let k = await open({ stored: false }), box = k.see().box;
  k.toggle(box, true); k.toggle(box, false); await k.p.settle(); k.p.fireWindow("pagehide");
  assert.equal(k.patches.length, 2, "beim Verlassen ging nichts hinaus"); assert.deepEqual(k.patches[1].body, { public_page: false });
  assert.equal(k.patches[1].keepalive, true, "die Anfrage überlebt die Seite nicht"); assert.equal(k.patches[1].auth, "Bearer tok");
  // WebKit bricht beim Verlassen die laufenden Anfragen ab und meldet das der Seite, bevor «pagehide» kommt: die Seite
  // hält die Speicherung und das Nachlesen dann für gescheitert, und der Schalter geht zurück. Die letzte Wahl (aus) ist,
  // was er dann zeigt: sie geht trotzdem hinaus (vierte Runde: nur in diesem Fall, sonst ist die Wahl vergessen).
  k = await open({ stored: false }); box = k.see().box;
  k.toggle(box, true); k.toggle(box, false); await k.p.settle(); k.hold.fail = true; k.patches[0].lost(); await k.p.settle();
  assert.match(k.see().status, /could not be asked what is stored/); k.p.fireWindow("pagehide");
  assert.equal(k.patches.length, 2, "nach abgebrochenen Anfragen ging beim Verlassen nichts hinaus"); assert.deepEqual(k.patches[1].body, { public_page: false }); assert.equal(k.patches[1].keepalive, true);
  // Eingeschaltet und gleich weg: ob die laufende Speicherung ankommt, weiss die Seite nicht; die Wahl geht noch einmal hinaus.
  k = await open({ stored: false }); k.toggle(k.see().box, true); await k.p.settle(); k.p.fireWindow("pagehide");
  assert.equal(k.patches.length, 2); assert.deepEqual(k.patches[1].body, { public_page: true }); assert.equal(k.patches[1].keepalive, true);
  // Nichts geht hinaus, wenn die Seite weiss, was gespeichert ist: nichts gewählt, gespeichert, oder gescheitert und gesagt.
  k = await open({ stored: true }); k.p.fireWindow("pagehide"); assert.equal(k.patches.length, 0);
  k = await open({ stored: false }); k.toggle(k.see().box, true); await k.p.settle(); k.patches[0].ok(); await k.p.settle(); k.p.fireWindow("pagehide"); assert.equal(k.patches.length, 1);
  k = await open({ stored: false }); k.toggle(k.see().box, true); await k.p.settle(); k.patches[0].status(500, { error: "internal" }); await k.p.settle();
  assert.equal(k.see().status, "Not saved: internal. Your public page is off."); k.p.fireWindow("pagehide"); assert.equal(k.patches.length, 1, "eine gescheiterte Speicherung, von der die Person weiss, ging beim Verlassen noch einmal hinaus");
  k = await open({ stored: true }); k.toggle(k.see().box, false); await k.p.settle(); k.hold.status = 401; k.patches[0].status(401, { error: "no actor" }); await k.p.settle(); k.p.fireWindow("pagehide"); assert.equal(k.patches.length, 1);
});
