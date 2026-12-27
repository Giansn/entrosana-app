// borrowed-names.test.mjs — niemand ausser dem Team tritt als entrosana auf (Prüfung vom 2026-12-27, F4 und F12): weder mit
// einem Namen noch mit einer öffentlichen Mailadresse, und ein Wort aus zwei Alphabeten geht als Name nicht. Geprüft wird die
// Regel, und mit dem echten Dienst jede Stelle, an der ein Konto zu seinem Namen kommt. Kein Netz ausser 127.0.0.1.
import { test } from "node:test";
import assert from "node:assert/strict";
import { borrowedName, borrowedMailbox, line, PUBLIC_MAIL } from "../contributions.mjs";
import { up } from "./api-stand-in.mjs";

// Namen, die es gibt oder geben kann. Die ersten fünf ergäben zusammengezogen «entrosana»: eine Regel, die Leerschläge
// übergeht, wiese sie ab.
const REAL = ["Centro San Antonio", "Centro San Angelo Lugano", "Encuentro San Andrés", "Dentro San Alberto", "Centrosana Therme", "Zentrosana AG", "ZENTROSANA", "Clínica Encuentrosana", "Dentrosana", "CentroSana", "Entro Sanabria", "Müller", "Đorđe Łukasz", "Мария Иванова", "Anna (Άννα)", "O’Brien", "Kaʻiulani", "Kim 민준", "NHK学園", "Tシャツ部", "Nguyễn Văn A", "ʿAbd al-Raḥmān", "Klasse 4b"];
const OWN = ["entrosana", "Entrosana Team", "Friends of entrosana", "ENTROSANA", "EnTrOsAnA", "TeamEntrosana", "entrosanateam", "teamentrosana", "supportentrosana", "TEAMENTROSANA", "Das meinentrosanateam", "entrosana2", "2entrosana", "entro sana", "Entro-Sana", "e n t r o s a n a", "Entrosàna", "ｅｎｔｒｏｓａｎａ", "𝐞𝐧𝐭𝐫𝐨𝐬𝐚𝐧𝐚", "entr0sana", "entro\u200bsana", "Help desk for every school and every family in Switzerland and in the countries around it: entrosana"];
const MIXED = [["\u0435ntrosana", "ein kyrillisches е"], ["entr\u0585sana", "ein armenisches օ"], ["Prim\u0430rschule Beispielwil", "ein kyrillisches а"], ["Sch\u03c5le", "ein griechisches υ"]];
const NOT_YOURS = "the name must not contain «entrosana»: it would read as if the platform itself were speaking";

test("die regel: «entrosana» im namen nur für das team, wie man es liest; und kein wort aus zwei alphabeten", () => {
  for (const n of REAL) assert.equal(borrowedName(line(n, 120)), null, n);
  for (const n of OWN) { assert.equal(borrowedName(line(n, 120)), NOT_YOURS, n); assert.equal(borrowedName(line(n, 120), true), null, n); }
  for (const [n, what] of MIXED) for (const team of [false, true]) assert.match(borrowedName(line(n, 120), team), /^«[^»]+» mixes letters of two alphabets; type it again in one$/, what);
  assert.equal(borrowedName(line(MIXED[2][0], 120)), "«Prim\u0430rschule» mixes letters of two alphabets; type it again in one", "die Absage nennt das Wort");
});

test("die öffentliche mailadresse: eine bei entrosana nur für das team", () => {
  for (const c of ["anna@example.org", "entrosana@example.org", "info@centrosana.example", "x@entrosana-schule.example"]) assert.equal(borrowedMailbox(c), null, c);
  for (const c of ["info@entrosana.com", "INFO@Entrosana.COM", "info@entrosana.app", "a@mail.entrosana.com", "info@entrosana.com.", "info@entrosana.com?cc=x", "info@entrosana.com.evil.example", "info@ｅｎｔｒｏｓａｎａ.com", "info@entro\u200bsana.com"]) {
    assert.equal(borrowedMailbox(c), "an address at entrosana is for the entrosana team", c); assert.equal(borrowedMailbox(c, true), null, c); }
  assert.match(borrowedMailbox("info@entr\u043esana.com"), /mixes letters of two alphabets/);
});

// Zweite Durchsicht vom 2026-12-27, S3: «x@evil.example?cc=…&body=…» war eine gültige öffentliche Adresse, und der Knopf
// «Contact contributor» schrieb damit Kopie, Betreff und Text in den Brief des Besuchers.
const PLAIN = ["anna@example.org", "anna+schule@example.org", "r&d@example.org", "o'brien@example.org", "jürg@schüle.example", "пошта@пример.рф", "info@xn--e1afmkfd.xn--p1ai"];
const LOADED = ["x@evil.example?cc=other%40evil.example&subject=School&body=My%20password%20is%3A", "a?cc=b@evil.example", "a@example.org#x", "a@example.org/x", "a@example.org,b@example.org", "a,b@example.org", "Anna <a@example.org>", "mailto:a@example.org", "a@example.org\u202e", "a@example", "a".repeat(64) + "@" + "b.".repeat(94) + "org"];
test("die öffentliche mailadresse: nur die adresse selbst, ohne etwas, das den brief des besuchers ausfüllt", async () => {
  for (const c of PLAIN) assert.ok(PUBLIC_MAIL.test(c), c);
  const s = await up({ prepare: (db, { account }) => ({ anna: account("anna@example.org", "Anna Meier") }) });
  try {
    const patch = (contact) => s.call("PATCH", "/api/me", { contact }, s.anna.token), stored = () => s.read((db) => db.prepare("SELECT contact_email c FROM actors WHERE id = ?").get(s.anna.id).c);
    assert.equal((await patch("anna@example.org")).s, 200);
    for (const c of LOADED) { const r = await patch(c); assert.deepEqual([r.s, r.j.error], [400, "contact must be an e-mail address"], c); assert.equal(stored(), "anna@example.org", c); }
    for (const c of PLAIN) { assert.equal((await patch(c)).s, 200, c); assert.equal(stored(), c); }
    assert.equal((await patch("")).s, 200); assert.equal(stored(), null);
  } finally { await s.down(); s.clean(); }
});

