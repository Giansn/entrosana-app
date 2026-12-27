-- 029-hold.sql — das Team nimmt aus der Öffentlichkeit, was ein Konto öffentlich gestellt hat (Entscheid 2026-12-27, vor
-- den Seiten für Organisationen: eine Schule kann verlangen, dass eine Seite unter ihrem Namen verschwindet).
-- Solange die Zeile eines Kontos hier steht, bekommt niemand ausser dem Konto selbst seine öffentliche Seite, seine
-- öffentlichen Dateien, sein Bild, seine öffentlichen Journaleinträge und sein Portfolio; die Stellen stehen in hold.mjs.
-- An den Angaben des Kontos ändert sich nichts: ist die Zeile fort, ist alles wieder da, wie es war.
-- Gesetzt und aufgehoben wird sie nur auf der Maschine: node api/admin.mjs hold | lift. Die Löschung des Kontos nimmt sie mit.
--   since   seit wann
--   reason  der Grund in den Worten des Teams; er steht im Brief, auf der Kontoseite und im Export
--   pic     ein zufälliger Teil im Schlüssel des Bildes: der gewöhnliche Schlüssel ist aus dem Bild gerechnet, und wer das
--           Bild noch hat, könnte die Adresse sonst weitergeben
--   mailed  wann der Brief an das Konto hinausging; NULL, solange keiner hinausging
CREATE TABLE holds (
  actor_id INTEGER PRIMARY KEY REFERENCES actors(id) ON DELETE CASCADE,
  since    TEXT NOT NULL,
  reason   TEXT NOT NULL,
  pic      TEXT NOT NULL,
  mailed   TEXT
);
