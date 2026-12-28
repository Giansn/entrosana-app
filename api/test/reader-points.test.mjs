// reader-points.test.mjs — was einer Lehrperson beim Lesen und Ausfüllen im Weg stand (COM, Abschnitt 4; Auftrag vom 2026-12-27, live ab 2026-12-28).
//   K1  Getipptes im Profil ging ohne ein Wort verloren: beim Verlassen der Seite und wenn sie sich neu zeichnete (neues Bild, Bewerbung).
//   K2  «By creating an account you accept the guidelines» stand als letzter Satz unter der Frage nach dem Alter.
//   K6  Die Kontoseite zählte Projekte, die niemand angefangen hat, und eine Checkliste zweimal.
//   K9  Schulleitungen konnten ihre Rolle nicht angeben.    K10 «Create an account» stand auch da, wenn man angemeldet ist.
//   K15 Die Bitte, keine Daten von Kindern zu senden, fehlte bei einer Anfrage; dazu der Satz über den Preis.
// Dazu drei Sätze an ihrem Ort: der Stand als Beitragende im Vorschlagsformular, der Knopf der Gebietsseiten, unbenutzte Konten.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { page, sealing } from "./page-stand-in.mjs";
import { readCatalogue } from "../publish.mjs";
import { DORMANT_NOTICE_MS, DORMANT_GRACE_MS } from "../maintenance.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", ".."), read = (...p) => readFileSync(join(ROOT, ...p), "utf8");
const KEY = "entrosana-app:token", LATER = new Date(Date.now() + 30 * 86400e3).toISOString(), none = { ok: true, items: [] };
const signedIn = (standing = "collector", expires = LATER) => ({ [KEY]: JSON.stringify({ token: "tok", expires, id: 3, standing, email: "anna@example.org", name: "Anna Meier" }) });

// /me mit einem Dienst, der sich merkt, was gespeichert ist.
async function account({ standing = "collector", store = {}, patch = null, id = 3, scripts = ["assets/languages.js", "assets/app.js", "assets/me.js"] } = {}) {
  const me = { id, kind: "email", email: "anna@example.org", name: "Anna Meier", created: "2026-12-01T10:00:00.000Z", roles: [], standing, slug: "anna_meier", ui_lang: null, public_page: false,
    profile: { org: "", role: "", about: "Stored line", bio: "", place: "", contact: "", website: "", langs: ["de"] }, avatar: "k1", application: null };
  const p = await page({ script: scripts, hosts: ["me"], path: "/me", store: { ...signedIn(standing), ...store }, globals: { crypto: sealing().crypto, TextEncoder, __seeds: {}, confirm: () => true }, api: {
    "GET /api/me": () => [200, me], "PATCH /api/me": (r) => (patch ? patch(r, me) : (Object.assign(me.profile, r.body.profile || r.body), me.profile.about = me.profile.about.trim(), [200, { ok: true }])), "DELETE /api/me/avatar": () => { me.avatar = null; return [200, { ok: true }]; }, "DELETE /api/me/token": () => [200, { ok: true }],
    "GET /api/me/services": () => [200, none], "GET /api/me/journal": () => [200, none], "GET /api/me/files": () => [200, { ...none, used: 0, quota: 1, max_file: 1 }], "GET /api/contributions": () => [200, none], "GET /api/me/invites": () => [200, none],
    "GET /api/me/devices": () => [200, none], "GET /api/me/modules": () => [200, none], "GET /api/applications": () => [200, none], "GET /api/actors": () => [200, none] } });
  assert.deepEqual(p.errors, []); assert.deepEqual(p.unanswered, []);
  const pane = () => p.document.getElementById("me-pane-profile"), about = () => pane().querySelectorAll("textarea")[0], button = (t) => p.all((n) => n.tag === "button" && n.textContent === t)[0];
  return { p, me, pane, about, button, type: (field, v) => { field.value = v; field.fire("input"); }, asks: () => { let n = 0; p.fireWindow("beforeunload", { preventDefault() { n++; } }); return n; },
    said: () => pane().querySelectorAll(".note").map((n) => n.textContent).filter((t) => /Not saved/.test(t)) };
}

