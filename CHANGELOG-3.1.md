# SyrakBot 3.1 – Änderungsprotokoll

**Version:** 3.0.0 → **3.1.0**
**Basis:** `main` (Commit-Stand der 3.0-Übergabe)
**Art der Änderung:** Fehlerbehebungen + Härtung, keine Neuentwicklung.
Kein Befehl wurde entfernt, keine bestehende Funktion umgeschrieben, keine
Session-Daten angefasst.

---

## 1. Zusammenfassung

| Problem aus der Übergabe | Status | Ursache | Behoben in |
|---|---|---|---|
| „Keine Owner konfiguriert (OWNER_NUMBERS / OWNER_JIDS)“ | **behoben** | 3 verkettete Defekte (siehe §2) | `config.js`, `lib/handler.js`, `lib/message.js`, `lib/helpers.js`, `index.js` |
| „31 Befehle statt 32“ | **behoben** | `sharp` fehlte → `commands/sticker.js` warf beim Laden | `commands/sticker.js` |
| Alias `kontakt` wurde übersprungen | **behoben** | Namenskollision `owner` ↔ `support` | `commands/owner.js`, `commands/support.js` |
| `!kick`/`!promote`/`!demote`/`!sticker` warfen zur Laufzeit | **behoben** | `ctx.helpers` exportierte die Message-Helfer nicht | `lib/helpers.js` |
| KI-Chatmodus | **geprüft, unverändert korrekt** | – | (nur Tests) |
| 24/7-Betrieb | **dokumentiert, nicht behauptet** | Bot läuft im WhatsApp-Konto des Owners | `DEPLOYMENT.md` §3.3b |

**Teststand:** `npm test` → **200 Tests, 200 bestanden, 0 fehlgeschlagen**
(vorher 171 in 8 Suiten, jetzt 200 in 10 Suiten).
`npm run check` → 57 Dateien syntaktisch in Ordnung.
`npm run commands` → **32 Befehle**.

---

## 2. Root Cause des Owner-Fehlers

Der Fehler war **nicht** ein einzelner Bug, sondern das Zusammenspiel von drei
Defekten. Jeder allein hätte gereicht, um die Owner-Erkennung scheitern zu lassen.

### 2.1 Fehlende Normalisierung der Telefonnummer

`config.js` las `OWNER_NUMBERS` und verglich die Rohdigits. Geschrieben wurde
`+49 151 12345678` oder `0151 12345678`, verglichen wurde gegen die JID
`4915112345678@s.whatsapp.net`. `+`, Leerzeichen, führende `0` und Bindestriche
führten dazu, dass **nie** ein Vergleich wahr wurde – unabhängig davon, wie
korrekt die Nummer in der `.env` stand.

### 2.2 Das eigene Konto war ausdrücklich *kein* Owner

Der Bot läuft im WhatsApp-Konto des Owners (verknüpftes Gerät). Genau dieses
Konto war aber per Default ausgeschlossen: `PROCESS_OWN_MESSAGES=false`,
`EMIT_OWN_EVENTS=false`, und ein Test sicherte sogar explizit zu, dass
`isOwnerJid(BOT_JID) === false` gilt. Der Owner konnte den Bot also von seinem
eigenen Handy aus **prinzipiell** nicht befehligen – die Meldung „Owner-Befehle
bleiben gesperrt“ war die logische Folge.

### 2.3 In Gruppen liefert WhatsApp LIDs, keine Telefonnummern

In Gruppen ist der Absender häufig eine `…@lid`-Kennung. `getSenderCandidates()`
lieferte nur einen Teil der JID-Varianten (`participant`, `participantAlt`,
`remoteJid`, `remoteJidAlt`), und es gab keine Anreicherung aus den
Gruppen-Metadaten. Eine als Telefonnummer konfigurierte Owner-Nummer konnte so
nie gegen die LID des Absenders aufgelöst werden.

### 2.4 Zusatzdefekt: `OWNER_JIDS` existierte nur in der Fehlermeldung

Die Meldung verwies auf `OWNER_JIDS`, die Variable wurde aber nirgends
ausgewertet. Wer sie setzte, wurde ignoriert.

---

## 3. Änderungen pro Datei

### 3.1 `config.js` (+224 / −…)

- **Neu:** `ownerJids` (aus `OWNER_JIDS`), `defaultCountryCode` (aus
  `DEFAULT_COUNTRY_CODE`, Standard `49`), `ownerAutoSelf` (aus
  `OWNER_AUTO_SELF`, Standard `true`).
