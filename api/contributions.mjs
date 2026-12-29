// contributions.mjs — Prüfung der Eingabe und die Zustandsmaschine. Reine
// Funktionen, damit die Tests sie ohne Netz und ohne Datenbank treffen.
import { createHash } from "node:crypto";
const sha = s => createHash("sha256").update(s).digest("hex");

export const AREAS = ["social", "nature-based", "technical", "other"];
export const OPEN = ["received", "confirmed", "reviewing"];
// Eine Adresse ist EIN Postfach (2026-12-27, Audit Fund 5): kein Leerraum und keines der Zeichen , ; : < > " ( ) [ ] \\.
// Mit ihnen liest ein Mailprogramm aus einer Zeichenfolge mehrere Empfänger oder einen anderen («a,opfer@x.ch»,
// «a(x)@x.ch», «a:opfer@x.ch»), während Konto und Stundengrenze an der ganzen Zeichenfolge hängen. Dieselbe Regel
// steht in tools/mail-send.py; api/test/mail-limits.test.mjs prüft beide mit denselben Beispielen.
// Zweite Runde (C3): auch kein «=?» (so beginnt ein kodiertes Wort nach RFC 2047: «=?utf-8?q?victim?=@example.org»
// bestand die Regel, Python entschlüsselte es und stellte an victim@example.org zu) und keine Steuer- oder
// unsichtbaren Zeichen (Nullbreite, Richtungswechsel, BOM): alles Schreibweisen, unter denen ein Postfach an der
// Stundengrenze je Adresse vorbei mehrfach zählt.
// Dritte Runde (2026-12-27, E7): kein unsichtbares Zeichen und kein Richtungszeichen, nirgends in der Adresse, und nach
// dem «@» nur Buchstaben, Ziffern, Bindestriche und Punkte. Die Regel liess noch 74 unsichtbare Zeichen durch (weiches
// Trennzeichen, Variantenwähler, Richtungs-Isolate …) und im Teil nach dem «@» auch «/ ? # %».
// INVISIBLE: die Zeichen, die kein Programm anzeigt (Unicode «Default_Ignorable_Code_Point», dazu die Anmerkungszeichen
// U+FFF9 bis U+FFFB und das leere Braille-Zeichen), ausgeschrieben statt über eine Eigenschaft: tools/mail-send.py
// führt dieselbe Liste (Python kennt die Eigenschaft nicht), und beide Regeln müssen dasselbe sagen.
export const INVISIBLE = "\\u00ad\\u034f\\u061c\\u115f\\u1160\\u17b4\\u17b5\\u180b-\\u180f\\u200b-\\u200f\\u202a-\\u202e\\u2060-\\u206f\\u2800\\u3164\\ufe00-\\ufe0f\\ufeff\\uffa0\\ufff0-\\ufffb\\u{1bca0}-\\u{1bca3}\\u{1d173}-\\u{1d17a}\\u{e0000}-\\u{e0fff}";
// Die Liste gilt für die ganze Adresse (der Vorausblick am Anfang): einige der unsichtbaren Zeichen sind dem Unicode
// nach Buchstaben (die Hangul-Füllzeichen) und kämen sonst nach dem «@» durch.
export const EMAIL = new RegExp(`^(?!.*=\\?)(?![^]*[${INVISIBLE}])[^@\\s,;:<>"()\\[\\]\\\\\\u0000-\\u001f\\u007f-\\u009f]{1,64}@[\\p{L}\\p{N}.-]{1,189}\\.[A-Za-z]{2,}$`, "u");
// Die öffentliche Adresse eines Profils (zweite Durchsicht, S3): nur die Adresse selbst. Nach einem «?» stünden in einem Verweis
// «mailto:» Kopie, Betreff und Text, und der Knopf «Contact contributor» füllte damit den Brief eines Besuchers aus. Sonst wie
// EMAIL, aber mit jeder Endung («.рф», «.xn--p1ai»): hier kommt kein Brief von uns an.
export const PUBLIC_MAIL = new RegExp(`^(?![^]*[${INVISIBLE}])[^@\\s?,;:<>"()\\[\\]\\\\\\u0000-\\u001f\\u007f-\\u009f]{1,64}@[\\p{L}\\p{M}\\p{N}-]+(?:\\.[\\p{L}\\p{M}\\p{N}-]+)+$`, "u");
export const LIMITS = { name: 120, title: [3, 160], summary: [1, 4000], trail: 12000, files: 10, label: 120, url: 500, reason: 2000 };