test("K1: wer im profil etwas getippt hat, wird vor dem verlassen gefragt; wer es zurücknimmt oder speichert, nicht mehr", async () => {
  const s = await account(); assert.equal(s.about().value, "Stored line"); assert.equal(s.asks(), 0); assert.deepEqual(s.said(), []);
  s.type(s.about(), "Stored line, and more"); assert.equal(s.asks(), 1, "die Seite lässt sich ohne Nachfrage verlassen"); assert.deepEqual(s.said(), ["Not saved yet."]);
  s.type(s.about(), "Stored line"); assert.equal(s.asks(), 0); assert.deepEqual(s.said(), []);
  // Eine Sprache zählt auch.
  const lang = s.p.all((n) => n.getAttribute("role") === "combobox")[0]; lang.value = "french"; lang.fire("input"); s.p.all((n) => n.className === "langpick__opt")[0].click(); assert.equal(s.asks(), 1);
  s.p.all((n) => n.className === "langpick__x").at(-1).click(); assert.equal(s.asks(), 0);
  // Der Dienst kürzt Leerzeichen am Rand: gespeichert ist gespeichert, auch wenn das Feld danach anders aussieht als getippt.
  s.type(s.about(), "New line  "); s.button("Save profile").parentNode.parentNode.fire("submit"); await s.p.settle();
  assert.equal(s.about().value, "New line"); assert.equal(s.asks(), 0, "nach dem Speichern fragt die Seite weiter"); assert.deepEqual(s.said(), []); assert.deepEqual(s.p.errors, []);
});

test("K1: zeichnet die seite sich neu, bleibt stehen, was getippt war, mit sprachen, und die seite sagt es", async () => {
  const s = await account(); s.type(s.about(), "Typed, not saved"); const lang = s.p.all((n) => n.getAttribute("role") === "combobox")[0]; lang.value = "french"; lang.fire("input"); s.p.all((n) => n.className === "langpick__opt")[0].click();
  const before = s.about(); s.button("Remove picture").click(); await s.p.settle(); assert.equal(s.about() === before, false, "die Seite hat sich nicht neu gezeichnet: der Test prüft nichts");
  assert.equal(s.about().value, "Typed, not saved"); assert.match(s.pane().querySelectorAll(".langpick__chips")[0].textContent, /^Deutsch×Français×$/); assert.deepEqual(s.said(), ["Not saved yet: what you typed here is still only on this page."]); assert.equal(s.asks(), 1);
});

test("K1: was während des speicherns dazukommt, bleibt; lehnt der dienst ab, auch; nach dem abmelden fragt niemand mehr", async () => {
  let go; const s = await account({ patch: (r, me) => new Promise((ok) => { go = () => { Object.assign(me.profile, r.body.profile || r.body); ok([200, { ok: true }]); }; }) });
  s.type(s.about(), "First"); s.button("Save profile").parentNode.parentNode.fire("submit"); await s.p.settle(); s.type(s.about(), "First and second"); go(); await s.p.settle();
  assert.equal(s.me.profile.about, "First"); assert.equal(s.about().value, "First and second"); assert.equal(s.asks(), 1);
  const no = await account({ patch: () => [400, { error: "too long" }] }); no.type(no.about(), "Refused"); no.button("Save profile").parentNode.parentNode.fire("submit"); await no.p.settle(); assert.equal(no.about().value, "Refused"); assert.equal(no.asks(), 1); assert.deepEqual(no.said(), ["Not saved: too long."]);
  no.button("Sign out on this device").click(); await no.p.settle(); assert.equal(!!no.pane(), false); assert.equal(no.asks(), 0, "die Seite fragt nach einem Text, den niemand mehr sieht");
  assert.equal(no.p.focused().textContent, "Signed out on this device. Other devices stay signed in.", "der Satz steht da, aber der Fokus ist mit dem Knopf verschwunden");
});

