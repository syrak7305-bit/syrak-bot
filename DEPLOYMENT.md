# SyrakBot 3.3 – Installation und 24/7-Betrieb auf Ubuntu

Diese Anleitung beschreibt Schritt für Schritt, wie SyrakBot 3.3 auf einem
frischen Ubuntu-Server (22.04 oder 24.04 LTS) dauerhaft läuft.

> **Wichtig zur Ehrlichkeit:** Ein 24/7-Betrieb lässt sich nicht „programmieren“,
> sondern nur auf einem realen Server verifizieren. Die hier beschriebene
> Konfiguration ist vollständig und praxiserprobt aufgebaut (PM2, Autostart,
> Logrotation, Instanz-Sperre), aber **ich habe sie nicht auf einem echten
> VPS getestet**. Der letzte Abschnitt beschreibt genau, wie du das selbst in
> fünf Minuten prüfst.

---

## 1. Voraussetzungen

| Anforderung | Minimum | Empfohlen |
|---|---|---|
| Betriebssystem | Ubuntu 22.04 LTS | Ubuntu 24.04 LTS |
| CPU | 1 vCPU | 2 vCPU |
| RAM | 1 GB (knapp) | 2–4 GB |
| Speicher | 10 GB | 20 GB SSD |
| Node.js | 20.x | 22.x LTS |
| Traffic | – | 20 TB/Monat (bei Hetzner inklusive) |

Der Bot selbst braucht wenig: gemessener Ruheverbrauch liegt bei etwa
60–120 MB RAM. `sharp` (Sticker) benötigt kurzzeitig mehr. Der PM2-Neustart
greift ab 600 MB (`max_memory_restart: '600M'`).

---

## 2. Server vorbereiten

### 2.1 Als root einloggen und System aktualisieren

```bash
ssh root@DEINE.SERVER.IP
apt update && apt upgrade -y
apt install -y curl git build-essential ufw
```

### 2.2 Eigenen Benutzer anlegen (nicht als root laufen lassen)

```bash
adduser syrak
usermod -aG sudo syrak
su - syrak
```

### 2.3 Node.js 22 installieren

```bash
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt install -y nodejs
node -v      # muss v22.x zeigen
npm -v
```

### 2.4 Zeitzone setzen

```bash
sudo timedatectl set-timezone Europe/Berlin
timedatectl
```

---

## 3. Bot installieren

### 3.1 Repository klonen

```bash
cd ~
git clone https://github.com/syrak7305-bit/syrak-bot.git
cd syrak-bot
git checkout main
```

### 3.2 Abhängigkeiten installieren

```bash
npm install --omit=dev
```

Es werden nur vier Pakete installiert: `@whiskeysockets/baileys`, `pino`,
`qrcode-terminal` und `sharp`.

### 3.3 Konfiguration anlegen

```bash
cp .env.example .env
chmod 600 .env
nano .env
```

Am einfachsten die Owner-Nummer über das Skript setzen – es normalisiert die
Schreibweise und schreibt sie nur in die lokale `.env`:

```bash
npm run setup:owner -- +4915112345678
```

Oder von Hand:

```env
OWNER_NUMBERS=4915112345678      # +49 151 12345678 wird genauso erkannt
BOT_NAME=SyrakBot
LOG_LEVEL=info
CHAT_MODE_DEFAULT=dm
```

Weitere sinnvolle Werte:

```env
# Das eigene Konto ist automatisch Owner (Standard: true)
OWNER_AUTO_SELF=true

# Eigene Nachrichten verarbeiten, damit du vom Handy aus steuern kannst
PROCESS_OWN_MESSAGES=true
EMIT_OWN_EVENTS=true
```

Für den KI-Chatmodus zusätzlich:

```env
AI_PROVIDER=openai
AI_API_KEY=sk-...
AI_MODEL=gpt-4o-mini
```

> **Sicherheit:** Die `.env` enthält Geheimnisse. Sie steht in `.gitignore`
> und darf niemals committet oder weitergegeben werden. `chmod 600` sorgt
> dafür, dass nur der Besitzer sie lesen kann.

### 3.3b Dasselbe WhatsApp-Konto auf dem Server betreiben (Multi-Device)

Das ist der wichtigste Punkt für deinen Fall: Der Bot läuft auf **deinem**
WhatsApp-Konto, aktuell lokal auf dem Chromebook. WhatsApp erlaubt bis zu
**vier verknüpfte Geräte** gleichzeitig – das Handy bleibt dabei normal
nutzbar. Der Bot auf dem VPS ist einfach ein weiteres verknüpftes Gerät.