- **Geänderte Defaults:** `processOwnMessages` → `true`, `emitOwnEvents` → `true`.
- **Neu:** `normalizePhone(value)` – entfernt `+`, Leerzeichen, `-`, `/`, `(`,
  `)`, Punkte; wandelt führende `00` und führende `0` in die internationale Form
  um; validiert `8–15` Ziffern.
- **Neu:** `isPhoneJid(jid)`, `isLidJid(jid)`, `sameJid(a, b)` (vergleicht unter
  Ignorieren von Gerätekennungen wie `:12@s.whatsapp.net`).
- **Neu:** `registerSelfJids()`, `getSelfJids()`, `setSelfJids()` – das Bot-Konto
  wird zur Laufzeit aus den Credentials registriert, nicht hart codiert.
- **Umgeschrieben:** `isOwnerJid(jid)` prüft in dieser Reihenfolge:
  1. eigenes Konto, wenn `OWNER_AUTO_SELF=true`,
  2. `OWNER_JIDS` über `sameJid`,
  3. `OWNER_NUMBERS` – **nur** wenn der Kandidat eine Telefon-JID ist (eine LID
     wird nie als Telefonnummer interpretiert),
  4. `OWNER_LIDS` über `sameJid`.
- **Neu:** Normalisierungsschritt `config.ownerNumbers = config.ownerNumbers.map(normalizePhone).filter(Boolean)`.
- **Export erweitert:** `stripDevice`, `normalizePhone`, `sameJid`, `isPhoneJid`,
  `isLidJid`, `registerSelfJids`, `getSelfJids`, `setSelfJids`.
- `version` → `'3.1.0'`.

### 3.2 `lib/message.js`

`getSenderCandidates()` berücksichtigt zusätzlich `key.participantPn`,
`key.participantLid`, `key.senderPn`, `key.senderLid`. Damit sind alle
JID-Varianten abgedeckt, die Baileys je nach Chat-Typ liefert.

### 3.3 `lib/helpers.js`

- **Neu:** `expandSenderCandidates(candidates, metadata)` – reichert die
  Kandidaten aus den Gruppen-Metadaten an (`id`, `lid`, `phoneNumber`, `jid`).
  Damit wird eine LID über die Teilnehmerliste zur konfigurierten
  Telefonnummer aufgelöst.
- **Bugfix:** Die Message-Helfer (`unwrapMessage`, `getMessageType`,
  `extractText`, `getContextInfo`, `getQuotedMessage`, `getMentionedJids`,
  `getQuotedSender`, `getSender`, `getSenderCandidates`, `isFromMe`) werden jetzt
  über `module.exports` re-exportiert. Vorher fehlten sie in `ctx.helpers`, was
  in `!kick`, `!promote`, `!demote` und `!sticker` zu `TypeError` führte.

### 3.4 `lib/handler.js`

- **Neu:** `ownSentTexts`-Map, `rememberOwnText()`, `isOwnTextEcho()`
  (TTL 30 min, max. 500 Einträge) – zweite Schutzschicht gegen Endlosschleifen.
- `sendContent()` merkt sich den gesendeten Text.
- `handleMessage()`:
  - `if (key.fromMe && !config.processOwnMessages) return;`
  - `if (key.fromMe && isOwnSentId(key.id)) return;`
  - nach der Textextraktion: `if (key.fromMe && isOwnTextEcho(chatId, text)) return;`
- **Absenderauflösung:** bei `key.fromMe` werden die Bot-JIDs in die Kandidaten
  gemischt; `needsMetadata` schließt jetzt auch `command.ownerOnly` ein; nach dem
  Laden der Metadaten läuft `expandSenderCandidates()`; danach
  `senderIsOwner`, `resolveGroupRole`, `resolveBotAdmin`.
- `cleanup()` leert auch `ownSentTexts`.
- **Anti-Loop:** Eine Bot-Antwort kann nie eine neue Bot-Antwort auslösen –
  weder über die Message-ID noch über den Textabgleich.

### 3.5 `index.js`

- `resolveBotJids()` liest zusätzlich `creds.me?.lid`.
- `refreshBotIdentity()` ruft `config.registerSelfJids(jids)` auf und loggt nur
  `{ count }` – **keine JIDs, keine Nummern im Log**.
