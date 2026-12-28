// focus-and-messages.test.mjs — wo der Fokus nach einer Handlung steht, und was die Seite sagt, wenn etwas nicht geht
// (2026-12-27, Durchsicht der Barrierefreiheit: launch/pruefung-release/review6-pages.md, Punkte 3 bis 8).
// Gefunden war: nach «Cancel», Escape und «Archive» stand der Fokus auf der Seite; bei beendeter Anmeldung zeigte /review
// «no actor», bei einem Fehler «HTTP 502» und ohne Antwort für immer «Loading…»; /services sagte bei einem 502 «Your list
// is empty.»; die Felder der Einladung hiessen nur nach ihrem Beispieltext; zwei Downloads teilten sich eine Zeile.
// Ohne Browser (page-stand-in.mjs). Im echten Browser geprüft: siehe launch/APP-LOG.md, Eintrag «accessibility».
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { page } from "./page-stand-in.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const read = (...p) => readFileSync(join(ROOT, ...p), "utf8");
const TOKEN = "entrosana-app:token", BOARD = "entrosana-todo-demo:v3", LATER = new Date(Date.now() + 30 * 86400e3).toISOString();
const signed = (more) => ({ [TOKEN]: JSON.stringify({ token: "tok", expires: LATER, id: 3, ...more }) });

// ---------------------------------------------------------------- /projects
const task = (id, done) => ({ id, content: id, section_id: done ? "done" : "pending", checked: done, order: 0, priority: 1, added_at: "2026-12-0" + id.slice(-1) + "T10:00:00.000Z" });
const three = () => ({ active: "a", projects: {
  a: { id: "a", name: "Class trip", tasks: [task("a3", true)] }, b: { id: "b", name: "Reading week", tasks: [task("b2", true)] }, c: { id: "c", name: "School garden", tasks: [task("c1", false)] } } });
async function overview(stored, { full = false } = {}) {
  const p = await page({ script: ["assets/dialog.js", "assets/overview.js"], hosts: ["overview"], clock: true, path: "/projects", store: { [BOARD]: JSON.stringify(stored) } });
  assert.deepEqual(p.errors, []);
  if (full) p.window.localStorage.setItem = () => { throw new Error("QuotaExceededError"); };
  const more = () => p.all((n) => n.className.split(" ").includes("ov__more")), names = () => more().map((b) => b.getAttribute("aria-label").replace("Archive or delete ", ""));
  const open = async (name) => { const b = more()[names().indexOf(name)]; b.focus(); b.click(); await p.advance(0); return b; };
  const pick = (re) => p.withText(re, "button").pop().click();
  const said = () => p.all((n) => n.getAttribute("role") === "status")[0];
  // Wo der Fokus steht: der Name des Knopfs. Im Browser fällt er auf die Seite, sobald sein Element nicht mehr da ist.
  const at = () => { const n = p.focused(); return !n || !n.isConnected ? "(the page)" : (n.getAttribute("aria-label") || n.textContent).replace("Archive or delete ", ""); };
  const key = (k) => { for (const fn of [...(p.document.listeners.keydown || [])]) fn.call(p.document, { key: k, preventDefault() {} }); };
  return { ...p, names, open, pick, said, at, key, stored: () => JSON.parse(p.storage[BOARD]).projects };
}

test("projekte: nach «cancel» und escape steht der fokus wieder auf dem knopf mit den drei punkten", async () => {
  const p = await overview(three());
  await p.open("Reading week"); p.pick(/^Delete project$/); p.pick(/^Cancel$/);
  assert.equal(p.at(), "Reading week");
  await p.open("Reading week"); p.pick(/^Delete project$/); p.key("Escape");
  assert.equal(p.at(), "Reading week");
  assert.equal(Object.keys(p.stored()).length, 3, "abgebrochen heisst: nichts gelöscht");
});