**Wichtig: Es darf immer nur EINE Bot-Instanz mit derselben Session laufen.**
Zwei gleichzeitig führen zu `Disconnect 440 (conflict)` – und WhatsApp kann
die Verknüpfung des älteren Geräts lösen. Deshalb:

1. **Lokal stoppen:** auf dem Chromebook `Strg + C` bzw. `npm run pm2:stop`.
2. **Session übertragen** (empfohlen, kein neuer QR-Code nötig):

   ```bash
   # auf dem Chromebook:
   rsync -av --progress auth_info/ BENUTZER@DEINE.SERVER.IP:~/syrak-bot/auth_info/

   # Rechte auf dem Server einschränken:
   chmod -R 700 ~/syrak-bot/auth_info
   ```

   Alternative ohne Kopieren: auf dem Server `npm start` ausführen und den
   QR-Code mit **demselben** Handy scannen. Das ist ein zusätzliches
   verknüpftes Gerät; die alte lokale Session bleibt gültig, darf aber nicht
   parallel laufen.
3. **Auf dem Server starten:** `pm2 start ecosystem.config.js && pm2 save`.
4. **Prüfen:** im Chat `!ping` und `!server` senden.

Wenn du später wieder lokal testen willst: erst `pm2 stop syrak-bot` auf dem
Server, dann lokal starten. Der Instanz-Lock (`data/bot.lock`) verhindert
Doppelstarts nur **innerhalb** eines Rechners, nicht über zwei Rechner hinweg.

> **Ehrlich gesagt:** Ein 24/7-Betrieb ist erst dann erreicht, wenn der Bot auf
> einem dauerhaft laufenden Server mit `pm2 save` + `pm2 startup` läuft. Bis
> dahin läuft er nur so lange, wie dein Chromebook an und online ist.

### 3.4 Erster Start und QR-Code scannen

```bash
npm start
```

Im Terminal erscheint ein QR-Code. Auf dem Handy:
**WhatsApp → Einstellungen → Verknüpfte Geräte → Gerät verknüpfen → QR scannen.**

Nach erfolgreicher Verbindung erscheint `✅ Verbunden`. Mit `Strg + C` beenden –
die Session liegt jetzt in `auth_info/` und bleibt erhalten.

> **`auth_info/` ist ein Schlüssel zu deinem WhatsApp-Konto.** Veröffentliche
> dieses Verzeichnis nie und sichere es nicht in einem öffentlichen Repo.

### 3.5 Funktionstest vor dem Dauerbetrieb

```bash
npm run check     # Syntaxprüfung aller Dateien
npm test          # automatisierte Tests (Mock-Tests, kein echtes WhatsApp)
npm run commands  # listet alle geladenen Befehle (muss 48 sein)
```

Erwartete Ausgabe: `✅ Syntaxprüfung: 77 Dateien in Ordnung.`,
`# pass 300` und `Gesamt: 48 Befehle`.

> Die Tests laufen gegen einen Fake-Socket. Sie beweisen die Logik, **nicht**
> die echte WhatsApp-Verbindung. Den echten Test machst du mit `!ping` und
> `!server` im Chat.

---

## 4. Dauerbetrieb mit PM2

### 4.1 PM2 installieren

```bash
sudo npm install -g pm2
```

### 4.2 Bot starten

```bash
cd ~/syrak-bot
mkdir -p logs
pm2 start ecosystem.config.js
pm2 status
```

### 4.3 Logs ansehen

```bash
pm2 logs syrak-bot            # live
pm2 logs syrak-bot --lines 200
tail -f logs/error.log
```

### 4.4 Autostart nach Server-Neustart einrichten

```bash
pm2 startup systemd
# PM2 gibt einen Befehl mit "sudo env PATH=..." aus – diesen einmal ausführen
pm2 save
```

Test:

```bash
sudo reboot
# nach ~30 Sekunden wieder einloggen:
pm2 status        # syrak-bot muss "online" sein
```

### 4.5 Wichtige PM2-Befehle

| Aktion | Befehl |
|---|---|
| Status | `pm2 status` |
| Neustart | `pm2 restart syrak-bot` |
| Stoppen | `pm2 stop syrak-bot` |
| Logs | `pm2 logs syrak-bot` |
| Ressourcen | `pm2 monit` |
| Aus Autostart entfernen | `pm2 delete syrak-bot` |

