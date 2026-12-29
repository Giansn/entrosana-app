// mails.mjs — Wortlaut aller Mails des Dienstes (2026-12-01, i18n). Bis dahin standen
// Betreff und Text an den Aufrufstellen in server.mjs; hier sind sie nach Sprache
// geordnet, damit eine Übersetzung neben dem Englischen stehen kann. server.mjs
// entscheidet weiter, wer wann was bekommt, und reicht nur die Werte herein.
//
// MAIL_EN: die Bausteine der Mails an Personen als Text mit {platzhaltern}, einer je Schlüssel
// (mail.<vorlage>.<teil>). tools/i18n-extract.mjs sammelt sie, die Arbeitsblätter tragen sie, eine
// Übersetzung steht in api/i18n/<sprache>.json ({ text, src } wie in assets/i18n/). Die Vorlagen in
// MAILS setzen die Bausteine zusammen; fehlt ein Baustein oder ist er veraltet (src passt nicht zum
// Englisch), gilt der englische. Englisch ist Byte für Byte der Text vor dem Umbau, festgehalten in
// test/mails-en.fixture.json (master b841c63) und dort geprüft. Verweise auf entrosana.app tragen in
// einer anderen Sprache ?lang=xx, damit die Seite in der Sprache der Mail aufgeht.
// INBOX_MAILS: Meldungen an das eigene Postfach (Team, info@), nur Englisch.
import { readFileSync, statSync } from "node:fs";
import { isIPv4, isIPv6 } from "node:net";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { uiLang, LOCALES } from "./i18n.mjs";
import { hashOf } from "../i18n-html.mjs";
import { line } from "./contributions.mjs";

const CONSOLE = "http://100.115.236.97:8396";   // die Konsole im Tailnet, nur in Meldungen an das Team
const DICT_DIR = process.env.MAIL_I18N_DIR || join(dirname(fileURLToPath(import.meta.url)), "i18n");   // MAIL_I18N_DIR nur für Tests

