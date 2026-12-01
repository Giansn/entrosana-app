// mails.mjs — Wortlaut aller Mails des Dienstes (2026-12-01, i18n). Bis dahin standen
// Betreff und Text an den Aufrufstellen in server.mjs; hier sind sie nach Sprache
// geordnet, damit eine Übersetzung neben dem Englischen stehen kann. server.mjs
// entscheidet weiter, wer wann was bekommt, und reicht nur die Werte herein.
//
// MAILS: was an Personen geht, je Sprache. Jede Vorlage ist eine Funktion
// (Werte) → { subject, text }. Fehlt eine Sprache oder in ihr eine Vorlage, gilt
// die englische (compose). Englisch ist Byte für Byte der Text vor dem Umbau,
// festgehalten in test/mails-en.fixture.json (master b841c63) und dort geprüft.
// INBOX_MAILS: Meldungen an das eigene Postfach (Team, info@), nur Englisch.
import { uiLang } from "./i18n.mjs";

const CONSOLE = "http://100.115.236.97:8396";   // die Konsole im Tailnet, nur in Meldungen an das Team

const en = {
  // Entscheid über einen Beitrag. what: admitted | rejected | published; url nur bei published.
  decision: ({ name, id, title, what, reason, url, site }) => {
    const words = { admitted: "admitted — it waits for publication", rejected: "rejected", published: "published" };
    return {
      subject: `entrosana Hub: your contribution «${title}» was ${what}`,
      text: `Hello${name ? " " + name : ""},\n\nyour contribution #${id} «${title}» was ${words[what] || what}.\n\n` +
        `Reason given by the reviewer:\n${reason}` + (url ? `\n\nIt is listed as a draft under your name at ${url}` : "") +
        `\n\nIts status page: ${site}/contribute/status?id=${id}\n\nentrosana`,
    };
  },
  // Bestätigungsverweis. purpose: contribution | login | address.
  verify: ({ name, purpose, link }) => {
    const login = purpose === "login";
    const what = purpose === "contribution" ? "entered a contribution to the entrosana Hub under this address"
               : login ? "asked to sign in to the entrosana Hub with this address" : "entered this address on entrosana.app";
    return {
      subject: purpose === "contribution" ? "entrosana Hub: confirm your contribution" : login ? "entrosana Hub: your sign-in link" : "entrosana Hub: confirm your address",
      text: `Hello${name ? " " + name : ""},\n\nsomeone (probably you) ${what}.\n` +
        `Open this link within ${login ? "20 minutes on the device you want to use" : "one hour"} to ${login ? "sign in" : "confirm it"}:\n\n${link}\n\nIf that was not you, ignore this mail; nothing happens.\n\nentrosana`,
    };
  },
  // Hinweis an ein bestehendes Konto: ein neues Gerät hat sich angemeldet. when: «JJJJ-MM-TT hh:mm», from: gekürzte Adresse.
  signin: ({ name, when, from, site }) => ({
    subject: "entrosana Hub: a new device signed in to your account",
    text: `Hello${name ? " " + name : ""},\n\na device just signed in to your entrosana Hub account with a link sent to this address.\n\n` +
      `When: ${when} UTC\nFrom: ${from || "unknown"}\n\n` +
      `If that was you, nothing to do. If not, open ${site}/me, press «Sign out everywhere» under Devices, and request a fresh link.\n\nentrosana`,
  }),
  // Einladung. Die eingeladene Adresse hat noch kein Konto, also auch keine Sprache: der Aufrufer gibt keine mit.
  invite: ({ inviter, inviterEmail, message, link }) => ({
    subject: `${inviter} invites you to the entrosana Hub`,
    text: `Hello,\n\n${inviter} (${inviterEmail}) invites you to the entrosana Hub: modules, tools and a record trail that schools and families can check by hand.\n\n` +
      (message ? `Their words:\n${message}\n\n` : "") +
      `Open this link within seven days on the device you want to use. It registers you as a collector under this address, no password:\n\n${link}\n\n` +
      `If you do not want this, ignore the mail; nothing happens. The address stays only as an unanswered invitation for 180 days.\n\nentrosana`,
  }),
  // Ruhendes Konto: 24 Monate ohne Anmeldung.
  dormant: ({ name, site }) => ({
    subject: "entrosana Hub: your account has been quiet for two years",
    text: `Hello${name ? " " + name : ""},\n\nyour entrosana Hub account has not signed in for 24 months. If you want to keep it, sign in once within the next three months: ${site}/me\n\n` +
      `Without a sign-in the account is erased after that, the way a self-erasure works: address, name and profile go, published modules stay under your name only where you said so.\n\nentrosana`,
  }),
  // Entscheid über eine Bewerbung als Beitragende. outcome: approved | declined.
  application: ({ name, outcome, reason, site }) => {
    const ok = outcome === "approved";
    return {
      subject: ok ? "entrosana Hub: you can contribute" : "entrosana Hub: about your contributor application",
      text: `Hello${name ? " " + name : ""},\n\nyour application to contribute was ${outcome}.\n\nReason given by the team:\n${reason}\n\n` +
        (ok ? `Proposals you send can be published under your name once admitted: ${site}/contribute/submit` : `You keep everything a collector has, and you may apply again later: ${site}/me`) + `\n\nentrosana`,
    };
  },
  // Eingangsbestätigung einer Anfrage, ohne fremden Text.
  requestReceived: ({ id, phone }) => ({
    subject: "entrosana: we received your request",
    text: `Hello,\n\nyour request #${id} reached entrosana. info@entrosana.com answers within a few days; you can also call ${phone}.\n\nIf you sent nothing to entrosana.app, ignore this mail.\n\nentrosana`,
  }),
};

// Übersetzungen kommen hierher, Vorlage für Vorlage; was fehlt, bleibt Englisch.
export const MAILS = { en, de: {}, es: {} };

export const INBOX_MAILS = {
  // Ein Beitrag wurde über den Verweis bestätigt.
  confirmed: ({ name, email, id, title, area, site }) => ({
    subject: `entrosana Hub: contribution #${id} «${title}» waits for review`,
    text: `${name || "(no name yet)"} <${email}> confirmed contribution #${id} «${title}» (${area}).\n\n` +
      `Read and decide in the console (tailnet): ${CONSOLE}/contributions/${id}\n` +
      `Status page of the submitter: ${site}/contribute/status?id=${id}\n\nentrosana`,
  }),
  // Ein Beitrag kam von einem angemeldeten Gerät und gilt sofort als bestätigt.
  submitted: ({ name, email, id, title, area, site }) => ({
    subject: `entrosana Hub: contribution #${id} «${title}» waits for review`,
    text: `${name || "(no name yet)"} <${email}> submitted contribution #${id} «${title}» (${area}) from a signed-in device.\n\n` +
      `Read and decide in the console (tailnet): ${CONSOLE}/contributions/${id}\nStatus page of the submitter: ${site}/contribute/status?id=${id}\n\nentrosana`,
  }),
  // Bewerbung als Beitragende.
  application: ({ name, email, id, text }) => ({
    subject: `entrosana Hub: contributor application #${id} from ${name}`,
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
// dict nur für Tests, die eine Übersetzung unterschieben.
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
