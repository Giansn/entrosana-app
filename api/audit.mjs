// audit.mjs — die Kette des Servers. Jede Zeile trägt den Hash der vorherigen;
// verify() rechnet alles nach. Was hier steht, sind Handlungen des Servers und
// seiner Akteure, nicht die Aufzeichnungen der Nutzer.
import { createHash } from "node:crypto";

export function payload(r) {
  return [r.t, r.kind, r.actor_id ?? "", r.resource ?? "", r.text].join("|");
}
const sha = s => createHash("sha256").update(s).digest("hex");

// Die Kette nimmt nie eine Adresse auf (2026-12-27, zweite Runde, D2). Sie ist dauerhaft und lässt sich nicht kürzen,
// und die Datenschutzerklärung sagt, dass in ihr keine Adresse der Menschen steht, die die Plattform benutzen. Was wie
// eine E-Mail-Adresse aussieht, wird darum hier, an der einen Stelle, durch die jede Zeile geht, zu «<address>»: in
// text und in resource. Gemeint ist jedes Wort mit einem @ zwischen zwei Teilen, auch «"anna meier"@example.org»,
// «anna@[192.0.2.1]», ein kodiertes Wort («=?utf-8?q?…?=@…») und «root@localhost». Ein Wort endet an Leerraum und an
// den Zeichen < > ( ) [ ] \ , ; : " (die in einer Adresse nur in Anführungszeichen stehen dürfen); alles andere, auch
// ' { } | und `, gehört dazu, damit von «o'brien@…» oder «a{b}@…» nichts stehen bleibt. Ein Satzzeichen am Ende bleibt
// stehen. Der Rückblick am Anfang lässt den Abgleich nur am Beginn eines Wortes ansetzen: so bleibt die Arbeit an
// einer langen Zeile linear. Gespeicherte Zeilen bleiben, wie sie sind: ihr Hash hängt an ihrem Wortlaut.
const SEP = "\\s<>()\\[\\]\\\\,;:\"";
const ADDRESS = new RegExp(`(?:"[^"\\n]{0,64}"|(?<![^${SEP}@])[^${SEP}@]+)(?:@(?:\\[[^\\]\\s]{1,45}\\]|[^${SEP}@]*[^${SEP}@.!?]))+`, "g");
export const noAddress = (s) => (typeof s === "string" ? s.replace(ADDRESS, "<address>") : s);

export function append(db, { kind, actor_id = null, resource = null, text }) {
  text = noAddress(text); resource = noAddress(resource);
  db.exec("BEGIN IMMEDIATE");
  try {
    const last = db.prepare("SELECT hash FROM audit ORDER BY seq DESC LIMIT 1").get();
    const prev = last ? last.hash : "";
    const r = { t: new Date().toISOString(), kind, actor_id, resource, text };
    const hash = sha(prev + "|" + payload(r));
    db.prepare("INSERT INTO audit(prev, hash, t, kind, actor_id, resource, text) VALUES (?,?,?,?,?,?,?)")
      .run(prev, hash, r.t, kind, actor_id, resource, text);
    db.exec("COMMIT");
    return { ...r, prev, hash };
  } catch (e) { db.exec("ROLLBACK"); throw e; }
}

// Zeile um Zeile (2026-12-27, dritte Runde, E1): .all() holte die ganze Kette in den Speicher, bei 400 000 Zeilen über
// 300 MB, mehr als der Dienst haben darf; die Konsole des Eigentümers ruft das auf jeder Seite eines Vorschlags.
export function verify(db) {
  let prev = "", n = 0;
  for (const r of db.prepare("SELECT * FROM audit ORDER BY seq").iterate()) {
    if (r.prev !== prev) return { ok: false, at: r.seq, why: "prev mismatch" };
    if (sha(prev + "|" + payload(r)) !== r.hash) return { ok: false, at: r.seq, why: "hash mismatch" };
    prev = r.hash; n++;
  }
  return { ok: true, n };
}
