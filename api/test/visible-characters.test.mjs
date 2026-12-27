// visible-characters.test.mjs — visible(): welche unsichtbaren Zeichen bleiben, weil sie zur Schreibung gehören
// (2026-12-27, dritte Runde, Nachtrag F1). Seit E10 gingen alle unsichtbaren Zeichen aus Namen, Titeln und den Worten
// einer Einladung heraus, auch die beiden Bindezeichen (U+200C, U+200D) und der Emoji-Wähler (U+FE0F). Persisch und
// mehrere indische Schriften brauchen die Bindezeichen für die richtige Schreibung («علی‌رضا», «ශ්‍රී»), und
// zusammengesetzte Emoji bestehen aus ihnen («👩‍🏫»): ein Name, den jemand in der eigenen Schrift richtig schreibt,
// wurde von uns verändert. Jetzt bleiben genau diese:
//   a) U+200C und U+200D zwischen zwei Buchstaben oder Zeichen (\p{L}, \p{M}) derselben Schrift, wenn es eine der
//      Schriften ist, in denen sie zur Rechtschreibung gehören;
//   b) U+200D in einer Emoji-Folge, zwischen zwei Bildzeichen;
//   c) U+FE0F direkt hinter einem Bildzeichen;
//   d) U+200C und U+200D direkt hinter dem Vokaltilger (Virama) einer dieser Schriften, was auch folgt (zweiter
//      Nachtrag, F3): so endet die ältere, noch verbreitete Schreibung eines Schlusslauts in Malayalam («ജോണ്‍») und
//      Bengalisch. Unter a) allein ging das Bindezeichen am Wortende verloren, und der Name zeigte den Vokaltilger.
// Alles andere geht heraus wie bisher. Die Regel für E-Mail-Adressen bleibt, wie sie ist: dort gar kein solches Zeichen.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { createServer } from "node:net";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync, readFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { open } from "../db.mjs";
import { issueToken } from "../auth.mjs";
import * as R from "../contributions.mjs";
import { quiet, ended } from "./api-stand-in.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const { visible, line, lines, EMAIL, INVISIBLE } = R;
const Z = "\u200c", J = "\u200d", V = "\ufe0f";                       // Bindehemmer, Verbinder, Emoji-Wähler
// Die Wörter der Prüfung, ausgeschrieben, damit man die unsichtbaren Zeichen sieht.
const ALI = "\u0639\u0644\u06cc" + Z + "\u0631\u0636\u0627";                                             // «علی‌رضا», persischer Vorname
const WANT = "\u0645\u06cc" + Z + "\u062e\u0648\u0627\u0647\u0645";                                      // «می‌خواهم», persisch «ich will»
const SRI = "\u0dc1\u0dca" + J + "\u0dbb\u0dd3";                                                         // «ශ්‍රී», singhalesisch «Sri»
const SHRIMAN = "\u0936\u094d\u0930\u0940\u092e\u093e\u0928\u094d" + Z + "\u0915\u094b";                 // «श्रीमान्‌को», Devanagari (Nepali)
const TEACHER = "\u{1f469}" + J + "\u{1f3eb}";                                                           // «👩‍🏫»
const FAMILY = "\u{1f468}" + J + "\u{1f469}" + J + "\u{1f467}";                                          // «👨‍👩‍👧»
const HEART = "\u2764" + V;                                                                              // «❤️»
const KEPT = { ALI, WANT, SRI, SHRIMAN, TEACHER, FAMILY, HEART };
// F3: ein Bindezeichen direkt hinter einem Vokaltilger, am Ende des Wortes.
const JOHN = "\u0d1c\u0d4b\u0d23\u0d4d" + J;                                                             // «ജോണ്‍», Malayalam (John): ണ, Vokaltilger, Verbinder
const SAT = "\u09b8\u09a4\u09cd" + J;                                                                    // «সত্‍», Bengalisch: ta, Vokaltilger, Verbinder am Wortende
// Die Vokaltilger der Schriften der Liste, je mit einem Buchstaben ihrer Schrift davor.
const VIRAMAS = ["\u0915\u094d", "\u0995\u09cd", "\u0a15\u0a4d", "\u0a95\u0acd", "\u0b15\u0b4d", "\u0b95\u0bcd", "\u0c15\u0c4d", "\u0c95\u0ccd", "\u0d15\u0d3b", "\u0d15\u0d3c", "\u0d15\u0d4d", "\u0d9a\u0dca",
  "\u0f40\u0f84", "\u1000\u1039", "\u1000\u103a", "\u1780\u17d2"];
const stripAll = (s) => s.replace(new RegExp(`[${INVISIBLE}]`, "gu"), "");                              // wie visible() bis E10 las
const shown = (s) => [...s].map(c => (/[\u200c\u200d\ufe0f]/.test(c) || !/^[\x20-\x7e]$/.test(c)) ? "<" + c.codePointAt(0).toString(16).toUpperCase() + ">" : c).join("");

