// statements.test.mjs — Sätze, mit denen die Plattform sich festlegt (2026-12-27, zweite Runde, Punkte D3, D4, D7).
// Sie stehen an mehreren Orten (Seiten, beide Doku-Ordner, die verbindliche Datenschutzerklärung auf entrosana.com) und
// müssen überall dasselbe sagen. Diese Tests halten den Wortlaut fest, den die Plattform selbst trägt.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { open } from "../db.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const read = (...p) => readFileSync(join(ROOT, ...p), "utf8");
const both = (rel) => ["docs-site", "docs-dev"].map(d => [d + "/" + rel, read(d, rel)]);

// D7: dieselbe Zusage, die entrosana.com seit dem 27.12. macht.
test("richtlinien: ein mensch aus dem team entscheidet über jeden vorschlag; nichts, was menschenrechte verletzt, wird veröffentlicht", () => {
  const sentence = "A person on our team decides on every proposal; we publish nothing that violates human rights.";
  const html = read("guidelines.html");
  assert.ok(html.includes(`<p class="fold__body" data-i18n="page.guidelines.aPersonOnOurTeam">${sentence}</p>`), "der Satz steht nicht in guidelines.html");
  assert.equal(JSON.parse(read("assets", "i18n", "en.json"))["page.guidelines.aPersonOnOurTeam"].text, sentence);
});