export const MAIL_EN = {
  "mail.helloAnon": "Hello,",
  "mail.signature": "entrosana",
  "mail.unknown": "unknown",
  // Entscheid über einen Beitrag
  "mail.decision.subject.admitted": "entrosana platform: your contribution #{id} was admitted",
  "mail.decision.subject.rejected": "entrosana platform: your contribution #{id} was rejected",
  "mail.decision.subject.published": "entrosana platform: your contribution #{id} was published",
  "mail.decision.subject.other": "entrosana platform: your contribution #{id} was {what}",
  "mail.decision.body.admitted": "your contribution #{id} was admitted. It can be published once you have contributor standing; if you do not have it yet, apply on your account page.",
  "mail.decision.body.rejected": "your contribution #{id} was rejected.",
  "mail.decision.body.published": "your contribution #{id} was published.",
  "mail.decision.body.other": "your contribution #{id} was {what}.",
  "mail.decision.title": "Its title:\n{title}",
  "mail.decision.reason": "Reason given by the reviewer:\n{reason}",
  "mail.decision.listed": "It is listed under your name, marked «still in development»: {url}",
  "mail.decision.status": "Its status page: {url}",
  // Ein veröffentlichtes Modul ist zurückgenommen (gate.mjs). Der Grund steht unter mail.application.reason, der Titel unter mail.decision.title.
  "mail.takenBack.subject": "entrosana platform: the module from your contribution #{id} was taken back",
  "mail.takenBack.body": "the module from your contribution #{id} was taken back: it is no longer in the catalogue.",
  "mail.takenBack.effect": "Its page with all later changes to the text, its points and its list of contributors went with it. Your contribution stays as you sent it; it is still admitted, but no longer published.",
  // Bestätigungsverweis
  "mail.verify.subject.contribution": "entrosana platform: confirm your contribution",
  "mail.verify.subject.login": "entrosana platform: your sign-in link",
  "mail.verify.subject.address": "entrosana platform: confirm your address",
  "mail.verify.body.contribution": "someone (probably you) entered a contribution to the entrosana platform under this address. If there is no account under it yet, opening the link creates one.\nOpen this link within one hour to confirm the contribution:",
  "mail.verify.body.login": "someone (probably you) asked to sign in to the entrosana platform with this address. If there is no account under it yet, opening the link creates one.\nOpen this link within 20 minutes on the device you want to use to sign in:",
  "mail.verify.body.address": "someone (probably you) entered this address on entrosana.app.\nOpen this link within one hour to confirm it:",
  "mail.verify.ignore": "If that was not you, ignore this mail; nothing happens.",
  // Neues Gerät
  "mail.signin.subject": "entrosana platform: a new device signed in to your account",
  "mail.signin.body": "a device just signed in to your entrosana platform account with a link sent to this address.",
  "mail.signin.when": "When: {when}, Swiss time\nFrom: {from}",
  "mail.signin.action": "If that was you, nothing to do. If not, open {url}, press «Sign out everywhere» under «Devices and sign-out» in the «Account» tab, and request a fresh link.",
  // Einladung
  "mail.invite.subject": "{inviter} invites you to the entrosana platform",
  "mail.invite.body": "{inviter} invites you to the entrosana platform: modules, tools and a record trail of your own work that you can verify and export in your browser.",
  "mail.invite.words": "Their words:\n{message}",
  "mail.invite.open": "Open this link within seven days on the device you want to use. Once you have confirmed the age rule there, it registers you as a collector under this address, no password:",
  "mail.invite.reply": "A reply to this mail goes to sygnif@entrosana.com, the entrosana team's mailbox, which a large language model (LLM) can read; it does not go to {inviter}.",
  "mail.invite.ignore": "If you do not want this, ignore the mail; nothing happens. The address stays only as an unanswered invitation for 180 days.",
  // Ruhendes Konto
  "mail.dormant.subject": "entrosana platform: your account has been quiet for two years",
  "mail.dormant.body": "your entrosana platform account has not signed in for 24 months. If you want to keep it, sign in once within the next three months: {url}",
  "mail.dormant.erase": "Without a sign-in the account is then erased for good, with everything in it: address, name, profile, files, journal, portfolio, proposals and services. Published modules stay only where you chose to keep them under your name. This is the only letter about it.",
  // Bewerbung als Beitragende
  "mail.application.subject.approved": "entrosana platform: you can contribute",
  "mail.application.subject.declined": "entrosana platform: about your contributor application",
  "mail.application.body.approved": "your application to contribute was approved.",
  "mail.application.body.declined": "your application to contribute was declined.",
  "mail.application.body.other": "your application to contribute was {outcome}.",
  "mail.application.reason": "Reason given by the team:\n{reason}",
  "mail.application.next.approved": "Proposals you send can be published under your name once admitted: {url}",
  "mail.application.next.declined": "You keep everything a collector has, and you may apply again later: {url}",
  // Das Team nimmt aus der Öffentlichkeit, was ein Konto öffentlich gestellt hat (029). Der Grund steht unter mail.application.reason.
  "mail.hold.subject": "entrosana platform: your public page is on hold",
  "mail.hold.body": "the entrosana team has taken what your account shows to others out of public view.",
  "mail.hold.effect": "As long as this hold stands, nobody else can open your public page, your public files or your picture. Your public journal entries and your portfolio are not shown, the search does not find you, and your name on a module leads to no page. A published module stays in the catalogue under your name.",
  "mail.hold.yours": "Nothing in your account was changed or deleted. You can sign in, read, change, download and erase what is in it as before: {url}\nWhen the team lifts the hold, others see again what you have set to public. Until then no invitation goes out in your name, and you cannot change the text of a published module. Switching your public page on does not lift the hold.",
  "mail.hold.object": "If you object, write to {mailbox} and say why. A reply to this mail goes there too. A person on our team decides about it. A large language model (LLM) can read the mail too.",
  "mail.lift.subject": "entrosana platform: the hold on your account is lifted",
  "mail.lift.body": "the entrosana team has lifted the hold on your account; others see again what you have set to public.",
  // Eingang einer Anfrage
  "mail.requestReceived.subject": "entrosana: we received your request",
  "mail.requestReceived.body": "your request #{id} reached entrosana. It goes to {mailbox}, a mailbox that a large language model (LLM) can read; you can also call {phone}.",
  "mail.requestReceived.ignore": "If you sent nothing to entrosana.app, ignore this mail.",
};

