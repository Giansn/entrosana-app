-- 027-public-page.sql — die öffentliche Seite ist die Wahl der Person (Audit 2026-12-27, Fund 10; Entscheid vom
-- selben Tag: für neue Konten aus, bis die Person sie im Reiter «Profile» einschaltet; bestehende Konten behalten
-- ihre Seite). Bis dahin hatte jedes Konto mit einem Namen eine öffentliche Seite und stand in der Personensuche,
-- und ohne Namen ging weder eine Bewerbung noch eine Einladung: wer mitmachen wollte, wurde öffentlich.
ALTER TABLE actors ADD COLUMN public_page INTEGER NOT NULL DEFAULT 0 CHECK(public_page IN (0,1));
-- Wer heute eine Seite hat (Adresse bestätigt, Name gesetzt), behält sie und kann sie selbst ausschalten. Ein Konto
-- ohne Namen hatte nie eine und beginnt wie ein neues: aus.
UPDATE actors SET public_page = 1 WHERE kind = 'email' AND email IS NOT NULL AND confirmed IS NOT NULL AND name IS NOT NULL;
