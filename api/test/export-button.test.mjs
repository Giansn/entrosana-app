// «Download my data» auf der Kontoseite (2026-12-27): gespeichert wird nur, was wirklich die Daten sind.
// Bis dahin landete jede Antwort in der Datei: seit ein Konto je Stunde eine Zahl von Änderungen hat (vierte Runde,
// N1b), konnte das auch «too many changes this hour» sein, und schon vorher eine abgelaufene Anmeldung. Und seit der
// Export in Stücken kommt (N2), kann eine Antwort mitten drin abbrechen: dann ist sie kein JSON.
import { test } from "node:test";
import assert from "node:assert/strict";
import { page } from "./page-stand-in.mjs";

const KEY = "entrosana-app:token", LATER = new Date(Date.now() + 30 * 86400e3).toISOString(), none = { ok: true, items: [] };
async function account(answer) {
  const saved = [];
  const URL_ = class extends URL { static createObjectURL(b) { saved.push(b.parts.join("")); return "blob:probe"; } };
  const p = await page({ script: "assets/me.js", hosts: ["me"], hash: "#account", store: { [KEY]: JSON.stringify({ token: "tok", expires: LATER, id: 3, standing: "collector" }) },
    globals: { Blob: class { constructor(parts) { this.parts = parts; } }, URL: URL_ }, api: {
      "GET /api/me": () => [200, { id: 3, kind: "email", email: "anna@example.org", name: "Anna Meier", created: "2026-12-01T10:00:00.000Z", roles: [], standing: "collector",
        slug: "anna_meier", ui_lang: null, public_page: false, profile: { org: "", role: "", about: "", bio: "", place: "", contact: "", website: "", langs: [] }, avatar: null, application: null }],
      "GET /api/me/services": () => [200, none], "GET /api/me/journal": () => [200, none], "GET /api/me/files": () => [200, { ...none, used: 0, quota: 1, max_file: 1 }],
      "GET /api/contributions": () => [200, none], "GET /api/me/invites": () => [200, none], "GET /api/me/devices": () => [200, none], "GET /api/me/modules": () => [200, none],
      "GET /api/me/export": answer } });
  assert.deepEqual(p.errors, []);
  const button = p.withText(/^Download my data$/)[0]; assert.ok(button, "der Knopf «Download my data» fehlt");
  button.fire("click"); await p.settle();
  return { p, saved, says: () => p.withText(/^Nothing was downloaded: /).map((n) => n.textContent) };
}

test("konto: die daten werden gespeichert, wenn sie ankommen", async () => {
  const { saved, says } = await account(() => [200, { account: { id: 3 }, record: [] }]);
  assert.deepEqual(saved.map((x) => JSON.parse(x)), [{ account: { id: 3 }, record: [] }]); assert.deepEqual(says(), []);
});

test("konto: eine absage wird gesagt und nicht als datei gespeichert", async () => {
  let r = await account(() => [429, { error: "too many changes this hour; try again later" }]);
  assert.deepEqual(r.saved, [], "die Absage wurde als Datei gespeichert"); assert.deepEqual(r.says(), ["Nothing was downloaded: too many changes this hour; try again later."]);
  r = await account(() => [401, { error: "no actor" }]);
  assert.deepEqual(r.saved, []); assert.match(r.says()[0], /your sign-in on this device has ended/);
});

test("konto: eine antwort, die abbricht, wird gesagt und nicht gespeichert", async () => {
  const { saved, says } = await account(() => Promise.reject(new Error("abgebrochen")));
  assert.deepEqual(saved, []); assert.deepEqual(says(), ["Nothing was downloaded: the platform's answer did not arrive in full; try again."]);
});

// Fünfte Prüfung, R7: derselbe Knopf auf der Seite «status» sagte bei einer abgebrochenen Antwort, der Server sei nicht
// erreichbar und die Dateien lägen sicher auf dem Gerät.
test("status: gespeichert wird nur, was die daten sind; eine absage und ein abbruch werden gesagt", async () => {
  const status = async (answer) => {
    const saved = [], URL_ = class extends URL { static createObjectURL(b) { saved.push(b.parts.join("")); return "blob:probe"; } };
    const p = await page({ script: "assets/status.js", hosts: ["status"], store: { [KEY]: JSON.stringify({ token: "tok", expires: LATER, id: 3, standing: "collector" }) },
      globals: { Blob: class { constructor(parts) { this.parts = parts; } }, URL: URL_ },
      api: { "GET /api/contributions": () => [200, { ok: true, items: [{ id: 7, title: "Honest records", status: "confirmed", created: "2026-12-01T10:00:00.000Z" }] }], "GET /api/me/export": answer } });
    const button = p.withText(/^Download my data$/)[0]; assert.ok(button, "der Knopf «Download my data» fehlt");
    button.fire("click"); await p.settle();
    return { saved, says: p.withText(/^Nothing was downloaded: /).map((n) => n.textContent), offline: p.withText(/not reachable right now/).length };
  };
  let r = await status(() => [200, { account: { id: 3 } }]);
  assert.deepEqual([r.saved.map((x) => JSON.parse(x)), r.says, r.offline], [[{ account: { id: 3 } }], [], 0]);
  r = await status(() => [429, { error: "too many changes this hour; try again later" }]);
  assert.deepEqual([r.saved, r.says, r.offline], [[], ["Nothing was downloaded: too many changes this hour; try again later."], 0]);
  r = await status(() => [401, { error: "no actor" }]); assert.deepEqual(r.saved, []); assert.match(r.says[0], /your sign-in on this device has ended/);
  r = await status(() => Promise.reject(new Error("abgebrochen")));
  assert.deepEqual([r.saved, r.says, r.offline], [[], ["Nothing was downloaded: the platform's answer did not arrive in full; try again."], 0]);
});
