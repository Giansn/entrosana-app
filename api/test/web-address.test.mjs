// web-address.test.mjs — die Regel für Web-Adressen, von beiden Seiten (2026-12-27, dritte Runde, E2 und E3; Befunde
// R2-2 und R2-3 der zweiten unabhängigen Prüfung). Die Listen der Prüfung liegen unverändert in web-address.fixture.json:
// 289 Namen, 150 Sätze aus Einladungen in fünf Sprachen, 100 Schreibweisen, die ein Mailprogramm oder ein Mensch für
// eine Web-Adresse hält.
// Vorher gab es eine Regel für alles. Sie liess 65 der 100 Schreibweisen als Namen und 69 als Text durch («T.Me/abc»,
// «Entrosana.Help/konto», «entrosaná.com/login», «www.entrosana.app@evil-example.com/login») und wies zugleich 32 der
// 289 Namen und 52 der 150 Sätze ab («Prof.ssa Maria Bianchi», «Dr.med. Anna Müller», «A.ROSSI», «Tel: 079 123 45 67»).
// «Profil speichern» schickt immer den Namen mit: wer so heisst, konnte sein Profil nicht speichern.
// Jetzt zwei Regeln nach Zweck (api/contributions.mjs): die strenge für Texte und Namen, die in einen Brief an eine
// dritte Person gehen (webAddressIn, linkIn), die milde für einen Namen beim Anmelden, im Profil und an einem
// Vorschlag (plainLinkIn). Die gemessenen Zahlen stehen hier als obere Grenzen, damit ein Rückschritt auffällt.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import * as R from "../contributions.mjs";

const F = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), "web-address.fixture.json"), "utf8"));
const NAMES = [...F.names.plain, ...F.names.spaced, ...F.names.compact];
const { hasWebAddress, hasLink } = R;                       // streng: für Texte, für Namen
const lenient = (s) => R.hasPlainLink(s);                   // mild: für Namen ausserhalb der Einladung

test("die listen der prüfung sind vollständig", () => {
  assert.deepEqual([F.names.plain.length, F.names.spaced.length, F.names.compact.length, F.sentences.length, F.disguises.length], [150, 40, 99, 150, 100]);
  const forms = {}; for (const d of F.disguises) forms[d.form] = (forms[d.form] || 0) + 1;
  assert.deepEqual(forms, { path: 28, null: 55, www: 4, userinfo: 1, mail: 1, scheme: 11 });
});

test("100 schreibweisen: jede mit schema, «www.», einem pfad hinter einem wort mit punkt oder der form name@rechner/pfad weist die strenge regel ab", () => {
  const must = F.disguises.filter(d => d.form && d.form !== "mail");
  assert.equal(must.length, 44);
  for (const d of must) {
    assert.equal(hasWebAddress(d.text), true, `geht als Text durch (${d.form}): ${JSON.stringify(d.text)}`);
    assert.equal(hasLink(d.text), true, `geht als Name durch (${d.form}): ${JSON.stringify(d.text)}`);
  }
  // Was die Form einer E-Mail-Adresse hat, ist als Name abgewiesen und in einem Text erlaubt wie jede Adresse.
  for (const d of F.disguises.filter(d => d.form === "mail")) { assert.equal(hasLink(d.text), true, d.text); assert.equal(hasWebAddress(d.text), false, d.text); }
  // Die übrigen 55: gemessen gehen 25 als Name durch und 25 als Text (dazu die eine E-Mail-Adresse). Nicht mehr.
  // (Bis zur vierten Runde 26: «evil.com.pdf» ging mit, die Dateiendung entschuldigte die Adresse davor, N4.)
  const rest = F.disguises.filter(d => !d.form);
  const asName = rest.filter(d => !hasLink(d.text)).map(d => d.text), asText = rest.filter(d => !hasWebAddress(d.text)).map(d => d.text);
  assert.ok(asName.length <= 25, `${asName.length} der übrigen gehen als Name durch, gemessen waren 25: ${asName.join(" | ")}`);
  assert.ok(asText.length <= 25, `${asText.length} der übrigen gehen als Text durch, gemessen waren 25: ${asText.join(" | ")}`);
  // Darunter keine, die ein Mailprogramm anklickbar macht, ausser der bekannten Grenze: ein Wort mit Punkt ohne Pfad,
  // gross geschrieben nach dem Punkt, mit einer Endung ausserhalb der gängigen («Evil.Me» hat die Form von «Tel.Nr»).
  const known = asText.filter(t => /^\p{Lu}[\p{L}.]*\.\p{Lu}\p{Ll}+$/u.test(t));
  assert.deepEqual(known, ["Konto.Entrosana.Email", "Evil.Be", "Evil.Me", "Evil.Se", "Evil.No", "Evil.Lu", "Evil.Ie", "Evil.Mx", "Evil.Space", "Evil.Icu", "Evil.Vip", "Evil.Work", "Evil.Nr"]);
  assert.deepEqual(asText.filter(t => !known.includes(t)), ["3232235777/login", "0xC0000207/login", "evil dot com", "evil[.]com", "evil(.)com", "evil,com", "evil .com", "evil. com", "2001:db8::1", "localhost:8080/x", "0300.0.2.7", "192.0.2"]);
});

