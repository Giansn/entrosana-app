// file-names.test.mjs — der Name und der Titel einer hochgeladenen Datei (2026-12-27, vierte Runde, N8 und N10; Befunde
// aus der Nachprüfung der Seiten).
//   N10: eine kaputte Kodierung im Kopf mit dem Namen («%E0%A4%A») beantwortete der Dienst mit 500.
//   N8:  «rechts<U+202E>fdp.zip» wurde angenommen, und sein Name liest sich umgekehrt («rechtspiz.pdf»): an einer
//        öffentlichen Datei sah eine Art von Datei aus wie eine andere.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import * as files from "../files.mjs";
import { up } from "./api-stand-in.mjs";

const put = (s, x, name, { label, body = "hallo" } = {}) => s.raw("PUT", "/api/me/files", { token: x.token, body,
  headers: { "X-File-Name": name, "Content-Type": "application/octet-stream", ...(label === undefined ? {} : { "X-File-Label": label }) } });

test("hochladen: eine kaputte kodierung im namen ist eine falsche eingabe (400), kein fehler des dienstes", async () => {
  const s = await up({ prepare: (db, { account }) => ({ anna: account("anna@example.org", "Anna Meier") }) });
  try {
    for (const broken of ["%E0%A4%A", "%", "bericht%zz.pdf", "%C3", "a%2.pdf"]) {
      const r = await put(s, s.anna, broken);
      assert.deepEqual([r.s, r.j], [400, { error: "the file name could not be read" }], broken);
    }
    assert.equal(s.log().filter((l) => l.ev === "error").length, 0);
    assert.equal(s.read((db) => db.prepare("SELECT COUNT(*) n FROM files").get().n), 0);
    // Ein richtig kodierter Name geht wie bisher, und ein Titel mit kaputter Kodierung zählt wie kein Titel.
    const ok = await put(s, s.anna, encodeURIComponent("Blätter 2026.pdf"), { label: "%E0%A4%A" });
    assert.deepEqual([ok.s, ok.j.item.name, ok.j.item.label], [201, "Blätter 2026.pdf", ""]);
    assert.ok(s.alive());
  } finally { await s.down(); s.clean(); }
});

// 2026-12-28 (Fund von COM): eine leere Datei bekam dieselbe Antwort wie eine ohne Längenangabe, «content-length is needed».
test("hochladen: eine leere datei ist leer (400); ohne angabe der länge fehlt die länge (411)", async () => {
  const s = await up({ prepare: (db, { account }) => ({ anna: account("anna@example.org", "Anna Meier") }) });
  try {
    const empty = await put(s, s.anna, "leer.txt", { body: "" });
    assert.deepEqual([empty.s, empty.j, empty.say], [400, { error: "the file is empty" }, { key: "msg.file.empty", text: "the file is empty" }]);
    const open = await fetch(s.base + "/api/me/files", { method: "PUT", duplex: "half", body: new Blob(["hallo"]).stream(), headers: { Authorization: "Bearer " + s.anna.token, "X-File-Name": "ohne.txt", "Content-Type": "text/plain" } });
    assert.deepEqual([open.status, (await open.json()).error], [411, "content-length is needed"]);
    assert.equal(s.read((db) => db.prepare("SELECT COUNT(*) n FROM files").get().n), 0);
  } finally { await s.down(); s.clean(); }
});

// Zeichen, die man nicht sieht oder die die Schreibrichtung umkehren: Marken (LRM, RLM, ALM), Einbettungen und
// Überschreibungen (U+202A bis U+202E), Isolate (U+2066 bis U+2069), Breite null, weiches Trennzeichen, BOM.
const { safeName, safeLabel } = files;
const HIDDEN = [0x200e, 0x200f, 0x061c, 0x202a, 0x202b, 0x202c, 0x202d, 0x202e, 0x2066, 0x2067, 0x2068, 0x2069, 0x200b, 0x2060, 0x00ad, 0xfeff].map((c) => String.fromCharCode(c));

test("name und titel einer datei: ohne unsichtbare und richtungsumkehrende zeichen; bindezeichen bleiben, wo sie hingehören", () => {
  assert.equal(safeName("rechts\u202efdp.zip"), "rechtsfdp.zip");
  for (const ch of HIDDEN) {
    const cp = "U+" + ch.charCodeAt(0).toString(16).toUpperCase().padStart(4, "0");
    assert.equal(safeName("bericht" + ch + "fdp.zip"), "berichtfdp.zip", cp); assert.equal(safeName(ch + "a.pdf" + ch), "a.pdf", cp);
    assert.equal(safeLabel("Mein " + ch + "Titel" + ch), "Mein Titel", cp);
  }
  // Wie in Namen (F1, F3): persisch, eine indische Schrift hinter dem Virama, ein zusammengesetztes Bildzeichen.
  for (const kept of ["\u0645\u06cc\u200c\u062e\u0648\u0627\u0647\u0645.pdf", "\u0915\u094d\u200d\u0937.pdf", "\ud83d\udc69\u200d\ud83d\udcbb.png", "Liste \u2764\ufe0f.txt"]) { assert.equal(safeName(kept), kept); assert.equal(safeLabel(kept), kept); }
  assert.equal(safeName("ab\u200dcd.pdf"), "abcd.pdf");                                    // ein Bindezeichen zwischen lateinischen Buchstaben nicht
  // Was schon galt: nur das Blatt, keine Steuerzeichen, höchstens 120 Zeichen; der Titel höchstens 60, eine Zeile.
  assert.equal(safeName("a/b\\c/Bl\u00e4tter 2026.pdf"), "Bl\u00e4tter 2026.pdf"); assert.equal(safeName("a\u0000b\u001f.pdf"), "ab.pdf");
  for (const none of ["", ".", "..", "/", null, undefined, "\u202e", "\u200b\u200b"]) assert.equal(safeName(none), "", JSON.stringify(none));
  assert.equal(safeName("x".repeat(300) + ".pdf").length, 120); assert.equal(safeLabel("y".repeat(300)).length, 60);
  assert.equal(safeLabel("  Zeile eins \n Zeile\tzwei  "), "Zeile eins Zeile zwei"); assert.equal(safeLabel(null), ""); assert.equal(safeLabel(undefined), "");
});

