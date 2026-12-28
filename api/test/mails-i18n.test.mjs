// mails-i18n.test.mjs — Mails aus einem Wörterbuch api/i18n/<sprache>.json (i18n, 2026-12-01).
// Ein gestelltes Wörterbuch in einem eigenen Ordner (MAIL_I18N_DIR): übersetzte Bausteine erscheinen,
// ein veralteter (src passt nicht mehr) fällt auf Englisch, Verweise tragen ?lang=, das Datum steht
// in der Schreibweise der Sprache; ohne einen einzigen übersetzten Baustein bleibt die Mail ganz englisch.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { hashOf } from "../../i18n-html.mjs";

const dir = mkdtempSync(join(tmpdir(), "entrosana-mail-i18n-"));
process.env.MAIL_I18N_DIR = dir;
const { MAIL_EN, compose } = await import("../mails.mjs?i18n-test");
const SITE = "https://entrosana.app";
const tr = (text, key) => ({ text, src: hashOf(MAIL_EN[key]) });

test("mails i18n: übersetzte bausteine, veraltete englisch, verweise mit ?lang=, datum de-CH", () => {
  try {
    writeFileSync(join(dir, "de.json"), JSON.stringify({
      "mail.helloAnon": tr("Guten Tag", "mail.helloAnon"),   // seit der zweiten Runde (B5) grüsst jeder Brief ohne Namen
      "mail.signin.subject": tr("entrosana-App: ein neues Gerät hat sich angemeldet", "mail.signin.subject"),
      "mail.signin.body": { text: "Alte Fassung", src: hashOf("something else") },   // veraltet
      "mail.signature": tr("entrosana", "mail.signature"),
    }));
    const m = compose("signin", "de", { name: "Anna", when: "2026-12-01T10:00:00.000Z", from: "203.0.x.x", site: SITE });
    assert.equal(m.subject, "entrosana-App: ein neues Gerät hat sich angemeldet");
    assert.match(m.text, /^Guten Tag\n\na device just signed in/);            // veralteter Baustein: Englisch
    assert.doesNotMatch(m.text, /Anna/);                                       // der Name steht in keinem Brief mehr, auch nicht übersetzt
    assert.match(m.text, /When: 01\.12\.2026, 11:00, Swiss time\n/);            // Schweizer Zeit, und so genannt (G1)
    assert.match(m.text, /open https:\/\/entrosana\.app\/me\?lang=de,/);
    const v = compose("verify", "de", { name: "", purpose: "login", link: SITE + "/me?verify=abc" });
    assert.match(v.text, /\/me\?verify=abc&lang=de/);
    // es ohne Wörterbuch: ganz englisch, ohne ?lang=. Im Sommer sind es zwei Stunden, im Winter eine.
    const es = compose("signin", "es", { name: "Ana", when: "2026-07-01T22:30:00.000Z", from: "", site: SITE });
    assert.equal(es.text, compose("signin", "en", { name: "Ana", when: "2026-07-01T22:30:00.000Z", from: "", site: SITE }).text);
    assert.match(es.text, /When: 2026-07-02 00:30, Swiss time\nFrom: unknown/);
  } finally { rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); }
});

test("mails i18n: jeder baustein ist ein gültiger schlüssel und wird gesammelt", async () => {
  const { collect, KEY_RE } = await import("../../tools/i18n-extract.mjs");
  const { entries, errors } = await collect();
  assert.deepEqual(errors.filter((e) => /mails\.mjs|mail\./.test(e)), []);   // Fehler aus Seiten der Konsole gehören nicht hierher
  for (const k of Object.keys(MAIL_EN)) { assert.match(k, KEY_RE); assert.equal(entries[k].bundle, "mail", k); assert.equal(entries[k].text, MAIL_EN[k]); }
});