const str = (v, max) => (typeof v === "string" ? v : "").trim().slice(0, max + 1);
// Eine Zeile: Steuerzeichen und jeder Leerraum werden ein Leerschlag (2026-12-27, zweite Runde, C10). Für alles, was in
// einem Brief im Betreff oder in einer Zeile steht (Namen, Titel). Vorher wurde nur Leerraum zusammengezogen: «\u001c»
// in einem Namen oder «\r» in einem Titel blieb stehen, und der Brief an das Team scheiterte an «Header values may not
// contain linefeed» (Python liest diese Zeichen als Zeilenende).
// Dritte Runde (E10): vorher gehen die unsichtbaren Zeichen und die Richtungszeichen heraus (visible). Die Regel für
// Web-Adressen las Namen und Worte schon ohne sie, gespeichert und verschickt wurden sie aber mit ihnen: jetzt ist
// gespeichert, was geprüft wurde. Ein Helfer für alles: Namen und Titel (line), die Worte einer Einladung (lines).
// Nachtrag (F1): drei dieser Zeichen bleiben stehen, wo sie zur Schreibung gehören. Ein Name, den jemand in der eigenen
// Schrift richtig schreibt, wird von uns nicht verändert («علی‌رضا», «ශ්‍රී», «👩‍🏫» verloren seit E10 ihr Bindezeichen).
//   a) U+200C und U+200D zwischen zwei Buchstaben oder Zeichen (\p{L}, \p{M}) derselben Schrift, wenn es eine der
//      Schriften aus JOINER_SCRIPTS ist: dort tragen die Bindezeichen Rechtschreibung. «Derselben Schrift» nach
//      Script_Extensions, damit Zeichen wie die arabischen Vokalzeichen mitzählen; mindestens einer der beiden Nachbarn
//      muss der Schrift selbst gehören (Script), denn allgemeine Zeichen wie das Trema (U+0308) führen Syrisch in
//      ihrer Liste und stehen auch auf lateinischen Buchstaben.
//   b) U+200D in einer Emoji-Folge: zwischen zwei Bildzeichen (Extended_Pictographic); hinter dem linken dürfen
//      U+FE0F und ein Hautton (U+1F3FB bis U+1F3FF) stehen.
//   c) U+FE0F direkt hinter einem Bildzeichen.
//   d) U+200C und U+200D direkt hinter dem Vokaltilger (Virama) einer dieser Schriften, was auch folgt: ein Buchstabe,
//      ein Leerschlag, ein Satzzeichen, das Ende (zweiter Nachtrag, F3). So endet die ältere, noch verbreitete
//      Schreibung eines Schlusslauts in Malayalam («ജോണ്‍», John) und Bengalisch; unter a) ging das Bindezeichen dort
//      verloren, und der Name zeigte einen sichtbaren Vokaltilger. Es ist die Regel der IDNA für diese beiden Zeichen
//      (CONTEXTJ: erlaubt hinter einem Virama). Nur die Vokaltilger aus VIRAMAS, kein anderes Zeichen.
// Alles andere aus INVISIBLE geht heraus wie bisher: ein Bindezeichen neben einem lateinischen, griechischen oder
// kyrillischen Buchstaben, neben einer Ziffer, einem Leerschlag oder Satzzeichen, am Anfang oder Ende, zwischen zwei
// Schriften, neben einem zweiten Bindezeichen (jeweils ausser direkt hinter einem Vokaltilger); U+FE0F hinter einem
// Buchstaben; alle Richtungszeichen und Füllzeichen.
// Tastenzeichen («1» mit U+FE0F und U+20E3) und Flaggen aus Kennzeichen-Folgen (U+E0000 ff.) bleiben nicht erhalten.
// Geurteilt wird, wenn alles Übrige fort ist, und über alle drei zugleich: was visible() ergibt, lässt es stehen.
// Die Regel für E-Mail-Adressen (EMAIL oben, is_address() im Mailskript) nimmt weiterhin keines dieser Zeichen.
const JOINER_SCRIPTS = "Arab Syrc Mong Nkoo Deva Beng Guru Gujr Orya Taml Telu Knda Mlym Sinh Mymr Khmr Tibt".split(" ");
// Vokaltilger (Unicode: Kombinationsklasse 9) dieser Schriften: Devanagari 094D, Bengalisch 09CD, Gurmukhi 0A4D, Gujarati 0ACD, Oriya 0B4D, Tamil 0BCD, Telugu 0C4D, Kannada 0CCD, Malayalam 0D3B 0D3C 0D4D, Singhalesisch 0DCA, Tibetisch 0F84, Birmanisch 1039 103A, Khmer 17D2.
const VIRAMAS = "\\u094d\\u09cd\\u0a4d\\u0acd\\u0b4d\\u0bcd\\u0c4d\\u0ccd\\u0d3b\\u0d3c\\u0d4d\\u0dca\\u0f84\\u1039\\u103a\\u17d2";
const STAYS = (() => {
  const own = (s) => `(?=[\\p{L}\\p{M}])\\p{sc=${s}}`, any = (s) => `(?=[\\p{L}\\p{M}])\\p{scx=${s}}`;   // ein Buchstabe oder Zeichen der Schrift selbst; eines, das zu ihr gehört
  return new RegExp([
    ...JOINER_SCRIPTS.flatMap((s) => [`(?<=${own(s)})[\\u200c\\u200d](?=${any(s)})`, `(?<=${any(s)})[\\u200c\\u200d](?=${own(s)})`]),
    `(?<=[${VIRAMAS}])[\\u200c\\u200d]`,
    "(?<=\\p{Extended_Pictographic}(?:\\ufe0f|[\\u{1f3fb}-\\u{1f3ff}]){0,2})\\u200d(?=\\p{Extended_Pictographic})",
    "(?<=\\p{Extended_Pictographic})\\ufe0f",
  ].join("|"), "uy");
})();
const stays = (t, i) => { STAYS.lastIndex = i; return STAYS.test(t); };
const HIDDEN = new RegExp(`[${INVISIBLE}]`, "gu");
export const visible = (v) => String(v == null ? "" : v)
  .replace(HIDDEN, (c) => (c === "\u200c" || c === "\u200d" || c === "\ufe0f" ? c : ""))
  .replace(/[\u200c\u200d\ufe0f]/g, (c, i, t) => (stays(t, i) ? c : ""));