> **`instances` muss 1 bleiben.** Eine WhatsApp-Session darf nur von genau
> einem Prozess gleichzeitig genutzt werden. Bei zwei Prozessen antwortet
> WhatsApp mit Disconnect-Code 440 (`connectionReplaced`) und beendet einen
> davon. Zusätzlich verhindert die Instanz-Sperre (`data/bot.lock`) einen
> versehentlichen Doppelstart.

---

## 5. Logrotation

PM2 schreibt unbegrenzt in `logs/`. Damit die Datei nicht die Platte füllt:

```bash
pm2 install pm2-logrotate
pm2 set pm2-logrotate:max_size 10M
pm2 set pm2-logrotate:retain 7
pm2 set pm2-logrotate:compress true
```

---

## 6. Firewall

Der Bot braucht **keine** eingehenden Ports – er verbindet sich ausgehend zu
WhatsApp. Also alles schließen außer SSH:

```bash
sudo ufw allow OpenSSH
sudo ufw enable
sudo ufw status
```

---

## 7. Updates einspielen

```bash
cd ~/syrak-bot
git pull
npm install --omit=dev
npm run check
npm test
pm2 restart syrak-bot
```

---

## 8. Fehlerbehebung

### QR-Code erscheint nicht

```bash
pm2 logs syrak-bot --lines 50
```

Zuerst prüfen, ob überhaupt eine QR-Zeile im Log steht:

- **`QR-Code erhalten (#1) …` ist da, aber keine Grafik:** `qrcode-terminal`
  fehlt. Auf dem Server `npm install` ausführen.
- **Keine QR-Zeile, nur `Socket erstellt – warte auf Verbindung/QR-Code …`:**
  Der Bot erreicht WhatsApp nicht. DNS prüfen:
  `getent hosts web.whatsapp.com` und `curl -I https://web.whatsapp.com`.
  Bei `EAI_AGAIN` ist der DNS-Server des Servers das Problem
  (`/etc/resolv.conf`, z. B. `1.1.1.1` eintragen).
- **`QR-Code konnte nicht angezeigt werden`:** Das Terminal kann keine
  Blockzeichen darstellen. Mit `LOG_LEVEL=debug` werden die Rohdaten geloggt.

Häufigste Ursache für eine veraltete Anmeldung: `auth_info/` enthält eine
abgelaufene Session. Der Bot archiviert sie bei `401`/`500` selbst nach
`auth_info.invalid-<Zeitstempel>` – es geht also nichts verloren. Manuell:

```bash
pm2 stop syrak-bot
mv auth_info auth_info.alt
pm2 start ecosystem.config.js
pm2 logs syrak-bot
```

> **Hinweis:** Der Bot löscht Sessions nie. Bei `loggedOut` (401) oder
> `badSession` (500) wird der Ordner nur umbenannt. Willst du die alten
> Archive loswerden, entferne sie bewusst selbst:
> `rm -rf auth_info.invalid-*`

### „Ein weiterer Client hat die Session übernommen“ (Code 440)

Es läuft mehr als eine Instanz. Prüfen:

```bash
pm2 list
ps aux | grep "node index.js"
```

Alle bis auf einen Prozess beenden. Die Instanz-Sperre greift nur innerhalb
desselben Dateisystems.

### Bot antwortet nicht mehr, Prozess läuft

```bash
pm2 logs syrak-bot --lines 100
pm2 restart syrak-bot
```

Bei wiederholten Reconnects: Internetverbindung des Servers prüfen
(`ping -c 3 1.1.1.1`).

### `sharp` lässt sich nicht installieren

```bash
sudo apt install -y build-essential python3
rm -rf node_modules
npm install --omit=dev
```

### Speicher läuft voll

```bash
pm2 monit
free -h
```

Bei mehr als 500 MB dauerhaft: `SYNC_FULL_HISTORY=false` setzen (Standard)
und `MEMORY_WARN_MB` beobachten. PM2 startet bei 600 MB automatisch neu.

---

## 9. Alternative ohne PM2: systemd

Falls PM2 nicht gewünscht ist:

```bash
sudo nano /etc/systemd/system/syrak-bot.service
```