test("K2: dass man die richtlinien annimmt, steht für sich direkt über dem knopf, und der knopf nennt den satz", async () => {
  const p = await page({ script: "assets/me.js", hosts: ["me"], path: "/me" }); assert.deepEqual(p.errors, []);
  const f = p.all((n) => n.tag === "form")[0], send = p.all((n) => n.tag === "button" && n.textContent === "Send me the link")[0], rows = [...f.children], line = rows[rows.indexOf(send.parentNode) - 1];
  assert.equal(line.textContent, "By creating an account you accept the guidelines."); assert.equal(line.querySelectorAll("a").map((a) => a.href).join(), "/guidelines"); assert.equal(send.getAttribute("aria-describedby"), line.id); assert.doesNotMatch(line.className, /\b(?:help|fine|quiet)\b/);
  assert.equal(p.document.getElementById("age-help").textContent, "Required. The platform stores no age; it only asks. Younger learners take part through a teacher or a parent, who holds the account.");
});

test("K6: die kontoseite zählt, was angefangen ist: keine unberührten vorschläge, kein archiviertes, keine checkliste zweimal", async () => {
  const task = (section_id, checked = false) => ({ id: "t" + Math.random(), content: "Step", section_id, checked }), fresh = (name) => ({ name, tasks: [task("pending"), task("pending")] });
  const suggested = { "hub/004": fresh("Four"), "hub/005": fresh("Five"), "hub/006": fresh("Six") }, count = async (projects, files = {}) => {
    const s = await account({ store: { "entrosana-todo-demo:v3": JSON.stringify({ projects }), "entrosana-app:v1": JSON.stringify({ created: null, projects: files, records: [] }) } });
    return s.p.all((n) => n.getAttribute("href") === "/projects" || n.href === "/projects").map((n) => n.textContent).find((t) => /^Projects/.test(t));
  };
  assert.match(await count(suggested), /steps0$/); const file = { "hub/001": { id: "hub/001", title: "One", steps: [{ content: "a" }, { content: "b" }, { content: "c" }] } };
  assert.match(await count({ ...suggested, "hub/001": { name: "One", tasks: [task("pending"), task("pending"), task("done", true)] }, x: { name: "Mine", tasks: [task("in_progress"), task("pending")] }, old: { name: "Old", is_archived: true, tasks: [task("pending")] } }, file), /steps2 · 4 open steps$/);
  // Ein Vorschlag zählt, sobald jemand etwas darin bewegt hat.
  assert.match(await count({ ...suggested, "hub/004": { name: "Four", tasks: [task("in_progress"), task("pending")] } }), /steps1 · 2 open steps$/);
  assert.match(await count({ ...suggested, x: { name: "Mine", tasks: [task("in_progress"), task("done", true)] } }), /steps1 · 1 open step$/);
});

// Zweiter Blick, 2026-12-28: der Entwurf merkte sich alle Felder, und «Save profile» schickte alle. Beides schrieb alte Werte über neuere von einem anderen Gerät.
test("K1: gespeichert wird nur, was hier geändert wurde; was inzwischen ein anderes gerät gespeichert hat, bleibt, auch wenn die seite sich neu zeichnet", async () => {
  const open = async () => { const sent = [], s = await account({ patch: (r, me) => { sent.push(r.body); const { name, ...rest } = r.body; if (name) me.name = name; Object.assign(me.profile, rest); return [200, { ok: true }]; } });
    return { ...s, sent, place: () => s.pane().querySelectorAll("input").find((n) => n.autocomplete === "address-level2"), save: async () => { s.button("Save profile").closest("form").fire("submit"); await s.p.settle(); assert.deepEqual(s.p.errors, []); } }; };
  let s = await open(); s.type(s.about(), " Only this "); s.me.profile.place = "Bern"; await s.save(); assert.deepEqual(s.sent, [{ about: "Only this", text_lang_was: null }]); assert.equal(s.me.profile.place, "Bern", "der Ort vom anderen Gerät ist überschrieben"); assert.equal(s.place().value, "Bern"); assert.equal(s.asks(), 0);
  // Dazwischen zeichnet die Seite sich neu: sie zeigt den neuen Ort und behält, was hier getippt ist.
  s = await open(); s.type(s.about(), "Typed here"); s.me.profile.place = "Bern"; const before = s.about(); s.button("Remove picture").click(); await s.p.settle(); assert.equal(s.about() === before, false, "die Seite hat sich nicht neu gezeichnet: der Test prüft nichts");
  assert.equal(s.about().value, "Typed here"); assert.equal(s.place().value, "Bern", "der Entwurf hat den alten Ort zurückgebracht"); assert.equal(s.asks(), 1); await s.save(); assert.deepEqual(s.sent, [{ about: "Typed here", text_lang_was: null }]); assert.equal(s.me.profile.place, "Bern");
  // Nur eine Sprache; und ohne Änderung geht nichts hinaus, die Seite liest nur neu.
  s = await open(); s.p.all((n) => n.className === "langpick__x")[0].click(); await s.save(); assert.deepEqual(s.sent, [{ langs: [] }]); await s.save(); assert.equal(s.sent.length, 1); assert.deepEqual(s.said(), []);
});

