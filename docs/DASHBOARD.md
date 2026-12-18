# SyrakBot Control Center – Dashboard-Dokumentation

Das **Syrak Control Center** ist das integrierte Web-Dashboard von SyrakBot 4.0. Es ist
direkt mit dem laufenden Bot verbunden und zeigt ausschließlich echte Live-Daten aus der
Telemetrie des Bots – keine Demo-Zahlen, keine Platzhalter.

---

## 1. Überblick

| Eigenschaft | Wert |
| --- | --- |
| Technik | Reines Node.js (`http`, `fs`, `crypto`) – keine zusätzlichen Abhängigkeiten |
| Frontend | Vanilla JavaScript + CSS, kein Framework, keine externen Requests |
| Echtzeit | Server-Sent Events (SSE) unter `/api/stream` |
| Auth | Token + HttpOnly-Cookie (`syrak_dashboard`, `SameSite=Strict`) |
| Standard-Adresse | `http://127.0.0.1:3000` |
| Responsiv | Desktop, Tablet und Smartphone |

Der Server wird von `lib/dashboard/server.js` bereitgestellt und in `index.js` zusammen mit
dem Bot gestartet und beendet. Die statischen Dateien liegen in `dashboard/`
(`index.html`, `style.css`, `app.js`).

---

## 2. Starten und Konfigurieren

Das Dashboard ist standardmäßig aktiv und **nur lokal** (`127.0.0.1`) erreichbar.

```env
DASHBOARD_ENABLED=true
DASHBOARD_HOST=127.0.0.1
DASHBOARD_PORT=3000
DASHBOARD_TOKEN=
DASHBOARD_STREAM_INTERVAL_MS=2000
```

| Variable | Bedeutung | Standard |
| --- | --- | --- |
| `DASHBOARD_ENABLED` | Dashboard starten (`true`/`false`) | `true` |
| `DASHBOARD_HOST` | Bind-Adresse. `127.0.0.1` = nur lokal, `0.0.0.0` = im Netzwerk | `127.0.0.1` |
| `DASHBOARD_PORT` | Port (1–65535) | `3000` |
| `DASHBOARD_TOKEN` | Zugangstoken. Leer = automatisch erzeugt | – |
| `DASHBOARD_STREAM_INTERVAL_MS` | Abstand der Live-Snapshots (ms) | `2000` |

### Token-Herkunft

Der Zugang wird über ein Token geschützt. Die Reihenfolge ist:

1. **`DASHBOARD_TOKEN`** aus der `.env` (empfohlen für Server/PM2).
2. Datei **`data/dashboard-token`**, falls vorhanden.
3. Andernfalls wird beim Start ein Zufallstoken (`crypto.randomBytes(24)`) erzeugt und
   nach `data/dashboard-token` geschrieben (Dateirechte `0600`).

Das Token wird **niemals** geloggt und **niemals** im Chat angezeigt. Der Befehl `!dashboard`
(nur Owner) nennt nur die Herkunft („aus `DASHBOARD_TOKEN`“ / „aus `data/dashboard-token`“).

> **Sicherheit:** `data/` steht in `.gitignore`. Committe niemals `data/dashboard-token`
> oder `DASHBOARD_TOKEN` ins Repository.

### Zugriff von außen (optional)

Für den Zugriff vom Smartphone im selben Netzwerk `DASHBOARD_HOST=0.0.0.0` setzen und im
Browser `http://<IP-des-Servers>:3000` öffnen. Für Zugriff aus dem Internet empfiehlt sich
ein Reverse-Proxy mit HTTPS (z. B. Nginx/Caddy) – das Dashboard selbst spricht HTTP.

---

## 3. Anmeldung

Beim ersten Aufruf erscheint die Login-Maske. Dort wird das Token eingegeben. Nach
erfolgreicher Anmeldung setzt der Server ein HttpOnly-Cookie (`SameSite=Strict`), das für
alle weiteren API-Aufrufe und den SSE-Stream gilt.