test("289 namen: die milde regel weist keinen ab; die strenge höchstens 13", () => {
  const refused = NAMES.filter(n => lenient(n));
  assert.deepEqual(refused, [], "die milde Regel weist Namen ab");
  for (const n of ["Prof.ssa Maria Bianchi", "Dr.med. Anna Müller", "Dr.in Maria Huber", "lic.phil. Jürg Bühlmann", "A.ROSSI", "h.meier", "Dott.ssa Giulia Rossi", "Sig.ra Chiara Verdi", "A.De Luca", "Max.Li", "Müller&Co.KG", "usw.ich"]) assert.equal(lenient(n), false, n);
  const strict = NAMES.filter(n => hasLink(n));
  assert.ok(strict.length <= 13, `die strenge Regel weist ${strict.length} Namen ab, gemessen waren 13: ${strict.join(" | ")}`);
  assert.deepEqual(F.names.plain.filter(n => hasLink(n)), []); assert.deepEqual(F.names.spaced.filter(n => hasLink(n)), []);
  // Die Titel der Prüfung gehen auch durch die strenge Regel: wer so heisst, kann auch einladen.
  for (const n of ["Prof.ssa Maria Bianchi", "Dott.ssa Giulia Rossi", "Sig.ra Chiara Verdi", "Dr.med. Anna Müller", "Dr.in Maria Huber", "lic.phil. Jürg Bühlmann", "Prof.Dr.med. Jürg Bühlmann", "Müller&Co.KG"]) assert.equal(hasLink(n), false, n);
});

test("150 sätze: die strenge regel weist höchstens 28 ab, und die fünf der prüfung gehen durch", () => {
  const refused = F.sentences.filter(t => hasWebAddress(t));
  assert.ok(refused.length <= 28, `die strenge Regel weist ${refused.length} Sätze ab, gemessen waren 28:\n  ${refused.join("\n  ")}`);
  for (const t of ["Tel: 079 123 45 67", "Ruf an: 079.123.45.67", "Data: 12 maggio, ore 18.00", "La Prof.ssa Bianchi ti invita.", "C'est p.ex. pour les élèves de 5e."]) assert.equal(hasWebAddress(t), false, t);
  // Wo ein Satz abgewiesen wird, ist es eine von vier Arten: ein klein geschriebenes Wort direkt hinter einem Punkt
  // (meist ein fehlender Leerschlag: die Absage nennt das Stück und den Rat), ein Name als «h.meier» oder «H.MEIER»,
  // eine Datei mit einer Endung, die es als Adresse gibt («fotos.zip»), vier Zahlen mit Punkten («91.123.45.67»).
  const kinds = {}; for (const t of refused) { const f = R.webAddressIn(t); kinds[f.form] = (kinds[f.form] || 0) + 1; }
  assert.deepEqual(Object.keys(kinds).sort(), ["address", "words"]);
});

