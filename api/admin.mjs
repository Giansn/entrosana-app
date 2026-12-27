#!/usr/bin/env node
// admin.mjs — Verwaltung auf der Maschine, als Eigentümer. Kein Netz.
//   node api/admin.mjs grant <email> <role> [--by <email>]
//   node api/admin.mjs revoke <email> <role>
//   node api/admin.mjs hold <email|nummer> <grund>     nimmt aus der Öffentlichkeit, was das Konto zeigt (029), und schreibt ihm
//   node api/admin.mjs lift <email|nummer>             gibt es wieder frei, so wie das Konto es eingestellt hat
//   node api/admin.mjs list
//   node api/admin.mjs verify-chain
// «Kein Netz» mit einer Ausnahme: hold verschickt einen Brief, über dasselbe Skript wie der Dienst (tools/mail-send.py).
import { open } from "./db.mjs";
import { append, verify } from "./audit.mjs";
import { issueToken } from "./auth.mjs";
import { appendEntry, removeEntry, entryFor } from "./publish.mjs";
import { publishChecks } from "./contributions.mjs";
import { purge } from "./maintenance.mjs";
import { setHold, liftHold, holdMailed } from "./hold.mjs";
import { publicProfileBySlug } from "./journal.mjs";
import { compose } from "./mails.mjs";
import { spawnSync } from "node:child_process";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const { db } = open(process.env.DB_PATH || join(HERE, "db", "hub.sqlite"));
const [cmd, a, b, flag, byEmail] = process.argv.slice(2);
const now = () => new Date().toISOString();
const ROLES = ["submitter", "reviewer", "owner", "editor", "school", "teacher", "parent", "learner"];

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

// Ein Konto nach seiner Nummer oder seiner Mailadresse. Statt der Nummer geht auch, was in einer Meldung steht: die Adresse
// der Seite (…/p/<nummer>) oder einer Datei (…/api/files/<nummer>/…), damit niemand eine Nummer abschreiben muss; und
// …/contributors/<name>, was der Browser an der Seite zeigt, solange sie unter diesem Namen öffentlich ist.
function account(which) {
  const s = String(which || "").trim(), at = (re) => (new RegExp("^(?:https://[^/?#]+)?/" + re + "(?:[/?#]|$)").exec(s) || [])[1], slug = at("contributors/([a-z0-9_-]{1,80})");
  const page = slug && publicProfileBySlug(db, slug); if (slug && !page) throw new Error(`unter /contributors/${slug} steht keine öffentliche Seite; die Nummer des Kontos zeigt «list»`);
  const n = page ? page.id : (/^(\d{1,12})$/.exec(s) || [])[1] || at("(?:p|api/files)/(\\d{1,12})");
  const row = n ? db.prepare("SELECT * FROM actors WHERE id = ?").get(Number(n)) : actorByEmail(s, false);
  if (!row) throw new Error("kein Konto mit der Nummer " + n);
  if (row.kind !== "email" || !row.email) throw new Error(`Konto ${row.id} ist gelöscht oder gehört einem Dienst`);
  return row;
}
// Ein Brief über das Skript des Dienstes. Antworten gehen an info@: dort liest eine Person.
const INFO = process.env.INFO_INBOX || "info@entrosana.com", SITE = process.env.PUBLIC_ORIGIN || "https://entrosana.app";
function letter(to, { subject, text }) {
  const r = spawnSync("python3", [process.env.MAIL_SEND || join(HERE, "..", "tools", "mail-send.py")], { input: JSON.stringify({ to, subject, text, reply_to: INFO }), encoding: "utf8", timeout: 60e3 });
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
    // sagt es und endet mit 1. Dieselbe Zeile noch einmal ersetzt den Grund und schickt den Brief wieder.
    const target = account(a), reason = process.argv.slice(4).join(" ").trim();
    if (!reason) throw new Error("hold <email|nummer> <grund>: der Grund fehlt. Er geht wörtlich an das Konto: keine Namen von Dritten");
    // Ohne Bestätigung hat nie jemand einen Link an diese Adresse geöffnet: es ist nichts öffentlich, und der Brief ginge an Fremde.
    if (!target.confirmed) throw new Error(`Konto ${target.id} ist nicht bestätigt: es zeigt nichts öffentlich`);
    const h = setHold(db, target.id, reason), m = compose("hold", target.ui_lang, { name: target.name, reason: h.reason, mailbox: INFO, site: SITE });
    console.log(`hold: Konto ${target.id} (${target.email}, «${target.name || "ohne Namen"}») ist aus der Öffentlichkeit genommen, seit ${h.since}${h.again ? "; der Grund ist ersetzt" : ""}. Kopien in Zwischenspeichern verfallen nach fünf Minuten.`);
    const why = letter(target.email, m);
    if (why === null) { holdMailed(db, target.id); console.log(`Brief an das Konto verschickt:\n\n${m.subject}\n\n${m.text}`); }
    else { console.error(`Der Brief ging NICHT hinaus (${why}). Das Konto bleibt zurückgehalten. Noch einmal schicken: dieselbe Zeile wieder ausführen.`); process.exitCode = 1; }
  } else if (cmd === "lift") {
    const target = account(a);
    if (!liftHold(db, target.id)) throw new Error(`Konto ${target.id} ist nicht zurückgehalten`);
    console.log(`lift: Konto ${target.id} (${target.email}) zeigt wieder, was es selbst öffentlich gestellt hat`);
  } else if (cmd === "publish" || cmd === "unpublish") {
    const c = db.prepare("SELECT * FROM contributions WHERE id = ?").get(Number(a));
    if (!c) throw new Error("kein Beitrag #" + a);
    const actor = db.prepare("SELECT * FROM actors WHERE id = ?").get(c.actor_id);
    if (cmd === "publish") {
      if (c.status !== "admitted") throw new Error("nur angenommene Beiträge gehen durch das Tor (Stand: " + c.status + ")");
      const fails = publishChecks(c, actor);
      if (fails.length) throw new Error("Tor zu: " + fails.join("; "));
      const r = appendEntry("modules", entryFor(c, actor));
      db.prepare("UPDATE contributions SET status = 'published', published = ?, published_by = NULL, slug = ? WHERE id = ?").run(now(), r.slug, c.id);
      append(db, { kind: "publish", actor_id: null, resource: "contribution:" + c.id, text: `published as modules/${r.slug} via cli (owner on the machine)` });
      console.log("publish: modules/" + r.slug + " (Sicherung " + r.backup + ")");
    } else {
      if (c.status !== "published") throw new Error("nicht veröffentlicht (Stand: " + c.status + ")");
      const r = c.slug ? removeEntry("modules", c.slug) : { removed: false };
      db.prepare("UPDATE contributions SET status = 'admitted', published = NULL, published_by = NULL, slug = NULL WHERE id = ?").run(c.id);
      append(db, { kind: "unpublish", actor_id: null, resource: "contribution:" + c.id, text: `taken back from the catalogue via cli (modules/${c.slug})` });
      console.log("unpublish: modules/" + c.slug + (r.removed ? "" : " (war nicht in der Datei)"));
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
    console.log("Befehle: grant <email> <role> [--by <email>] | revoke <email> <role> | token <email> [tage] | publish <id> | unpublish <id> | hold <email|nummer> <grund> | lift <email|nummer> | purge | list | verify-chain"); process.exitCode = 2;
  }
} catch (e) { console.error("Fehler:", e.message); process.exitCode = 1; }
finally { db.close(); }
