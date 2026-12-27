// address-rule.test.mjs — die Regel für eine Adresse, im Dienst (EMAIL, api/contributions.mjs) und im Mailskript
// (is_address, tools/mail-send.py): 2026-12-27, dritte Runde, E7 (ein Teil von R2-7 der zweiten unabhängigen Prüfung).
// Die Regel liess noch 74 unsichtbare Zeichen durch (weiches Trennzeichen, Variantenwähler, Richtungszeichen …) und im
// Teil nach dem «@» auch «/ ? # %». Unter solchen Schreibweisen zählt ein Postfach an der Stundengrenze vorbei mehrfach,
// und eine Adresse wie «www.evil-example.com/login?id=1@attacker.example» trug eine Web-Adresse in einen Brief.
// Jetzt: kein unsichtbares Zeichen und kein Richtungszeichen, nirgends; nach dem «@» nur Buchstaben, Ziffern,
// Bindestriche und Punkte. Beide Regeln sind verschieden geschrieben (JavaScript und Python) und müssen dasselbe sagen.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { EMAIL } from "../contributions.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const py = spawnSync("python3", ["--version"]);
const skip = py.status !== 0 && "python3 fehlt";
// Die Regel des Skripts, ohne das Skript zu starten: der Abschnitt zwischen den beiden Marken, in einem Python-Prozess
// auf eine Liste von Adressen angewandt.
function script(list) {
  const src = readFileSync(join(ROOT, "tools", "mail-send.py"), "utf8");
  const a = src.indexOf("# address rule: begin"), b = src.indexOf("# address rule: end");
  assert.ok(a > 0 && b > a, "die Marken «# address rule: begin/end» fehlen in tools/mail-send.py");
  const r = spawnSync("python3", ["-c", "import json, re, sys\n" + src.slice(a, b) + "\nprint(json.dumps([bool(is_address(x)) for x in json.load(sys.stdin)]))"], { input: JSON.stringify(list), encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  assert.equal(r.status, 0, r.stderr);
  return JSON.parse(r.stdout);
}
const cp = (n) => String.fromCodePoint(n);
// Unsichtbare Zeichen und Richtungszeichen, die die Regel bis dahin durchliess (die der Prüfung, und je eines aus den
// übrigen Gruppen): weiches Trennzeichen, Verbinder, arabisches Richtungszeichen, Hangul-Füllzeichen, mongolischer
// Trenner, Wortverbinder, Richtungs-Isolate, unsichtbares Malzeichen, Braille-Leerzeichen, Variantenwähler,
// Anmerkungszeichen, und drei von jenseits der ersten 65 536 Zeichen.
const INVISIBLE = [0x00ad, 0x034f, 0x061c, 0x115f, 0x1160, 0x17b4, 0x180b, 0x180e, 0x2061, 0x2062, 0x2065, 0x2066, 0x2067, 0x2068, 0x2069, 0x206a, 0x206f, 0x2800, 0x3164, 0xfe00, 0xfe0f, 0xffa0, 0xfff9, 0x1bca0, 0x1d173, 0xe0001, 0xe0041, 0xe0100];
const refused = [
  ...INVISIBLE.flatMap(n => [`do${cp(n)}ra@example.org`, `dora${cp(n)}@example.org`, `dora@exam${cp(n)}ple.org`, `dora@example${cp(n)}.org`]),
  // nach dem «@» nur Buchstaben, Ziffern, Bindestriche und Punkte
  "www.evil-example.com/login?id=1@attacker.example/x", "a@evil-example.com/login.org", "a@example.org/x.ch", "a@exa?mple.org", "a@exa#mple.org", "a@exa%40mple.org", "a@exa_mple.org", "a@exa!mple.org", "a@exa=mple.org",
  "a@exa+mple.org", "a@exa~mple.org", "a@exa'mple.org", "a@exa*mple.org", "a@exa&mple.org", "a@exa$mple.org", "a@exa|mple.org", "a@exa{mple}.org", "a@exa^mple.org", "a@exa`mple.org", "a@exa\u3002mple.org", "a@exa\uff0fmple.org", "a@exa\u2044mple.org",
  "a@exa\u2010mple.org", "a@exa\u00b7mple.org", "a@exa\u2026mple.org", "a@\u00a9mple.org", "a@exa\u20acmple.org", "a@\ud83d\ude00.example.org",
  // was schon vorher nicht ging, geht weiter nicht
  "a,b@example.org", "a b@example.org", "a@b@example.org", "=?utf-8?q?a?=@example.org", "a\u200bb@example.org", "a@example", "a@.org", "@example.org", "a@example.o", "a@example.123", "a@example.org.", "a\u0000b@example.org",
];
const accepted = [
  "anna@example.org", "anna.muster+liste@example.org", "o'brien@example.org", "a_b-c@sub.example.ch", "Anna.Meier@Example.ORG", "a!#$%&*/=^`{|}~b@example.org", "klasse5b@example.org", "anna@primar-schule.ch", "anna@mail.schule.sg.ch",
  "anna@xn--bcher-kva.ch", "josé.garcía@büro.example", "anna.müller@example.org", "anna@münchen.example", "anna@bücher.ch", "анна@пример.example", "anna@例え.example", "www.evil-example.com/login?id=1@attacker.example",
  "x".repeat(64) + "@example.org", "a@" + "d".repeat(189) + ".example",
];

test("adresse: kein unsichtbares zeichen und kein richtungszeichen; nach dem @ nur buchstaben, ziffern, bindestriche und punkte", () => {
  for (const a of refused) assert.equal(EMAIL.test(a), false, "geht durch: " + JSON.stringify(a));
  for (const a of accepted) assert.equal(EMAIL.test(a), true, "abgewiesen: " + JSON.stringify(a));
  // zu lang: 65 Zeichen vor dem @, 190 vor der Endung
  assert.equal(EMAIL.test("x".repeat(65) + "@example.org"), false); assert.equal(EMAIL.test("a@" + "d".repeat(190) + ".example"), false);
});

test("adresse: das mailskript sagt zu jeder adresse dasselbe wie der dienst", { skip }, () => {
  // die beiden Listen, und jedes Zeichen aus Bereichen, deren Einteilung sich zwischen Unicode-Fassungen nicht mehr
  // ändert (ASCII, Latin-1, allgemeine Interpunktion, Sonderzeichen am Ende der ersten Ebene), vor und nach dem «@»
  const sweep = [];
  for (const [from, to] of [[0x00, 0xff], [0x2000, 0x206f], [0x2800, 0x2800], [0x3000, 0x3002], [0xfe00, 0xfe0f], [0xfeff, 0xfeff], [0xff00, 0xff5e], [0xfff0, 0xffff]])
    for (let n = from; n <= to; n++) { if (n >= 0xd800 && n <= 0xdfff) continue; sweep.push(`a${cp(n)}b@example.org`, `anna@ex${cp(n)}ample.org`); }
  const all = [...refused, ...accepted, ...sweep, "x".repeat(65) + "@example.org", "a@" + "d".repeat(190) + ".example"];
  const said = script(all);
  const differ = all.filter((a, i) => said[i] !== EMAIL.test(a));
  assert.deepEqual(differ.map(a => JSON.stringify(a) + (EMAIL.test(a) ? " (Dienst: ja, Skript: nein)" : " (Dienst: nein, Skript: ja)")), []);
  assert.ok(all.length > 900);
});

test("adresse: das mailskript nimmt, durch seinen eigenen eingang, keine der abgewiesenen und jede der erlaubten", { skip }, () => {
  // Ein Ort, an dem niemand lauscht: was die Regel besteht, scheitert erst beim Verbinden; was sie abweist, ist «BadInput».
  const run = (to, extra = {}) => spawnSync("python3", ["-c", `import os, runpy, sys, tempfile, pathlib
home = tempfile.mkdtemp(); os.makedirs(os.path.join(home, ".config")); pathlib.Path(home, ".config", "entrosana-smtp.env").write_text("SMTP_HOST=127.0.0.1\\nSMTP_PORT=9\\nSMTP_USER=noreply@example.org\\nSMTP_PASS=x\\n")
os.environ["HOME"] = home
try: runpy.run_path(sys.argv[1], run_name="__main__")
finally:
    import shutil; shutil.rmtree(home, ignore_errors=True)`, join(ROOT, "tools", "mail-send.py")], { input: JSON.stringify({ to, subject: "s", text: "t", ...extra }), encoding: "utf8", env: { ...process.env, PYTHONDONTWRITEBYTECODE: "1" } });
  for (const a of [`do${cp(0xad)}ra@example.org`, `dora@exam${cp(0xfe0f)}ple.org`, `d${cp(0x2066)}ora@example.org`, `dora@exa${cp(0x180e)}mple.org`, "a@example.org/x.ch", "a@exa?mple.org", "a@exa_mple.org", `dora@exam${cp(0xe0041)}ple.org`]) {
    assert.equal(run(a).stderr, "BadInput\n", JSON.stringify(a));
    assert.equal(run("anna@example.org", { reply_to: a }).stderr, "BadInput\n", "reply_to " + JSON.stringify(a));
  }
  for (const a of ["anna@example.org", "josé.garcía@büro.example", "o'brien@example.org"]) assert.match(run(a).stderr, /^(ConnectionRefusedError|TimeoutError|OSError)\n$/, a);
});