// Wörterbuch einer Sprache aus api/i18n/<sprache>.json, neu gelesen, wenn sich die Datei ändert (kein Neustart nötig).
const dicts = new Map();
function dictOf(lang) {
  if (lang === "en") return null;
  const f = join(DICT_DIR, lang + ".json");
  let tag = ""; try { const st = statSync(f); tag = st.mtimeMs + ":" + st.size; } catch { return null; }
  const hit = dicts.get(lang); if (hit && hit.tag === tag) return hit.d;
  let d = null; try { d = JSON.parse(readFileSync(f, "utf8")); } catch { d = null; }
  dicts.set(lang, { tag, d }); return d;
}
const fill = (s, v) => String(s).replace(/\{(\w+)\}/g, (m, k) => (v && v[k] != null ? String(v[k]) : m));
// Ein Baustein in der Sprache; nur eine Übersetzung, deren src zum heutigen Englisch passt, sonst Englisch.
// used.n zählt, wie viele Bausteine übersetzt kamen.
function piece(lang, dict, used = { n: 0 }) {
  return (key, vars) => {
    const en = MAIL_EN[key], e = dict && dict[key], tx = e && typeof e === "object" ? e.text : e;
    const ok = typeof tx === "string" && tx.trim() && (!(e && typeof e === "object" && e.src) || e.src === hashOf(en));
    if (ok) used.n++;
    return fill(ok ? tx : en, vars);
  };
}
// Verweis auf den Hub in der Sprache der Mail.
const withLang = (url, lang) => lang === "en" || !url ? url : url + (url.includes("?") ? "&" : "?") + "lang=" + lang;
// Ein Zeitpunkt (ISO) in Schweizer Zeit; der Brief sagt dazu, dass es sie ist (2026-12-28, G1). Eine Seite kennt die Uhr dessen, der sie liest, ein
// Brief nicht. Bis dahin stand hier UTC. Englisch «2026-12-28 01:26», sonst in der Schreibweise der Sprache.
export function whenIn(when, lang) {
  const d = new Date(when); if (!when || isNaN(d.getTime())) return when;
  const f = new Intl.DateTimeFormat(LOCALES[lang] || "en-GB", { year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "Europe/Zurich" });
  if (lang !== "en") return f.format(d);
  const p = Object.fromEntries(f.formatToParts(d).map((x) => [x.type, x.value])); return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}`;
}
// Die grobe Herkunft im Hinweis «neues Gerät» (2026-12-27, dritte Runde, E11): von einer IPv4-Adresse die ersten zwei
// Teile («203.0.x.x»), von einer IPv6-Adresse die ersten drei Gruppen in derselben Schreibweise («2001:db8:85a3:x:x:x:x:x»).
// Bis dahin kürzte der Dienst nur IPv4, und eine IPv6-Adresse stand ganz im Brief, während die Datenschutzseite «coarse
// origin» sagt. Eine IPv4-Adresse in IPv6-Schreibweise («::ffff:203.0.113.9») zählt als IPv4. Was keine Adresse ist,
// ergibt «» (der Brief sagt dann «unknown»): hier steht nie, was jemand in einen Kopf der Anfrage geschrieben hat.
export function coarseOrigin(ip) {
  let s = String(ip == null ? "" : ip).trim().toLowerCase();
  if (s.includes("%")) s = s.slice(0, s.indexOf("%"));                                  // ohne Zone («fe80::1%eth0»)
  if (isIPv6(s)) {
    // die letzten 32 Bit in Punktschreibweise («::ffff:203.0.113.9», «64:ff9b::203.0.113.9») als zwei Gruppen
    s = s.replace(/(\d+)\.(\d+)\.(\d+)\.(\d+)$/, (_, a, b, c, d) => ((Number(a) << 8) | Number(b)).toString(16) + ":" + ((Number(c) << 8) | Number(d)).toString(16));
    const [head, tail] = s.split("::"), h = head ? head.split(":") : [], t = tail ? tail.split(":") : [];
    const g = (tail === undefined ? h : [...h, ...Array(8 - h.length - t.length).fill("0"), ...t]).map((x) => parseInt(x, 16));
    if (g.length !== 8 || g.some((x) => !(x >= 0 && x <= 0xffff))) return "";
    if (g.slice(0, 5).every((x) => x === 0) && g[5] === 0xffff) s = `${g[6] >> 8}.${g[6] & 255}.${g[7] >> 8}.${g[7] & 255}`;   // IPv4 in IPv6-Schreibweise
    else return g.slice(0, 3).map((x) => x.toString(16)).join(":") + ":x:x:x:x:x";
  }
  if (!isIPv4(s)) return "";
  const p = s.split(".");
  return `${Number(p[0])}.${Number(p[1])}.x.x`;
}
// Briefe an Personen grüssen ohne Namen, immer (2026-12-27, zweite Runde, B5). Ein Name ist Text, den irgendwer in
// ein Formular getippt hat: als Name eines Vorschlags, einer Anfrage oder, wenn die Person den Verweis öffnete, als
// Name ihres Kontos. Stand er in der Anrede, begann ein Brief der Plattform mit fremden Worten («Hello your account
// is locked, call …»). Wer einlädt, steht weiter im Brief der Einladung: das ist ein Konto, das sich ausgewiesen hat.
const hello = (m) => m("mail.helloAnon");
const join2 = (...parts) => parts.filter((x) => x !== null && x !== undefined && x !== false).join("\n\n");

// Die Vorlagen: (Werte, m = Baustein in der Sprache, lang) → { subject, text }.
const templates = {
  // Entscheid über einen Beitrag. what: admitted | rejected | published; url nur bei published.
  // Der Betreff nennt den Vorschlag mit seiner Nummer, nicht mit dem Titel (2026-12-27, dritte Runde, E6). Den Titel
  // tippt, wer einreicht, und er steht unter keiner Regel für Web-Adressen: bestätigte jemand den Vorschlag eines
  // Fremden unter der eigenen Adresse, kam der Entscheid mit dessen Worten im Betreff, und ein langer Titel schob «was
  // rejected» hinaus. Der Titel steht im Text auf einer eigenen Zeile, als eine Zeile gelesen (line()).
  decision: ({ name, id, title, what, reason, url, site }, m, lang) => {
    const known = ["admitted", "rejected", "published"].includes(what), one = line(title, 160);
    return {
      subject: known ? m("mail.decision.subject." + what, { id }) : m("mail.decision.subject.other", { id, what }),
      text: join2(hello(m, name), known ? m("mail.decision.body." + what, { id }) : m("mail.decision.body.other", { id, what }),
        one ? m("mail.decision.title", { title: one }) : null, m("mail.decision.reason", { reason }), url ? m("mail.decision.listed", { url: withLang(url, lang) }) : null,
        m("mail.decision.status", { url: withLang(`${site}/contribute/status?id=${id}`, lang) }), m("mail.signature")),
    };
  },
  // Ein veröffentlichtes Modul ist zurückgenommen (gate.mjs, 2026-12-27): dass es weg ist, warum, was mitging und was bleibt.
  takenBack: ({ name, id, title, reason, site }, m, lang) => {
    const one = line(title, 160);
    return {
      subject: m("mail.takenBack.subject", { id }),
      text: join2(hello(m, name), m("mail.takenBack.body", { id }), one ? m("mail.decision.title", { title: one }) : null, m("mail.application.reason", { reason }),
        m("mail.takenBack.effect"), m("mail.decision.status", { url: withLang(`${site}/contribute/status?id=${id}`, lang) }), m("mail.signature")),
    };
  },
  // Bestätigungsverweis. purpose: contribution | login | address.
  verify: ({ name, purpose, link }, m, lang) => {
    const p = purpose === "contribution" || purpose === "login" ? purpose : "address";
    return { subject: m("mail.verify.subject." + p), text: join2(hello(m, name), m("mail.verify.body." + p), withLang(link, lang), m("mail.verify.ignore"), m("mail.signature")) };
  },
  // Hinweis an ein bestehendes Konto: ein neues Gerät hat sich angemeldet. when: «JJJJ-MM-TT hh:mm», from: gekürzte Adresse.
  signin: ({ name, when, from, site }, m, lang) => ({
    subject: m("mail.signin.subject"),
    text: join2(hello(m, name), m("mail.signin.body"), m("mail.signin.when", { when: whenIn(when, lang), from: from || m("mail.unknown") }),
      m("mail.signin.action", { url: withLang(`${site}/me`, lang) }), m("mail.signature")),
  }),
  // Einladung, in der Sprache der einladenden Person (die eingeladene Adresse hat noch kein Konto).
  // Wer einlädt, steht mit Namen da, ohne Adresse (2026-12-27, dritte Runde, E2d): die Anmeldeadresse eines Kontos
  // bleibt privat, wie die Seiten es sagen, und sie steht unter keiner Regel für Texte (ein Konto unter
  // «www.evil-example.com/login?id=1@attacker.example» trug so eine Web-Adresse in den Brief). Eine Antwort auf den
  // Brief geht wie bei jedem Brief der Plattform an deren Postfach (Reply-To in tools/mail-send.py), nicht an die Person.
  // Der Brief sagt das, hinter dem Verweis (Nachtrag F2): wer «danke, Anna» antwortet, schriebe es sonst dem Team, ohne
  // es zu wissen.
  invite: ({ inviter, message, link }, m, lang) => ({
    subject: m("mail.invite.subject", { inviter }),
    text: join2(m("mail.helloAnon"), m("mail.invite.body", { inviter }), message ? m("mail.invite.words", { message }) : null,
      m("mail.invite.open"), withLang(link, lang), m("mail.invite.reply", { inviter }), m("mail.invite.ignore"), m("mail.signature")),
  }),
  // Ruhendes Konto: 24 Monate ohne Anmeldung.
  dormant: ({ name, site }, m, lang) => ({
    subject: m("mail.dormant.subject"),
    text: join2(hello(m, name), m("mail.dormant.body", { url: withLang(`${site}/me`, lang) }), m("mail.dormant.erase"), m("mail.signature")),
  }),
  // Entscheid über eine Bewerbung als Beitragende. outcome: approved | declined.
  application: ({ name, outcome, reason, site }, m, lang) => {
    const ok = outcome === "approved";
    const body = outcome === "approved" || outcome === "declined" ? m("mail.application.body." + outcome) : m("mail.application.body.other", { outcome });
    return {
      subject: m(ok ? "mail.application.subject.approved" : "mail.application.subject.declined"),
      text: join2(hello(m, name), body, m("mail.application.reason", { reason }),
        ok ? m("mail.application.next.approved", { url: withLang(`${site}/contribute/submit`, lang) }) : m("mail.application.next.declined", { url: withLang(`${site}/me`, lang) }), m("mail.signature")),
    };
  },
  // Das Konto ist zurückgehalten (029; verschickt von admin.mjs hold): warum, was das heisst, was bleibt, und wohin ein
  // Widerspruch geht. mailbox ist auch die Antwortadresse des Briefs: das Postfach, das eine Person liest.
  hold: ({ name, reason, mailbox, site }, m, lang) => ({
    subject: m("mail.hold.subject"),
    text: join2(hello(m, name), m("mail.hold.body"), m("mail.application.reason", { reason }), m("mail.hold.effect"),
      m("mail.hold.yours", { url: withLang(`${site}/me`, lang) }), m("mail.hold.object", { mailbox }), m("mail.signature")),
  }),
  // Das Konto ist wieder frei (admin.mjs lift): ein Satz (Entscheid 2026-12-27).
  lift: ({ name }, m) => ({ subject: m("mail.lift.subject"), text: join2(hello(m, name), m("mail.lift.body"), m("mail.signature")) }),
  // Eingangsbestätigung einer Anfrage, ohne fremden Text. mailbox: das Postfach, an das diese Anfrage ging (2026-12-27,
  // dritte Runde, E12). Der Satz nannte immer «info@entrosana.com»; eine Meldung zu einem Modul und ein Angebot zur
  // Mithilfe gehen aber an das Postfach der Beitragenden, und beide Postfächer sind einstellbar. Seit der Textprüfung
  // (2026-12-27) steht hier auch, wer das Postfach lesen kann, wie auf der Anfrageseite, und keine Frist mehr: der Brief
  // versprach «within a few days» für jede Anfrage, die Seite nur für die an info@.
  requestReceived: ({ id, phone, mailbox }, m) => ({
    subject: m("mail.requestReceived.subject"),
    text: join2(m("mail.helloAnon"), m("mail.requestReceived.body", { id, phone, mailbox: mailbox || m("mail.signature") }), m("mail.requestReceived.ignore"), m("mail.signature")),
  }),
};

// MAILS[lang][name](vars) → { subject, text }; für Tests und Aufrufer wie bisher. Eine Sprache ohne
// Wörterbuch ergibt Englisch.
// Kam kein einziger Baustein übersetzt (Sprache noch leer), geht die Mail ganz englisch hinaus, auch Datum
// und Verweise: lieber durchgehend englisch als englischer Text mit Schweizer Datum.
const bind = (lang) => Object.fromEntries(Object.entries(templates).map(([k, f]) => [k, (vars) => {
  if (lang === "en") return f(vars, piece("en", null), "en");
  const used = { n: 0 }, m = f(vars, piece(lang, dictOf(lang), used), lang);
  return used.n ? m : f(vars, piece("en", null), "en");
}]));
export const MAILS = { en: bind("en"), de: bind("de"), es: bind("es") };

export const INBOX_MAILS = {
  // Ein Beitrag wurde über den Verweis bestätigt.
  confirmed: ({ name, email, id, title, area, site }) => ({
    subject: `entrosana platform: contribution #${id} «${title}» waits for review`,
    text: `${name || "(no name yet)"} <${email}> confirmed contribution #${id} «${title}» (${area}).\n\n` +
      `Read and decide in the console (tailnet): ${CONSOLE}/contributions/${id}\n` +
      `Status page of the submitter: ${site}/contribute/status?id=${id}\n\nentrosana`,
  }),
  // Ein Beitrag kam von einem angemeldeten Gerät und gilt sofort als bestätigt.
  submitted: ({ name, email, id, title, area, site }) => ({
    subject: `entrosana platform: contribution #${id} «${title}» waits for review`,
    text: `${name || "(no name yet)"} <${email}> submitted contribution #${id} «${title}» (${area}) from a signed-in device.\n\n` +
      `Read and decide in the console (tailnet): ${CONSOLE}/contributions/${id}\nStatus page of the submitter: ${site}/contribute/status?id=${id}\n\nentrosana`,
  }),
  // Bewerbung als Beitragende.
  application: ({ name, email, id, text }) => ({
    subject: `entrosana platform: contributor application #${id} from ${name}`,
    text: `${name} <${email}> applies as contributor:\n\n${text}\n\nDecide in the console (tailnet): ${CONSOLE}/applications\n\nentrosana`,
  }),
  // Anfrage aus /request oder aus einem Modul (report, contribute).
  request: ({ kind, id, name, email, org, module, text, site }) => ({
    subject: `entrosana: ${kind === "report" ? "module report" : kind === "contribute" ? "offer to contribute" : kind + " request"} #${id} from ${name}`,
    text: `${name} <${email}>${org ? " · " + org : ""} ${kind === "report" ? "reports" : kind === "contribute" ? "offers to contribute" : "asks (" + kind + ")"}:\n\n${module ? "Module: " + site + "/modules/" + module + "\n\n" : ""}${text}\n\nReply to ${email}.\n\nentrosana`,
  }),
  // Kontaktformular von entrosana.com.
  contact: ({ name, email, org, interest, msg }) => ({
    subject: `Access request: ${interest}`,
    text: `Name: ${name}\nOrganisation: ${org || "—"}\nEmail: ${email}\nInterested in: ${interest}\n\n${msg}\n\nReply to ${email}.\n\n(sent by the form on entrosana.com)`,
  }),
};

// Eine Mail an eine Person in ihrer Sprache (ui_lang des Kontos, sonst Englisch).
// dict nur für Tests, die eine Vorlage unterschieben.
export function compose(name, lang, vars, dict = MAILS) {
  const l = uiLang(lang);
  const tpl = (dict[l] && dict[l][name]) || dict.en[name];
  if (!tpl) throw new Error("unknown mail template: " + name);
  const m = tpl(vars);
  // Nie leer: eine Übersetzung ohne Betreff oder Text fällt auf Englisch zurück.
  return m && m.subject && m.text ? m : dict.en[name](vars);
}
export function inbox(name, vars) {
  const tpl = INBOX_MAILS[name];
  if (!tpl) throw new Error("unknown inbox template: " + name);
  return tpl(vars);
}
