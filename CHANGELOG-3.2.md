# Changelog – SyrakBot 3.2.0

Veröffentlicht: 17.12.2026
Vorgänger: 3.1.0 (`ce7cdd3`)

3.2 ist kein Feature-Update, sondern in erster Linie ein **Bugfix-Release**.
Der Grund, warum der Bot auf keine einzige Nachricht reagiert hat, war ein
einziger falscher Parameter in `index.js`. Alles andere in diesem Release
baut auf dieser Reparatur auf.

---

## 1. Der entscheidende Fix: der Bot verarbeitet wieder Nachrichten

### Symptom

Der Bot verband sich erfolgreich mit WhatsApp, blieb aber bei **jeder**
eingehenden Nachricht stumm – egal ob von Fremden, aus Gruppen oder vom
Owner selbst. Im Log war nichts Auffälliges zu sehen, weil der Fehler vor
jeder Protokollierung auftrat.

### Ursache

`index.js` reichte den Socket als erstes Argument weiter:

```js
// vorher – falsch
async function handleMessage(socket, msg) {
  return handler.handleMessage(socket, msg);
}

async function handleMessagesUpsert(socket, payload) {
  return handler.handleMessagesUpsert(socket, payload);
}
```

`lib/handler.js` erwartet an dieser Stelle aber **nur die Nachricht**:

```js
// lib/handler.js
async handleMessage(msg) {
  if (!msg?.key) return;   // ← msg war der Socket, msg.key also undefined
  ...
}
```

Der Handler bekam folglich den Socket als „Nachricht“, fand kein `msg.key`
und kehrte in der ersten Zeile zurück. Es wurde also nie ein Befehl
ausgeführt – auch nicht für andere Nutzer. Dass einzelne Befehle „gingen“,
lag an Testläufen gegen den Handler direkt, nicht an der echten Verdrahtung.

### Fix

```js
// nachher – richtig
async function handleMessage(_socket, msg) {
  return handler.handleMessage(msg);
}

async function handleMessagesUpsert(_socket, payload) {
  return handler.handleMessagesUpsert(payload);
}
```

Der Socket bleibt in der Signatur, weil Baileys ihn übergibt, wird aber nicht
mehr weitergereicht. Der Unterstrich macht sichtbar, dass er hier bewusst
ungenutzt bleibt.

### Absicherung

Neu: `test/wiring.test.js` (8 Tests). Der Test lädt **die echte `index.js`**
mit einem Fake-Socket, schickt eine Nachricht durch den von `index.js`
registrierten `messages.upsert`-Listener und prüft, dass eine Antwort
tatsächlich beim Socket ankommt. Ein Test, der nur den Handler aufruft, hätte
diesen Fehler nie gefunden – genau deshalb existiert diese Suite.

---

## 2. Owner kann seine eigenen Befehle nutzen

Damit die eigenen Nachrichten vom selben Handy aus verarbeitet werden, müssen
drei Schalter zusammenpassen. Alle drei sind in 3.2 geprüft, dokumentiert und
getestet:

| Schalter | Wirkung |
|---|---|
| `EMIT_OWN_EVENTS=true` | Baileys liefert die selbst gesendeten Nachrichten überhaupt erst als Event (`type: 'append'`). Ohne das sieht der Bot die eigene Nachricht nie. |
| `PROCESS_OWN_MESSAGES=true` | Der Handler filtert `fromMe`-Nachrichten nicht weg. |
| `OWNER_AUTO_SELF=true` | Das eigene Konto gilt automatisch als Owner – auch nach einem Re-Login mit neuer LID. |

Zusätzlich wird die LID des eigenen Kontos der eigenen Telefonnummer
zugeordnet, sobald sie über Gruppen-Metadaten sichtbar wird. Dadurch bleibt
die Owner-Erkennung stabil, wenn WhatsApp die LID neu vergibt.

