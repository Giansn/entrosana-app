/* Eigene Dienste (2026-09-10): Prüfvorschriften, Zielschutz und die Prüfungen selbst.
   url:  GET, bis zu fünf Weiterleitungen (jede einzeln geprüft), gut unter 400
   mcp:  JSON-RPC initialize + tools/list über Streamable HTTP; zählt die Werkzeuge
   tcp:  Verbindung zu host:port
   tls:  Zertifikat von host:443, warnt zwei Wochen vor Ablauf
   webhook: kein aktiver Test — der Dienst meldet sich an eine geheime Adresse
   Adressen im privaten Raum (LAN, Loopback, Tailnet) darf nur der Eigentümer messen
   lassen: e14 ist sonst ein Sprungbrett in fremde Netze. Aufgelöst wird vor jeder Prüfung
   (vetTarget), und verbunden wird genau zu den Adressen, die dabei geprüft wurden. */
import { Socket, isIP, BlockList } from "node:net";
import { connect as tlsConnect, DEFAULT_CIPHERS } from "node:tls";
import { request as httpRequest } from "node:http";
import { request as httpsRequest } from "node:https";
import { lookup, Resolver } from "node:dns/promises";
import os from "node:os";
import { gunzipSync } from "node:zlib";

export const KINDS = ["url", "mcp", "tcp", "tls", "webhook"];
// Wem die Prüfungen offenstehen, die vom Server aus verbinden (url, mcp, tcp, tls), sagt SVC_OUTBOUND (2026-12-27,
// dritte Runde, S11; Entscheid des Eigentümers, nachdem dieser Teil zweimal durch die unabhängige Prüfung gefallen
// war): «all» öffnet sie jedem Konto, alles andere dem Team allein (Eigentümer und Prüfende), auch keine Angabe.
// Das Lebenszeichen (webhook) verbindet nicht vom Server aus und bleibt für jedes Konto. Gelesen wird beim Start;
// eine Angabe, die weder «all» noch «team» ist, öffnet nichts und wird in einer Zeile auf stderr genannt.
export const OUTBOUND_KINDS = KINDS.filter((k) => k !== "webhook");
export function outboundForAll(value, warn = (line) => console.error(line)) {
  const v = String(value == null ? "" : value).trim();
  if (v && v !== "all" && v !== "team") warn(`SVC_OUTBOUND: ${JSON.stringify(v.slice(0, 40))} is neither "all" nor "team"; checks that connect from the server stay with the team`);
  return v === "all";
}
export const TEAM_ONLY = "checks that connect from our server are for the team at present; a heartbeat works for every account";
export const GROUPS = ["Public", "LAN and tailnet", "Data", "Jobs"];
export const PLACES = ["via tunnel", "cloudflared", "LAN", "tailnet", "container only", "oneshot", "cloud", "on site"];
export const INTERVALS = [5, 15, 60, 240, 1440];
export const MAX_PER_ACTOR = 30;
const TIMEOUT = 8000;
// Von einer Antwort wird höchstens so viel gelesen (2026-12-27, Audit Fund 3). Vorher holte die «mcp:»-Prüfung jede
// Antwort ganz (r.text()): wenige Kilobyte gzip, die sich zu Hunderten Megabyte entfalten, und der Dienst lief aus
// seinem Speicher (MemoryMax=256M). Eine Antwort auf initialize oder tools/list ist viel kleiner; ist sie doch
// einmal grösser, endet sie hier mitten im Text und zählt als «tools not listed».
const MAX_BODY = 1024 * 1024;
// Und höchstens so viel Arbeit (2026-12-27, zweite Runde, Zusatz): jedes Stück einer Antwort und jede Zwischenantwort
// (1xx) geht einzeln durch Nodes HTTP-Leser. 1 MB in Ein-Byte-Stücken kostete je Prüfung rund eine Sekunde
// Rechenzeit, ein endloser Strom von «100 Continue» die ganze Frist, und so lange tut der Dienst wenig anderes.
// Eine ehrliche Antwort kommt in einigen hundert Stücken und mit höchstens ein, zwei Zwischenantworten.
const MAX_PIECES = 16384;
const MAX_INTERIM = 8;
// Gezählt wird auch, was auf der Leitung wirklich ankommt, je Anfrage (2026-12-27, dritte Runde, S4). Die Zähler oben
// sehen nur den Rumpf und seine Stücke. Zeilenenden vor der Statuszeile und Erweiterungen an jedem Stück (chunk
// extensions) liest Nodes HTTP-Leser, ohne dass je ein Byte davon bei ihnen ankommt: ein endloser Strom von
// Zeilenenden hielt einen Prozessorkern die ganze Frist lang voll beschäftigt, 16 000 Ein-Byte-Stücke mit je 16 KB
// Erweiterung waren 256 MB für eine einzige Antwort. Erlaubt ist das Doppelte des Rumpfs (Rahmen der Stücke) und
// dazu dieser Betrag für Kopf und Zwischenantworten.
const WIRE_SLACK = 128 * 1024;
// Und was gelesen ist, wird nur dann ausgewertet (JSON.parse), wenn es höchstens so viele Objekte und Arrays enthält
// (2026-12-27, dritte Runde, S2). Die Obergrenze oben zählt Bytes auf der Leitung; ausgewertet wächst eine Antwort:
// 1 MB «{},{},…» wurde zu 22 MB, 1 MB «[[[[…» zu 29 MB, und die Prüfung hielt das eine fest, während sie das nächste
// holte. Sechs solche Prüfungen zugleich brachten den Prozess auf 400 bis 500 MB. Eine ehrliche Antwort auf
// initialize oder tools/list hat einige hundert bis einige tausend Objekte.
const MAX_NODES = 50000;
// Aus einem Ereignisstrom (text/event-stream) werden höchstens so viele Datenzeilen ausgewertet (dritte Runde, S3).
// 1 MB Zeilen «data:» waren rund 170 000 gescheiterte JSON.parse in einem Zug: 2,8 Sekunden Rechenzeit je Prüfung,
// knapp eine Sekunde davon am Stück, in der der Dienst nichts anderes tat. Ein ehrlicher Server schickt die Antwort
// als erste Datenzeile oder nach wenigen Meldungen.
const MAX_EVENTS = 64;