test("visible(): was bleibt und was herausgeht, Fall für Fall", () => {
  const A = "\u0639", B = "\u0631", KA = "\u0915", VIRAMA = "\u094d", W = "\u{1f469}", S = "\u{1f3eb}", TONE = "\u{1f3fd}";   // ع ر क ् 👩 🏫 Hautton
  const same = [
    // a) Bindezeichen zwischen zwei Buchstaben oder Zeichen derselben Schrift
    ALI, WANT, SRI, SHRIMAN,
    "\u0926\u0930\u094d" + J + "\u092f\u093e",                              // «दर्‍या», Devanagari mit Verbinder (Marathi)
    "\u09b0" + J + "\u09cd\u09af\u09be\u09ac",                              // «র‍্যাব», Bengalisch: Buchstabe, Verbinder, Zeichen
    "\u0d28\u0d4d" + J + "\u0d31\u0d46",                                    // «ന്‍റെ», Malayalam
    "\u0cb0\u0cbe\u0c9c\u0ccd" + Z + "\u0c95\u0cc1\u0cae\u0cbe\u0cb0\u0ccd",   // «ರಾಜ್‌ಕುಮಾರ್», Kannada (Rajkumar)
    "\u0bb2\u0b95\u0bcd" + Z + "\u0bb7\u0bcd\u0bae\u0bbf",                  // «லக்‌ஷ்மி», Tamil (Lakshmi)
    "\u0645\u06cc\u0650" + Z + "\u062e\u0648\u0627\u0647\u0645",            // persisch, ein Vokalzeichen direkt vor dem Bindehemmer
    "\u0640" + J + A,                                                       // Dehnungsstrich (gehört zu mehreren Schriften), Verbinder, arabischer Buchstabe
    "\u0710" + Z + "\u0712", "\u07d2" + Z + "\u07de", "\u1820" + J + "\u1828", "\u0a15\u0a4d" + Z + "\u0a38", "\u0a95\u0acd" + Z + "\u0ab7", "\u0b15\u0b4d" + Z + "\u0b37",   // Syrisch, N'Ko, Mongolisch, Gurmukhi, Gujarati, Oriya
    "\u0c15\u0c4d" + Z + "\u0c37", "\u1000" + Z + "\u1001", "\u1780" + Z + "\u1781", "\u0f40" + Z + "\u0f41",                                                              // Telugu, Birmanisch, Khmer, Tibetisch
    // d) direkt hinter einem Vokaltilger, was auch folgt: das Ende, ein Leerschlag, ein Satzzeichen, eine andere Schrift
    JOHN, SAT, `${JOHN} ${SAT}`, `(${JOHN}), ${SAT}.`, JOHN + "a", JOHN + "1", KA + VIRAMA + J + A, "\u0cb0\u0cbe\u0c9c\u0ccd" + Z, "\u0915\u094d" + J + "evil.com/x", VIRAMA + J,
    ...VIRAMAS.map(v => v + J), ...VIRAMAS.map(v => `${v}${Z} x`),
    // b) und c) Emoji
    TEACHER, FAMILY, HEART, W + TONE + J + S, "\u{1f3f3}" + V + J + "\u{1f308}", W + J + "\u2764" + V + J + "\u{1f48b}" + J + "\u{1f468}", "\u{1f3c3}" + J + "\u2640" + V, "\u00a9" + V,
    HEART + "a", HEART + ".", "a" + TEACHER + "b",
    // gemischt, und gewöhnlicher Text
    `\u0633\u0644\u0627\u0645 ${TEACHER} Anna ${WANT} ${HEART}`, "Anna Meier", "Zo\u00eb d'Orl\u00e9ans", "", "\u{1f1e8}\u{1f1ed}",
  ];
  for (const s of same) assert.equal(visible(s), s, "verändert: " + shown(s) + " → " + shown(visible(s)));
  const gone = [
    // ein Bindezeichen neben einem lateinischen, griechischen oder kyrillischen Buchstaben
    ["ev" + Z + "il.com", "evil.com"], ["An" + J + "na", "Anna"], ["\u03b1" + Z + "\u03b2", "\u03b1\u03b2"], ["\u0430" + J + "\u0431", "\u0430\u0431"],
    // am Anfang, am Ende, allein
    [Z + ALI + Z, ALI], [J + "Anna" + J, "Anna"], [J + W, W], [W + J, W], [Z, ""], [J, ""], [V, ""],
    // zwischen zwei Schriften
    ["a" + Z + A, "a" + A], [A + Z + "a", A + "a"], [A + Z + KA, A + KA], [KA + "\u093e" + J + A, KA + "\u093e" + A],
    // neben einer Ziffer, einem Leerschlag, einem Satzzeichen
    [A + Z + "1", A + "1"], ["\u0661" + Z + B, "\u0661" + B], [A + Z + " " + B, A + " " + B], [A + " " + J + B, A + " " + B], [A + Z + "." + B, A + "." + B], [A + "-" + Z + B, A + "-" + B], [A + Z + "\u060c", A + "\u060c"],
    // zwei Bindezeichen hintereinander
    [A + Z + Z + B, A + B], [A + Z + J + B, A + B], [W + J + J + S, W + S],
    // eine Schrift, in der sie nicht zur Rechtschreibung gehören
    ["\u05d0" + Z + "\u05d1", "\u05d0\u05d1"], ["\u0e01" + Z + "\u0e02", "\u0e01\u0e02"], ["\uac00" + J + "\ub098", "\uac00\ub098"], ["\u4e2d" + Z + "\u6587", "\u4e2d\u6587"],
    // zwei Zeichen, die auch auf lateinischen Buchstaben stehen: keines gehört der Schrift selbst
    ["a\u0308" + Z + "\u0308", "a\u0308\u0308"],
    // U+200D zwischen einem Emoji und einem Buchstaben, einer Ziffer, einem Länderzeichen
    [W + J + "a", W + "a"], ["a" + J + W, "a" + W], [W + J + A, W + A], [W + J + "1", W + "1"], [W + J + "\u{1f1e8}", W + "\u{1f1e8}"],
    // U+FE0F hinter einem Buchstaben, einer Ziffer (Tastenzeichen bleiben nicht), einem Hautton; ein zweiter Wähler
    ["a" + V, "a"], [A + V, A], [V + "a", "a"], ["1" + V + "\u20e3", "1\u20e3"], ["#" + V + "\u20e3", "#\u20e3"], [W + TONE + V, W + TONE], ["\u2764" + V + V + J + "\u{1f525}", "\u2764" + V + J + "\u{1f525}"],
    // alles Übrige wie bisher: Richtungszeichen, Nullbreite, weiches Trennzeichen, Füllzeichen, Kennzeichen-Folgen
    [A + "\u202e" + B, A + B], [A + "\u200e" + B, A + B], [A + "\u2066" + B + "\u2069", A + B], ["An\u00adna\u200b Mei\u2060er\ufeff", "Anna Meier"], ["\u3164\u115f\u1160\uffa0", ""],
    ["\u1820\u180b\u1828", "\u1820\u1828"], ["\u1820\u180e\u1820", "\u1820\u1820"], ["\u1780\u17b4\u1781", "\u1780\u1781"], ["\u{1f3f4}\u{e0067}\u{e0062}\u{e0065}\u{e006e}\u{e0067}\u{e007f}", "\u{1f3f4}"], ["a\ufe00\ufe0e", "a"],
    // der Vokaltilger einer Schrift, die nicht auf der Liste steht: Thai, Laotisch, Tagalog, Balinesisch, Javanisch, Meitei
    ["\u0e01\u0e3a" + J, "\u0e01\u0e3a"], ["\u0e81\u0eba" + Z, "\u0e81\u0eba"], ["\u1703\u1714" + J, "\u1703\u1714"], ["\u1b13\u1b44" + J, "\u1b13\u1b44"], ["\ua98f\ua9c0" + J + " x", "\ua98f\ua9c0 x"], ["\uabc0\uabed" + Z, "\uabc0\uabed"],
    // ein anderes Zeichen als der Vokaltilger am Ende eines Wortes: Vokalzeichen, Anusvara, Nukta, arabisches Vokalzeichen
    [KA + "\u093e" + J, KA + "\u093e"], [KA + "\u0902" + Z + " x", KA + "\u0902 x"], ["\u0d15\u0d02" + J, "\u0d15\u0d02"], ["\u09a1\u09bc" + J + ".", "\u09a1\u09bc."], ["\u0dc1\u0dd3" + J, "\u0dc1\u0dd3"], ["\u0645\u0650" + Z, "\u0645\u0650"], [ALI + Z, ALI],
    // hinter einem Vokaltilger bleibt eines, kein zweites
    ["\u0d23\u0d4d" + J + J, "\u0d23\u0d4d" + J], ["\u0d23\u0d4d" + J + Z + " x", "\u0d23\u0d4d" + J + " x"], ["\u0d23\u0d4d\u200b" + J, "\u0d23\u0d4d" + J], ["\u0d23\u0d4d" + V, "\u0d23\u0d4d"],
    // ein Bindezeichen, dessen Nachbar ein anderes unsichtbares Zeichen war: geurteilt wird, wenn das fort ist
    [A + "\u200b" + Z + B, A + Z + B], ["\u1780" + Z + "\u17b4" + "a", "\u1780" + "a"], [A + "\u200b" + Z + "a", A + "a"],
  ];
  for (const [s, want] of gone) assert.equal(visible(s), want, shown(s) + " → " + shown(visible(s)) + ", erwartet " + shown(want));
  // Zweimal ist wie einmal: was visible() ergibt, lässt es stehen.
  for (const s of [...same, ...gone.map(g => g[0]), ...gone.map(g => g[1])]) assert.equal(visible(visible(s)), visible(s), "nicht stabil: " + shown(s));
  assert.equal(visible(null), ""); assert.equal(visible(undefined), ""); assert.equal(visible(12), "12");
});