**Schutz gegen Endlosschleifen:** Vom Bot selbst gesendete Nachrichten werden
über `ownSentIds` und `ownSentTexts` (beides mit TTL) erkannt und nicht erneut
verarbeitet. Der Bot antwortet also nicht auf seine eigene Antwort. Getestet in
`test/own-messages.test.js`.

**Wichtig:** Der Owner braucht keine zweite Nummer. Es genügt, dass die drei
Schalter in der `.env` stehen. Fehlt einer davon, ist das Verhalten bewusst
konservativ: Der Bot ignoriert eigene Nachrichten lieber, als in eine Schleife
zu laufen.

---

## 3. Begrüßung und Abschied funktionieren jetzt wirklich

`group-participants.update` wurde bisher nur benutzt, um den Gruppen-Cache zu
leeren. `!welcome` und `!goodbye` haben Einstellungen gespeichert, die nie
jemand ausgewertet hat.

Neu in `index.js`: `createGreetingSender()` wird an das Event gehängt und
verschickt die konfigurierte Nachricht bei `add` und `remove`. Platzhalter
werden ersetzt, Fehler beim Senden werden geloggt, aber nicht weitergeworfen –
ein kaputtes Gruppenereignis darf den Bot nicht aus dem Tritt bringen.

---

## 4. Neue Befehle (16)

Alle neuen Befehle haben Metadaten (`name`, `aliases`, `description`, `usage`,
`category`), Fehlerbehandlung und Tests. Sie erscheinen in `!help` und `!menu`,
sofern nicht `hidden`.

### Moderation

| Befehl | Rechte | Beschreibung |
|---|---|---|
| `!warn` | Admin | Verwarnung mit Grund; ab dem konfigurierten Limit wird das Mitglied entfernt |
| `!warns` | Admin | Alle Verwarnungen eines Mitglieds anzeigen |
| `!unwarn` | Admin | Einzelne Verwarnung oder alle (`all`) zurücknehmen |
| `!antilink` | Admin | Link-Erkennung pro Gruppe ein-/ausschalten, optional `delete` oder `warn` |
| `!del` | Admin | Nachricht per Quote oder ID löschen |

### Gruppen-Einstellungen

| Befehl | Rechte | Beschreibung |
|---|---|---|
| `!settings` | Admin | Übersicht und Änderung der Gruppenoptionen (Antilink, Begrüßung, Abschied, Warn-Limit) |

### Utility

| Befehl | Rechte | Beschreibung |
|---|---|---|
| `!hash` | alle | SHA-256/SHA-1/MD5 eines Textes |
| `!b64` | alle | Base64 kodieren und dekodieren |
| `!password` | alle | Passwortgenerator (Länge und Zeichensatz wählbar, `crypto.randomInt`) |
| `!timestamp` | alle | Unix-Zeitstempel in beide Richtungen umrechnen |

### Spaß

| Befehl | Rechte | Beschreibung |
|---|---|---|
| `!dice` | alle | Würfel mit konfigurierbaren Seiten |
| `!coinflip` | alle | Kopf oder Zahl |
| `!8ball` | alle | Antwort aus einer festen Liste |
| `!rps` | alle | Schere, Stein, Papier gegen den Bot |

### Wissen und Statistik

| Befehl | Rechte | Beschreibung |
|---|---|---|
| `!faq` | alle | Kuratiertes FAQ (Themenliste + Stichwortsuche), **ohne KI** |
| `!stats` | Owner | Nachrichten, Befehle, Fehler, Top-Befehle, Laufzeit |

`!faq` ist bewusst kein Sprachmodell: Es antwortet nur aus einer gepflegten
Liste in `lib/faq.js`. Bei unbekannten Fragen sagt es das ehrlich und
verweist auf `!faq` ohne Argument, statt etwas zu erfinden.

---

## 5. Weitere Fehlerbehebungen

### Verwarnungen ließen sich nicht zurücknehmen

