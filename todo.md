# SyrakBot 3.0 – Arbeitsplan

## 1. Analyse & Bestandsaufnahme
- [x] Repository und Branch `main` geprüft
- [x] Alle 11 bestehenden Befehle erfasst und dokumentiert
- [x] Fehlerbild in `index.js` (Monolith) notiert
- [x] Separaten Branch `feature/syrakbot-3.0` angelegt

## 2. Architektur & Module
- [x] `lib/` mit 19 Modulen angelegt (env, logger, http, message, helpers, format, math, wikipedia, permissions, rate-limit, store, ai, chat-mode, reminders, instance-lock, command-loader, connection-manager, greetings, handler)
- [x] `config.js` auf alle 3.0-Variablen erweitert, inkl. `stripDevice()` für JID-Vergleich
- [x] `index.js` auf Module umgestellt
- [x] Instanz-Lock (PID) gegen Doppelstart
- [x] Atomare JSON-Persistenz

## 3. Bestehende Befehle schützen
- [x] Alle 11 Befehle aus 2.0 erhalten (nichts gelöscht)
- [x] `help.js`, `info.js`, `weather.js`, `wiki.js` auf Module umgestellt
- [x] Keine Rechteverschärfung ohne dokumentierten Grund

## 4. Neue Befehle (21)
- [x] Allgemein: `menu`, `about`, `support`
- [x] Info: `uptime`, `status`, `server`
- [x] Chat: `chat`, `translate`, `summarize`, `write`
- [x] Gruppe: `groupinfo`, `admins`, `rules`, `welcome`, `goodbye`, `poll`
- [x] Tools: `calculate`, `define`, `remind`, `choose`
- [x] Intern: `reload`

## 5. Rechte- und Fehlerbehandlung
- [x] Rechte pro Befehl deklarativ (`ownerOnly`, `adminOnly`, `groupOnly`, `botAdminOnly`)
- [x] Zentrale Prüfung in `lib/permissions.js`
- [x] Gruppenbefehle funktionieren nicht in DMs
- [x] Zeitlimit pro Befehl, Fehler bricht Bot nicht ab
- [x] Aliase und hilfreiche Antwort bei unbekanntem Befehl

## 6. Owner-Erkennung
- [x] `getSender`, `getSenderCandidates`, `isOwner`, `OWNER_NUMBERS`, `key.fromMe`, `emitOwnEvents` geprüft
- [x] Eigene Nachrichten bewusst behandelt (keine Schleifen)
- [x] Gerätekennungen im JID-Vergleich berücksichtigt

## 7. Chat-Modus & KI
- [x] Optional, deutsch, kurze Antworten
- [x] Reagiert nur bei Ansprache (DM, Erwähnung, Antwort, Name)
- [x] Pro Chat ein-/ausschaltbar, Cooldown, Stundenlimit
- [x] Austauschbarer Anbieter (OpenAI, Ollama, custom)
- [x] API-Schlüssel nur über Umgebungsvariablen

## 8. Tests
- [x] `legacy-commands` (22)
- [x] `new-commands` (49)
- [x] `owner-detection` (16)
- [x] `permissions` (19)
- [x] `chat-mode` (22)
- [x] `error-handling` (14)
- [x] `reconnect` (20, Simulationen)
- [x] `own-messages` (9)
- [x] Gesamt: 171 Tests grün, Syntaxprüfung 55 Dateien ok

## 9. Dokumentation
- [x] `README.md` für 3.0 neu geschrieben
- [x] `.env.example` mit 54 Variablen
- [x] `DEPLOYMENT.md` (Ubuntu, PM2, Kosten)
- [x] `ABSCHLUSSBERICHT.md`
- [x] `ecosystem.config.js` geprüft

## 10. Git & Abschluss
- [x] Fortschritt in `feature/syrakbot-3.0` gesichert
- [x] Branch gepusht
- [x] PR vorbereitet (nicht gemerged)
- [x] Abschlussbericht erstellt