- `start()` registriert die Self-JIDs direkt nach `useMultiFileAuthState`.
- Die Warnung „Keine Owner konfiguriert“ erscheint nur noch, wenn
  `OWNER_AUTO_SELF=false` ist. Bei `OWNER_AUTO_SELF=true` kommt eine
  Info-Zeile, dass das eigene Konto als Owner gilt.

### 3.6 `commands/sticker.js`

- `require('sharp')` durch lazy `loadSharp()` mit Modul- und Fehler-Cache ersetzt.
- `imageToWebp()` ruft `loadSharp()` auf.
- Im `execute()`-Pfad wird `sharp` vorab geprüft; fehlt es, antwortet der Befehl
  mit Installationshinweis (`npm install sharp` / `npm rebuild sharp`) statt zu
  werfen.
- **Ergebnis:** Das Modul lädt immer → 32 Befehle statt 31.

### 3.7 `commands/owner.js` / `commands/support.js`

- `owner`: Aliase `creator`, `besitzer`, `inhaber`, `ownerinfo`
  (`kontakt`/`contact` abgegeben).
- `support`: Aliase `hilfe2`, `kontakt`, `contact`, `kontakte`.
- **Grund:** `commands/` wird alphabetisch geladen, `owner.js` kam vor
  `support.js` und belegte `kontakt`; `support` wurde dadurch mit einer Warnung
  übersprungen. `kontakt` gehört inhaltlich zu `support`.
- Die Leer-Meldung von `!owner` nennt jetzt `npm run setup:owner -- +49…` und
  `OWNER_AUTO_SELF`.

### 3.8 `scripts/setup-owner.js` (neu)

CLI zum sicheren Setzen der Owner-Nummer:

```bash
npm run setup:owner -- +4915112345678
```

- nutzt `config.normalizePhone`, validiert `/^\d{8,15}$/`,
- schreibt/aktualisiert `OWNER_NUMBERS`, `PROCESS_OWN_MESSAGES=true`,
  `EMIT_OWN_EVENTS=true`, `OWNER_AUTO_SELF=true` in `.env`
  (Startvorlage: `.env.example`, falls `.env` fehlt),
- setzt `chmod 600`,
- gibt die Nummer nur maskiert aus (`4916*****904`).
- Exportiert `upsertKey`, `mask` (für Tests).

### 3.9 `package.json`

- `version` → `3.1.0`
- Skripte: `"setup:owner": "node scripts/setup-owner.js"`,
  `"commands": "node scripts/dump-commands.js"`

### 3.10 `.env.example`

Owner-Abschnitt neu strukturiert: `OWNER_NUMBERS`, `OWNER_JIDS`, `OWNER_LIDS`,
`OWNER_AUTO_SELF=true`, `DEFAULT_COUNTRY_CODE=49`; `PROCESS_OWN_MESSAGES=true`,
`EMIT_OWN_EVENTS=true` – jeweils mit Erklärung.

### 3.11 Tests

| Datei | Änderung |
|---|---|
| `test/owner-config.test.js` | **neu**, 16 Tests: Normalisierung, `isOwnerJid`-Varianten, `OWNER_JIDS` (Telefon + LID), LID wird nicht als Telefonnummer missdeutet, `OWNER_AUTO_SELF` an/aus, LID↔Telefon über Gruppen-Metadaten, `fromMe` als Owner in der Gruppe, `.env`-Persistenz über einen frischen `node`-Prozess, `upsertKey`, Scan auf hart codierte Owner-Nummer |
| `test/commands-registry.test.js` | **neu**, 8 Tests: alle Dateien laden, exakt 32 Befehle, keine Alias-Konflikte, `kontakt`→`support`, `besitzer`→`owner`, alle 11 Legacy-Befehle vorhanden, vollständige Metadaten, eindeutige Namen, Smoke-Test jedes Befehls |
| `test/own-messages.test.js` | neu geschrieben, 13 Tests: Defaults `true`, eigene Nachricht wird verarbeitet (DM + Gruppe), `false` blockiert, ID-Dedupe, `isOwnSentId`, `isOwnTextEcho`, Echo-Schutz bei unbekannter ID, keine Selbst-Antwort-Schleife, eigene Nachricht zählt als Owner ohne `OWNER_NUMBERS` |
| `test/owner-detection.test.js` | Test „Bot-Nummer ist kein Owner“ ersetzt durch „Bot-Nummer ist automatisch Owner (`OWNER_AUTO_SELF`)“ + Gegenprobe mit `ownerAutoSelf: false` |
| `test/helpers/harness.js` | registriert das Bot-Konto als Owner (`config.setSelfJids([BOT_JID])`) und stellt es im `cleanup()` wieder her |
| `test/legacy-commands.test.js`, `test/new-commands.test.js` | Versions-Assertions vergleichen jetzt gegen `config.version` statt hart gegen `3.0.0` |