test("line() und lines(): ein Schnitt lässt kein Bindezeichen am Ende stehen, und die Adressregel bleibt ohne jedes solche Zeichen", () => {
  const A = "\u0639", B = "\u0631";
  for (const k of Object.values(KEPT)) { assert.equal(line(`  ${k}\t${k} `, 120), `${k} ${k}`); assert.equal(lines(`${k}\r\n${k}`, 500), `${k}\n${k}`); }
  const long = line(A.repeat(119) + Z + B.repeat(5), 120);                       // der Schnitt fiele direkt hinter das Bindezeichen
  assert.equal(long, A.repeat(119)); assert.equal(visible(long), long);
  const emoji = line("x".repeat(117) + TEACHER, 120);                            // … und hier hinter den Verbinder eines Emoji
  assert.equal(emoji, "x".repeat(117) + "\u{1f469}"); assert.equal(visible(emoji), emoji);
  const words = lines(("\u0645\u06cc" + Z + "\u062e ").repeat(200), 498);     // 99 ganze Gruppen und «می» mit dem Bindehemmer am Schnitt
  assert.equal(words.length, 497); assert.equal(visible(words), words); assert.doesNotMatch(words, /[\u200c\u200d]$/);
  assert.equal(line("An" + J + "na  Mei" + Z + "er" + V, 120), "Anna Meier");
  // F3: ein Schnitt lässt Vokaltilger und Bindezeichen nur zusammen am Ende stehen, nie das Bindezeichen ohne ihn.
  const tail = "\u0d23\u0d4d" + J;                                                    // ണ, Vokaltilger, Verbinder
  assert.equal(line("x".repeat(117) + tail + "yy", 120), "x".repeat(117) + tail);     // beide passen noch
  assert.equal(line("x".repeat(118) + tail + "yy", 120), "x".repeat(118) + "\u0d23\u0d4d");
  assert.equal(line("x".repeat(119) + tail + "yy", 120), "x".repeat(119) + "\u0d23");
  assert.equal(lines(`${JOHN}\r\n${SAT} `, 500), `${JOHN}\n${SAT}`); assert.equal(line(`  ${JOHN}\t${SAT} `, 120), `${JOHN} ${SAT}`);
  assert.equal(line("x".repeat(119) + "\u{1f469}", 120), "x".repeat(119));          // kein halbes Zeichen am Schnitt
  // Von einem Wert wird höchstens das Achtfache seiner Grenze und 256 Zeichen gelesen: die Arbeit an einem Rumpf von
  // 256 KB voller Bindezeichen bleibt klein, und was dahinter stünde, wurde schon immer weggeschnitten.
  assert.equal(line("x".repeat(200000), 120), "x".repeat(120)); assert.equal(lines("x".repeat(200000), 500).length, 500);
  assert.equal(line(Z.repeat(8 * 120 + 256) + "Anna", 120), ""); assert.equal(line(Z.repeat(8 * 120 + 250) + "Anna", 120), "Anna");
  assert.equal(line(("\u0f40" + Z).repeat(100000), 120), ("\u0f40" + Z).repeat(60).slice(0, 119));   // tibetisch, Buchstabe und Bindehemmer im Wechsel: Schnitt vor dem letzten Bindehemmer
  // Eine E-Mail-Adresse nimmt keines dieser Zeichen, auch nicht dort, wo visible() es stehen liesse.
  for (const a of [`${ALI}@example.org`, `anna@${WANT}.example`, `a${Z}b@example.org`, `anna${V}@example.org`, `${HEART}@example.org`, `anna@exam${J}ple.org`, `${JOHN}@example.org`, `anna@${SAT}.example`]) assert.equal(EMAIL.test(a), false, shown(a));
  assert.equal(EMAIL.test("anna@example.org"), true);
});