export function parseCheck(check) {
  const s = String(check || "").trim();
  const m = /^([a-z]+):(.*)$/s.exec(s);
  if (!m || !KINDS.includes(m[1])) return { error: "check must start with url:, mcp:, tcp:, tls: or webhook:" };
  const kind = m[1], rest = m[2].trim();
  if (kind === "webhook") return { kind, target: null };
  // Ein Fehler nennt die Art mit, sobald sie feststeht (dritte Runde, S11): wer sie nicht anlegen darf, bekommt die
  // Antwort darauf, nicht einen Hinweis zur Schreibweise des Ziels.
  if (kind === "url" || kind === "mcp") {
    let u; try { u = new URL(rest); } catch { return { kind, error: "give a full address, https://…" }; }
    if (!/^https?:$/.test(u.protocol)) return { kind, error: "only http or https" };
    if (u.username || u.password) return { kind, error: "no credentials in the address" };
    return { kind, target: u.toString(), host: u.hostname };
  }
  if (kind === "tcp") {
    const t = /^\[?([a-z0-9.\-:]+)\]?:(\d{1,5})$/i.exec(rest);
    if (!t || Number(t[2]) < 1 || Number(t[2]) > 65535) return { kind, error: "tcp needs host:port" };
    return { kind, target: `${t[1]}:${t[2]}`, host: t[1], port: Number(t[2]) };
  }
  if (kind === "tls") {
    const t = /^([a-z0-9.\-]+)(?::(\d{1,5}))?$/i.exec(rest);
    if (!t) return { kind, error: "tls needs a host name" };
    return { kind, target: t[2] ? `${t[1]}:${t[2]}` : t[1], host: t[1], port: t[2] ? Number(t[2]) : 443 };
  }
  return { error: "unknown check" };
}

