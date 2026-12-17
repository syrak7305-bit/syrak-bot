# Übergabebericht – SyrakBot 3.2.0

Stand: 17.12.2026
Basis-Commit: `ce7cdd3` (3.1.0)
Diese Datei ersetzt `ABSCHLUSSBERICHT.md` aus 3.1. Der alte Bericht bleibt als
Historien-Dokument liegen.

---

## 1. Was in dieser Runde tatsächlich passiert ist

Der vorherige Agent hat bei 3.1 aufgehört, weil er die Iterationsgrenze
erreicht hat. Sein Bericht war in vielen Punkten korrekt – QR-Ausgabe,
Session-Archivierung, Reconnect-Logik, Owner-Erkennung, 32 Befehle, 110
Registry-Einträge, 217 Tests. Alles davon habe ich nachgeprüft und bestätigt.

**Aber:** Der Grund, warum der Bot auf **keine einzige Nachricht** reagiert
hat, war in keinem Bericht erwähnt und wäre mit den vorhandenen Tests auch nie
gefunden worden. Es war ein einziger falscher Parameter in `index.js`:

```js
async function handleMessage(socket, msg) {
  return handler.handleMessage(socket, msg);   // ← Handler bekam den Socket
}
```

`lib/handler.js` prüft als erstes `if (!msg?.key) return;`. Der „msg“ war der
Socket, `socket.key` ist `undefined` – also Rückkehr in Zeile 1. Jede
Nachricht wurde verworfen, bevor irgendetwas geloggt wurde. Deshalb sah es
von außen aus, als würde der Bot „nur den Owner ignorieren“; in Wahrheit hat
er niemanden bedient.

Das ist der Kern von 3.2.

---

## 2. Antworten auf die zehn Fragen

### (1) Wie viele Befehle hat der Bot jetzt?

**48 Befehle** (47 sichtbar, 1 versteckt: `!reload`).
Das Befehlsregister enthält **174 Einträge**, weil Aliase mitzählen.
Vorher: 32 Befehle / 110 Einträge.

Nach Kategorie:

| Kategorie | Anzahl |
|---|---|
| Moderation | 9 |
| Tools | 11 |
| Gruppe | 7 |
| Info | 6 |
| Allgemein | 5 |
| Chat (KI) | 4 |
| Spaß | 4 |
| Wissen | 1 |
| Sonstiges | 1 |
| **Gesamt** | **48** |

### (2) Welche Befehle sind neu?

**16 neue Befehle:**

- Moderation: `!warn`, `!warns`, `!unwarn`, `!antilink`, `!del`
- Gruppen: `!settings`
- Tools: `!hash`, `!b64`, `!password`, `!timestamp`
- Spaß: `!dice`, `!coinflip`, `!8ball`, `!rps`
- Wissen: `!faq`
- Owner: `!stats`

Jeder hat Metadaten, Aliase, Fehlerbehandlung, Rechte-Deklaration und Tests.
Keiner existiert nur, um die Zahl zu erhöhen – jeder deckt eine Aufgabe ab,
die vorher gefehlt hat.

### (3) Welche Funktionen wurden verbessert?

- **Nachrichtenverarbeitung** – der zentrale Fix (siehe oben)
- **Eigene Nachrichten des Owners** – funktionieren jetzt, mit Schutz gegen
  Endlosschleifen über `ownSentIds`/`ownSentTexts` und TTL
- **Begrüßung/Abschied** – wurden vorher nur zum Cache-Leeren benutzt, jetzt
  tatsächlich gesendet (`createGreetingSender` in `index.js`)
- **Verwarnungen** – `delete` auf dem Patch-Objekt wirkungslos wegen tiefem
  Merge im Store; jetzt explizites Überschreiben
- **Erinnerungen** – `mentions` fehlte, dadurch keine echte Markierung
- **Antilink** – Durchsetzung im Handler, drei Modi (löschen/verwarnen/hinweisen)
- **Statistik** – Nachrichten, Befehle, Fehler, Top-Befehle, gedrosselt
  geschrieben und zusätzlich alle 60 s geflusht
