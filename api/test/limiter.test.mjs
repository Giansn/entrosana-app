// limiter.test.mjs — die Stundengrenzen: die Zahlen, was als ein Netz zählt, und der Zähler mit seiner Obergrenze
// (2026-12-27, vierte Runde, N1a, N1d, N1e; Befund der dritten unabhängigen Prüfung).
//   Der Zähler stand in server.mjs ohne Obergrenze: je Anfrage mit einem neuen Schlüssel ein Eintrag für eine Stunde,
//   360 MB für 500 000. Und eine IPv6-Adresse zählte für sich: wer die Adressen seines /64 durchzählte, hatte für jede
//   Anfrage eine neue Grenze.
import { test } from "node:test";
import assert from "node:assert/strict";
import v8 from "node:v8";
import vm from "node:vm";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { limiter, network, fromEnv, LIMITS, HOUR } from "../limiter.mjs";
import { MAX_PER_ACTOR } from "../services.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const MIN = 60e3;

test("ein netz: ipv4 für sich, ipv6 nach den ersten 64 bit, ipv4 in ipv6-schreibweise als ipv4", () => {
  const same = (list) => { const keys = new Set(list.map((x) => network(x))); assert.equal(keys.size, 1, list.join(" | ") + " → " + [...keys].join(" | ")); return [...keys][0]; };
  assert.equal(same(["203.0.113.9"]), "203.0.113.9");
  assert.notEqual(network("203.0.113.9"), network("203.0.113.10"));                       // IPv4 wie bisher: jede Adresse für sich
  assert.equal(same(["2001:db8:1:2::1", "2001:db8:1:2:ffff:ffff:ffff:ffff", "2001:DB8:1:2:0:0:0:9", "2001:0db8:0001:0002:a:b:c:d", "2001:db8:1:2::"]), "2001:db8:1:2::/64");
  assert.notEqual(network("2001:db8:1:2::1"), network("2001:db8:1:3::1"));                // das nächste /64 ist ein anderes Netz
  assert.notEqual(network("2001:db8:1:2::1"), network("2001:db8:1::1"));
  assert.equal(same(["::ffff:203.0.113.9", "::FFFF:cb00:7109", "0:0:0:0:0:ffff:203.0.113.9", "203.0.113.9"]), "203.0.113.9");
  assert.equal(same(["fe80::1%eth0", "fe80::2%wlan0"]), "fe80:0:0:0::/64");                 // ohne Zone
  // Was keine Adresse ist, teilt sich einen Schlüssel, und kein Schlüssel ist länger als eine Adresse.
  assert.equal(same(["", "x", "1.2.3.4, 5.6.7.8", "010.0.0.1", "2001:db8::1::2", "[2001:db8::1]", null, undefined, "a".repeat(9000), "2001:db8:1:2:3:4:5:6:7"]), "other");
  assert.equal(network(" 203.0.113.9\n"), "203.0.113.9");                                  // Leerraum am Rand zählt nicht
  for (const ip of ["203.0.113.9", "2001:db8:ffff:ffff:ffff:ffff:ffff:ffff", "::ffff:255.255.255.255", "x".repeat(100000)]) assert.ok(network(ip).length <= 26, network(ip));
});