`store.updateChat()` führt intern ein **tiefes Merge** aus. Ein
`delete warnings[userId]` auf dem Patch-Objekt hatte deshalb keine Wirkung –
der alte Eintrag blieb einfach stehen. `!unwarn` meldete Erfolg, ohne etwas zu
ändern; zwei Tests deckten das auf (`2 !== 0`).

Behoben in `lib/moderation.js`, indem der Eintrag explizit überschrieben wird:

```js
warnings[userId] = { count: 0, entries: [] };
store.updateChat(chatId, { warnings });
```

Gleiches Muster in `clearWarnings()`.

### Erinnerungen haben niemanden markiert

`lib/reminders.js` schickte den Text mit `@nummer`, aber ohne `mentions`-Feld.
WhatsApp zeigt dann nur den nackten Text an, statt die Person zu markieren.
Jetzt wird `{ mentions: [userId] }` mitgegeben, sofern eine Zuordnung bekannt
ist.

### Sinnloser Timeout-Ternär

In `lib/handler.js` wurde die Laufzeitgrenze über einen Ternär aus
`cooldownMs` abgeleitet. Das war ein Rest aus einer früheren Version –
`cooldownMs` beschreibt die Wartezeit zwischen zwei Aufrufen, nicht die
Laufzeit. Jetzt gilt einheitlich `config.commandTimeoutMs`.

### Datenschutz im Fehler-Log

Im `catch`-Block von `executeCommand` wurde die Chat-ID geloggt. In DMs ist
das die Telefonnummer des Nutzers. Jetzt wird bei DMs nur `'DM'` geschrieben,
die echte ID erscheint ausschließlich bei Gruppen.

### Sicherheitslücke in `sharp`

`npm audit` meldete eine hohe Schwachstelle in der `sharp`-Kette
(libvips/libheif/librsvg). `sharp` wurde von `^0.33.5` auf `^0.35.6`
angehoben. `npm audit` meldet jetzt **0 Schwachstellen**; die
WebP-Konvertierung für `!sticker` wurde danach nachgeprüft.

---

## 6. Verbesserungen an der Infrastruktur

### Statistik

`lib/handler.js` zählt jetzt Nachrichten, Befehle, Fehler und Befehle pro Name
in `data/state.json`. Geschrieben wird gedrosselt (`flushStats`), zusätzlich
alle 60 Sekunden über einen Timer in `index.js`, damit ein harter Absturz
höchstens eine Minute Statistik kostet.

### Antilink

Die Durchsetzung hängt jetzt im Handler, direkt nach `recordMessage()`. Je
nach Gruppen-Einstellung wird die Nachricht gelöscht, eine Verwarnung
ausgesprochen oder nur reagiert. Die Erkennung liegt in
`lib/moderation.js#containsLink` und ist absichtlich konservativ, damit
normale Erwähnungen und Domain-Namen ohne Punkt nicht als Link gelten.

### PM2-Konfiguration

`ecosystem.config.js` wurde für den Dauerbetrieb überarbeitet:

- `instances: 1`, `exec_mode: 'fork'` – mehrere Instanzen würden sich mit der
  WhatsApp-Session in die Quere kommen
- `max_memory_restart: '600M'` zusammen mit `--max-old-space-size=512`
- `min_uptime: '20s'`, `max_restarts: 100`, `restart_delay: 5000`,
  `exp_backoff_restart_delay: 2000`
- `kill_timeout: 15000`, damit `shutdown_with_message` greift und die Session
  sauber geschlossen wird
- `log_date_format` und `TZ=Europe/Berlin` für lesbare Logs

---

## 7. Dokumentation

- `README.md`: neuer Abschnitt „Was ist neu in 3.2“ inklusive Erklärung des
  eigentlichen Fehlers, Befehlstabellen für alle 16 neuen Befehle,
  Projektstruktur an die Realität angepasst (23 `lib/`-Module, 48 Befehle,
  14 Test-Suites, 300 Tests)