// Sechste Prüfung, F9: hinter «Evil-Example.Li» ein Akzent als eigenes Zeichen: ein Mailprogramm machte daraus einen Link auf
// evil-example.li und liess den Akzent daneben stehen.
test("line() und lines(): ein lateinischer buchstabe und sein zeichen werden ein buchstabe, andere schriften bleiben", () => {
  assert.equal(line("Evil-Example.Li\u0300", 120), "Evil-Example.L\u00ec"); assert.equal(lines("Zu\u0308rich\nGene\u0300ve", 120), "Z\u00fcrich\nGen\u00e8ve");
  for (const s of ["\u304b\u3099\u304f\u305b\u3044", "\u0915\u094d\u0937\u093f", "Jose\u0301".normalize("NFC"), "e\u0323\u0302".normalize("NFC"), "\u0645\u062d\u0645\u0651\u062f"]) assert.equal(line(s, 120), s, s);
});

test("die regel für web-adressen wird durch ein stehengelassenes bindezeichen nicht schwächer", () => {
  const { hasWebAddress, hasLink, hasPlainLink } = R;
  const P = "\u0646\u0645\u0648\u0646\u0647", IR = "\u0627\u06cc\u0631\u0627\u0646", U = "\u0909\u0926\u093e\u0939\u0930\u0923", BH = "\u092d\u093e\u0930\u0924";   // نمونه, ایران, उदाहरण, भारत
  // Die Wörter der Prüfung bleiben stehen (das ist neu) und sind keine Adresse.
  for (const [n, k] of Object.entries(KEPT)) { assert.equal(visible(k), k, `${n} bleibt nicht stehen: ${shown(k)} → ${shown(visible(k))}`); for (const f of [hasWebAddress, hasLink, hasPlainLink]) assert.equal(f(k), false, n); }
  for (const s of [`${WANT} \u0628\u06cc\u0627\u06cc\u0645.`, `${ALI} ${HEART}`, `\u0646\u0634\u0627\u0646\u06cc: ali@example.org`, `${SRI} ${SHRIMAN} ${FAMILY}`]) assert.equal(hasWebAddress(s), false, shown(s));
  // Der Emoji-Wähler direkt vor einem Titel macht aus dem Titel keine Adresse, und er steht nicht im genannten Stück.
  for (const s of [`${HEART}Dr.med. Anna M\u00fcller`, `${HEART}Prof.ssa Maria Bianchi`, `${TEACHER}Tel.Nr. folgt`]) { assert.equal(hasWebAddress(s), false, shown(s)); assert.equal(hasLink(s), false, shown(s)); }
  assert.equal(R.webAddressIn(`${HEART}evil.com`).part, "evil.com"); assert.equal(R.webAddressIn(`${HEART}usw.ich`).part, "usw.ich");
  assert.equal(R.webAddressIn(`Schau ${HEART}.ws/x an`).part, `${HEART}.ws/x`);                    // das Stück nennt den Text, wie er dasteht
  // Lateinisch: das Bindezeichen geht heraus, und was dann eine Adresse ist, wird abgewiesen wie bisher.
  for (const s of ["evil" + Z + ".com/x", "ev" + Z + "il.com", "evil.c" + J + "om", "www" + Z + ".evil.example", "T.Me" + J + "/abc", "e" + Z + "vil-example.com/login", "evil" + V + ".com"]) {
    assert.equal(hasWebAddress(s), true, shown(s)); assert.equal(hasLink(s), true, shown(s)); assert.equal(R.webAddressIn(s).part.includes(Z) || R.webAddressIn(s).part.includes(J), false);
  }
  assert.equal(R.webAddressIn("Schau: evil" + Z + ".com/x").part, "evil.com/x");
  // Formen in einer Schrift mit Bindezeichen und Formen mit Bildzeichen: an jeder Stelle ein Bindehemmer, ein Verbinder
  // oder ein Emoji-Wähler eingefügt. Die Regel entscheidet über das, was visible() stehen lässt, genau wie über
  // denselben Text ohne jedes unsichtbare Zeichen: an einem Bindezeichen bricht kein Wort entzwei, und der Wähler
  // hinter einem Bildzeichen macht aus dem Bild keinen Buchstaben. Die eine Ausnahme, und sie ist strenger: ein
  // Bindezeichen im Teil hinter dem «@» (siehe unten).
  const H = "\u2764", W = "\u{1f469}", S = "\u{1f3eb}", K = "\u0915\u094d", M = "\u0d23\u0d4d", T = "\u09a4\u09cd";   // ❤ 👩 🏫, und Buchstabe mit Vokaltilger: क् ണ് ত্
  const forms = [`${P}.${IR}`, `${P}.${IR}/\u0648\u0631\u0648\u062f`, `www.${P}.${IR}`, `a@${P}.${IR}`, `\u06a9\u0627\u0631\u0628\u0631@${P}.${IR}`, `${P}.com`, `${P}.com/x`, `https://${P}.${IR}`, `${P}.${IR}:8080`, `${P}.${IR}?q=1`,
    `x@${P}.${IR}/y`, `${P}.\u0627\u0628/x`, `a@${P}.\u0627\u0628`, `${U}.${BH}`, `${U}.${BH}/\u092a\u094d\u0930\u0935\u0947\u0936`, `a@${U}.${BH}`, `mailto:a@${P}.${IR}`, `${P}.${IR}@`, `\u0628\u0628\u06cc\u0646: ${P}.${IR}/x \u0648 ${WANT}`,
    // mit Bildzeichen
    `${H}@example.org`, `${H}anna@example.org`, `anna@example.org${H}`, `anna${H}@example.org`, `a@${H}x.org`, `a@x${H}.org`, `${H}evil.com`, `evil${H}.com`, `evil.com${H}`, `${H}.ws/x`, `i${H}.ws/x`, `${H}Dr.med. Anna`, `${H}Prof.ssa Bianchi`, `${H}usw.ich`,
    `${W}${S}evil.com/x`, `${W}${S}@example.org`, `www.${H}evil.example`, `${H}www.evil.example`, `${H}tel:+41791234567`, `${H}192.0.2.7`, `Hallo ${H} Anna.komm ${W}${S}`, `${H}h.meier`, `Evil.Me${H}/x`, `${H}${P}.${IR}`, `a${H}@${P}.${IR}`, `${H}//evil.example`,
    // mit einem Vokaltilger davor, darin oder dahinter (F3): hinter ihm bleibt ein Bindezeichen stehen, was auch folgt
    `${K}evil.com/x`, `${K}evil.com`, `${M}www.evil.example`, `${K}tel:+41791234567`, `${K}192.0.2.7`, `${K}.com/x`, `x.${K}/y`, `evil.${K}`, `evil.co${K}m`, `a@${K}x.org`, `${K}a@example.org`, `anna${K}@example.org`, `${K}@example.org`,
    `${M} T.Me/abc`, `${K}Dr.med. Anna`, `${K}h.meier`, `${K}Evil.Me`, `${K}//evil.example`, `${U}${K}.${BH}/x`, `a@${U}${K}.${BH}`, `${H}${M}evil.com/x`, `${K}usw.ich`, `Hallo ${M}. Komm ${T}!`, `${T}evil-example.com/login`, `www${K}.evil.example`];
  let kept = 0, cases = 0, stricter = 0;
  for (const base of forms) for (const j of [Z, J, V]) for (let i = 0; i <= [...base].length; i++) {
    const cps = [...base], s = [...cps.slice(0, i), j, ...cps.slice(i)].join(""), stored = line(s, 500), bare = stripAll(s);
    cases++; if (/[\u200c\u200d\ufe0f]/.test(stored)) kept++;
    assert.equal(stripAll(stored), bare, "visible() hat mehr verändert als die unsichtbaren Zeichen: " + shown(s));
    for (const [n, f] of [["Text", hasWebAddress], ["Name, streng", hasLink], ["Name, mild", hasPlainLink]]) {
      const before = f(bare), now = f(stored);
      assert.ok(!before || now, `schwächer (${n}): ${shown(s)} geht durch, ohne das Zeichen wird es abgewiesen`);
      if (now && !before) { stricter++; assert.ok(n === "Text" && /@[^@]*[\u200c\u200d]/.test(stored), `strenger (${n}): ${shown(stored)} wird abgewiesen, ohne das Zeichen nicht`); }
    }
  }
  assert.ok(kept >= 500 && cases >= 2900 && stricter > 0, `${kept} von ${cases} Fällen behalten ihr Zeichen, ${stricter} strenger`);   // gemessen: 577 von 3006, 46 strenger
  // F3: ein Vokaltilger mit Bindezeichen direkt vor lateinischem Text verbirgt keine Adresse. Das Bindezeichen bleibt
  // stehen, wie die Regel für die Schreibung es will, und was dahinter steht, wird gelesen und abgewiesen wie zuvor.
  for (const v of [K, M, T]) for (const j of [J, Z]) {
    const hidden = v + j + "evil.com/x";
    assert.equal(visible(hidden), hidden, "das Bindezeichen hinter dem Vokaltilger bleibt nicht stehen: " + shown(hidden));
    for (const f of [hasWebAddress, hasLink, hasPlainLink]) assert.equal(f(`Schau auf ${hidden} bitte`), true, shown(hidden));
    assert.equal(R.webAddressIn(`Schau auf ${hidden} bitte`).part, hidden);
    for (const rest of ["www.evil.example", "evil.com", "T.Me/abc", "https://evil.example", "tel:+41791234567", "192.0.2.7/login"]) assert.equal(hasWebAddress(v + j + rest), true, shown(v + j + rest));
  }
  for (const s of [`${JOHN} ${SAT}`, `${JOHN}. ${SAT}!`, `${JOHN}, ${SAT} (${JOHN})`]) for (const f of [hasWebAddress, hasLink, hasPlainLink]) assert.equal(f(s), false, shown(s));
  // Ein Bildzeichen ist kein Teil einer Adresse, mit oder ohne Wähler; direkt vor einer Adresse stört es sie nicht.
  for (const h of [H, HEART]) { assert.equal(hasWebAddress(`${h}@example.org`), true); assert.equal(hasWebAddress(`Schreib mir ${h}anna@example.org`), false); assert.equal(hasLink(`${h}@example.org`), true); }
  // Ein Bindezeichen im Teil hinter dem @: in einem Text gilt das nicht als E-Mail-Adresse (ein Mailprogramm, das am
  // Bindezeichen trennt, läse dahinter eine Web-Adresse); als Name ist es wie jede Adresse abgewiesen.
  const odd = `a@${"\u0645\u06cc" + Z + "\u062e\u0648\u0627\u0647\u0645"}.${IR}`;
  assert.equal(hasWebAddress(odd), true); assert.equal(hasLink(odd), true); assert.equal(hasPlainLink(odd), true);
  assert.equal(hasWebAddress(`\u0646\u0634\u0627\u0646\u06cc: ${ALI}@example.org`), false);          // im Teil vor dem @ ist es ein Wort der Adresse
});