- **Logging** – in DMs wird die Telefonnummer nicht mehr geloggt
- **PM2** – `fork`/`instances: 1`, Memory-Limit, Backoff, sauberes Shutdown
- **sharp** – Sicherheitslücke geschlossen (`^0.35.6`, `npm audit` = 0)
- **Dokumentation** – README, DEPLOYMENT, CHANGELOG, dieser Bericht

### (4) Ist das Owner-Problem gelöst?

**Ja, auf Code-Ebene – und zwar an der Wurzel.**

Drei Dinge waren nötig und sind jetzt erfüllt:

1. Der Handler bekommt die Nachricht statt des Sockets (der eigentliche Bug).
2. `EMIT_OWN_EVENTS=true` – sonst liefert Baileys die eigenen Nachrichten gar
   nicht erst als Event.
3. `PROCESS_OWN_MESSAGES=true` und `OWNER_AUTO_SELF=true` – sonst filtert der
   Handler `fromMe` weg bzw. erkennt das eigene Konto nicht als Owner.

Zusätzlich wird die LID des eigenen Kontos der eigenen Nummer zugeordnet,
sobald sie über Gruppen-Metadaten sichtbar wird. Das hält die Owner-Erkennung
auch nach einem Re-Login stabil.

**Was ich nicht behaupten kann:** Ich habe keinen Zugang zu einem echten
WhatsApp-Konto und kann deshalb nicht beweisen, dass die Nachricht vom Handy
des Owners in der Praxis ankommt. Der Code ist korrekt, die Verdrahtung ist
durch `test/wiring.test.js` abgesichert, die Logik durch
`test/own-messages.test.js` – aber der letzte Beweis ist ein `!ping` vom
eigenen Handy. Das ist der erste Schritt, den du selbst machen musst.

**Keine zweite Nummer nötig.** Es ist kein Workaround eingebaut, der
Rechteprüfungen umgeht: Der Owner ist Owner, weil er es laut Konfiguration
ist – nicht, weil `fromMe` pauschal alles erlaubt.

### (5) Welche Tests sind durchgelaufen?

```
npm test        → 300 Tests, 300 pass, 0 fail
npm run check   → 77 Dateien syntaktisch in Ordnung
npm run commands→ 48 Befehle geladen
npm audit       → 0 vulnerabilities
```

14 Suites, davon 2 neu: `wiring.test.js` (8) und
`new-commands-3.2.test.js` (75). Details in `CHANGELOG-3.2.md`, Abschnitt 8.

### (6) Welche Fehler sind noch offen?

Ehrliche Liste:

1. **Echte WhatsApp-Verbindung nicht verifiziert.** Die Sandbox hat kein
   Telefon. Alle Tests laufen gegen einen Fake-Socket.
2. **`reconnect.test.js` sind Simulationen.** Sie prüfen die Logik, nicht das
   Verhalten von WhatsApp bei einem echten 401/515.
3. **24/7 auf einem Server nicht getestet.** Die PM2-Konfiguration und
   `DEPLOYMENT.md` sind vorbereitet, aber kein VPS wurde eingerichtet.
4. **`!sticker` braucht `sharp`.** Auf einem sehr kleinen Server (512 MB) kann
   die Konvertierung großer Bilder an die Memory-Grenze stoßen. Der
   PM2-Neustart fängt das ab, schöner wäre ein früherer Abbruch.
5. **`!weather` und `!define`/`!wiki` hängen an externen APIs.** Bei Ausfall
   oder Rate-Limit gibt es eine Fehlermeldung – das ist gewollt, aber die
   Qualität hängt am fremden Dienst.
6. **Kein Lasttest.** Bei sehr vielen Gruppen gleichzeitig wurde nichts
   gemessen; die Sliding-Window-Limiter sind die einzige Bremse.
