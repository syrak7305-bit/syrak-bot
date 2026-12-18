# Changelog – SyrakBot 4.0 (Control Center & AI Core)

**Version:** 4.0.0
**Basis:** 3.3.0
**Datum:** 2025

Diese Version führt zwei neue Säulen ein: das **Syrak Control Center** (eigenes
Web-Dashboard mit Live-Daten) und die **Syrak AI Core** (erweiterbare KI mit
Sprachnachrichten-Analyse). Zusätzlich wird `!owner` um ein konfigurierbares Profil
erweitert. Alle bestehenden Befehle und Funktionen bleiben erhalten.

---

## Neu: Syrak Control Center (Web-Dashboard)

- **Eigenständiger HTTP-Server** (`lib/dashboard/server.js`) nur mit Node-Bordmitteln
  (`http`, `fs`, `crypto`) – keine neuen Abhängigkeiten.
- **Token-Authentifizierung:** `DASHBOARD_TOKEN` aus der `.env`, sonst `data/dashboard-token`,
  sonst automatisch erzeugtes Token (Dateirechte `0600`). Timing-safe Vergleich, leere
  Tokens werden abgelehnt.
- **Sitzung:** HttpOnly-Cookie `syrak_dashboard` mit `SameSite=Strict`.
- **Schutzmechanismen:** Rate-Limit (600 Anfragen/Minute, 10 Login-Fehlversuche/Minute),
  Security-Header (CSP, `nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`),
  Pfad-Traversal-Schutz.
- **REST-API:** `/api/health`, `/api/login`, `/api/logout`, `/api/overview`, `/api/groups`,
  `/api/commands`, `/api/activity`, `/api/errors`, `/api/settings` (GET/POST),
  `/api/stream` (SSE).
- **Live-Updates per Server-Sent Events** mit automatischem Reconnect.
- **Frontend** (`dashboard/`): dunkles, modernes Design, Animationen, responsiv für
  Desktop und Smartphone, Login-Maske, sechs Ansichten (Übersicht, Gruppen, Befehle,
  Aktivität, Fehler, Einstellungen), Canvas-Verlaufsdiagramm.
- **Gruppen-Einstellungen verwalten:** Willkommen, Abschied, Anti-Link und KI-Chatmodus
  direkt im Dashboard umschalten – persistiert im Store.
- **Neuer Befehl `!dashboard`** (Aliase `!controlcenter`, `!cc`, nur Owner): zeigt Status,
  Adresse, Port und Token-Herkunft – **nie** das Token selbst.

## Neu: Telemetrie (`lib/telemetry.js`)

- Erfasst Verbindungsstatus, Zähler (Nachrichten, Befehle, Fehler), letzte Aktivitäten,
  Fehlerprotokoll, aktive Gruppen und Verlaufsproben für das Diagramm.
- **Datenschutz:** keine Nachrichteninhalte; Direktnachrichten werden auf `direct`
  reduziert; JIDs, Telefonnummern, Tokens und Keys werden in Texten maskiert.
- Subscribe/Emit-Mechanismus für Live-Updates.
- Verbindungsstatus wird über einen neuen optionalen `onState`-Callback aus
  `lib/connection-manager.js` gemeldet (rückwärtskompatibel).
- Handler meldet Aktivitäten und Fehler optional an die Telemetrie (ohne Telemetrie
  unverändertes Verhalten).

## Neu: Syrak AI Core (`lib/ai.js`, `lib/voice.js`)

- **`getSettings()`** liefert die KI-Konfiguration **ohne Secrets**.
- **`isTranscriptionConfigured()`** und **`transcribe()`** für Sprachnachrichten über eine
  OpenAI-kompatible `/audio/transcriptions`-API (z. B. `whisper-1`).
- **`lib/voice.js`:** erkennt Sprachnachrichten, lädt Audio herunter, prüft Größe und
  transkribiert. Ehrliche Fehlercodes (`no_audio`, `not_configured`, `too_large`,
  `download_failed` sowie Provider-Codes) statt erfundener Antworten.
- **Chat-Modus:** Sprachnachrichten werden – sofern Transkription konfiguriert ist –
  transkribiert und im Gesprächskontext beantwortet.
- **Neuer Befehl `!ai`** (Alias `!aicore`): `!ai` / `!ai status` zeigt Status,
  `!ai ask <Frage>` stellt eine Frage, `!ai transcribe` transkribiert eine Sprachnachricht.
- **API-Keys ausschließlich über Umgebungsvariablen** (`AI_API_KEY`). Ohne Key bleibt der
  Bot voll funktionsfähig und antwortet ehrlich, dass die KI nicht konfiguriert ist.
- Neue Umgebungsvariablen: `AI_TRANSCRIBE_MODEL`, `AI_VOICE_MAX_BYTES`.

## Erweitert: `!owner` mit konfigurierbarem Profil

- Neues Modul `lib/owner-profile.js` lädt und normalisiert ein Profil aus
  `config/owner.json` (Pfad über `OWNER_PROFILE_FILE`).
- Felder: Name, Rolle, Über mich, Interessen, Kenntnisse, Projekte, aktuelle Arbeit,
  Vision, Status und Kontaktmöglichkeiten (nur explizit konfiguriert).
- Vorlage: `config/owner.example.json`. Die echte Datei ist in `.gitignore`.
- Keine automatische Veröffentlichung von Telefonnummern, Adressen oder Secrets; keine
  erfundenen Daten. Bestehende Owner-Rechte bleiben unverändert.

## Konfiguration

- `config.js`: Version `4.0.0`, neuer Block `dashboard`, `ownerProfileFile`,
  KI-Transkriptionsoptionen.
- `.env.example` um Dashboard-, KI- und Owner-Profil-Variablen erweitert.
- `.gitignore`: lokale Owner-Profil-Datei (`config/owner.json`) ignoriert.

## Qualitätssicherung

- Neue Testsuiten: `test/telemetry.test.js` (15), `test/owner-profile.test.js` (17),
  `test/ai-core.test.js` (15), `test/dashboard.test.js` (21).
- Gesamt: **407 Tests, alle grün** (vorher 339).
- `npm run check`: 95 Dateien syntaktisch in Ordnung.
- `npm run commands`: 58 Befehle geladen.
- `npm audit`: 0 Schwachstellen.

## Dokumentation

- `docs/DASHBOARD.md` – Control Center, API, Sicherheit, Fehlerbehebung.
- `docs/OWNER-PROFILE.md` – Profilfelder, Beispiel, Datenschutz.
- `README.md` auf Version 4.0 aktualisiert.
- `ABSCHLUSSBERICHT-4.0.md` – Zusammenfassung der Umsetzung.

## Kompatibilität

- Alle Befehle und Funktionen aus 3.3 bleiben erhalten.
- Bestehende Architektur (`index.js` → `handler` → `commands`, Store, AI, Chat-Modus)
  wurde beibehalten und erweitert.
- Termux/Android-kompatibel: keine neuen nativen Abhängigkeiten, Dashboard nutzt nur
  Node-Bordmittel.
- Keine mehrfachen WhatsApp-Verbindungen; der Instance-Lock bleibt aktiv.