### 3.12 Dokumentation

- `README.md`: 3.1-Hinweis im Kopf, Owner-Tabelle erweitert, Abschnitt
  „Owner-Erkennung (wichtig!)“ mit Normalisierungstabelle und
  `npm run setup:owner`, Alias-Zeilen korrigiert, Testtabelle auf 10 Suiten /
  200 Tests, `npm run check` auf 57 Dateien.
- `DEPLOYMENT.md`: Konfiguration über `npm run setup:owner`; **neuer Abschnitt
  3.3b** „Dasselbe WhatsApp-Konto auf dem Server betreiben (Multi-Device)“ –
  nur **eine** Instanz pro Session (sonst Disconnect 440), lokal zuerst stoppen,
  `rsync auth_info/`, `chmod -R 700`, oder QR als zusätzliches verknüpftes
  Gerät scannen, dann `pm2 start && pm2 save`; ehrlicher Hinweis, dass 24/7 erst
  mit `pm2 startup` auf einem VPS wirklich dauerhaft ist.
- `ABSCHLUSSBERICHT.md`: bleibt als historischer 3.0-Bericht unverändert.
- `CHANGELOG-3.1.md`: dieses Dokument.

---

## 4. Sicherheit

- Die echte Nummer des Owners steht **ausschließlich** in `.env`
  (in `.gitignore`, `chmod 600`) – nicht im Code, nicht in Tests, nicht in der
  Doku. Ein Test (`owner-config.test.js`) prüft aktiv, dass `config.js` keine
  hart codierte Owner-Nummer enthält.
- Logs enthalten nur Anzahlen (`{ count }`), keine JIDs und keine Nummern.
- `auth_info/` und `data/` bleiben unangetastet und ungetrackt.
- Alle Telefonnummern in Code, Tests und Dokumentation sind **fiktive
  Beispielnummern** (`+49 151 12345678`). Die echte Owner-Nummer steht
  ausschliesslich in der lokalen `.env`.

---

## 5. Was nachweislich funktioniert – und was nicht

**Nachgewiesen (automatisiert, gegen den echten Handler mit Fake-Socket):**
Owner-Erkennung in allen Varianten, Rechte-System, alle 32 Befehle laden und
reagieren, Alias-Auflösung, KI-Chatmodus-Triggerregeln und -Ausfälle,
Fehlerbehandlung, Reconnect-Logik (simuliert), Anti-Loop-Schutz.

**Nicht nachgewiesen:** eine echte WhatsApp-Verbindung mit echtem Telefon, und
ein echter 24/7-Dauerbetrieb auf einem Server. Beides ist nur manuell bzw. auf
einem VPS prüfbar; die Checkliste steht in `DEPLOYMENT.md`.

---

## 6. Nachtrag: Verbindungs- und QR-Reparatur (3.1.0, zweite Runde)

### 6.1 Der eigentliche Grund für „bleibt bei Socket erstellt stehen“

`index.js` übergab dem Connection-Manager einen **leeren** `onQr`-Callback:

```js
onQr: () => {
  /* QR wird im Manager selbst ausgegeben */
},
```

Der Kommentar war falsch. Der Manager gab den QR-Code nur aus, wenn **kein**
`onQr` gesetzt war:

```js
if (onQr) onQr(qr);
else logger.warn('QR-Code erhalten – bitte im Terminal scannen.');
```

Weil eine (leere) Funktion übergeben wurde, war der `else`-Zweig toter Code.
Baileys lieferte den QR-Code, der Bot verwarf ihn stillschweigend und blieb bei
„Socket erstellt – warte auf Verbindung/QR-Code …“ stehen.

Erschwerend: `qrcode-terminal` war als Dependency deklariert, wurde aber
nirgends importiert – es gab also überhaupt keinen Code, der einen QR-Code
hätte zeichnen können.

**Behoben durch:**
- neues Modul `lib/qr.js` (`renderQr`, `isAvailable`, `getLoadError`),
- `index.js` ruft `renderQr(qr)` jetzt wirklich auf,
- der Manager hat einen **Fallback**: ohne `onQr` (oder wenn `onQr` wirft)
  zeichnet er selbst. Zwei unabhängige Schichten, damit das nie wieder
  stumm fehlschlägt.

