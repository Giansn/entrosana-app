// hold-page.test.mjs — was die Seiten zeigen, wenn das Team ein Konto zurückhält (029, 2026-12-27): die Kontoseite sagt es,
// nennt den Grund und den Weg für einen Widerspruch und behauptet nirgends, dass andere etwas sehen; die Liste der Konten
// nennt Art und Grund; und am Fuss jeder öffentlichen Seite steht, wie man sie meldet. Skripte in einer Seite ohne Browser
// (page-stand-in.mjs); im Browser prüft es das Skript des Eigentümers an der laufenden Kopie.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { page } from "./page-stand-in.mjs";

const KEY = "entrosana-app:token", LATER = new Date(Date.now() + 30 * 86400e3).toISOString(), none = { ok: true, items: [] };
const HOLD = { since: "2026-12-27T15:00:00.000Z", reason: "Die Seite spricht für eine Schule,\ndie nichts davon weiss." };
const FILES = [{ id: 7, name: "privat.pdf", label: "", size: 2048, type: "application/pdf", public: false, created: "2026-12-01T10:00:00.000Z" }, { id: 8, name: "offen.pdf", label: "", size: 2048, type: "application/pdf", public: true, created: "2026-12-01T10:00:00.000Z" }];
// clock: die Seite gibt die Adresse einer geholten Datei nach einer Minute frei; mit der echten Uhr wartete der Test darauf.
async function account(more = {}, patch = (b) => [200, { ok: true, name: "Anna Meier", public_page: b.public_page, profile: {} }]) {
  const saved = [], URL_ = class extends URL { static createObjectURL(b) { saved.push(b.parts.join("")); return "blob:probe"; } static revokeObjectURL() {} };
  const me = { id: 3, kind: "email", email: "anna@example.org", name: "Anna Meier", created: "2026-12-01T10:00:00.000Z", roles: [], standing: "collector", slug: "anna_meier", ui_lang: null, public_page: true, hold: HOLD, profile: { org: "", role: "", about: "", bio: "", place: "", contact: "", website: "", langs: [] }, avatar: null, application: null, ...more };
  const p = await page({ script: "assets/me.js", hosts: ["me"], clock: true, globals: { URL: URL_ }, store: { [KEY]: JSON.stringify({ token: "tok", expires: LATER, id: 3, standing: "collector" }) }, api: {
    "GET /api/me": () => [200, me], "PATCH /api/me": (r) => patch(r.body), "GET /api/me/services": () => [200, none], "GET /api/me/journal": () => [200, none], "GET /api/me/files": () => [200, { ok: true, items: FILES, used: 1, quota: 1, max_file: 1 }],
    "GET /api/contributions": () => [200, none], "GET /api/me/invites": () => [200, none], "GET /api/me/devices": () => [200, none], "GET /api/me/modules": () => [200, none],
    "GET /api/files/3/7/privat.pdf": () => [200, "%PDF privat"], "GET /api/files/3/8/offen.pdf": () => [200, "%PDF offen"] } });
  assert.deepEqual(p.errors, []);
  const row = (id) => p.all((n) => n.tag === "a" && String(n.href).startsWith(`/api/files/3/${id}/`))[0];
  const click = async (id) => { let stopped = false; row(id).fire("click", { button: 0, defaultPrevented: false, preventDefault() { stopped = true; } }); await p.settle(); return stopped; };
  return { p, saved, row, click, own: () => p.all((n) => n.tag === "a" && /^\/(p|contributors)\//.test(String(n.href || ""))), note: () => p.all((n) => n.className === "pfh")[0] };
}

// Der Schalter der öffentlichen Seite: der eine mit einer Beschreibung.
const described = (p) => { const all = p.all((n) => n.tag === "input" && /^me-(hold|page-help)/.test(n.getAttribute("aria-describedby") || "")); assert.equal(all.length, 1); return all; };

test("kontoseite: sie sagt, dass die seite aus der öffentlichkeit genommen ist, warum, und wohin ein widerspruch geht", async () => {
  const { p, note, own, row, click, saved } = await account();
  assert.deepEqual(note().children.map((c) => c.textContent), [
    "Your public page is on hold: the team has taken it out of public view.",
    "Reason given by the team, 2026-12-27: " + HOLD.reason,
    "Nobody else can open your page, your public files or your picture, and the search does not find you. Until the team lifts the hold, no invitation goes out in your name, and you cannot change the text of a published module. Nothing was changed or deleted: you can still read, change, download and erase what is in your account. This switch saves at once, but switching the page on does not lift the hold.",
    "If you object, write to info@entrosana.com and say why. A person on our team decides about it. A large language model (LLM) can read the mail too."]);
  assert.deepEqual(note().querySelectorAll("a").map((a) => a.href), ["mailto:info@entrosana.com?subject=Hold%3A%20https%3A%2F%2Fentrosana.app%2Fp%2F3"]);
  // Er beschreibt den Schalter, anstelle des Satzes «a page anyone can open», und nichts verweist auf die eigene Seite.
  assert.deepEqual(described(p)[0].getAttribute("aria-describedby").split(" ").map((id) => p.all((n) => n.id === id).map((n) => note().children.indexOf(n))), [[0], [2]]); assert.equal(p.all((n) => n.id === "me-page-help").length, 0);
  assert.doesNotMatch(p.text(), /page anyone can open/); assert.deepEqual(own(), []);
  // Bei Dateien und Journal steht es je in einem Satz; eine öffentliche Datei heisst so und öffnet mit der Anmeldung.
  assert.equal(p.withText(/^While the team's hold stands, only you see what is public here\. The reason is under «Profile»\.$/).length, 2);
  assert.match(row(8).textContent, /public, on hold/); assert.match(row(7).textContent, /private/); assert.doesNotMatch(row(7).textContent, /on hold/);
  assert.equal(await click(8), true, "der Verweis allein antwortet mit 404"); assert.equal(await click(7), true); assert.deepEqual(saved, ["%PDF offen", "%PDF privat"]);
});

test("kontoseite: der schalter speichert weiter, und die antwort verspricht nichts", async () => {
  const { p, own } = await account({ public_page: false });
  const box = described(p)[0]; assert.equal(box.checked, false);
  box.checked = true; box.fire("change"); await p.settle();
  assert.deepEqual(p.calls.filter((c) => c.method === "PATCH").length, 1);
  assert.match(p.text(), /Saved: your public page is switched on, but the team's hold keeps it out of public view\./); assert.doesNotMatch(p.text(), /is now public|anyone can open/); assert.deepEqual(own(), []);
});

test("kontoseite: ohne zurückhalten steht nichts davon da", async () => {
  for (const hold of [null, undefined]) {
    const { p, note, own, row, click, saved } = await account({ hold });
    assert.equal(note(), undefined); assert.doesNotMatch(p.text(), /\bon hold\b|the team's hold|out of public view\./); assert.match(p.text(), /page anyone can open/); assert.equal(own().length, 1);
    assert.match(row(8).textContent, /public/); assert.equal(await click(8), false); assert.deepEqual(saved, []);
  }
});

test("liste der konten: «organisation» steht am namen, auch wenn die seite aus ist; ein zurückgehaltenes konto sagt seit wann und warum", async () => {
  const row = { kind: "email", created: "2026-12-01T10:00:00.000Z", roles: [], standing: "collector", profile: {} };
  const p = await page({ script: "assets/review.js", hosts: ["review"], search: "?tab=members", store: { [KEY]: JSON.stringify({ token: "tok", expires: LATER, id: 1, standing: "owner" }) }, api: { "GET /api/actors": () => [200, { ok: true, items: [
    { ...row, id: 4, email: "a@example.org", name: "Verein Eins", public_page: true, page_kind: "organisation", hold: null }, { ...row, id: 5, email: "b@example.org", name: "Verein Zwei", public_page: false, page_kind: "organisation", hold: null },
    { ...row, id: 6, email: "c@example.org", name: "Verein Drei", public_page: true, page_kind: "organisation", hold: HOLD }, { ...row, id: 7, email: "d@example.org", name: "Dora Vier", public_page: true, page_kind: "person", hold: null }, { ...row, id: 8, email: "e@example.org", name: "Alt Ohne", public_page: true }] }] } });
  assert.deepEqual(p.errors, []);
  const title = (name) => p.all((n) => n.className === "rev__t" && n.textContent.startsWith(name))[0];
  assert.deepEqual(["Verein Eins", "Verein Zwei", "Verein Drei", "Dora Vier", "Alt Ohne"].map((n) => title(n).textContent), ["Verein Eins organisation", "Verein Zwei organisation", "Verein Drei organisation", "Dora Vier", "Alt Ohne"]);
  assert.deepEqual(p.all((n) => n.tag === "a" && /^\/p\//.test(String(n.href))).map((a) => a.href).sort(), ["/p/4", "/p/4", "/p/7", "/p/7", "/p/8", "/p/8"]);   // Name und Knopf je Konto mit offener Seite
  assert.equal(p.withText(/^Out of public view since 2026-12-27: Die Seite spricht für eine Schule,\ndie nichts davon weiss\.$/).length, 1);
  assert.equal(p.withText(/^on hold$/, "span").length, 1); assert.equal(p.withText(/^no public page$/, "span").length, 1);
});

test("öffentliche seite: am fuss steht, dass entrosana sie nicht prüft und wie man sie meldet, bei person und organisation, zuletzt", async () => {
  for (const kind of ["person", "organisation"]) for (const path of ["/p/3", "/contributors/schule_am_see"]) {
    const profile = { id: 3, name: "Schule am See", slug: "schule_am_see", kind, sections: ["about"], standing: "contributor", since: "2026-12-01", avatar: null, contact: "", files: [], profile: { org: "", role: "", about: "", bio: "Wir.", place: "", website: "", langs: [] }, links: [], works: [], modules: [], journal: [] };
    const p = await page({ script: "assets/profile.js", path, hosts: ["profile"], globals: { __languages: [], __catalogue: {} }, api: { ["GET /api/profiles/" + (path === "/p/3" ? "3" : "slug/schule_am_see")]: () => [200, { ok: true, profile }] } });
    assert.deepEqual(p.errors, []);
    const line = p.all((n) => n.className === "pfr"); assert.equal(line.length, 1); assert.equal(line[0].textContent, "Whoever holds the account writes this page; entrosana does not check it. Something wrong with it or with one of its files? Write to info@entrosana.com.");
    assert.equal(line[0].parentNode.children.at(-1), line[0], "die Zeile steht nicht am Fuss");
    // Eine Mail an das Postfach, das eine Person liest; der Betreff nennt die feste Adresse der Seite.
    assert.deepEqual(line[0].querySelectorAll("a").map((a) => a.href), ["mailto:info@entrosana.com?subject=Report%3A%20https%3A%2F%2Fentrosana.app%2Fp%2F3"]);
  }
  // Gibt es die Seite nicht (oder hält das Team sie zurück), sagt sie nicht, welcher der Gründe es ist, und nennt keine Meldung.
  const p = await page({ script: "assets/profile.js", path: "/p/3", hosts: ["profile"], globals: { __languages: [], __catalogue: {} }, api: { "GET /api/profiles/3": () => [404, { error: "no public profile" }] } });
  assert.match(p.text(), /No public profile here/); assert.match(p.text(), /Either the address is wrong, or this page is not public\./); assert.equal(p.all((n) => n.className === "pfr").length, 0);
});

// Am 2026-12-28 nahm der Eigentümer den Hinweis auf das Sprachmodell aus diesem Satz. Sonst sagt jeder Weg zu einem unserer Postfächer, dass ein LLM es lesen kann (page-texts.test.mjs);
// dieser eine Satz sagt es nicht mehr. Die Richtlinien und das Handbuch sagen es weiter: der Test darunter.
test("öffentliche seite: der letzte satz endet mit der adresse und nennt kein sprachmodell, in jeder sprache", () => {
  const dir = new URL("../../assets/i18n/", import.meta.url), said = {};
  for (const f of readdirSync(dir).filter((x) => x.endsWith(".json"))) { const j = JSON.parse(readFileSync(new URL(f, dir), "utf8")), v = (j.strings || j)["profile.report"]; if (v) said[f] = v.text; }
  assert.ok(said["en.json"] && said["de.json"], "der Satz fehlt in einem Wörterbuch");
  for (const [f, text] of Object.entries(said)) { assert.match(text, / \{mail\}\.$/, f + ": der Satz endet nicht mit der Adresse"); assert.doesNotMatch(text, /\bLLM\b|language model|Sprachmodell|modelo de lenguaje/i, f + ": der Satz nennt wieder ein Sprachmodell"); }
});

test("die regel steht in den richtlinien und in beiden dokumentationen, wörtlich", () => {
  const rule = "To report a public page or a file, write to info@entrosana.com with its address and what is wrong with it. A person on our team decides about it. A large language model (LLM) can read the mail too. If we take something out of public view, the account holder gets the reason and can object.";
  const read = (f) => readFileSync(new URL("../../" + f, import.meta.url), "utf8");
  for (const f of ["guidelines.html", "docs-site/get-started/set-up-your-profile.md", "docs-dev/get-started/set-up-your-profile.md"]) for (const r of [rule, "A public page presents you, or an organisation you may speak for."]) assert.equal(read(f).split(r).length, 2, f + ": " + r);
  // Was die Skripte an eigenen Klassen setzen, hat eine Regel.
  for (const c of ["pfh", "pfh__t", "pfh__r", "pfh__here", "pfr"]) assert.match(read("assets/portfolio.css"), new RegExp("\\." + c + "\\b"), c);
});
