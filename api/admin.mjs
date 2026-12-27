#!/usr/bin/env node
// admin.mjs — Verwaltung auf der Maschine, als Eigentümer. Kein Netz.
//   node api/admin.mjs grant <email> <role> [--by <email>]
//   node api/admin.mjs revoke <email> <role>
//   node api/admin.mjs hold <nummer>                   nimmt aus der Öffentlichkeit, was das Konto zeigt (029), und schreibt ihm;
//                                                      der Grund kommt über die Standardeingabe
//   node api/admin.mjs lift <nummer>                   gibt es wieder frei, so wie das Konto es eingestellt hat, und schreibt ihm
//   node api/admin.mjs unpublish <nummer>              nimmt das Modul eines Beitrags aus dem Katalog, wie die Prüfseite (gate.mjs), und
//                                                      schreibt der Person; der Grund kommt über die Standardeingabe
//   node api/admin.mjs list
//   node api/admin.mjs verify-chain
// «Kein Netz» mit einer Ausnahme: hold, lift und unpublish verschicken je einen Brief, über dasselbe Skript wie der Dienst
// (tools/mail-send.py). Veröffentlicht wird nur auf der Prüfseite und in der Konsole: ein Befehl «publish» stand bis zum
// 2026-12-27 hier, wies aber jedes Konto ab, weil er dessen Rollen nicht las, und hätte der Person nichts geschrieben.
import { open } from "./db.mjs";
import { append, verify } from "./audit.mjs";
import { issueToken } from "./auth.mjs";
import { takeBack } from "./gate.mjs";
import { line } from "./contributions.mjs";
import { purge } from "./maintenance.mjs";
import { setHold, liftHold, holdMailed } from "./hold.mjs";
import { slugify } from "./journal.mjs";
import { compose } from "./mails.mjs";
import { spawnSync } from "node:child_process";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const { db } = open(process.env.DB_PATH || join(HERE, "db", "hub.sqlite"));
const [cmd, a, b, flag, byEmail] = process.argv.slice(2);
const now = () => new Date().toISOString();
const ROLES = ["submitter", "contributor", "reviewer", "owner", "editor", "school", "teacher", "parent", "learner"];

function actorByEmail(email, create) {
  const e = String(email || "").trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(e)) throw new Error("ungültige E-Mail-Adresse");
  let row = db.prepare("SELECT * FROM actors WHERE email = ?").get(e);
  if (!row && create) {
    const id = db.prepare("INSERT INTO actors(kind, email, created) VALUES ('email', ?, ?)").run(e, now()).lastInsertRowid;
    row = db.prepare("SELECT * FROM actors WHERE id = ?").get(id);
    // Kette pseudonym (2026-10-31): die Adresse steht in actors, nicht in der Kette; actor:<id> genügt.
    append(db, { kind: "actor", actor_id: null, resource: "actor:" + id, text: "actor created by admin cli" });
  }
  if (!row) throw new Error("unbekannter Akteur: " + e);
  return row;
}