// ---- durch den echten Dienst: gespeichert und verschickt --------------------------------------------------------
const freePort = () => new Promise((ok, bad) => { const s = createServer(); s.once("error", bad); s.listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => ok(p)); }); });
async function up() {
  const dir = mkdtempSync(join(tmpdir(), "entrosana-visible-"));
  const { db } = open(join(dir, "hub.sqlite")); const now = new Date().toISOString();
  const id = Number(db.prepare("INSERT INTO actors(kind,email,name,created,confirmed) VALUES ('email','gastgeber@example.org','Gabi Gastgeber',?,?)").run(now, now).lastInsertRowid);
  const token = issueToken(db, id).token; db.close();
  // Die Briefe gehen durch das echte tools/mail-send.py, hinter einem Mailserver, der keine Verbindung öffnet und
  // festhält, was er bekäme: Betreff und Text so, wie ein Mailprogramm sie aus dem Brief läse.
  const stub = join(dir, "recorder.py"), out = join(dir, "mails.jsonl");
  mkdirSync(join(dir, ".config"), { recursive: true });
  writeFileSync(join(dir, ".config", "entrosana-smtp.env"), "SMTP_HOST=127.0.0.1\nSMTP_PORT=9\nSMTP_USER=noreply@example.org\nSMTP_PASS=x\n");
  writeFileSync(stub, `import email, email.policy, json, os, runpy, smtplib
class Recorder(smtplib.SMTP):
    def __init__(self, *a, **k):
        self.helo_resp = self.ehlo_resp = b"test"; self.does_esmtp = True
        self.esmtp_features = {"smtputf8": "", "8bitmime": ""}; self.command_encoding = "ascii"
    def __enter__(self): return self
    def __exit__(self, *a): return False
    def ehlo_or_helo_if_needed(self): pass
    def starttls(self, *a, **k): return (220, b"ok")
    def login(self, *a, **k): return (235, b"ok")
    def sendmail(self, from_addr, to_addrs, msg, mail_options=(), rcpt_options=()):
        m = email.message_from_bytes(msg, policy=email.policy.default)
        with open(os.environ["MAIL_OUT"], "a", encoding="utf-8") as f:
            f.write(json.dumps({"to": to_addrs[0], "subject": str(m["Subject"]), "text": m.get_content().replace("\\r\\n", "\\n")}) + "\\n")
        return {}
smtplib.SMTP = Recorder
runpy.run_path(os.environ["REAL_MAIL"], run_name="__main__")
`);
  const port = await freePort(), base = `http://127.0.0.1:${port}`;
  const child = spawn(process.execPath, [join(HERE, "..", "server.mjs")], { stdio: "ignore", env: { ...process.env, HOME: dir, PORT: String(port), DB_PATH: join(dir, "hub.sqlite"), LOG: join(dir, "api.log"),
    MAIL_SEND: stub, MAIL_OUT: out, REAL_MAIL: join(HERE, "..", "..", "tools", "mail-send.py"), PYTHONDONTWRITEBYTECODE: "1", INBOX: "inbox@example.org" } });
  const down = async () => { child.kill(); await ended(child); };
  const settle = () => quiet(base, dir);   // kein Brief ist mehr unterwegs (vierte Runde; vorher eine feste Pause von 300 ms)
  const clean = () => rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  for (let i = 0; ; i++) {
    if (child.exitCode !== null) { clean(); throw new Error("server exited at start (" + child.exitCode + ")"); }
    try { await fetch(base + "/api/healthz"); break; } catch { if (i > 600) { await down(); clean(); throw new Error("server did not start"); } await new Promise(r => setTimeout(r, 50)); }
  }
  let ip = 0;
  const call = async (method, path, body) => {
    const h = { "CF-Connecting-IP": `203.0.113.${(++ip % 250) + 1}`, Authorization: "Bearer " + token }; if (body !== undefined) h["Content-Type"] = "application/json";
    const r = await fetch(base + path, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) });
    return { s: r.status, j: await r.json().catch(() => ({})) };
  };
  const mails = () => existsSync(out) ? readFileSync(out, "utf8").split("\n").filter(Boolean).map(l => JSON.parse(l)) : [];
  return { id, call, mails, down, settle, clean, db: () => open(join(dir, "hub.sqlite")).db };
}