```ini
[Unit]
Description=SyrakBot 3.2 WhatsApp Bot
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
User=syrak
WorkingDirectory=/home/syrak/syrak-bot
ExecStart=/usr/bin/node index.js
Restart=always
RestartSec=5
KillSignal=SIGTERM
TimeoutStopSec=15
Environment=NODE_ENV=production
StandardOutput=append:/home/syrak/syrak-bot/logs/out.log
StandardError=append:/home/syrak/syrak-bot/logs/error.log

[Install]
WantedBy=multi-user.target
```

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now syrak-bot
sudo systemctl status syrak-bot
journalctl -u syrak-bot -f
```

---

## 10. Was kostet das?

Preise recherchiert am 16.12.2026, **ohne Mehrwertsteuer**, ohne Gewähr –
Anbieter ändern Preise.

### Server

| Anbieter / Tarif | vCPU | RAM | SSD | Preis/Monat |
|---|---|---|---|---|
| Hetzner CX23 (Cost-Optimized) | 2 | 4 GB | 40 GB | **5,99 €** |
| Hetzner CX33 | 4 | 8 GB | 80 GB | 8,99 € |
| Hetzner CX43 | 8 | 16 GB | 160 GB | 16,49 € |
| Hetzner CAX11 (ARM) | 2 | 4 GB | 40 GB | 6,49 € |

Für SyrakBot genügt **CX23 mit 5,99 €/Monat**. Inklusive 20 TB Traffic.

### KI (optional)

Ohne KI-Anbieter entstehen **keine** Kosten – Chatmodus, `!summarize` und
`!write` bleiben dann einfach deaktiviert.

Mit `gpt-4o-mini` (Stand Dezember 2026):

- 0,15 USD pro 1 Mio. Eingabe-Tokens
- 0,60 USD pro 1 Mio. Ausgabe-Tokens

Eine typische Chat-Antwort (ca. 300 Eingabe- und 150 Ausgabe-Tokens) kostet
rund **0,00014 USD**. Bei 30 Antworten pro Tag und Chat sind das etwa
**0,13 USD/Monat** pro aktivem Chat. Realistisch: **1–3 USD/Monat**.

### Gesamtkosten

| Variante | Monatlich |
|---|---|
| Nur Bot, ohne KI | **ca. 6 €** |
| Bot + KI (normale Nutzung) | **ca. 7–9 €** |
| Bot + KI (intensive Nutzung) | ca. 10–13 € |

Alternative ohne Kosten: **Ollama** lokal auf demselben Server
(`AI_PROVIDER=ollama`). Dann braucht der Server aber mindestens 8 GB RAM
(CX33, 8,99 €/Monat) und die Antwortqualität ist kleinerer Modelle.

> Es wurde **nichts gebucht oder gekauft**. Diese Zahlen dienen nur der
> Planung.

---

## 10b. Kostenlos betreiben – was im Dezember 2026 wirklich geht

Ein WhatsApp-Bot hat zwei harte Anforderungen, an denen die meisten
„kostenlosen" Plattformen scheitern:

1. **Dauerhaft laufender Prozess.** Der Bot hält eine WebSocket-Verbindung zu
   WhatsApp. Schläft der Prozess ein, ist der Bot offline.
2. **Dauerhaft beschreibbarer Speicher.** Die Session (`auth_info/`) und der
   Store (`data/state.json`) müssen einen Neustart überleben. Geht der Speicher
   verloren, ist ein neuer QR-Scan fällig – bei jedem Deploy.

### Was tatsächlich funktioniert

| Option | Kosten | Geeignet? | Bemerkung |
|---|---|---|---|
| **Oracle Cloud „Always Free"** | 0 €, unbegrenzt | **Ja, beste Wahl** | ARM Ampere A1: seit Juni 2026 noch **2 OCPU / 12 GB** (vorher 4/24) plus 200 GB Block-Storage. Alternativ 2× AMD-Micro (1/8 OCPU, 1 GB). Dauerhaft laufend, eigener Speicher, eigene IP. |
| **Google Cloud Free Tier** | 0 €, unbegrenzt | Ja, mit Einschränkung | Eine `e2-micro`-Instanz in `us-west1`/`us-central1`/`us-east1`, 30 GB Standard-Disk. Reicht für den Bot, ist aber weiter weg (Latenz) und das Kontingent ist strikt. |
| **AWS Free Tier** | 0 € für **12 Monate** | Nur zum Testen | Danach kostenpflichtig. Kein „für immer". |
| **Eigener Mini-PC / Raspberry Pi** | einmalig ~80–200 €, ~5 € Strom/Monat | Ja | Kein Cloud-Anbieter kann dir die Ressourcen kürzen. Braucht aber Strom und Internet rund um die Uhr. |
| **Altes Android-Handy mit Termux** | 0 € | Notlösung | Funktioniert erstaunlich gut, aber Akku, Wärme und „Akku-Optimierung" machen es unzuverlässig. |
| **Chromebook mit PM2** | 0 € | **Nein, nicht 24/7** | Sobald das Gerät zuklappt oder in den Standby geht, ist der Bot offline. Gut zum Entwickeln, nicht für Dauerbetrieb. |

### Was *nicht* funktioniert (und warum)

- **Render (Free Web Service):** schläft nach 15 Minuten ohne eingehenden
  HTTP-Traffic ein und hat ein flüchtiges Dateisystem. Die WhatsApp-Session
  wäre nach jedem Neustart weg → neuer QR-Scan. Unbrauchbar.
- **Koyeb / Railway / Fly.io:** kein echter Gratis-Dauerbetrieb mehr;
  Railway gibt nur Startguthaben, Fly.io rechnet nach Verbrauch ab.
- **Heroku:** keine kostenlosen Dynos mehr.
- **Jede Serverless-/Function-Plattform** (Vercel, Netlify, Cloudflare Workers):
  kein dauerhaft laufender Prozess, keine persistente WebSocket-Verbindung.

### Empfehlung

1. **Oracle Cloud Always Free** in der Region Frankfurt (eu-frankfurt-1)
   anlegen, Ubuntu 24.04, ARM-Instanz mit 1 OCPU / 6 GB (das genügt
   dreifach), dann wie in Abschnitt 2–4 beschrieben einrichten.
   Wichtig: Bei „Always Free" bleibt ihr im kostenlosen Kontingent, solange
   ihr die Instanz nicht größer macht. Trotzdem eine **Budget-Warnung auf 1 €**
   setzen – Oracle zeigt sie im Billing-Bereich an.
2. Kein Backup vergessen: `auth_info/` und `data/` regelmäßig kopieren
   (`rsync -a ~/syrak-bot/auth_info ~/backup/`). Bei einem neuen Server kann
   die Session einfach mitgenommen werden, dann ist kein neuer QR-Scan nötig.
3. Wenn Oracle irgendwann „Out of host capacity" meldet: andere Availability
   Domain oder andere Region probieren, oder eine AMD-Micro-Instanz nehmen
   (1 GB RAM reicht für den Bot, ist nur langsamer).

> Auch hier gilt: Es wurde **nichts gebucht**. Die Angaben sind recherchiert
> (Stand 17.12.2026) und können sich ändern – vor dem Anlegen der Instanz
> immer die aktuellen Bedingungen des Anbieters prüfen.

### 10c. Oracle Always Free – Schritt für Schritt

Das ist der einzige Weg, der wirklich dauerhaft 0 € kostet und einen
durchlaufenden Prozess mit eigenem Speicher erlaubt. Reihenfolge:

**1. Konto anlegen** – <https://www.oracle.com/cloud/free/>

Oracle verlangt bei der Registrierung:

- eine E-Mail-Adresse (Bestätigungslink)
- eine **Telefonnummer zur Verifizierung** (SMS oder Anruf)
- eine **Kreditkarte oder ein PayPal-Konto zur Identitätsprüfung**

Das ist eine reine Verifizierung, keine Zahlung. Solange du ausschließlich
Always-Free-Ressourcen anlegst, entstehen keine Kosten. Trotzdem: **Budget
unter „Billing & Cost Management → Budgets" auf 1 € setzen** und die
Warnung an deine E-Mail-Adresse aktivieren. Damit merkst du sofort, falls
doch etwas kostenpflichtig wäre.

**2. Instanz anlegen** – „Compute → Instances → Create Instance"

- Image: **Ubuntu 24.04** (Always Free eligible)
- Shape: **VM.Standard.A1.Flex**, 1 OCPU / 6 GB reichen dreifach
  (das Kontingent liegt bei insgesamt 2 OCPU / 12 GB)
- Boot-Volume: 50 GB (Standard)
- SSH-Key hinterlegen (öffentlicher Schlüssel) – Passwort-Login ist bei
  Oracle standardmäßig aus

**3. Ports** – der Bot öffnet **keine** eingehenden Ports. In der
Security List bleibt nur SSH (22) offen. Das ist so gewollt.

**4. Einrichten** – exakt wie in Abschnitt 2 bis 4 dieser Anleitung:

```bash
ssh ubuntu@<öffentliche-ip>
sudo apt update && sudo apt upgrade -y
sudo apt install -y curl git
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt install -y nodejs
git clone https://github.com/syrak7305-bit/syrak-bot.git
cd syrak-bot
npm ci --omit=dev
cp .env.example .env && chmod 600 .env
nano .env            # OWNER_AUTO_SELF=true genügt
node index.js        # QR-Code scannen
```

Danach PM2 wie in Abschnitt 4, inklusive `pm2 startup` und `pm2 save`.

**5. Neustart-Test** – der einzige echte Beweis für „läuft von allein wieder":

```bash
sudo reboot
# 60 Sekunden warten, dann neu einloggen:
pm2 status                 # muss "online" zeigen
pm2 logs syrak-bot --lines 30
```

**6. Level-Daten prüfen** – nach dem Neustart im Chat `!rank` senden.
Stehen XP und Level unverändert da, hat die Persistenz funktioniert
(`data/state.json` liegt auf dem Boot-Volume, nicht im Arbeitsspeicher).

### Die eine Falle bei Oracle: „Idle Reclamation"

Oracle darf ungenutzte Always-Free-Instanzen **zurückholen**. Als „idle"
gilt eine Instanz, wenn über **7 Tage** hinweg alle drei Punkte zutreffen:

- CPU-Auslastung im 95. Perzentil unter 20 %
- Netzwerkauslastung unter 20 %
- Speicherauslastung unter 20 % (gilt nur für A1-Shapes)

Ein WhatsApp-Bot ist genau so ein Fall: Er wartet die meiste Zeit auf
Nachrichten. Auf einer 12-GB-Instanz liegt die Speicherauslastung bei
etwa 1–2 %, die CPU im Promillebereich.

**Drei ehrliche Gegenmaßnahmen:**

1. **Kleinere Instanz wählen.** Bei 1 OCPU / 6 GB ist die prozentuale
   Auslastung höher. Bei der AMD-Micro-Shape (1 GB) entfällt das
   Speicher-Kriterium ganz, weil es nur für A1 gilt.
2. **Regelmäßige Last erzeugen.** Ein kleiner Cronjob, der alle paar
   Minuten etwas rechnet, hebt die CPU-Auslastung. Das ist ein legitimer
   Workaround, kein Betrug – aber es bleibt ein Workaround.
3. **Auf „Pay as you go" upgraden.** Dann greift die Idle-Reclamation
   nicht mehr, und Always-Free-Ressourcen bleiben weiterhin kostenlos.
   Das ist der einzige Weg, der die Falle wirklich beseitigt – kostet
   aber eine Kreditkarte und die Disziplin, nichts Kostenpflichtiges
   anzulegen.

**Fazit, ehrlich formuliert:** Oracle Always Free ist die beste verfügbare
kostenlose Option, aber sie ist nicht mit einer Garantie verbunden. Wenn
dir „läuft garantiert immer" wichtiger ist als „kostet garantiert nichts",
ist ein Raspberry Pi zu Hause oder ein 3-€-VPS die verlässlichere Wahl.

---

## 11. Checkliste für echten 24/7-Betrieb

Diese Punkte solltest du auf deinem Server selbst durchspielen – nur so ist
„24/7“ belegt und nicht behauptet:

- [ ] `pm2 status` zeigt `online` und `↺ 0` (keine Neustarts)
- [ ] `sudo reboot` → nach dem Neustart ist der Bot ohne Eingabe wieder online
- [ ] `pm2 logs` zeigt keine wiederkehrenden Reconnect-Meldungen
- [ ] `!ping` antwortet nach 24 Stunden noch
- [ ] `!uptime` zeigt eine Laufzeit von über 24 Stunden
- [ ] `free -h` zeigt stabilen Speicherverbrauch
- [ ] `logs/error.log` enthält keine unbehandelten Ausnahmen
- [ ] Nach `pm2 restart syrak-bot` ist kein erneuter QR-Scan nötig
- [ ] `!rank` zeigt nach dem Neustart dieselben XP wie vorher (Level-Persistenz)
- [ ] `!top` listet nach dem Neustart weiterhin alle Mitglieder
- [ ] `data/state.json` existiert und ist nicht leer (`ls -l data/`)
- [ ] `auth_info/` und `data/` liegen auf dem Boot-Volume, nicht in `/tmp`