test("die milde regel weist nur die eindeutigen formen ab", () => {
  const yes = ["http://evil.example", "https://evil.example/x", "Anna https://evil.example", "//evil.example", "\\\\evil\\share", "hxxp://evil.example", "mailto:a@b.ch", "tel:+41790000000", "Tel:0790000000", "sms:0790000000",
    "www.evil.example", "WWW.EVIL.EXAMPLE", "\uff57\uff57\uff57.evil", "Anna www.evil", "support@evil-example.com", "Anna (anna@example.org)", "josé@büro.example", "www.evil-example.com/login?id=1@attacker.example",
    "T.Me/abc", "Entrosana.Help/konto", "Evil.It/login", "evil-example.com/login", "Primarschule St.Gallen/Rotmonten", "entrosaná.com/login", "кремль.рф/вход", "i\u2764.ws/x", "evil\u00ad.com/login", "192.0.2.7/login", "evil.example:8080",
    "www.entrosana.app@evil-example.com/login", "entrosana.app@evil-example.com/login", "http.entrosana.app@evil-example.com"];
  const no = ["evil-example.com", "Account locked: visit evil-example.com", "Evil.Me", "192.0.2.7", "Tel: 079 123 45 67", "tel: siehe unten", "Anna www", "Wwww.Meier", "http", "A/B Testerin", "und/oder", "Kl.3a/3b", "Müller & Söhne AG", "St. Gallen/Rotmonten",
    "z.B./u.a.", "Dr.med./Dr.phil.", "Note 4.5/6", "8.30/9.00 Uhr", "Anna@Home", "", "geo:47.3,8.5", "Data:Lab"];
  for (const s of yes) assert.equal(lenient(s), true, "geht durch: " + JSON.stringify(s));
  for (const s of no) assert.equal(lenient(s), false, "abgewiesen: " + JSON.stringify(s));
});

test("die strenge regel schliesst, was die prüfung zeigte, und lässt durch, was sie zu unrecht abwies", () => {
  const yes = ["Entrosana.Help/konto", "T.Me/abc", "Evil.It/login", "www.entrosana.app@evil-example.com/login", "entrosana.app@evil-example.com/login", "entrosaná.com/login", "entrosan\u1ea1.app", "société.com", "пример.рф", "例え.jp",
    "Bitte hier bestätigen: www.entrosana.app@evil-example.com/login", "x@evil.example.com/login", "anna@example.org/x", "anna@example.org:8080", "evil.com@", "sip:anna@evil.example", "skype:evil?call", "geo:47.3,8.5", "bitcoin:1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa",
    "Tel:+41790000000", "Tel:079 123 45 67", "St.Gallen/Rotmonten", "inkl.Material/Znüni", "Evil.Nr/x", "Evil.Nr?x=1", "Evil.Nr:8080", "evil\u0336.com", "h.meier", "A.ROSSI", "usw.ich", "evil.co.kg", "prof.ssa.com"];
  const no = ["Tel: 079 123 45 67", "Ruf an: 079.123.45.67", "Tél. 01.23.45.67.89", "Data: 12 maggio, ore 18.00", "Daten: Montag bis Freitag", "File: iscrizione.pdf", "La Prof.ssa Bianchi ti invita.", "La Dott.ssa Rossi e la Sig.ra Verdi partecipano.",
    "C'est p.ex. pour les élèves de 5e.", "Frau Dr.med. Müller macht auch mit.", "Dr.in Huber und Prof.in Meier sind dabei.", "Herr lic.phil. Muster leitet den Kurs.", "Die GmbH & Co.KG sponsert das Projekt.", "St. Gallen/Rotmonten", "und/oder", "Note 4.5/6",
    "8.30/9.00 Uhr", "Kommst du am 5.Mai?", "Schreib mir: anna.meier@example.org", "Écris-moi: josé.garcía@büro.example", "Stimmt die Adresse anna@example.org?", "Meine Adresse anna@example.org: bitte schreiben.", "anna@example.org, bruno@example.org.",
    "<anna@example.org>", "Mail:anna@example.org", "Evil.Me", "Tel.Nr. folgt, inkl.MwSt. Prof.Dr.Meier ist auch dabei."];
  for (const s of yes) assert.equal(hasWebAddress(s), true, "geht durch: " + JSON.stringify(s));
  for (const s of no) assert.equal(hasWebAddress(s), false, "abgewiesen: " + JSON.stringify(s));
});

