// api/server.mjs — der schreibende Dienst von entrosana.app.
//
// Ohne Fremdabhängigkeiten: node:http und node:sqlite. Lauscht nur auf
// 127.0.0.1:4324; von aussen führt der Weg über den Tunnel mit der Pfadregel
// ^/api/.+ (Entscheid vom 2026-09-08).
//
// Routen stehen in einer expliziten Tabelle, wie in serve.mjs. Aus einer
// Anfrage wird nie ein Pfad oder eine SQL-Anweisung gebaut. Wer was darf,
// entscheidet allein policy.mjs; jede Handlung wird in audit angehängt.
import { createServer } from "node:http";
import { appendFileSync, createReadStream, mkdirSync, readFileSync } from "node:fs";
import { pipeline } from "node:stream";
import { spawn } from "node:child_process";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { open } from "./db.mjs";
import { append as auditAppend, verify as auditVerify } from "./audit.mjs";
import { can, rolesOf } from "./policy.mjs";
import { validate as validateContribution, LIMITS as TEXT, actionFor, publishChecks, EMAIL, linkIn, webAddressIn, plainLinkIn, looksLike, line, lines, borrowedName, borrowedMailbox, PUBLIC_MAIL } from "./contributions.mjs";
import { appendEntry, removeEntry, updateEntry as updateCatalogueEntry, entryFor, readCatalogue } from "./publish.mjs";
import { takeBack } from "./gate.mjs";
import { exportPieces, dormantSweep, confirmFromChain } from "./maintenance.mjs";
import { standingOf, currentApplication, openApplication, listApplications, decideApplication } from "./applications.mjs";
import { LANG_CODES, MAX_LANGS } from "./languages.mjs";
import { listJournal, addEntry, updateEntry, deleteEntry, publicProfile, publicProfileBySlug, slugOf, searchPublic, yesNo } from "./journal.mjs";
import { PAGE_OPEN, holdOf, holdView, eraseHold } from "./hold.mjs";
import { planTexts, writeTexts, readTexts, eraseTexts, askedLang } from "./profile-texts.mjs";
import { readPortfolio, savePortfolio, erasePortfolio, PAGE_KIND, LIMITS as PORTFOLIO_LIMITS, SECTIONS as PORTFOLIO_SECTIONS, httpsLink } from "./portfolio.mjs";
import { QUOTA, MAX_FILE, checkUpload, safeName, safeLabel, pathFor, usedBytes, listFiles, fileRow, receive, removeFile, removeAll, disposition } from "./files.mjs";
import { say } from "./messages.mjs";
import { KINDS as SVC_KINDS, GROUPS as SVC_GROUPS, PLACES as SVC_PLACES, INTERVALS as SVC_INTERVALS, MAX_PER_ACTOR as SVC_MAX, parseCheck, guardTarget, runCheck, heartbeatState, gate, outboundForAll, TEAM_ONLY as SVC_TEAM_ONLY } from "./services.mjs";
import { serviceToken, ensureServiceActor, resolveActor, issueToken, withRoles, newToken, sha, same } from "./auth.mjs";
import { compose, inbox, coarseOrigin } from "./mails.mjs";
import { parseUiLang } from "./i18n.mjs";
import { readTarget } from "./target.mjs";
import { limiter, network, fromEnv, LIMITS, HOUR } from "./limiter.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 4324);
const HOST = process.env.HOST || "127.0.0.1";
const DB_PATH = process.env.DB_PATH || join(HERE, "db", "hub.sqlite");
const LOG = process.env.LOG || join(process.env.HOME || HERE, ".sygnif", "logs", "entrosana-api.log");
const PUBLIC = process.env.PUBLIC_ORIGIN || "https://entrosana.app";
const INBOX = process.env.INBOX || "sygnif@entrosana.com";   // Postfach der Beitragenden, sortiert von sygnif
const INFO = process.env.INFO_INBOX || "info@entrosana.com";   // Anfragen: Module, Tracks, Werkzeuge, Dienste
const PHONE = "+41 77 529 73 01";
const REQUEST_KINDS = ["module", "track", "tool", "service", "report", "contribute", "other"];   // report/contribute (2026-09-09): zu einem Modul, gehen an sygnif@
const MAIL = process.env.MAIL_SEND || join(HERE, "..", "tools", "mail-send.py");
const BODY_CAP = 256 * 1024;  // Kette eines Geräts als Hashes passt hinein
// Die Stundengrenzen stehen in limiter.mjs (LIMITS), jede zwischen 5 und 1200 (vierte Runde, N1e). Die drei hier lassen
// sich über die Umgebung setzen: eine ganze Zahl ab 1, höchstens 1200; alles andere ist die Vorgabe.
const MAIL_CAP = fromEnv(process.env.MAIL_CAP, LIMITS.mail);       // Briefe je Stunde ohne die Anmeldelinks, gegen Verstärkung
// Anmeldelinks zählen für sich (2026-12-27, Audit Fund 5). Vorher teilten sie die 60 Briefe mit den Formularen ohne
// Konto (Vorschlag, Anfrage, Kontakt) und den Einladungen: sechzig solche Anfragen in einer Stunde, und niemand kam
// mehr hinein, denn die Anmeldung geht nur per Mail.
const SIGNIN_CAP = fromEnv(process.env.SIGNIN_CAP, LIMITS.signinMail);
const CONTACT_CAP = fromEnv(process.env.CONTACT_CAP, LIMITS.contactMail);   // davon höchstens so viele vom Formular auf entrosana.com: die Anmeldung behält ihren Anteil
const FOUR_EYES = process.env.FOUR_EYES === "strict";   // strict: veröffentlichen darf nicht, wer angenommen hat

mkdirSync(dirname(LOG), { recursive: true });
const { db, migrations } = open(DB_PATH);
confirmFromChain(db);   // bei jedem Start: was die Kette an Bestätigungen kennt, steht auch in actors.confirmed (maintenance.mjs)
// Dateien der Konten liegen neben der Datenbank: api/db/files/<konto>/ (2026-09-10).
const FILES_ROOT = DB_PATH === ":memory:" ? "/tmp/entrosana-files" : dirname(DB_PATH);
const TOKEN = serviceToken();
ensureServiceActor(db, auditAppend);

function log(obj) {
  try { appendFileSync(LOG, JSON.stringify({ t: new Date().toISOString(), ...obj }) + "\n"); } catch {}
}
log({ ev: "start", host: HOST, port: PORT, db: DB_PATH, migrations });
// Was nach der Antwort noch läuft, beendet den Dienst nicht (2026-12-27, vierte Runde, N3). Ein Brief geht hinaus, wenn
// die Anfrage schon beantwortet ist, und sobald er zurück ist, schreibt ein Aufruf seine Zeile in die Kette. Wirft der
// (während des nächtlichen Aufräumens war es «database is locked»), hängt daran keine Anfrage mehr, die den Wurf fängt:
// als unbehandelte Ablehnung beendete er den ganzen Dienst, und mit ihm jede Stundengrenze, die nur im Speicher steht.
// Dasselbe gilt für jeden Zeitgeber. Darum läuft alles, was nicht an einer Anfrage hängt, durch eine dieser zwei:
//   later(where, versprechen, fn)   fn mit dem Ergebnis, wenn es da ist
//   aside(where, fn)                der Rumpf eines Zeitgebers oder eines Signals
// Beide fangen jeden Wurf und schreiben ihn ins Protokoll (ev «error», where sagt, wo). Die letzte Zeile ist das Netz
// für alles, was später einmal ohne sie dazukommt.
// Beim Netz stehen auch die Stellen des Stapels: dort weiss sonst niemand, wo der Wurf herkam (fünfte Prüfung, R9). Von der
// Meldung bleiben überall höchstens 300 Zeichen (sechste, F8): sie kann zitieren, was jemand geschrieben hat.
const report = (where) => (e) => { const err = String((e && e.message) || e).slice(0, 300), at = where === "unhandled" ? String((e && e.stack) || "").split("\n").filter((l) => /^\s+at /.test(l)) : [];
  log({ ev: "error", where, err: [err, ...at].join("\n").slice(0, 1500) }); };
const later = (where, promise, fn = () => {}) => { Promise.resolve(promise).then(fn).catch(report(where)); };
const aside = (where, fn) => () => { try { const r = fn(); if (r && typeof r.then === "function") r.then(null, report(where)); } catch (e) { report(where)(e); } };
process.on("unhandledRejection", report("unhandled"));

// ---- Hilfen ------------------------------------------------------------------
// Nichts unter /api/ gehört in einen Suchindex (2026-12-27, Audit Fund 10): weder die Antworten als JSON noch
// öffentliche Dateien und Profilbilder. Der Schalter INDEXABLE in serve.mjs erreicht den Dienst nicht; ohne diese
// Zeile war ein öffentlicher Lebenslauf unter /api/files/… für Suchmaschinen frei, sobald ihn jemand verlinkt.
const NOINDEX = "noindex";
// Neben jedem Fehler geht der Satz für Menschen hinaus (T9, 2026-12-28, messages.mjs): say mit Schlüssel, Englisch und Werten. error
// bleibt, wie es ist: Programme lesen es. «not allowed» mit 401 heisst, dass niemand angemeldet ist.
function send(res, status, body, extra = {}) {
  const json = typeof body !== "string";
  if (json && body && typeof body.error === "string" && body.say === undefined) {
    const m = say(status === 401 && body.error === "not allowed" ? "no actor" : body.error); if (m) body = { ...body, say: m };
  }
  const data = json ? JSON.stringify(body) : body;
  res.writeHead(status, {
    "Content-Type": json ? "application/json; charset=utf-8" : "text/plain; charset=utf-8",
    "Content-Length": Buffer.byteLength(data),
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    "X-Robots-Tag": NOINDEX,
    ...extra,
  });
  res.end(data);
}
// Eine Antwort Stück um Stück (2026-12-27, vierte Runde, N2): für den Export, der beliebig lang werden kann. pieces
// liefert den Text in Stücken, jedes aus höchstens einer kurzen Abfrage (maintenance.mjs, exportPieces); zwischen zwei
// Stücken ist keine Abfrage offen. Nach jedem Stück kommen andere Anfragen an die Reihe, und geschrieben wird nur so
// schnell, wie die Gegenseite liest: im Speicher steht nie mehr als ein Stück. Liest sie STALL_MS lang gar nicht, oder
// ist sie gegangen, endet die Antwort. Ohne Content-Length (die Länge steht erst am Ende fest); wer die Antwort ganz
// liest, liest dasselbe JSON wie zuvor. Wirft ein Stück, nachdem die Antwort begonnen hat, wird die Verbindung
// geschlossen (der Abnehmer unten): eine abgebrochene Übertragung, kein halber Export, der wie ein ganzer aussieht.
const STALL_MS = 60e3;
async function sendPieces(ctx, pieces, extra = {}) {
  const res = ctx.res;
  res.writeHead(200, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "strict-origin-when-cross-origin", "X-Robots-Tag": NOINDEX, ...extra });
  if (ctx.req.method === "HEAD") return res.end();
  let gone = false; res.once("close", () => { gone = true; });
  for (const piece of pieces) {
    if (gone) return;
    if (piece && !res.write(piece)) {
      const stalled = await new Promise((done) => {
        const end = (late) => { clearTimeout(timer); res.off("drain", flowing); res.off("close", flowing); done(late); };
        const flowing = () => end(false), timer = setTimeout(end, STALL_MS, true);
        res.once("drain", flowing); res.once("close", flowing);
      });
      if (stalled) { res.destroy(); return; }
    }
    // Immer einen Umlauf abgeben, auch nach «drain»: liest die Gegenseite schnell, kommt «drain» ohne Umweg über die
    // Ereignisschleife zurück, und der Dienst schriebe den ganzen Export, ohne eine einzige andere Anfrage anzusehen.
    await new Promise(setImmediate);
  }
  res.end();
}
class HttpError extends Error { constructor(status, msg) { super(msg); this.status = status; } }
// Ein Textfeld aus dem Rumpf: ohne Rand, höchstens max Zeichen; fehlt es, leer.
const str = (v, max) => String(v == null ? "" : v).trim().slice(0, max);
// Dasselbe für einen Text, der gespeichert wird und den jemand geschrieben hat (29.12.2026): ist er länger als erlaubt, sagt die Absage, welcher es ist. Bis dahin
// fehlte sein Ende, und niemand erfuhr es. what steht in messages.mjs unter msg.at.
const whole = (v, max, what) => { const s = String(v == null ? "" : v).trim(); if (s.length > max) throw new HttpError(400, `${what} has at most ${max} characters`); return s; };
// Dasselbe einzeilig: für Namen, Betreff und die Kopfzeilen eines Briefs. Seit 2026-12-27 (Audit Fund 6) für jeden
// Namen, nicht nur im Kontaktformular: ein Name mit Zeilenumbrüchen schrieb sonst ganze Absätze in einen Brief.
// line(): eine Zeile ohne Steuerzeichen, seit der zweiten Runde (C10) aus contributions.mjs.

