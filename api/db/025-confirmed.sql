-- 025-confirmed.sql — wann ein Konto seine Adresse zum ersten Mal bestätigt hat (Audit 2026-12-27, Fund 1).
-- Bis dahin gab es dafür kein Feld: eine Zeile in actors entstand schon mit einem Vorschlag ohne Konto, samt dem
-- eingetippten Namen, und galt von da an als Konto mit öffentlicher Seite. Jetzt entsteht ein Konto mit der ersten
-- Bestätigung; eine Zeile ohne confirmed ist nur der Platzhalter eines offenen Vorschlags (oder einer Rolle, die
-- der Eigentümer vorab vergeben hat) und hat weder Seite noch Treffer in der Suche.
ALTER TABLE actors ADD COLUMN confirmed TEXT;
-- Bestehende Konten: die erste Bestätigung laut Kette (verify.ok bleibt für immer stehen); wo die Kette schweigt,
-- die älteste Zugangsmarke (es gibt sie nur nach einer Bestätigung) oder eine auf der Maschine ausgegebene Marke
-- (token.cli). Alles andere hat sich nie bestätigt und bleibt leer.
UPDATE actors SET confirmed = COALESCE(
    (SELECT MIN(t) FROM audit WHERE kind = 'verify.ok' AND actor_id = actors.id),
    (SELECT MIN(created) FROM actor_tokens WHERE actor_id = actors.id),
    (SELECT MIN(t) FROM audit WHERE kind = 'token.cli' AND resource = 'actor:' || actors.id))
  WHERE kind = 'email';
-- Ein Name an einer nie bestätigten Zeile stammt aus einem Vorschlag ohne Konto: eingetippt von wem auch immer.
-- Er geht; wer den Verweis zu seinem Vorschlag noch öffnet, bekommt den Namen aus dem Verweis (022-verify-name.sql).
UPDATE actors SET name = NULL WHERE kind = 'email' AND confirmed IS NULL AND name IS NOT NULL;
-- Zu welchem Vorschlag ein Bestätigungsverweis gehört: er bestätigt nur diesen. Vorher bestätigte jeder Verweis
-- (auch eine gewöhnliche Anmeldung) alles, was unter der Adresse wartete, also auch, was ein Fremder dort abgelegt hatte.
ALTER TABLE verifications ADD COLUMN contribution_id INTEGER;