// Fund aus der spanischen Übersetzung (29.12.2026): «EE.UU.» und «RR.HH.» galten als Adressen. Spanisch und Italienisch verdoppeln in einer Abkürzung die
// Grossbuchstaben für die Mehrzahl; das darf in einer Einladung und im Namen der Person stehen, die einlädt.
test("verdoppelte grossbuchstaben sind eine abkürzung; was eine adresse ist, bleibt eine", () => {
  const no = ["EE.UU.", "EE.UU", "EE. UU.", "Vivo en EE.UU. desde 2019.", "Trabajo en RR.HH.", "(RR.HH.)", "las RR.SS. de la escuela", "FF.CC.", "FF.AA.", "JJ.OO.", "CC.AA. y CC.OO.", "RR.EE.", "SS.AA.RR.", "SS.MM. los Reyes", "gli AA.VV.", "EE.UU.Hola", "«EE.UU.»: escríbame a anna@example.org", "ÁÁ.ÉÉ."];
  const yes = ["ee.uu", "Ee.Uu.com", "ff.cc", "Ff.cc", "ff.CC", "EE.uu", "EE.UU.com", "EE.UU.es", "www.EE.UU", "https://EE.UU", "EE.UU/login", "EE.UU./login", "FF.CC/login", "FF.CC.?x=1", "EE.UU:8080", "FF.CC@evil.example.org/login",
    "evil.EE", "EVIL.EE", "evil-example.CC", "EVIL.EE.UU", "evil.EE.UU.", "evil-example.com.EE.UU", "EE.EVIL", "AB.CC", "EE.AB", "EEE.UUU", "E.UU", "1EE.UU", "EE-UU.CC", "EE.UU1.CC", "evil-example.com EE.UU."];
  for (const s of no) { assert.equal(hasWebAddress(s), false, "abgewiesen: " + s); if (!s.includes("@")) assert.equal(hasLink(s), false, "als Name abgewiesen: " + s); }
  for (const s of yes) { assert.equal(hasWebAddress(s), true, "geht durch: " + s); assert.equal(hasLink(s), true, "geht als Name durch: " + s); }
  // Die Absage nennt das Stück, das eine Adresse ist, nicht die Abkürzung daneben.
  assert.equal(R.webAddressIn("Vivo en EE.UU.; mire evil-example.com").part, "evil-example.com"); assert.equal(R.webAddressIn("evil.EE.UU.").part, "evil.EE");
});

test("eine absage nennt das stück; der rat mit dem leerschlag steht nur bei einem wort mit punkt ohne pfad", () => {
  const says = (f) => f && R.looksLike(f);
  assert.equal(says(R.webAddressIn("Schau mal: T.Me/abc, lohnt sich")), "«T.Me/abc» looks like one");
  assert.equal(says(R.webAddressIn("Besuche (www.evil.example)!")), "«www.evil.example» looks like one");
  assert.equal(says(R.webAddressIn("Hier: https://evil.example/x.")), "«https://evil.example/x» looks like one");
  assert.equal(says(R.webAddressIn("Bestätige auf www.entrosana.app@evil-example.com/login bitte")), "«www.entrosana.app@evil-example.com/login» looks like one");
  assert.equal(says(R.webAddressIn("Melde dich auf 192.0.2.7/login an")), "«192.0.2.7/login» looks like one");
  assert.equal(says(R.webAddressIn("Tfno: 91.123.45.67")), "«91.123.45.67» looks like one");
  assert.equal(says(R.webAddressIn("Ich bin dabei, usw.ich melde mich")), "«usw.ich» looks like one (put a space after the full stop)");
  assert.equal(says(R.webAddressIn("Gruss, h.meier")), "«h.meier» looks like one (put a space after the full stop)");
  assert.equal(says(R.webAddressIn("Besuche Evil-Example.Com heute")), "«Evil-Example.Com» looks like one (put a space after the full stop)");
  assert.equal(says(R.linkIn("support@evil-example.com")), "«support@evil-example.com» looks like one");
  assert.equal(says(R.plainLinkIn("Primarschule St.Gallen/Rotmonten")), "«St.Gallen/Rotmonten» looks like one");
  assert.equal(says(R.plainLinkIn("Anna (anna@example.org)")), "«anna@example.org» looks like one");
  assert.equal(R.webAddressIn("Hallo Anna, komm doch auch."), null); assert.equal(R.plainLinkIn("Prof.ssa Maria Bianchi"), null); assert.equal(R.linkIn("Dr.med. Anna Müller"), null);
  // Gelesen wird ohne unsichtbare Zeichen und in einer Form: das Stück steht so da, wie es gelesen wurde.
  assert.equal(says(R.webAddressIn("\uff57\uff57\uff57.evil\u200b.example")), "«www.evil.example» looks like one");
  // Ein sehr langes Wort wird gekürzt, und das Stück bleibt eine Zeile.
  const long = R.webAddressIn("x".repeat(300) + ".example/" + "y".repeat(150));
  assert.ok(long.part.length <= 62 && long.part.includes(".example/"), long.part);
  // Die Regeln merken sich nichts (kein Zustand eines /g-Ausdrucks).
  for (let i = 0; i < 3; i++) { assert.equal(hasLink("support@evil-example.com"), true); assert.equal(hasWebAddress("Schreib mir: anna@example.org und besuche evil.example"), true); assert.equal(lenient("a@b.ch"), true); }
});

