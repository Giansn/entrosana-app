// account-tabs.test.mjs — die Reiter der Kontoseite /me (vierte Runde nach der dritten Prüfung vom 2026-12-27, N5:
// «aria-required-parent», von axe als kritisch gemeldet).
// Die vier Knöpfe «My work», «Profile», «Account», «Invite» trugen role=tab, standen aber in keiner tablist: ein
// Bildschirmleser sagte «Reiter» an, ohne zu wissen, wie viele es sind und welcher gewählt ist, und nichts verband einen
// Reiter mit seinem Fach. Mit der Tastatur ging es nur von Knopf zu Knopf.
// Jetzt ist die Zeile eine tablist mit Namen, jeder Reiter nennt sein Fach und jedes Fach seinen Reiter, in der
// Tab-Reihenfolge steht nur der gewählte Reiter, und Pfeil links, Pfeil rechts, Pos1 und Ende wechseln den Reiter und
// nehmen den Fokus mit (dasselbe Muster wie die Gebiete auf /modules). Die Adressen bleiben, wie sie waren: «/me» für
// «My work», «/me#profile», «/me#account», «/me#invite»; ein Verweis auf eine davon öffnet den Reiter.
// Das Skript der Seite läuft im Seitenersatz (page-stand-in.mjs) gegen vorbereitete Antworten des Dienstes.
import { test } from "node:test";
import assert from "node:assert/strict";
import { page } from "./page-stand-in.mjs";

const KEY = "entrosana-app:token", LATER = new Date(Date.now() + 30 * 86400e3).toISOString(), none = { ok: true, items: [] };

async function account({ hash = "", standing = "collector", name = "Anna Meier" } = {}) {
  const store = { [KEY]: JSON.stringify({ token: "tok", expires: LATER, id: 3, standing }) };
  const p = await page({ script: "assets/me.js", hosts: ["me"], store, hash, api: {
    "GET /api/me": () => [200, { id: 3, kind: "email", email: "anna@example.org", name, created: "2026-12-01T10:00:00.000Z", roles: standing === "collector" ? [] : [standing], standing,
      slug: "anna_meier", ui_lang: null, public_page: false, profile: { org: "", role: "", about: "", bio: "", place: "", contact: "", website: "", langs: [] }, avatar: null, application: null }],
    "GET /api/me/services": () => [200, none], "GET /api/me/journal": () => [200, none], "GET /api/me/files": () => [200, { ...none, used: 0, quota: 1, max_file: 1 }],
    "GET /api/contributions": () => [200, none], "GET /api/me/invites": () => [200, none], "GET /api/me/devices": () => [200, none],
    "GET /api/applications": () => [200, none], "GET /api/actors": () => [200, none], "GET /api/me/modules": () => [200, none] } });
  assert.deepEqual(p.errors, []);
  const lists = p.all((n) => n.getAttribute("role") === "tablist"), tabs = p.all((n) => n.getAttribute("role") === "tab"), panels = p.all((n) => n.getAttribute("role") === "tabpanel");
  const state = () => tabs.map((t) => (t.getAttribute("aria-selected") === "true" ? "[" + t.textContent + "]" : t.textContent)).join(" ");
  const shown = () => panels.filter((x) => !x.hidden).map((x) => x.id);
  // Eine Taste auf einem Reiter, wie der Browser sie meldet; zurück kommt, ob die Seite sie für sich genommen hat.
  const key = (tab, k, extra = {}) => { let taken = false; tab.fire("keydown", { key: k, altKey: false, ctrlKey: false, metaKey: false, shiftKey: false, preventDefault() { taken = true; }, ...extra }); return taken; };
  return { p, lists, tabs, panels, state, shown, key, by: (text) => tabs.find((t) => t.textContent === text) };
}

test("konto: die reiter stehen in einer tablist mit namen; jeder reiter nennt sein fach, jedes fach seinen reiter", async () => {
  const { p, lists, tabs, panels, state, shown } = await account();
  assert.equal(lists.length, 1, "keine tablist auf der Seite: die Knöpfe mit role=tab haben keinen Rahmen");
  assert.equal(lists[0].getAttribute("aria-label"), "Your account", "die tablist hat keinen Namen");
  assert.deepEqual(tabs.map((t) => t.textContent), ["My work", "Profile", "Account", "Invite"]);
  for (const t of tabs) {
    assert.equal(t.parentNode, lists[0], `«${t.textContent}»: der Reiter steht nicht in der tablist`); assert.equal(t.tag, "button"); assert.equal(t.type, "button");
    assert.ok(t.id, `«${t.textContent}»: der Reiter hat keine id`);
    const panel = p.all((n) => n.id === t.getAttribute("aria-controls"));
    assert.equal(panel.length, 1, `«${t.textContent}»: aria-controls nennt «${t.getAttribute("aria-controls")}», das es nicht genau einmal gibt`);
    assert.equal(panel[0].getAttribute("role"), "tabpanel", `«${t.textContent}»: sein Fach ist kein tabpanel`);
    assert.equal(panel[0].getAttribute("aria-labelledby"), t.id, `«${t.textContent}»: sein Fach nennt ihn nicht`);
  }
  assert.equal(panels.length, 4); assert.equal(new Set(tabs.map((t) => t.id)).size, 4); assert.equal(new Set(panels.map((x) => x.id)).size, 4);
  // Genau einer ist gewählt, nur sein Fach ist zu sehen, und nur er steht in der Tab-Reihenfolge.
  assert.equal(state(), "[My work] Profile Account Invite"); assert.deepEqual(shown(), [tabs[0].getAttribute("aria-controls")]);
  assert.deepEqual(tabs.map((t) => t.tabIndex), [0, -1, -1, -1], "in der Tab-Reihenfolge steht nicht genau der gewählte Reiter");
  for (const t of tabs) assert.match(t.getAttribute("aria-selected"), /^(true|false)$/);
});

