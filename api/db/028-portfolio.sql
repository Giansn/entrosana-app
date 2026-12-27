-- 028-portfolio.sql — das Portfolio der öffentlichen Seite (Eigentümer 2026-12-27: «clear field for links, pdfs,
-- works papers and informations», «visible and customizable», «the option to make a public organisation profile»).
-- Drei eigene Tabellen statt neuer Spalten in actors: die Zeile eines Kontos wird bei jeder Anfrage gelesen, die
-- Listen nur, wenn jemand sie braucht, und die Löschung eines Kontos nimmt alles mit einem Aufruf mit.
--   portfolio        je Konto höchstens eine Zeile: wen die Seite vorstellt (eine Person oder eine Organisation),
--                    welche Abschnitte sie in welcher Reihenfolge zeigt, und die Adresse eines Portfolios anderswo, zu
--                    der ein grosser Knopf führt (url; Eigentümer: «a portfolio button with a lot of presence if filled
--                    with link»). Keine Zeile heisst: Person, alle Abschnitte in der üblichen Reihenfolge, kein Knopf.
--                    sections ist eine Liste mit Komma, ein ausgeschalteter Abschnitt trägt ein Minus davor
--                    («about,documents,-links,works,contributions,journal»); NULL ist die Vorgabe.
--   portfolio_links  beschriftete Links, neben der Website aus dem Profil.
--   portfolio_works  Werke und Arbeiten. Die Felder folgen JSON Resume («publications»: name, publisher, releaseDate,
--                    url, summary), damit ein Export anderswo lesbar ist; releaseDate steht hier als released.
-- Nichts davon ist für sich öffentlich: es erscheint nur auf der öffentlichen Seite, und die ist aus, bis die Person
-- sie einschaltet (027). Bestehende Konten ändern sich nicht: ohne Zeilen hier sieht ihre Seite aus wie zuvor.
CREATE TABLE IF NOT EXISTS portfolio(
  actor_id INTEGER PRIMARY KEY REFERENCES actors(id) ON DELETE CASCADE,
  kind     TEXT NOT NULL DEFAULT 'person' CHECK(kind IN ('person','organisation')),
  sections TEXT,
  url      TEXT,
  updated  TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS portfolio_links(
  id       INTEGER PRIMARY KEY,
  actor_id INTEGER NOT NULL REFERENCES actors(id) ON DELETE CASCADE,
  pos      INTEGER NOT NULL,
  label    TEXT NOT NULL,
  url      TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS portfolio_links_actor ON portfolio_links(actor_id, pos);
CREATE TABLE IF NOT EXISTS portfolio_works(
  id        INTEGER PRIMARY KEY,
  actor_id  INTEGER NOT NULL REFERENCES actors(id) ON DELETE CASCADE,
  pos       INTEGER NOT NULL,
  name      TEXT NOT NULL,
  publisher TEXT,
  released  TEXT,
  url       TEXT,
  summary   TEXT
);
CREATE INDEX IF NOT EXISTS portfolio_works_actor ON portfolio_works(actor_id, pos);