test("projekte: nach ablegen, löschen und zurückholen steht der fokus an derselben stelle der liste, und die seite sagt, was geschah", async () => {
  const p = await overview(three());
  assert.deepEqual(p.names(), ["Class trip", "Reading week", "School garden"]);
  await p.open("Class trip"); p.pick(/^Archive · everything done$/);                 // aus dem Menü: das nächste rückt nach
  assert.deepEqual([p.at(), p.said().textContent], ["Reading week", "“Class trip” is in the archive."]);
  p.withText(/^Archive$/, "button")[0].click();                                      // der Knopf im Fuss der Karte
  assert.deepEqual([p.at(), p.said().textContent], ["School garden", "“Reading week” is in the archive."]);
  await p.open("School garden"); p.pick(/^Archive project$/);                        // das letzte: dasselbe Projekt im Archiv
  assert.deepEqual([p.at(), p.said().textContent], ["School garden", "“School garden” is in the archive."]);
  assert.equal(p.said().className, "vh", "die Ansage ist nur für Vorleser");
  await p.open("Class trip"); p.pick(/^Delete project$/); p.pick(/^Delete$/);        // im Archiv
  assert.ok(["School garden", "Reading week"].includes(p.at()), p.at()); assert.equal(p.said().textContent, "“Class trip” is deleted.");
  p.withText(/^Restore$/, "button")[0].click(); p.withText(/^Restore$/, "button")[0].click();
  assert.match(p.said().textContent, /^“(Reading week|School garden)” is back from the archive\.$/); assert.ok(["Reading week", "School garden"].includes(p.at()), p.at());
  for (const n of p.names()) { await p.open(n); p.pick(/^Delete project$/); p.pick(/^Delete$/); }
  assert.deepEqual(p.stored(), {});
});

test("projekte: nimmt der browser nichts an, sagt es die seite, und das projekt bleibt stehen", async () => {
  const p = await overview(three(), { full: true });
  await p.open("Class trip"); p.pick(/^Archive · everything done$/);
  assert.equal(p.said().textContent, "Nothing was changed: this browser's storage is full or switched off.");
  assert.match(p.said().className, /note--warn/, "der Satz ist nicht zu sehen");
  assert.deepEqual([p.names(), p.at()], [["Class trip", "Reading week", "School garden"], "Class trip"]);
});

// ---------------------------------------------------------------- /review, /contribute/status, /services
const ANSWERS = { ended: () => [401, { error: "no actor" }], broken: () => [502, {}], silent: () => Promise.reject(new Error("offline")) };
const VIEWS = [["", "/api/contributions"], ["?c=5", "/api/contributions/5"], ["?tab=applications", "/api/applications"], ["?tab=members", "/api/actors"]];
test("teamseite: ohne liste sagt jede ansicht einen satz: die anmeldung ist zu ende, die plattform antwortet nicht wie erwartet oder gar nicht", async () => {
  for (const [search, path] of VIEWS) for (const [kind, answer] of Object.entries(ANSWERS)) {
    let painted = 0;
    const p = await page({ script: "assets/review.js", hosts: ["review"], path: "/review", search, store: signed({ standing: "owner" }), globals: { __account: { paint: () => painted++ } }, api: { ["GET " + path]: answer } });
    const where = `/review${search}, ${kind}`, text = p.text();
    assert.deepEqual([p.errors, p.unanswered], [[], []], where);
    assert.doesNotMatch(text, /no actor|HTTP \d|Loading…|undefined/, where);
    if (kind === "ended") {
      assert.match(text, /Sign in again.*Your sign-in on this device has expired\. Ask for a new link\./, where);
      assert.equal(p.withText(/^Sign in$/, "a")[0].href, "/me", where); assert.deepEqual([p.storage[TOKEN], painted], [undefined, 1], where + ": die Kopfzeile zeigt noch das Konto");
    } else {
      const line = p.all((n) => n.getAttribute("role") === "status")[0];
      assert.equal(line?.textContent, kind === "broken" ? "The platform did not answer as expected; try again in a moment." : "The platform's server is not reachable.", where);
      assert.match(line.className, /note--warn/, where); assert.ok(p.storage[TOKEN], where + ": ein Fehler meldet niemanden ab");
    }
  }
});