- Falsche Tokens werden **zeitkonstant** verglichen (`crypto.timingSafeEqual`).
- Nach **10 Fehlversuchen pro Minute** sperrt der Server weitere Login-Versuche (HTTP 429).
- Allgemeines Rate-Limit: **600 Anfragen pro Minute** pro Client.
- „Abmelden“ löscht das Cookie (`Max-Age=0`).

---

## 4. Ansichten

Die Navigation links führt zu sechs Ansichten:

### 4.1 Übersicht

- **Status-Kacheln:** Verbindungsstatus, Uptime, verarbeitete Nachrichten, ausgeführte
  Befehle, Fehleranzahl, aktive Gruppen.
- **System:** RAM-, Heap- und Speicherbelegung als Balken (mit Warn-/Fehlerschwellen) sowie
  Kennzahlen (Laufzeit, Node-Version, Plattform, PID, Last, Speicher).
- **Aktivitätsdiagramm:** Canvas-Diagramm der Verlaufsproben (Nachrichten, Befehle, Fehler
  pro Intervall).
- **Letzte Aktivitäten** und **letzte Fehler** als Listen.

### 4.2 Gruppen

Liste aller Gruppen, in denen der Bot ist (Name, Teilnehmerzahl, JID). Pro Gruppe lassen
sich die Gruppen-Einstellungen direkt umschalten:

- **Willkommen** (`welcome.enabled`)
- **Abschied** (`goodbye.enabled`)
- **Anti-Link** (`antilink.enabled`)
- **KI-Chatmodus** (`chatMode`)

Jede Änderung wird sofort per `POST /api/settings` in den Store geschrieben und ist damit
dauerhaft gespeichert. Eine Suche filtert nach Gruppenname oder JID.

### 4.3 Befehle

Alle geladenen Befehle mit Name, Beschreibung, Verwendung, Kategorie und Rechte-Chips
(Owner / Admin / Gruppe / Bot-Admin). Durchsuchbar nach Name und Beschreibung.

### 4.4 Aktivität

Vollständige Liste der letzten Aktivitäten (Nachrichten, Befehle, Fehler) mit Zeitstempel
und relativer Zeit.

### 4.5 Fehler

Fehlerprotokoll des Bots (Befehl, Nachricht, KI, Verbindung) mit Scope, Code und
Zeitstempel.

### 4.6 Einstellungen

Nur lesende Übersicht der aktiven Konfiguration:

- **Bot:** Name, Version, Präfix, Chat-Modus, Gruppen-Zugriff.
- **KI:** Anbieter, Modell, ob API-Key gesetzt ist, Transkription.
- **Dashboard:** Status, Host, Port, Token-Herkunft, Aktualisierungsintervall.

**Es werden keine Secrets angezeigt** – weder Token noch API-Key.

---

## 5. API-Referenz

Alle Endpunkte (außer `/api/health`) erfordern ein gültiges Cookie. Nicht angemeldete
Aufrufe erhalten `401`.

| Methode | Pfad | Zweck |
| --- | --- | --- |
| `GET` | `/api/health` | Öffentlicher Health-Check (Status, Version) |
| `POST` | `/api/login` | Anmeldung mit `{ "token": "..." }` |
| `POST` | `/api/logout` | Abmeldung |
| `GET` | `/api/overview` | Vollständiger Snapshot (Status, Statistik, System, Gruppen, Aktivität, Fehler, Verlauf, KI, Dashboard) |
| `GET` | `/api/groups` | Gruppenliste inkl. Einstellungen |
| `GET` | `/api/commands` | Befehlsliste |
| `GET` | `/api/activity?limit=N` | Letzte Aktivitäten |
| `GET` | `/api/errors?limit=N` | Letzte Fehler |
| `GET` | `/api/settings` | Einstellungsübersicht (ohne Secrets) |
| `POST` | `/api/settings` | Gruppen-Einstellung ändern: `{ "chatId": "...@g.us", "key": "welcome", "enabled": true }` |
| `GET` | `/api/stream` | SSE-Stream (`snapshot`, `connection`, `activity`, `error`, `groups`) |