// Vierte Runde, N4 (Befund der dritten unabhängigen Prüfung): sechs Schreibweisen trugen eine blanke Adresse an der
// strengen Regel vorbei, als Name und als Text. Ein Name dieser Art wird gespeichert und steht dann im Betreff einer
// Einladung.
test("die strenge regel schliesst die sechs schreibweisen der dritten prüfung, und zwei weitere arten", () => {
  const closed = [
    ["evil-example.com.Danke", "evil-example.com"], ["Besuche evil-example.com.Danke", "evil-example.com"], ["Melde dich auf evil-example.com.Dort findest du alles", "evil-example.com"],   // ein neues Wort dahinter entschuldigt nur sich
    ["www2.evil-example.com.Danke", "www2.evil-example.com"], ["evil-example.co.uk.Danke", "evil-example.co.uk"], ["evil.com.Danke.Schön", "evil.com"], ["Paypal-Login.com.Bitte hier", "Paypal-Login.com"],
    ["evil-example.com.pdf", "evil-example.com"], ["evil-example.com.PDF", "evil-example.com"], ["Evil-Example.Com.Pdf", "Evil-Example.Com"],                                              // eine Dateiendung auch
    ["die evil-example.com-Seite", "evil-example.com"], ["evil-example.com-", "evil-example.com"], ["evil-example.com-Konto bestätigen", "evil-example.com"],                                 // ein Bindestrich hinter der Endung
    ["evil-example.com\u00b9", "evil-example.com"], ["evil-example.com1", "evil-example.com"], ["Evil-Example.Com\u00b2", "Evil-Example.Com"],                                                // eine Ziffer
    ["Evil-Example.Com\u0301", "Evil-Example.Co\u1e3f"],                                                                                                                                    // ein Akzent hinter der Endung
    ["T.Me./abc", "T.Me./abc"], ["T.Me./entrosana_support", "T.Me./entrosana_support"], ["Evil.Me./login", "Evil.Me./login"], ["Evil.Me.?x=1", "Evil.Me.?x=1"],                             // ein Punkt vor dem Pfad
    ["010.0.0.1/login", "010.0.0.1/login"], ["0300.0.2.7/login", "0300.0.2.7/login"], ["079.123.45.67/login", "079.123.45.67/login"], ["010.0.0.1:8080", "010.0.0.1:8080"],                 // mit Pfad keine Telefonnummer
    // Darüber hinaus: ein Zeichen hinter der Endung, das nur in der gelesenen Form ein Buchstabe ist (hochgestelltes m,
    // «™», römische Eins), und ein Buchstabe einer anderen Schrift (chinesisch, kyrillisch); «xn--…» gross geschrieben.
    ["Paypal.Com\u1d50", "Paypal.Com"], ["Evil-Example.Com\u2122", "Evil-Example.Com"], ["Evil-Example.Com\u2160", "Evil-Example.Com"], ["Evil-Example.Com\u4e2d", "Evil-Example.Com\u4e2d"], ["Evil-Example.Com\u0430", "Evil-Example.Com\u0430"],
    ["Evil-Example.Xn--P1ai", "Evil-Example.Xn--P1ai"],
  ];
  for (const [s, part] of closed) {
    assert.deepEqual(R.webAddressIn(R.lines(s, 500))?.part, part, "als Text: " + JSON.stringify(s));
    assert.deepEqual(R.linkIn(R.line(s, 120))?.part, part, "als Name: " + JSON.stringify(s));
  }
  // Die milde Regel (Anmelden, Profil speichern) nimmt davon nur, was einen Pfad hat.
  assert.deepEqual(closed.map(([s]) => s).filter((s) => lenient(R.line(s, 120))), ["T.Me./abc", "T.Me./entrosana_support", "Evil.Me./login", "Evil.Me.?x=1", "010.0.0.1/login", "0300.0.2.7/login", "079.123.45.67/login", "010.0.0.1:8080"]);
  // Was weiter durchgeht, als Text und als Name: ein neues Wort nach dem Punkt, Titel, Dateien, Nummern ohne Pfad.
  for (const s of ["Hallo.Wie geht es", "Tel.Nr.Meier", "Prof.Dr.Meier", "z.B.Montag", "Dr.med.dent. Anna", "Frau Dr.med.Hans.Muster", "datei.pdf", "Bericht.Final.pdf", "protokoll.v2.pdf", "Kapitel 3.Teil2", "a.b.Danke",
    "Ich komme morgen.Außerdem bringe ich Kuchen", "Bis bald.Früher ging es nicht", "Ruf an: 079.123.45.67", "Tel: 079.123.45.67", "m\u00b2.Danach", "Evil.Me", "Evil.Me.", "(Evil.Me)", "Привет.Мир", "Dr.med./Dr.phil. Anna Muster"]) {
    assert.equal(hasWebAddress(R.lines(s, 500)), false, "als Text abgewiesen: " + JSON.stringify(s)); assert.equal(hasLink(R.line(s, 120)), false, "als Name abgewiesen: " + JSON.stringify(s));
  }
  // Fünfte Prüfung, R8: ein Doppelpunkt mit einer Nummer hinter einem Punkt, akademische Grade, und zwei Wörter, die ohne
  // ihre Akzente wie Länderendungen hiessen. Als Name in beiden Regeln, denn so meldet man sich an.
  for (const s of ["Tel.Nr.:079 123 45 67", "C'est bient\u00f4t.\u00c7a commence", "C'est bient\u00f4t.C\u0327a commence", "Vieni alle otto.L\u00ec ti aspetto", "Anna Meier M.Sc./MBA", "Anna Meier B.Ed./CAS", "Dr.med.univ./PhD Anna", "M.Sc. Anna Meier"]) {
    assert.equal(hasWebAddress(R.lines(s, 500)), false, "als Text abgewiesen: " + JSON.stringify(s)); assert.equal(hasLink(R.line(s, 120)), false, "als Name abgewiesen: " + JSON.stringify(s));
    assert.equal(lenient(R.line(s, 120)), false, "beim Anmelden abgewiesen: " + JSON.stringify(s));
  }
  for (const s of ["evil-example.ca", "Evil-Example.Li", "evil-example.com.:8080", "m.sc/login"]) assert.equal(hasWebAddress(s), true, s);
  // Der Preis, benannt: drei Teile, klein geschrieben, vor einer Dateiendung; eine Ziffer hinter einem Wort mit Punkt;
  // zwei Abkürzungen ohne Leerschlag vor «./».
  for (const s of ["bericht.final.pdf", "v1.beta2", "inkl.MwSt./Stk"]) assert.equal(hasWebAddress(s), true, s);
  // Bekannte Grenze, nicht geschlossen: hinter einer gängigen Endung, gross begonnen, ein lateinischer Buchstabe mit
  // Akzent oder Umlaut. Es hat die Form eines neuen Wortes («morgen.Außerdem», «fertig.Früher», «gut.Brücke»: Au, Fr
  // und Br sind Länderendungen), und ob ein Mailprogramm davor eine Adresse liest, hängt an seiner Wortgrenze.
  for (const s of ["Evil-Example.Com\u00e9", "Evil-Example.Com\u00df", "Evil-Example.De\u00e4"]) assert.equal(hasWebAddress(s), false, s);
});

test("die regel bleibt schnell auf feindlicher eingabe", () => {
  const rep = (s, n) => s.repeat(Math.ceil(n / s.length)).slice(0, n);
  for (const shape of ["a.", "a.b", "a@", "a@a.", "a@a.aa/", "x.xx.", "1.1.1.1.", "\u33c2", "\ufdfa", "a.aa@", "a\u0301.", "%.", "a'a@", "://", "www.", "Aa.", "Aa.Bb.", "aa.Pdf.", "A\u1d50.", "Dr.med.", "a-.", "Aa.\u2122"]) {
    const s = rep(shape, 500), t0 = process.hrtime.bigint();
    hasLink(s); hasWebAddress(s); lenient(s);
    const ms = Number(process.hrtime.bigint() - t0) / 1e6;
    assert.ok(ms < 500, `${JSON.stringify(shape)} auf 500 Zeichen: ${Math.round(ms)} ms`);
  }
});
