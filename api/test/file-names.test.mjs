// file-names.test.mjs — der Name und der Titel einer hochgeladenen Datei (2026-12-27, vierte Runde, N8 und N10; Befunde
// aus der Nachprüfung der Seiten).
//   N10: eine kaputte Kodierung im Kopf mit dem Namen («%E0%A4%A») beantwortete der Dienst mit 500.
import { test } from "node:test";
import assert from "node:assert/strict";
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