### Beispiel: Einstellung ändern

```bash
curl -X POST http://127.0.0.1:3000/api/settings \
  -H 'Content-Type: application/json' \
  -H 'Cookie: syrak_dashboard=<token>' \
  -d '{"chatId":"1234567890-1234567890@g.us","key":"antilink","enabled":true}'
```

Erlaubte Schlüssel: `welcome`, `goodbye`, `antilink`, `chatMode`. Der Server validiert
`chatId` (muss auf `@g.us` enden), Schlüssel und Boolean-Wert und antwortet bei Fehlern mit
`400`.

### SSE-Ereignisse

`/api/stream` sendet zunächst `retry: 3000` und einen vollständigen `snapshot`. Danach
folgen Live-Ereignisse (`connection`, `activity`, `error`, `groups`) sowie in regelmäßigen
Abständen neue `snapshot`-Ereignisse. Das Frontend verbindet sich automatisch neu, wenn die
Verbindung abbricht.

---

## 6. Sicherheit

- **Kein ungeschützter Admin-Endpunkt:** Alle verändernden Endpunkte verlangen ein gültiges
  Token-Cookie.
- **Timing-safe Vergleich** des Tokens, leere Tokens werden abgelehnt.
- **Rate-Limits** gegen Brute-Force (Login) und Überlastung (allgemein).
- **Security-Header:** Content-Security-Policy, `X-Content-Type-Options: nosniff`,
  `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`.
- **Pfad-Traversal-Schutz:** Statische Dateien werden nur aus `dashboard/` ausgeliefert;
  `..`-Pfade werden abgewiesen.
- **Datenschutz in der Telemetrie:** Es werden keine Nachrichteninhalte gespeichert.
  Direktnachrichten werden auf `direct` reduziert, JIDs/Telefonnummern in Fehlertexten
  maskiert (`[jid]`, `[nummer]`), Tokens/Keys durch `[token]`/`[secret]` ersetzt.

---

## 7. Datenschutz & Telemetrie

Die Telemetrie (`lib/telemetry.js`) hält im Speicher:

- Verbindungsstatus,
- Zähler (Nachrichten, Befehle, Fehler),
- letzte Aktivitäten (Standard: 100),
- letzte Fehler (Standard: 50),
- aktive Gruppen (Standard: 200),
- Verlaufsproben für das Diagramm (Standard: 120).

Die Daten sind **flüchtig** (nur im RAM) und werden beim Neustart neu aufgebaut. Inhalte
von Nachrichten werden nicht erfasst.

---

## 8. Fehlerbehebung

| Problem | Ursache / Lösung |
| --- | --- |
| `!dashboard` meldet „Dashboard nicht verfügbar“ | Bot neu starten; prüfen, ob `DASHBOARD_ENABLED=true`. |
| Login schlägt fehl | Token prüfen (`DASHBOARD_TOKEN` oder Inhalt von `data/dashboard-token`). Nach 10 Fehlversuchen 1 Minute warten. |
| Dashboard nicht erreichbar | `DASHBOARD_HOST`/`DASHBOARD_PORT` prüfen; bei Netzwerkzugriff `0.0.0.0` setzen und Firewall öffnen. |
| Keine Live-Updates | Browser-Konsole prüfen; SSE-Verbindung (`/api/stream`) muss erlaubt sein (kein Proxy-Buffering). |
| Diagramm leer | Es werden mindestens zwei Verlaufsproben benötigt (einige Sekunden warten). |

---

## 9. Tests

Die Dashboard-Funktionalität ist in `test/dashboard.test.js` mit 21 Tests abgedeckt:
Token-Vergleich, Login/Logout, Cookie-Flags, alle API-Endpunkte, Einstellungs-Validierung
und -Persistenz, Security-Header, Pfad-Traversal, Rate-Limit, SSE-Snapshot und
Live-Ereignisse, automatisch erzeugtes Token sowie deaktiviertes Dashboard.