7. **`package-lock.json` ist per `.gitignore` ausgeschlossen.** Das war schon
   vorher so. Es bedeutet, dass `npm install` bei dir andere Minor-Versionen
   ziehen kann als bei mir. Wenn du reproduzierbare Builds willst, sollte man
   das ändern – ich habe es nicht angefasst, weil es eine bestehende
   Entscheidung war.

### (7) Welche Dateien wurden geändert?

**Geändert (13):** `DEPLOYMENT.md`, `README.md`, `config.js`,
`ecosystem.config.js`, `index.js`, `lib/greetings.js`, `lib/handler.js`,
`lib/reminders.js`, `package.json`, `commands/help.js`, `commands/menu.js`,
`test/commands-registry.test.js`, `todo.md`

**Neu (21):** 16 Command-Dateien, `lib/faq.js`, `lib/moderation.js`,
`test/new-commands-3.2.test.js`, `test/wiring.test.js`, `CHANGELOG-3.2.md`,
`UEBERGABE-3.2.md`

Vollständige Liste mit Begründung: `CHANGELOG-3.2.md`, Abschnitt 9.

### (8) Hat sich der Bot erfolgreich mit WhatsApp verbunden?

**In dieser Umgebung: nein, und das ist auch nicht möglich.** Die Sandbox hat
keinen Zugriff auf ein WhatsApp-Konto; ein QR-Login würde dein Handy
erfordern. Was ich verifiziert habe, ist alles davor und danach: Der Bot
startet, lädt 48 Befehle, baut die Socket-Struktur korrekt auf, registriert
die Listener und verarbeitet Nachrichten, sobald sie ankommen.

Dass die Verbindung bei dir in 3.1 **geklappt hat** (der Bot war online, andere
konnten Befehle nutzen), ist der Beweis, dass QR und Session funktionieren.
Der Fehler lag danach – in der Verdrahtung. Genau die ist jetzt repariert und
getestet.

### (9) Wie kann man den Bot möglichst lange kostenlos betreiben?

Kurzfassung; Details und Begründungen in `DEPLOYMENT.md`, Abschnitt 10b.

**Beste Wahl: Oracle Cloud Always Free, Region Frankfurt.**
Dauerhaft kostenlos, echte VM, kein Spindown, kein Sleep. Aktuell 2 OCPU /
12 GB RAM (ARM) bzw. 1 GB (AMD) und 200 GB Block-Storage. Ubuntu 24.04,
Node 20, PM2, `auth_info/` und `data/` in ein Backup-Verzeichnis.

Wichtig bei Oracle: **Budget-Alarm auf 1 € setzen** und ausschließlich
„Always Free“-Ressourcen anlegen. Oracle hat die Free-Tier-Grenzen im Juni 2026
halbiert und setzt sie nicht überall gleich durch – wer versehentlich eine
 kostenpflichtige Form wählt, zahlt.

**Alternativen:**

- **Google Cloud e2-micro** (us-central1, us-west1, us-east1) – dauerhaft
  kostenlos, aber 1 GB RAM ist knapp und die Region ist weit weg.
- **AWS Free Tier** – nur 12 Monate, danach kostenpflichtig. Kein Dauerläufer.
- **Raspberry Pi / Mini-PC zu Hause** – stromkostenpflichtig, aber
  vollständig unter deiner Kontrolle und ohne Cloud-Limits.
- **Altes Android-Handy mit Termux** – funktioniert erstaunlich gut, aber
  Akku, Wärme und Android-Akkuoptimierung machen es unzuverlässig.

**Was nicht funktioniert (wichtig, weil oft empfohlen):**

- **Render Free** – Web Services schlafen nach 15 Minuten Inaktivität ein und
  das Dateisystem ist flüchtig. Baileys braucht eine dauerhafte Session; nach
  jedem Spindown wäre ein neuer QR-Scan nötig. Unbrauchbar.