// Ein Schnitt an der Längengrenze kann ein Bindezeichen ans Ende bringen oder ein Zeichen aus zwei Hälften teilen: dann
// geht die halbe Hälfte heraus und visible() urteilt noch einmal. Gespeichert ist immer ein Ergebnis von visible().
const whole = (s) => s.replace(/[\ud800-\udbff]$/, "");
const cut = (s, max) => (s.length > max ? visible(whole(s.slice(0, max))) : s);
// Gelesen wird von einem Wert höchstens das Achtfache seiner Grenze und 256 Zeichen: mehr wurde schon immer
// weggeschnitten, und das Urteil über die Bindezeichen kostet je Zeichen mehr als das blosse Entfernen. So bleibt die
// Arbeit an einem Rumpf von 256 KB kleiner, als sie vor diesem Nachtrag war.
const head = (v, max) => whole(String(v == null ? "" : v).slice(0, 8 * max + 256));
// Ein lateinischer Buchstabe mit angehängtem Zeichen wird zu einem Buchstaben (sechste Prüfung, F9): aus «Evil-Example.Li» und einem Akzent
// dahinter machte ein Mailprogramm sonst einen Link. Andere Schriften bleiben, wie sie getippt sind.
const composed = (s) => s.replace(/\p{Script=Latin}\p{M}+/gu, (x) => x.normalize("NFC"));
export const line = (v, max) => cut(composed(visible(head(v, max))).replace(/[\u0000-\u001f\u007f-\u009f]+/g, " ").replace(/\s+/g, " ").trim(), max);
// Mehrere Zeilen (die Worte einer Einladung): dasselbe, aber die Zeilenumbrüche bleiben, einheitlich als «\n»; höchstens
// eine Leerzeile hintereinander, kein Leerraum an den Zeilenenden.
export const lines = (v, max) => cut(composed(visible(head(v, max))).replace(/\r\n?|[\u0085\u2028\u2029]/g, "\n").replace(/[\u0000-\u0009\u000b-\u001f\u007f-\u009f]+/g, " ")
  .replace(/[^\S\n]+/g, " ").replace(/ ?\n ?/g, "\n").replace(/\n{3,}/g, "\n\n").trim(), max);
