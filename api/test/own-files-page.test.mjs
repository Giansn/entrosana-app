// Eigene Dateien auf der Kontoseite öffnen (2026-12-27). Die Zeile einer Datei war ein gewöhnlicher Verweis, auch bei einer
// privaten. Der Dienst gibt eine private Datei aber nur mit der Anmeldung her, und die steht in einer Kopfzeile, nicht in
// einem Cookie: ein Klick auf die eigene Datei zeigte {"error":"no such file"}. Jetzt holt die Seite sie mit der Anmeldung.
import { test } from "node:test";
import assert from "node:assert/strict";
import { page } from "./page-stand-in.mjs";

const KEY = "entrosana-app:token", LATER = new Date(Date.now() + 30 * 86400e3).toISOString(), none = { ok: true, items: [] };
const PRIVATE = { id: 7, name: "Lebenslauf Übung.pdf", label: "CV", size: 2048, type: "application/pdf", public: false, created: "2026-12-01T10:00:00.000Z" };
const OPEN = { ...PRIVATE, id: 8, name: "offen.pdf", label: "", public: true };
const PATH = "/api/files/3/7/" + encodeURIComponent(PRIVATE.name);
// clock: die Seite gibt die Adresse einer geholten Datei nach einer Minute frei; mit der echten Uhr wartete der Test darauf.
// whoami: was GET /api/me antwortet, wenn die Seite nach einer Absage nachfragt (beim Laden ist die Anmeldung immer gültig).
async function account(answer = () => [200, "%PDF-1.4 privat"], whoami = null) {
  let first = true;
  const saved = [], URL_ = class extends URL { static createObjectURL(b) { saved.push({ content: b.parts.join("") }); return "blob:probe"; } static revokeObjectURL() {} };
  const p = await page({ script: "assets/me.js", hosts: ["me"], clock: true, store: { [KEY]: JSON.stringify({ token: "tok", expires: LATER, id: 3, standing: "collector" }) }, globals: { URL: URL_ }, api: {
    "GET /api/me": () => !first && whoami ? whoami : (first = false, [200, { id: 3, kind: "email", email: "anna@example.org", name: "Anna Meier", created: "2026-12-01T10:00:00.000Z", roles: [], standing: "collector",
      slug: "anna_meier", ui_lang: null, public_page: false, profile: { org: "", role: "", about: "", bio: "", place: "", contact: "", website: "", langs: [] }, avatar: null, application: null }]),
    "GET /api/me/services": () => [200, none], "GET /api/me/journal": () => [200, none], "GET /api/me/files": () => [200, { ok: true, items: [PRIVATE, OPEN], used: 1, quota: 1, max_file: 1, where: "Switzerland" }],
    "GET /api/contributions": () => [200, none], "GET /api/me/invites": () => [200, none], "GET /api/me/devices": () => [200, none], "GET /api/me/modules": () => [200, none], ["GET " + PATH]: answer } });
  assert.deepEqual(p.errors, []);
  const row = (id) => p.document.querySelectorAll("a").filter((a) => String(a.href).startsWith(`/api/files/3/${id}/`))[0];
  // click() feuert auf der Zeile; preventDefault wird mitgeschrieben: ob der Browser dem Verweis noch folgte.
  const click = async (id, more = {}) => { let stopped = false; row(id).fire(more.type || "click", { button: 0, defaultPrevented: false, preventDefault() { stopped = true; }, ...more }); await p.settle(); return stopped; };
  const asked = () => p.calls.filter((c) => c.path.startsWith("/api/files/"));
  const says = () => p.withText(/was not downloaded: /).map((n) => n.textContent).filter((t, i, all) => all.indexOf(t) === i);
  return { p, saved, click, asked, says };
}

test("konto: ein klick auf die eigene private datei holt sie mit der anmeldung und speichert sie unter ihrem namen", async () => {
  const { p, saved, click, asked, says } = await account();
  const made = []; const create = p.document.createElement; p.document.createElement = (tag) => { const n = create(tag); if (tag === "a") made.push(n); return n; };
  assert.equal(await click(7), true, "der Browser folgte dem Verweis ohne Anmeldung");
  assert.deepEqual(asked().map((c) => [c.path, c.headers.Authorization]), [[PATH, "Bearer tok"]]);
  assert.deepEqual(saved, [{ content: "%PDF-1.4 privat" }]); assert.deepEqual(made.map((a) => a.download), ["Lebenslauf Übung.pdf"]); assert.deepEqual(says(), []);
  assert.equal(p.withText(/^Downloading /).length, 0, "«Downloading …» bleibt stehen, nachdem die Datei da ist");
  // Die mittlere Taste ebenso; die rechte und der Knopf «Edit» in derselben Zeile (er hat den Klick schon genommen) nicht.
  assert.equal(await click(7, { type: "auxclick", button: 1 }), true); assert.equal(saved.length, 2);
  assert.equal(await click(7, { type: "auxclick", button: 2 }), false); assert.equal(await click(7, { defaultPrevented: true }), false); assert.equal(saved.length, 2);
});

test("konto: eine öffentliche datei bleibt ein gewöhnlicher verweis", async () => {
  const { saved, click, asked } = await account();
  assert.equal(await click(8), false); assert.deepEqual(asked(), []); assert.deepEqual(saved, []);
});

test("konto: eine absage und ein abbruch werden gesagt, und nichts wird gespeichert", async () => {
  // Der Dienst sagt auch ohne gültige Anmeldung 404 (er verrät niemandem, dass es die Datei gibt): die Seite fragt nach.
  let r = await account(() => [404, { error: "no such file" }], [401, { error: "no actor" }]); await r.click(7);
  assert.deepEqual(r.saved, []); assert.match(r.says()[0], /^«Lebenslauf Übung\.pdf» was not downloaded: your sign-in on this device has ended/);
  r = await account(() => [404, { error: "no such file" }]); await r.click(7);
  assert.deepEqual([r.saved, r.says()], [[], ["«Lebenslauf Übung.pdf» was not downloaded: no such file."]]);
  r = await account(() => Promise.reject(new Error("abgebrochen"))); await r.click(7);
  assert.deepEqual([r.saved, r.says()], [[], ["«Lebenslauf Übung.pdf» was not downloaded: it did not arrive in full; try again."]]);
  // Danach geht es wieder: der Knopf bleibt nicht gesperrt.
  await r.click(7); assert.equal(r.asked().length, 2);
});