- **Koyeb, Railway, Fly.io** – kein dauerhaft kostenloses Angebot mehr.
- **Heroku** – Free Tier 2022 eingestellt.
- **Serverless (Lambda, Cloud Functions)** – kein dauerhaft offener
  WebSocket, kein persistenter Prozess.

**Dein Chromebook ist kein 24/7-Server.** Es schläft beim Zuklappen, verliert
WLAN und ist nicht dafür gebaut, monatelang durchzulaufen. Für Tests und
Entwicklung: perfekt. Für Dauerbetrieb: nein.

### (10) Was musst du selbst auf deinem Chromebook machen?

```bash
# 1. Aktualisieren
cd ~/syrak-bot
git pull
npm install            # wegen sharp-Upgrade nötig

# 2. Prüfen
npm run check          # → 77 Dateien in Ordnung
npm test               # → 300 pass, 0 fail
npm run commands       # → Gesamt: 48 Befehle

# 3. .env kontrollieren – diese drei Zeilen müssen drin sein
grep -E 'EMIT_OWN_EVENTS|PROCESS_OWN_MESSAGES|OWNER_AUTO_SELF' .env
# Falls leer, ergänzen:
#   EMIT_OWN_EVENTS=true
#   PROCESS_OWN_MESSAGES=true
#   OWNER_AUTO_SELF=true

# 4. Starten
npm start
```

**Dann der eigentliche Test:** Vom eigenen Handy `!ping` schicken – im
Privatchat mit dem Bot **und** in einer Gruppe, in der der Bot Mitglied ist.

- Antwort kommt → Problem gelöst, fertig.
- Keine Antwort → Log ansehen (`logs/` oder Terminal) und prüfen, ob dort
  `Eigene Nachricht` bzw. der Befehl auftaucht. Wenn im Log gar nichts
  erscheint, kommt das Event nicht an – dann ist `EMIT_OWN_EVENTS` nicht aktiv
  oder die `.env` wurde nach dem Start geändert (Neustart nötig).

**Wichtig:** Die Session in `auth_info/` nicht löschen. Ein neuer QR-Scan ist
nur nötig, wenn WhatsApp das Gerät entkoppelt hat.

---

## 3. Was als Nächstes sinnvoll wäre

Nach Priorität:

1. **Echter Test mit deinem Handy** (siehe Frage 10). Ohne den ist alles
   andere Spekulation.
2. **Auf einem echten Server aufsetzen** – Oracle Frankfurt, Anleitung in
   `DEPLOYMENT.md`. Erst danach ist „24/7“ eine belastbare Aussage.
3. **Beobachtungsphase** – eine Woche laufen lassen, Logs anschauen. Erst
   dann zeigt sich, ob Reconnects, Speicher und Timer im Dauerbetrieb halten.
4. **`package-lock.json` versionieren**, wenn reproduzierbare Builds wichtig
   werden.
5. **Lasttest** mit mehreren Gruppen, falls der Bot breiter eingesetzt wird.

Was ich bewusst **nicht** gemacht habe: keine Befehle auf Vorrat, keine
KI-Abhängigkeit für das FAQ (das würde Erfindungen riskieren), keine
Rechte-Abkürzung für den Owner, kein Eingriff in `auth_info/`.

---

## 4. Wenn die Iterationsgrenze wieder zuschlägt

Alles ist committet und gepusht. Der Branch heißt `feature/syrakbot-3.2`.
Nächster konkreter Einstiegspunkt ist Punkt 3 dieser Liste (Beobachtungsphase)
bzw. der echte Test aus Frage 10. Die letzte geänderte Datei in dieser Runde
war `UEBERGABE-3.2.md`; davor `CHANGELOG-3.2.md` und `README.md`.

Es wurden keine temporären Dateien hinterlassen. `tmp-*`-Reste wurden geprüft
und entfernt. `.env` und `auth_info/` sind unverändert und per `.gitignore`
geschützt.