test("hochladen und umbenennen: gespeichert wird der gereinigte name, und unter ihm ist die datei zu finden", async () => {
  const s = await up({ prepare: (db, { account }) => ({ anna: account("anna@example.org", "Anna Meier", { page: 1 }) }) });
  try {
    const r = await put(s, s.anna, encodeURIComponent("rechts\u202efdp.zip"), { label: encodeURIComponent("Bericht\u202e 2026\u200b") });
    assert.deepEqual([r.s, r.j.item.name, r.j.item.label], [201, "rechtsfdp.zip", "Bericht 2026"]);
    const id = r.j.item.id, at = (name) => `/api/files/${s.anna.id}/${id}/${encodeURIComponent(name)}`;
    assert.equal(s.read((db) => db.prepare("SELECT name FROM files WHERE id = ?").get(id).name), "rechtsfdp.zip");
    const got = await fetch(s.base + at("rechtsfdp.zip"), { headers: { Authorization: "Bearer " + s.anna.token } });
    assert.equal(got.status, 200); assert.equal(await got.text(), "hallo"); assert.match(got.headers.get("content-disposition"), /filename="rechtsfdp\.zip"/);
    assert.equal((await s.call("GET", at("rechts\u202efdp.zip"), undefined, s.anna.token)).s, 404);        // der getippte Name ist nicht ihr Name
    // Umbenennen und neu betiteln: dieselbe Reinigung; und die Endung bleibt die der Datei, auch hinter einem Umkehrzeichen.
    let p = await s.call("PATCH", "/api/me/files/" + id, { name: "links\u202egnp.zip", label: "\u2067Neu\u2069\u200f" }, s.anna.token);
    assert.deepEqual([p.s, p.j.item.name, p.j.item.label], [200, "linksgnp.zip", "Neu"]);
    p = await s.call("PATCH", "/api/me/files/" + id, { name: "bild\u202epiz.png" }, s.anna.token);
    assert.deepEqual([p.s, p.j], [400, { error: "the name must keep its ending .zip" }]);
    // Ein persischer Name bleibt, wie er getippt ist, mit seinem Bindezeichen.
    const fa = "\u0645\u06cc\u200c\u062e\u0648\u0627\u0647\u0645.pdf", q = await put(s, s.anna, encodeURIComponent(fa));
    assert.deepEqual([q.s, q.j.item.name], [201, fa]);
  } finally { await s.down(); s.clean(); }
});

test("eine datei, die schon gespeichert ist, behält ihren namen und ist unter ihm zu finden", async () => {
  const old = "alt\u202efdp.zip";
  const s = await up({ prepare: (db, { account, now, dir }) => {
    const anna = account("anna@example.org", "Anna Meier");
    const id = Number(db.prepare("INSERT INTO files(actor_id, name, ext, type, size, sha256, public, created, label) VALUES (?,?,'zip','application/zip',5,'',1,?,?)").run(anna.id, old, now, "Titel\u202e alt").lastInsertRowid);
    mkdirSync(join(dir, "files", String(anna.id)), { recursive: true }); writeFileSync(join(dir, "files", String(anna.id), id + ".zip"), "Bytes");
    return { anna, id };
  } });
  try {
    const list = (await s.call("GET", "/api/me/files", undefined, s.anna.token)).j.items;
    assert.deepEqual(list.map((f) => [f.name, f.label]), [[old, "Titel\u202e alt"]]);
    const got = await fetch(`${s.base}/api/files/${s.anna.id}/${s.id}/${encodeURIComponent(old)}`);           // öffentlich: ohne Sitzung
    assert.equal(got.status, 200); assert.equal(await got.text(), "Bytes");
    assert.equal((await s.call("GET", `/api/files/${s.anna.id}/${s.id}/altfdp.zip`)).s, 404);                 // nur unter dem gespeicherten Namen
    // Ändert das Konto etwas anderes an ihr, bleibt der Name, wie er ist; benennt es sie neu, wird der neue gereinigt.
    assert.equal((await s.call("PATCH", "/api/me/files/" + s.id, { public: false }, s.anna.token)).j.item.name, old);
    assert.equal((await s.call("PATCH", "/api/me/files/" + s.id, { name: old }, s.anna.token)).j.item.name, "altfdp.zip");
  } finally { await s.down(); s.clean(); }
});