// D3: die Datenschutzseiten der Plattform (beide Doku-Ordner) und der Abschnitt «What is stored and who sees it» der
// Kontoseite sagen dasselbe wie die verbindliche Erklärung auf entrosana.com (Stand 27.12.2026): wo die Daten liegen,
// wie viele Sicherungen bleiben, was das Besuchsprotokoll des Webservers festhält, und «large language model (LLM)».
// Vierte Runde (27.12., abends): bis dahin hielt dieser Test «Proton Drive» und «the newest 14» fest, wie es in den Notizen
// stand. Auf den Rechnern nachgesehen: seit dem 10.12.2026 geht die Sicherung verschlüsselt zu GitHub (USA), rund sieben
// Wochen zurück, und bei uns liegen auch unverschlüsselte Kopien. Wer die Sicherung ändert, ändert diese Sätze mit.
const HOSTING = "a virtual server in Switzerland that we rent from Infomaniak Network SA (Geneva), with a nightly backup that is encrypted and kept at GitHub (USA), which cannot read it";
const OLD_BACKUP = /newest 14|(backups?|mirror) after 14 days|one (encrypted backup copy )?at Proton Drive/;   // 14 Tage gelten weiter für das Fehlerprotokoll
const VISIT_LOG = "time, host, IP address, method, path, status, size, referring page, browser identification, country code and duration";
// Dritte Runde: seit dem 27.12.2026 schreibt der Webserver Pfad und verweisende Seite ohne den Abfrageteil (nginx, 00-log-path.conf).
const NO_QUERY = "Since 27 December 2026 the path and the referring page are written without the query";
test("datenschutz: die seiten der plattform sagen, was die verbindliche erklärung sagt", () => {
  for (const [name, text] of both("privacy/summary.md")) {
    assert.ok(text.includes("On " + HOSTING + "; copies also lie on our own computers in Switzerland, not all of them encrypted."), name + ": der Satz zum Ort der Daten fehlt");
    assert.ok(text.includes("Infomaniak Network SA, Switzerland (the virtual server the platform and its database run on)"), name + ": Infomaniak fehlt unter den Empfängern");
    assert.ok(text.includes(VISIT_LOG) && /kept for 52 days/.test(text), name + ": das Besuchsprotokoll fehlt");
    assert.ok(text.includes(NO_QUERY) && /error log keeps the IP address and the full web address of that request, query included/.test(text), name + ": es fehlt, dass das Besuchsprotokoll keinen Abfrageteil mehr hält, oder der Satz zum Fehlerprotokoll");
    assert.equal(/language model/.exec(text).index, text.indexOf("a large language model (LLM)") + "a large ".length, name + ": die erste Nennung ist nicht «a large language model (LLM)»");
    assert.doesNotMatch(text, /(?<!large )language model|No analytics/, name);
  }
  for (const [name, text] of both("privacy/retention.md")) {
    assert.ok(text.includes("kept in a private archive at GitHub, Inc. (USA), which cannot read it") && text.includes("an older copy of the account files and a few more older copies also lie unencrypted on a laptop of ours and on an external disk in Switzerland") && text.includes("the archive reaches back about seven weeks at most") && text.includes("may keep removed versions longer, still encrypted. The older copies have no deletion period yet, and what you delete can still be in them"), name + ": die Regel für die Sicherungen fehlt");
    assert.ok(text.includes("| Visit log of the web server | " + VISIT_LOG + "; path and referring page without the query since 27 December 2026 | 52 days |") && text.includes("| Error log of the web server |"), name + ": die Zeilen zu Besuchs- und Fehlerprotokoll fehlen");
    assert.doesNotMatch(text, /without a fixed limit/, name);
    // Vierte Runde (2026-12-27, abends): was ohne Frist bleibt, was unverschlüsselt auf dem Server liegt, und was nach dem Abmelden im Browser bleibt.
    for (const part of ["both unencrypted | the nightly copy until the next night, the other one about a week |", "one that waits for a decision has no date", "an accepted one has no date, it stays until you erase your account", "your sign-in token with your name, e-mail address and standing", "It stays in the browser after you sign out"]) assert.ok(text.includes(part), name + ": es fehlt «" + part + "»");
  }
  // Wer Mail an uns liest oder weitergeleitet bekommt, steht an drei Stellen gleich: Datenschutzseite (Ort, Empfänger) und Kontoseite.
  for (const [name, text] of both("privacy/summary.md")) assert.ok(text.includes("mail to us can be read by Claude, a large language model (LLM) run by Anthropic (USA)") && text.includes("Telegram Messenger Inc., outside the EEA") && text.includes("Anthropic Ireland, Limited, Ireland") && /mailbox where mail to info@entrosana\.com arrives, and passes a mail that may contain an appointment to Claude/.test(text), name + ": wer die Mail liest, ist unvollständig");
  // Fünfte Runde (2026-12-27, abends): Mail an sygnif@ erreicht das Modell nur, wenn mit ihm eine Antwort entworfen wird; sortiert
  // wird nach festen Regeln. Vorher stand hier, jede Mail gehe an Claude, «to sort it and draft replies», und das Modell «reads mail to us».
  for (const [name, text] of both("privacy/summary.md")) {
    assert.ok(text.includes("Mail to sygnif@entrosana.com is read by entrosana's own software on one of our own computers in Switzerland, which sorts it by fixed rules. When we discuss a mail or prepare an answer, we can pass the content to Claude. Claude can draft the answer; people decide what goes out."), name + ": wie Mail an sygnif@ behandelt wird, fehlt oder steht anders da");
    assert.ok(text.includes("PBC, USA (the large language model that can read mail to us)"), name + ": der Empfänger «Anthropic» ist anders beschrieben");
  }
  for (const dir of ["docs-site", "docs-dev"]) for (const rel of readdirSync(join(ROOT, dir), { recursive: true }).filter((f) => f.endsWith(".md") && f !== "changelog.md")) {
    assert.doesNotMatch(read(dir, rel), /passed to Claude|passes the content to Claude|\bmodel that reads\b|\(LLM\) reads/, dir + "/" + rel + ": sagt noch, das Modell lese jede Mail");
  }
  // Dritte Runde (2026-12-27): der Satz gilt für Zeilen seit dem 1.11.2026; ältere halten auch Titel, Begründungen und
  // Dienstnamen (auf der Kopie der Live-Kette geprüft: 237 von 244 Zeilen sind älter).
  for (const [name, text] of [...both("concepts/record-trail.md"), ...both("privacy/retention.md")]) {
    assert.ok(text.includes("since 1 November 2026 hold no names, addresses or texts of the people who use the platform"), name);
    assert.ok(/[Oo]lder lines can also hold the title of a proposal, the reason given for a decision or the name of a watched service/.test(text), name);
  }
  const where = JSON.parse(read("assets", "i18n", "en.json"))["me.info.where"].text;
  assert.ok(where.includes("your data rests on " + HOSTING + ". Copies also lie on our own computers in Switzerland, not all of them encrypted."), "Kontoseite: der Satz zum Ort der Daten fehlt");
  for (const [name, text] of [["Kontoseite", where], ...both("privacy/summary.md"), ...both("privacy/retention.md"), ...both("how-to/keep-files.md"), ...both("reference/files.md")]) assert.doesNotMatch(text, OLD_BACKUP, name + ": beschreibt die Sicherung von früher");
  assert.ok(where.includes("mail to us can be read by Claude, a large language model (LLM) run by Anthropic (USA)") && where.includes("can run through Telegram"), "Kontoseite: wer die Mail liest, ist unvollständig");
  // Was alle Seiten gemeinsam nicht mehr sagen: «AI», «the app», «the Hub» (Wortregeln des Projekts).
  for (const [name, text] of [...both("privacy/summary.md"), ...both("privacy/retention.md")]) assert.doesNotMatch(text, /\bAI\b|\bthe app\b|\bthe Hub\b/, name);
});