test("name, titel und worte einer einladung: was zur schreibung gehört, wird gespeichert und verschickt, wie es getippt wurde", { skip: spawnSync("python3", ["--version"]).status !== 0 && "python3 fehlt" }, async () => {
  const s = await up();
  const words = Object.values(KEPT), all = words.join(" \u00b7 ");
  let stored;
  try {
   try {
    // Der Name im Profil, dann eine Einladung unter diesem Namen mit denselben Worten: Antwort, Betreff und Text.
    for (const [i, k] of words.entries()) {
      const p = await s.call("PATCH", "/api/me", { name: k });
      assert.equal(p.s, 200, shown(k) + " " + JSON.stringify(p.j)); assert.equal(p.j.name, k, "der Name wurde verändert: " + shown(k) + " → " + shown(String(p.j.name)));
      assert.equal((await s.call("GET", "/api/me")).j.name, k);
      const inv = await s.call("POST", "/api/me/invites", { email: `ziel${i}@example.org`, message: `${k}\n${ALI} ${k}` });
      assert.equal(inv.s, 200, shown(k) + " " + JSON.stringify(inv.j)); assert.equal(inv.j.item.message, `${k}\n${ALI} ${k}`);
    }
    // Der Titel eines Vorschlags, mit allen sieben auf einmal.
    const c = await s.call("POST", "/api/contributions", { email: "gastgeber@example.org", name: HEART, title: all, area: "social", summary: "What it does." });
    assert.equal(c.s, 202, JSON.stringify(c.j));
    // Was nicht zur Schreibung gehört, geht heraus wie bisher, und was dann eine Web-Adresse ist, wird abgewiesen.
    const latin = await s.call("PATCH", "/api/me", { name: Z + "An" + J + "na Mei" + Z + "er" + V + " " + J + ALI + Z });
    assert.equal(latin.s, 200); assert.equal(latin.j.name, "Anna Meier " + ALI);
    const refused = await s.call("POST", "/api/me/invites", { email: "ziel-x@example.org", message: "Schau auf evil" + Z + ".com/x" });
    assert.equal(refused.s, 400); assert.equal(refused.j.error, "the message must not contain a link or web address: «evil.com/x» looks like one");
    const mixed = await s.call("POST", "/api/me/invites", { email: "ziel-y@example.org", message: "An" + J + "na kommt" + Z + " auch, " + "\u{1f469}" + J + "a, a" + V + ", " + "\u0639" + Z + Z + "\u0631, a" + Z + "\u0639" });
    assert.equal(mixed.s, 200, JSON.stringify(mixed.j)); assert.equal(mixed.j.item.message, "Anna kommt auch, \u{1f469}a, a, \u0639\u0631, a\u0639");
    await s.settle();
   } finally { await s.down(); }
    const m = s.mails(), db = s.db();
    for (const [i, k] of words.entries()) {
      const letter = m.find(x => x.to === `ziel${i}@example.org`);
      assert.equal(letter.subject, `${k} invites you to the entrosana platform`, shown(k));
      assert.ok(letter.text.includes(`\n\n${k} invites you to the entrosana platform: `) && letter.text.includes(`Their words:\n${k}\n${ALI} ${k}\n`), shown(k) + ": " + shown(letter.text.slice(0, 200)));
      assert.equal(db.prepare("SELECT message FROM invites WHERE email = ?").get(`ziel${i}@example.org`).message, `${k}\n${ALI} ${k}`);
    }
    assert.equal(db.prepare("SELECT title FROM contributions").get().title, all);
    const notice = m.find(x => x.to === "inbox@example.org" && /waits for review/.test(x.subject));
    assert.ok(notice.subject.includes(`«${all}»`), shown(notice.subject));
    stored = [db.prepare("SELECT name FROM actors WHERE id = ?").get(s.id).name, ...db.prepare("SELECT message FROM invites").all().map(r => r.message), all];
    assert.equal(stored[0], "Anna Meier " + ALI);
    assert.equal(m.some(x => x.to === "ziel-x@example.org"), false);
    db.close();
    // Gespeichert ist, was geprüft wurde: visible() lässt jeden gespeicherten Wert stehen.
    for (const v of stored) assert.equal(visible(v), v, shown(v));
  } finally { s.clean(); }
});

