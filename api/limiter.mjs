// limiter.mjs — die Stundengrenzen des Dienstes: die Zahlen, was als ein Netz zählt, und der Zähler dahinter.
//
// 2026-12-27, vierte Runde, N1 (Befund der dritten unabhängigen Prüfung). Bis dahin stand der Zähler in server.mjs:
// eine Tabelle ohne Obergrenze, je Anfrage ein Eintrag für eine Stunde (755 Bytes; 500 000 Anfragen mit je einem neuen
// Schlüssel hielten 360 MB, mehr als der Dienst haben darf), und eine IPv6-Adresse zählte für sich, obwohl jedem
// Anschluss 2^64 davon gehören. Ohne Fremdabhängigkeiten und ohne Zustand ausserhalb des Speichers, wie zuvor.
import { isIPv4, isIPv6 } from "node:net";

export const HOUR = 3600e3;

// Jede Grenze je Stunde, an einem Ort. Jede liegt zwischen 5 und 1200: so sagt es die Datenschutzerklärung («between
// 5 and 1,200 actions per hour, depending on the action»), und limits.test.mjs hält es fest. Drei davon lassen sich
// über die Umgebung setzen (MAIL_CAP, SIGNIN_CAP, CONTACT_CAP: für Tests kleiner, nie über 1200).
export const LIMITS = Object.freeze({
  visitor: 5,        // je Netz, ohne Konto: Vorschlag, Anfrage und Kontakt zusammen; für sich je Anschluss: Anmeldelinks
  connection: 15,    // je Anschluss (network(ip, 48)), ohne Konto: Vorschlag, Anfrage und Kontakt zusammen
  mailbox: 5,        // je Postfach: Briefe aus Vorschlag, Anfrage, Kontakt und Einladung zusammen
  signin: 9,         // je Postfach: Anmeldelinks, gezählt als drei in 20 Minuten: so lange gilt ein Link (server.mjs)
  signinMore: 30,    // alle Anschlüsse zusammen: Anmeldelinks ab dem sechsten eines Anschlusses (eine Klasse meldet sich an)
  invitations: 10,   // je Konto: Versuche einzuladen
  contactMail: 20,   // alle zusammen: Briefe des Kontaktformulars (CONTACT_CAP)
  mail: 60,          // alle zusammen: Briefe ohne die Anmeldelinks (MAIL_CAP)
  signinMail: 60,    // alle zusammen: Anmeldelinks (SIGNIN_CAP)
  journal: 60,       // je Konto: neue Journaleinträge
  uploads: 60,       // je Konto: hochgeladene Dateien
  checks: 60,        // je Konto: «check now»
  points: 120,       // je Konto: Punkte setzen und zurücknehmen
  account: 120,      // je Konto: Aufrufe, die eine Zeile in die Kette schreiben
  requests: 200,     // alle zusammen: gespeicherte Anfragen
  heartbeats: 600,   // je Dienst: Lebenszeichen
  team: 1200,        // wie account, für Eigentümer und Prüfende
  search: 1200,      // je Netz: Suchanfragen (eine Klasse hinter einem Anschluss sucht viel)
});
// Eine Grenze aus der Umgebung: eine ganze Zahl ab 1, höchstens 1200; alles andere ist die Vorgabe.
export const fromEnv = (value, fallback) => { const n = Number(value); return Number.isInteger(n) && n >= 1 ? Math.min(n, 1200) : fallback; };

