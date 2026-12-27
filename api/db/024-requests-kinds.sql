-- 024-requests-kinds.sql — Meldungen zu einem Modul und Angebote zur Mithilfe (Art report, contribute).
-- Der Dienst nimmt beide seit dem 2026-09-09 an (REQUEST_KINDS in server.mjs), die CHECK-Regel aus 008 kannte sie
-- aber nie: jede solche Anfrage endete mit 500, und der Knopf «Report» auf einer Modulseite führte ins Leere
-- (notiert 2026-12-01, Audit 2026-12-27 Fund 17). SQLite kann eine CHECK-Klausel nicht erweitern: Tabelle neu
-- aufbauen, wie in 006 und 007. Spalten und Reihenfolge bleiben (008 und 010), die Zeilen behalten ihre Nummern.
CREATE TABLE requests_v2(
  id      INTEGER PRIMARY KEY,
  name    TEXT NOT NULL,
  email   TEXT NOT NULL,
  org     TEXT,
  kind    TEXT NOT NULL CHECK(kind IN ('module','track','tool','service','report','contribute','other')),
  text    TEXT NOT NULL,
  created TEXT NOT NULL,
  mailed  TEXT,
  handled TEXT
);
INSERT INTO requests_v2(id, name, email, org, kind, text, created, mailed, handled)
  SELECT id, name, email, org, kind, text, created, mailed, handled FROM requests;
DROP TABLE requests;
ALTER TABLE requests_v2 RENAME TO requests;