test("konto: pfeil links und rechts, pos1 und ende wechseln den reiter und nehmen den fokus mit; die adresse folgt wie beim klick", async () => {
  const { p, tabs, state, shown, key, by } = await account();
  const at = () => [state(), p.focused() ? p.focused().textContent : null, p.history.replaced.at(-1), shown().length];
  tabs[0].focus();
  assert.equal(key(tabs[0], "ArrowRight"), true, "Pfeil rechts auf einem Reiter tut nichts");
  assert.deepEqual(at(), ["My work [Profile] Account Invite", "Profile", "/me#profile", 1]);
  assert.deepEqual(tabs.map((t) => t.tabIndex), [-1, 0, -1, -1]);
  key(by("Profile"), "ArrowRight"); assert.deepEqual(at(), ["My work Profile [Account] Invite", "Account", "/me#account", 1]);
  key(by("Account"), "ArrowRight"); assert.deepEqual(at(), ["My work Profile Account [Invite]", "Invite", "/me#invite", 1]);
  key(by("Invite"), "ArrowRight"); assert.deepEqual(at(), ["[My work] Profile Account Invite", "My work", "/me", 1], "nach dem letzten Reiter geht es nicht zum ersten");
  key(by("My work"), "ArrowLeft"); assert.deepEqual(at(), ["My work Profile Account [Invite]", "Invite", "/me#invite", 1], "vor dem ersten Reiter geht es nicht zum letzten");
  key(by("Invite"), "ArrowLeft"); assert.deepEqual(at(), ["My work Profile [Account] Invite", "Account", "/me#account", 1]);
  key(by("Account"), "Home"); assert.deepEqual(at(), ["[My work] Profile Account Invite", "My work", "/me", 1]);
  key(by("My work"), "End"); assert.deepEqual(at(), ["My work Profile Account [Invite]", "Invite", "/me#invite", 1]);
  // Andere Tasten gehören nicht den Reitern (Tab führt ins Fach, Enter und Leertaste drücken den Knopf), und mit Strg,
  // Alt oder der Befehlstaste gehört der Pfeil dem Browser.
  const before = at();
  for (const k of ["Tab", "Enter", " ", "ArrowDown", "ArrowUp", "a", "Escape"]) assert.equal(key(by("Invite"), k), false, `die Taste «${k}» wird den Reitern zugeschlagen`);
  for (const mod of ["altKey", "ctrlKey", "metaKey"]) assert.equal(key(by("Invite"), "ArrowLeft", { [mod]: true }), false, "Pfeil links mit " + mod);
  assert.deepEqual(at(), before); assert.deepEqual(p.errors, []);
});

test("konto: die adressen bleiben: ein klick schreibt sie wie bisher, und #profile, #account, #invite öffnen ihren reiter", async () => {
  let k = await account();
  k.by("Account").click(); assert.equal(k.state(), "My work Profile [Account] Invite"); assert.equal(k.p.history.replaced.at(-1), "/me#account");
  k.by("My work").click(); assert.equal(k.p.history.replaced.at(-1), "/me"); assert.deepEqual(k.tabs.map((t) => t.tabIndex), [0, -1, -1, -1]);
  // Ein Verweis auf /me#invite, während die Seite offen ist.
  k.p.hashchange("#invite"); assert.equal(k.state(), "My work Profile Account [Invite]"); assert.deepEqual(k.shown(), ["me-pane-invite"]); assert.deepEqual(k.tabs.map((t) => t.tabIndex), [-1, -1, -1, 0]);
  k.p.hashchange("#gibt-es-nicht"); assert.equal(k.state(), "[My work] Profile Account Invite");
  // Mit der Adresse geöffnet.
  for (const [hash, want] of [["#profile", "My work [Profile] Account Invite"], ["#account", "My work Profile [Account] Invite"], ["#invite", "My work Profile Account [Invite]"], ["", "[My work] Profile Account Invite"]]) {
    k = await account({ hash }); assert.equal(k.state(), want, "geöffnet mit «/me" + hash + "»"); assert.equal(k.shown().length, 1);
  }
  // Ein Konto ohne Namen landet wie bisher auf «Profile».
  k = await account({ name: null }); assert.equal(k.state(), "My work [Profile] Account Invite");
  // Das Team hat einen fünften Reiter; er gehört zur selben tablist und zu denselben Tasten.
  k = await account({ standing: "reviewer" });
  assert.deepEqual(k.tabs.map((t) => t.textContent), ["My work", "Profile", "Account", "Invite", "Review"]); assert.equal(k.lists.length, 1); assert.equal(k.panels.length, 5);
  k.key(k.by("My work"), "End"); assert.equal(k.state(), "My work Profile Account Invite [Review]"); assert.equal(k.p.history.replaced.at(-1), "/me#team"); assert.equal(k.p.focused().textContent, "Review");
  k.key(k.by("Review"), "ArrowRight"); assert.equal(k.state(), "[My work] Profile Account Invite Review");
});

// Angemeldet hatte die Seite keine Hauptüberschrift: der Name stand gross da, war aber ein gewöhnlicher Absatz (2026-12-27, abends, K5).
test("konto: angemeldet ist der name die eine hauptüberschrift der seite", async () => {
  for (const [name, says] of [["Anna Meier", "Anna Meier"], ["", "No name yet"]]) {
    const { p } = await account({ name }), heads = p.all((n) => n.tag === "h1");
    assert.deepEqual(heads.map((h) => h.textContent), [says], `mit dem Namen «${name}»`); assert.ok(heads[0].className.split(" ").includes("pf__name"), "die Überschrift trägt nicht mehr die Gestaltung des Namens");
  }
});
