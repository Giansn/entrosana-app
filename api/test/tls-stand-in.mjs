// tls-stand-in.mjs — eine TLS-Gegenstelle für Tests (2026-12-27, dritte Runde): Schlüssel und selbst unterschriebenes
// Zertifikat entstehen bei jedem Lauf neu, ohne openssl und ohne eine Schlüsseldatei im Repository. Das Zertifikat ist
// ein schlichtes X.509 der Version 1 (Name, Gültigkeit, öffentlicher Schlüssel), von Hand in DER geschrieben; niemand
// vertraut ihm, und das soll so sein: geprüft wird, wie die Dienstprüfung mit einer Gegenstelle umgeht, nicht wem.
import { createServer } from "node:tls";
import { generateKeyPairSync, createSign, randomBytes } from "node:crypto";

const der = (tag, ...parts) => { const body = Buffer.concat(parts), n = body.length; return Buffer.concat([Buffer.from([tag, ...(n < 128 ? [n] : n < 256 ? [0x81, n] : [0x82, n >> 8, n & 255])]), body]); };
const oid = (hex) => der(0x06, Buffer.from(hex, "hex"));
const SHA256_RSA = der(0x30, oid("2a864886f70d01010b"), der(0x05));                                       // sha256WithRSAEncryption
const name = (cn) => der(0x30, der(0x31, der(0x30, oid("550403"), der(0x0c, Buffer.from(cn)))));          // CN=…
const time = (ms) => der(0x17, Buffer.from(new Date(ms).toISOString().replace(/[-:T]/g, "").slice(2, 14) + "Z"));   // JJMMTThhmmssZ

let made = null;
// Schlüssel und Zertifikat (PEM), einmal je Prozess: gültig von vor einer Stunde bis in days Tagen.
export function selfSigned(days = 30) {
  if (made) return made;
  const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const tbs = der(0x30, der(0x02, Buffer.from([1]), randomBytes(8)), SHA256_RSA, name("stand-in.test"),
    der(0x30, time(Date.now() - 3600e3), time(Date.now() + days * 86400e3)), name("stand-in.test"), publicKey.export({ type: "spki", format: "der" }));
  const cert = der(0x30, tbs, SHA256_RSA, der(0x03, Buffer.from([0]), createSign("sha256").update(tbs).sign(privateKey)));
  made = { key: privateKey.export({ type: "pkcs8", format: "pem" }), cert: "-----BEGIN CERTIFICATE-----\n" + cert.toString("base64").replace(/(.{64})/g, "$1\n").trim() + "\n-----END CERTIFICATE-----\n" };
  return made;
}
// Eine Gegenstelle auf 127.0.0.1 mit den TLS-Optionen des Tests. Sie beantwortet jede Anfrage mit 204 und zählt,
// wie viele Handschläge zustande kamen (shakes) und woran die übrigen scheiterten (refused).
export async function tlsStandIn(options = {}) {
  const seen = { shakes: 0, refused: [] };
  const srv = createServer({ ...selfSigned(), ...options }, (c) => { c.on("error", () => {}); c.once("data", () => c.end("HTTP/1.1 204 No Content\r\nConnection: close\r\n\r\n")); });
  srv.on("secureConnection", () => { seen.shakes++; });
  srv.on("tlsClientError", (e) => { seen.refused.push(e.code || e.message); });
  await new Promise((ok, bad) => { srv.once("error", bad); srv.listen(0, "127.0.0.1", ok); });
  return { port: srv.address().port, seen, close: () => new Promise((r) => { srv.close(r); }) };
}