test("teamseite: eine absage beim entscheiden steht als satz da und wird angesagt; das feld für den grund hat einen namen", async () => {
  for (const [kind, answer] of Object.entries(ANSWERS)) {
    const p = await page({ script: "assets/review.js", hosts: ["review"], path: "/review", search: "?tab=applications", store: signed({ standing: "owner" }), api: {
      "GET /api/applications": () => [200, { items: [{ id: 1, actor_name: "Bruno", actor_email: "b@example.org", text: "…", created: "2026-12-20T10:00:00.000Z", decided: null }] }], "PATCH /api/applications/1": answer } });
    const reason = p.document.querySelector("textarea"); assert.equal(reason.getAttribute("aria-label"), "Reason");
    reason.value = "passt gut"; p.withText(/^approve$/, "button")[0].click(); await p.settle();
    const line = p.all((n) => n.getAttribute("role") === "status")[0];
    assert.equal(line?.textContent, { ended: "Your sign-in on this device has ended; sign in again in a second tab, then try again here.", broken: "The platform did not answer as expected; try again in a moment.", silent: "The platform's server is not reachable." }[kind]);
  }
});

test("stand der beiträge: ist die anmeldung zu ende, bietet die seite die anmeldung an, statt «(401)» zu zeigen", async () => {
  let painted = 0;
  const p = await page({ script: "assets/status.js", hosts: ["status"], path: "/contribute/status", store: signed({ standing: "contributor" }), globals: { __account: { paint: () => painted++ } }, api: { "GET /api/contributions": ANSWERS.ended } });
  assert.deepEqual(p.errors, []); assert.doesNotMatch(p.text(), /401|no actor/);
  assert.match(p.text(), /Your sign-in on this device has expired\. Ask for a new link\./); assert.equal(p.withText(/^Sign in$/, "a")[0].href, "/me");
  assert.deepEqual([p.storage[TOKEN], painted], [undefined, 1]);
});