// Was nicht öffentlich ist, als Netze in einer net.BlockList (2026-12-27, Audit Fund 2). Vorher wurden Adressen als
// Text verglichen: «::ffff:7f00:1» (127.0.0.1 in IPv6-Schreibweise) und «0:0:0:0:0:0:0:1» galten als öffentlich, weil
// nur die Zeichenfolgen «::1» und «::ffff:<punktiert>» erkannt wurden. Die Liste prüft die Adresse, nicht ihre
// Schreibweise, und ein in IPv6 eingepacktes IPv4 (::ffff:a.b.c.d) gegen die IPv4-Netze.
const PRIVATE_NETS = new BlockList();
for (const [net, bits] of [["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12],
  ["192.0.0.0", 24], ["192.0.2.0", 24], ["192.88.99.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15], ["198.51.100.0", 24],
  ["203.0.113.0", 24], ["224.0.0.0", 3]]) PRIVATE_NETS.addSubnet(net, bits, "ipv4");
// ::/96 fasst «::», «::1» und das alte ::a.b.c.d; 64:ff9b::/96 und 2002::/16 tragen ein IPv4 in sich (NAT64, 6to4),
// 2001::/23 sind Sonderzwecke (Teredo), fc00::/7 und fe80::/10 lokal, fec0::/10 das abgeschaffte site-local, ff00::/8 Multicast.
// ::ffff:0:0:0/96 ist ein nach RFC 2765 übersetztes IPv4 (::ffff:0:a.b.c.d): nicht das eingepackte (::ffff:a.b.c.d),
// das die Liste von selbst gegen die IPv4-Netze prüft, und bis zur zweiten Runde (A6) nicht in der Liste.
for (const [net, bits] of [["::", 96], ["::ffff:0:0:0", 96], ["64:ff9b::", 96], ["64:ff9b:1::", 48], ["100::", 64], ["2001::", 23], ["2001:db8::", 32],
  ["2002::", 16], ["3fff::", 20], ["fc00::", 7], ["fe80::", 10], ["fec0::", 10], ["ff00::", 8]]) PRIVATE_NETS.addSubnet(net, bits, "ipv6");
const PRIVATE_MSG = "private address: only the owner may watch it from here";
// Die eigenen Adressen der Maschine, auch die öffentlichen (2026-12-27, zweite Runde, A5). Über sie erreicht eine
// Prüfung alles, was auf allen Schnittstellen lauscht, auch das, was von aussen keine Firewall durchlässt: für ein
// Konto ohne Eigentümerrecht sind sie darum gesperrt wie private Adressen. Jedes Mal frisch gelesen, denn
// Schnittstellen kommen und gehen (ein VPN); os.networkInterfaces über das Modul, damit ein Test es stellen kann.
function ownAddresses() {
  const own = new BlockList();
  for (const list of Object.values(os.networkInterfaces())) for (const a of list || []) { try { own.addAddress(a.address, a.family === "IPv6" || a.family === 6 ? "ipv6" : "ipv4"); } catch { /* unlesbare Adresse: übergehen */ } }
  return own;
}
// own: die eigenen Adressen, für alle Adressen eines Namens einmal gelesen (dritte Runde, Zusatz zu S10). Vorher las
// jede einzelne Adresse die Schnittstellen der Maschine neu: ein Name mit 8000 Adressen (so viele passen in eine
// Antwort eines Nameservers) kostete den Zielschutz 0,4 Sekunden Rechenzeit am Stück, bei jedem Schritt einer Prüfung.
function privateIp(ip, own = ownAddresses()) {
  const a = String(ip || ""), fam = isIP(a);
  if (!fam) return true;   // keine Adresse: im Zweifel privat
  const type = fam === 6 ? "ipv6" : "ipv4";
  try { return PRIVATE_NETS.check(a, type) || own.check(a, type); } catch { return true; }
}
// Namen fremder Konten löst nicht der Systemresolver auf, sondern dieser (2026-12-27, zweite Runde, zu A3).
// getaddrinfo (lookup) läuft in den vier Threads, die sich der ganze Prozess teilt (auch für Dateien), lässt sich
// nicht abbrechen und wartet auf einen stummen Nameserver 20 bis 40 Sekunden: vier solche Namen genügten, und jede
// andere Prüfung mit Namen wurde «no answer within 8 s». Hier werden die Nameserver direkt gefragt (c-ares, ohne
// diese Threads), und die Frist der Prüfung bricht die Frage ab. Dieser Resolver kennt nur das DNS, keine
// /etc/hosts und keine Suchdomäne: für den Eigentümer bleibt es darum beim Systemresolver.
// SVC_DNS: andere Nameserver für diese Auflösung (mit Komma getrennt, auch als adresse:port), sonst die des Systems.
// Geprüft wird die Angabe beim Start (2026-12-27, dritte Runde, S8): je Eintrag eine Adresse, wahlweise mit einem
// Port von 1 bis 65535 («adresse», «adresse:port», «[adresse]:port»). Vorher ging sie ungeprüft an den Resolver:
// «adresse:0» beendete den ganzen Prozess bei der ersten Namensprüfung (eine Zusicherung in Nodes cares_wrap, Ausgang
// 134), andere Schreibfehler machten jede Namensprüfung zu «name does not resolve». Was nicht brauchbar ist, wird
// jetzt übergangen und in einer Zeile auf stderr genannt; bleibt nichts Brauchbares, gelten die Nameserver des Systems.
export function dnsServers(value, warn = (line) => console.error(line)) {
  const good = [], bad = [];
  for (const entry of String(value || "").split(",").map((x) => x.trim()).filter(Boolean)) {
    const m = isIP(entry) ? [entry, entry] : /^\[([^\]]+)\](?::(\d{1,5}))?$/.exec(entry) || /^([^:]+):(\d{1,5})$/.exec(entry);
    const address = m ? m[1] : "", port = m && m[2] !== undefined ? Number(m[2]) : 53;
    if (isIP(address) && port >= 1 && port <= 65535) good.push(isIP(address) === 6 ? `[${address}]:${port}` : `${address}:${port}`); else bad.push(JSON.stringify(entry.slice(0, 60)));
  }
  if (bad.length) warn(`SVC_DNS: ${bad.join(", ")} ignored (an entry is an address, optionally with a port from 1 to 65535); name servers for checks: ${good.join(", ") || "the system's"}`);
  return good;
}
const DNS_SERVERS = dnsServers(process.env.SVC_DNS);
// Gewartet wird nicht auf beide Familien um jeden Preis (2026-12-27, dritte Runde, S6). Vorher galt: erst wenn A und
// AAAA beide beantwortet oder aufgegeben waren, und aufgegeben wurde nach rund sieben Sekunden. Ein Name, dessen
// AAAA-Frage niemand beantwortet (das gibt es bei ehrlichen Diensten), liess sich so gar nicht prüfen: das Anlegen
// dauerte 14 bis 15 Sekunden und endete «no answer within 8 s». Jetzt: sobald eine Familie Adressen geliefert hat,
// bekommt die andere noch DNS_GRACE Millisekunden, dann gilt, was da ist. Und die Versuche sind kürzer (eine
// Sekunde, dann zwei): ein Name, den gar niemand beantwortet, ist nach rund drei Sekunden je Nameserver abgewiesen.
// Verbunden wird ohnehin nur zu Adressen, die geprüft wurden; was später noch käme, wird nie benutzt.
const DNS_GRACE = 1500;
export async function resolveOutside(name, { signal, servers = DNS_SERVERS, grace = DNS_GRACE } = {}) {
  const r = new Resolver({ timeout: 1000, tries: 2 });
  if (servers.length) r.setServers(servers);
  const stop = () => r.cancel();
  if (signal) signal.addEventListener("abort", stop, { once: true });
  let wait;
  try {
    // Beide Familien; eine, die scheitert oder abgebrochen wird, zählt als leer. IPv4 zuerst.
    const got = {}, ask = (family, question) => question.then((list) => list.map((address) => ({ address, family })), () => []);
    await new Promise((done) => {
      const settled = (family) => (list) => {
        got[family] = list;
        if (got[4] && got[6]) return done();
        if (list.length && !wait) wait = setTimeout(done, grace);
      };
      ask(4, r.resolve4(name)).then(settled(4)); ask(6, r.resolve6(name)).then(settled(6));
    });
    return [...(got[4] || []), ...(got[6] || [])];
  } finally { clearTimeout(wait); r.cancel(); if (signal) signal.removeEventListener("abort", stop); }
}
export const defaultResolver = (ownerMayUsePrivate) => ownerMayUsePrivate ? lookup : resolveOutside;
// Ziel prüfen und festlegen. Liefert { error } oder { addresses: [{ address, family }] }: die Adressen, zu denen die
// Prüfung dann auch verbindet (pinned() unten). So kann ein Name zwischen Prüfen und Verbinden nicht woandershin
// zeigen. Ohne Eigentümerrecht gilt ein Name nur, wenn keine seiner Adressen privat ist. resolve nur für Tests;
// signal: die Frist der Prüfung.
export async function vetTarget(host, ownerMayUsePrivate, resolve = defaultResolver(ownerMayUsePrivate), signal) {
  const h = String(host || "").toLowerCase().replace(/^\[|\]$/g, "");
  if (!h) return { error: "host missing" };
  const fam = isIP(h);
  if (fam) return !ownerMayUsePrivate && privateIp(h) ? { error: PRIVATE_MSG } : { addresses: [{ address: h, family: fam }] };
  // Ein Punkt am Ende ist derselbe Name (2026-12-27, dritte Runde, S7). Vorher sah die Regel für interne Namen nur
  // die Schreibweise ohne ihn: «x.ts.net.» und «x.internal.» gingen an den Nameserver, und die zwei verschiedenen
  // Abweisungen danach («points into a private network» oder «does not resolve») sagten einem Konto, ob es einen
  // internen Namen gibt. Jetzt bekommt ein solcher Name dieselbe Abweisung, ob es ihn gibt oder nicht, ungefragt.
  const n = h.replace(/\.$/, "");
  if (!ownerMayUsePrivate && (n === "localhost" || n.endsWith(".localhost") || n.endsWith(".local") || n.endsWith(".internal") || n.endsWith(".ts.net") || n.endsWith(".home.arpa"))) return { error: PRIVATE_MSG };
  let rs;
  try { rs = await resolve(h, { all: true, signal }); } catch { return { error: "name does not resolve" }; }
  if (!rs || !rs.length) return { error: "name does not resolve" };
  if (!ownerMayUsePrivate) { const own = ownAddresses(); if (rs.some(r => privateIp(r.address, own))) return { error: "the name points into a private network" }; }
  return { addresses: rs.map(r => ({ address: r.address, family: r.family })) };
}
// Beim Anlegen: null oder der Grund der Abweisung. Dem Eigentümer wird hier nichts aufgelöst, wie bisher.
// Auch hier gilt die Frist (2026-12-27, zweite Runde, A3): die Anfrage wartet nicht länger auf einen Namen als eine
// Prüfung. resolve und timeout nur für Tests.
export async function guardTarget(host, ownerMayUsePrivate, { resolve, timeout = TIMEOUT } = {}) {
  if (!String(host || "")) return "host missing";
  if (ownerMayUsePrivate) return null;
  const stop = new AbortController();
  let t; const late = new Promise((r) => { t = setTimeout(() => { stop.abort(); r({ error: "the name does not resolve in time" }); }, timeout); });
  try { return (await Promise.race([vetTarget(host, false, resolve, stop.signal), late])).error || null; } finally { clearTimeout(t); }
}
// lookup() für net, tls und http: gibt nur heraus, was vetTarget() geprüft hat. Mit all (Happy Eyeballs) alle
// geprüften Adressen, sonst die erste. Steht im Ziel schon eine Adresse, fragt Node gar nicht erst.
// Die Antwort kommt in einem späteren Tick, wie bei jeder echten Auflösung (2026-12-27, dritte Runde, S1). Bis dahin
// kam sie im selben Aufruf: scheiterte dann der Verbindungsversuch sofort (keine Route für IPv6, die
// Broadcast-Adresse des eigenen Netzes), war die Verbindung schon zerstört, bevor http, https oder tls ihren
// «error»-Abnehmer angehängt hatten, und tls.connect() warf gleich selbst. Ein «error» ohne Abnehmer beendet den
// Prozess: ein einziger Eintrag eines beliebigen Kontos hielt so den ganzen Dienst an, und die Prüfuhr wiederholte es.
// Und höchstens MAX_ADDRESSES Adressen (dritte Runde, S10): ein Nameserver kann mit Tausenden antworten, und Node
// versucht sie der Reihe nach. Geprüft sind alle (ist eine privat, gilt der Name nicht); verbunden wird zu den ersten.
const MAX_ADDRESSES = 8;
export const pinned = (v) => (host, opts, cb) => {
  if (typeof opts === "function") { cb = opts; opts = {}; }
  const list = v.addresses.slice(0, MAX_ADDRESSES);
  if (opts && opts.all) process.nextTick(cb, null, list); else process.nextTick(cb, null, list[0].address, list[0].family);
};
// Jede Verbindung einer Prüfung entsteht hier und nur hier (dritte Runde, S1): tcp:, tls: und die Anfragen von url:
// und mcp:. Der «error»-Abnehmer hängt an der Verbindung, bevor connect() überhaupt gerufen wird, und bleibt dort:
// kein Fehler dieser Verbindung ist je ohne Abnehmer, wann immer er kommt, auch wenn eine Auflösung doch einmal im
// selben Aufruf antwortete. Herausgegeben wird die Verbindung erst, wenn sie steht: cb(fehler) oder cb(null, verbindung),
// genau einmal. TLS (secure: die Optionen für tls.connect) wird erst über die stehende Verbindung gelegt; so entsteht
// auch die verschlüsselte nie in einem Aufruf, der zugleich verbindet. Die Frist (signal) schliesst die Verbindung.
// lookup nur für Tests.
// Kein Schlüsseltausch nach Diffie-Hellman über endliche Körper (2026-12-27, dritte Runde, S5). Unter TLS 1.2 wählt
// dort die Gegenstelle den Modulus, bis 10 000 Bit: ein solcher Handschlag kostete diesen Prozess 0,7 Sekunden
// Rechenzeit am Stück, und eine Prüfung über https macht bis zu 18 davon. Darum keine DHE-Verfahren (!kDHE) und,
// für TLS 1.3, nur Gruppen auf elliptischen Kurven (sonst liesse sich dort ffdhe2048 oder ffdhe3072 aushandeln).
// Eine Gegenstelle, die nur diesen alten Schlüsseltausch anbietet, gilt damit als nicht erreichbar.
const TLS_KEY_EXCHANGE = { ciphers: DEFAULT_CIPHERS + ":!kDHE", ecdhCurve: "X25519:P-256:X448:P-384:P-521" };
const QUIET = () => {};
export function connectVetted(v, host, port, signal, secure, cb, lookup = pinned(v)) {
  let told = false; const tell = (e, s) => { if (told) return; told = true; cb(e, s); };
  const raw = new Socket();
  raw.on("error", tell);
  const stop = () => raw.destroy();
  raw.once("close", () => { signal.removeEventListener("abort", stop); tell(new Error("closed before it was connected")); });
  if (signal.aborted) return void raw.destroy();
  signal.addEventListener("abort", stop, { once: true });
  raw.once("connect", () => {
    if (!secure) return tell(null, raw);
    let s; try { s = tlsConnect({ ...secure, ...TLS_KEY_EXCHANGE, socket: raw }); } catch (e) { raw.destroy(); return tell(e); }
    s.on("error", QUIET);
    tell(null, s);
  });
  try { raw.connect({ host, port, lookup }); } catch (e) { raw.destroy(); tell(e); }
}

const withTimeout = (ms) => { const c = new AbortController(); const t = setTimeout(() => c.abort(), ms); return { signal: c.signal, done: () => clearTimeout(t) }; };
const ago = (iso) => { const s = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 1000)); return s < 90 ? s + " s" : s < 5400 ? Math.round(s / 60) + " min" : s < 172800 ? Math.round(s / 3600) + " h" : Math.round(s / 86400) + " d"; };

