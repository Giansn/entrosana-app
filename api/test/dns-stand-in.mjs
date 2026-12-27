// dns-stand-in.mjs — ein Nameserver für Tests (2026-12-27, zweite Runde): UDP auf 127.0.0.1, beantwortet A und AAAA
// aus einer Funktion des Tests. So lässt sich ohne Netz prüfen, was die Dienstprüfung mit einem Namen tut, der
// öffentlich, privat, gar nicht oder erst spät auflöst. Kein Resolver: keine Rekursion, kein TCP, kein EDNS.
import { createSocket } from "node:dgram";

// answer(name, family, n): n zählt die Fragen zu diesem Namen und dieser Familie, ab 1. Zurück kommt eine Liste von
// Adressen (leer: der Name hat keine in dieser Familie), undefined (den Namen gibt es nicht) oder "stall" (keine
// Antwort). delay: so viele Millisekunden wartet jede Antwort.
export async function dnsStandIn(answer, { delay = 0 } = {}) {
  const asked = [], counts = new Map(), srv = createSocket("udp4");
  srv.on("message", (q, from) => {
    let i = 12; const labels = [];
    while (q[i]) { labels.push(q.toString("latin1", i + 1, i + 1 + q[i])); i += q[i] + 1; }
    const name = labels.join(".").toLowerCase(), type = q.readUInt16BE(i + 1), family = type === 1 ? 4 : type === 28 ? 6 : 0;
    const key = name + "/" + family, n = (counts.get(key) || 0) + 1; counts.set(key, n); asked.push(key);
    const list = family ? answer(name, family, n) : [];
    if (list === "stall") return;
    const head = Buffer.alloc(12); q.copy(head, 0, 0, 2);
    head.writeUInt16BE(0x8180 | (list === undefined ? 3 : 0), 2); head.writeUInt16BE(1, 4); head.writeUInt16BE((list || []).length, 6);
    const records = (list || []).map((a) => {
      const data = family === 4 ? Buffer.from(a.split(".").map(Number)) : Buffer.from(a.split(":").flatMap(h => [parseInt(h, 16) >> 8, parseInt(h, 16) & 255]));   // IPv6 ausgeschrieben, ohne «::»
      const rr = Buffer.alloc(12); rr.writeUInt16BE(0xc00c, 0); rr.writeUInt16BE(type, 2); rr.writeUInt16BE(1, 4); rr.writeUInt16BE(data.length, 10);
      return Buffer.concat([rr, data]);
    });
    setTimeout(() => { try { srv.send(Buffer.concat([head, q.subarray(12, i + 5), ...records]), from.port, from.address); } catch { /* schon geschlossen */ } }, delay);
  });
  await new Promise(r => srv.bind(0, "127.0.0.1", r));
  return { server: "127.0.0.1:" + srv.address().port, asked, close: () => new Promise(r => srv.close(r)) };
}