// Dasselbe für einen einzelnen Vorschlag (zweite Durchsicht): hier stand «Only the person who submitted this can read it.» ohne Weg zur Anmeldung.
test("stand eines beitrags: ist die anmeldung zu ende, steht dasselbe da wie bei der liste; ein fremder vorschlag führt das team zur prüfseite", async () => {
  let painted = 0; const open = (api, store) => page({ script: "assets/status.js", hosts: ["status"], path: "/contribute/status", search: "?id=7", store, globals: { __account: { paint: () => painted++ } }, api: { "GET /api/contributions/7": api } });
  let p = await open(ANSWERS.ended, signed({ standing: "contributor" })); assert.deepEqual(p.errors, []);
  assert.match(p.text(), /Your sign-in on this device has expired\. Ask for a new link\./); assert.doesNotMatch(p.text(), /Only the person|401|no actor/);
  assert.equal(p.withText(/^Sign in$/, "a")[0].href, "/me"); assert.deepEqual([p.storage[TOKEN], painted], [undefined, 1]);
  // Wer nicht angemeldet ist, liest weiter, warum; wer angemeldet ist und nicht darf, wird nicht abgemeldet.
  p = await open(ANSWERS.ended, {}); assert.match(p.text(), /Only the person who sent this proposal and the platform's team can read it\. Sign in on this device first\./); assert.equal(p.withText(/^Sign in$/, "a").length, 1);
  p = await open(() => [403, { error: "not yours" }], signed({ standing: "contributor" })); assert.match(p.text(), /was sent from another address/); assert.doesNotMatch(p.text(), /Sign in/); assert.ok(p.storage[TOKEN]);
  // «Not found.» heisst: es gibt ihn nicht. Bei einem Fehler des Servers oder zu vielen Anfragen stand dasselbe da.
  for (const s of [404, 429, 500, 503]) { p = await open(() => [s, { error: "…" }], signed({ standing: "contributor" })); assert.match(p.text(), s === 404 ? /Not found\./ : /not reachable right now/, String(s)); assert.equal(/Not found/.test(p.text()), s === 404, String(s)); }
  for (const own of [false, true]) {
    let answer; const went = []; p = await open(() => new Promise((ok) => { answer = ok; }), signed({ standing: "owner" })); p.window.location.replace = (to) => went.push(to);
    answer([200, { ok: true, item: { id: 7, title: "Garten", area: "social", status: "confirmed", created: "2026-12-01T10:00:00.000Z", own } }]); await p.settle(); assert.deepEqual(p.errors, []);
    assert.deepEqual([went, p.withText(/^Withdraw$/, "button").length], own ? [[], 1] : [["/review?c=7"], 0]);
  }
});

// Eine Antwort 200, die sich nicht lesen lässt (ein Rechner dazwischen antwortet mit einer Seite), galt als leere Liste (zweite Durchsicht).
test("teamseite, dienste, module: eine antwort, die sich nicht lesen lässt, ist keine leere liste und kein gelungenes speichern", async () => {
  for (const [script, host, path, call] of [["assets/review.js", "review", "/review", "/api/contributions"], ["assets/services-ui.js", "svc-ui", "/services", "/api/me/services"], ["assets/module.js", "mymods", "/me/modules", "/api/me/modules"]]) {
    const p = await page({ script, hosts: [host], path, store: signed({ standing: "owner" }), api: { ["GET " + call]: () => [200, undefined] } });
    assert.deepEqual([p.errors, p.unanswered], [[], []], script); assert.doesNotMatch(p.text(), /Nothing here|Your list is empty|No published module/, script);
    assert.match(p.text(), /did not answer as expected|not reachable right now|could not be loaded/, script);
  }
  // Alle vier Dateien mit diesem api() lesen es gleich.
  for (const file of ["me.js", "module.js", "review.js", "services-ui.js"]) assert.match(read("assets", file), /function \(\) \{ return \{ s: r\.ok \? 0 : r\.status, j: \{\} \}; \}/, file);
});

test("dienste: ein fehler des servers ist keine leere liste, und ein nicht entfernter dienst sagt es", async () => {
  for (const answer of [ANSWERS.broken, ANSWERS.silent, () => [500, { error: "internal error" }]]) {
    const p = await page({ script: "assets/services-ui.js", hosts: ["svc-ui"], path: "/services", store: signed(), api: { "GET /api/me/services": answer } });
    assert.deepEqual(p.errors, []); assert.doesNotMatch(p.text(), /Your list is empty/); assert.equal(p.text(), "The platform's server is not reachable right now.");
  }
  const item = { id: 1, name: "Schulseite", what: "", group: "Public", place: "cloud", kind: "webhook", interval: 60, state: "ok", status: "ok", checked: null, beat: null, created: "2026-12-01T10:00:00.000Z", paused: false };
  for (const items of [[], [item]]) {
    const p = await page({ script: "assets/services-ui.js", hosts: ["svc-ui"], path: "/services", store: signed(), api: { "GET /api/me/services": () => [200, { ok: true, items, groups: ["Public"], places: ["cloud"], intervals: [60], max: 30 }] } });
    assert.deepEqual(p.errors, []); assert.doesNotMatch(p.text(), /not reachable/); assert.match(p.text(), items.length ? /Schulseite/ : /Your list is empty\./);
  }
  const src = read("assets", "services-ui.js"); assert.doesNotMatch(src, /"HTTP "/); assert.match(src, /method: "DELETE" \}\)\.then\(function \(x\) \{ if \(x\.s === 200\) load\(\); else rm\.textContent =/);
});

// ---------------------------------------------------------------- /me
const none = { ok: true, items: [] }, FILES = [{ id: 7, name: "eins.pdf", label: "", size: 2048, type: "application/pdf", public: false, created: "2026-12-01T10:00:00.000Z" }, { id: 8, name: "zwei.pdf", label: "", size: 4096, type: "application/pdf", public: false, created: "2026-12-01T10:00:00.000Z" }];
async function account(more = {}) {
  const URL_ = class extends URL { static createObjectURL() { return "blob:probe"; } static revokeObjectURL() {} };
  const p = await page({ script: "assets/me.js", hosts: ["me"], clock: true, store: signed({ standing: "collector" }), globals: { URL: URL_ }, api: {
    "GET /api/me": () => [200, { id: 3, kind: "email", email: "anna@example.org", name: "Anna Meier", created: "2026-12-01T10:00:00.000Z", roles: [], standing: "collector", slug: "anna_meier", ui_lang: null, public_page: false,
      profile: { org: "", role: "", about: "", bio: "", place: "", contact: "", website: "", langs: [] }, avatar: null, application: null }],
    "GET /api/me/services": () => [200, none], "GET /api/me/journal": () => [200, none], "GET /api/me/files": () => [200, { ok: true, items: FILES, used: 1, quota: 1, max_file: 1 }],
    "GET /api/contributions": () => [200, none], "GET /api/me/invites": () => [200, none], "GET /api/me/devices": () => [200, none], "GET /api/me/modules": () => [200, none], ...more } });
  assert.deepEqual(p.errors, []); return p;
}

test("einladung: beide felder tragen ihre beschriftung als namen, und eine absage nennt den grund in einem satz", async () => {
  const p = await account({ "POST /api/me/invites": () => [429, { error: "this address was invited within the last day" }] });
  const form = p.document.getElementById("invite").querySelector("form");
  for (const [tag, label] of [["input", "Address"], ["textarea", "Your message"]]) {
    const f = form.querySelector(tag), l = form.querySelectorAll("label").filter((x) => x.htmlFor === f.id);
    assert.ok(f.id, label + ": das Feld hat keine Kennung"); assert.deepEqual(l.map((x) => x.textContent), [label]);
  }
  assert.match(p.document.getElementById(form.querySelector("textarea").getAttribute("aria-describedby")).textContent, /^Optional, up to 500 characters/);
  form.querySelector("input").value = "b@example.org"; form.fire("submit"); await p.settle();
  assert.equal(form.querySelector(".note--warn").textContent, "Not sent: this address was invited within the last day.");
});

// «No entries yet.» und «No published module under your name yet.» standen auch da, wenn der Dienst mit einem Fehler antwortete (zweite Durchsicht).
test("konto: antwortet der dienst mit einem fehler, sind die listen nicht leer, sondern nicht erreichbar", async () => {
  const me = (standing) => ({ "GET /api/me": () => [200, { id: 3, kind: "email", email: "anna@example.org", name: "Anna Meier", created: "2026-12-01T10:00:00.000Z", roles: [standing], standing, slug: "anna_meier", ui_lang: null, public_page: false, profile: { langs: [] }, avatar: null, application: null }] });
  const lists = ["GET /api/me/modules", "GET /api/me/journal", "GET /api/contributions"], EMPTY = /No published module|No entries yet|No proposals sent/g, OUT = /not reachable; (?:the list waits|entries wait|the list of proposals waits)/g;
  for (const [answer, empty, out] of [[() => [200, none], 3, 0], [() => [500, { error: "internal error" }], 0, 3], [() => [200, undefined], 0, 3]]) {
    const p = await account({ ...me("contributor"), ...Object.fromEntries(lists.map((l) => [l, answer])) }), text = p.text();
    assert.deepEqual([(text.match(EMPTY) || []).length, (text.match(OUT) || []).length], [empty, out]);
    assert.ok(p.calls.some((c) => c.url === "/api/contributions?mine=1"), "die Kontoseite fragt nicht nur nach eigenen Vorschlägen");
  }
});

// «Cancel» in den Feldern für einen Eintrag, eine Datei und das Hochladen liess den Fokus oben auf der Seite zurück (zweite Durchsicht).
test("konto: nach «cancel» steht der fokus wieder auf dem knopf, der das feld geöffnet hat", async () => {
  const p = await account({ "GET /api/me/journal": () => [200, { ok: true, items: [{ id: 5, text: "Ein Eintrag", public: 0, created: "2026-12-20T10:00:00.000Z", updated: null }] }] });
  const edits = p.withText(/^Edit$/, "button"); assert.equal(edits.length, 1 + FILES.length);
  for (const b of edits) { b.focus(); b.click(); assert.notEqual(p.focused(), b); p.withText(/^Cancel$/, "button").pop().click(); assert.equal(p.focused(), b); assert.equal(p.withText(/^Cancel$/, "button").length, 0); }
  const input = p.all((n) => n.type === "file" && /\.pdf/.test(n.accept || ""))[0]; input.files = [{ name: "drei.pdf", size: 10 }]; input.fire("change"); p.withText(/^Cancel$/, "button").pop().click();
  assert.equal(p.focused().textContent, "Upload a file"); assert.deepEqual(p.errors, []);
});

test("konto: zwei private dateien zugleich: die ankunft der zweiten löscht die absage der ersten nicht", async () => {
  let arrive; const second = new Promise((r) => { arrive = r; });
  const p = await account({ "GET /api/files/3/7/eins.pdf": () => [500, { error: "internal error" }], "GET /api/files/3/8/zwei.pdf": () => second });
  const row = (id) => p.document.querySelectorAll("a").filter((a) => String(a.href).startsWith(`/api/files/3/${id}/`))[0], click = async (id) => { row(id).fire("click", { button: 0, defaultPrevented: false }); await p.settle(); };
  await click(8); assert.equal(p.withText(/^Downloading «zwei\.pdf»/).length, 1);
  await click(7); assert.equal(p.withText(/^«eins\.pdf» was not downloaded: internal error\.$/).length, 1);
  arrive([200, "%PDF"]); await p.settle();
  assert.equal(p.withText(/^«eins\.pdf» was not downloaded: internal error\.$/).length, 1, "die Absage der ersten Datei ist weg, bevor sie jemand lesen konnte");
});

test("formulare: nach einer absage steht der fokus wieder auf dem knopf, der für die dauer der anfrage gesperrt war", async () => {
  // Im Browser verliert ein gesperrter Knopf den Fokus von selbst, hier tut es blur().
  for (const file of ["me.js", "submit.js", "request.js", "review.js", "module.js"]) {
    const src = read("assets", file), a = src.indexOf("  function lock(btn) {"), body = src.slice(a, src.indexOf("\n  }\n", a) + 5); assert.ok(a > 0, file + ": lock() fehlt");
    const run = async (first, elsewhere) => {
      const p = await page({ script: { name: "lock", text: `var btn = document.createElement("button"), other = document.createElement("input"); document.body.appendChild(btn); document.body.appendChild(other);
        ${body} ${first ? "btn" : "other"}.focus(); var unlock = lock(btn); if (!btn.disabled) throw new Error("nicht gesperrt"); btn.blur(); ${elsewhere ? "other.focus();" : ""} unlock(); if (btn.disabled) throw new Error("bleibt gesperrt");` } });
      assert.deepEqual(p.errors, [], file); return p.focused()?.tag;
    };
    assert.deepEqual([await run(true, false), await run(true, true), await run(false, false)], ["button", "input", "input"], file + ": zurück zum Knopf, aber niemandem weggenommen, der schon weiter ist");
    // Kein Knopf wird an lock() vorbei gesperrt; «Sent» bleibt gesperrt, weil es nichts mehr zu senden gibt.
    assert.deepEqual((src.replace(body, "").match(/\w+\.disabled = (?:true|false).{0,14}/g) || []).filter((x) => !/^go\.disabled = true; go\.textConte/.test(x)), [], file);
  }
});

// «Zurück zur Liste» nach einer Absage hiess auf der Projektseite: die Seite wechselte, und nichts war geschehen (zweite Durchsicht).
test("projektseite: nimmt der browser nichts an, sagen es ablegen, zurückholen und löschen, und die seite bleibt", async () => {
  for (const [archived, item, then] of [[false, /^Archive project$/, null], [true, /^Restore from archive$/, null], [false, /^Delete project$/, ".dlg__ok"]]) {
    const s = three(); s.projects.c.is_archived = archived; const went = [];
    const p = await page({ script: ["assets/dialog.js", "assets/project-head.js"], path: "/project", clock: true, store: { [BOARD]: JSON.stringify(s) }, globals: { MutationObserver: class { observe() {} } },
      prepare: (body, make) => { body.appendChild(make("header", { class: "top" })); const main = make("div", { id: "main" }); main.dataset.project = "c"; body.appendChild(main);
        const head = make("div", { class: "view__head" }), title = make("div", { class: "view__title" }), input = make("input"); input.value = "School garden"; title.appendChild(input); head.appendChild(title); main.appendChild(head); } });
    assert.deepEqual(p.errors, []); const before = p.storage[BOARD], real = p.window.localStorage.setItem, loc = p.window.location;
    loc.reload = () => went.push("reload"); loc.replace = (to) => went.push(to); Object.defineProperty(loc, "href", { set: (to) => went.push(to), get: () => "" });
    const run = () => { p.body.querySelector(".top__more").click(); p.withText(item, "button")[0].click(); if (then) p.body.querySelector(then).click(); };
    p.window.localStorage.setItem = () => { throw new Error("QuotaExceededError"); }; run(); run();
    const lines = p.all((n) => n.getAttribute("role") === "alert"); assert.deepEqual([went, lines.map((n) => n.textContent), p.storage[BOARD]], [[], ["Nothing was changed: this browser's storage is full or switched off."], before], String(item));
    assert.match(lines[0].className, /note--warn/); assert.equal(p.focused().className.split(" ")[0], "top__more");
    p.window.localStorage.setItem = real; run(); assert.equal(went.length, 1, String(item)); assert.notEqual(p.storage[BOARD], before);
  }
});

// Eine ganze Karte in einer Falte (/contribute) stand unterstrichen da, mit Titel, Satz und Fuss (zweite Durchsicht).
test("falten: unterstrichen ist der verweis im text, nicht die karte", () => {
  const css = read("assets", "app.css"); assert.match(css, /\.fold__body a:not\(\.mcard\), /); assert.doesNotMatch(css, /\.fold__body a,/);
  assert.match(read("contribute.html"), /class="fold__body"[^]*?<a [^>]*class="mcard"/);
});

// ---------------------------------------------------------------- Menü, Schalter, Seitenköpfe
test("menü am telefon: escape schliesst es und gibt den fokus dem knopf zurück; eine lange adresse bleibt darin", async () => {
  let burger, rail;
  const p = await page({ script: "assets/rail-projects.js", prepare: (body, make) => { rail = make("nav", { class: "rail" }); burger = make("button", { class: "rail__burger", "aria-expanded": "false" }); rail.appendChild(burger); body.appendChild(rail); } });
  rail.fire("keydown", { key: "Escape" }); assert.equal(rail.classList.contains("is-open"), false, "Escape hat ein geschlossenes Menü geöffnet");
  burger.click(); assert.ok(rail.classList.contains("is-open")); burger.blur();
  rail.fire("keydown", { key: "Escape" }); assert.deepEqual([rail.classList.contains("is-open"), burger.getAttribute("aria-expanded"), p.focused() === burger], [false, "false", true]);
  assert.match(read("assets", "app.css"), /^\.rail__account\{ display:none; max-width:100% \}/m);
});

test("schalter für hell und dunkel: sein stand steht von anfang an da", async () => {
  for (const [stored, pressed] of [["light", "true"], ["dark", "false"], [null, "false"]]) {
    const p = await page({ script: "assets/theme.js", ready: true, store: stored ? { "entrosana-theme": stored } : {}, prepare: (body, make) => body.appendChild(make("button", { "data-theme-toggle": "" })) });
    assert.equal(p.document.querySelector("[data-theme-toggle]").getAttribute("aria-pressed"), pressed, String(stored));
  }
});

test("seitenköpfe: die vorschau eines verweises trägt überall denselben titel und satz, bei /me stand der einer anderen seite", () => {
  let n = 0;
  for (const file of readdirSync(ROOT).filter((f) => f.endsWith(".html"))) {
    const html = read(file), tag = (k) => new RegExp(`<meta (?:property|name)="${k}" content="([^"]*)"`).exec(html)?.[1];
    if (!tag("twitter:title")) continue; n++;
    assert.equal(tag("twitter:title"), tag("og:title"), file); assert.equal(tag("twitter:description"), tag("og:description"), file);
  }
  assert.ok(n >= 10, "nur " + n + " Seiten geprüft");
});

test("seiten: ein knopf oder verweis, der nur ein zeichen zeigt, trägt einen namen, und der ist übersetzbar", () => {
  let n = 0;
  for (const file of readdirSync(ROOT).filter((f) => f.endsWith(".html"))) for (const [, tag, attrs, inner] of read(file).matchAll(/<(button|a)\b([^>]*)>([\s\S]*?)<\/\1>/g)) {
    if (/[\p{L}\p{N}]/u.test(inner.replace(/<svg[\s\S]*?<\/svg>/g, "").replace(/<[^>]*>/g, "").replace(/&[a-z]+;/g, ""))) continue; n++;
    assert.match(attrs, /\baria-label="[^"]+"/, `${file}: <${tag}${attrs.slice(0, 90)}>`); assert.match(attrs, /data-i18n-attr="[^"]*aria-label:/, `${file}: der Name ist nicht übersetzbar: ${attrs.slice(0, 90)}`);
  }
  assert.ok(n >= 40, "nur " + n + " solche Knöpfe gefunden");
});

// Das kurze Menü (assets/theme.js): wer nicht angemeldet ist, sieht Tools, Modules und Contribute, darunter «More». Ohne ein Ziel für den Fokus stünde die Tastatur nach dem Druck am Anfang der Seite,
// denn der Knopf verschwindet (Lücke in den Tests, die der zehnte Leser fand).
test("kurzes menü: «More» steht gleich unter «Contribute»; gedrückt steht das ganze menü da, der fokus auf seinem ersten eintrag, und die nächste seite zeigt es gleich ganz", async () => {
  const PATHS = ["/workspace", "/services", "/tools", "/modules", "/contribute", "/records"], menu = (body, make) => { const list = body.appendChild(make("div", { class: "rail__list" })); for (const href of PATHS) list.appendChild(make("a", { class: "rail__item", href })); };
  const open = async (store = {}, path = "/modules") => { const p = await page({ script: "assets/theme.js", ready: true, path, prepare: menu, store }); assert.deepEqual(p.errors, []); return { p, html: p.document.documentElement, list: p.document.querySelector(".rail__list"), more: p.document.querySelector(".rail__more") }; };
  const a = await open(); assert.equal(a.html.getAttribute("data-rail"), "short"); assert.equal(a.more.textContent.trim(), "More"); assert.deepEqual([a.more.tag, a.more.type], ["button", "button"]);
  assert.equal(a.list.children.indexOf(a.more), PATHS.indexOf("/contribute") + 1, "gleich nach «Contribute», vor dem, was noch zu ist");
  a.more.focus(); a.more.click(); assert.equal(a.html.getAttribute("data-rail"), null); assert.equal(a.p.document.querySelector(".rail__more"), null); assert.equal(a.p.focused(), a.list.children[0], "der Fokus steht nirgends"); assert.equal(a.p.focused().getAttribute("href"), "/workspace");
  const b = await open({ ...a.p.storage }); assert.deepEqual([b.html.getAttribute("data-rail"), b.more], [null, null]);
  // Auf den Seiten, deren Eintrag sonst fehlte, und angemeldet ist das Menü von Anfang an ganz.
  for (const path of ["/workspace", "/projects", "/project", "/records", "/services"]) { const c = await open({}, path); assert.deepEqual([c.html.getAttribute("data-rail"), c.more], [null, null], path); }
  const d = await open({ "entrosana-app:token": JSON.stringify({ token: "tok", expires: new Date(Date.now() + 864e5).toISOString() }) }); assert.deepEqual([d.html.getAttribute("data-rail"), d.more], [null, null]);
  const e = await open({ "entrosana-app:token": JSON.stringify({ token: "tok", expires: "2026-01-01T00:00:00.000Z" }) }); assert.equal(e.html.getAttribute("data-rail"), "short", "eine abgelaufene Anmeldung ist keine");
});
