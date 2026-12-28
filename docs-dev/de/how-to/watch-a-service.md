<!-- i18n-src: 2990c98b -->
# Dienst beobachten

Die entrosana-Plattform ruft Ihren Dienst in einem festen Abstand auf und zeigt in der Liste, ob er geantwortet hat.

> **Note:** Prüfungen, die vom Server der Plattform aus eine Verbindung aufbauen, sind zurzeit dem Team der Plattform vorbehalten. Ein Lebenszeichen funktioniert mit jedem Konto, siehe [Lebenszeichen einrichten](/how-to/report-with-a-heartbeat). Gehört Ihr Konto nicht zum Team, bietet das Formular nur das Lebenszeichen an, und eine früher eingetragene Prüfung ruht: In der Liste steht bei ihr «Wird zurzeit nicht geprüft».

## Schritte

1. Melden Sie sich an, und öffnen Sie [entrosana.app/services](https://entrosana.app/services).
2. Drücken Sie **+ Dienst eintragen**, und geben Sie dem Dienst einen Namen. Nur der Name ist immer Pflicht.
3. Lassen Sie unter **Wer ruft wen auf** die Wahl auf **Die Plattform prüft meinen Dienst**.
4. Wählen Sie unter **Wie geprüft wird**: Adresse, MCP, Port oder Zertifikat.
5. Geben Sie die **Adresse Ihres Dienstes** ein: `https://…` für Adresse und MCP, `host:port` für Port, einen Hostnamen für Zertifikat.
6. Freiwillig: eine Beschreibung, eine Kategorie und ein Ort zum Ordnen sowie **Wie oft**.
7. Drücken Sie **Eintragen**. Die Plattform prüft sofort zum ersten Mal und zeigt das Ergebnis in der Liste.

## Die Liste lesen

- **Grün:** Der Dienst hat geantwortet; die Spalte «Zustand» sagt, was zurückkam, bei einem MCP-Server die Zahl der Werkzeuge.
- **Gelb:** Etwas stimmt nicht: zum Beispiel keine Antwort, ein Status ab 400 oder ein Zertifikat, das innert zwei Wochen abläuft.
- **Leerer Ring:** Die Plattform hat von diesem Dienst noch nichts gehört, oder sie prüft ihn zurzeit nicht.

Fällt etwas aus, schickt die Plattform keine Nachricht. Schauen Sie deshalb ab und zu auf der Seite «Laufende Dienste» nach.

**jetzt prüfen** startet die Prüfung sofort, bis zu 60 Mal in der Stunde. **entfernen** löscht den Eintrag.

> **Note:** Adressen in privaten Netzen werden abgelehnt, auch beim Team; nur für die Inhaberin oder den Inhaber der Plattform gilt das nicht. Für Rechner in Ihrem Netz verwenden Sie ein Lebenszeichen, siehe [Lebenszeichen einrichten](/how-to/report-with-a-heartbeat).

> **Note:** Das Team der Plattform kann die Adresse sehen, die Sie eingeben. Schreiben Sie keine Passwörter und keine Schlüssel hinein.

> **Note:** Eine Prüfung von Zertifikat oder `https://` meldet den Dienst als nicht erreichbar, wenn der Server nur den alten Diffie-Hellman-Schlüsselaustausch über endliche Körper (DHE) anbietet; die Plattform verwendet ihn für Prüfungen nicht.
