// invite-page.test.mjs — die Seite, auf der eine Einladung nach dem Alter fragt (dritte Runde nach der zweiten Prüfung
// vom 2026-12-27, Punkt U6; in der Prüfung P11). Eine Einladung legt ein Konto an; seit der zweiten Runde fragt /me
// vorher, ob die Person 13 oder älter ist, und ruft den Verweis erst mit der Bestätigung noch einmal.
// Zwei Dinge fehlten. «Please confirm this first.» erschien nur sichtbar: keine Rolle, kein aria-invalid, und der Fokus
// blieb auf dem Knopf, also erfuhr es niemand, der die Seite hört statt sieht. Und solange die Frage wartete, stand der
// unverbrauchte Verweis in der Adresse: im Verlauf des Browsers, bis zu sieben Tage gültig, und als Referer bei jeder
// Anfrage der Seite. Jetzt wird der Satz angesagt, und der Verweis verschwindet nach der ersten Antwort aus der Adresse;
// die Seite behält ihn selbst, bis die Frage beantwortet ist.
// Vierte Runde (dritte Prüfung, N1): die Adresse war sauber, aber die Seite selbst blieb mit dem Verweis im
// Zwischenspeicher des Browsers liegen, und der einzige Verweis der Frage («the guidelines») führte im selben Fenster
// weg: wer ihm folgte, fand danach das Anmeldeformular vor und kein Wort mehr von der Einladung. Jetzt kommt eine Seite,
// die mit ?verify=… geöffnet wird, mit «Cache-Control: no-store», und die Richtlinien öffnen sich in einem neuen Fenster.
// Das Skript der Seite läuft im Seitenersatz (page-stand-in.mjs) gegen vorbereitete Antworten des Dienstes.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { request } from "node:http";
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

// Die Frage hat einen einzigen Verweis. Führt er im selben Fenster weg, ist die Frage verloren: die Seite hält den
// Verweis aus dem Brief nur im Speicher, und «zurück» zeigt das Anmeldeformular (dritte Prüfung, N1).
test("einladung: «the guidelines» öffnet ein neues fenster, die frage bleibt stehen", async () => {
  const { form } = await invited();
  const links = form.querySelectorAll("a");
  assert.equal(links.length, 1, "die Frage hat nicht genau einen Verweis"); assert.equal(links[0].href, "/guidelines"); assert.equal(links[0].textContent, "the guidelines");
  assert.equal(links[0].target, "_blank", "der Verweis führt im selben Fenster weg");
  assert.ok(String(links[0].rel || "").split(/\s+/).includes("noopener"), "ohne rel=noopener bekäme das neue Fenster einen Griff auf die Seite mit der Frage");
});


// Bevor das Skript der Seite den Verweis aus der Adresse nehmen kann, lädt der Browser ihre Dateien: jede dieser
// Anfragen trug die Adresse mit dem Verweis als Referer (in drei Browsern dreizehn bis vierzehn, an die Plattform
// selbst). Das kann nur der Kopf der Seite verhindern: eine Seite, die mit ?verify=… geöffnet wird, kommt mit
// «Referrer-Policy: no-referrer». Das gilt für jede Art von Verweis aus einem Brief; alle anderen Seiten behalten ihren Kopf.
// Der Seitendienst auf einem Port, den das System vergibt; fn bekommt, wie man ihn fragt: ask(pfad, köpfe) →
// { status, referrer, cache, etag, location }. Ohne Umleitungen zu folgen. host: unter welchem Namen gefragt wird.
async function pages(fn) {
  const port = await new Promise((ok) => { const s = createServer().listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => ok(p)); }); });
  const p = spawn(process.execPath, [join(ROOT, "serve.mjs")], { env: { ...process.env, PORT: String(port), HOST: "127.0.0.1", DOCS_HOST: "docs.test", ATRIUM_HOST: "atrium.test", I18N_ENABLED: "" }, stdio: ["ignore", "pipe", "pipe"] });
  try {
    await new Promise((ok, bad) => {
      let out = ""; const late = setTimeout(() => bad(new Error("serve.mjs did not start")), 30000);
      p.stdout.on("data", (d) => { out += d; if (/serving/.test(out)) { clearTimeout(late); ok(); } });
      p.on("exit", (c) => { clearTimeout(late); bad(new Error("serve.mjs exited " + c)); });
    });
    const ask = (path, headers = {}) => new Promise((ok, bad) => {
      const q = request({ host: "127.0.0.1", port, path, method: "GET", headers }, (r) => { r.resume(); r.on("end", () => ok({ status: r.statusCode, referrer: r.headers["referrer-policy"] ?? null, cache: r.headers["cache-control"] ?? null, etag: r.headers.etag ?? null, location: r.headers.location ?? null })); });
      q.on("error", bad); q.end();
    });
    await fn(ask);
  } finally { p.kill(); }
}
// Jede Art von Verweis aus einem Brief: Anmeldung und Einladung öffnen /me, die Bestätigung eines Vorschlags oder einer
// Adresse /contribute/status. Dazu Schreibweisen, die der Browser gleich liest (URLSearchParams): der Name maskiert,
// der Parameter an zweiter Stelle, ohne Wert.
const WITH_LINK = ["/me?verify=abcdefghijklmnopqrstuvwxyz", "/contribute/status?verify=abcdefghijklmnopqrstuvwxyz", "/me?lang=de&verify=abc", "/me?verify=", "/me?%76erify=abc", "/me?v%65rify=abc&lang=de", "/gibt-es-nicht?verify=abc"];
const WITHOUT = ["/me", "/me?lang=de", "/contribute/status?id=7", "/start", "/modules?verified=1", "/me?unverify=1", "/me?x=1?verify=abc", "/me?x=verify=abc"];

