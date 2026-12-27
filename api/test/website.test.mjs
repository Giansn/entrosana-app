// website.test.mjs — die Website im Profil geht durch dieselbe Regel wie jeder andere Link (Prüfung vom 2026-12-27, F5): beim
// Speichern, und noch einmal beim Zeigen, für Werte von früher. Mit dem echten Dienst, kein Netz ausser 127.0.0.1.
import { test } from "node:test";
import assert from "node:assert/strict";
import { up } from "./api-stand-in.mjs";

test("die website: gespeichert wird, wie ein browser sie liest; was einen anderen namen zeigt, als es ist, wird abgewiesen", async () => {
  // Eine Kopie mit eigener Adresse: ihre Verweise zählen, und die der Plattform auch.
  const s = await up({ prepare: (db, { account }) => ({ anna: account("anna@example.org", "Anna Meier") }), env: { PUBLIC_ORIGIN: "https://kopie.example.org" } });
  try {
    const stored = () => { const r = s.read((db) => db.prepare("SELECT website, place FROM actors WHERE id = ?").get(s.anna.id)); return [r.website, r.place]; }, save = (website, more) => s.call("PATCH", "/api/me", { website, ...more }, s.anna.token);
    let r = await save("  https://Schule.example.org ", { public_page: true, place: "Biel" }); assert.equal(r.s, 200); assert.equal(r.j.profile.website, "https://schule.example.org/"); assert.deepEqual(stored(), ["https://schule.example.org/", "Biel"]);
    // Der Verweis, wie er im Brief steht: hinter einer Website meldete er an, wer ihn öffnet.
    assert.equal((await s.call("POST", "/api/verify/request", { email: "anna@example.org", purpose: "login", age_ok: true })).s, 202);
    const own = /https:\/\/\S+\?verify=[A-Za-z0-9_-]{20,}/.exec((await s.letter("anna@example.org", (m) => /verify=/.test(m.text))).text)[0];
    for (const [website, re] of [["https://www.primarschule-beispielwil.example@login.evil.example/parents", /^the website must not carry a user name or a password$/], [own, /^the website must not be a sign-in or invitation link$/], ["https://entrosana.app/me?verify=abc", /^the website must not be a sign-in or invitation link$/],
      ["http://schule.example.org", /^the website must begin with https:/], ["javascript:alert(1)", /^the website must begin with https:/], ["https://a.example/b c", /^the website must not contain spaces/], ["https://localhost", /needs a host name with a dot/], ["https://example.org/" + "a".repeat(300), /at most 300/], [{ a: 1 }, /must be text/]]) {
      const lines = s.lines().length; r = await save(website, { place: "Bern" }); assert.equal(r.s, 400, String(website)); assert.match(r.j.error, re); assert.deepEqual(stored(), ["https://schule.example.org/", "Biel"], "nichts davon ist gespeichert, auch der Ort nicht"); assert.equal(s.lines().length, lines); }
    // Nachgemachte Buchstaben: gespeichert und gezeigt ist der Rechner, den der Browser wirklich aufsucht. Ein langer Name in
    // fremder Schrift lässt sich danach unverändert wieder speichern: das Formular schickt ihn bei jeder Änderung mit.
    r = await save("https://entr\u043esana.app/sign-in"); assert.equal(r.j.profile.website, "https://xn--entrsana-qbh.app/sign-in");
    r = await save("https://ru.example.org/" + "\u0436".repeat(120)); assert.equal(r.s, 200); assert.equal((await save(r.j.profile.website, { place: "Thun" })).s, 200); assert.equal(stored()[1], "Thun");
    r = await save(""); assert.equal(r.s, 200); assert.deepEqual(stored(), [null, "Thun"]);
    // Ein Wert von früher: gezeigt wird er, wie die Regel ihn heute speichern würde, sonst gar nicht. Gespeichert bleibt er.
    for (const [old, seen] of [["https://www.primarschule-beispielwil.example@login.evil.example/parents", ""], ["https://entr\u043esana.app/sign-in", "https://xn--entrsana-qbh.app/sign-in"], ["https://schule.example.org", "https://schule.example.org/"], ["https://a.example/\u202egpj.exe", "https://a.example/%E2%80%AEgpj.exe"], [null, ""]]) {
      s.read((db) => db.prepare("UPDATE actors SET website = ? WHERE id = ?").run(old, s.anna.id));
      assert.equal((await s.call("GET", `/api/profiles/${s.anna.id}`)).j.profile.profile.website, seen, String(old)); assert.equal(stored()[0], old); }
  } finally { await s.down(); s.clean(); }
});