// Was als ein Netz zählt (N1a). Eine IPv4-Adresse wie bisher für sich. Von einer IPv6-Adresse die ersten 64 Bit: der
// Rest gehört demselben Anschluss, und wer ihn durchzählt, hatte bisher für jede Anfrage eine neue Grenze (600 von 600
// Vorschlägen in 0,6 Sekunden). Eine IPv4-Adresse in IPv6-Schreibweise («::ffff:203.0.113.9») zählt als IPv4. Was keine
// Adresse ist, teilt sich einen einzigen Schlüssel: hier wird nie zum Schlüssel, was jemand in einen Kopf der Anfrage
// geschrieben hat, und kein Schlüssel wird länger als eine Adresse.
// Fünfte Prüfung, R5: ein Anschluss hat oft nicht ein /64, sondern ein /56 oder /48, also 256 oder 65 536 davon.
// network(ip, 48) nimmt darum die ersten 48 Bit. Bei IPv4 ist beides dasselbe: die Adresse.
export function network(ip, bits = 64) {
  let s = String(ip == null ? "" : ip).trim().toLowerCase();
  if (s.length > 64) return "other";
  if (s.includes("%")) s = s.slice(0, s.indexOf("%"));                                  // ohne Zone («fe80::1%eth0»)
  if (isIPv4(s)) return s.split(".").map(Number).join(".");
  if (!isIPv6(s)) return "other";
  // die letzten 32 Bit in Punktschreibweise («::ffff:203.0.113.9») als zwei Gruppen, dann alle acht Gruppen als Zahlen
  s = s.replace(/(\d+)\.(\d+)\.(\d+)\.(\d+)$/, (_, a, b, c, d) => ((Number(a) << 8) | Number(b)).toString(16) + ":" + ((Number(c) << 8) | Number(d)).toString(16));
  const [head, tail] = s.split("::"), h = head ? head.split(":") : [], t = tail ? tail.split(":") : [];
  const g = (tail === undefined ? h : [...h, ...Array(8 - h.length - t.length).fill("0"), ...t]).map((x) => parseInt(x, 16));
  if (g.length !== 8 || g.some((x) => !(x >= 0 && x <= 0xffff))) return "other";
  if (g.slice(0, 5).every((x) => x === 0) && g[5] === 0xffff) return `${g[6] >> 8}.${g[6] & 255}.${g[7] >> 8}.${g[7] & 255}`;
  return g.slice(0, bits / 16).map((x) => x.toString(16)).join(":") + "::/" + bits;
}