// Bevor das Skript der Seite den Verweis aus der Adresse nehmen kann, lädt der Browser ihre Dateien: jede dieser
// Anfragen trug die Adresse mit dem Verweis als Referer (in drei Browsern dreizehn bis vierzehn, an die Plattform
// selbst). Das kann nur der Kopf der Seite verhindern: eine Seite, die mit ?verify=… geöffnet wird, kommt mit
// «Referrer-Policy: no-referrer». Das gilt für jede Art von Verweis aus einem Brief; alle anderen Seiten behalten ihren Kopf.
test("seiten: eine seite, die mit einem verweis aus einem brief geöffnet wird, gibt ihre adresse niemandem als Referer mit", async () => {
  await pages(async (ask) => {
    for (const path of WITH_LINK) assert.equal((await ask(path)).referrer, "no-referrer", path);
    for (const path of WITHOUT) assert.equal((await ask(path)).referrer, "strict-origin-when-cross-origin", path);
  });
});

// Der Browser legte die Seite samt Adresse in seinen Zwischenspeicher (gemessen: eine Datei im Profil von Chromium trug
// den Verweis einer unbeantworteten Einladung, sieben Tage gültig). «no-cache» erlaubt das Aufbewahren und verlangt nur
// die Nachfrage; «no-store» verbietet es. Nur für Adressen mit einem Verweis: alle anderen Seiten bleiben bei no-cache
// und ihrem ETag, also bei der Antwort 304 ohne Rumpf.
test("seiten: eine seite, die mit einem verweis aus einem brief geöffnet wird, wird nirgends aufbewahrt (Cache-Control: no-store)", async () => {
  await pages(async (ask) => {
    for (const path of WITH_LINK) { const r = await ask(path); assert.deepEqual([r.status, r.cache], [path.startsWith("/gibt") ? 404 : 200, "no-store"], path); }
    for (const path of WITHOUT) { const r = await ask(path); assert.deepEqual([r.status, r.cache], [200, "no-cache"], path); assert.ok(r.etag, path + ": kein ETag"); }
    // Wer mit dem ETag nachfragt, bekommt eine Seite ohne Verweis als 304; eine mit Verweis kommt jedes Mal ganz und mit
    // no-store, auch wenn ein Browser sie von früher noch aufbewahrt und danach fragt.
    const plain = await ask("/me"); assert.deepEqual([(await ask("/me", { "If-None-Match": plain.etag })).status, (await ask("/me", { "If-None-Match": plain.etag })).cache], [304, "no-cache"]);
    const again = await ask("/me?verify=abc", { "If-None-Match": plain.etag }); assert.deepEqual([again.status, again.cache], [200, "no-store"], "eine Seite mit Verweis wird als 304 bestätigt: was der Browser davon aufbewahrt hat, bleibt");
    // Auch die beiden Umleitungen, die eine solche Adresse weiterreichen, bleiben nirgends liegen: «/» nach /start, und
    // www nach dem einen Namen der Plattform (eine 301 ohne Kopf behält ein Browser sonst auf Dauer, mit dem Verweis im Ziel).
    const root = await ask("/?verify=abc"); assert.deepEqual([root.status, root.location, root.cache], [302, "/start?verify=abc", "no-store"]);
    const rootPlain = await ask("/?lang=de"); assert.deepEqual([rootPlain.status, rootPlain.location, rootPlain.cache], [302, "/start?lang=de", "no-cache"]);
    const www = await ask("/me?verify=abc", { Host: "www.entrosana.app" }); assert.deepEqual([www.status, www.location, www.cache], [301, "https://entrosana.app/me?verify=abc", "no-store"]);
    const wwwPlain = await ask("/me", { Host: "www.entrosana.app" }); assert.deepEqual([wwwPlain.status, wwwPlain.location, wwwPlain.cache], [301, "https://entrosana.app/me", null]);
  });
});