// D4: das Changelog der Docs endete am 11.09.; die Einträge für den 26. und 27.12.2026 stehen in beiden Ordnern, in
// den Worten einer Person, die die Plattform benutzt, und mit den zehn Punkten, die an diesen Tagen dazukamen.
test("changelog: einträge für den 26. und 27. dezember 2026, in beiden doku-ordnern", () => {
  for (const [name, text] of both("changelog.md")) {
    const at = (h) => text.indexOf("\n## " + h + "\n");
    assert.ok(at("2026-12-27") > 0 && at("2026-12-27") < at("2026-12-26") && at("2026-12-26") < at("2026-09-11"), name + ": die beiden Tage fehlen oder stehen nicht oben");
    const d26 = text.slice(at("2026-12-26"), at("2026-09-11")), d27 = text.slice(at("2026-12-27"), at("2026-12-26"));
    for (const re of [/the entrosana platform/, /[Ss]mall screens/]) assert.match(d26, re, name + " (26.12.)");
    for (const re of [/tabs/, /[Jj]ournal entries are private until/, /public page is your choice/, /private file/, /only what (it was|they were) sent for/, /without a name/, /[Rr]eports about a module/, /internal addresses/])
      assert.match(d27, re, name + " (27.12.)");
    assert.doesNotMatch(d26 + d27, /\bAI\b|\bthe app\b|\bthe Hub\b|\bHub\b/, name);
  }
});

// Sechste Runde (2026-12-27, abends): drei Stellen, an denen die Datenschutzseiten weniger genau waren als die verbindliche
// Erklärung. Woran die Sätze hängen, steht darunter: ändert sich das, fällt der Test, und beide Texte gehören nachgeführt
// (die Erklärung liegt auf entrosana.com). Was nach dem Löschen eines Kontos bleibt, prüft http.test.mjs; was die Kontenliste
// des Teams zeigt, prüft hold.test.mjs.
test("datenschutz: konto, browser und kontenliste stehen so da, wie der code es hält", () => {
  for (const [name, text] of both("privacy/retention.md")) for (const part of [
    "| Account | e-mail address, the language you read the platform in (if it is not English, or you chose it), time of registration, a hashed token per signed-in device with the time of sign-in and of last use | until you erase it, except its number and a few times (registration, confirmation, our notice about an unused account); a device token 30 days, removed seven days after that; unconfirmed addresses 7 days |",
    "the area you last opened on the Modules page, and how many services you watch; and, if you have used «Sign out and clear this browser» or «Clear this browser», the time of it.",
    "**Sign out and clear this browser** on your account page removes it and everything else named here except that time, as does **Clear this browser** on the page that appears after you have erased your account, and so does clearing the browser's site data, which removes the time too.",
    "If you entered services to watch up to 10 September 2026, those entries stay there until you move them to your account, discard them or clear this browser; anyone who signs in with this browser sees them.",
    "The record trail lists the pages and projects you opened and the steps you ticked, moved or reopened, with their wording.",
  ]) assert.ok(text.includes(part), name + ": es fehlt «" + part + "»");
  for (const rel of ["privacy/summary.md", "get-started/set-up-your-profile.md"]) for (const [name, text] of both(rel)) {
    assert.ok(text.includes("the team's list of accounts shows your address, what you filled in (without the address of your portfolio, your links and your works) and counts, for example of devices, proposals and files."), name + ": was die Kontenliste des Teams zeigt, fehlt oder steht anders da");
  }
  // Je Gerät: die Zeit der Anmeldung (created) und der letzten Nutzung (last_used), sonst nichts über das Gerät.
  const { db } = open(":memory:");
  assert.deepEqual(db.prepare("PRAGMA table_info(actor_tokens)").all().map((c) => c.name), ["id", "actor_id", "token_hash", "created", "expires", "last_used"]);
  db.close();
  // Die Arten von Zeilen, die im Browser entstehen: geöffnete Seiten und Projekte, abgehakte, verschobene und wieder geöffnete Schritte.
  const scripts = readdirSync(join(ROOT, "assets")).filter((f) => f.endsWith(".js"));
  const kinds = scripts.flatMap((f) => [...read("assets", f).matchAll(/\brecord\((?:"(\w+)"|(\w+)), /g)].map((m) => f + " " + (m[1] || m[2]))).sort();
  assert.deepEqual(kinds, ["app.js kind", "app.js open", "app.js view", "project.js kind", "project.js open", "submit.js done"], "die Aufzeichnung im Browser hält eine neue Art von Zeile");
  assert.equal([...read("assets", "project.js").matchAll(/(?<![\w.])note\((?!kind)/g)].length, 1, "das Brett schreibt an einer zweiten Stelle eine Zeile");
  // Die Zeit der Leerung (2026-12-28) legen nur die zwei Knöpfe ab, die oben stehen: geschrieben wird sie an einer Stelle, und die rufen nur sie (me.js auf der
  // Kontoseite, status.js nach dem Löschen des Kontos). theme.js liest sie.
  const where = (re) => scripts.flatMap((f) => [...read("assets", f).matchAll(re)].map(() => f));
  assert.deepEqual(where(/setItem\((?:"entrosana-cleared"|CLEARED)/g), ["app.js"]); assert.deepEqual(where(/entrosana-cleared/g), ["app.js", "theme.js"]); assert.deepEqual(where(/\bhub\.clear\(\)/g), ["me.js", "status.js"]);
});
