# SyrakBot 4.0 – Arbeitsplan (Control Center & AI Core)

## 0. Bestandsaufnahme (erledigt)
- [x] Repository geklont, Branch `main` (Commit 956bf56), Struktur geprüft
- [x] `README.md`, `todo.md` (3.2), `CHANGELOG-3.3.md` gelesen
- [x] 56 Befehlsdateien, 28 lib-Module, 17 Testdateien erfasst
- [x] Baseline: `npm test` → 339 Tests grün
- [x] Bestehende Architektur (index.js → handler → commands, Store, AI, Chat-Modus) analysiert

## 1. Architektur & Konfiguration
- [x] `config.js`: Version 4.0.0, Dashboard-Konfiguration, Owner-Profil-Datei, AI-Transkription
- [x] `package.json`: Version 4.0.0
- [x] `.env.example` um Dashboard-/AI-/Owner-Profil-Variablen erweitern
- [x] `.gitignore`: lokale Owner-Profil-Datei ignorieren

## 2. Telemetrie (lib/telemetry.js)
- [x] Verbindungsstatus, Aktivitäten, Fehlerprotokoll, aktive Gruppen, Verlaufsproben
- [x] Datenschutz: keine Nachrichteninhalte, keine DM-Nummern, Sanitizing
- [x] Subscribe/Emit für Live-Updates

## 3. AI Core (lib/ai.js + lib/voice.js)
- [x] `getSettings()` (ohne Secrets), `isTranscriptionConfigured()`, `transcribe()`
- [x] Sprachnachrichten: Download + Transkription + ehrliche Fehlermeldung
- [x] Handler: Sprachnachrichten im Chat-Modus analysieren, Kontext nutzen
- [x] Neuer Befehl `!ai` (Status / Frage / Einstellungen)

## 4. Owner-Profil (lib/owner-profile.js + commands/owner.js)
- [x] Konfigurationsdatei `config/owner.json` (Beispiel `config/owner.example.json`)
- [x] Alle Felder: Name, Rolle, Über mich, Interessen, Kenntnisse, Projekte, aktuelle Arbeit, Vision, Kontakt (nur explizit)
- [x] `!owner`: Profil + bestehende Kontaktkarte, keine erfundenen Daten, keine Auto-Telefonnummern
- [x] Bestehende Owner-Rechte unverändert

## 5. Control Center (lib/dashboard/server.js + dashboard/)
- [x] HTTP-Server nur mit Node-Bordmitteln, Token-Auth, Rate-Limit, Security-Header
- [x] API: overview, groups, commands, activity, errors, settings (GET/POST), stream (SSE), health
- [x] Einstellungen verwalten (Gruppen-Toggles, persistiert im Store)
- [x] Frontend: Dark-Mode, Animationen, responsiv, Login, Live-Updates
- [x] index.js: Server starten/stoppen, Gruppenliste aktualisieren, Verbindungsstatus melden
- [x] Neuer Befehl `!dashboard` (nur Owner, ohne Token)

## 6. Tests
- [x] `test/telemetry.test.js`
- [x] `test/owner-profile.test.js`
- [x] `test/ai-core.test.js`
- [x] `test/voice.test.js`
- [x] `test/dashboard.test.js`
- [x] Alle bestehenden Tests weiter grün

## 7. Qualitätssicherung
- [x] `npm test`
- [x] `npm run check`
- [x] `npm run commands`
- [x] `npm audit`
- [x] Fehler beheben

## 8. Dokumentation & Abschluss
- [x] `CHANGELOG-4.0.md`
- [x] `ABSCHLUSSBERICHT-4.0.md`
- [x] `README.md` aktualisieren
- [x] `docs/DASHBOARD.md`
- [x] `docs/OWNER-PROFILE.md`
- [x] Branch pushen, PR erstellen, Ergebnis liefern