- `DEPLOYMENT.md`: neuer Abschnitt **„Kostenlos betreiben – was im Dezember
  2026 wirklich geht“** mit Vergleich von Oracle Always Free, Google Cloud
  e2-micro, AWS Free Tier, Mini-PC/Raspberry Pi, altem Android mit Termux –
  und einer Liste dessen, was **nicht** funktioniert (Render Free, Koyeb,
  Railway, Fly.io, Heroku, Serverless), inklusive Begründung
- `CHANGELOG-3.2.md`: diese Datei
- `UEBERGABE-3.2.md`: Übergabebericht mit offenen Punkten

---

## 8. Testübersicht

| Suite | Tests | Neu in 3.2 |
|---|---|---|
| `legacy-commands.test.js` | 22 | – |
| `new-commands.test.js` | 49 | – |
| `new-commands-3.2.test.js` | 75 | ✅ |
| `wiring.test.js` | 8 | ✅ |
| `owner-detection.test.js` | 17 | – |
| `owner-config.test.js` | 16 | – |
| `commands-registry.test.js` | 8 | angepasst (48 Befehle) |
| `permissions.test.js` | 19 | – |
| `chat-mode.test.js` | 22 | – |
| `error-handling.test.js` | 14 | – |
| `reconnect.test.js` | 26 | – |
| `own-messages.test.js` | 13 | – |
| `qr.test.js` | 5 | – |
| `session.test.js` | 6 | – |
| **Gesamt** | **300** | **+83** |

```
$ npm test
# tests 300
# pass 300
# fail 0

$ npm run check
✅ Syntaxprüfung: 77 Dateien in Ordnung.

$ npm run commands
Gesamt: 48 Befehle

$ npm audit
found 0 vulnerabilities
```

**Was die Tests nicht beweisen:** Sie laufen gegen einen Fake-Socket. Sie
zeigen, dass Logik, Rechte, Nachrichtenaufbau und Verdrahtung stimmen – nicht,
dass eine echte WhatsApp-Verbindung stabil läuft. Den echten Nachweis liefert
nur ein Start mit `npm start` und `!ping` vom eigenen Handy.

---

## 9. Geänderte und neue Dateien

**Geändert**

```
DEPLOYMENT.md
README.md
config.js                 # version 3.2.0
ecosystem.config.js       # PM2 für Dauerbetrieb
index.js                  # Root-Cause-Fix, Greeting-Sender, Stats-Timer
lib/greetings.js
lib/handler.js            # Stats, Antilink, Logging, Timeout
lib/reminders.js          # mentions
package.json              # 3.2.0, sharp ^0.35.6
package-lock.json
commands/help.js
commands/menu.js
test/commands-registry.test.js
```

**Neu**

```
commands/8ball.js         commands/antilink.js      commands/b64.js
commands/coinflip.js      commands/del.js           commands/dice.js
commands/faq.js           commands/hash.js          commands/password.js
commands/rps.js           commands/settings.js      commands/stats.js
commands/timestamp.js     commands/unwarn.js        commands/warn.js
commands/warns.js
lib/faq.js
lib/moderation.js
test/new-commands-3.2.test.js
test/wiring.test.js
CHANGELOG-3.2.md
UEBERGABE-3.2.md
```

---

## 10. Upgrade von 3.1 auf 3.2

```bash
cd ~/syrak-bot
git pull
npm install          # wegen sharp-Upgrade nötig
npm run check
npm test
npm start
```

Die `.env` muss **nicht** geändert werden. Für eigene Befehle vom selben Handy
sollten aber diese drei Zeilen vorhanden sein:

```env
EMIT_OWN_EVENTS=true
PROCESS_OWN_MESSAGES=true
OWNER_AUTO_SELF=true
```

`data/state.json` ist abwärtskompatibel. Neue Felder (Statistik, Antilink,
Warn-Limit) werden beim ersten Zugriff ergänzt, alte bleiben erhalten.
`auth_info/` bleibt unberührt – es ist keine neue Verknüpfung nötig.
