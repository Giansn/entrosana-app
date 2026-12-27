// invite-page.test.mjs — die Seite, auf der eine Einladung nach dem Alter fragt (dritte Runde nach der zweiten Prüfung
// vom 2026-12-27, Punkt U6; in der Prüfung P11). Eine Einladung legt ein Konto an; seit der zweiten Runde fragt /me
// vorher, ob die Person 13 oder älter ist, und ruft den Verweis erst mit der Bestätigung noch einmal.
// Zwei Dinge fehlten. «Please confirm this first.» erschien nur sichtbar: keine Rolle, kein aria-invalid, und der Fokus
// blieb auf dem Knopf, also erfuhr es niemand, der die Seite hört statt sieht. Und solange die Frage wartete, stand der
// unverbrauchte Verweis in der Adresse: im Verlauf des Browsers, bis zu sieben Tage gültig, und als Referer bei jeder
// Anfrage der Seite. Jetzt wird der Satz angesagt, und der Verweis verschwindet nach der ersten Antwort aus der Adresse;
// die Seite behält ihn selbst, bis die Frage beantwortet ist.
// Das Skript der Seite läuft im Seitenersatz (page-stand-in.mjs) gegen vorbereitete Antworten des Dienstes.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { page } from "./page-stand-in.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");

const KEY = "entrosana-app:token", LATER = new Date(Date.now() + 30 * 86400e3).toISOString(), NONE = { ok: true, items: [] };
async function invited() {
  const asked = [];
  const p = await page({ script: "assets/me.js", hosts: ["me"], search: "?verify=abc", api: {
    "GET /api/verify": (req) => { asked.push(req.url); return /[?&]age_ok=1(&|$)/.test(req.url)
      ? [200, { ok: true, token: "tok", expires: LATER, confirmed: 0, proposal: null, actor: { id: 9, email: "neu@example.org", name: null, standing: "collector" } }]
      : [409, { error: "confirm that you are 13 or older, or register on behalf of a younger learner", age_required: true }]; },
    "GET /api/me": () => [200, { id: 9, kind: "email", email: "neu@example.org", name: null, created: "2026-12-27T10:00:00.000Z", roles: [], standing: "collector", slug: null, ui_lang: null, public_page: false,
      profile: { org: "", role: "", about: "", bio: "", place: "", contact: "", website: "", langs: [] }, avatar: null, application: null }],
    "GET /api/me/services": () => [200, NONE], "GET /api/me/journal": () => [200, NONE], "GET /api/me/files": () => [200, { ...NONE, used: 0, quota: 1, max_file: 1 }],
    "GET /api/contributions": () => [200, NONE], "GET /api/me/invites": () => [200, NONE], "GET /api/me/devices": () => [200, NONE] } });
  assert.deepEqual(p.errors, []); assert.match(p.text(), /You were invited/);
  const form = p.all(n => n.tag === "form")[0], box = form.querySelector("input"); assert.equal(box.type, "checkbox");
  return { p, asked, form, box, alert: p.all(n => n.getAttribute("role") === "alert") };
}

test("einladung: «Please confirm this first.» wird angesagt, das feld gilt als ungültig und bekommt den fokus", async () => {
  const { p, asked, form, box, alert } = await invited();
  // Die Zeile für den Fehler ist von Anfang an da und leer: nur dann wird angesagt, was hineinkommt.
  assert.equal(alert.length, 1, "keine Zeile mit role=alert auf der Seite"); assert.equal(alert[0].textContent, ""); assert.notEqual(alert[0].hidden, true);
  assert.ok(alert[0].id, "die Zeile hat keine id"); assert.ok(box.getAttribute("aria-describedby").split(" ").includes(alert[0].id), "das Feld verweist nicht auf die Fehlerzeile");
  assert.equal(box.getAttribute("aria-invalid"), null);
  for (const id of box.getAttribute("aria-describedby").split(" ")) assert.equal(p.all(n => n.id === id).length, 1, "aria-describedby nennt «" + id + "», das es nicht gibt");
  form.fire("submit"); await p.settle();
  assert.equal(asked.length, 1, "ohne Häkchen wird nicht noch einmal gerufen");
  assert.equal(alert[0].textContent, "Please confirm this first.", "der Satz steht nicht in der Zeile, die angesagt wird");
  assert.equal(box.getAttribute("aria-invalid"), "true", "das Feld ist nicht als ungültig markiert");
  assert.equal(p.focused(), box, "der Fokus steht nicht auf dem Feld");
  // Mit dem Häkchen ist der Fehler weg.
  box.checked = true; box.fire("change");
  assert.equal(alert[0].textContent, ""); assert.equal(box.getAttribute("aria-invalid"), null);
});

