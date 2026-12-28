<!-- i18n-src: 7d418e80 -->
# Lebenszeichen einrichten

Für Programme und Rechner, die die entrosana-Plattform nicht selbst erreicht: Diese rufen stattdessen die Plattform auf, und der Punkt bleibt grün, solange die Aufrufe kommen.

## Schritte

1. Melden Sie sich an, und öffnen Sie [entrosana.app/services](https://entrosana.app/services).
2. Drücken Sie **+ Dienst eintragen**, und geben Sie dem Dienst einen Namen.
3. Wählen Sie unter **Wer ruft wen auf** die Richtung **Mein Dienst meldet sich bei der Plattform**. Eintippen müssen Sie nichts; das Feld für die Adresse verschwindet.
4. Stellen Sie unter **Wie oft** ein, in welchem Abstand ein Aufruf eintreffen muss. Läuft das Programm jede Stunde, wählen Sie «alle 4 Stunden»; dann wird der Punkt nicht gelb, wenn es sich einmal verspätet.
5. Drücken Sie **Eintragen und Adresse anzeigen**. Die geheime Adresse erscheint nur dieses eine Mal, mit einer fertigen Befehlszeile.
6. Kopieren Sie die Adresse in das Programm oder auf den Rechner, den Sie beobachten möchten, und lassen Sie sie nach jedem erfolgreichen Lauf aufrufen.

## Die Adresse

```
https://entrosana.app/api/hooks/<long random key>
```

GET und POST zählen beide. Ein freiwilliger Text `status` wird gespeichert und in der Liste gezeigt.

```bash
curl -fsS "https://entrosana.app/api/hooks/<key>?status=ok"
```

In einem Cronjob, wenn die Arbeit getan ist:

```
17 3 * * * /usr/local/bin/backup.sh && curl -fsS "https://entrosana.app/api/hooks/<key>?status=ok"
```

## Was sich bewährt

- Legen Sie die Adresse in einer Datei mit den Rechten 600 ausserhalb jedes Repositorys ab, und lesen Sie sie von dort.
- Rufen Sie die Adresse nur nach einem Erfolg auf. Ein misslungener Lauf zeigt sich dann als fehlendes Lebenszeichen.
- **neue Adresse** in der Zeile erstellt eine neue und macht die alte ungültig; tun Sie das, wenn die Adresse in fremde Hände geraten sein könnte.

> **Warning:** Die Adresse wird nur einmal gezeigt. Wer sie hat, kann den Punkt grün halten; behandeln Sie sie deshalb wie ein Passwort.