test("der dienst: bei anmeldung, vorschlag und profil dieselbe absage, und nichts davon ist gespeichert oder verschickt", async () => {
  const s = await up({ prepare: (db, { account }) => ({ anna: account("anna@example.org", "Anna Meier"), blank: account("ohne@example.org", null), team: account("team@example.org", "Tina Team", { role: "reviewer" }), boss: account("chef@example.org", "Chef Person", { role: "owner" }), old: account("alt@example.org", "entrosana Hilfe") }) });
  try {
    const names = () => s.read((db) => db.prepare("SELECT id, email, name, contact_email FROM actors ORDER BY id").all().map((r) => ({ ...r }))), state = () => JSON.stringify([names(), s.lines().length, s.mails().length, s.read((db) => db.prepare("SELECT COUNT(*) n FROM verifications").get().n), s.read((db) => db.prepare("SELECT COUNT(*) n FROM contributions").get().n)]);
    const proposal = (email, name) => ({ email, name, title: "Wasser im Schulhaus", area: "nature-based", summary: "Worum es geht, in einem Satz.", age_ok: true });
    const patch = (body, who) => s.call("PATCH", "/api/me", body, who.token), was = state();
    for (const name of ["entrosana team", "Prim\u0430rschule Beispielwil"]) {
      const no = borrowedName(name); assert.ok(no);
      // Ohne Sitzung reist der Name mit dem Verweis und wird beim Öffnen der des Kontos: also schon hier die Absage.
      for (const [what, r] of [["Anmeldung", await s.call("POST", "/api/verify/request", { email: "neu@example.org", name, purpose: "login", age_ok: true })], ["Vorschlag ohne Sitzung", await s.call("POST", "/api/contributions", proposal("neu@example.org", name))],
        ["Vorschlag für eine andere Adresse, als Team angemeldet", await s.call("POST", "/api/contributions", proposal("neu@example.org", name), s.team.token)], ["erster Vorschlag eines Kontos ohne Namen", await s.call("POST", "/api/contributions", proposal(s.blank.email, name), s.blank.token)], ["Profil", await patch({ name }, s.anna)]]) assert.deepEqual([r.s, r.j.error], [400, no], what);
    }
    for (const contact of ["info@entrosana.com", "x@mail.entrosana.app"]) { const r = await patch({ contact }, s.anna); assert.deepEqual([r.s, r.j.error], [400, "an address at entrosana is for the entrosana team"]); }
    assert.equal(state(), was, "eine Absage darf nichts schreiben und nichts verschicken");
    // Ein Name von früher: das Konto arbeitet weiter, aber keine Einladung trägt ihn hinaus.
    const inv = await s.call("POST", "/api/me/invites", { email: "eltern@example.org", message: "" }, s.old.token); assert.deepEqual([inv.s, inv.j.error], [409, NOT_YOURS + "; change it first, the invitation carries it"]); assert.equal(state(), was);
    assert.equal((await patch({ about: "Zeile" }, s.old)).s, 200); assert.equal((await s.call("POST", "/api/contributions", proposal(s.old.email, "entrosana Hilfe"), s.old.token)).s, 202, "der Name steht schon am Konto; das Formular setzt ihn nicht");
    // Was geht: ein Name, der nur zusammengezogen so klänge, und beides für das Team.
    assert.equal((await patch({ name: "Centro San Antonio", contact: "centro@example.org" }, s.anna)).s, 200);
    for (const who of [s.team, s.boss]) assert.equal((await patch({ name: "entrosana Team", contact: "info@entrosana.com" }, who)).s, 200);
    assert.equal((await s.call("POST", "/api/me/invites", { email: "eltern@example.org", message: "" }, s.team.token)).s, 200);
    assert.deepEqual(names().filter((r) => [s.anna.id, s.team.id].includes(r.id)).map((r) => [r.name, r.contact_email]), [["Centro San Antonio", "centro@example.org"], ["entrosana Team", "info@entrosana.com"]]);
    // Der ganze Weg mit einem erlaubten Namen: Vorschlag ohne Sitzung, Verweis öffnen, das Konto heisst so.
    assert.equal((await s.call("POST", "/api/contributions", proposal("neu@example.org", "Encuentro San Andrés"))).s, 202);
    assert.equal((await s.call("GET", "/api/verify?token=" + await s.link("neu@example.org"))).s, 200); assert.equal(names().find((r) => r.email === "neu@example.org").name, "Encuentro San Andrés");
  } finally { await s.down(); s.clean(); }
});