test("einladung: nach der ersten antwort steht der verweis nicht mehr in der adresse; die seite behält ihn und löst ihn mit der bestätigung ein", async () => {
  const { p, asked, form, box } = await invited();
  assert.deepEqual(asked, ["/api/verify?token=abc"]);
  assert.deepEqual(p.history.replaced, ["/me"], "der unverbrauchte Verweis steht noch in der Adresse: im Verlauf und als Referer");
  assert.equal(p.storage[KEY], undefined, "vor der Bestätigung ist niemand angemeldet");
  assert.match(p.text(), /The link from your mail has not been used yet\. If you reload or leave this page before you confirm, open the link in the mail again\./);
  box.checked = true; form.fire("submit"); await p.settle();
  assert.deepEqual(asked, ["/api/verify?token=abc", "/api/verify?token=abc&age_ok=1"], "die Seite hat den Verweis nicht behalten");
  assert.equal(JSON.parse(p.storage[KEY]).token, "tok"); assert.ok(p.history.replaced.every((u) => u === "/me" || u === "/me#profile"), JSON.stringify(p.history.replaced));
  assert.deepEqual(p.errors, []); assert.deepEqual(p.unanswered, []);
});


// Bevor das Skript der Seite den Verweis aus der Adresse nehmen kann, lädt der Browser ihre Dateien: jede dieser
// Anfragen trug die Adresse mit dem Verweis als Referer (in drei Browsern dreizehn bis vierzehn, an die Plattform
// selbst). Das kann nur der Kopf der Seite verhindern: eine Seite, die mit ?verify=… geöffnet wird, kommt mit
// «Referrer-Policy: no-referrer». Das gilt für jede Art von Verweis aus einem Brief; alle anderen Seiten behalten ihren Kopf.
test("seiten: eine seite, die mit einem verweis aus einem brief geöffnet wird, gibt ihre adresse niemandem als Referer mit", async () => {
  const port = await new Promise((ok) => { const s = createServer().listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => ok(p)); }); });
  const p = spawn(process.execPath, [join(ROOT, "serve.mjs")], { env: { ...process.env, PORT: String(port), HOST: "127.0.0.1", DOCS_HOST: "docs.test", ATRIUM_HOST: "atrium.test", I18N_ENABLED: "" }, stdio: ["ignore", "pipe", "pipe"] });
  try {
    await new Promise((ok, bad) => {
      let out = ""; const late = setTimeout(() => bad(new Error("serve.mjs did not start")), 30000);
      p.stdout.on("data", (d) => { out += d; if (/serving/.test(out)) { clearTimeout(late); ok(); } });
      p.on("exit", (c) => { clearTimeout(late); bad(new Error("serve.mjs exited " + c)); });
    });
    const policy = async (path) => { const r = await fetch(`http://127.0.0.1:${port}${path}`, { redirect: "manual" }); await r.arrayBuffer(); return [r.status, r.headers.get("referrer-policy")]; };
    for (const path of ["/me?verify=abcdefghijklmnopqrstuvwxyz", "/contribute/status?verify=abcdefghijklmnopqrstuvwxyz", "/me?lang=de&verify=abc", "/me?verify="]) assert.deepEqual(await policy(path), [200, "no-referrer"], path);
    for (const path of ["/me", "/me?lang=de", "/contribute/status?id=7", "/start", "/modules?verified=1", "/me?unverify=1"]) assert.deepEqual(await policy(path), [200, "strict-origin-when-cross-origin"], path);
  } finally { p.kill(); }
});