// Ein Konto nach seiner Nummer oder seiner Mailadresse. Statt der Nummer geht auch, was in einer Meldung steht und sie
// enthält: die Adresse der Seite (…/p/<nummer>) oder einer Datei (…/api/files/<nummer>/…), damit niemand eine Nummer
// abschreiben muss, auf dieser Plattform und auf keiner anderen.
// Eine Adresse mit einem Namen (…/contributors/<name>) benennt kein Konto (Prüfung vom 2026-12-27, F1): sie gehört, wer
// gerade als Erster dieses Namens öffentlich ist. Ist die gemeldete Seite zurückgehalten, ausgeschaltet oder umbenannt,
// steht dort ein Unbeteiligter gleichen Namens, und der Befehl träfe ihn. Darum nennt er dafür nur alle, die so heissen.
function account(which) {
  const s = String(which || "").trim(), own = new URL(SITE).origin;
  let n = (/^\d{1,12}$/.exec(s) || [])[0];
  if (s.startsWith("/") || /^[a-z][a-z0-9+.-]*:/i.test(s)) {
    let u = null; try { u = new URL(s, own); } catch { /* keine Adresse */ }
    if (!u || u.origin !== own) throw new Error(`«${s}» ist keine Adresse auf ${own}`);
    const name = /^\/contributors\/([a-z0-9_-]{1,96})\/?$/i.exec(u.pathname);
    if (name) throw new Error(`eine Adresse mit einem Namen kann das Konto wechseln. Bitte die Seite ansehen und den Befehl mit der Nummer wiederholen. ${namesakes(name[1])}`);
    n = (/^\/(?:p|api\/files)\/(\d{1,12})(?:\/|$)/.exec(u.pathname) || [])[1];
    if (!n) throw new Error(`«${s}» nennt kein Konto; es braucht ${own}/p/<nummer>, ${own}/api/files/<nummer>/… oder die Nummer allein`);
  }
  const row = n ? db.prepare("SELECT * FROM actors WHERE id = ?").get(Number(n)) : actorByEmail(s, false);
  if (!row) throw new Error("kein Konto mit der Nummer " + n);
  if (row.kind !== "email" || !row.email) throw new Error(`Konto ${row.id} ist gelöscht oder gehört einem Dienst`);
  return row;
}
// Alle Konten, die unter diesem Namen in der Adresse stehen könnten, auch mit Nummer dahinter («anna_meier_4»), auch die mit
// ausgeschalteter Seite und die zurückgehaltenen: gerade die fehlen dort, wo die Adresse jetzt hinführt.
function namesakes(slug) {
  const s = slug.toLowerCase().replace(/-/g, "_"), base = s.replace(/_\d+$/, "");
  const all = db.prepare("SELECT a.id, a.name, a.public_page, h.since FROM actors a LEFT JOIN holds h ON h.actor_id = a.id WHERE a.kind = 'email' AND a.email IS NOT NULL AND a.name IS NOT NULL ORDER BY a.id").all()
    .filter((x) => [s, base].includes(slugify(x.name)));
  return all.length ? "Unter diesem Namen:" + all.map((x) => `\n  ${x.id}  «${x.name}», Seite ${x.public_page ? "an" : "aus"}${x.since ? ", zurückgehalten" : ""}  ${SITE}/p/${x.id}`).join("") : "Unter diesem Namen gibt es kein Konto.";
}
// Der Grund kommt über die Standardeingabe und nie auf der Zeile (Prüfung vom 2026-12-27, F8): dort liefe ein «$(…)» aus
// einem eingefügten Text als Befehl, und der Grund bliebe in der Geschichte der Shell und im Protokoll von sudo stehen,
// auch wenn er hier mit dem Freigeben längst gelöscht ist.
async function reasonFor(target, about = "") {
  if (process.argv.length > 4) throw new Error(`der Grund gehört nicht auf die Zeile, er bliebe in der Geschichte der Shell stehen: nur «${cmd} <nummer>», dann den Grund eintippen oder mit «< grund.txt» mitgeben`);
  if (process.stdin.isTTY) console.error(`${about}Konto ${target.id} (${target.email || "gelöscht"}, «${target.name || "ohne Namen"}»), ${SITE}/p/${target.id}\nDer Grund geht wörtlich an das Konto: keine Namen von Dritten. Fertig mit Strg-D auf einer leeren Zeile, abbrechen mit Strg-C:`);
  let text = ""; process.stdin.setEncoding("utf8"); for await (const part of process.stdin) text += part;
  if (!text.trim()) throw new Error("der Grund fehlt: er kommt über die Standardeingabe und geht wörtlich an das Konto");
  return text.trim();
}
// Ein Brief über das Skript des Dienstes. Antworten auf hold und lift gehen an info@: darüber entscheidet eine Person. Der
// Brief zu einem Modul nennt keine Adresse, wie jeder Entscheid des Dienstes; dann setzt das Skript das Postfach der Plattform.
const INFO = process.env.INFO_INBOX || "info@entrosana.com", SITE = process.env.PUBLIC_ORIGIN || "https://entrosana.app";
function letter(to, { subject, text }, reply_to = INFO) {
  const r = spawnSync("python3", [process.env.MAIL_SEND || join(HERE, "..", "tools", "mail-send.py")], { input: JSON.stringify({ to, subject, text, ...(reply_to ? { reply_to } : {}) }), encoding: "utf8", timeout: 60e3 });
  return r.status === 0 ? null : String(r.stderr || (r.error && r.error.code) || r.status || "kein Ergebnis").trim().split("\n").pop().slice(0, 120);
}