test("jede grenze liegt zwischen 5 und 1200 je stunde, und keine steht als blosse zahl im dienst", () => {
  for (const [name, n] of Object.entries({ ...LIMITS, "services (MAX_PER_ACTOR)": MAX_PER_ACTOR })) assert.ok(Number.isInteger(n) && n >= 5 && n <= 1200, `${name}: ${n}`);
  assert.ok(Object.isFrozen(LIMITS));
  // Aus der Umgebung: eine ganze Zahl ab 1 (Tests setzen kleine), nie über 1200; alles andere ist die Vorgabe.
  assert.deepEqual(["3", "1200", "1201", "100000", "0", "-5", "abc", "", undefined, "2.5", "Infinity", "1e9"].map((v) => fromEnv(v, 60)), [3, 1200, 1200, 1200, 60, 60, 60, 60, 60, 60, 60, 1200]);
  // Jeder Aufruf des Zählers in server.mjs nennt seine Grenze beim Namen: LIMITS.…, eine der drei aus der Umgebung,
  // oder die Höchstzahl der Dienste. Keine Ziffer in den Klammern (ausserhalb von Zeichenketten).
  const src = readFileSync(join(HERE, "..", "server.mjs"), "utf8"), calls = [];
  for (const m of src.matchAll(/\b(?:limited|limits\.take|spend)\(/g)) {
    let depth = 1, i = m.index + m[0].length, quote = null;
    for (; i < src.length && depth > 0; i++) {
      const c = src[i];
      if (quote) { if (c === "\\") i++; else if (c === quote) quote = null; }
      else if (c === '"' || c === "'" || c === "`") quote = c;
      else if (c === "(") depth++; else if (c === ")") depth--;
    }
    calls.push(src.slice(m.index, i));
  }
  assert.ok(calls.length >= 15, "nur " + calls.length + " Aufrufe gefunden");
  for (const call of calls) {
    const bare = call.replace(/"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|`(?:[^`\\]|\\.)*`/g, '""');
    assert.ok(!/\d/.test(bare.replace(/\b[A-Za-z_][A-Za-z0-9_.]*/g, "")), "eine blosse Zahl als Grenze: " + call.slice(0, 120));
  }
  for (const name of src.matchAll(/\bLIMITS\.([A-Za-z]+)/g)) assert.ok(name[1] in LIMITS, "LIMITS." + name[1] + " gibt es nicht");
});

// Eine Uhr, die der Test stellt.
const clock = (t = 1.8e12) => ({ now: () => t, add: (ms) => { t += ms; } });
const visitor = (key) => /^(?:ip|search|email|signin):/.test(key);

test("ein anschluss: die ersten 48 bit einer ipv6-adresse, bei ipv4 die adresse selbst", () => {
  for (const ip of ["2001:db8:1:2::1", "2001:db8:1:ffff:aaaa:bbbb:cccc:dddd", "2001:0db8:0001::", "2001:db8:1::9%eth0"]) assert.equal(network(ip, 48), "2001:db8:1::/48", ip);
  assert.equal(network("2001:db8:2:2::1", 48), "2001:db8:2::/48");
  assert.equal(network("2001:db8:1:2::1"), "2001:db8:1:2::/64");
  for (const ip of ["203.0.113.9", "::ffff:203.0.113.9", "kein netz"]) assert.equal(network(ip, 48), network(ip), ip);
});

test("zähler: ein paar kann ein kürzeres fenster haben, und die anderen behalten ihre stunde", () => {
  const c = clock(), l = limiter({ now: c.now, isVisitor: visitor }), MIN = 60e3;
  const ask = () => l.take([["signin:a", 3, 20 * MIN], ["mail:signin", 60]]);
  assert.deepEqual([ask(), ask(), ask(), ask()], [null, null, null, "signin:a"]);
  c.add(20 * MIN - 1); assert.equal(ask(), "signin:a");
  c.add(1); assert.deepEqual([ask(), ask(), ask(), ask()], [null, null, null, "signin:a"]);   // nach 20 Minuten wieder drei
  assert.equal(l.take([["mail:signin", 6]]), "mail:signin");                                     // im Topf der Stunde stehen alle sechs
  c.add(41 * MIN); assert.equal(l.take([["mail:signin", 6]]), null);
});

test("zähler: eine offene tabelle weist niemanden ab, wenn sie voll ist, und wächst doch nicht", () => {
  const c = clock(), l = limiter({ now: c.now, maxKeys: 100, open: true });
  for (let i = 0; i < 5000; i++) assert.equal(l.limited("search:n" + i, 1200), false);
  assert.deepEqual(l.size(), { keys: 100, visitors: 0, times: 100 });
  for (let i = 1; i < 1200; i++) assert.equal(l.limited("search:n0", 1200), false);              // wer drin ist, hat seine Grenze
  assert.equal(l.limited("search:n0", 1200), true); assert.equal(l.limited("search:neu", 1200), false);
  c.add(2 * HOUR); assert.equal(l.limited("search:neu", 1200), false); assert.deepEqual(l.size(), { keys: 1, visitors: 0, times: 1 });
});

test("zähler: je schlüssel nie mehr zeiten als seine grenze, und eine abgewiesene anfrage fügt nichts hinzu", () => {
  const c = clock(), l = limiter({ now: c.now });
  const answers = []; for (let i = 0; i < 12; i++) { answers.push(l.limited("ip:a", 5)); c.add(1000); }
  assert.deepEqual(answers, [false, false, false, false, false, true, true, true, true, true, true, true]);
  assert.deepEqual(l.size(), { keys: 1, visitors: 0, times: 5 });
  // Tausend abgewiesene Aufrufe: derselbe Stand. Auch ein neuer Schlüssel mit Grenze 0 kommt nicht hinein.
  const before = JSON.stringify(l.size()); for (let i = 0; i < 1000; i++) { assert.equal(l.limited("ip:a", 5), true); c.add(1); }
  assert.equal(l.limited("ip:nie", 0), true); assert.equal(l.limited("ip:nie", NaN), true);
  assert.equal(JSON.stringify(l.size()), before);
  // Genau eine Stunde nach der ersten Zeit ist ein Platz frei, keine Millisekunde früher (wie bisher).
  c.add(HOUR - 12000 - 1000 - 1); assert.equal(l.limited("ip:a", 5), true);
  c.add(1); assert.equal(l.limited("ip:a", 5), false); assert.equal(l.limited("ip:a", 5), true);
  assert.equal(l.size().times, 5);
});

test("zähler: mehrere schlüssel einer anfrage nehmen alle oder keinen", () => {
  const c = clock(), l = limiter({ now: c.now, isVisitor: visitor });
  for (let i = 0; i < 5; i++) assert.equal(l.take([["email:voll@example.org", 5]]), null);
  const before = JSON.stringify(l.size());
  // Das Postfach ist voll: das Netz bekommt keine Zeit, der Topf auch nicht, und es entsteht kein Schlüssel.
  for (let i = 0; i < 50; i++) assert.equal(l.take([["ip:203.0.113.9", 5], ["email:voll@example.org", 5], ["mail:global", 60]]), "email:voll@example.org");
  assert.equal(JSON.stringify(l.size()), before);
  assert.equal(l.take([["ip:203.0.113.9", 5], ["email:frei@example.org", 5], ["mail:global", 60]]), null);
  assert.deepEqual(l.size(), { keys: 4, visitors: 3, times: 4 });
  // Die Antwort nennt den ersten Schlüssel, der abweist.
  for (let i = 0; i < 4; i++) l.take([["ip:203.0.113.9", 5]]);
  assert.equal(l.take([["ip:203.0.113.9", 5], ["email:voll@example.org", 5]]), "ip:203.0.113.9");
});

test("zähler: eine grenze über 60 wird in minuten gezählt, kein schlüssel hält mehr als 61 zeiten", () => {
  const c = clock(1.8e12), l = limiter({ now: c.now });
  // 1200 in einer Minute: eine einzige Zeit mit ihrer Anzahl; der 1201. Aufruf wird abgewiesen.
  for (let i = 0; i < 1200; i++) { assert.equal(l.limited("search:n", 1200), false, "Aufruf " + i); c.add(40); }
  assert.equal(l.limited("search:n", 1200), true); assert.equal(l.size().times, 1);
  // Nie mehr als die Grenze in irgendeiner Stunde: frei wird erst wieder, wenn die Minute der ersten Zeit eine Stunde zurückliegt.
  c.add(HOUR - 1200 * 40 + MIN - 2); assert.equal(l.limited("search:n", 1200), true);
  c.add(1); assert.equal(l.limited("search:n", 1200), false);
  // Über eine Stunde verteilt, jede Sekunde einer: 61 Zeiten, nicht 3600.
  const m = limiter({ now: c.now }); let most = 0, passed = 0;
  for (let i = 0; i < 2 * 3600; i++) { if (!m.limited("hook:1", 600)) passed++; most = Math.max(most, m.size().times); c.add(1000); }
  assert.ok(most <= 61, "ein Schlüssel hielt " + most + " Zeiten"); assert.ok(passed >= 1200 - 20 && passed <= 1200, passed + " von 7200 in zwei Stunden");
  // Eine Grenze bis 60 zählt auf die Millisekunde.
  const f = limiter({ now: c.now }); for (let i = 0; i < 60; i++) { assert.equal(f.limited("journal:1", 60), false); c.add(7); }
  assert.equal(f.limited("journal:1", 60), true); assert.equal(f.size().times, 60);
});

test("zähler: ist die tabelle voll, gehen erst die abgelaufenen schlüssel, dann wird abgewiesen", () => {
  const c = clock(), l = limiter({ now: c.now, maxKeys: 100, visitorKeys: 80, isVisitor: visitor });
  for (let i = 0; i < 80; i++) { assert.equal(l.limited("ip:" + i, 5), false); c.add(1000); }
  assert.deepEqual(l.size(), { keys: 80, visitors: 80, times: 80 });
  // Der Anteil der Besucher ist voll: ein neues Netz wird abgewiesen und hinterlässt nichts; ein bekanntes zählt weiter.
  assert.equal(l.limited("ip:neu", 5), true); assert.equal(l.take([["ip:neu", 5], ["email:x@example.org", 5]]), "ip:neu");
  assert.equal(l.limited("ip:7", 5), false); assert.equal(l.size().keys, 80);
  // Konten, Dienste und die Töpfe für alle finden weiter Platz, bis die ganze Tabelle voll ist.
  for (let i = 0; i < 20; i++) assert.equal(l.limited("acct:" + i, 120), false);
  assert.equal(l.limited("acct:20", 120), true); assert.equal(l.limited("mail:global", 60), true);
  assert.deepEqual(l.size(), { keys: 100, visitors: 80, times: 101 });
  // Eine Stunde nach den ersten Schlüsseln: die abgelaufenen gehen, sobald jemand Platz braucht, und nur sie.
  c.add(HOUR + MIN - 80 * 1000 + 10 * 1000);                                                // die ersten zehn Netze sind abgelaufen («ip:7» hat eine jüngere Zeit)
  assert.equal(l.limited("ip:neu", 5), false);
  const s = l.size(); assert.equal(s.visitors, 80 - 10 + 1 + 1 - 1); assert.equal(s.keys, 100 - 10 + 1);
  assert.equal(l.limited("ip:7", 5), false);                                              // nicht geräumt: seine zweite Zeit gilt noch
  c.add(2 * HOUR); l.sweep(); assert.deepEqual(l.size(), { keys: 0, visitors: 0, times: 0 });
});

// Speicher messen: mit einer Müllabfuhr auf Bestellung (ohne Schalter beim Start von Node).
v8.setFlagsFromString("--expose-gc"); const gc = vm.runInNewContext("gc");
const heap = () => { gc(); gc(); return process.memoryUsage().heapUsed; };

test("zähler: 500 000 verschiedene schlüssel kosten wenige megabyte und kaum zeit", () => {
  const l = limiter({ isVisitor: visitor });
  const before = heap(), t0 = process.hrtime.bigint(); let refused = 0;
  // Wie in der Prüfung: jede Anfrage ein anderes Netz und ein anderes Postfach.
  for (let i = 0; i < 250000; i++) if (l.take([["ip:2001:db8:" + (i >> 16).toString(16) + ":" + (i & 0xffff).toString(16) + "::/64", 5], ["email:box" + i + "@example.org", 5]])) refused++;
  const ms = Number(process.hrtime.bigint() - t0) / 1e6, grown = (heap() - before) / 1048576, s = l.size();
  assert.deepEqual(s, { keys: 40000, visitors: 40000, times: 40000 });
  assert.equal(refused, 250000 - 20000);
  assert.ok(grown < 16, `der Zähler hielt ${grown.toFixed(1)} MB`);
  assert.ok(ms < 5000, `500 000 Schlüssel brauchten ${Math.round(ms)} ms`);
  // Und das Schlimmste, was die Tabelle fassen kann: 50 000 Schlüssel, jeder mit der höchsten Grenze, über die ganze Stunde benutzt.
  let t = 1.8e12; const w = limiter({ now: () => t }), b2 = heap();
  for (let minute = 0; minute < 61; minute++) { for (let i = 0; i < 50000; i++) w.limited("hook:" + i, 1200); t += MIN; }
  const worst = (heap() - b2) / 1048576, ws = w.size();
  assert.equal(ws.keys, 50000); assert.ok(ws.times <= 50000 * 61);
  assert.ok(worst < 96, `die volle Tabelle hielt ${worst.toFixed(1)} MB`);
});