// Der Zähler (N1d). Je Schlüssel die Zeiten der letzten Stunde, nie mehr als die Grenze des Schlüssels; höchstens
// maxKeys Schlüssel. Ist die Tabelle voll, gehen zuerst die abgelaufenen Schlüssel; ist sie dann noch voll, wird die
// Anfrage abgewiesen. Eine abgewiesene Anfrage fügt nichts hinzu: keinen Schlüssel und keine Zeit, auch nicht an den
// anderen Schlüsseln derselben Anfrage (take() nimmt alle oder keinen).
//
// Drei Dinge gehen über das Bestellte hinaus, jedes aus einem Grund:
//   1. Von den Schlüsseln, die ein Besucher ohne Sitzung benennt (isVisitor: Netz und Postfach), haben höchstens
//      visitorKeys Platz. Sonst füllte, wer viele Netze hat (ein /48 sind 65 536), die Tabelle in einer Minute, und
//      jedes angemeldete Konto bekäme für jede Änderung «too many changes»: sein Schlüssel fände keinen Platz mehr.
//      Der Rest der Tabelle bleibt den Konten, den Diensten und den Töpfen für alle.
//   2. Eine Grenze über FINE (60) wird in Minuten gezählt statt in Millisekunden: je Minute eine Zeit mit ihrer
//      Anzahl. So hält kein Schlüssel mehr als 61 Zeiten, was immer seine Grenze ist (sonst: 1200 je Schlüssel der
//      Suche, mal 50 000), und die volle Tabelle höchstens rund 64 MB. Eine solche Zeit gilt bis zum Ende ihrer Minute
//      und eine Stunde darüber hinaus: die Grenze ist nie überschritten, sie gibt höchstens eine Minute später wieder
//      frei. Bis 60 zählt jede Zeit auf die Millisekunde, wie bisher.
//   3. Die Tabelle ist nach der jüngsten Zeit geordnet (jede neue Zeit setzt ihren Schlüssel ans Ende). Abgelaufene
//      Schlüssel stehen darum vorn: sie zu räumen kostet nur, was abgelaufen ist, nie einen Durchgang durch alles,
//      auch nicht, wenn eine Flut neuer Schlüssel an der vollen Tabelle abprallt.
//
// Seit der fünften Prüfung zwei Dinge mehr: Ein Schlüssel kann ein kürzeres Fenster haben (das dritte Glied eines Paars;
// drei Anmeldelinks in 20 Minuten). Und mit open: true weist eine volle Tabelle niemanden ab: ein neuer Schlüssel geht
// ungezählt durch. So zählt die Suche, in einer Tabelle für sich (R4): 42 000 Suchen aus einem /48 füllten sonst die
// gemeinsame, und danach bekam jedes neue Netz auch an den Formularen und an der Anmeldung 429.
const FINE = 60;
export function limiter({ windowMs = HOUR, maxKeys = 50000, visitorKeys = 40000, isVisitor = () => false, open = false, now = Date.now } = {}) {
  const hits = new Map();   // Schlüssel → [zeit, anzahl, zeit, anzahl, …], Zeiten aufsteigend
  const minute = Math.ceil(windowMs / FINE);
  const grain = (limit) => limit > FINE ? minute : 1;
  let visitors = 0;
  const drop = (key) => { if (hits.delete(key) && isVisitor(key)) visitors--; };
  // Was an diesem Schlüssel noch gilt: Abgelaufenes vorn weg, dann die Summe.
  const live = (arr, t, g, span) => {
    let i = 0; while (i < arr.length && t - arr[i] >= span + g - 1) i += 2;             // eine Zeit steht für ihr ganzes Stück (g Millisekunden)
    if (i) arr.splice(0, i);
    let n = 0; for (let k = 1; k < arr.length; k += 2) n += arr[k];
    return n;
  };
  // Abgelaufene Schlüssel räumen: von vorn, bis einer noch gilt.
  function sweep(t = now()) {
    for (const [key, arr] of hits) { if (arr.length && t - arr[arr.length - 2] < windowMs + minute - 1) break; drop(key); }
  }
  const full = (more, moreVisitors) => hits.size + more > maxKeys || (moreVisitors > 0 && visitors + moreVisitors > visitorKeys);
  // pairs: [[schlüssel, grenze, fenster], …], das Fenster ist ohne Angabe die Stunde. Hat jeder noch Platz, bekommt jeder eine Zeit, und die Antwort ist null. Sonst
  // ändert sich nichts, und die Antwort ist der erste Schlüssel, der keinen Platz hat.
  function take(pairs) {
    const t = now(); let fresh = 0, freshVisitors = 0, first = null;
    for (const [key, limit, span = windowMs] of pairs) {
      const arr = hits.get(key);
      if (arr) { if (!(live(arr, t, grain(limit), span) < limit)) return key; }
      else { if (!(limit >= 1)) return key; fresh++; if (isVisitor(key)) freshVisitors++; if (first === null) first = key; }
    }
    if (fresh && full(fresh, freshVisitors)) { sweep(t); if (full(fresh, freshVisitors)) return open ? null : first; }
    for (const [key, limit] of pairs) {
      const g = grain(limit), q = g > 1 ? t - t % g : t, arr = hits.get(key);
      if (!arr) { hits.set(key, [q, 1]); if (isVisitor(key)) visitors++; continue; }
      if (arr.length && arr[arr.length - 2] === q) arr[arr.length - 1]++; else arr.push(q, 1);
      hits.delete(key); hits.set(key, arr);                                             // ans Ende: die jüngste Zeit steht hinten
    }
    return null;
  }
  // Die jüngste Zeit eines Schlüssels zurückgeben (sechste Prüfung, F3): der Brief ging nicht hinaus, oder sein Link ist benutzt.
  const back = (key) => { const arr = hits.get(key); if (!arr || !arr.length) return; if (--arr[arr.length - 1] < 1) arr.splice(-2); if (!arr.length) drop(key); };
  return {
    take, sweep, back,
    limited: (key, limit) => take([[key, limit]]) !== null,                             // true heisst: abgewiesen
    // Für Tests und das Protokoll: wie viele Schlüssel, wie viele davon von Besuchern, wie viele Zeiten.
    size: () => { let times = 0; for (const arr of hits.values()) times += arr.length / 2; return { keys: hits.size, visitors, times }; },
  };
}