// Eine Anfrage an genau die geprüften Adressen (2026-12-27, Audit Fund 2). Vorher lief das über fetch: der Name
// wurde dort ein zweites Mal aufgelöst, und Weiterleitungen wurden ungefragt verfolgt. Hier verbindet pinned() fest;
// Host-Kopf, SNI und Zertifikatsprüfung bleiben beim Namen; eine Weiterleitung kommt als Antwort zurück, und wer
// ihr folgt, lässt das neue Ziel erst prüfen. Gelesen wird höchstens max (0: nur der Status), dann ist Schluss.
function request(url, v, { method = "GET", headers = {}, body = null, signal, max = 0 }) {
  return new Promise((resolve, reject) => {
    const u = new URL(url), secure = u.protocol === "https:";
    // Ohne Agent, mit der eigenen Verbindung (dritte Runde, S1). Host-Kopf und Standardport wie mit Agent: darum
    // defaultPort. SNI und Zertifikatsprüfung bleiben beim Namen; eine Adresse als Ziel bekommt wie bisher kein SNI.
    const host = u.hostname.replace(/^\[|\]$/g, ""), port = Number(u.port) || (secure ? 443 : 80);
    const dial = (_options, made) => { connectVetted(v, host, port, signal, secure ? { host, servername: isIP(host) ? undefined : host } : null, made); };
    const req = (secure ? httpsRequest : httpRequest)(u, { method, headers, signal, defaultPort: secure ? 443 : 80, createConnection: dial }, (res) => {
      // Gelesen wird in einen einzigen Puffer, der höchstens max gross wird (2026-12-27, zweite Runde, A1). Vorher
      // wurde jedes Stück einzeln aufbewahrt und nur die Summe der Bytes gezählt: eine Antwort in Ein-Byte-Stücken
      // (chunked) hielt für 1 MB Nutzlast eine Million Stücke fest, und ein einziges «check now» brachte den Prozess
      // auf rund 490 MB (MemoryMax=256M). Die Stücke selbst sind jetzt nach dem Kopieren frei.
      let buf = Buffer.allocUnsafe(Math.min(max, 16384)), size = 0, pieces = 0;
      const done = () => resolve({ status: res.statusCode, headers: res.headers, body: buf.subarray(0, size), text: buf.toString("utf8", 0, size) });
      if (!max) { res.destroy(); return done(); }
      res.on("data", (c) => {
        if (size + c.length > buf.length && buf.length < max) { const grown = Buffer.allocUnsafe(Math.min(max, Math.max(buf.length * 2, size + c.length))); buf.copy(grown, 0, 0, size); buf = grown; }
        size += c.copy(buf, size);                                  // copy() nimmt nur, was noch hineinpasst
        if (size >= max || ++pieces >= MAX_PIECES) { res.destroy(); done(); }   // der Rest wird nie abgeholt
      });
      res.on("end", done); res.on("error", reject);
    });
    req.on("error", reject);
    let wire = 0;
    req.on("socket", (s) => s.on("data", (d) => { wire += d.length; if (wire > 2 * max + WIRE_SLACK) req.destroy(new Error("answer too large")); }));
    let interim = 0;
    req.on("information", () => { if (++interim > MAX_INTERIM) req.destroy(new Error("too many interim answers")); });
    // Auf «101 Switching Protocols» gibt Node weder eine Antwort noch einen Fehler heraus, es schliesst nur die
    // Verbindung (2026-12-27, zweite Runde, A2): ohne diese Zeile blieb die Prüfung für immer offen. Ist die Antwort
    // schon da, ändert der Aufruf nichts mehr.
    req.on("close", () => reject(new Error("closed without an answer")));
    req.end(body);
  });
}
const MAX_HOPS = 5;
const REDIRECT = [301, 302, 303, 307, 308];
// Das Ziel einer Weiterleitung: nur http(s), ohne Zugangsdaten; sonst null.
function nextUrl(location, from) {
  try { const u = new URL(location, from); if (!/^https?:$/.test(u.protocol)) return null; u.username = ""; u.password = ""; return u.toString(); } catch { return null; }
}
class Refused extends Error {}   // der Zielschutz hat ein Ziel abgewiesen: die Meldung ist der Grund, kein Netzfehler
const LATE = "no answer within 8 s";
const failed = (e, signal, t0) => ({ state: "off", status: e instanceof Refused ? e.message : (e.name === "AbortError" || signal.aborted) ? LATE : "unreachable: " + String(e.cause?.code || e.code || e.message).slice(0, 60), ms: e instanceof Refused ? 0 : Date.now() - t0 });

