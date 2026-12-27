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
export const LIMITS = { name: 120, title: [3, 160], summary: [1, 4000], trail: 12000, files: 10, label: 120, url: 500 };

const str = (v, max) => (typeof v === "string" ? v : "").trim().slice(0, max + 1);
// Eine Zeile: Steuerzeichen und jeder Leerraum werden ein Leerschlag (2026-12-27, zweite Runde, C10). Für alles, was in
// einem Brief im Betreff oder in einer Zeile steht (Namen, Titel). Vorher wurde nur Leerraum zusammengezogen: «\u001c»
// in einem Namen oder «\r» in einem Titel blieb stehen, und der Brief an das Team scheiterte an «Header values may not
// contain linefeed» (Python liest diese Zeichen als Zeilenende).
// Dritte Runde (E10): vorher gehen die unsichtbaren Zeichen und die Richtungszeichen heraus (visible). Die Regel für
// Web-Adressen las Namen und Worte schon ohne sie, gespeichert und verschickt wurden sie aber mit ihnen: jetzt ist
// gespeichert, was geprüft wurde. Ein Helfer für alles: Namen und Titel (line), die Worte einer Einladung (lines).
const HIDDEN = new RegExp(`[${INVISIBLE}]`, "gu");
export const visible = (v) => String(v == null ? "" : v).replace(HIDDEN, "");
export const line = (v, max) => visible(v).replace(/[\u0000-\u001f\u007f-\u009f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
// Mehrere Zeilen (die Worte einer Einladung): dasselbe, aber die Zeilenumbrüche bleiben, einheitlich als «\n»; höchstens
// eine Leerzeile hintereinander, kein Leerraum an den Zeilenenden.
export const lines = (v, max) => visible(v).replace(/\r\n?|[\u0085\u2028\u2029]/g, "\n").replace(/[\u0000-\u0009\u000b-\u001f\u007f-\u009f]+/g, " ")
  .replace(/[^\S\n]+/g, " ").replace(/ ?\n ?/g, "\n").replace(/\n{3,}/g, "\n\n").trim().slice(0, max);
// Web-Adressen in Namen und in den Worten einer Einladung (2026-12-27, Audit Fund 6; zweite Runde, C4): beides steht
// in Briefen der Plattform an Adressen, die den Text nicht bestellt haben, der Name der einladenden Person sogar im
// Betreff. Abgewiesen wird, was ein Mailprogramm von selbst anklickbar macht: ein Schema («https://», «mailto:»),
// «www.», «rechner.endung» mit oder ohne Pfad, eine IP-Adresse. Seit der zweiten Runde eine Regel für beides (vorher
// für Namen nur ausgeschriebene Verweise) und so, dass gewöhnliche Abkürzungen durchgehen:
//   - gelesen wird der Text, wie ein Mailprogramm ihn läse: Zeichen in einer Form (NFKC: «ｗｗｗ», «．»), ohne
//     unsichtbare Zeichen, der ideographische Punkt als Punkt;
//   - E-Mail-Adressen werden vorher herausgenommen: sie sind erlaubt;
//   - vor der Adresse darf jedes Zeichen stehen, das nicht selbst zu einem Namen gehört («@evil.example», «.evil.example»);
//   - ein grosser Anfangsbuchstabe nach dem Punkt ist ein neues Wort («Tel.Nr.», «Hallo.Wie», «Prof.Dr.Meier»), ausser
//     die Endung ist eine der gängigen («Evil-Example.Com»); Dateiendungen («datei.pdf») zählen nicht.
// Bekannte Grenze: «Evil.Nr» (grosser Anfangsbuchstabe, seltene Endung) geht durch.
const asRead = (s) => String(s || "").normalize("NFKC").replace(/[\u200b-\u200f\u202a-\u202e\u2060-\u2064\ufeff]/g, "").replace(/[\u3002\uff61]/g, ".");
const MAILBOX = /[a-z0-9._%+-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}/gi;
const COMMON_ENDINGS = new Set("com net org info biz io co app dev xyz top online site shop store club link click live page blog cloud tech ch li de fr eu uk ca au nl pt dk fi pl cz ru ua cn jp br tv cc ly gd ai gg sh zip mov".split(" "));
const FILE_ENDINGS = new Set("pdf doc docx xls xlsx ppt pptx txt jpg jpeg png gif odt ods odp csv svg".split(" "));
export function hasWebAddress(s) {
  const t = asRead(s).replace(MAILBOX, " ");
  if (/:\/\/|(^|[^a-z0-9])www\./i.test(t)) return true;                                    // ein Schema mit //, oder www.
  if (/(^|[^a-z0-9])(mailto|tel|sms|ftp|file|data|javascript):/i.test(t)) return true;      // ein Schema ohne //
  if (/(^|\s)(\/\/|\\\\)[a-z0-9]/i.test(t)) return true;                                   // //rechner, \\rechner
  if (/(^|[^0-9.])\d{1,3}(\.\d{1,3}){3}(?![0-9]|\.\d)/.test(t)) return true;                // eine IPv4-Adresse
  if (/\[[0-9a-f:.]*:[0-9a-f:.]*\]/i.test(t)) return true;                                  // eine IPv6-Adresse in Klammern
  for (const m of t.matchAll(/(^|[^a-z0-9-])((?:[a-z0-9-]+\.)+)(xn--[a-z0-9-]{2,}|[a-z]{2,})(?![a-z0-9@-])/gi)) {
    const ending = m[3].toLowerCase();
    if (FILE_ENDINGS.has(ending)) continue;
    if (/^[A-Z][a-z]/.test(m[3]) && !COMMON_ENDINGS.has(ending)) continue;                    // ein neues Wort nach dem Punkt
    return true;
  }
  return false;
}
// hasLink ist die Regel für Namen: dieselbe, und dazu keine E-Mail-Adresse (zweite Runde, Nachtrag zu C4). In den
// Worten einer Einladung ist eine Adresse erlaubt («Schreib mir: anna@example.org»); als Name stünde sie im Betreff
// der Einladung («support@evil-example.com invites you …»), als wäre sie der Absender.
const MAILBOX_ONE = new RegExp(MAILBOX.source, "i");   // ohne /g: test() soll sich nichts merken
export const hasLink = (s) => hasWebAddress(s) || MAILBOX_ONE.test(asRead(s));

// Gibt {ok:true, value} oder {ok:false, error} zurück; bei gefüllter Honigfalle
// {ok:false, spam:true} — der Aufrufer antwortet dann, als wäre alles gut.
export function validate(body) {
  if (!body || typeof body !== "object") return { ok: false, error: "body must be an object" };
  if (str(body.website, 10)) return { ok: false, spam: true };
  const email = str(body.email, 254).toLowerCase();
  if (!EMAIL.test(email)) return { ok: false, error: "email missing or malformed" };
  const name = line(body.name, LIMITS.name + 1);   // eine Zeile, ohne Steuerzeichen
  if (name.length < 2) return { ok: false, error: "name missing: contributions are published under the submitter's name" };
  // Die Absage sagt, wie ein Punkt durchgeht (zweite Runde, C4): «A.De Luca» oder «usw.ich» sehen aus wie eine Adresse.
  if (hasLink(name)) return { ok: false, error: "name must not contain a link, a web address or an e-mail address (put a space after a full stop)" };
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
  if (!c.decided_by) f.push("no admission on record");
  if (c.trail_ok === 0) f.push("record trail did not verify");
  if (!AREAS.includes(c.area)) f.push("area invalid");
  if (String(c.title || "").trim().length < 3) f.push("title missing");
  if (String(c.summary || "").trim().length < 40) f.push("proposal shorter than 40 characters");
  try { for (const x of JSON.parse(c.files_json || "[]")) if (!/^https:\/\//.test(String(x.url))) f.push("file link not https"); }
  catch { f.push("files unreadable"); }
  return f;
}