// Zweiter Nachtrag (F3): ein Bindezeichen direkt hinter einem Vokaltilger bleibt, was auch folgt. Die ältere Schreibung
// eines Schlusslauts in Malayalam («ജോണ്‍», John) und Bengalisch endet so; bis dahin ging das Bindezeichen am Wortende
// heraus, und der Name zeigte einen sichtbaren Vokaltilger.
test("ein bindezeichen direkt hinter einem vokaltilger bleibt: name, titel und worte werden gespeichert und verschickt wie getippt, und eine adresse dahinter wird abgewiesen", { skip: spawnSync("python3", ["--version"]).status !== 0 && "python3 fehlt" }, async () => {
  const s = await up();
  const both = `${JOHN} ${SAT}`, title = `${both} (${SAT})`, hidden = "\u0d23\u0d4d" + J + "evil.com/x";      // ണ, Vokaltilger, Verbinder, dann lateinisch
  try {
   try {
    for (const [i, k] of [JOHN, SAT].entries()) {
      const p = await s.call("PATCH", "/api/me", { name: k });
      assert.equal(p.s, 200, shown(k) + " " + JSON.stringify(p.j)); assert.equal(p.j.name, k, "der Name wurde verändert: " + shown(k) + " → " + shown(String(p.j.name)));
      assert.equal((await s.call("GET", "/api/me")).j.name, k);
      const inv = await s.call("POST", "/api/me/invites", { email: `ziel${i}@example.org`, message: `${k}\n${both}, ${k}.` });
      assert.equal(inv.s, 200, shown(k) + " " + JSON.stringify(inv.j)); assert.equal(inv.j.item.message, `${k}\n${both}, ${k}.`);
    }
    const c = await s.call("POST", "/api/contributions", { email: "gastgeber@example.org", name: JOHN, title, area: "social", summary: "What it does." });
    assert.equal(c.s, 202, JSON.stringify(c.j));
    // Die Absage: Vokaltilger und Bindezeichen direkt vor lateinischem Text verbergen keine Adresse, weder in den Worten
    // einer Einladung noch in einem Namen. Das Stück wird genannt, wie es dasteht.
    const refused = await s.call("POST", "/api/me/invites", { email: "ziel-x@example.org", message: "Schau auf " + hidden });
    assert.equal(refused.s, 400); assert.equal(refused.j.error, `the message must not contain a link or web address: «${hidden}» looks like one`);
    const asName = await s.call("PATCH", "/api/me", { name: hidden });
    assert.equal(asName.s, 400); assert.equal(asName.j.error, `the name must not contain a link, a web address or an e-mail address: «${hidden}» looks like one`);
    // Hinter dem Vokaltilger einer Schrift, die nicht auf der Liste steht (Thai), und hinter einem anderen Zeichen am
    // Wortende (Devanagari-Vokalzeichen, persischer Buchstabe) geht das Bindezeichen heraus wie bisher.
    const gone = await s.call("PATCH", "/api/me", { name: "\u0e01\u0e3a" + J + " \u0915\u093e" + J + " " + ALI + Z });
    assert.equal(gone.s, 200, JSON.stringify(gone.j)); assert.equal(gone.j.name, "\u0e01\u0e3a \u0915\u093e " + ALI);
    await s.settle();
   } finally { await s.down(); }
    const m = s.mails(), db = s.db();
    for (const [i, k] of [JOHN, SAT].entries()) {
      const letter = m.find(x => x.to === `ziel${i}@example.org`);
      assert.equal(letter.subject, `${k} invites you to the entrosana platform`, shown(letter.subject));
      assert.ok(letter.text.includes(`\n\n${k} invites you to the entrosana platform: `) && letter.text.includes(`Their words:\n${k}\n${both}, ${k}.\n`), shown(k) + ": " + shown(letter.text.slice(0, 200)));
      assert.equal(db.prepare("SELECT message FROM invites WHERE email = ?").get(`ziel${i}@example.org`).message, `${k}\n${both}, ${k}.`);
    }
    assert.equal(db.prepare("SELECT title FROM contributions").get().title, title);
    assert.ok(m.find(x => x.to === "inbox@example.org" && /waits for review/.test(x.subject)).subject.includes(`«${title}»`));
    assert.equal(m.some(x => x.to === "ziel-x@example.org"), false);
    const stored = [db.prepare("SELECT name FROM actors WHERE id = ?").get(s.id).name, ...db.prepare("SELECT message FROM invites").all().map(r => r.message), title];
    db.close();
    for (const v of stored) assert.equal(visible(v), v, shown(v));
  } finally { s.clean(); }
});
