# SyrakBot 3.2 – Arbeitsplan (Übernahme durch neuen Agenten)

## 0. Bestandsaufnahme (erledigt)
- [x] Repository geklont, Branch `main` (Commit ce7cdd3), Git-Status sauber
- [x] 32 Befehle / 110 Registry-Einträge bestätigt
- [x] 217 Tests laufen grün (`npm test`)
- [x] Angefangene Arbeiten geprüft: `dice.js`, `hash`, `b64`, `password`, `timestamp`, FAQ existieren **nicht**
- [x] Baileys 7.2.3 Quellcode zu `fromMe` / `emitOwnEvents` analysiert

## 1. Kritischer Fehler: Nachrichten werden nie verarbeitet (erledigt)
- [x] `index.js`: `handler.handleMessage(socket, msg)` → falsches Argument
- [x] `index.js`: `handler.handleMessagesUpsert(socket, payload)` → falsches Argument
- [x] Regressionstest, der die Verdrahtung aus `index.js` prüft (`test/wiring.test.js`)

## 2. Owner-eigene Nachrichten (erledigt)
- [x] Eigenes Nachrichtenverhalten end-to-end simulieren (DM + Gruppe, fromMe)
- [x] LID/PN-Zuordnung und `OWNER_AUTO_SELF` verifizieren
- [x] Anti-Schleifen-Schutz verifizieren (eigene Bot-Antwort löst keinen Befehl aus)
- [x] Diagnose-Logging für übersprungene eigene Nachrichten

## 3. Begrüßung/Abschied tatsächlich senden (erledigt)
- [x] `group-participants.update` in `index.js` auswerten
- [x] `lib/greetings.js`: Sender für join/leave ergänzen
- [x] Tests

## 4. Utility-Befehle fertigstellen (erledigt)
- [x] `hash`, `b64`, `password`, `timestamp`

## 5. Entertainment (erledigt)
- [x] `dice`, `coinflip`, `8ball`, `rps`

## 6. FAQ- und Wissenssystem (erledigt)
- [x] `lib/faq.js` (kuratierte Themen, Keyword-Matching, keine Erfindungen)
- [x] `!faq` (list/thema/suche)
- [x] Unbekannte Frage → Themenvorschlag statt Halluzination

## 7. Gruppenverwaltung / Moderation (erledigt)
- [x] `settings` (pro Gruppe), `antilink`, `warn`/`warns`/`unwarn`, `del`
- [x] Handler-Hooks für Antilink + Warnungen
- [x] Bugfix: `delete` im `updateChat`-Patch wirkte nicht (mergeDeep) → Warnungen werden auf 0 gesetzt

## 8. Info / Statistik (erledigt)
- [x] `stats` (Befehlszähler, Nachrichten, Gruppen)

## 9. Tests & Prüfung (erledigt)
- [x] Neue Tests für alle neuen Befehle (`test/new-commands-3.2.test.js`)
- [x] `npm test` → 300/300 grün
- [x] `npm run check` → 77 Dateien OK
- [x] `npm run commands` → 48 Befehle

## 10. Stabilität & Sicherheit
- [x] Handler/Connection/Store/Timer-Review, Fixes
      (connection-manager: Backoff+Jitter, 401/500/440/515, ein Reconnect-Timer;
       index.js: Socket-Listener vor Neustart abräumen, Start-Guard, Timer mit
       `unref`, Shutdown-Reihenfolge; store.js: atomares Schreiben + Quarantäne
       für kaputte Dateien; logger.js: Redaction; reminders.js: MAX_TIMEOUT-
       Stückelung; handler.js: DM-Telefonnummer nicht mehr im Fehler-Log)
- [x] Keine Secrets, keine echten Nummern, `.env`/`auth_info` ignoriert
      (`.gitignore` geprüft, `git status` enthält keine Session-/Env-Dateien)

## 11. 24/7-Betrieb
- [x] `ecosystem.config.js` härten, DEPLOYMENT.md + kostenlose Hosting-Optionen
      (fork/1 Instanz, 600M-Restart, `--max-old-space-size=512`, Backoff,
       kill_timeout 15s; DEPLOYMENT.md Abschnitt 10b mit Oracle/GCP/AWS/Pi/Termux
       und expliziter Liste der untauglichen Anbieter)

## 12. Abschluss
- [x] Version 3.2.0, CHANGELOG, README, Übergabebericht
      (config.js + package.json = 3.2.0, CHANGELOG-3.2.md, UEBERGABE-3.2.md,
       README-Struktur auf 23 lib-Module / 48 Befehle / 14 Suiten / 300 Tests)
- [x] Branch pushen, PR erstellen, Bericht liefern
      (Branch `feature/syrakbot-3.2`)

## Verifikation (letzter Lauf)
- `npm test` → 300 Tests, 300 pass, 0 fail
- `npm run check` → 77 Dateien in Ordnung
- `npm run commands` → 48 Befehle (47 sichtbar, 1 versteckt)
- `npm audit` → 0 vulnerabilities
