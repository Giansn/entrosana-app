-- 023-ui-lang.sql — die Sprache der Oberfläche eines Kontos (i18n, 2026-12-01).
-- Leer heisst Englisch. Erlaubt sind nur die Sprachen aus UI_LANGS in api/i18n.mjs
-- (en, de, es); der Dienst prüft das, die Tabelle nicht, damit eine weitere Sprache
-- keine Migration braucht. Die Mails an das Konto richten sich danach (api/mails.mjs).
-- Nicht zu verwechseln mit langs (009-profile.sql): die Sprachen, die eine Person spricht.
ALTER TABLE actors ADD COLUMN ui_lang TEXT;