function readJson(req) {
  return new Promise((resolve, reject) => {
    if (!/^application\/json\b/i.test(String(req.headers["content-type"] || ""))) return reject(new HttpError(415, "json only"));
    const chunks = []; let size = 0, done = false;
    const fail = e => { if (!done) { done = true; reject(e); req.resume(); } };   // Rest verwerfen, Antwort kann raus
    req.on("data", c => { if (done) return; size += c.length; size > BODY_CAP ? fail(new HttpError(413, "body too large")) : chunks.push(c); });
    req.on("end", () => { if (done) return; done = true; try { resolve(JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}")); } catch { reject(new HttpError(400, "bad json")); } });
    req.on("error", () => fail(new HttpError(400, "read error")));
  });
}

// Zähler je Schlüssel, Fenster eine Stunde, im Speicher: seit der vierten Runde (N1d) in limiter.mjs, mit einer
// Obergrenze für die Tabelle. Schlüssel, die ein Besucher ohne Sitzung benennt, sind das Netz (ip:), der Anschluss
// (wide:, link:) und das Postfach (email:, signin:); ihnen steht nur ein Teil der Tabelle offen, damit eine Flut solcher
// Schlüssel kein angemeldetes Konto aussperrt. Die Suche zählt für sich (fünfte Prüfung, R4). limited(): ein Schlüssel; true heisst abgewiesen. limits.take(): mehrere Schlüssel,
// alle oder keiner; die Antwort ist der Schlüssel, der abweist, oder null. Eine abgewiesene Anfrage fügt nichts hinzu.
const limits = limiter({ isVisitor: (key) => /^(?:ip|wide|link|email|signin):/.test(key) });
const searches = limiter({ maxKeys: 10000, open: true });
const limited = (key, limit) => limits.limited(key, limit);
// Wer ohne Sitzung schreibt (Vorschlag, Anfrage, Kontakt), zählt je Netz und je Anschluss (fünfte Prüfung, R5): ein
// Anschluss mit einem /56 hat 256 Netze und brauchte sonst allein den Topf der Briefe für alle auf.
const visitor = (ctx) => [["ip:" + ctx.net, LIMITS.visitor], ...(ctx.wide === ctx.net ? [] : [["wide:" + ctx.wide, LIMITS.connection]])];
// Ein Konto, eine Stunde, ein Topf (2026-12-27, vierte Runde, N1b): jeder Aufruf mit einer Sitzung, der eine Zeile in
// die Kette schreibt, nimmt daraus, 120 je Stunde für ein gewöhnliches Konto, 1200 für Eigentümer und Prüfende (und
// die Konsole, die als Prüfende handelt). Die Kette ist dauerhaft; bis dahin schrieb ein Konto beliebig viele Zeilen
// (400 von 400 in einer Viertelsekunde: Export, Profil, Bild, «andere Geräte abmelden»). Ist der Topf leer, antwortet
// der Aufruf 429, und nichts ist geschrieben oder geändert: spend() steht vor dem ersten Schreiben, nach den Prüfungen
// der Eingabe (beim Journal und bei der Bewerbung davor: ihre Prüfungen stehen in ihrem Modul). Hat die Route eine
// eigene Grenze (own: [schlüssel, grenze, absage]), gelten beide, und genommen wird aus beiden oder aus keiner.
// Nicht aus dem Topf, und nie an ihm abgewiesen: das Abmelden (dieses Gerät, andere Geräte, ein einzelnes, alle) und das
// Löschen des Kontos. Wer eine fremde Sitzung in der Hand hat, könnte sonst den Topf leeren und der Person damit für
// eine Stunde nehmen, was sie gegen ihn tun kann. Diese Aufrufe schreiben nur dann eine Zeile, wenn wirklich eine
// Sitzung endete: ihre Zahl hängt so an der Zahl der Anmeldungen, und die hat ihre eigenen Grenzen.
const TOO_MANY_CHANGES = "too many changes this hour; try again later";
const budget = (actor) => ["acct:" + actor.id, isTeam(actor) ? LIMITS.team : LIMITS.account];
function spend(ctx, own = null) {
  const [key, limit, refusal] = own || [];
  const full = limits.take(own ? [[key, limit], budget(ctx.actor)] : [budget(ctx.actor)]);
  if (full) throw new HttpError(429, own && full === key ? refusal : TOO_MANY_CHANGES);
}
// Etwas zurücknehmen (privat stellen, löschen, die Seite ausschalten, einen Vorschlag zurückziehen, den Namen, eine Mitwirkende, einen Dienst oder ein Modul des Katalogs wegnehmen) zählt, solange Platz ist, und wird nie abgewiesen: jeder
// solche Aufruf braucht etwas, das ein gezählter Aufruf öffentlich gemacht oder angelegt hat, ihre Zahl hängt also am Topf.
const spendUndo = (ctx) => { limits.take([budget(ctx.actor)]); };
// Schlüssel einer Adresse für die Stundengrenze: ohne «+zusatz» vor dem @ (2026-12-27, Audit Fund 5). «box+1@» bis
// «box+99@» landen im selben Postfach, zählten aber je für sich. Nur der Schlüssel; die Adresse bleibt, wie sie ist.
const mailbox = (email) => "email:" + String(email).replace(/\+[^@]*@/, "@");
// Bei der Anmeldung zählen die Adressen mit «+zusatz» zusammen, aber nicht mit der Adresse ohne (sechste Prüfung, F1): wer drei Links
// für «box+a@», «box+b@» und «box+c@» verlangte, sperrte «box@» aus, ohne dass dort ein einziger Link angekommen war.
const signinBox = (email) => "signin:" + (email.includes("+") ? mailbox(email) : email);
setInterval(aside("limiter", () => { limits.sweep(); searches.sweep(); }), 600e3).unref();

// Die Form dessen, was vom Mailskript über einen Fehler in Kette und Protokoll darf: ein Klassenname, dahinter höchstens
// die Zahl des Mailservers. Ein grosser Anfangsbuchstabe: Adressen kommen hier nur klein geschrieben an.
const MAIL_FAILURE = /^[A-Z][A-Za-z0-9_]{0,60}(?: [1-5][0-9]{2})?$/;
// replyTo (2026-11-16): nur das Kontaktformular setzt es, damit «Antworten» im Postfach zur anfragenden Person führt.
// Das Versprechen wird nie abgelehnt (vierte Runde, N3). Lässt sich der Mailbefehl gar nicht starten, dann wirft
// spawn() selbst (kein Speicher), oder es gibt die drei Ströme nicht (keine freie Dateinummer): das ist ein
// gescheiterter Brief wie jeder andere, mit seiner Zeile im Protokoll, und kein Wurf an einer Stelle, an der niemand
// ihn fängt. Der Aufschub um einen Umlauf lässt dem «error» des Prozesses den Vortritt: er nennt den Grund.
function mail(to, subject, text, replyTo) {
  return new Promise((resolve) => {
    let err = "", settled = false;
    // Ein gescheiterter Brief hinterlässt nur seine Art (2026-12-27, dritte Runde, E4). Das Mailskript nennt bei einem
    // Fehler eine Zeile: die Klasse des Fehlers und, wo der Mailserver eine Zahl nannte, diese («SMTPRecipientsRefused
    // 550»). Nur genau diese Form kommt in die Kette («… mail failed: …») und ins Protokoll; alles andere wird «send
    // failure». Vorher stand hier der Wortlaut des Mailservers, um Adressen bereinigt (zweite Runde, D2): ein Empfänger
    // mit Buchstaben ausserhalb von ASCII kommt von Python aber als «\x..» zurück, und Stücke davon blieben stehen.
    const done = (code, said) => {
      if (settled) return; settled = true;
      const line = String(said == null ? "" : said).replace(/\r?\n$/, "");
      const err = line === "" ? "" : MAIL_FAILURE.test(line) ? line : "send failure";
      if (code !== 0) log({ ev: "mail.failed", code, err: err || String(code) });
      resolve({ ok: code === 0, code, err });
    };
    try {
      const p = spawn("python3", [MAIL], { stdio: ["pipe", "pipe", "pipe"] });
      p.on("error", e => done(-1, e && e.code));
      p.on("close", code => done(code, err));
      p.stderr.on("data", d => { if (err.length < 4000) err += d; });
      p.stdin.on("error", () => {});
      p.stdin.end(JSON.stringify(replyTo ? { to, subject, text, reply_to: replyTo } : { to, subject, text }));
    } catch (e) { setImmediate(() => done(-1, e && e.code)); }
  });
}

// Eine fertige Mail aus mails.mjs ({ subject, text }) verschicken.
const deliver = (to, m, replyTo) => mail(to, m.subject, m.text, replyTo);

// Die einreichende Person erfährt jede Entscheidung mit ihrer Begründung.
// Wortlaut in mails.mjs, Sprache aus dem Konto (i18n, 2026-12-01).
// Nicht unter der Stundengrenze der übrigen Briefe (2026-12-27, zweite Runde, C8): war sie erreicht (sechzig anonyme
// Formulare genügen), fiel dieser Brief still weg, ohne Zeile in der Kette, während die Seite «Every decision comes
// to you by mail» verspricht. Ein Entscheid ist eine Handlung des Teams, kein Formular, das jeder beliebig oft schickt.
// Scheitert der Brief doch, steht es in der Kette.
function notify(submitter, c, what, reason, url) {
  if (!submitter || !submitter.email) return;
  const m = compose(what === "taken back" ? "takenBack" : "decision", submitter.ui_lang, { name: submitter.name, id: c.id, title: c.title, what, reason, url, site: PUBLIC });
  later("decision.mail", mail(submitter.email, m.subject, m.text), r => {
      auditAppend(db, { kind: "decision.mail", actor_id: null, resource: "contribution:" + c.id, text: r.ok ? `${what}: decision mail sent` : "decision mail failed: " + (r.err || r.code) });
    });
}

// ---- Routen ---------------------------------------------------------------
const routes = new Map();

routes.set("GET /api/healthz", (ctx) => {
  // Die Zählung ist die Probe: «SELECT 1» läse nichts aus der Datei, und ausserhalb des try ergab ihr Scheitern 500 (2026-12-27, Fund D6).
  let n = null; try { n = db.prepare("SELECT COUNT(*) AS n FROM migrations").get().n; } catch { /* antwortet nicht: 503 */ }
  const dbOk = n !== null;
  send(ctx.res, dbOk ? 200 : 503, { ok: dbOk, db: dbOk ? "ok" : "fail", migrations: n });
});

routes.set("GET /api/me", (ctx) => {
  if (!ctx.actor) return send(ctx.res, 401, { error: "no actor" });
  const a = ctx.actor, app = a.kind === "email" ? currentApplication(db, a.id) : null;
  send(ctx.res, 200, { id: a.id, kind: a.kind, email: a.email, name: a.name, created: a.created, roles: [...a.roles], standing: standingOf(a.roles), slug: slugOf(db, a),
    ui_lang: a.ui_lang || null,   // Sprache der Oberfläche (i18n, 2026-12-01); null heisst Englisch
    public_page: !!a.public_page,   // die öffentliche Seite: aus, bis die Person sie einschaltet (027)
    hold: a.kind === "email" ? holdView(holdOf(db, a.id)) : null,   // hält das Team zurück, was öffentlich ist: seit wann und warum (029)
    profile: { org: a.org || "", role: a.role || "", about: a.about || "", bio: a.bio || "", place: a.place || "", contact: a.contact_email || "", website: a.website || "", langs: a.langs || [] },
    text_lang: a.text_lang || null, texts: a.kind === "email" ? readTexts(db, a.id) : {},   // about, bio und place oben sind die Hauptfassung; ihre Sprache (null: nie gesagt) und die weiteren Fassungen (030)
    avatar: a.avatar ? pictureKeyOf(a.id) : null,   // der Schlüssel des Bildes (siehe pictureKey unten); die Seiten hängen ihn als ?v= an
    application: app ? { id: app.id, created: app.created, decided: app.decided, outcome: app.outcome, reason: app.reason } : null });
});

// Ist der Topf der Briefe für diese Stunde leer, wird eine Anfrage, die ohne ihren Brief nichts ausrichtet, abgewiesen,
// bevor irgendetwas gespeichert oder geschrieben ist (2026-12-27, vierte Runde, N1c): der Anmeldelink und der Vorschlag
// ohne Sitzung. Vorher lief beides weiter: jede Anfrage über dem Topf schrieb eine Zeile «mail.capped» in die Kette,
// und der Vorschlag blieb dazu mit einem Platzhalter und einer Zeile liegen (600 von 600 in der Prüfung). Die Zeile
// gibt es jetzt höchstens einmal je Stunde und Art (sign-in, global): sie sagt dem Team, dass der Topf leer war, nicht
// wie oft jemand angeklopft hat. Den Topf nimmt die Route zusammen mit ihren anderen Grenzen (limits.take): alle oder
// keine.
const cappedAt = new Map();
function capped(kind, cap) {
  const now = Date.now();
  if (now - (cappedAt.get(kind) ?? -Infinity) < HOUR) return;
  // Die Stunde erst nach der Zeile (fünfte Prüfung, R10): ist die Datenbank gerade gesperrt, bleibt es bei der Absage, und eine
  // Anfrage nach einer Minute schreibt die Zeile (sechste, F7: jede Absage dazwischen wartete sonst fünf Sekunden, und mit ihr alle).
  try { auditAppend(db, { kind: "mail.capped", actor_id: null, resource: null, text: `${kind} mail cap ${cap}/h reached, verification not sent` }); cappedAt.set(kind, now); }
  catch (e) { cappedAt.set(kind, now - HOUR + 60e3); report("mail.capped")(e); }
}
// Ein Anmeldelink gilt 20 Minuten (OWASP, 2026-09-10), und in dieser Zeit gehen höchstens drei an dasselbe Postfach
// (fünfte Prüfung, R3). Vorher fünf in der Stunde: wer fünf für eine fremde Adresse verlangte, sperrte die Person aus,
// sobald diese Links abgelaufen waren, bis die Stunde um war. Jetzt liegt immer ein gültiger Link im Postfach, oder sie
// bekommt einen neuen.
const SIGNIN_MS = 20 * 60e3, SIGNIN_LINKS = LIMITS.signin * SIGNIN_MS / HOUR;
// Bestätigung anlegen und den Verweis verschicken. Die Adresse kommt nicht in
// die Kette, nur ein Kürzel ihres Hashes. Den Brief hat die Route schon vom Topf der Stunde genommen.
async function startVerification(email, name, purpose, pageLang = null, contributionId = null) {
  const login = purpose === "login";
  const token = newToken(), now = new Date();
  // 2026-09-10 (OWASP): Anmeldelinks 20 Minuten; Bestätigungen zu Vorschlägen bleiben eine Stunde, die Person liest sie später.
  // contribution_id (025): der Verweis zu einem Vorschlag bestätigt nur diesen einen. purpose (026): login, address
  // oder contribution; was der Verweis beim Öffnen darf, hängt daran (GET /api/verify).
  db.prepare("INSERT INTO verifications(email, token_hash, created, expires, name, contribution_id, purpose) VALUES (?,?,?,?,?,?,?)")
    .run(email, sha(token), now.toISOString(), new Date(now.getTime() + (login ? SIGNIN_MS : HOUR)).toISOString(), name || null, contributionId,
         login ? "login" : purpose === "contribution" ? "contribution" : "address");
  const link = `${PUBLIC}${login ? "/me" : "/contribute/status"}?verify=${token}`;
  // Sprache: gibt es zur Adresse schon ein Konto, dessen Wahl; sonst die der Seite, von der die Anfrage kam
  // (ui_lang im Rumpf, i18n 2026-12-01); sonst Englisch.
  const known = db.prepare("SELECT ui_lang FROM actors WHERE email = ?").get(email);
  // Anrede: immer ohne Namen (mails.mjs, zweite Runde, B5). Der Name aus der Anfrage reist mit dem Verweis
  // (022-verify-name.sql) und gilt bei der ersten Bestätigung; in einem Brief steht er nie.
  const m = compose("verify", (known && known.ui_lang) || pageLang, { purpose, link });
  const r = await mail(email, m.subject, m.text);
  auditAppend(db, { kind: "verify.request", actor_id: null, resource: "email:" + sha(email).slice(0, 12),
    text: r.ok ? `verification mail sent (${purpose})` : "verification mail failed: " + (r.err || r.code) });
  return r;
}

// Die Antwort, wo die Bestätigung des Alters fehlt: der Satz, und daneben das Feld age_required (2026-12-27, vierte
// Runde, N9). Die Einladung trug es schon (409); jetzt auch der Vorschlag ohne Sitzung und die Anmeldung (400), damit
// eine Seite das Feld liest und nicht den englischen Satz.
const AGE_FIRST = Object.freeze({ error: "confirm that you are 13 or older", age_required: true });
// Schritt 1: Adresse nennen, Verweis per Mail erhalten. Antwort verrät nicht,
// ob die Adresse bekannt ist.
routes.set("POST /api/verify/request", async (ctx) => {
  const body = await readJson(ctx.req);
  const email = String(body.email || "").trim().toLowerCase();
  const name = line(body.name, 120);
  // Nur noch der Zweck «login» (2026-12-27, zweite Runde, B5): «address» (eine Bestätigung ohne Anmeldung, eine
  // Stunde gültig) benutzte keine Seite; es war ein zweiter Weg, einer fremden Adresse einen Brief mit einem Namen
  // eigener Wahl zu schicken.
  if (body.purpose !== "login") throw new HttpError(400, "purpose must be «login»");
  const purpose = "login";
  if (!EMAIL.test(email) || email.length > 254) throw new HttpError(400, "bad email");
  // Die milde Regel (2026-12-27, dritte Runde, E3): nur die eindeutigen Formen, und die Absage nennt das Stück.
  const nameLink = plainLinkIn(name);
  if (nameLink) throw new HttpError(400, "the name must not contain a link, a web address or an e-mail address: " + looksLike(nameLink));
  ownName(name);
  if (body.age_ok !== true) return send(ctx.res, 400, AGE_FIRST);   // 2026-09-10; nichts davon wird gespeichert
  // Die Anmeldung zählt je Postfach für sich (2026-12-27, zweite Runde, B7). Vorher teilte sie den Topf mit Vorschlag,
  // Anfrage, Kontakt und Einladung: fünf anonyme Formulare unter einer Adresse sperrten der Person die Anmeldung.
  // Dazu der Topf der Anmeldelinks (vierte Runde, N1c): ist er leer, wird hier abgewiesen und nichts geschrieben.
  // Je Anschluss sind es fünf in der Stunde; ab dem sechsten zählt ein Topf von dreissig, den alle Anschlüsse teilen
  // (fünfte Prüfung, 2): eine Klasse hinter einem Anschluss meldet sich miteinander an, und ein einzelner Anschluss
  // braucht doch nie alle sechzig Briefe der Stunde auf.
  const box = signinBox(email), link = "link:" + ctx.wide, both = [[box, SIGNIN_LINKS, SIGNIN_MS], ["mail:signin", SIGNIN_CAP]];
  let full = limits.take([...both, [link, LIMITS.visitor]]);
  if (full === link) full = limits.take([...both, ["mail:signin-more", LIMITS.signinMore]]);
  if (full === box) return send(ctx.res, 429, { error: "three sign-in links went to this address within 20 minutes; open the newest one, or try again later", reason: "address" });
  if (full === "mail:signin") { capped("sign-in", SIGNIN_CAP); throw new HttpError(429, "too many sign-in requests this hour; try again later"); }
  if (full) throw new HttpError(429, "too many requests");
  const r = await startVerification(email, name, purpose, parseUiLang(body.ui_lang) || null);
  // Was nicht hinausging, zählt nicht für die Adresse (sechste Prüfung, F3): sonst hiess es nach drei Fehlern «open the newest one».
  // Auch nicht für die sechzig der Stunde (Nachprüfung, S3): nach einem Ausfall der Mail wären sonst alle bis zu einer Stunde ausgesperrt.
  // Für den Anschluss zählt es weiter; einer allein kommt so auf höchstens 35 Versuche.
  if (!r.ok) { limits.back(box); limits.back("mail:signin"); throw new HttpError(502, "mail failed"); }
  send(ctx.res, 202, { ok: true, sent: true });
});

// Schritt 2: der Verweis wird geöffnet; die Adresse gilt, der Akteur entsteht. Der Verweis ist danach verbraucht.
// Was er darüber hinaus tut, hängt an seinem Zweck (026, 2026-12-27, Audit Fund 9): eine Zugangsmarke geben nur die
// Anmeldung und die Einladung. «Adresse bestätigen» und die Bestätigung eines Vorschlags bestätigen; vorher gaben
// auch sie eine Sitzung für 30 Tage, mit einer Stunde Laufzeit statt 20 Minuten und ohne die Altersfrage.
routes.set("GET /api/verify", (ctx) => {
  const token = String(ctx.query.get("token") || "");
  if (!token) throw new HttpError(400, "token missing");
  const row = db.prepare("SELECT * FROM verifications WHERE token_hash = ?").get(sha(token));
  const nowIso = new Date().toISOString();
  // reason sagt der Seite, warum ein Verweis nicht mehr geht (zweite Runde, C12): jede Art bekommt dort ihren eigenen Satz.
  if (!row || row.used || row.expires <= nowIso) return send(ctx.res, 410, { error: "link invalid or expired", reason: !row ? "unknown" : row.used ? "used" : "expired" });
  const purpose = row.purpose || "address";   // eine Zeile ohne Zweck bestätigt nur
  const session = purpose === "login" || purpose === "invite";
  // Eine Einladung ist nichtig, sobald die Adresse ein Konto hat: sie gilt sieben Tage, und wer sich inzwischen selbst
  // registriert hat, soll in seinem Postfach keinen zweiten, lange gültigen Schlüssel zum Konto liegen haben.
  if (purpose === "invite" && db.prepare("SELECT 1 FROM actors WHERE email = ? AND confirmed IS NOT NULL").get(row.email)) {
    db.prepare("UPDATE verifications SET used = ? WHERE id = ?").run(nowIso, row.id);
    return send(ctx.res, 410, { error: "this invitation is void: the address has an account now; ask for a sign-in link instead", reason: "void" });
  }
  // Eine Einladung, die hier ankommt, legt ein neues Konto an: dafür braucht es dieselbe Bestätigung des Alters wie im
  // Anmeldeformular (2026-12-27, zweite Runde, B2; vorher entstand das Konto ohne die Frage). Ohne «age_ok=1» ist der
  // Verweis nicht verbraucht: /me stellt die Frage und ruft noch einmal. Nichts davon wird gespeichert.
  if (purpose === "invite" && ctx.query.get("age_ok") !== "1") return send(ctx.res, 409, AGE_FIRST);
  db.exec("BEGIN IMMEDIATE");
  let actor, existed = false;
  try {
    db.prepare("UPDATE verifications SET used = ? WHERE id = ?").run(nowIso, row.id);
    actor = db.prepare("SELECT * FROM actors WHERE email = ?").get(row.email);
    // Das Konto entsteht mit der ersten Bestätigung (2026-12-27, Audit Fund 1): eine Zeile ohne confirmed ist nur der
    // Platzhalter eines offenen Vorschlags. existed heisst darum «war schon bestätigt», nicht «die Zeile gab es».
    existed = !!(actor && actor.confirmed);
    if (!actor) {
      const id = db.prepare("INSERT INTO actors(kind, email, name, created, confirmed) VALUES ('email', ?, ?, ?, ?)").run(row.email, row.name || null, nowIso, nowIso).lastInsertRowid;
      actor = db.prepare("SELECT * FROM actors WHERE id = ?").get(id);
    } else if (!actor.confirmed) {
      // Erste Bestätigung: es gilt der Name dieses Verweises. Später nie mehr: sonst benennt, wer für eine fremde
      // Adresse einen Verweis mit einem Namen seiner Wahl anfordert, ein bestehendes Konto. Ein Name, der schon an
      // der Zeile steht, gilt nicht (zweite Runde, B4; vorher COALESCE(name, …)): an einer nie bestätigten Zeile kann
      // er nur von älterem Code stammen, also aus einem Formular, das jeder für jede Adresse ausfüllen konnte.
      db.prepare("UPDATE actors SET confirmed = ?, name = ? WHERE id = ?").run(nowIso, row.name || null, actor.id);
      actor = db.prepare("SELECT * FROM actors WHERE id = ?").get(actor.id);
    }
    // Ein Konto ohne Sprache nimmt die der Seite, auf der der Verweis aufgeht (2026-12-28, Fund von COM). Vorher bekam eine nur, wer
    // angemeldet den Umschalter drückte: wer sich auf Deutsch registrierte, erhielt jeden späteren Brief auf Englisch. Die Seite schickt sie
    // nur, wenn sie nicht englisch ist; ein Konto, das eine Sprache hat, behält sie.
    const pageLang = parseUiLang(ctx.query.get("ui_lang"));
    if (!actor.ui_lang && pageLang && pageLang !== "en") { db.prepare("UPDATE actors SET ui_lang = ? WHERE id = ?").run(pageLang, actor.id); actor.ui_lang = pageLang; }
    db.exec("COMMIT");
  } catch (e) { db.exec("ROLLBACK"); throw e; }
  if (purpose === "login") limits.back(signinBox(row.email));   // ein benutzter Link zählt nicht mehr (F3): wer sich an vier Geräten anmeldet, bekommt vier
  auditAppend(db, { kind: "verify.ok", actor_id: actor.id, resource: "actor:" + actor.id, text: "email confirmed" });
  // Einladungen (2026-09-09): die älteste offene Einladung an diese Adresse gilt als angenommen.
  const inv = db.prepare("SELECT id, inviter_id FROM invites WHERE email = ? AND accepted IS NULL ORDER BY id LIMIT 1").get(actor.email);
  if (inv) {
    db.prepare("UPDATE invites SET accepted = ?, accepted_id = ? WHERE id = ?").run(nowIso, actor.id, inv.id);
    auditAppend(db, { kind: "invite.accepted", actor_id: actor.id, resource: "actor:" + inv.inviter_id, text: `invitation #${inv.id} accepted` });
  }
  // Der Vorschlag, zu dem dieser Verweis verschickt wurde, gilt jetzt als eingereicht; nur dieser (025). Vorher
  // bestätigte jeder Verweis, auch eine gewöhnliche Anmeldung, alles, was unter der Adresse wartete: also auch, was
  // ein Fremder dort abgelegt hatte.
  const pending = row.contribution_id ? db.prepare("SELECT id, title, area FROM contributions WHERE id = ? AND actor_id = ? AND status = 'received'").all(row.contribution_id, actor.id) : [];
  for (const c of pending) {
    db.prepare("UPDATE contributions SET status = 'confirmed', confirmed = ? WHERE id = ?").run(nowIso, c.id);
    auditAppend(db, { kind: "contribution.confirmed", actor_id: actor.id, resource: "contribution:" + c.id, text: "confirmed by email link" });
    // Das Team erfährt es im Postfach: ein bestätigter Beitrag wartet auf Prüfung.
    const im = inbox("confirmed", { name: actor.name, email: actor.email, id: c.id, title: c.title, area: c.area, site: PUBLIC });
    if (!limited("mail:global", MAIL_CAP)) later("review.mail", mail(INBOX, im.subject, im.text),
      r => auditAppend(db, { kind: "review.mail", actor_id: null, resource: "contribution:" + c.id, text: r.ok ? "inbox notified of confirmed contribution" : "inbox mail failed: " + (r.err || r.code) }));
  }
  const t = session ? issueToken(db, actor.id) : null;
  // Hinweis (2026-09-10): ein bestehendes Konto erfährt jede neue Anmeldung per Mail, mit dem Weg zum Abmelden.
  // An keiner Stundengrenze mehr (2026-12-27, Audit Fund 5): wer die gemeinsame Grenze aufbrauchte, schaltete damit auch
  // diesen Hinweis ab. Er antwortet auf genau einen Verweis, und jeder Verweis ist schon gezählt worden.
  if (session && existed && actor.email) {
    // Die Herkunft grob, bei IPv4 und bei IPv6 (dritte Runde, E11; coarseOrigin in mails.mjs).
    const m = compose("signin", actor.ui_lang, { name: actor.name, when: nowIso, from: coarseOrigin(ctx.ip), site: PUBLIC });
    later("signin.mail", mail(actor.email, m.subject, m.text),
      r => auditAppend(db, { kind: "signin.mail", actor_id: actor.id, resource: "actor:" + actor.id, text: r.ok ? "sign-in notice sent" : "sign-in notice failed: " + (r.err || r.code) }));
  }
  const roles = rolesOf(db, actor.id);
  // Ohne Sitzung steht in der Antwort nur, was der Verweis getan hat: welchen Vorschlag er bestätigt hat, nichts über das Konto.
  send(ctx.res, 200, { ok: true, token: t ? t.token : null, expires: t ? t.expires : null, confirmed: pending.length,
    proposal: pending.length ? { id: pending[0].id, title: pending[0].title } : null,
    actor: t ? { id: actor.id, email: actor.email, name: actor.name, created: actor.created, roles: [...roles], standing: standingOf(roles) } : null });
});

// Nur prüfende Rolle und Eigentümer: die Kette nachrechnen.
routes.set("GET /api/audit/verify", (ctx) => {
  if (!can(ctx.actor, "decide")) throw new HttpError(ctx.actor ? 403 : 401, "not allowed");
  send(ctx.res, 200, auditVerify(db));
});

// ---- Beiträge (Phase 3) ----------------------------------------------------
// Die Zeile, an der ein Vorschlag hängt. Gibt es zur Adresse noch keine, entsteht ein Platzhalter ohne Namen und
// ohne confirmed: kein Konto, keine Seite, nach sieben Tagen ohne Bestätigung weg. Ein Name wird hier nie gesetzt
// (2026-12-27, Audit Fund 1): bis dahin legte jeder, der eine Adresse kannte, unter ihr ein benanntes Konto an oder
// gab einem bestehenden ohne Namen einen. Der eingetippte Name reist mit dem Verweis (startVerification).
function actorForEmail(email) {
  let a = db.prepare("SELECT * FROM actors WHERE email = ?").get(email);
  if (!a) {
    const id = db.prepare("INSERT INTO actors(kind, email, created) VALUES ('email', ?, ?)").run(email, new Date().toISOString()).lastInsertRowid;
    a = db.prepare("SELECT * FROM actors WHERE id = ?").get(id);
  }
  return a;
}
const asResource = c => ({ kind: "contribution", actor_id: c.actor_id, status: c.status });
function publicRow(c, full) {
  const r = { id: c.id, kind: c.kind, status: c.status, title: c.title, area: c.area, org_id: c.org_id,
              created: c.created, confirmed: c.confirmed, decided: c.decided, reason: c.reason };
  r.trail_ok = c.trail_ok; r.slug = c.slug || null; r.attribution = c.attribution; r.published = c.published; r.published_by = c.published_by;
  if (full) {
    Object.assign(r, { summary: c.summary, files: JSON.parse(c.files_json || "[]"), trail: c.trail_md,
                       records: JSON.parse(c.trail_json || "[]"), actor_id: c.actor_id, decided_by: c.decided_by });
    if (c.status === "admitted" || c.status === "reviewing") { const sub = db.prepare("SELECT * FROM actors WHERE id = ?").get(c.actor_id); if (sub) sub.roles = rolesOf(db, sub.id); r.checks = publishChecks(c, sub); r.checks_say = r.checks.map((x) => say(x)); }   // mit Rollen, sonst meldet das Tor fälschlich «not approved»
  }
  return r;
}
const getContribution = id => db.prepare("SELECT * FROM contributions WHERE id = ?").get(Number(id));

// Öffentlich. Honigfalle bekommt dieselbe Antwort wie ein echter Beitrag.
routes.set("POST /api/contributions", async (ctx) => {
  const body = await readJson(ctx.req);
  const v = validateContribution(body);
  // Die Honigfalle antwortet wie bisher, schreibt aber keine Zeile mehr in die Kette (2026-12-27, dritte Runde, E1). Sie
  // steht vor jeder Grenze, und die Kette ist dauerhaft: 3000 Aufrufe von einer Adresse gaben in gut einer Sekunde
  // 3000 Zeilen, ohne Ende. Was ein Besucher ohne Sitzung sonst an Zeilen auslösen kann, steht hinter der Grenze je Netz.
  if (v.spam) return send(ctx.res, 202, { ok: true, received: true });
  if (!v.ok) throw new HttpError(400, v.error);
  const { email, name, title, area, summary, files, org_id, attribution } = v.value;
  // Ohne Sitzung für diese Adresse schickt der Vorschlag einen Verweis, und wer ihn öffnet, hat ein Konto: also dieselbe
  // Frage wie am Anmeldeformular und am Verweis einer Einladung (2026-12-27, dritte Runde, E13; vorher fragte hier
  // niemand). Vor jeder Grenze und bevor irgendetwas angelegt wird; nichts davon wird gespeichert. Wer mit dieser
  // Adresse angemeldet ist, hat die Frage beim Anmelden beantwortet.
  const own = !!(ctx.actor && ctx.actor.email && ctx.actor.email === email);
  // Der Name aus dem Formular wird der des Kontos: gleich, wenn es angemeldet ist und noch keinen hat, sonst mit dem Verweis.
  if (!own || !ctx.actor.name) ownName(name, own ? ctx.actor : null);
  if (!own && body.age_ok !== true) return send(ctx.res, 400, AGE_FIRST);
  // A proposal carries no record trail (owner 2026-11-01): the device's trail stays on the device.
  // Whatever an older cached page still sends in trail/records/chain is ignored, not stored.
  const trail = "", trailJson = "[]", trailOk = null;
  // Ohne Sitzung für diese Adresse braucht der Vorschlag seinen Brief: der Topf gehört dann zu den Grenzen, und ist er
  // leer, wird hier abgewiesen, bevor ein Platzhalter, ein Vorschlag oder eine Zeile entsteht (vierte Runde, N1c).
  // Mit Sitzung für diese Adresse schreibt er eine Zeile des Kontos: dann gehört dessen Topf dazu (N1b).
  const acct = own ? budget(ctx.actor) : null;
  const full = limits.take([...visitor(ctx), [mailbox(email), LIMITS.mailbox], acct || ["mail:global", MAIL_CAP]]);
  if (full === "mail:global") { capped("global", MAIL_CAP); throw new HttpError(429, "too many proposals this hour; try again later"); }
  if (full) throw new HttpError(429, acct && full === acct[0] ? TOO_MANY_CHANGES : "too many requests");
  const actor = actorForEmail(email);
  // Wer schon eine gültige Marke für dieselbe Adresse trägt, hat sie bestätigt.
  const known = !!(ctx.actor && ctx.actor.id === actor.id);
  // Angemeldet und noch ohne Namen: dann, und nur dann, setzt das Formular ihn gleich (es ist die Person selbst).
  if (known && !actor.name) { db.prepare("UPDATE actors SET name = ? WHERE id = ?").run(name, actor.id); actor.name = name; }
  const now = new Date().toISOString();
  const id = Number(db.prepare(`INSERT INTO contributions(kind, status, actor_id, org_id, title, area, summary, files_json, trail_md, trail_json, trail_ok, created, confirmed, attribution)
    VALUES ('module', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(known ? "confirmed" : "received", actor.id, org_id, title, area, summary, JSON.stringify(files), trail, trailJson, trailOk, now, known ? now : null, attribution).lastInsertRowid);
  // Kette pseudonym (2026-10-31): kein Titel, keine Begründung in audit.text; beides steht auf der Beitragszeile.
  auditAppend(db, { kind: known ? "contribution.confirmed" : "contribution.received", actor_id: actor.id, resource: "contribution:" + id, text: `module contribution (${area})` });
  // Mit Marke eingereicht heisst sofort bestätigt: das Postfach erfährt es hier, nicht erst über den Verweis.
  if (known && !limited("mail:global", MAIL_CAP)) later("review.mail", deliver(INBOX, inbox("submitted", { name: actor.name || name, email, id, title, area, site: PUBLIC })),
    r => auditAppend(db, { kind: "review.mail", actor_id: null, resource: "contribution:" + id, text: r.ok ? "inbox notified of confirmed contribution" : "inbox mail failed: " + (r.err || r.code) }));
  let mailed = null;
  if (!known) mailed = (await startVerification(email, name, "contribution", parseUiLang(body.ui_lang) || null, id)).ok;
  send(ctx.res, 202, { ok: true, id, status: known ? "confirmed" : "received", mail: mailed, trail_ok: trailOk });
});

// Prüfende und Eigentümer sehen die Schlange, alle anderen nur Eigenes.
routes.set("GET /api/contributions", (ctx) => {
  if (!ctx.actor) throw new HttpError(401, "no actor");
  const where = [], args = [];
  const status = ctx.query.get("status");
  if (status) { where.push("status = ?"); args.push(status); }
  if (!can(ctx.actor, "decide") || ctx.query.get("mine") === "1") { where.push("actor_id = ?"); args.push(ctx.actor.id); }   // mine=1: auch das Team nur das Eigene (Statusseite, Konto)
  const rows = db.prepare(`SELECT * FROM contributions ${where.length ? "WHERE " + where.join(" AND ") : ""} ORDER BY created DESC LIMIT 200`).all(...args);
  send(ctx.res, 200, { ok: true, items: rows.map(c => publicRow(c, false)) });
});

const patterns = [];
patterns.push([/^\/api\/contributions\/(\d{1,12})$/, {
  GET: (ctx, [id]) => {
    const c = getContribution(id);
    if (!c) throw new HttpError(404, "not found");
    if (!can(ctx.actor, "read", asResource(c))) throw new HttpError(ctx.actor ? 403 : 401, "not allowed");
    send(ctx.res, 200, { ok: true, item: { ...publicRow(c, true), own: ctx.actor.id === c.actor_id } });
  },
  DELETE: (ctx, [id]) => {
    const c = getContribution(id);
    if (!c) throw new HttpError(404, "not found");
    const own = ctx.actor && ctx.actor.id === c.actor_id, owner = ctx.actor && ctx.actor.roles.has("owner");
    if (!own && !owner) throw new HttpError(ctx.actor ? 403 : 401, "not allowed");
    if (!["received", "confirmed", "reviewing", "withdrawn", "rejected"].includes(c.status)) throw new HttpError(409, "only unpublished, undecided or closed contributions can be deleted");
    spendUndo(ctx);
    db.prepare("DELETE FROM contributions WHERE id = ?").run(c.id);
    auditAppend(db, { kind: "contribution.deleted", actor_id: ctx.actor.id, resource: "contribution:" + c.id, text: own ? "deleted by submitter" : "deleted by owner" });
    send(ctx.res, 200, { ok: true, deleted: c.id });
  },
  PATCH: async (ctx, [id]) => {
    // Erst der Rumpf, dann die Zeile: entscheidet dazwischen jemand anders, galten sonst beide Entscheide (2026-12-27).
    const body = await readJson(ctx.req);
    const c = getContribution(id);
    if (!c) throw new HttpError(404, "not found");
    const submitter = db.prepare("SELECT * FROM actors WHERE id = ?").get(c.actor_id); if (submitter) submitter.roles = rolesOf(db, submitter.id);

    // Ohne Zielzustand: die einreichende Person ändert ihre Wahl zur Namensnennung.
    if (body.status === undefined && body.attribution !== undefined) {
      if (!ctx.actor || ctx.actor.id !== c.actor_id) throw new HttpError(ctx.actor ? 403 : 401, "not allowed");
      if (tokenAgeMs(ctx) > FRESH_MS) { send(ctx.res, 409, { error: "fresh sign-in required: open a new link from your mail on this device, then change it", fresh_required: true }); return; }
      const a = body.attribution === "keep" ? "keep" : "remove";
      if (a === "remove" && c.attribution !== "remove") spendUndo(ctx); else spend(ctx);
      db.prepare("UPDATE contributions SET attribution = ? WHERE id = ?").run(a, c.id);
      auditAppend(db, { kind: "attribution", actor_id: ctx.actor.id, resource: "contribution:" + c.id, text: "attribution set to " + a });
      return send(ctx.res, 200, { ok: true, item: publicRow(getContribution(c.id), true) });
    }

    const target = String(body.status || "");
    const action = actionFor(c.status, target);
    if (!action) throw new HttpError(409, `no transition ${c.status} → ${target || "?"}`);
    if (!can(ctx.actor, action, asResource(c))) throw new HttpError(ctx.actor ? 403 : 401, "not allowed");
    // «reviewing» ist ein Schritt, kein Entscheid (2026-12-27, Textprüfung T11): es geht kein Brief hinaus, also braucht es
    // keinen Grund, und ein mitgeschickter wird nicht aufbewahrt. Vorher stand er auf der Statusseite der Person.
    const step = target === "reviewing", reason = step ? "" : String(body.reason || "").trim();
    if (!step && (action === "decide" || action === "publish") && reason.length < 3) throw new HttpError(400, "reason required");
    if (reason.length > TEXT.reason) throw new HttpError(400, `the reason has at most ${TEXT.reason} characters`);
    const now = new Date().toISOString();

    if (target === "published") {
      // Das Tor: erst die Prüfungen, dann die zweite Lesung, dann der Katalog.
      const fails = publishChecks(c, submitter);
      if (fails.length) throw new HttpError(409, "publication blocked: " + fails.join("; "));
      const oneStep = c.status === "reviewing";   // 2026-09-09: Annahme und Veröffentlichung in einem Schritt
      const sameReviewer = oneStep || c.decided_by === ctx.actor.id;
      if (sameReviewer && FOUR_EYES) throw new HttpError(409, "second reading required: the same actor admitted this contribution");
      spend(ctx);
      // Erst die Sperre der Datenbank, dann die Datei (2026-12-27): war sie belegt, stand das Modul schon im Katalog, der Vorschlag
      // galt weiter als offen, und der zweite Versuch schrieb einen zweiten Eintrag.
      let r = null; db.exec("BEGIN IMMEDIATE");
      try {
        r = appendEntry("modules", entryFor(c, submitter));
        db.prepare(`UPDATE contributions SET status = 'published', published = ?, published_by = ?, slug = ?, reason = ?,
                    decided = COALESCE(decided, ?), decided_by = COALESCE(decided_by, ?) WHERE id = ?`)
          .run(now, ctx.actor.id, r.slug, reason, now, ctx.actor.id, c.id);
        db.prepare("INSERT OR IGNORE INTO module_contributors(slug, actor_id, added, added_by) VALUES (?,?,?,?)").run(r.slug, c.actor_id, now, ctx.actor.id);
        db.exec("COMMIT");
      } catch (e) { db.exec("ROLLBACK"); if (r) { try { removeEntry("modules", r.slug); } catch { /* der Fehler unten sagt es */ } } throw e; }
      if (oneStep) auditAppend(db, { kind: "contribution.admitted", actor_id: ctx.actor.id, resource: "contribution:" + c.id, text: "admitted and published in one step (reason on the contribution)" });
      auditAppend(db, { kind: "publish", actor_id: ctx.actor.id, resource: "contribution:" + c.id,
        text: `published as modules/${r.slug}` + (sameReviewer ? " (no second reading: same actor admitted and published)" : "") + " (reason on the contribution)" });
      notify(submitter, c, "published", reason, `${PUBLIC}/modules/${r.slug}`);
      return send(ctx.res, 200, { ok: true, second_reading: !sameReviewer, item: publicRow(getContribution(c.id), true) });
    }
    if (c.status === "published" && target === "admitted") {
      const back = lift(() => takeBack(db, c, reason, ctx.actor.id));   // derselbe Weg wie auf der Maschine (gate.mjs)
      spendUndo(ctx);
      if (back.erased) return send(ctx.res, 200, { ok: true, item: null, deleted: c.id });   // das Konto gibt es nicht mehr: niemand bekommt einen Brief
      notify(submitter, c, "taken back", back.reason, null);
      return send(ctx.res, 200, { ok: true, item: publicRow(getContribution(c.id), true) });
    }

    const final = ["admitted", "rejected", "withdrawn"].includes(target);
    if (target === "withdrawn") spendUndo(ctx); else spend(ctx);
    db.prepare(`UPDATE contributions SET status = ?, decided = COALESCE(?, decided), decided_by = COALESCE(?, decided_by),
                reason = COALESCE(?, reason) WHERE id = ?`).run(target, final ? now : null, final ? ctx.actor.id : null, reason || null, c.id);
    auditAppend(db, { kind: "contribution." + target, actor_id: ctx.actor.id, resource: "contribution:" + c.id,
      text: (action === "withdraw" ? "withdrawn by submitter" : target) + (reason ? " (reason on the contribution)" : "") });
    if (target === "admitted" || target === "rejected") notify(submitter, c, target, reason, null);
    send(ctx.res, 200, { ok: true, item: publicRow(getContribution(c.id), true) });
  },
}]);

// ── Module (2026-09-09): Beitragende bearbeiten ihre veröffentlichten Module, ein
// Modul kann mehrere Beitragende haben, jedes Konto kann einem Modul einen Punkt geben.
const MODULE_STATES = ["idea", "development", "finished"];
const SLUG_RE = /^[a-z0-9-]{1,80}$/;
function moduleEntry(slug) { return (((readCatalogue().modules || {}).list) || []).find(x => x.slug === slug) || null; }
function contributorsOf(slug) {
  return db.prepare("SELECT a.id, a.name FROM module_contributors m JOIN actors a ON a.id = m.actor_id WHERE m.slug = ? ORDER BY m.added").all(slug);
}
function pointsCount(slug) { return db.prepare("SELECT COUNT(*) n FROM points WHERE slug = ?").get(slug).n; }
function moduleView(slug, e) {
  return { slug, title: e.title, who: e.who || "", lede: e.lede || "", about: e.about || "", note: e.note || "", meta: e.meta || "", state: e.state || "development",
           track: e.track || "", area: e.area || "", updated: e.updated || "", by: e.by || "", facts: Array.isArray(e.facts) ? e.facts : [], gets: Array.isArray(e.gets) ? e.gets : [],
           contributors: contributorsOf(slug), points: pointsCount(slug), url: `${PUBLIC}/modules/${slug}` };
}
// Was ein zurückgehaltenes Konto (029) nicht kann, bis das Team es freigibt (Prüfung vom 2026-12-27, F3): einladen, und den
// Text eines veröffentlichten Moduls ändern. Es waren die zwei Wege, auf denen seine eigenen Worte weiter zu Fremden kamen,
// der eine als Brief der Plattform, der andere als Karte im Katalog. Alles andere bleibt ihm. Sein Name an einem Modul
// gehört dazu; ist er selbst das Ärgernis, nimmt das Team das Modul zurück.
function notOnHold(ctx, what) {
  if (holdOf(db, ctx.actor.id)) throw new HttpError(403, "the team keeps your account out of public view; until it lifts the hold, " + what);
}
// Bearbeiten darf, wer als Beitragende eingetragen ist, und das Team — seit 2026-09-09 auch bei
// Originalen des Katalogs (der Eintrag muss als striktes JSON dastehen; updateEntry prüft das).
function moduleAccess(ctx, slug) {
  if (!ctx.actor) throw new HttpError(401, "no actor");
  if (!SLUG_RE.test(slug)) throw new HttpError(404, "module not found");
  const mine = db.prepare("SELECT 1 FROM module_contributors WHERE slug = ? AND actor_id = ?").get(slug, ctx.actor.id);
  if (!mine && !can(ctx.actor, "publish")) throw new HttpError(403, "not a contributor of this module");
  const e = moduleEntry(slug);
  if (!e) throw new HttpError(404, "module not found");
  if (e.track === "onrequest") throw new HttpError(409, "area description, not a module: the team edits it in the console");
  return e;
}
function refreshBy(slug) {
  const names = contributorsOf(slug).map(c => c.name).filter(Boolean);
  updateCatalogueEntry("modules", slug, { by: names.join(", ") });
}
routes.set("GET /api/me/modules", (ctx) => {
  if (!ctx.actor) throw new HttpError(401, "no actor");
  const team = can(ctx.actor, "publish");
  const slugs = team ? (((readCatalogue().modules || {}).list) || []).filter(e => e.track !== "onrequest").map(e => e.slug)
                     : db.prepare("SELECT slug FROM module_contributors WHERE actor_id = ? ORDER BY added").all(ctx.actor.id).map(r => r.slug);
  const items = slugs.map(s => { const e = moduleEntry(s); return e ? moduleView(s, e) : null; }).filter(Boolean);
  send(ctx.res, 200, { items, team });
});
patterns.push([/^\/api\/me\/modules\/([a-z0-9-]{1,80})$/, {
  GET: (ctx, [slug]) => { const e = moduleAccess(ctx, slug); send(ctx.res, 200, { item: moduleView(slug, e) }); },
  PATCH: async (ctx, [slug]) => {
    moduleAccess(ctx, slug);
    notOnHold(ctx, "you cannot change the text of a published module");
    const body = await readJson(ctx.req), fields = {};
    if (body.title !== undefined) { const v = whole(body.title, TEXT.title[1], "the title"); if (v.length < 3) throw new HttpError(400, "title too short"); fields.title = v; }   // dieselbe Grenze wie beim Vorschlagen
    if (body.who !== undefined) fields.who = whole(body.who, 160, "the line under the title");
    if (body.lede !== undefined) fields.lede = whole(body.lede, 300, "the lead sentence");
    if (body.about !== undefined) fields.about = whole(body.about, 4000, "the text under «What it is»");
    if (body.note !== undefined) fields.note = whole(body.note, 2000, "the closing note") || null;
    if (body.state !== undefined) { if (!MODULE_STATES.includes(body.state)) throw new HttpError(400, "state unknown"); fields.state = body.state; }
    if (body.meta !== undefined) fields.meta = whole(body.meta, 160, "the footer line") || null;
    if (body.facts !== undefined) {   // Paare [Beschriftung, Wert], höchstens zwölf
      if (!Array.isArray(body.facts) || body.facts.length > 12) throw new HttpError(400, "facts: up to 12 pairs");
      const facts = body.facts.map((f, i) => Array.isArray(f) ? [whole(f[0], 60, `fact ${i + 1}: the label`), whole(f[1], 200, `fact ${i + 1}: the value`)] : null).filter(f => f && f[0] && f[1]);
      fields.facts = facts.length ? facts : null;
    }
    if (body.gets !== undefined) {   // Zeilen «what you get», höchstens acht
      if (!Array.isArray(body.gets) || body.gets.length > 8) throw new HttpError(400, "gets: up to 8 lines");
      const gets = body.gets.map((g, i) => whole(g, 200, `line ${i + 1} under «What you get»`)).filter(Boolean);
      fields.gets = gets.length ? gets : null;
    }
    if (!Object.keys(fields).length) throw new HttpError(400, "nothing to change");
    spend(ctx);
    fields.updated = new Date().toISOString().slice(0, 10);
    lift(() => updateCatalogueEntry("modules", slug, fields));
    auditAppend(db, { kind: "module.edit", actor_id: ctx.actor.id, resource: "module:" + slug, text: "fields: " + Object.keys(fields).join(", ") });
    send(ctx.res, 200, { ok: true, item: moduleView(slug, moduleEntry(slug)) });
  },
}]);
patterns.push([/^\/api\/me\/modules\/([a-z0-9-]{1,80})\/contributors$/, {
  POST: async (ctx, [slug]) => {
    moduleAccess(ctx, slug);
    const body = await readJson(ctx.req);
    const email = String(body.email || "").trim().toLowerCase();
    const a = email ? db.prepare("SELECT id, name FROM actors WHERE email = ?").get(email) : null;
    if (!a) throw new HttpError(404, "no account with this address");
    const roles = rolesOf(db, a.id);
    // roles ist ein Set (zweite Runde, B8): «roles.some» warf, und der Aufruf antwortete für jede Adresse mit einer Zeile 500.
    if (!["contributor", "reviewer", "owner"].some(r => roles.has(r))) throw new HttpError(409, "this account is not approved as contributor yet");
    if (!a.name) throw new HttpError(409, "this account has no name yet");
    spend(ctx);
    db.prepare("INSERT OR IGNORE INTO module_contributors(slug, actor_id, added, added_by) VALUES (?,?,?,?)").run(slug, a.id, new Date().toISOString(), ctx.actor.id);
    lift(() => refreshBy(slug));
    auditAppend(db, { kind: "module.contributor", actor_id: ctx.actor.id, resource: "module:" + slug, text: `contributor added: actor ${a.id}` });
    send(ctx.res, 200, { ok: true, item: moduleView(slug, moduleEntry(slug)) });
  },
}]);
patterns.push([/^\/api\/me\/modules\/([a-z0-9-]{1,80})\/contributors\/(\d{1,12})$/, {
  DELETE: (ctx, [slug, id]) => {
    moduleAccess(ctx, slug);
    if (!db.prepare("SELECT 1 FROM module_contributors WHERE slug = ? AND actor_id = ?").get(slug, Number(id))) throw new HttpError(404, "not a contributor of this module");   // vorher schrieb auch das eine Zeile
    if (db.prepare("SELECT COUNT(*) n FROM module_contributors WHERE slug = ?").get(slug).n <= 1) throw new HttpError(409, "a module keeps at least one contributor");
    spendUndo(ctx);
    db.prepare("DELETE FROM module_contributors WHERE slug = ? AND actor_id = ?").run(slug, Number(id));
    lift(() => refreshBy(slug));
    auditAppend(db, { kind: "module.contributor", actor_id: ctx.actor.id, resource: "module:" + slug, text: `contributor removed: actor ${id}` });
    send(ctx.res, 200, { ok: true, item: moduleView(slug, moduleEntry(slug)) });
  },
}]);
// Beitragende und Punkte je Modul, für die Karten der Modulseite (öffentlich, ohne Konto).
routes.set("GET /api/modules/meta", (ctx) => {
  const items = {};
  // page: ob es zu dieser Person eine öffentliche Seite gibt (027, 029); die Karte verweist nur dann auf /p/<nummer>.
  // kind (028): was diese Seite vorstellt; an einer Organisation steht das Wort dann auch beim Namen am Modul.
  for (const r of db.prepare(`SELECT m.slug, a.id, a.name, ${PAGE_KIND} AS page_kind FROM module_contributors m JOIN actors a ON a.id = m.actor_id ORDER BY m.slug, m.added`).all()) {
    const page = r.page_kind !== null;
    // Die Nummer des Kontos nur, wo es eine öffentliche Seite gibt (zweite Runde, B8): sie ist ihre Adresse, sonst nichts.
    (items[r.slug] = items[r.slug] || { contributors: [], points: 0 }).contributors.push(page ? { id: r.id, name: r.name, page, kind: r.page_kind } : { name: r.name || "", page });
  }
  for (const r of db.prepare("SELECT slug, COUNT(*) n FROM points GROUP BY slug").all()) (items[r.slug] = items[r.slug] || { contributors: [], points: 0 }).points = r.n;
  send(ctx.res, 200, { items });
});
// Punkte: Zählung für alle (auch ohne Konto), Umschalten nur mit Konto.
routes.set("GET /api/points", (ctx) => {
  const counts = Object.fromEntries(db.prepare("SELECT slug, COUNT(*) n FROM points GROUP BY slug").all().map(r => [r.slug, r.n]));
  const mine = ctx.actor ? db.prepare("SELECT slug FROM points WHERE actor_id = ?").all(ctx.actor.id).map(r => r.slug) : [];
  send(ctx.res, 200, { counts, mine });
});
patterns.push([/^\/api\/modules\/([a-z0-9-]{1,80})\/point$/, {
  POST: (ctx, [slug]) => {
    if (!ctx.actor || ctx.actor.kind !== "email") throw new HttpError(401, "sign in to give a point");
    if (!moduleEntry(slug)) throw new HttpError(404, "module not found");
    if (limited("points:" + ctx.actor.id, LIMITS.points)) throw new HttpError(429, "too many changes; try again later");
    const had = db.prepare("SELECT 1 FROM points WHERE slug = ? AND actor_id = ?").get(slug, ctx.actor.id);
    if (had) db.prepare("DELETE FROM points WHERE slug = ? AND actor_id = ?").run(slug, ctx.actor.id);
    else db.prepare("INSERT INTO points(slug, actor_id, created) VALUES (?,?,?)").run(slug, ctx.actor.id, new Date().toISOString());
    send(ctx.res, 200, { ok: true, mine: !had, points: pointsCount(slug) });
  },
}]);

// ── Einladungen (2026-09-09): jedes Konto lädt per Adresse ein. Die Mail trägt einen
// Anmeldelink, der sieben Tage gilt; das Konto entsteht erst, wenn der Link geöffnet wird.
routes.set("GET /api/me/invites", (ctx) => {
  if (!ctx.actor || ctx.actor.kind !== "email") throw new HttpError(ctx.actor ? 403 : 401, "not allowed");
  const items = db.prepare("SELECT id, email, message, created, accepted FROM invites WHERE inviter_id = ? ORDER BY id DESC LIMIT 100").all(ctx.actor.id);
  send(ctx.res, 200, { items });
});
routes.set("POST /api/me/invites", async (ctx) => {
  if (!ctx.actor || ctx.actor.kind !== "email") throw new HttpError(ctx.actor ? 403 : 401, "not allowed");
  notOnHold(ctx, "no invitation goes out in your name");
  if (!ctx.actor.name) throw new HttpError(409, "set your name first; the invitation carries it");
  // Name und Worte stehen im Brief an eine fremde Adresse (2026-12-27, Audit Fund 6): der Name ohne Verweis (ein
  // Name von früher kann noch einen tragen), die Worte ohne Web-Adresse.
  // Hier gilt die strenge Regel (dritte Runde, E2): das Profil speichert einen Namen wie «h.meier» oder «A.ROSSI»,
  // im Betreff eines Briefs an eine fremde Adresse steht er erst, wenn er auch sie besteht. Die Absage nennt das Stück.
  const ownLink = linkIn(ctx.actor.name);
  if (ownLink) throw new HttpError(409, `your name contains a link, a web address or an e-mail address: ${looksLike(ownLink)}; change it first, the invitation carries it`);
  const borrowed = borrowedName(ctx.actor.name, isTeam(ctx.actor));   // ein Name von früher, vor dieser Regel
  if (borrowed) throw new HttpError(409, borrowed + "; change it first, the invitation carries it");
  const body = await readJson(ctx.req);
  const email = String(body.email || "").trim().toLowerCase();
  const message = lines(body.message, 500);   // ohne unsichtbare Zeichen und Steuerzeichen, mit seinen Zeilen (dritte Runde, E10)
  if (!EMAIL.test(email) || email.length > 254) throw new HttpError(400, "bad email");
  const messageLink = webAddressIn(message);
  if (messageLink) throw new HttpError(400, "the message must not contain a link or web address: " + looksLike(messageLink));
  if (email === ctx.actor.email) throw new HttpError(400, "that is your own address");
  // Die Grenze je Konto zählt jeden Versuch, auch den, der mit «already has an account» endet (2026-12-27, Audit
  // Fund 13). Vorher stand sie hinter dieser Antwort, und die liess sich beliebig oft abfragen: als Auskunft, welche
  // Adressen ein Konto haben. Die Grenze je Adresse bleibt hinten, sie gilt den Briefen, und ein Versuch schickt keinen
  // (sonst sperrte, wer eine Adresse fünfmal abfragt, deren Anmeldung für eine Stunde).
  if (limited("invite:" + ctx.actor.id, LIMITS.invitations)) throw new HttpError(429, "too many invitations; try again later");
  if (db.prepare("SELECT 1 FROM actors WHERE email = ? AND confirmed IS NOT NULL").get(email)) throw new HttpError(409, "this address already has an account");
  const recent = db.prepare("SELECT created FROM invites WHERE email = ? AND accepted IS NULL ORDER BY id DESC LIMIT 1").get(email);
  if (recent && Date.now() - Date.parse(recent.created) < 86400e3) throw new HttpError(429, "this address was invited within the last day");
  const acct = budget(ctx.actor);   // die Einladung schreibt eine Zeile des Kontos (N1b)
  const full = limits.take([[mailbox(email), LIMITS.mailbox], ["mail:global", MAIL_CAP], acct]);
  if (full) throw new HttpError(429, full === "mail:global" ? "mail cap reached; try again later" : full === acct[0] ? TOO_MANY_CHANGES : "too many invitations; try again later");
  const token = newToken(), now = new Date();
  db.prepare("INSERT INTO verifications(email, token_hash, created, expires, purpose) VALUES (?,?,?,?,'invite')")
    .run(email, sha(token), now.toISOString(), new Date(now.getTime() + 7 * 86400e3).toISOString());
  // Die eingeladene Adresse hat kein Konto, also keine Sprache: die der einladenden Person.
  const m = compose("invite", ctx.actor.ui_lang, { inviter: ctx.actor.name, message, link: `${PUBLIC}/me?verify=${token}` });   // ohne die Adresse der einladenden Person (E2d)
  const r = await mail(email, m.subject, m.text);
  if (!r.ok) { auditAppend(db, { kind: "invite.failed", actor_id: ctx.actor.id, resource: "email:" + sha(email).slice(0, 12), text: "invitation mail failed: " + (r.err || r.code) }); throw new HttpError(502, "the mail could not be sent"); }
  const id = db.prepare("INSERT INTO invites(inviter_id, email, message, created) VALUES (?,?,?,?)").run(ctx.actor.id, email, message || null, now.toISOString()).lastInsertRowid;
  auditAppend(db, { kind: "invite.sent", actor_id: ctx.actor.id, resource: "email:" + sha(email).slice(0, 12), text: "invitation mailed" });
  send(ctx.res, 200, { ok: true, item: { id, email, message, created: now.toISOString(), accepted: null } });
});

// ── Eigene Dienste (2026-09-10): je Konto eine Liste, geprüft von e14 oder selbst gemeldet.
// Prüfungen, die vom Server aus verbinden, stehen vorerst dem Team allein offen (2026-12-27, dritte Runde, S11;
// services.mjs, outboundForAll): Eigentümer und Prüfende, oder alle Konten mit SVC_OUTBOUND=all. Wem sie nicht
// offenstehen, der legt keine an, ändert und prüft keine (403), und die Prüfuhr lässt seine Einträge aus; das
// Lebenszeichen bleibt für jedes Konto. Die Liste sagt es je Eintrag (paused), statt ein altes Ergebnis zu zeigen.
const SVC_OUTBOUND_ALL = outboundForAll(process.env.SVC_OUTBOUND);
const svcOutbound = (roles) => SVC_OUTBOUND_ALL || roles.has("owner") || roles.has("reviewer");
// open: stehen dem Konto des Eintrags die Prüfungen vom Server aus offen? Ohne Angabe wird es für den Eintrag
// nachgesehen (so in der Liste des Teams, GET /api/services, die Einträge aller Konten zeigt).
const svcRow = (r, open = svcOutbound(rolesOf(db, r.actor_id))) => {
  const hb = r.kind === "webhook" ? heartbeatState(r) : null, paused = !hb && !open;
  const status = hb ? hb.status : paused ? "not checked at present" : (r.last_status || "not checked yet"), m = say(status);
  return { id: r.id, name: r.name, what: r.what || "", group: r.grp, place: r.place, kind: r.kind, interval: r.interval_min,
           target_hint: r.kind === "webhook" ? null : (r.target || "").replace(/^(https?:\/\/[^/]+).*$/, "$1").slice(0, 80),
           state: hb ? hb.state : paused ? "wait" : (r.last_state || "wait"), status, ...(m ? { say: m } : {}),
           checked: r.last_checked, ms: r.last_ms, beat: r.last_beat, created: r.created, paused };
};
const svcOf = (ctx, id) => {
  const r = db.prepare("SELECT * FROM services WHERE id = ? AND actor_id = ?").get(Number(id), ctx.actor.id);
  if (!r) throw new HttpError(404, "service not found");
  return r;
};
// Der Eintrag, wie ihn eine Antwort zeigt, frisch gelesen (2026-12-27, dritte Runde, S9). Zwischen dem ersten Lesen
// und der Antwort liegt ein Warten (die Prüfung, der Rumpf der Anfrage); wurde der Eintrag in dieser Zeit gelöscht,
// gab es bisher keinen mehr zu zeigen, und die Antwort war 500. Jetzt 404 wie für jeden Eintrag, den es nicht gibt.
const svcItem = (id, roles) => {
  const r = db.prepare("SELECT * FROM services WHERE id = ?").get(id);
  if (!r) throw new HttpError(404, "service not found");
  return svcRow(r, svcOutbound(roles));
};
// Höchstens sechs Prüfungen zugleich, für alle Konten zusammen (2026-12-27, zweite Runde, A4): «check now» bekommt
// darüber 429, ein neuer Eintrag wartet auf die Prüfuhr, und die Prüfuhr wartet (wait), bis ein Platz frei wird.
// Liefert false, wenn kein Platz frei war und nicht gewartet wurde.
const svcGate = gate();
async function svcCheckAndStore(r, wait = false) {
  if (r.kind === "webhook") return true;
  // Hier führt jeder Weg zu einer Prüfung durch (neuer Eintrag, «check now», Prüfuhr): steht sie dem Konto des
  // Eintrags nicht offen, wird nichts geprüft und nichts verbunden, wer immer gefragt hat (dritte Runde, S11).
  // Dann null; «check now» antwortet darauf 403.
  if (!svcOutbound(rolesOf(db, r.actor_id))) return null;
  if (!await svcGate.enter(wait)) return false;
  try { await svcCheckNow(r); } finally { svcGate.leave(); }
  return true;
}
async function svcCheckNow(r) {
  // Erst die Uhrzeit, dann die Prüfung (2026-12-27, Audit Fund 3). Vorher stand last_checked erst nach der Prüfung:
  // endete der Dienst mittendrin, blieb das Feld leer, die Prüfuhr nahm denselben Eintrag 20 Sekunden nach jedem
  // Neustart wieder als ersten dran, und ein einziges Ziel hielt den Dienst in der Schleife.
  db.prepare("UPDATE services SET last_checked = ? WHERE id = ?").run(new Date().toISOString(), r.id);
  // Der Zielschutz gilt bei jeder Prüfung (Fund 2): nur für Einträge des Eigentümers darf das Ziel privat sein.
  const res = await runCheck(r, { owner: rolesOf(db, r.actor_id).has("owner") });
  db.prepare("UPDATE services SET last_state = ?, last_status = ?, last_checked = ?, last_ms = ? WHERE id = ?").run(res.state, String(res.status).slice(0, 160), new Date().toISOString(), res.ms | 0, r.id);
}
// Der Schnappschuss der Maschine (tools/services-snapshot.sh, alle zehn Minuten) gehört dem Eigentümer:
// seine Dienste sind seine Dienste. Seit 2026-09-10 nicht mehr als Datei ausgeliefert, sondern hier mitgegeben.
function machineSnapshot() {
  try {
    const raw = readFileSync(join(HERE, "..", "assets", "services.js"), "utf8");
    const a = raw.indexOf("{"), b = raw.lastIndexOf("}");
    const s = JSON.parse(raw.slice(a, b + 1));
    return s && Array.isArray(s.services) ? { host: s.host, read: s.read, services: s.services } : null;
  } catch { return null; }
}
routes.set("GET /api/me/services", (ctx) => {
  if (!ctx.actor || ctx.actor.kind !== "email") throw new HttpError(ctx.actor ? 403 : 401, "not allowed");
  const rows = db.prepare("SELECT * FROM services WHERE actor_id = ? ORDER BY grp, name").all(ctx.actor.id);
  // kinds: was dieses Konto anlegen darf; outbound: ob ihm die Prüfungen vom Server aus offenstehen. Das Formular der
  // Seite richtet sich danach (dritte Runde, S11).
  const open = svcOutbound(ctx.actor.roles);
  send(ctx.res, 200, { items: rows.map((r) => svcRow(r, open)), team: isTeam(ctx.actor), machine: ctx.actor.roles.has("owner") ? machineSnapshot() : null,
    kinds: open ? SVC_KINDS : ["webhook"], outbound: open, groups: SVC_GROUPS, places: SVC_PLACES, intervals: SVC_INTERVALS, max: SVC_MAX });
});
routes.set("POST /api/me/services", async (ctx) => {
  if (!ctx.actor || ctx.actor.kind !== "email") throw new HttpError(ctx.actor ? 403 : 401, "not allowed");
  // Jeder Versuch zählt (2026-12-27, zweite Runde, A4): ein neuer Eintrag löst eine Namensauflösung und eine Prüfung
  // aus, und wer anlegt und wieder löscht, hatte davon bisher beliebig viele.
  if (limited("svc-add:" + ctx.actor.id, SVC_MAX)) throw new HttpError(429, "too many new services this hour");
  const body = await readJson(ctx.req);
  // Erst die Frage, ob das Konto diese Art überhaupt anlegen darf (dritte Runde, S11), vor jeder Namensauflösung:
  // für ein Konto ausserhalb des Teams geht wegen eines solchen Eintrags nichts vom Server hinaus, auch keine Frage
  // an einen Nameserver.
  const p = parseCheck(body.check);
  if (p.kind && p.kind !== "webhook" && !svcOutbound(ctx.actor.roles)) throw new HttpError(403, SVC_TEAM_ONLY);
  const name = whole(body.name, 80, "the name"), what = whole(body.what, 160, "the text under «What it serves»") || null; if (name.length < 2) throw new HttpError(400, "name too short");
  if (p.error) throw new HttpError(400, p.error);
  const owner = ctx.actor.roles.has("owner");
  if (p.host) { const g = await guardTarget(p.host, owner); if (g) throw new HttpError(400, g); }
  // Zählen und Eintragen ohne ein await dazwischen (2026-12-27, zweite Runde, A4). Vorher wurde gezählt, dann auf den
  // Zielschutz gewartet (eine Namensauflösung), dann eingetragen: parallele Anfragen lasen alle dieselbe Zahl und
  // kamen zusammen an der Grenze vorbei.
  const n = db.prepare("SELECT COUNT(*) n FROM services WHERE actor_id = ?").get(ctx.actor.id).n;
  if (n >= SVC_MAX) throw new HttpError(409, `at most ${SVC_MAX} services per account`);
  spend(ctx);
  const grp = SVC_GROUPS.includes(body.group) ? body.group : "Public";
  const place = SVC_PLACES.includes(body.place) ? body.place : isTeam(ctx.actor) ? "via tunnel" : "on site";   // wie die erste Wahl im Formular (T9c)
  const interval = SVC_INTERVALS.includes(Number(body.interval)) ? Number(body.interval) : 60;
  const now = new Date().toISOString();
  let hook = null, hookHash = null;
  if (p.kind === "webhook") { hook = newToken(); hookHash = sha(hook); }
  const id = db.prepare(`INSERT INTO services(actor_id, name, what, grp, place, kind, target, hook_hash, interval_min, created, updated)
                         VALUES (?,?,?,?,?,?,?,?,?,?,?)`).run(ctx.actor.id, name, what, grp, place, p.kind, p.target, hookHash, interval, now, now).lastInsertRowid;
  auditAppend(db, { kind: "service.add", actor_id: ctx.actor.id, resource: "service:" + id, text: `${p.kind} service added` });   // Kette pseudonym (2026-10-31): kein Dienstname (Freitext) in der Kette
  const r = db.prepare("SELECT * FROM services WHERE id = ?").get(id);
  await svcCheckAndStore(r);
  const out = { ok: true, item: svcItem(id, ctx.actor.roles) };
  if (hook) out.hook_url = `${PUBLIC}/api/hooks/${hook}`;   // nur dieses eine Mal im Klartext
  send(ctx.res, 200, out);
});
patterns.push([/^\/api\/me\/services\/(\d{1,12})$/, {
  PATCH: async (ctx, [id]) => {
    if (!ctx.actor || ctx.actor.kind !== "email") throw new HttpError(ctx.actor ? 403 : 401, "not allowed");
    const r = svcOf(ctx, id);
    if (r.kind !== "webhook" && !svcOutbound(ctx.actor.roles)) throw new HttpError(403, SVC_TEAM_ONLY);   // entfernen darf das Konto ihn weiterhin
    const body = await readJson(ctx.req);
    const name = body.name !== undefined ? whole(body.name, 80, "the name") : r.name; if (name.length < 2) throw new HttpError(400, "name too short");
    const what = body.what !== undefined ? (whole(body.what, 160, "the text under «What it serves»") || null) : r.what;
    const grp = body.group !== undefined && SVC_GROUPS.includes(body.group) ? body.group : r.grp;
    const place = body.place !== undefined && SVC_PLACES.includes(body.place) ? body.place : r.place;
    const interval = body.interval !== undefined && SVC_INTERVALS.includes(Number(body.interval)) ? Number(body.interval) : r.interval_min;
    db.prepare("UPDATE services SET name = ?, what = ?, grp = ?, place = ?, interval_min = ?, updated = ? WHERE id = ?").run(name, what, grp, place, interval, new Date().toISOString(), r.id);
    send(ctx.res, 200, { ok: true, item: svcItem(r.id, ctx.actor.roles) });
  },
  DELETE: (ctx, [id]) => {
    if (!ctx.actor || ctx.actor.kind !== "email") throw new HttpError(ctx.actor ? 403 : 401, "not allowed");
    const r = svcOf(ctx, id);
    spendUndo(ctx);
    db.prepare("DELETE FROM services WHERE id = ?").run(r.id);
    auditAppend(db, { kind: "service.remove", actor_id: ctx.actor.id, resource: "service:" + r.id, text: "service removed" });
    send(ctx.res, 200, { ok: true });
  },
}]);
patterns.push([/^\/api\/me\/services\/(\d{1,12})\/check$/, {
  POST: async (ctx, [id]) => {
    if (!ctx.actor || ctx.actor.kind !== "email") throw new HttpError(ctx.actor ? 403 : 401, "not allowed");
    if (limited("svc-check:" + ctx.actor.id, LIMITS.checks)) throw new HttpError(429, "too many checks; the timer keeps checking on its own");
    const r = svcOf(ctx, id), ran = await svcCheckAndStore(r);
    if (ran === null) throw new HttpError(403, SVC_TEAM_ONLY);
    if (!ran) throw new HttpError(429, "six checks are running already; try again in a moment");
    send(ctx.res, 200, { ok: true, item: svcItem(r.id, ctx.actor.roles) });
  },
}]);
patterns.push([/^\/api\/me\/services\/(\d{1,12})\/rotate$/, {
  POST: (ctx, [id]) => {
    if (!ctx.actor || ctx.actor.kind !== "email") throw new HttpError(ctx.actor ? 403 : 401, "not allowed");
    const r = svcOf(ctx, id); if (r.kind !== "webhook") throw new HttpError(409, "only webhooks have an address");
    spend(ctx);
    const hook = newToken(); db.prepare("UPDATE services SET hook_hash = ?, updated = ? WHERE id = ?").run(sha(hook), new Date().toISOString(), r.id);
    auditAppend(db, { kind: "service.rotate", actor_id: ctx.actor.id, resource: "service:" + r.id, text: "webhook address renewed" });
    send(ctx.res, 200, { ok: true, hook_url: `${PUBLIC}/api/hooks/${hook}` });
  },
}]);
// Lebenszeichen: öffentlich, nur die geheime Adresse zählt. GET reicht für einen Cron-Einzeiler.
// Der Schlüssel steht im Pfad dieser Adresse und gehört darum nicht ins Anfrageprotokoll (2026-12-27, dritte Runde,
// S13): bis dahin schrieb das Protokoll den Pfad jeder Anfrage ganz, also jeden Schlüssel bei jeder Meldung im
// Klartext. Wer das Protokoll liest, hätte im Namen jedes Dienstes Lebenszeichen melden können. logPath() schreibt
// «/api/hooks/-», auch für Adressen, die keine gültigen sind (ein Schlüssel mit Tippfehler ist immer noch fast einer).
const logPath = (path) => String(path).replace(/\/api\/hooks\/.*$/is, "/api/hooks/-");
patterns.push([/^\/api\/hooks\/([A-Za-z0-9_-]{20,80})$/, {
  GET: (ctx, [tok]) => hookBeat(ctx, tok, null),
  POST: async (ctx, [tok]) => { let body = {}; try { body = await readJson(ctx.req); } catch {} hookBeat(ctx, tok, body); },
}]);
function hookBeat(ctx, tok, body) {
  const r = db.prepare("SELECT * FROM services WHERE hook_hash = ? AND kind = 'webhook'").get(sha(tok));
  if (!r) throw new HttpError(404, "unknown address");
  if (limited("hook:" + r.id, LIMITS.heartbeats)) throw new HttpError(429, "too many heartbeats");
  const status = body && body.status != null ? String(body.status).trim().slice(0, 120) : (ctx.query.get("status") || "").slice(0, 120);
  db.prepare("UPDATE services SET last_beat = ?, last_status = ?, last_checked = ? WHERE id = ?").run(new Date().toISOString(), status || null, new Date().toISOString(), r.id);
  send(ctx.res, 200, { ok: true, service: r.name, received: new Date().toISOString() });
}
// Prüfuhr: jede Minute, was fällig ist; höchstens drei zugleich, und nur, wo unter den sechs ein Platz frei ist
// (sie wartet darauf). Läuft die vorige Runde noch, fällt diese aus: sonst nähmen zwei Runden dieselben Einträge.
// Einträge von Konten, denen die Prüfungen vom Server aus nicht offenstehen, kommen gar nicht in die Runde (dritte
// Runde, S11): sie blieben sonst für immer fällig und nähmen den Einträgen des Teams die dreissig Plätze einer Runde.
const SVC_DUE = `SELECT * FROM services WHERE kind != 'webhook'${SVC_OUTBOUND_ALL ? "" : " AND actor_id IN (SELECT actor_id FROM roles WHERE role IN ('owner', 'reviewer'))"} ORDER BY last_checked`;
let svcTicking = false;
async function svcTick() {
  if (svcTicking) return;
  svcTicking = true;
  try {
    const now = Date.now();
    const due = db.prepare(SVC_DUE).all()
      .filter(r => !r.last_checked || now - Date.parse(r.last_checked) >= r.interval_min * 60e3).slice(0, 30);
    for (let i = 0; i < due.length; i += 3) await Promise.all(due.slice(i, i + 3).map(r => svcCheckAndStore(r, true).catch(() => {})));
  } catch (e) { console.error("service check failed:", e && e.message); }
  finally { svcTicking = false; }
}
setTimeout(aside("services", () => { setInterval(aside("services", svcTick), 60e3); return svcTick(); }), 20e3);
// Ruhende Konten (2026-09-10): alle 6 Stunden nachsehen; Hinweis per Mail, Löschung wie die Selbstlöschung.
function dormantTick() {
  // Ist die Stundengrenze der Briefe erreicht, geht der Hinweis nicht hinaus: dormantSweep vermerkt das Konto dann
  // nicht und versucht es beim nächsten Durchgang wieder (2026-12-27, zweite Runde; vorher lief die Frist trotzdem).
  dormantSweep(db, new Date(), (a) => limited("mail:global", MAIL_CAP) ? Promise.resolve({ ok: false }) : deliver(a.email, compose("dormant", a.ui_lang, { name: a.name, site: PUBLIC })),
      (a) => eraseActor(a, new Set(), new Set(), "dormant account erased after 27 months without a sign-in"))
    .then((r) => { if (r.noticed || r.erased || r.unsent) console.log("dormant sweep:", JSON.stringify(r)); })
    .catch((e) => { report("dormant")(e); console.error("dormant sweep failed:", e && e.message); });
}
setTimeout(aside("dormant", () => { setInterval(aside("dormant", dormantTick), 6 * 3600e3); dormantTick(); }), 90e3);

function lift(fn) { try { return fn(); } catch (e) { if (e && e.status) throw new HttpError(e.status, e.message); throw e; } }

// Profil: Name (Pflicht vor dem Beitragen), Organisation, Rolle, eine Zeile,
// Website, Sprachen. Nur was mitkommt, wird gesetzt; leer löscht das Feld. Die eine Zeile, der Ort und die Biographie gibt
// es je Sprache (030): welche Fassung ein Aufruf meint, steht in profile-texts.mjs.
const ROLES = ["teacher", "school-head", "student", "parent", "social-worker", "developer", "researcher", "other"];
// Dieselbe Frage an jeder Stelle, an der ein Konto zu seinem Namen kommt: Anmeldung, Vorschlag, Profil. actor: das Konto,
// dessen Name es wird; ohne actor gilt niemand als Team.
function ownName(name, actor = null) { const no = borrowedName(name, isTeam(actor)); if (no) throw new HttpError(400, no); }
routes.set("PATCH /api/me", async (ctx) => {
  if (!ctx.actor) throw new HttpError(401, "no actor");
  if (ctx.actor.kind !== "email") throw new HttpError(403, "not for service actors");
  const body = await readJson(ctx.req);
  const sets = [], vals = [], changed = [];
  if (body.name !== undefined) {   // die milde Regel (dritte Runde, E3): ein Titel hält niemanden vom Speichern ab
    const name = line(body.name, 120), link = plainLinkIn(name);
    if (name.length < 2) throw new HttpError(400, "name too short");
    if (link) throw new HttpError(400, "the name must not contain a link, a web address or an e-mail address: " + looksLike(link));
    ownName(name, ctx.actor);
    sets.push("name = ?"); vals.push(name); changed.push("name");
  }
  if (body.org !== undefined) { sets.push("org = ?"); vals.push(str(body.org, 200) || null); changed.push("org"); }
  if (body.role !== undefined) { const role = str(body.role, 40); if (role && !ROLES.includes(role)) throw new HttpError(400, "role unknown"); sets.push("role = ?"); vals.push(role || null); changed.push("role"); }
  const texts = lift(() => planTexts(db, ctx.actor.id, body)); if (texts) changed.push(...texts.changed);   // about, place, bio, text_lang, texts
  // Öffentliche Kontaktadresse: frei wählbar, darf leer sein, muss aber eine Adresse sein. Die Anmeldeadresse bleibt davon unberührt.
  // Eine bei entrosana trägt nur das Team: der Knopf «Contact contributor» auf der Seite eines Fremden führte sonst zu uns.
  // Nur die Adresse selbst (PUBLIC_MAIL, zweite Durchsicht S3), und nicht gekürzt: aus einer zu langen würde eine andere.
  if (body.contact !== undefined) { const c = str(body.contact, 255), no = c && borrowedMailbox(c, isTeam(ctx.actor)); if (c && (c.length > 254 || !PUBLIC_MAIL.test(c))) throw new HttpError(400, "contact must be an e-mail address"); if (no) throw new HttpError(400, no); sets.push("contact_email = ?"); vals.push(c || null); changed.push("contact"); }
  // Dieselbe Regel wie für die Links (Prüfung vom 2026-12-27, F5): «https://www.schule.example@anderswo.example» zeigte
  // einen Namen und führte zu einem anderen.
  if (body.website !== undefined) { const w = lift(() => httpsLink(body.website, "the website")); sets.push("website = ?"); vals.push(w || null); changed.push("website"); }
  // Die öffentliche Seite (027, 2026-12-27, Audit Fund 10): true schaltet sie ein, false aus. Sie ist die Wahl der Person;
  // ein Name allein macht niemanden mehr öffentlich. Nur true oder false, damit kein Versehen sie einschaltet.
  if (body.public_page !== undefined) { sets.push("public_page = ?"); vals.push(lift(() => yesNo(body.public_page, "public_page"))); changed.push(body.public_page ? "public page on" : "public page off"); }
  // Sprache der Oberfläche (i18n, 2026-12-01): en, de oder es; leer oder null löscht die Wahl.
  if (body.ui_lang !== undefined) { const l = parseUiLang(body.ui_lang); if (l === undefined) throw new HttpError(400, "ui_lang must be one of en, de, es"); sets.push("ui_lang = ?"); vals.push(l); changed.push("ui_lang"); }
  if (body.langs !== undefined) { const l = [...new Set((Array.isArray(body.langs) ? body.langs : []).map(x => String(x).toLowerCase()).filter(x => LANG_CODES.has(x)))].slice(0, MAX_LANGS); sets.push("langs = ?"); vals.push(l.length ? l.join(",") : null); changed.push("langs"); }
  // Eine Sprachfassung wegnehmen, die es nicht mehr gibt (ein zweiter Tab war schneller), ist erledigt und kein Fehler: nichts ändert sich, und die Kette bekommt keine Zeile.
  if (!changed.length && !(texts && texts.named)) throw new HttpError(400, "nothing to change");
  if (changed.length) {
    if (changed.length === 1 && body.public_page === false && ctx.actor.public_page) spendUndo(ctx); else spend(ctx);
    db.exec("BEGIN IMMEDIATE");   // die Felder und die Fassungen in einem Zug: alles oder nichts
    try {
      if (sets.length) db.prepare(`UPDATE actors SET ${sets.join(", ")} WHERE id = ?`).run(...vals, ctx.actor.id);
      if (texts) writeTexts(db, ctx.actor.id, texts);
      db.exec("COMMIT");
    } catch (e) { db.exec("ROLLBACK"); throw e; }
    auditAppend(db, { kind: "profile.update", actor_id: ctx.actor.id, resource: "actor:" + ctx.actor.id, text: "profile fields set: " + changed.join(", ") });
  }
  const a = withRoles(db, db.prepare("SELECT * FROM actors WHERE id = ?").get(ctx.actor.id));
  send(ctx.res, 200, { ok: true, name: a.name, ui_lang: a.ui_lang || null, public_page: !!a.public_page, profile: { org: a.org || "", role: a.role || "", about: a.about || "", bio: a.bio || "", place: a.place || "", contact: a.contact_email || "", website: a.website || "", langs: a.langs || [] }, text_lang: a.text_lang, texts: readTexts(db, a.id) });
});

// Abmelden: nur die vorgelegte Marke wird gelöscht, andere Geräte bleiben angemeldet.
// ── Geräte (2026-09-10): jede Marke ist ein Gerät; Liste, einzeln abmelden, überall abmelden.
const bearerHash = (ctx) => { const a = String(ctx.req.headers["authorization"] || ""); return a.startsWith("Bearer ") ? sha(a.slice(7).trim()) : null; };
function tokenAgeMs(ctx) {
  const h = bearerHash(ctx); if (!h) return Infinity;
  const r = db.prepare("SELECT created FROM actor_tokens WHERE token_hash = ?").get(h);
  return r ? Date.now() - Date.parse(r.created) : Infinity;
}
const FRESH_MS = 15 * 60e3;
routes.set("GET /api/me/devices", (ctx) => {
  if (!ctx.actor || ctx.actor.kind !== "email") throw new HttpError(ctx.actor ? 403 : 401, "not allowed");
  const h = bearerHash(ctx), now = new Date().toISOString();
  const items = db.prepare("SELECT id, token_hash, created, expires, last_used FROM actor_tokens WHERE actor_id = ? AND expires > ? ORDER BY created DESC").all(ctx.actor.id, now)
    .map(r => ({ id: r.id, created: r.created, expires: r.expires, last_used: r.last_used, current: r.token_hash === h }));
  send(ctx.res, 200, { items });
});
routes.set("DELETE /api/me/devices", (ctx) => {
  if (!ctx.actor || ctx.actor.kind !== "email") throw new HttpError(ctx.actor ? 403 : 401, "not allowed");
  const h = bearerHash(ctx), all = ctx.query.get("all") === "1";
  const n = all ? db.prepare("DELETE FROM actor_tokens WHERE actor_id = ?").run(ctx.actor.id).changes
                : db.prepare("DELETE FROM actor_tokens WHERE actor_id = ? AND token_hash != ?").run(ctx.actor.id, h).changes;
  // Kein Topf, und eine Zeile nur, wenn eine Sitzung endete (vierte Runde, N1b; siehe spend()). Vorher schrieb jeder
  // Aufruf «0 device(s) signed out», beliebig oft.
  if (n) auditAppend(db, { kind: "signout.all", actor_id: ctx.actor.id, resource: "actor:" + ctx.actor.id, text: `${n} device(s) signed out${all ? " including this one" : ""}` });
  send(ctx.res, 200, { ok: true, removed: n });
});
patterns.push([/^\/api\/me\/devices\/(\d{1,12})$/, {
  DELETE: (ctx, [id]) => {
    if (!ctx.actor || ctx.actor.kind !== "email") throw new HttpError(ctx.actor ? 403 : 401, "not allowed");
    const n = db.prepare("DELETE FROM actor_tokens WHERE id = ? AND actor_id = ?").run(Number(id), ctx.actor.id).changes;
    if (!n) throw new HttpError(404, "device not found");
    auditAppend(db, { kind: "signout.device", actor_id: ctx.actor.id, resource: "actor:" + ctx.actor.id, text: "one device signed out" });
    send(ctx.res, 200, { ok: true });
  },
}]);
routes.set("DELETE /api/me/token", (ctx) => {
  if (!ctx.actor) throw new HttpError(401, "no actor");
  const m = /^Bearer\s+(\S+)$/i.exec(ctx.req.headers.authorization || "");
  if (!m) throw new HttpError(400, "bearer token required");
  const n = db.prepare("DELETE FROM actor_tokens WHERE token_hash = ? AND actor_id = ?").run(sha(m[1]), ctx.actor.id).changes;
  if (n) auditAppend(db, { kind: "signout", actor_id: ctx.actor.id, resource: "actor:" + ctx.actor.id, text: "token revoked" });   // kein Topf; eine Zeile nur, wenn eine Sitzung endete
  send(ctx.res, 200, { ok: true, revoked: n });
});

// Bewerbung als Beitragende: eine offene je Konto; das Postfach erfährt davon.
routes.set("POST /api/me/apply", async (ctx) => {
  if (!ctx.actor) throw new HttpError(401, "no actor");
  if (!can(ctx.actor, "apply")) throw new HttpError(403, "not allowed");
  const body = await readJson(ctx.req);
  spend(ctx);
  const a = lift(() => openApplication(db, ctx.actor, body.text));
  if (!limited("mail:global", MAIL_CAP)) later("application.mail", deliver(INBOX, inbox("application", { name: ctx.actor.name, email: ctx.actor.email, id: a.id, text: a.text })),
    r => auditAppend(db, { kind: "application.mail", actor_id: null, resource: "application:" + a.id, text: r.ok ? "inbox notified" : "inbox mail failed: " + (r.err || r.code) }));
  send(ctx.res, 202, { ok: true, application: { id: a.id, created: a.created } });
});

// Das Team liest und entscheidet Bewerbungen.
routes.set("GET /api/applications", (ctx) => {
  if (!can(ctx.actor, "decide-application")) throw new HttpError(ctx.actor ? 403 : 401, "not allowed");
  send(ctx.res, 200, { ok: true, items: listApplications(db, ctx.query.get("all") === "1") });
});
patterns.push([/^\/api\/applications\/(\d{1,12})$/, {
  PATCH: async (ctx, [id]) => {
    if (!can(ctx.actor, "decide-application")) throw new HttpError(ctx.actor ? 403 : 401, "not allowed");
    const body = await readJson(ctx.req);
    spend(ctx);
    const { application, applicant } = lift(() => decideApplication(db, id, ctx.actor, String(body.outcome || ""), body.reason));
    if (applicant && applicant.email) {   // wie notify(): der Brief zu einem Entscheid steht unter keiner Stundengrenze (C8)
      const m = compose("application", applicant.ui_lang, { name: applicant.name, outcome: application.outcome, reason: application.reason, site: PUBLIC });
      later("application.mail", mail(applicant.email, m.subject, m.text),
        r => auditAppend(db, { kind: "application.mail", actor_id: null, resource: "application:" + application.id, text: r.ok ? "decision mail sent" : "decision mail failed: " + (r.err || r.code) }));
    }
    send(ctx.res, 200, { ok: true, application });
  },
}]);

// Anfrage: kein Konto, keine Marke. Eingang bleibt 180 Tage, die Mail geht an
// info@; die anfragende Person bekommt eine kurze Bestätigung ohne fremden Text.
routes.set("POST /api/requests", async (ctx) => {
  const body = await readJson(ctx.req);
  if (String(body.website || "").trim()) return send(ctx.res, 202, { ok: true, id: 0 });   // Honigfalle
  const name = line(body.name, 120), email = String(body.email || "").trim().toLowerCase();
  const org = line(body.org, 200), kind = REQUEST_KINDS.includes(body.kind) ? body.kind : "other";
  const moduleSlug = /^[a-z0-9-]{1,80}$/.test(String(body.module || "")) ? String(body.module) : "";
  const text = String(body.text || "").trim().slice(0, 4000);
  if (name.length < 2) throw new HttpError(400, "name missing");
  if (!EMAIL.test(email) || email.length > 254) throw new HttpError(400, "bad email");
  if (text.length < 10) throw new HttpError(400, "text too short");
  // Dazu eine Zahl für alle zusammen (vierte Runde, N1c): eine Anfrage wird auch ohne Brief gespeichert, und wer viele
  // Netze und Postfächer hat, füllte sonst die Tabelle (600 von 600 in der Prüfung).
  // Mit einer Sitzung trägt die Zeile das Konto: dann gehört dessen Topf dazu (N1b).
  const acct = ctx.actor ? budget(ctx.actor) : null;
  const full = limits.take([...visitor(ctx), [mailbox(email), LIMITS.mailbox], ["requests:all", LIMITS.requests], ...(acct ? [acct] : [])]);
  if (full) throw new HttpError(429, acct && full === acct[0] ? TOO_MANY_CHANGES : "too many requests");
  const now = new Date().toISOString();
  const id = db.prepare("INSERT INTO requests(name, email, org, kind, text, created) VALUES (?,?,?,?,?,?)").run(name, email, org || null, kind, text, now).lastInsertRowid;
  auditAppend(db, { kind: "request.received", actor_id: ctx.actor ? ctx.actor.id : null, resource: "request:" + id, text: `${kind} request received` });
  if (!limited("mail:global", MAIL_CAP)) {
    const im = inbox("request", { kind, id, name, email, org, module: moduleSlug, text, site: PUBLIC });
    const box = (kind === "report" || kind === "contribute") ? INBOX : INFO;   // die Bestätigung unten nennt dasselbe Postfach (dritte Runde, E12)
    later("request.mail", mail(box, im.subject, im.text),
      r => { if (r.ok) db.prepare("UPDATE requests SET mailed = ? WHERE id = ?").run(new Date().toISOString(), id);
        auditAppend(db, { kind: "request.mail", actor_id: null, resource: "request:" + id, text: r.ok ? "info inbox notified" : "info mail failed: " + (r.err || r.code) }); });
    // Sprache: hat die Adresse ein Konto, dessen Wahl; sonst die der Seite (ui_lang im Rumpf); sonst Englisch.
    const known = db.prepare("SELECT ui_lang FROM actors WHERE email = ?").get(email);
    const m = compose("requestReceived", (known && known.ui_lang) || parseUiLang(body.ui_lang) || null, { id, phone: PHONE, mailbox: box });
    later("request.confirmation", mail(email, m.subject, m.text));
  }
  send(ctx.res, 202, { ok: true, id });
});

// Kontaktformular von entrosana.com (2026-11-16). Die Seite ist seit dem Umzug statisch; ihr POST /api/contact
// reicht der Host an diesen Dienst durch. Der Brief geht an info@, «Antworten» führt zur Adresse aus dem
// Formular. Gespeichert wird nichts: die Kette bekommt eine Zeile ohne Namen, Adresse und Text. Die Antwort
// wartet auf den Versand, damit die Seite erst «Sent.» zeigt, wenn der Brief wirklich draussen ist.
routes.set("POST /api/contact", async (ctx) => {
  const body = await readJson(ctx.req);
  if (str(body.website, 200)) return send(ctx.res, 200, { ok: true });   // Honigfalle
  const name = line(body.name, 120), email = String(body.email || "").trim().toLowerCase();
  const org = line(body.org, 200), interest = line(body.interest, 120), msg = str(body.msg, 4000);
  if (name.length < 2) throw new HttpError(400, "name missing");
  if (!EMAIL.test(email) || email.length > 254) throw new HttpError(400, "bad email");
  if (!interest) throw new HttpError(400, "interest missing");
  const full = limits.take([...visitor(ctx), [mailbox(email), LIMITS.mailbox], ["mail:contact", CONTACT_CAP], ["mail:global", MAIL_CAP]]);
  if (full) throw new HttpError(429, full.startsWith("mail:") ? "mail cap reached; try again later" : "too many requests");
  const im = inbox("contact", { name, email, org, interest, msg });
  const r = await mail(INFO, im.subject, im.text, email);
  auditAppend(db, { kind: "contact.mail", actor_id: null, resource: null, text: r.ok ? "website form relayed to the info inbox" : "website form mail failed: " + (r.err || r.code) });
  if (!r.ok) throw new HttpError(502, "sending failed");
  send(ctx.res, 200, { ok: true });
});

// Verwaltung (Team): Konten mit Profil und Stand, Anfragen mit Erledigt-Marke.
const isTeam = a => !!(a && (a.roles.has("reviewer") || a.roles.has("owner")));
routes.set("GET /api/actors", (ctx) => {
  if (!isTeam(ctx.actor)) throw new HttpError(ctx.actor ? 403 : 401, "not allowed");
  // page_kind (028): «organisation», wenn die Seite eine vorstellt, ob sie an ist oder nicht. hold (029): zurückgehalten, seit wann und warum.
  // ?lang=de (030): die eine Zeile in dieser Sprache, wo es sie gibt, sonst die der Hauptfassung; about_lang sagt, welche es ist.
  const lang = askedLang(ctx.query.get("lang"));
  const rows = db.prepare(`SELECT a.*, (SELECT x.about FROM actor_texts x WHERE x.actor_id = a.id AND x.lang = ?) about_in, IFNULL((SELECT pk.kind FROM portfolio pk WHERE pk.actor_id = a.id), 'person') page_kind, (SELECT COUNT(*) FROM contributions c WHERE c.actor_id = a.id) contributions,
      (SELECT COUNT(*) FROM applications p WHERE p.actor_id = a.id AND p.decided IS NULL) open_applications,
      (SELECT COUNT(*) FROM actor_tokens t WHERE t.actor_id = a.id AND t.expires > ?) devices,
      (SELECT COUNT(*) FROM invites i WHERE i.inviter_id = a.id) invites_sent,
      (SELECT COUNT(*) FROM invites i WHERE i.inviter_id = a.id AND i.accepted IS NOT NULL) invites_accepted,
      (SELECT COUNT(*) FROM services s WHERE s.actor_id = a.id) services,
      (SELECT COUNT(*) FROM files f WHERE f.actor_id = a.id) files,
      (SELECT COALESCE(SUM(f.size), 0) FROM files f WHERE f.actor_id = a.id) files_bytes FROM actors a ORDER BY a.id`).all(lang, new Date().toISOString());
  send(ctx.res, 200, { ok: true, items: rows.map(r => { const roles = rolesOf(db, r.id); return { id: r.id, kind: r.kind, email: r.email, name: r.name, created: r.created, roles: [...roles], standing: r.kind === "email" ? standingOf(roles) : r.kind,
    about_lang: r.about_in ? lang : r.text_lang || null,
    profile: { org: r.org || "", role: r.role || "", about: r.about_in || r.about || "", bio: r.bio || "", place: r.place || "", contact: r.contact_email || "", website: r.website || "", langs: r.langs ? String(r.langs).split(",").filter(Boolean) : [] },
    contributions: r.contributions, open_applications: r.open_applications, devices: r.devices, invites_sent: r.invites_sent, invites_accepted: r.invites_accepted,
    services: r.services, files: r.files, files_bytes: r.files_bytes, dormant_notice: r.dormant_notice || null, confirmed: r.confirmed || null, public_page: !!r.public_page, page_kind: r.page_kind, hold: holdView(holdOf(db, r.id)) }; }), quota: QUOTA, max_file: MAX_FILE });
});
// Alle Dienste aller Konten fürs Team (2026-09-10), dazu der Schnappschuss der Maschine: die Konsole :8396 zeigt beides.
routes.set("GET /api/services", (ctx) => {
  if (!isTeam(ctx.actor)) throw new HttpError(ctx.actor ? 403 : 401, "not allowed");
  const rows = db.prepare("SELECT s.*, a.email actor_email, a.name actor_name FROM services s JOIN actors a ON a.id = s.actor_id ORDER BY a.id, s.grp, s.name").all();
  send(ctx.res, 200, { ok: true, items: rows.map(r => Object.assign(svcRow(r), { actor_id: r.actor_id, actor_email: r.actor_email, actor_name: r.actor_name, target: r.target })), machine: machineSnapshot() });
});
// Einladungen fürs Team (2026-09-09): wer wen eingeladen hat, und ob die Adresse ein Konto wurde.
routes.set("GET /api/invites", (ctx) => {
  if (!isTeam(ctx.actor)) throw new HttpError(ctx.actor ? 403 : 401, "not allowed");
  const items = db.prepare(`SELECT i.id, i.email, i.message, i.created, i.accepted, i.accepted_id, i.inviter_id, a.name inviter_name, a.email inviter_email
      FROM invites i LEFT JOIN actors a ON a.id = i.inviter_id ORDER BY i.id DESC LIMIT 500`).all();
  send(ctx.res, 200, { ok: true, items });
});
routes.set("GET /api/requests", (ctx) => {
  if (!isTeam(ctx.actor)) throw new HttpError(ctx.actor ? 403 : 401, "not allowed");
  const all = ctx.query.get("all") === "1";
  send(ctx.res, 200, { ok: true, items: db.prepare(`SELECT * FROM requests ${all ? "" : "WHERE handled IS NULL"} ORDER BY id DESC`).all() });
});
patterns.push([/^\/api\/requests\/(\d{1,12})$/, {
  PATCH: async (ctx, [id]) => {
    if (!isTeam(ctx.actor)) throw new HttpError(ctx.actor ? 403 : 401, "not allowed");
    const body = await readJson(ctx.req);
    const r = db.prepare("SELECT * FROM requests WHERE id = ?").get(Number(id));
    if (!r) throw new HttpError(404, "not found");
    const handled = body.handled ? new Date().toISOString() : null;
    spend(ctx);
    db.prepare("UPDATE requests SET handled = ? WHERE id = ?").run(handled, r.id);
    auditAppend(db, { kind: handled ? "request.handled" : "request.reopened", actor_id: ctx.actor.id, resource: "request:" + r.id, text: handled ? "marked handled" : "reopened" });
    send(ctx.res, 200, { ok: true, item: db.prepare("SELECT * FROM requests WHERE id = ?").get(r.id) });
  },
}]);

// Journal: eigene Einträge, öffentlich auf Wunsch. Öffentliches Profil und Suche ohne Marke.
routes.set("GET /api/me/journal", (ctx) => { if (!ctx.actor) throw new HttpError(401, "no actor"); send(ctx.res, 200, { ok: true, items: listJournal(db, ctx.actor.id) }); });
routes.set("POST /api/me/journal", async (ctx) => {
  if (!ctx.actor || ctx.actor.kind !== "email") throw new HttpError(ctx.actor ? 403 : 401, "not allowed");
  const body = await readJson(ctx.req);
  spend(ctx, ["journal:" + ctx.actor.id, LIMITS.journal, "too many entries this hour"]);
  send(ctx.res, 201, { ok: true, item: lift(() => addEntry(db, ctx.actor, body.text, body.public)) });
});
patterns.push([/^\/api\/me\/journal\/(\d{1,12})$/, {
  PATCH: async (ctx, [id]) => { if (!ctx.actor) throw new HttpError(401, "no actor"); const body = await readJson(ctx.req), e = db.prepare("SELECT text, public FROM journal WHERE id = ? AND actor_id = ?").get(Number(id), ctx.actor.id);
    if (e && e.public && body.public === false && (body.text === undefined || String(body.text).trim() === e.text)) spendUndo(ctx); else spend(ctx); send(ctx.res, 200, { ok: true, item: lift(() => updateEntry(db, ctx.actor, id, body)) }); },
  DELETE: (ctx, [id]) => { if (!ctx.actor) throw new HttpError(401, "no actor"); if (db.prepare("SELECT 1 FROM journal WHERE id = ? AND actor_id = ?").get(Number(id), ctx.actor.id)) spendUndo(ctx); else spend(ctx); lift(() => deleteEntry(db, ctx.actor, id)); send(ctx.res, 200, { ok: true, deleted: Number(id) }); },
}]);
// Portfolio der öffentlichen Seite (028, 2026-12-27): beschriftete Links, Werke und Arbeiten, die Abschnitte der Seite und
// ob sie eine Person oder eine Organisation vorstellt. Alles in portfolio.mjs, hier nur die Anbindung. PUT ersetzt die
// Teile, die mitkommen; eine Zeile in der Kette je Speichern, darum aus dem Topf des Kontos (spend). Er steht nach den
// Prüfungen und vor dem ersten Schreiben (before in savePortfolio): eine abgewiesene Eingabe zählt nicht. Was nur etwas
// wegnimmt (ein Abschnitt aus, ein Link oder ein Werk fort, der Knopf fort), wird auch bei leerem Topf nie abgewiesen.
routes.set("GET /api/me/portfolio", (ctx) => {
  if (!ctx.actor || ctx.actor.kind !== "email") throw new HttpError(ctx.actor ? 403 : 401, ctx.actor ? "not for service actors" : "no actor");
  send(ctx.res, 200, { ok: true, ...readPortfolio(db, ctx.actor.id), limits: PORTFOLIO_LIMITS, known_sections: PORTFOLIO_SECTIONS });
});
routes.set("PUT /api/me/portfolio", async (ctx) => {
  if (!ctx.actor || ctx.actor.kind !== "email") throw new HttpError(ctx.actor ? 403 : 401, ctx.actor ? "not for service actors" : "no actor");
  const body = await readJson(ctx.req);
  send(ctx.res, 200, { ok: true, ...lift(() => savePortfolio(db, ctx.actor, body, (onlyLess) => (onlyLess ? spendUndo(ctx) : spend(ctx)))) });
});
patterns.push([/^\/api\/profiles\/(\d{1,12})$/, {
  GET: (ctx, [id]) => { const p = publicProfile(db, id); if (!p) throw new HttpError(404, "no public profile"); send(ctx.res, 200, { ok: true, profile: p }); },
}]);
// Dateien je Konto (2026-09-10): Liste, Hochladen als roher Strom, Umschalten,
// Löschen, Ausliefern. 400 MB je Konto, 50 MB je Datei, Zulassung per Endung;
// alles in files.mjs gezählt, hier nur Anbindung.
patterns.push([/^\/api\/me\/files$/, {
  GET: (ctx) => { if (!ctx.actor) throw new HttpError(401, "no actor");
    send(ctx.res, 200, { ok: true, items: listFiles(db, ctx.actor.id), used: usedBytes(db, ctx.actor.id), quota: QUOTA, max_file: MAX_FILE, where: "on the platform's server in Switzerland" }); },   // where: die Seite nennt den Ort seit 28.12. in ihrem eigenen Satz; ein Tab, der bei der Auslieferung offen steht, setzt noch dieses Feld ein
  PUT: async (ctx) => {
    if (!ctx.actor) throw new HttpError(401, "no actor");
    spend(ctx, ["files:" + ctx.actor.id, LIMITS.uploads, "too many uploads this hour"]);
    // Der Name kommt URL-kodiert im Kopf. Eine kaputte Kodierung («%E0%A4%A», ein einzelnes «%») ist eine falsche
    // Eingabe (2026-12-27, vierte Runde, N10): bis dahin warf decodeURIComponent() ungefangen, und die Antwort war 500.
    let typed; try { typed = decodeURIComponent(String(ctx.req.headers["x-file-name"] || "")); } catch { ctx.req.resume(); throw new HttpError(400, "the file name could not be read"); }
    const name = safeName(typed);
    const size = Number(ctx.req.headers["content-length"] ?? NaN);   // ohne Angabe NaN, «0» ist eine leere Datei (checkUpload)
    const count = db.prepare("SELECT COUNT(*) AS n FROM files WHERE actor_id = ?").get(ctx.actor.id).n;
    const chk = checkUpload({ name, size, used: usedBytes(db, ctx.actor.id), count });
    if (!chk.ok) { ctx.req.resume(); throw new HttpError(chk.status, chk.error); }
    const now = new Date().toISOString();
    // Titel beim Hochladen (2026-09-11): X-File-Label, URL-kodiert, höchstens 60 Zeichen, ohne Steuerzeichen und seit
    // der vierten Runde (N8) ohne unsichtbare und richtungsumkehrende Zeichen (safeLabel in files.mjs).
    let label = ""; try { label = decodeURIComponent(String(ctx.req.headers["x-file-label"] || "")); } catch { label = ""; }
    label = safeLabel(label);
    const id = db.prepare("INSERT INTO files(actor_id, name, ext, type, size, sha256, public, created, label) VALUES (?,?,?,?,?,?,?,?,?)")
      .run(ctx.actor.id, chk.name, chk.ext, chk.type, size, "", String(ctx.req.headers["x-public"] || "") === "1" ? 1 : 0, now, label).lastInsertRowid;
    const row = { id, actor_id: ctx.actor.id, ext: chk.ext };
    try {
      const got = await receive(ctx.req, pathFor(FILES_ROOT, row), MAX_FILE);
      if (got.size !== size) { removeFile(db, FILES_ROOT, row); throw new HttpError(400, "content-length did not match the bytes received"); }
      db.prepare("UPDATE files SET size = ?, sha256 = ? WHERE id = ?").run(got.size, got.sha256, id);
    } catch (e) { db.prepare("DELETE FROM files WHERE id = ?").run(id); throw e.status ? new HttpError(e.status, e.message) : e; }
    const item = listFiles(db, ctx.actor.id).find(f => f.id === Number(id));
    // Kette (2026-12-27, Audit Fund 11): Hochladen, Ändern und Löschen einer Datei sind Zeilen mit der Nummer der Datei,
    // wie die Docs es sagen; bis dahin wurde keine geschrieben. Ohne Namen und Titel: die Kette bleibt pseudonym.
    auditAppend(db, { kind: "file.add", actor_id: ctx.actor.id, resource: "file:" + id, text: `file added (${chk.ext}, ${item.size} B, ${item.public ? "public" : "private"})` });
    send(ctx.res, 201, { ok: true, item, used: usedBytes(db, ctx.actor.id), quota: QUOTA });
  },
}]);
patterns.push([/^\/api\/me\/files\/(\d{1,12})$/, {
  PATCH: async (ctx, [id]) => {
    if (!ctx.actor) throw new HttpError(401, "no actor");
    const row = fileRow(db, ctx.actor.id, id); if (!row) throw new HttpError(404, "no such file");
    const body = await readJson(ctx.req); const sets = [], vals = [], changed = [];
    if (body.public !== undefined) { const v = lift(() => yesNo(body.public, "public")); sets.push("public = ?"); vals.push(v); if (v !== row.public) changed.push(v ? "now public" : "now private"); }
    // Beschriftung (2026-09-10): kurzer Titel für die öffentliche Seite, höchstens 60 Zeichen, ohne Steuerzeichen.
    if (body.label !== undefined) { const l = safeLabel(body.label); sets.push("label = ?"); vals.push(l); if (l !== (row.label || "")) changed.push("label changed"); }
    if (body.name !== undefined) { const n = safeName(body.name); if (!n || !n.toLowerCase().endsWith("." + row.ext)) throw new HttpError(400, "the name must keep its ending ." + row.ext); sets.push("name = ?"); vals.push(n); if (n !== row.name) changed.push("renamed"); }
    if (changed.join() === "now private") spendUndo(ctx); else if (changed.length) spend(ctx);   // nur was etwas ändert, schreibt eine Zeile
    if (sets.length) db.prepare("UPDATE files SET " + sets.join(", ") + " WHERE id = ?").run(...vals, row.id);
    if (changed.length) auditAppend(db, { kind: "file.change", actor_id: ctx.actor.id, resource: "file:" + row.id, text: changed.join(", ") });
    send(ctx.res, 200, { ok: true, item: listFiles(db, ctx.actor.id).find(f => f.id === row.id) });
  },
  DELETE: (ctx, [id]) => {
    if (!ctx.actor) throw new HttpError(401, "no actor");
    const row = fileRow(db, ctx.actor.id, id); if (!row) throw new HttpError(404, "no such file");
    spendUndo(ctx);
    removeFile(db, FILES_ROOT, row);
    auditAppend(db, { kind: "file.delete", actor_id: ctx.actor.id, resource: "file:" + row.id, text: "file deleted" });
    send(ctx.res, 200, { ok: true, deleted: row.id, used: usedBytes(db, ctx.actor.id), quota: QUOTA });
  },
}]);
// Ausliefern: öffentliche Dateien für alle, private nur für das Konto, dem sie gehören. Bis 2026-12-27 las sie auch
// das Team (jedes Konto mit der Rolle reviewer oder owner und die Dienstmarke der Konsole), während die Docs
// «a private one only you» sagten (Audit Fund 11; Entscheid: privat heisst privat).
// Als Anhang; PDF und Bilder mit ?inline=1 im Rahmen (Vorschau auf der Profilseite).
// Immer nosniff, Typ aus der Zulassungsliste und nie aus dem Upload.
// Dritte Runde (P8): gemessen wird der Name, nicht seine Kodierung in der Adresse. Ein Name hat höchstens 120 Zeichen
// (safeName in files.mjs), und ein Zeichen braucht kodiert bis zu neun («%E4%B8%AD»): darum 1080 hier und die 120
// unten. Vorher 200 für den kodierten Namen: der eigene Verweis einer Datei mit 30 chinesischen oder 51 russischen
// Zeichen antwortete allen 404, auch dem Konto, dem sie gehört.
// So viele Downloads laufen zugleich (2026-12-27, sechste Prüfung, F6): hundert einer Datei von 50 MB beendeten den Dienst in zwei
// Sekunden. Der nächste bekommt 503 mit «Retry-After».
const DOWNLOADS = 40; let downloads = 0;
patterns.push([/^\/api\/files\/(\d{1,12})\/(\d{1,12})\/([^/]{1,1080})$/, {
  GET: (ctx, [actorId, id, name]) => {
    const row = fileRow(db, Number(actorId), id);
    const mine = ctx.actor && ctx.actor.id === Number(actorId);
    // Hält das Team das Konto zurück (029), ist auch eine öffentliche Datei nur für das Konto selbst da: wer ihre Adresse
    // schon hat, bekommt dieselbe Antwort wie bei einer, die es nie gab.
    const open = !!(row && row.public && !holdOf(db, actorId));
    if (!row || (!open && !mine)) throw new HttpError(404, "no such file");
    // Der Name in der Adresse muss der Name der Datei sein (2026-12-27, zweite Runde, C14). Vorher wurde er nicht
    // angesehen: /api/files/3/3/x.pdf antwortete unter jedem Namen, und öffentliche Dateien liessen sich durch Zählen
    // finden. Die Verweise, die die Plattform zeigt (file.url, der Export), tragen den Namen schon immer.
    let asked = null; try { asked = decodeURIComponent(name); } catch { asked = null; }
    if (asked === null || asked.length > 120 || asked !== row.name) throw new HttpError(404, "no such file");
    if (ctx.req.method !== "HEAD" && downloads >= DOWNLOADS) return send(ctx.res, 503, { error: "many downloads at this moment; try again in a few seconds" }, { "Retry-After": "10" });
    const path = pathFor(FILES_ROOT, row);
    const inline = new URL(ctx.req.url || "/", "http://x").searchParams.get("inline") === "1";
    ctx.res.writeHead(200, { "Content-Type": row.type, "Content-Length": row.size, "X-Content-Type-Options": "nosniff", "X-Robots-Tag": NOINDEX,
      ...disposition(row, inline),
      "Cache-Control": open ? "public, max-age=300" : "private, no-store", "Referrer-Policy": "no-referrer" });
    if (ctx.req.method === "HEAD") return ctx.res.end();
    // pipeline() schliesst die Datei auch, wenn die Leserin abbricht; pipe() liess sie offen, bei jedem Abbruch eine mehr. Ins Protokoll nur,
    // was die Datei selbst betrifft (sie fehlt auf der Platte), nicht der Abbruch.
    // Der Platz hängt an der Datei, und die Datei an der Leitung (Nachprüfung, S1): schickt jemand viele Anfragen in einem Zug und legt auf,
    // meldet Node das Ende der Antworten, die noch anstanden, nicht; pipeline() rief dann nie zurück, und die Plätze blieben belegt.
    const file = createReadStream(path), line = ctx.req.socket, stop = () => file.destroy();
    downloads++; line.once("close", stop); file.once("close", () => { downloads--; line.off("close", stop); });
    pipeline(file, ctx.res, (e) => { if (e && e.path) report("download")(e); });
  },
}]);
// /contributors/<name>: dieselbe Antwort, aufgelöst über den aus dem Namen gerechneten Slug.
patterns.push([/^\/api\/profiles\/slug\/([a-z0-9_-]{1,80})$/, {
  GET: (ctx, [slug]) => { const p = publicProfileBySlug(db, slug); if (!p) throw new HttpError(404, "no public profile"); send(ctx.res, 200, { ok: true, profile: p }); },
}]);
routes.set("GET /api/search", (ctx) => {
  if (searches.limited("search:" + ctx.net, LIMITS.search)) throw new HttpError(429, "too many searches from here; try again later");   // 1200 je Stunde je Netz: eine Klasse hinter einem NAT sucht viel
  send(ctx.res, 200, { ok: true, ...searchPublic(db, ctx.query.get("q") || "", { lang: askedLang(ctx.query.get("lang")) }) });
});

// Profilbild: JSON mit base64, höchstens 300 KB entpackt, nur JPEG, PNG oder WebP (Magic Bytes).
const IMAGE_MAGIC = [["image/jpeg", [0xFF, 0xD8, 0xFF]], ["image/png", [0x89, 0x50, 0x4E, 0x47]], ["image/webp", [0x52, 0x49, 0x46, 0x46]]];
routes.set("POST /api/me/avatar", async (ctx) => {
  if (!ctx.actor || ctx.actor.kind !== "email") throw new HttpError(ctx.actor ? 403 : 401, "not allowed");
  const body = await readJson(ctx.req);
  const b64 = String(body.data || "").replace(/^data:[^,]*,/, "");
  let buf; try { buf = Buffer.from(b64, "base64"); } catch { throw new HttpError(400, "bad image data"); }
  if (!buf.length || buf.length > 180 * 1024) throw new HttpError(400, "image must be 1 byte to 180 KB");   // base64 muss unter BODY_CAP (256 KB) bleiben
  const kind = IMAGE_MAGIC.find(([, m]) => m.every((v, i) => buf[i] === v));
  if (!kind) throw new HttpError(400, "image must be JPEG, PNG or WebP");
  const now = new Date().toISOString();
  spend(ctx);
  db.prepare("UPDATE actors SET avatar = ?, avatar_type = ?, avatar_updated = ? WHERE id = ?").run(buf, kind[0], now, ctx.actor.id);
  auditAppend(db, { kind: "profile.avatar", actor_id: ctx.actor.id, resource: "actor:" + ctx.actor.id, text: `picture set (${kind[0]}, ${buf.length} B)` });
  send(ctx.res, 200, { ok: true, avatar: pictureKeyOf(ctx.actor.id) });
});
routes.set("DELETE /api/me/avatar", (ctx) => {
  if (!ctx.actor) throw new HttpError(401, "no actor");
  if (ctx.actor.avatar) spendUndo(ctx); else spend(ctx);
  db.prepare("UPDATE actors SET avatar = NULL, avatar_type = NULL, avatar_updated = NULL WHERE id = ?").run(ctx.actor.id);
  auditAppend(db, { kind: "profile.avatar", actor_id: ctx.actor.id, resource: "actor:" + ctx.actor.id, text: "picture removed" });
  send(ctx.res, 200, { ok: true, avatar: null });
});
// Das Bild gehört zur öffentlichen Seite (2026-12-27, Audit Fund 10, der Punkt «Bilder»): für alle gibt es es nur,
// solange die Person ihre Seite eingeschaltet hat. Sonst liefert die Adresse es nur mit dem Schlüssel des Bildes
// (?v=…), und den erfährt nur das Konto selbst (GET /api/me, die Antwort auf das Hochladen). Vorher gab die Adresse
// jedes Bild jedem, der die Nummer des Kontos kannte oder durchzählte, auch von Konten ohne Namen und ohne Seite.
// Der Schlüssel ist aus dem Bild gerechnet: wer ihn kennt, hat das Bild schon gesehen; nichts ist zu speichern und
// nichts zu erneuern. Die Seiten hängen ?v= seit jeher an (damit ein neues Bild sofort erscheint) und bleiben, wie sie sind.
// Hält das Team das Konto zurück (029), hat der Schlüssel einen zufälligen Teil (holds.pic): wer das Bild von früher hat,
// könnte den gewöhnlichen ausrechnen und die Adresse weitergeben, und die Plattform zeigte es weiter.
const pictureKeyOf = (id) => {
  const r = db.prepare("SELECT a.avatar, h.pic FROM actors a LEFT JOIN holds h ON h.actor_id = a.id WHERE a.id = ?").get(Number(id));
  return r && r.avatar ? sha(r.pic ? Buffer.concat([Buffer.from(r.pic), r.avatar]) : r.avatar).slice(0, 32) : null;
};
patterns.push([/^\/api\/avatars\/(\d{1,12})$/, {
  GET: (ctx, [id]) => {
    const r = db.prepare(`SELECT a.avatar, a.avatar_type, a.avatar_updated, ${PAGE_OPEN} AS open FROM actors a WHERE a.id = ? AND a.email IS NOT NULL`).get(Number(id));
    if (!r || !r.avatar) throw new HttpError(404, "no picture");
    const open = !!r.open;
    if (!open && !same(ctx.query.get("v") || "", pictureKeyOf(id))) throw new HttpError(404, "no picture");
    const etag = `"${Buffer.from(r.avatar_updated || "").toString("base64url")}"`;
    const cache = open ? "public, max-age=300" : "private, max-age=300";   // ohne Seite hält kein gemeinsamer Zwischenspeicher das Bild
    if (ctx.req.headers["if-none-match"] === etag) { ctx.res.writeHead(304, { ETag: etag, "Cache-Control": cache, "X-Robots-Tag": NOINDEX }); return ctx.res.end(); }
    ctx.res.writeHead(200, { "Content-Type": r.avatar_type, "Content-Length": r.avatar.length, "Cache-Control": cache, ETag: etag, "X-Content-Type-Options": "nosniff", "X-Robots-Tag": NOINDEX });
    ctx.res.end(Buffer.from(r.avatar));
  },
}]);

// Alles über mich, als Datei. Nur mit Marke, nur Eigenes.
routes.set("GET /api/me/export", async (ctx) => {
  if (!ctx.actor) throw new HttpError(401, "no actor");
  spend(ctx);
  auditAppend(db, { kind: "export", actor_id: ctx.actor.id, resource: "actor:" + ctx.actor.id, text: "self-service export" });
  // Stück um Stück, mit begrenztem Speicher (vierte Runde, N2): dasselbe JSON wie zuvor für den, der es ganz liest.
  await sendPieces(ctx, exportPieces(db, ctx.actor), { "Content-Disposition": `attachment; filename="entrosana-export-${ctx.actor.id}.json"` });
});

// Löschen der eigenen Daten. Veröffentlichte Module bleiben nur, wenn die Person
// es so gewählt hat (attribution keep, oder im Aufruf ausdrücklich keep: [ids]);
// sonst gehen sie aus dem Katalog. Alles andere wird entfernt, die Kettenzeilen
// bleiben ohne Personendaten stehen.
// Löschung eines Kontos (2026-09-10 als Funktion): Selbstlöschung und ruhende Konten gehen denselben Weg.
function eraseActor(actor, keepIds = new Set(), removeIds = new Set(), why = "personal data erased") {
  const mine = db.prepare("SELECT * FROM contributions WHERE actor_id = ?").all(actor.id);
  let kept = 0, unpublished = 0, deleted = 0; const gone = [], stuck = [];
  db.exec("BEGIN IMMEDIATE");
  try {
    for (const c of mine) {
      const keep = c.status === "published" && (keepIds.has(c.id) || (c.attribution === "keep" && !removeIds.has(c.id)));
      if (keep) { kept++; continue; }
      if (c.status === "published" && c.slug) { try { removeEntry("modules", c.slug); unpublished++; } catch {} gone.push(c.slug); }
      db.prepare("DELETE FROM contributions WHERE id = ?").run(c.id); deleted++;
    }
    db.prepare("DELETE FROM actor_tokens WHERE actor_id = ?").run(actor.id);
    db.prepare("DELETE FROM verifications WHERE email = ?").run(actor.email);
    db.prepare("DELETE FROM roles WHERE actor_id = ?").run(actor.id);
    db.prepare("DELETE FROM applications WHERE actor_id = ?").run(actor.id);          // Bewerbungstexte gehen mit
    db.prepare("DELETE FROM journal WHERE actor_id = ?").run(actor.id);                // Journal geht mit
    erasePortfolio(db, actor.id);                                                      // Links, Werke und die Wahl der Abschnitte gehen mit (028)
    eraseHold(db, actor.id);                                                           // und der Grund, wenn das Team das Konto zurückhielt (029)
    eraseTexts(db, actor.id);                                                          // die weiteren Sprachfassungen der Profiltexte (030); die Hauptfassung unten mit der Zeile
    if (actor.email) db.prepare("DELETE FROM requests WHERE email = ?").run(actor.email);   // Anfragen unter derselben Adresse
    db.prepare("DELETE FROM invites WHERE inviter_id = ?").run(actor.id);              // eigene Einladungen gehen mit
    db.prepare("DELETE FROM services WHERE actor_id = ?").run(actor.id);              // eigene Dienste gehen mit
    db.prepare("DELETE FROM points WHERE actor_id = ?").run(actor.id);                // gesetzte Punkte gehen mit (Gap 1.7)
    for (const s of gone) { db.prepare("DELETE FROM module_contributors WHERE slug = ?").run(s); db.prepare("DELETE FROM points WHERE slug = ?").run(s); }   // aus dem Katalog genommen
    // Mitarbeit an fremden Modulen; eigene behaltene bleiben. Die Zeile «Contributed by …» liegt in der Datei des Katalogs und
    // nannte die Person bis 2026-12-27 weiter (zweite Durchsicht): sie wird neu gerechnet, noch unter der Sperre. Lässt sich ein
    // Eintrag nicht ändern, wird trotzdem gelöscht, und die Kette sagt dem Team, wo der Name noch steht.
    const helped = db.prepare(`SELECT slug FROM module_contributors WHERE actor_id = ? AND slug NOT IN (SELECT slug FROM contributions WHERE actor_id = ? AND slug IS NOT NULL)`).all(actor.id, actor.id).map((r) => r.slug);
    for (const s of helped) {
      db.prepare("DELETE FROM module_contributors WHERE slug = ? AND actor_id = ?").run(s, actor.id);
      try { if (moduleEntry(s)) refreshBy(s); } catch { stuck.push(s); }
    }
    if (actor.email) db.prepare("UPDATE invites SET email = '(erased)' WHERE email = ?").run(actor.email);   // erhaltene: Adresse weg
    // Name bleibt nur, wenn ein Modul unter ihm stehen bleibt; die Adresse geht immer.
    removeAll(db, FILES_ROOT, actor.id);   // Dateien des Kontos, Zeilen und Ordner (2026-09-10)
    db.prepare("UPDATE actors SET email = NULL, name = ?, org_id = NULL, org = NULL, role = NULL, about = NULL, bio = NULL, place = NULL, contact_email = NULL, website = NULL, langs = NULL, ui_lang = NULL, public_page = 0, avatar = NULL, avatar_type = NULL, avatar_updated = NULL WHERE id = ?").run(kept ? actor.name : "(erased)", actor.id);
    db.exec("COMMIT");
  } catch (e) { db.exec("ROLLBACK"); throw e; }
  auditAppend(db, { kind: "erase", actor_id: actor.id, resource: "actor:" + actor.id, text: `${why}; ${kept} module(s) kept under the name, ${unpublished} unpublished, ${deleted} contribution(s) deleted` });
  for (const s of stuck) auditAppend(db, { kind: "erase.name.failed", actor_id: actor.id, resource: "module:" + s, text: "the catalogue file could not be changed; the module's page still shows the name of an erased account" });
  return { kept, unpublished, deleted };
}
routes.set("DELETE /api/me", async (ctx) => {
  if (!ctx.actor) throw new HttpError(401, "no actor");
  if (ctx.actor.kind !== "email") throw new HttpError(409, "only e-mail actors can erase themselves");
  // Die Anfrage nennt das Konto, das sie meint (2026-12-28). Eine offene Seite las die Anmeldung erst beim Senden und löschte so das Konto, das sich in einem zweiten Tab
  // angemeldet hatte. Die Seiten tun das nicht mehr; eine, die noch das alte Skript hat, nennt kein Konto und bekommt hier ihre Absage. Zuerst, vor der Frage nach dem Alter
  // der Anmeldung: sonst schickte sie erst einen neuen Link ins fremde Postfach.
  const body = await readJson(ctx.req).catch(() => ({}));
  if (!body || body.account !== ctx.actor.email) throw new HttpError(409, "account (in the JSON body) must be the e-mail address of this sign-in");
  if (tokenAgeMs(ctx) > FRESH_MS) { send(ctx.res, 409, { error: "fresh sign-in required: open a new link from your mail on this device, then erase", fresh_required: true }); return; }
  if (ctx.actor.roles.has("owner")) throw new HttpError(409, "the owner account cannot erase itself; hand ownership over first");   // 2026-09-10: alle anderen Konten, auch Prüfende, löschen sich selbst
  const keepIds = new Set(Array.isArray(body.keep) ? body.keep.map(Number) : []);
  const removeIds = new Set(Array.isArray(body.remove) ? body.remove.map(Number) : []);
  const r = eraseActor(ctx.actor, keepIds, removeIds);
  send(ctx.res, 200, { ok: true, kept: r.kept, unpublished: r.unpublished, deleted: r.deleted });
});

const METHODS = new Set(["GET", "HEAD", "POST", "PATCH", "PUT", "DELETE"]);

createServer(async (req, res) => {
  const t0 = process.hrtime.bigint();
  // Nur die Pfadform («/…») wird gelesen. «//…» und «/\…» nähme new URL() als fremden Rechner mit einem anderen
  // Pfad, und «//[» wirft: bis 2026-12-27 stand der Aufruf ungeschützt vor dem try, der Wurf beendete als
  // unbehandelte Ablehnung den ganzen Dienst (Audit, Fund 7). Solche Ziele bekommen unten 400.
  // Seit der zweiten Runde (A6) in target.mjs, dort auch ohne Tabulator und Zeilenende.
  const url = readTarget(req.url);
  const path = url ? url.pathname : String(req.url || "").slice(0, 200);
  const local = req.socket.remoteAddress === "127.0.0.1" || req.socket.remoteAddress === "::ffff:127.0.0.1";
  const ip = local ? String(req.headers["cf-connecting-ip"] || "127.0.0.1") : req.socket.remoteAddress;
  let actorId = null;
  res.on("finish", () => {
    log({ m: req.method, p: logPath(path), s: res.statusCode, ms: Math.round(Number(process.hrtime.bigint() - t0) / 1e5) / 10, ip, a: actorId });
  });
  try {
    if (!url) return send(res, 400, { error: "bad request target" });
    if (!METHODS.has(req.method)) return send(res, 405, { error: "method not allowed" }, { Allow: "GET, HEAD, POST, PATCH, PUT, DELETE" });
    const method = req.method === "HEAD" ? "GET" : req.method;
    let handler = routes.get(`${method} ${path}`), params = [];
    if (!handler) {
      for (const [re, byMethod] of patterns) {
        const m = re.exec(path);
        if (!m) continue;
        handler = byMethod[method]; params = m.slice(1);
        if (!handler) return send(res, 405, { error: "method not allowed" });
        break;
      }
    }
    if (!handler) {
      const known = [...routes.keys()].some(k => k.endsWith(" " + path));
      return known ? send(res, 405, { error: "method not allowed" }) : send(res, 404, { error: "not found" });
    }
    const actor = resolveActor(db, req, TOKEN);
    actorId = actor ? actor.id : null;
    // net: das Netz der Anfrage, der Schlüssel jeder Grenze je Netz (limiter.mjs: IPv4 für sich, IPv6 nach /64); wide: der
    // Anschluss (IPv6 nach /48).
    await handler({ req, res, ip, net: network(ip), wide: network(ip, 48), actor, query: url.searchParams }, params);
  } catch (e) {
    // Hat die Antwort schon begonnen, lässt sich kein Status mehr schicken (vierte Runde, N3): send() würfe dann hier,
    // ausserhalb jedes try, und beendete den Dienst. Die Verbindung wird geschlossen; wer liest, sieht den Abbruch.
    if (res.headersSent) { if (!(e instanceof HttpError)) log({ ev: "error", p: logPath(path), err: String(e && e.message || e).slice(0, 300) }); try { res.destroy(); } catch {} return; }
    if (e instanceof HttpError) return send(res, e.status, { error: e.message });
    log({ ev: "error", p: logPath(path), err: String(e && e.message || e).slice(0, 300) });
    send(res, 500, { error: "internal" });
  }
}).listen(PORT, HOST, () => {
  console.log(`entrosana-api on http://${HOST}:${PORT}, migrations ${migrations.applied}/${migrations.total} applied`);
});

process.on("SIGTERM", () => { log({ ev: "stop" }); try { db.close(); } catch {} process.exit(0); });
