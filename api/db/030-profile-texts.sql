-- 030-profile-texts.sql — das Profil in mehreren Sprachen (Eigentümer 2026-12-28: «make the profile able to include
-- multiple languages»). Je Sprache gibt es genau drei Texte: die eine Zeile (about), den Ort (place) und die Biographie
-- (bio). Alles andere am Profil gibt es einmal. Gelesen und geschrieben wird beides nur in profile-texts.mjs.
--   actors.text_lang  die Sprache der drei Texte in actors, der Hauptfassung (ein Code aus languages.mjs). NULL heisst: die
--                     Person hat sie nie gesagt. So steht es bei jedem Konto von früher; geraten wird nichts.
--   actor_texts       jede weitere Fassung eine Zeile, höchstens vier je Konto (MAX_VERSIONS zählt die Hauptfassung mit).
-- Die Hauptfassung bleibt in den bisherigen Spalten: die Version davor liest und schreibt sie weiter, wenn sie nach einem
-- Rückweg auf dieser Datenbank läuft, und die weiteren Fassungen liegen unberührt da, bis es wieder vorwärts geht.
-- Der Auslöser unten ist für denselben Fall: löscht die Version davor ein Konto, kennt sie diese Tabelle nicht. Bei einer
-- Löschung geht immer die Adresse (email wird NULL); dann gehen die Fassungen und die Sprache mit.
ALTER TABLE actors ADD COLUMN text_lang TEXT;
CREATE TABLE actor_texts(
  actor_id INTEGER NOT NULL REFERENCES actors(id) ON DELETE CASCADE,
  lang     TEXT NOT NULL,
  about    TEXT,
  place    TEXT,
  bio      TEXT,
  created  TEXT NOT NULL,
  updated  TEXT NOT NULL,
  PRIMARY KEY(actor_id, lang)
);
CREATE TRIGGER actor_texts_erased AFTER UPDATE OF email ON actors WHEN NEW.email IS NULL BEGIN
  DELETE FROM actor_texts WHERE actor_id = NEW.id;
  UPDATE actors SET text_lang = NULL WHERE id = NEW.id;
END;
