-- 026-verification-purpose.sql — wozu ein Verweis verschickt wurde (Audit 2026-12-27, Fund 9).
-- Bis dahin stand das nirgends: jeder Verweis gab eine Sitzung für 30 Tage, ob Anmeldung (20 Minuten gültig),
-- «Adresse bestätigen» und Vorschlag (eine Stunde) oder Einladung (sieben Tage). Jetzt entscheidet der Dienst nach
-- dem Zweck: login und invite geben eine Sitzung, address und contribution bestätigen nur.
ALTER TABLE verifications ADD COLUMN purpose TEXT;
-- Zeilen von vor der Migration, auch noch offene: nach ihrer Laufzeit zugeordnet (sie unterscheidet die Zwecke
-- eindeutig), bei einer Stunde nach dem Vorschlag, wenn einer daran hängt (025). Ein Verweis zu einem Vorschlag von
-- vor 025 kennt seinen Vorschlag nicht und gilt als «address»: er bestätigt die Adresse und sonst nichts.
UPDATE verifications SET purpose = CASE
    WHEN (julianday(expires) - julianday(created)) * 1440 <= 21 THEN 'login'
    WHEN julianday(expires) - julianday(created) >= 6.9 THEN 'invite'
    WHEN contribution_id IS NOT NULL THEN 'contribution'
    ELSE 'address' END
  WHERE purpose IS NULL;