### 6.2 Weitere Verbindungsfehler

| Fehler | Auswirkung | Fix |
|---|---|---|
| `start()` schloss den alten Socket nicht | Mehrere Sockets, doppelte Listener, drohendes `440` | Listener werden entfernt, `sock.end()` aufgerufen, `sock = null` |
| `if (shuttingDown \|\| starting) return;` | Ein Reconnect, der während eines laufenden Starts eintraf, ging **verloren** → Bot blieb dauerhaft offline | `startQueued`-Flag; nach dem Start wird der vorgemerkte Start ausgeführt |
| `badSession` (500) wurde wie ein unbekannter Fehler behandelt | Beschädigte Session blieb liegen → Endlos-Reconnect | Eigener Zweig: archivieren, dann neu verbinden |
| `clearSession()` löschte `auth_info/` mit `rm -rf` | Session unwiederbringlich weg | `lib/session.js`: Ordner wird nach `auth_info.invalid-<Zeitstempel>` **umbenannt** |
| Kein Erfolgs-Log bei `connection: open` | Verbindungsaufbau nicht erkennbar | `✅ WhatsApp-Verbindung hergestellt – Bot ist online.` |
| Callbacks konnten den Manager abbrechen | Eine Exception in `onOpen`/`onQr`/`onClose` riss den Handler mit | Alle Callbacks in `try/catch` |
| QR-Ausgabe ohne Kontext | Unklar, was zu tun ist | Log nennt Zähler und Menüpfad in WhatsApp |

### 6.3 Die 31-vs-32-Frage

**Es fehlt kein Befehl.** Nachgezählt mit dem echten Loader:

```text
Registry-Einträge (inkl. Aliase): 110
Befehle gesamt:                   32
davon versteckt:                  1   (!reload)
sichtbar (Startanzeige):          31
```

`!reload` hat `hidden: true`, ist also ein Wartungsbefehl für den Owner und wird
bewusst nicht in `!menu` und nicht in der Startanzeige gezählt. Die alte Zeile
„… startet – 31 Befehle“ war nur irreführend. Sie lautet jetzt:

```text
SyrakBot 3.1.0 startet – 32 Befehle (31 sichtbar, 1 versteckt),
110 Registry-Einträge inkl. Aliase, Präfix "!", Chat-Modus: dm
```

### 6.4 Neue und geänderte Tests

| Datei | Änderung |
|---|---|
| `test/qr.test.js` | **neu**, 5 Tests: Rendering, leere/kaputte Eingaben, kaputter Ziel-Stream, Mehrfachaufruf |
| `test/session.test.js` | **neu**, 6 Tests: Umbenennen statt Löschen, Inhalt bleibt erhalten, fehlender Ordner, Namenskollision |
| `test/reconnect.test.js` | 20 → 26 Tests: QR-Fallback ohne `onQr`, Vorrang von `onQr`, fehlerhaftes `onQr`, `qrCount`, `badSession`, Exception in `onOpen`. Drei bestehende Tests nutzten `500` als „unbekannten Fehler“ – `500` ist aber `badSession`; sie verwenden jetzt `999` |

### 6.5 Nachgewiesen mit echter Verbindung

Der Start wurde gegen die echten WhatsApp-Server ausgeführt (temporärer
Session-Ordner, keine fremde Session angefasst):

```text
SyrakBot 3.1.0 startet – 32 Befehle (31 sichtbar, 1 versteckt), 110 Registry-Einträge …
Socket erstellt – warte auf Verbindung/QR-Code …
Verbinde mit WhatsApp …
QR-Code erhalten (#1) – bitte mit WhatsApp scannen: Einstellungen → Verknüpfte Geräte → Gerät verknüpfen.
<31 Zeilen ASCII-QR, 536 Blockzeichen>
```

Der QR-Code wird also tatsächlich gezeichnet. Ein **Login** wurde nicht
durchgeführt – dafür müsste ein echtes Telefon scannen. Diese Prüfung bleibt
offen und wird hier nicht als bestanden behauptet.

### 6.6 Teststand nach dieser Runde

- `npm test` → **217 Tests, 217 bestanden, 0 fehlgeschlagen** (12 Suiten)
- `npm run check` → 59 Dateien syntaktisch in Ordnung
- `npm run commands` → 32 Befehle