test("K9: «School head» steht in jeder liste der rollen, und die listen sind dieselben", () => {
  const keys = (s) => [...s.matchAll(/"([a-z-]+)"/g)].map((m) => m[1]);
  const service = keys(/const ROLES = \[([^\]]+)\]/.exec(read("api", "server.mjs"))[1]); assert.ok(service.includes("school-head"));
  const form = [...read("assets", "me.js").match(/var ROLES = \[\["", "—"\],(.*)\];/)[1].matchAll(/\["([a-z-]+)", t\("me\.role\./g)].map((m) => m[1]); assert.deepEqual(form, service);
  const shown = [...read("assets", "profile.js").match(/var ROLES = \{(.*)\};/)[1].matchAll(/(?:^|, | )"?([a-z-]+)"?: t\("profile\.role\./g)].map((m) => m[1]); assert.deepEqual(shown, service);
  const team = [...read("admin-app.py").match(/ROLE_DE = \{(.*)\}/)[1].matchAll(/"([a-z-]+)": "/g)].map((m) => m[1]); assert.deepEqual(team, service);
  for (const d of ["docs-site", "docs-dev"]) { const row = read(d, "reference", "accounts-and-profiles.md").match(/\| `role` \| one of (.*) \|/)[1]; assert.deepEqual([...row.matchAll(/`([a-z-]+)`/g)].map((m) => m[1]), service, d); }
});

test("K10: wer angemeldet ist, sieht auf der startseite kein «Create an account»; entschieden wird vor dem ersten bild", async () => {
  const run = async (store) => { const p = await page({ script: "assets/theme.js", path: "/start", store }); assert.deepEqual(p.errors, []); return p.document.documentElement.hasAttribute("data-in"); };
  assert.equal(await run(signedIn()), true); assert.equal(await run({}), false); assert.equal(await run(signedIn("collector", "2026-01-01T00:00:00.000Z")), false, "abgelaufen heisst nicht angemeldet");
  const start = read("start.html"); assert.equal((start.match(/<a [^>]*data-join[^>]*>Create an account<\/a>/g) || []).length, 1); assert.equal((start.match(/Create an account<\/a>/g) || []).length, 1);
  assert.match(read("assets", "app.css"), /^\[data-in\] \[data-join\]\{ display:none \}/m); assert.ok(start.indexOf("/assets/theme.js") < start.indexOf("<body"), "theme.js läuft nicht vor dem Rumpf");
});

test("K15: eine anfrage bittet, keine daten von kindern zu senden, und sagt vor dem knopf, wie der preis entsteht, ausser wo niemand zahlt", async () => {
  const form = async (kind) => { const p = await page({ script: "assets/request.js", hosts: ["request"], path: "/request", search: kind ? "?kind=" + kind : "" }); assert.deepEqual(p.errors, []); return p; };
  const PRICE = "You get a priced proposal before anything starts. We agree on the price together, according to your income; no one should have to go without our services for lack of money.";
  const see = (p) => { const line = p.all((n) => n.textContent === PRICE && n.tag === "p")[0], send = p.all((n) => n.tag === "button" && n.type === "submit")[0]; assert.ok(!!line, "der Satz fehlt"); return [!line.hidden, send.getAttribute("aria-describedby") === line.id]; };
  const p = await form(), select = p.all((n) => n.tag === "select")[0], text = p.all((n) => n.tag === "textarea")[0]; assert.match(text.closest(".field").textContent, /Never send personal data of children; name the group, not the child\./);
  for (const o of select.children) { select.value = o.value; select.fire("change"); const pays = !["report", "contribute", "other"].includes(o.value); assert.deepEqual(see(p), [pays, pays], o.value); }   // «Something else» (2026-12-28): dorthin schickt eine Checkliste, wer übersetzen will
  assert.deepEqual(see(await form("report")), [false, false], "wer von einem Modul kommt und es melden will, liest vom Preis"); assert.deepEqual(see(await form("module")), [true, true]);
});

test("anfrage: von einer gebietsseite aus nennt sie ein gebiet, von einem modul aus ein modul", async () => {
  const items = [...readCatalogue(join(ROOT, "assets", "catalogue.js")).modules.list], first = async (slug) => { const p = await page({ script: ["assets/catalogue.js", "assets/request.js"], hosts: ["request"], path: "/request", search: "?kind=module&module=" + slug }); assert.deepEqual(p.errors, []); return p.all((n) => n.tag === "textarea")[0].value; };
  for (const e of items) assert.equal(await first(e.slug), `About the ${e.track === "onrequest" ? "area" : "module"} https://entrosana.app/modules/${e.slug}\n\n`); assert.ok(items.some((e) => e.track !== "onrequest"));
  assert.equal(await first("not-in-the-catalogue"), "About the module https://entrosana.app/modules/not-in-the-catalogue\n\n");
  const html = read("request.html"); assert.ok(html.indexOf("/assets/catalogue.js") > 0 && html.indexOf("/assets/catalogue.js") < html.indexOf("/assets/request.js"), "die Seite lädt den Katalog nicht, oder zu spät");
});

test("vorschlag: wer den stand «contributor» nicht hat, liest vor der lizenz, dass es ihn braucht", async () => {
  const line = async (store) => { const p = await page({ script: "assets/submit.js", hosts: ["submit"], store }); assert.deepEqual(p.errors, []); const at = p.all((n) => n.tag === "p" && /^The team reads your proposal and writes to you\. For your module to be published, you also need contributor standing; you apply for it on your account page\.$/.test(n.textContent)); return at.length ? at[0].nextSibling.id : null; };
  assert.equal(await line({}), "submit-licence"); assert.equal(await line(signedIn("collector")), "submit-licence"); for (const s of ["contributor", "reviewer", "owner"]) assert.equal(await line(signedIn(s)), null, s);
});

test("modulseite: die drei gebiete laden zu einem modul in diesem gebiet ein, ein modul zu sich selbst", async () => {
  const items = [...readCatalogue(join(ROOT, "assets", "catalogue.js")).modules.list], areas = items.filter((e) => e.track === "onrequest"); assert.equal(areas.length, 3);
  const ask = async (e) => { const p = await page({ script: ["assets/catalogue.js", "assets/detail.js"], path: "/modules/" + e.slug, hosts: ["detail"], api: { "GET /api/modules/meta": () => [200, none], "GET /api/points": () => [200, { counts: {}, mine: [] }] } }); assert.deepEqual(p.errors, []);
    return p.all((n) => n.tag === "a" && /^\/request\?kind=module&/.test(n.href || ""))[0].textContent; };
  for (const e of areas) assert.equal(await ask(e), "Request a module in this area", e.slug);
  for (const e of items.filter((x) => x.track !== "onrequest")) assert.equal(await ask(e), e.downloads ? "Ask us to run it with you" : "Request this module", e.slug);
});

test("konto: was mit einem unbenutzten konto geschieht, steht da, ausser beim team, dessen konten der dienst nie von selbst löscht", async () => {
  const LINE = "Unused accounts: if nobody signs in for 24 months, we write to you. If nobody signs in during the three months after that either, the account is erased in the same way as if you had erased it.";
  assert.equal(DORMANT_NOTICE_MS / 86400e3, 730); assert.equal(DORMANT_GRACE_MS / 86400e3, 92);
  for (const [standing, there] of [["collector", 1], ["contributor", 1], ["reviewer", 0], ["owner", 0]]) { const s = await account({ standing }); assert.equal(s.p.all((n) => n.tag === "p" && n.textContent === LINE).length, there, standing); }
});