// Web-Adressen in Namen und in den Worten einer Einladung (2026-12-27, Audit Fund 6; zweite Runde, C4; dritte Runde,
// E2 und E3, nach dem Vorschlag der zweiten unabhängigen Prüfung). Grundsatz seit der dritten Runde: abgewiesen wird
// nur, was ein Mailprogramm von selbst anklickbar macht, und nur dort, wo der Text ins Postfach einer dritten Person
// geht. Darum zwei Regeln:
//   STRENG (webAddressIn für Texte, linkIn für Namen): für die Worte einer Einladung und für den Namen der einladenden
//     Person im Augenblick der Einladung; beides steht in einem Brief an eine Adresse, die ihn nicht bestellt hat, der
//     Name sogar im Betreff.
//   MILD (plainLinkIn): für einen Namen beim Anmelden, beim Speichern des Profils und an einem Vorschlag. Sie weist nur
//     die eindeutigen Formen ab: ein Schema («https://», «//rechner», «mailto:», «tel:» mit einer Nummer direkt
//     dahinter), «www.», eine E-Mail-Adresse (damit auch «name@rechner/pfad»), und ein Wort mit Punkt und einem Pfad
//     dahinter («T.Me/abc»). Ein Titel hält niemanden vom Speichern ab: «Prof.ssa Maria Bianchi», «Dr.med. Anna
//     Müller», «A.ROSSI», «h.meier» gehen durch.
// Beide lesen den Text, wie ein Mailprogramm ihn läse: Zeichen in einer Form (NFKC: «ｗｗｗ», «．»), ohne unsichtbare
// Zeichen, der ideographische Punkt als Punkt. Beide geben zurück, was wie eine Adresse aussieht ({ part, form }),
// damit die Absage das Stück nennen kann, oder null.
// Die strenge Regel, über die eindeutigen Formen hinaus:
//   - «www.» und Schemata werden gesucht, bevor E-Mail-Adressen herausgenommen werden («www.entrosana.app@
//     evil-example.com/login»); eine E-Mail-Adresse mit einem Pfad, einer Frage oder einem Port dahinter ist keine;
//   - ein Schema ohne «//» zählt nur mit etwas direkt hinter dem Doppelpunkt («Tel: 079 …», «Data: 12 maggio» gehen durch);
//   - ein Wort mit Punkt und einem Pfad, einer Frage oder einem Port dahinter zählt mit jeder Endung («Entrosana.Help/
//     konto», «Evil.It/login»). Der Preis: «St.Gallen/Rotmonten» wird abgewiesen, «St. Gallen/Rotmonten» nicht;
//   - ein Wort mit Punkt ohne Pfad («rechner.endung»): die Teile dürfen aus beliebigen Buchstaben und Ziffern bestehen
//     («entrosaná.com», «пример.рф»); ein grosser Anfangsbuchstabe nach dem Punkt ist ein neues Wort («Tel.Nr.»,
//     «Hallo.Wie», «Prof.Dr.Meier»), ausser die Endung ist eine der gängigen («Evil-Example.Com»); Dateiendungen
//     («datei.pdf») zählen nicht, Titel und stehende Abkürzungen ohne Leerschlag auch nicht («Prof.ssa», «Dr.med.», «p.ex.»);
//   - eine IPv4-Adresse, ausser sie beginnt mit «0» und einer zweiten Ziffer (eine Telefonnummer: «079.123.45.67»),
//     und eine IPv6-Adresse in Klammern.
// Seit der vierten Runde (N4, sechs Schreibweisen aus der dritten unabhängigen Prüfung), alles in der strengen Regel:
//   - was einen letzten Teil entschuldigt (ein neues Wort, eine Dateiendung), entschuldigt nur ihn: was davor steht,
//     wird wieder beurteilt («evil-example.com.Danke», «evil-example.com.pdf»);
//   - hinter der Endung zählen ein Bindestrich und eine Ziffer nicht mehr zum Wort («die evil-example.com-Seite»);
//   - die Endung wird ohne ihre Akzente verglichen; wechselt im letzten Teil die Schrift, zählt sein lateinischer Anfang;
//     ein Zeichen, das nur in der gelesenen Form ein Buchstabe ist (hochgestellt, «™»), ist eine Grenze (asTyped);
//   - ein Punkt zwischen Endung und Pfad ändert nichts («T.Me./abc»; auch in der milden Regel), und mit einem Pfad ist
//     auch «010.0.0.1/login» keine Telefonnummer (auch in der milden).
// Bekannte Grenzen: «Evil.Me» ohne Pfad (grosser Anfangsbuchstabe, Endung nicht unter den gängigen) geht durch. Es hat
// dieselbe Form wie «Tel.Nr» und «Hallo.Es»: jedes Wort aus zwei Buchstaben kann eine Länderendung sein. Ebenso eine
// gängige Endung, gross begonnen, mit einem lateinischen Buchstaben mit Akzent oder Umlaut direkt dahinter
// («Evil-Example.Comé»): es hat die Form von «morgen.Außerdem» und «fertig.Früher» (Au und Fr sind Länderendungen).
const asRead = (s) => visible(String(s == null ? "" : s).normalize("NFKC")).replace(/[\u3002\uff61]/g, ".");
// Eine zweite Lesart für das Wort mit Punkt (vierte Runde, N4): der Text, wie er getippt und gespeichert ist. Ein Zeichen,
// das NFKC in etwas anderes verwandelt (ein hochgestellter Buchstabe, «™», eine römische Zahl als ein Zeichen), zählt
// darin als Grenze, nicht als Buchstabe. In der ersten Lesart wird «Paypal.Com» mit einem hochgestellten m dahinter zu
// «Paypal.Comm», einem neuen Wort; ein Mailprogramm sieht aber «Paypal.Com» und dahinter ein Zeichen.
const asTyped = (s) => visible(String(s == null ? "" : s).normalize("NFC")).replace(/[\u3002\uff61]/g, ".").replace(/[^\u0000-\u007f]/gu, (c) => (c.normalize("NFKC") === c ? c : "\u2764"));
// Ein Bindezeichen (U+200C, U+200D), das visible() stehen lässt, steht zwischen zwei Buchstaben derselben Schrift
// (Nachtrag F1): für die Regel gehört es zum Wort wie ein Buchstabe, damit an ihm kein Wort entzweibricht und nichts
// durchgeht, was ohne das Zeichen abgewiesen wird («نمونه.ا<U+200C>یران» bleibt ein Wort mit Punkt). Darum steht
// «\u200c\u200d» unten in den Mengen der Wortzeichen. Eine Ausnahme: im Teil hinter dem «@» einer Adresse, die in einem
// Text stehen bleiben darf, nicht. Ein Mailprogramm, das am Bindezeichen trennt, läse dahinter eine Web-Adresse; eine
// solche Adresse gilt im Text nicht als E-Mail-Adresse und wird als Wort mit Punkt beurteilt.
// Eine E-Mail-Adresse, die für sich steht: nichts von einer Adresse davor; dahinter kein weiterer Teil, kein Pfad,
// keine Frage, kein Port (sonst ist es die Form «name@rechner/pfad», und die ist eine Web-Adresse).
const MAILBOX = /(?<![\p{L}\p{M}\p{N}\u200c\u200d._%+'@\/-])[\p{L}\p{M}\p{N}\u200c\u200d._%+'-]+@[\p{L}\p{M}\p{N}-]+(?:\.[\p{L}\p{M}\p{N}-]+)*\.\p{L}{2,}(?![\p{L}\p{M}\p{N}\u200c\u200d@-]|\.[\p{L}\p{N}]|\/|[?#]\S|:\d)/gu;
// Was die Form einer E-Mail-Adresse hat, wo immer es steht: für Namen (ein Name ist keine Adresse).
const MAILBOX_ANY = /[^\s@<>()\[\],;:"]+@[\p{L}\p{M}\p{N}\u200c\u200d-]+(?:\.[\p{L}\p{M}\p{N}\u200c\u200d-]+)*\.\p{L}(?:[\u200c\u200d]?\p{L})+/u;
const COMMON_ENDINGS = new Set("com net org info biz io co app dev xyz top online site shop store club link click live page blog cloud tech ch li de fr eu uk ca au nl pt dk fi pl cz ru ua cn jp br tv cc ly gd ai gg sh zip mov".split(" "));
const FILE_ENDINGS = new Set("pdf doc docx xls xlsx ppt pptx txt jpg jpeg png gif odt ods odp csv svg".split(" "));
// Titel und stehende Abkürzungen, deren Teile ohne Leerschlag aufeinander folgen, klein geschrieben hinter dem Punkt.
const TITLE_PAIRS = new Set(("prof.ssa dott.ssa avv.ssa sig.ra sig.na sig.ri gent.ma gent.mo egr.sig spett.le ill.mo ill.ma dr.med dr.phil dr.iur dr.jur dr.rer dr.sc dr.oec dr.theol dr.ing dr.in prof.in prof.dr " +
  "med.dent med.vet med.univ m.sc b.sc m.ed b.ed rer.nat rer.pol rer.soc rer.oec sc.nat sc.techn phil.nat lic.phil lic.iur lic.oec lic.theol dipl.ing dipl.phys dipl.math p.ex p.es p.ej co.kg").split(" "));
const isTitleChain = (labels, ending) => { const parts = [...labels, ending].map((x) => x.toLowerCase()); for (let i = 0; i + 1 < parts.length; i++) if (!TITLE_PAIRS.has(parts[i] + "." + parts[i + 1])) return false; return true; };
// «EE.UU.», «RR.HH.», «CC.AA.» (29.12.2026): Spanisch und Italienisch verdoppeln in einer Abkürzung die Grossbuchstaben für die Mehrzahl. Zwei solche Teile
// hintereinander sind keine Adresse, auch wo es die Endung gibt («FF.CC.»). Klein geschrieben, mit einem anderen Wort davor, mit einem Pfad, einer Frage oder
// einem Port dahinter bleibt es eine («ff.cc», «evil.EE», «FF.CC/login»).
const DOUBLED = /^(\p{Lu})\1$/u;
const SCHEME_SLASHES = /:\/\/|(?:^|\s)(?:\/\/|\\\\)(?=[\p{L}\p{N}])/u;                 // ein Schema mit //, oder //rechner, \\rechner
// Schemata ohne «//», mit etwas direkt hinter dem Doppelpunkt. Die milde Regel kennt nur «mailto:» und eine Nummer.
const SCHEME = /(?:^|[^\p{L}\p{N}])(?:mailto|tel|sms|smsto|mms|callto|sip|sips|skype|facetime|geo|bitcoin|magnet|xmpp|webcal|ftp|file|data|javascript|vbscript|blob|viber|whatsapp|tg|market|intent):(?=\S)/iu;
const SCHEME_PLAIN = /(?:^|[^\p{L}\p{N}])(?:mailto:(?=\S)|(?:tel|sms|callto):(?=\+?\d))/iu;
const WWW = /(?:^|[^\p{L}\p{N}])www\.(?=[\p{L}\p{N}])/iu;
// wort.endung mit einem Pfad, einer Frage oder einem Port dahinter, mit jeder Endung; eine IPv4-Adresse ebenso.
const PATHED = /[^\s.\/@:]\.(?:xn--[a-z0-9-]{2,}|\p{L}[\p{L}\p{M}\u200c\u200d]+)(?=\/|[?#]\S|:\d)/iu;
// Dasselbe mit einem Punkt zwischen Endung und Pfad (vierte Runde, N4): «T.Me./abc» ist dieselbe Adresse wie «T.Me/abc».
// Hier zählt das ganze Wort davor, denn eine Kette von Titeln darf so enden («Dr.med./Dr.phil.»): pathedDot() unten.
// Ohne die Form mit einem Port (fünfte Prüfung, R8): «Tel.Nr.:079 123 45 67» ist eine Nummer, keine Adresse.
const PATHED_DOT = /(?:^|[^\p{L}\p{M}\p{N}\u200c\u200d.-])((?:[\p{L}\p{M}\p{N}\u200c\u200d-]+\.)+)(xn--[a-z0-9-]{2,}|\p{L}[\p{L}\p{M}\u200c\u200d]+)\.(?=\/|[?#]\S)/giu;
const IPV4 = /(^|[^0-9.])(?!0\d)\d{1,3}(?:\.\d{1,3}){3}(?![0-9]|\.\d)/;                   // keine Telefonnummer («079.123.45.67»)
// Mit einem Pfad oder Port dahinter ist es keine Telefonnummer (vierte Runde, N4d): «010.0.0.1/login», «0300.0.2.7/login»
// (eine führende Null liest ein Browser als Oktalzahl, und es bleibt eine Adresse).
const IPV4_PATHED = /(^|[^0-9.])\d{1,4}(?:\.\d{1,3}){3}(?=\/|:\d)/;
const IPV6 = /\[[0-9a-f:.]*:[0-9a-f:.]*\]/i;
// Hinter der Endung setzt nur ein Buchstabe, ein Zeichen (\p{M}) oder ein Bindezeichen das Wort fort (vierte Runde, N4b).
// Vorher auch eine Ziffer und ein Bindestrich: dann galt das Ganze nicht als Wort mit Punkt, und die Adresse davor blieb
// unbesehen («die evil-example.com-Seite», «evil-example.com¹»).
const DOTTED = /(^|[^\p{L}\p{M}\p{N}\u200c\u200d-])((?:[\p{L}\p{M}\p{N}\u200c\u200d-]+\.)+)(xn--[a-z0-9-]{2,}|\p{L}[\p{L}\p{M}\u200c\u200d]+)(?![\p{L}\p{M}\u200c\u200d])/giu;
// Eine Endung ohne ihre Akzente und Bindezeichen, klein: «Com» mit einem Akzent dahinter ist immer noch «com» (N4e).
const bare = (x) => x.toLowerCase().normalize("NFD").replace(/[\p{M}\u200c\u200d]/gu, "");
// Ein neues Wort nach dem Punkt: gross begonnen, klein weiter, und keine der häufigen Endungen. Wechselt mitten im Wort
// die Schrift («Com» mit einem chinesischen oder kyrillischen Buchstaben dahinter), zählt der lateinische Anfang: dort
// hört für ein Mailprogramm die Endung auf (vierte Runde, N4).
const LATIN_HEAD = /^[\p{Script=Latin}\p{M}\u200c\u200d]+/u;
// «Ça» und «Lì» sind Wörter; ohne ihre Akzente hiessen sie wie die Endungen «ca» und «li» (fünfte Prüfung, R8).
const newWord = (x) => {
  if (!/^\p{Lu}\p{Ll}/u.test(x)) return false;
  if (/^(?:Ça|Lì)$/u.test(x.normalize("NFC"))) return true;
  const latin = LATIN_HEAD.exec(x);
  return !COMMON_ENDINGS.has(bare(latin && latin[0].length < x.length ? latin[0] : x));
};
// Was ein letzter Teil sein kann: Buchstaben (mit Zeichen und Bindezeichen), mindestens zwei.
const WORD_PART = /^\p{L}[\p{L}\p{M}\u200c\u200d]+$/u;
// Das Stück für die Absage: das Wort um die Stelle i (bis zum Leerraum), ohne Satzzeichen am Rand, höchstens 60 Zeichen.
const clip = (w) => { const x = [...w.replace(/^[("'«‹„“‚<\[]+/u, "").replace(/[)"'»›“”’>\].,;:!?]+$/u, "")]; return x.length > 60 ? x.slice(0, 59).join("") + "…" : x.join(""); };
// In einem sehr langen Wort beginnt es kurz vor der Stelle (nicht mitten in einem Zeichen aus zwei Hälften).
const wordAt = (t, i) => {
  let a = i, b = i; while (a > 0 && !/\s/.test(t[a - 1])) a--; while (b < t.length && !/\s/.test(t[b])) b++;
  if (b - a <= 60 || i - a <= 25) return clip(t.slice(a, b));
  let from = i - 25; if (t.charCodeAt(from) >= 0xdc00 && t.charCodeAt(from) <= 0xdfff) from++;
  return "…" + clip(t.slice(from, b));
};
const last = (m) => m.index + m[0].length - 1;
// Was visible() in einer Emoji-Folge stehen lässt (U+FE0F hinter einem Bildzeichen, U+200D vor einem), gehört zum Bild.
// Dem Unicode nach ist der Wähler aber ein Zeichen (\p{M}) und zählte in den Mengen oben als Teil eines Wortes:
// «❤️@example.org» gälte als Adresse, «❤️Dr.med.» nicht mehr als Titel. Die Ausdrücke lesen darum eine gleich lange
// Fassung (seen), in der an diesen Stellen ein Bildzeichen steht; die Stücke für die Absage kommen aus dem Text selbst.
const PICTURE_PARTS = /\ufe0f|\u200d(?=\p{Extended_Pictographic})/gu;
const pathedDot = (t) => { for (const d of t.matchAll(PATHED_DOT)) if (!isTitleChain(d[1].split(".").filter(Boolean), d[2])) return d; return null; };
function find(s, strict) {
  const raw = asRead(s), seen = raw.replace(PICTURE_PARTS, "\u2764");
  let m;
  if ((m = SCHEME_SLASHES.exec(seen)) || (m = (strict ? SCHEME : SCHEME_PLAIN).exec(seen))) return { part: wordAt(raw, last(m)), form: "scheme" };
  if ((m = WWW.exec(seen))) return { part: wordAt(raw, last(m)), form: "www" };
  if (!strict) {
    if ((m = MAILBOX_ANY.exec(seen))) return { part: clip(raw.slice(m.index, m.index + m[0].length)), form: "mail" };
    if ((m = PATHED.exec(seen)) || (m = IPV4_PATHED.exec(seen)) || (m = pathedDot(seen))) return { part: wordAt(raw, last(m)), form: "path" };
    return null;
  }
  const t = seen.replace(MAILBOX, (a) => " ".repeat(a.length));   // gleich lang: die Stellen in t sind die in raw
  if ((m = PATHED.exec(t)) || (m = IPV4_PATHED.exec(t)) || (m = pathedDot(t))) return { part: wordAt(raw, last(m)), form: "path" };
  if ((m = IPV4.exec(t))) return { part: wordAt(raw, last(m)), form: "address" };
  if ((m = IPV6.exec(t))) return { part: m[0], form: "address" };
  return dotted(t) || dotted(asTyped(s).replace(PICTURE_PARTS, "\u2764").replace(MAILBOX, (a) => " ".repeat(a.length)));
}
// Ein Wort mit Punkt ohne Pfad («rechner.endung»), in einem Text ohne die erlaubten E-Mail-Adressen.
function dotted(t) {
  for (const d of t.matchAll(DOTTED)) {
    const end = d.index + d[0].length;
    if (t[end] === "@") return { part: wordAt(t, end), form: "path" };              // «evil.com@…»: vor einem @, und keine E-Mail-Adresse
    // Ein entschuldigter letzter Teil entschuldigt nur sich selbst (vierte Runde, N4a; Vorschlag der dritten
    // unabhängigen Prüfung, hier bis zum Anfang des Wortes fortgesetzt). Vorher entschuldigte er alles davor:
    // «evil-example.com.Danke» und «evil-example.com.pdf» trugen eine ganze Adresse an der Regel vorbei. Jetzt wird, was
    // vor ihm steht, wieder als Wort mit Punkt beurteilt, Teil um Teil von hinten. Eine Kette von Titeln gilt als
    // Ganzes («Dr.med.dent.»), ein einzelner Buchstabe ist kein letzter Teil («z.B.Montag»).
    for (let parts = [...d[2].split(".").filter(Boolean), d[3]]; parts.length >= 2; parts = parts.slice(0, -1)) {
      const head = parts.slice(0, -1), tail = parts[parts.length - 1], puny = /^xn--[a-z0-9-]{2,}$/i.test(tail);
      if (!WORD_PART.test(tail) && !puny) break;
      if (isTitleChain(head, tail)) break;                                             // «Prof.ssa», «Dr.med.dent.»
      if (DOUBLED.test(tail) && DOUBLED.test(head[head.length - 1])) continue;         // «EE.UU.»; was davor steht, wird wieder beurteilt
      // «datei.pdf»; ein neues Wort nach dem Punkt. Eine Endung in der Schreibweise «xn--…» ist nie ein Wort, auch gross
      // begonnen nicht («Evil-Example.Xn--P1ai»).
      if (!puny && (FILE_ENDINGS.has(tail.toLowerCase()) || newWord(tail))) continue;
      return { part: clip(parts.join(".")), form: "words" };
    }
  }
  return null;
}
// Die strenge Regel für Texte: eine E-Mail-Adresse ist erlaubt («Schreib mir: anna@example.org»).
export const webAddressIn = (s) => find(s, true);
// Die strenge Regel für Namen: dieselbe, und dazu keine E-Mail-Adresse (zweite Runde, Nachtrag zu C4). Als Name stünde
// sie im Betreff der Einladung («support@evil-example.com invites you …»), als wäre sie der Absender.
export const linkIn = (s) => { const f = find(s, true); if (f) return f; const m = MAILBOX_ANY.exec(asRead(s)); return m ? { part: clip(m[0]), form: "mail" } : null; };
// Die milde Regel für Namen beim Anmelden, beim Speichern des Profils und an einem Vorschlag.
export const plainLinkIn = (s) => find(s, false);
export const hasWebAddress = (s) => webAddressIn(s) !== null;
export const hasLink = (s) => linkIn(s) !== null;
export const hasPlainLink = (s) => plainLinkIn(s) !== null;
// Der Teil der Absage, der das Stück nennt (dritte Runde, E2e). Der Rat mit dem Leerschlag steht nur dort, wo er
// hilft: bei einem Wort mit Punkt ohne Pfad («usw.ich», «h.meier»), nicht bei «T.Me/abc» oder «www.…».
export const looksLike = (f) => `«${f.part}» looks like one` + (f.form === "words" ? " (put a space after the full stop)" : "");

// ── Namen und Adressen, die etwas vorgeben (Prüfung vom 2026-12-27, F4 und F12) ─────────────────────────────────────
// «entrosana invites you …», verschickt vom eigenen Postfach der Plattform; eine Seite «entrosana team» neben ihrem Zeichen:
// einen solchen Namen trägt nur das Team. Gesucht wird das Wort, wie man es liest: gross oder klein, ohne Akzente, in voller
// Breite oder in Zierbuchstaben (NFKD), mit einer Null als o, getrennt («entro sana», «e n t r o s a n a») und als Teil eines
// Worts («entrosanateam», «TeamEntrosana», und seit der zweiten Durchsicht auch «teamentrosana», S1). Nicht getroffen ist ein
// Name, in dem es erst beim Zusammenziehen entstünde («Centro San Antonio», «Encuentro San Andrés»), und eines nach c, d, u
// oder z: «Centrosana», «Zentrosana», «Dentrosana», «Encuentrosana» sind eigene Wörter.
// Dazu ein Wort aus zwei Alphabeten, deren Buchstaben gleich aussehen («Primаrschule» mit kyrillischem а). Zwei Wörter in zwei
// Alphabeten sind ein Name («Anna (Άννα)»), und Latein neben japanischen oder chinesischen Zeichen auch («NHK学園»).
// Das hält die einfachen Fälle auf, nicht jede Nachahmung. Für den Rest sagt jede öffentliche Seite, dass entrosana sie nicht
// prüft (assets/profile.js), und das Team kann ein Konto zurückhalten (hold.mjs).
const OWN_WORD = /(?:^|_)e_?n_?t_?r_?o_?s_?a_?n_?a(?:_|$)|(?<![cduz])entrosana/;
const folded = (s) => visible(s).replace(/(\p{Ll})(?=\p{Lu})/gu, "$1 ").normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/0/g, "o").replace(/[^a-z]+/g, "_");
const TWINS = /[\p{Script=Cyrillic}\p{Script=Greek}\p{Script=Armenian}\p{Script=Coptic}\p{Script=Cherokee}\p{Script=Lisu}]/u;   // Alphabete mit Zwillingen lateinischer Buchstaben
const mixedWord = (s) => (visible(s).match(/[\p{L}\p{M}]+/gu) || []).find((w) => /\p{Script=Latin}/u.test(w) && TWINS.test(w));
const mixes = (s) => { const w = mixedWord(s); return w ? `«${clip(w)}» mixes letters of two alphabets; type it again in one` : null; };
// Beide geben den Grund zurück oder null. team: das Konto gehört zum Team.
export const borrowedName = (name, team = false) => (!team && OWN_WORD.test(folded(name)) ? "the name must not contain «entrosana»: it would read as if the platform itself were speaking" : mixes(name));
// Eine Adresse bei entrosana, gleich mit welcher Endung und auch als Teil einer fremden («info@entrosana.com.example.org»).
export const borrowedMailbox = (mail, team = false) => (!team && /(?:^|\.)entrosana(?:\.|$)/.test(asRead(mail).toLowerCase().split("@").pop()) ? "an address at entrosana is for the entrosana team" : mixes(mail));

// Gibt {ok:true, value} oder {ok:false, error} zurück; bei gefüllter Honigfalle
// {ok:false, spam:true} — der Aufrufer antwortet dann, als wäre alles gut.
export function validate(body) {
  if (!body || typeof body !== "object") return { ok: false, error: "body must be an object" };
  if (str(body.website, 10)) return { ok: false, spam: true };
  const email = str(body.email, 254).toLowerCase();
  if (!EMAIL.test(email)) return { ok: false, error: "email missing or malformed" };
  const name = line(body.name, LIMITS.name + 1);   // eine Zeile, ohne Steuerzeichen
  if (name.length < 2) return { ok: false, error: "name missing: contributions are published under the submitter's name" };
  // Die milde Regel (dritte Runde, E3): nur die eindeutigen Formen; die Absage nennt das Stück.
  const link = plainLinkIn(name);
  if (link) return { ok: false, error: "name must not contain a link, a web address or an e-mail address: " + looksLike(link) };
  if (name.length > LIMITS.name) return { ok: false, error: `name longer than ${LIMITS.name}` };
  const title = line(body.title, LIMITS.title[1] + 1);   // ebenso: er steht im Betreff jedes Briefs zum Vorschlag
  if (title.length < LIMITS.title[0]) return { ok: false, error: `title missing or shorter than ${LIMITS.title[0]}` };
  if (title.length > LIMITS.title[1]) return { ok: false, error: `title longer than ${LIMITS.title[1]}` };
  const area = str(body.area, 40);
  if (!AREAS.includes(area)) return { ok: false, error: "area must be one of " + AREAS.join(", ") };
  const summary = str(body.summary, LIMITS.summary[1]);
  if (summary.length < LIMITS.summary[0]) return { ok: false, error: "summary missing" };
  if (summary.length > LIMITS.summary[1]) return { ok: false, error: `summary longer than ${LIMITS.summary[1]}` };
  const trail = str(body.trail, LIMITS.trail);
  if (trail.length > LIMITS.trail) return { ok: false, error: `trail longer than ${LIMITS.trail}` };
  const filesIn = body.files === undefined ? [] : body.files;
  if (!Array.isArray(filesIn)) return { ok: false, error: "files must be a list" };
  if (filesIn.length > LIMITS.files) return { ok: false, error: `more than ${LIMITS.files} files` };
  const files = [];
  for (const f of filesIn) {
    const label = str(f && f.label, LIMITS.label), url = str(f && f.url, LIMITS.url);
    if (!label || label.length > LIMITS.label) return { ok: false, error: "file label missing or too long" };
    if (!/^https:\/\/[^\s]+$/.test(url) || url.length > LIMITS.url) return { ok: false, error: "file url must be https and short" };
    files.push({ label, url });
  }
  let org_id = null;
  if (body.org_id !== undefined && body.org_id !== null && body.org_id !== "") {
    org_id = Number(body.org_id);
    if (!Number.isInteger(org_id) || org_id <= 0) return { ok: false, error: "org_id must be a positive integer" };
  }
  const records = Array.isArray(body.records) ? body.records : [];
  const chain = Array.isArray(body.chain) ? body.chain : [];
  const attribution = body.attribution === "keep" ? "keep" : "remove";   // Vorgabe: beim Löschen geht das Modul mit
  return { ok: true, value: { email, name, title, area, summary, trail, files, org_id, records, chain, attribution } };
}

// Der Trail des Geräts, serverseitig nachgerechnet. Der Client schickt die Hashes
// der ganzen Kette (nur Hashes, kein Inhalt fremder Projekte) und die vollen
// Zeilen dieses Projekts mit ihrer Stelle i. Rezept wie in app.js:
// sha256(prev + "|" + [t, kind, project, text].join("|")).
export const TRAIL = { chain: 4000, records: 400 };
export const recordPayload = r => [r.t, r.kind, r.project || "", r.text].join("|");
export function verifyTrail(chain, records) {
  if (!Array.isArray(chain) || !Array.isArray(records)) return { ok: false, why: "chain and records must be lists" };
  if (chain.length > TRAIL.chain || records.length > TRAIL.records) return { ok: false, why: "trail too long" };
  if (!chain.every(h => typeof h === "string" && /^[0-9a-f]{64}$/.test(h))) return { ok: false, why: "chain entries must be sha256 hex" };
  for (const r of records) {
    if (!r || !Number.isInteger(r.i) || r.i < 0 || r.i >= chain.length) return { ok: false, why: "record index outside chain" };
    if (["t", "kind", "text", "h"].some(k => typeof r[k] !== "string")) return { ok: false, why: "record fields" };
    if (chain[r.i] !== r.h) return { ok: false, why: `record ${r.i} not in chain` };
    if (sha((r.i > 0 ? chain[r.i - 1] : "") + "|" + recordPayload(r)) !== r.h) return { ok: false, why: `record ${r.i} hash mismatch` };
  }
  return { ok: true, n: records.length, chain: chain.length };
}

// Welche Handlung führt von current nach target? null, wenn der Übergang nicht existiert.
// received → confirmed geschieht nur über die Bestätigung, nie über PATCH.
// admitted → published ist das Tor: eine eigene Handlung hinter publishChecks().
export function actionFor(current, target) {
  if (target === "withdrawn") return OPEN.includes(current) ? "withdraw" : null;
  if (current === "confirmed" && target === "reviewing") return "decide";
  if (current === "reviewing" && (target === "admitted" || target === "rejected")) return "decide";
  if (current === "admitted" && target === "published") return "publish";
  if (current === "reviewing" && target === "published") return "publish";   // 2026-09-09: Annahme und Veröffentlichung in einem Schritt
  if (current === "published" && target === "admitted") return "publish";   // zurücknehmen
  return null;
}

// Was vor einer Veröffentlichung stimmen muss. Liefert die Liste der Mängel;
// leer heisst: darf hinaus. Die Regel ist Code, nicht Erinnerung.
export function publishChecks(c, actor) {
  const f = [];
  if (!actor || !actor.name || String(actor.name).trim().length < 2) f.push("submitter has no name to publish under");
  const roles = actor && actor.roles ? (actor.roles instanceof Set ? actor.roles : new Set(actor.roles)) : new Set();
  if (!(roles.has("contributor") || roles.has("reviewer") || roles.has("owner"))) f.push("submitter not approved as contributor");
  // Aus «reviewing» ist das Veröffentlichen selbst die Annahme (Entscheid des Eigentümers, 2026-09-09: ein Schritt). Bis 2026-12-27
  // verlangte die Prüfung sie auch dort schon vorher: «admit and publish» wurde jedes Mal abgewiesen, nur der Umweg über «admit» ging.
  if (!c.decided_by && c.status !== "reviewing") f.push("no admission on record");
  if (c.trail_ok === 0) f.push("record trail did not verify");
  if (!AREAS.includes(c.area)) f.push("area invalid");
  if (String(c.title || "").trim().length < 3) f.push("title missing");
  if (String(c.summary || "").trim().length < 40) f.push("proposal shorter than 40 characters");
  try { for (const x of JSON.parse(c.files_json || "[]")) if (!/^https:\/\//.test(String(x.url))) f.push("file link not https"); }
  catch { f.push("files unreadable"); }
  return f;
}