async function checkUrl(target, vet, signal) {
  const t0 = Date.now();
  try {
    let url = target, r;
    for (let hop = 0; ; hop++) {
      const v = await vet(new URL(url).hostname);
      if (v.error) throw new Refused((hop ? "redirect refused: " : "") + v.error);
      r = await request(url, v, { signal, headers: { "User-Agent": "entrosana-hub-check/1 (+https://entrosana.app/services)", Accept: "*/*" } });
      if (!REDIRECT.includes(r.status) || !r.headers.location) break;
      if (hop >= MAX_HOPS) return { state: "off", status: "too many redirects", ms: Date.now() - t0 };
      url = nextUrl(r.headers.location, url);
      if (!url) throw new Refused("redirect refused: not an http(s) address");
    }
    const ms = Date.now() - t0;
    if (r.status === 401 || r.status === 403) return { state: "warn", status: `${r.status} · reachable, needs sign-in · ${ms} ms`, ms };
    return r.status < 400 ? { state: "ok", status: `${r.status} · ${ms} ms`, ms } : { state: "off", status: `${r.status} · ${ms} ms`, ms };
  } catch (e) { return failed(e, signal, t0); }
}
// Auswerten unter der Grenze MAX_NODES: gezählt werden die Zeichen «{» und «[» im Text, also nie zu wenig (auch die
// in Zeichenketten zählen mit). Was darüber liegt oder kein JSON ist, gilt als nicht gelesen (null).
function parseBounded(text) {
  for (let i = 0, n = 0; i < text.length; i++) { const c = text.charCodeAt(i); if ((c === 123 || c === 91) && ++n > MAX_NODES) return null; }
  try { return JSON.parse(text); } catch { return null; }
}
// Von einer Antwort bleibt nur, was die Prüfung meldet (dritte Runde, S2): ob es ein result gibt, der Name des Servers
// (höchstens 80 Zeichen) und die Zahl der Werkzeuge. Das Ausgewertete selbst ist damit sofort wieder frei.
function brief(j) {
  const r = j.result, o = r && typeof r === "object" ? r : null;
  return { result: !!r, name: o && o.serverInfo && typeof o.serverInfo.name === "string" ? o.serverInfo.name.slice(0, 80) : null, tools: o && Array.isArray(o.tools) ? o.tools.length : null };
}
async function rpc(target, body, session, signal, vet) {
  // Accept-Encoding identity: die Antwort soll unkomprimiert kommen; request() liest höchstens MAX_BODY.
  const payload = JSON.stringify(body);
  const h = { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(payload), Accept: "application/json, text/event-stream", "Accept-Encoding": "identity", "User-Agent": "entrosana-hub-check/1", "MCP-Protocol-Version": "2025-06-18" };
  if (session) h["Mcp-Session-Id"] = session;
  let url = target, r;
  for (let hop = 0; ; hop++) {
    const v = await vet(new URL(url).hostname);
    if (v.error) throw new Refused((hop ? "redirect refused: " : "") + v.error);
    r = await request(url, v, { method: "POST", headers: h, body: payload, signal, max: MAX_BODY });
    // Nur 307 und 308 behalten Methode und Rumpf; alles andere ist keine Antwort eines MCP-Servers.
    if ((r.status !== 307 && r.status !== 308) || !r.headers.location || hop >= MAX_HOPS) break;
    url = nextUrl(r.headers.location, url);
    if (!url) throw new Refused("redirect refused: not an http(s) address");
  }
  const sid = r.headers["mcp-session-id"] || session;
  const ct = r.headers["content-type"] || "";
  let msg = null;
  if (r.status === 202 || r.status === 204) return { status: r.status, sid, msg: null };
  let text = r.text;
  // Kommt die Antwort gzip-gepackt, obwohl um identity gebeten war, wird sie entpackt (2026-12-27, zweite Runde, A6):
  // seit Fund 3 galt ein solcher, ehrlicher Server als «not an MCP endpoint». Das Entpackte hat dieselbe feste
  // Obergrenze wie das Gelesene; was darüber hinausginge (eine Bombe) oder nicht zu Ende gepackt ist, gilt als leer.
  if (/^(x-)?gzip$/i.test(String(r.headers["content-encoding"] || "").trim())) { try { text = gunzipSync(r.body, { maxOutputLength: MAX_BODY }).toString("utf8"); } catch { text = ""; } }
  if (ct.includes("text/event-stream")) {
    // Zeile für Zeile aus dem Text, ohne ihn erst in eine Million Zeilen zu zerlegen; nach MAX_EVENTS Datenzeilen ist Schluss.
    for (let at = 0, tried = 0; at < text.length && tried < MAX_EVENTS; ) {
      let end = text.indexOf("\n", at); if (end < 0) end = text.length;
      if (text.startsWith("data:", at)) { tried++; const j = parseBounded(text.slice(at + 5, end).trim()); if (j && typeof j === "object" && (j.id === body.id || j.result || j.error)) { msg = brief(j); break; } }
      at = end + 1;
    }
  } else { const j = parseBounded(text); if (j && typeof j === "object") msg = brief(j); }
  return { status: r.status, sid, msg };
}
async function checkMcp(target, vet, signal) {
  const t0 = Date.now();
  try {
    const init = await rpc(target, { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "entrosana-hub-check", version: "1" } } }, null, signal, vet);
    if (init.status === 401 || init.status === 403) return { state: "warn", status: `${init.status} · reachable, needs auth · ${Date.now() - t0} ms`, ms: Date.now() - t0 };
    if (init.status >= 400 || !init.msg || !init.msg.result) return { state: "off", status: `not an MCP endpoint (${init.status})`, ms: Date.now() - t0 };
    const name = init.msg.name || "server";
    try { await rpc(target, { jsonrpc: "2.0", method: "notifications/initialized" }, init.sid, signal, vet); } catch {}
    const tools = await rpc(target, { jsonrpc: "2.0", id: 2, method: "tools/list", params: {} }, init.sid, signal, vet);
    const n = tools.msg ? tools.msg.tools : null;
    const ms = Date.now() - t0;
    return { state: "ok", status: `${name} · ${n == null ? "tools not listed" : n + (n === 1 ? " tool" : " tools")} · ${ms} ms`, ms };
  } catch (e) { return failed(e, signal, t0); }
}
function checkTcp(host, port, v, signal) {
  return new Promise((resolve) => {
    const t0 = Date.now();
    signal.addEventListener("abort", () => resolve({ state: "off", status: LATE, ms: Date.now() - t0 }), { once: true });   // connectVetted schliesst die Verbindung
    connectVetted(v, host, port, signal, null, (e, s) => {
      if (e) return resolve({ state: "off", status: "closed: " + String(e.code || e.message).slice(0, 40), ms: Date.now() - t0 });
      const ms = Date.now() - t0; s.destroy(); resolve({ state: "ok", status: `port open · ${ms} ms`, ms });
    });
  });
}
function checkTls(host, port, v, signal) {
  return new Promise((resolve) => {
    const t0 = Date.now();
    const off = (e) => resolve({ state: "off", status: "unreachable: " + String(e.code || e.message).slice(0, 40), ms: Date.now() - t0 });
    signal.addEventListener("abort", () => resolve({ state: "off", status: LATE, ms: Date.now() - t0 }), { once: true });
    connectVetted(v, host, port, signal, { host, servername: host, rejectUnauthorized: false }, (e, s) => {
      if (e) return off(e);
      s.once("secureConnect", () => {
        const c = s.getPeerCertificate(); const ms = Date.now() - t0; s.destroy();
        if (!c || !c.valid_to) return resolve({ state: "off", status: "no certificate", ms });
        const days = Math.floor((Date.parse(c.valid_to) - Date.now()) / 86400e3);
        const trusted = s.authorized !== false;
        if (days < 0) return resolve({ state: "off", status: `certificate expired ${-days} d ago`, ms });
        if (!trusted) return resolve({ state: "warn", status: `certificate not trusted · ${days} d left`, ms });
        resolve({ state: days <= 14 ? "warn" : "ok", status: `certificate valid ${days} more days · ${ms} ms`, ms });
      });
      s.once("error", off);
      s.once("close", () => off(new Error("closed during the handshake")));   // endet sie ohne Fehler und ohne Zertifikat, endet auch die Prüfung
    });
  });
}
// Jede Prüfung fragt den Zielschutz selbst, nicht nur das Anlegen (2026-12-27, Audit Fund 2): ein Eintrag von früher
// oder ein Name, der inzwischen nach innen zeigt, wird für ein Konto ohne Eigentümerrecht «off» mit dem Grund.
// owner: das Konto des Eintrags ist der Eigentümer. vet nur für Tests (ein gestellter Zielschutz, wie mailFn in dormantSweep).
// Eine Frist um die ganze Prüfung (2026-12-27, zweite Runde, A3). Vorher galten die acht Sekunden erst ab der
// Verbindung; der Zielschutz davor (die Namensauflösung) lief ohne Frist, und mit Namen, die langsam auflösen,
// endete eine Prüfung nach 20 bis 40 Sekunden. Jetzt endet sie mit der Frist, was immer gerade läuft, und eine
// Antwort des Zielschutzes, die erst danach kommt, verbindet nicht mehr. timeout nur für Tests.
export async function runCheck(svc, { owner = false, vet = (host, own, signal) => vetTarget(host, own, undefined, signal), timeout = TIMEOUT } = {}) {
  const p = parseCheck(svc.kind + ":" + (svc.target || ""));
  if (p.error) return { state: "off", status: p.error, ms: 0 };
  if (p.kind === "webhook") return { state: "wait", status: "reports itself", ms: 0 };
  const t0 = Date.now(), w = withTimeout(timeout);
  const late = new Promise((resolve) => w.signal.addEventListener("abort", () => resolve({ state: "off", status: LATE, ms: Date.now() - t0 }), { once: true }));
  const ask = async (host) => { const v = await vet(host, owner, w.signal); if (w.signal.aborted) throw Object.assign(new Error("the guard answered after the deadline"), { name: "AbortError" }); return v; };
  const work = async () => {
    if (p.kind === "url") return checkUrl(p.target, ask, w.signal);
    if (p.kind === "mcp") return checkMcp(p.target, ask, w.signal);
    try {
      const v = await ask(p.host);
      if (v.error) return { state: "off", status: v.error, ms: 0 };
      return await (p.kind === "tcp" ? checkTcp(p.host, p.port, v, w.signal) : checkTls(p.host, p.port, v, w.signal));
    } catch (e) { return failed(e, w.signal, t0); }
  };
  try { return await Promise.race([late, work()]); } finally { w.done(); }
}
// Wie viele Prüfungen zugleich laufen (2026-12-27, zweite Runde, A4). Vorher begrenzte das nichts: jedes «check now»
// und jeder neue Eintrag liefen sofort, neben dem Stapel der Prüfuhr. enter() belegt einen Platz und liefert true;
// ist keiner frei, liefert es false («check now» antwortet dann 429) oder wartet mit wait = true (die Prüfuhr).
// Jeder belegte Platz wird mit leave() zurückgegeben.
export const PARALLEL = 6;
export function gate(max = PARALLEL) {
  let running = 0; const waiting = [];
  return {
    enter(wait = false) { if (running < max) { running++; return Promise.resolve(true); } return wait ? new Promise((r) => waiting.push(r)) : Promise.resolve(false); },
    leave() { const next = waiting.shift(); if (next) next(true); else running--; },   // ein Wartender übernimmt den Platz
    get running() { return running; },
  };
}
// Zustand eines Lebenszeichens aus der letzten Meldung und dem Intervall.
export function heartbeatState(svc, now = Date.now()) {
  if (!svc.last_beat) return { state: "wait", status: "waiting for the first heartbeat" };
  const age = now - Date.parse(svc.last_beat), win = svc.interval_min * 60e3;
  const word = "heartbeat " + ago(svc.last_beat) + " ago" + (svc.last_status ? " · " + svc.last_status : "");
  if (age <= win) return { state: "ok", status: word };
  if (age <= 2 * win) return { state: "warn", status: "late: " + word };
  return { state: "off", status: "silent: " + word };
}