try {
  if (cmd === "grant" || cmd === "revoke") {
    if (!ROLES.includes(b)) throw new Error("Rolle muss eine von " + ROLES.join(", ") + " sein");
    const target = actorByEmail(a, cmd === "grant");
    const by = flag === "--by" && byEmail ? actorByEmail(byEmail, false).id : null;
    if (cmd === "grant") {
      db.prepare("INSERT OR IGNORE INTO roles(actor_id, role, granted_by, granted) VALUES (?,?,?,?)").run(target.id, b, by, now());
      append(db, { kind: "grant", actor_id: by, resource: "actor:" + target.id, text: `role ${b} granted to actor ${target.id}` });
    } else {
      db.prepare("DELETE FROM roles WHERE actor_id = ? AND role = ?").run(target.id, b);
      append(db, { kind: "revoke", actor_id: by, resource: "actor:" + target.id, text: `role ${b} revoked from actor ${target.id}` });
    }
    console.log(`${cmd}: ${b} ${cmd === "grant" ? "→" : "←"} ${target.email}`);
  } else if (cmd === "token") {
    // Zugangsmarke für eine bekannte Adresse ausgeben, ohne Mail. Wird einmal gezeigt.
    const target = actorByEmail(a, false);
    const days = Number(b) > 0 ? Number(b) : 30;
    const t = issueToken(db, target.id, days);
    // Wer auf der Maschine eine Marke bekommt, gilt als bestätigt (025): der Eigentümer bürgt für die Adresse.
    db.prepare("UPDATE actors SET confirmed = COALESCE(confirmed, ?) WHERE id = ?").run(now(), target.id);
    append(db, { kind: "token.cli", actor_id: null, resource: "actor:" + target.id, text: `token issued on the machine for actor ${target.id}, ${days} days` });
    console.log(t.token);
  } else if (cmd === "hold") {
    // Erst zurückhalten, dann schreiben: geht der Brief nicht hinaus, bleibt das Konto trotzdem zurückgehalten, der Befehl
    // sagt es und endet mit 1. Noch einmal mit der Nummer ersetzt den Grund und schickt den Brief wieder.
    const first = account(a);
    // Ohne Bestätigung hat nie jemand einen Link an diese Adresse geöffnet: es ist nichts öffentlich, und der Brief ginge an Fremde.
    if (!first.confirmed) throw new Error(`Konto ${first.id} ist nicht bestätigt: es zeigt nichts öffentlich`);
    // Nach dem Eintippen noch einmal gelesen: die Person kann ihr Konto inzwischen gelöscht haben.
    const reason = await reasonFor(first), target = account(String(first.id));
    const h = setHold(db, target.id, reason), m = compose("hold", target.ui_lang, { name: target.name, reason: h.reason, mailbox: INFO, site: SITE });
    console.log(`hold: Konto ${target.id} (${target.email}, «${target.name || "ohne Namen"}») ist aus der Öffentlichkeit genommen, seit ${h.since}${h.again ? "; der Grund ist ersetzt" : ""}. Kopien in Zwischenspeichern verfallen nach fünf Minuten.`);
    const why = letter(target.email, m);
    if (why === null) { holdMailed(db, target.id); console.log(`Brief an das Konto verschickt:\n\n${m.subject}\n\n${m.text}`); }
    else { console.error(`Der Brief ging NICHT hinaus (${why}). Das Konto bleibt zurückgehalten. Noch einmal schicken: node api/admin.mjs hold ${target.id}, mit demselben Grund.`); process.exitCode = 1; }
  } else if (cmd === "lift") {
    const target = account(a);
    if (!liftHold(db, target.id)) throw new Error(`Konto ${target.id} ist nicht zurückgehalten`);
    console.log(`lift: Konto ${target.id} (${target.email}) zeigt wieder, was es selbst öffentlich gestellt hat`);
    // Auch hier zuerst die Sache, dann der Brief. Geht er nicht hinaus, gibt es nichts zu wiederholen (die Zeile ist weg):
    // der Befehl zeigt den Text, damit ihn jemand von Hand schickt, und endet mit 1.
    const m = compose("lift", target.ui_lang, { name: target.name }), why = letter(target.email, m), text = `\n\n${m.subject}\n\n${m.text}`;
    if (why === null) console.log("Brief an das Konto verschickt:" + text);
    else { console.error(`Der Brief ging NICHT hinaus (${why}). Freigegeben ist das Konto trotzdem. Von Hand schicken:${text}`); process.exitCode = 1; }
  } else if (cmd === "unpublish") {
    // Wie bei hold: der Grund wird verlangt und geht wörtlich an die Person; erst die Sache, dann der Brief. Geht er nicht
    // hinaus, steht das in der Kette, der Befehl zeigt den Text, damit ihn jemand von Hand schickt, und endet mit 1.
    const read = () => { const c = /^\d{1,12}$/.test(a || "") && db.prepare("SELECT * FROM contributions WHERE id = ?").get(Number(a));
      if (!c) throw new Error("kein Beitrag #" + a); if (c.status !== "published") throw new Error("nicht veröffentlicht (Stand: " + c.status + ")"); return c; };
    const person = (c) => db.prepare("SELECT * FROM actors WHERE id = ?").get(c.actor_id), first = read();
    const reason = await reasonFor(person(first), `Beitrag ${first.id} «${line(first.title, 160)}», ${SITE}/modules/${first.slug}\n`);
    const c = read(), target = person(c), back = takeBack(db, c, reason);   // nach dem Eintippen noch einmal gelesen
    console.log(`unpublish: modules/${c.slug} ist aus dem Katalog genommen${back.removed ? "" : " (stand schon nicht mehr in der Datei)"}, mit Beitragenden und Punkten. Der Beitrag ${c.id} ${back.erased ? "ist gelöscht, sein Konto gibt es nicht mehr" : "steht wieder auf «admitted»"}.`);
    if (!target.email) console.log(`Kein Brief: das Konto ${target.id} ist gelöscht.`);
    else {
      const m = compose("takenBack", target.ui_lang, { id: c.id, title: c.title, reason: back.reason, site: SITE }), why = letter(target.email, m, null), text = `\n\n${m.subject}\n\n${m.text}`;
      append(db, { kind: "decision.mail", actor_id: null, resource: "contribution:" + c.id, text: why === null ? "taken back: decision mail sent" : "taken back: decision mail failed" });
      if (why === null) console.log("Brief an das Konto verschickt:" + text);
      else { console.error(`Der Brief ging NICHT hinaus (${why}). Zurückgenommen ist das Modul trotzdem. Von Hand schicken:${text}`); process.exitCode = 1; }
    }
  } else if (cmd === "purge") {
    // Scheitert eine Regel, sind die anderen trotzdem gelaufen (maintenance.mjs): sagen, was geräumt ist und was
    // nicht, und mit 1 enden, damit der Timer (entrosana-hub-purge.service) als gescheitert dasteht.
    try { console.log(JSON.stringify({ purged: purge(db) })); }
    catch (e) { if (!e.out) throw e; console.log(JSON.stringify({ purged: e.out, failed: e.failed })); process.exitCode = 1; }
  } else if (cmd === "list") {
    for (const r of db.prepare(`SELECT a.id, a.kind, a.email, a.name, h.since, h.reason, h.mailed, GROUP_CONCAT(r.role) AS roles
                                FROM actors a LEFT JOIN roles r ON r.actor_id = a.id LEFT JOIN holds h ON h.actor_id = a.id GROUP BY a.id ORDER BY a.id`).all())
      console.log(`${String(r.id).padStart(3)}  ${r.kind.padEnd(8)} ${(r.email || r.name || "").padEnd(32)} ${r.roles || "-"}`
        + (r.since ? `\n     zurückgehalten seit ${r.since}, ${r.mailed ? "Brief vom " + r.mailed : "KEIN Brief hinausgegangen"}: ${r.reason.replace(/\s+/g, " ")}` : ""));
  } else if (cmd === "verify-chain") {
    const v = verify(db); console.log(JSON.stringify(v)); process.exitCode = v.ok ? 0 : 1;
  } else {
    console.log("Befehle: grant <email> <role> [--by <email>] | revoke <email> <role> | token <email> [tage] | unpublish <nummer> (Grund über die Standardeingabe) | hold <nummer> (Grund über die Standardeingabe) | lift <nummer> | purge | list | verify-chain"); process.exitCode = 2;
  }
} catch (e) { console.error("Fehler:", e.message); process.exitCode = 1; }
finally { db.close(); }
