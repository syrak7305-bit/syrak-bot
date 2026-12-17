# SyrakBot 3.3 – Abschlussbericht

**Datum:** 2026-02-19
**Branch:** `feature/level-system-3.3` → Pull Request [#6](https://github.com/syrak7305-bit/syrak-bot/pull/6)
**Version:** 3.2.0 → **3.3.0**
**Tests:** 300 → **339** (alle grün)
**Befehle:** 48 → **57**
**JS-Dateien:** 77 → **88**

---

## Frage 1: Welche Fehler wurden behoben?

### Fehler A – `!owner` behauptete, es sei kein Owner eingerichtet

**Symptom:** Der Bot erkennt dich als Owner (Befehle funktionieren), aber `!owner` antwortete „Es ist kein Owner eingerichtet."

**Ursache:** Der alte Befehl hat ausschließlich `config.ownerNumbers` geprüft. Dein Setup läuft aber über `OWNER_AUTO_SELF=true` – dabei wird die eigene WhatsApp-Nummer automatisch als Owner registriert, `ownerNumbers` bleibt jedoch leer. Ergebnis: Der Befehl sah eine leere Liste und meldete fälschlich „nicht eingerichtet".

**Lösung:** Neue Funktion `config.getOwnerSummary()` in `config.js`. Sie wertet alle vier Owner-Quellen aus und gibt zusätzlich zurück, **welche** Quelle gegriffen hat:

| Quelle | Bedeutung |
|---|---|
| `OWNER_NUMBERS` | Nummern aus der `.env` |
| `OWNER_AUTO_SELF` | eigenes Konto automatisch als Owner |
| `OWNER_JIDS` | volle JIDs aus der `.env` |
| `OWNER_LIDS` | LIDs aus der `.env` |
| `keine` | wirklich nichts konfiguriert |

`commands/owner.js` wurde komplett neu geschrieben und unterscheidet jetzt drei Fälle: Nummern vorhanden → vCard-Kontakt(e) werden verschickt; nur LID/eigene JID → der Bot erklärt den tatsächlichen Zustand ehrlich; wirklich nichts → der Bot erklärt, welche Variablen zu setzen sind.

### Fehler B – Owner-Anzeige in `!info` war falsch

Gleiche Ursache, gleiche Lösung. `!info` zeigt jetzt `1 Nummer(n) (OWNER_AUTO_SELF)` bzw. `eigenes Konto (OWNER_AUTO_SELF)` statt fälschlich „nicht eingerichtet". „nicht eingerichtet" erscheint nur noch, wenn wirklich keine Quelle existiert.

### Fehler C – Alias-Konflikt (beim Bauen entdeckt und behoben)

Beim Ausbau von `!about` hatte ich `botinfo` als Alias ergänzt. Der Test `commands-registry.test.js` schlug sofort an: `botinfo: about ↔ info`. Der Alias gehört zu `!info` und wurde dort belassen, aus `about.js` entfernt.

### Fehler D – Gruppen-JID kontaminierte die Level-Profile (beim Bauen entdeckt und behoben)

`getSenderCandidates()` liefert auch `remoteJid` – in einer Gruppe ist das die **Gruppen-JID**, nicht die des Absenders. Dadurch landete die Gruppen-JID in den Aliasen und **alle Mitglieder wurden zu einem einzigen Profil zusammengeführt** (der Test `!top listet die aktivsten Mitglieder` zeigte 1 Eintrag mit 5 Nachrichten statt 3 Einträgen). Lösung: `sanitizeCandidates()` in `lib/leveling.js` filtert ausschließlich auf `@s.whatsapp.net` und `@lid`.

### Fehler E – `displayName` zeigte `+123` für LIDs

`123@lid` ist keine Telefonnummer. Die Funktion gab trotzdem `+123` zurück. Jetzt wird die `+Nummer`-Form nur noch für `@s.whatsapp.net` verwendet, LIDs fallen auf `Unbekannt` zurück.

### Vollständiges Audit der bestehenden Befehle

Ich habe alle 48 bestehenden Befehle systematisch geprüft: 6 Argument-Varianten × 4 Kontexte (Gruppe, DM, Owner, Fremder) = **1152 Aufrufe**. Ergebnis: **0 Exceptions, 0 Handler-Fehler, 0 stumme Nicht-Antworten.** Außer den beiden Owner-Anzeige-Fehlern gab es keine weiteren Defekte.

**Wichtig zu Punkt 1 deiner Aufgabe:** Der Bot reagiert sowohl auf Nachrichten von dir als auch auf Nachrichten anderer Gruppenmitglieder. Das war bereits funktionsfähig und ist durch die neuen Tests (u. a. „non-owner reaction") zusätzlich abgesichert. Es wurde **keine** bestehende Funktion entfernt.

---

## Frage 2: Welche neuen Funktionen wurden gebaut?

### Level- und Ranking-System (`lib/leveling.js`, ~500 Zeilen)

- **XP für jede Nachricht** – auch für Nachrichten ohne Befehl. Die XP-Vergabe läuft vor der Prefix-Erkennung, also bevor der Bot entscheidet, ob es ein Befehl ist.
- **Pro WhatsApp-Gruppe getrennt** – jede Gruppe hat ihre eigene Rangliste, DMs haben eine eigene.
- **Level steigen automatisch** nach einer Dreieckskurve: `xpForLevel(n) = 100 · n · (n+1) / 2`. Konkret: L1 = 100 XP, L2 = 300, L3 = 600, L4 = 1000, L5 = 1500, L10 = 5500. Maximal Level 500.
- **Automatische Glückwunsch-Nachricht** in der Gruppe bei jedem Level-Up, mit wechselnden Texten aus `lib/personality.js`.
- **XP überleben Neustarts** – gespeichert in `data/state.json` über den bestehenden JSON-Store.

### Neue Befehle

| Befehl | Aliase | Funktion |
|---|---|---|
| `!rank [@user]` | `rang`, `xp`, `me` | Eigenes Level, XP, Platz, Fortschrittsbalken, XP bis zum nächsten Level |
| `!top [Anzahl]` | `leaderboard`, `rangliste`, `bestenliste`, `best` | Top 10 (bis 50) der aktivsten Mitglieder, mit 🥇🥈🥉 |
| `!level [@user]` | `lvl`, `stufe` | Kurzfassung: Level, Titel, Balken, XP, Nachrichten |
| `!profile [@user]` | `profil`, `spielerprofil`, `card` | Ausführliches Spielerprofil im Rahmen |
| `!daily` | `täglich`, `taeglich`, `bonus` | Täglicher Bonus (150 XP, einmal pro 24 h) |
| `!resetxp @user` | `xpreset`, `resetrank` | Setzt eine Person zurück (nur Owner, nur Gruppe) |
| `!joke` | `witz`, `scherz` | Flachwitz |
| `!fact` | `fakt`, `funfact` | Fun Fact |

`!resetxp` verlangt zwingend ein Ziel – ein versehentliches Zurücksetzen der ganzen Gruppe ist nicht möglich. Vor dem Zurücksetzen werden die alten Werte angezeigt.

### Spam-Schutz gegen künstliches XP-Farmen (drei unabhängige Schichten)

1. **Cooldown** – standardmäßig 20 Sekunden zwischen zwei XP-Vergaben pro Person und Gruppe.
2. **Duplikat-Erkennung** – derselbe Text (normalisiert, per FNV-1a gehasht) bringt innerhalb von 10 Minuten keine XP.
3. **Stunden-Cap** – maximal 600 XP pro Stunde und Person.

Zusätzlich: Nachrichten unter 4 Zeichen bringen keine XP, und pro Nachricht sind maximal 25 XP möglich.

### Charakter (`lib/personality.js`)

Eigene Persönlichkeit: leicht frech, selbstbewusst, manchmal provokant – **aber nie beleidigend**. Alles auf Deutsch, ohne KI-Anbindung, ohne Netzwerkzugriff. Der Bot hat jetzt eigene Sprüche für Level-Ups, unbekannte Befehle, Fehlermeldungen, Witze und Fun Facts.

### `!about` ausgebaut

Sechs Abschnitte: Wer ich bin / Wie ich gebaut bin / Meine Geschichte / Mein Entwickler / Was ich kann / Was ich nicht kann. Der GitHub-Link erscheint nur, wenn `config.repoUrl` gesetzt ist – sonst steht dort ehrlich „nicht öffentlich verlinkt".

### Was unverändert blieb

Design, Präfix, alle bestehenden 48 Befehle, die Menü-Struktur (nur um die Kategorie „Level" mit 🏆 ergänzt) und das Speicherformat. Der Store wurde nur um einen `levels`-Zweig pro Chat erweitert.

---

## Frage 3: Welcher kostenlose Server wurde gefunden?

Ich habe die üblichen Kandidaten geprüft – und die meisten sind **keine** echte Dauerlösung:

| Anbieter | Urteil |
|---|---|
| **Oracle Cloud Always Free** | ✅ **Die einzige ernsthafte Option.** A1.Flex mit 2 OCPU / 12 GB RAM / 200 GB Block Storage, dauerhaft kostenlos, kein Ablaufdatum. Node.js, Baileys und Dauerprozesse laufen problemlos. |
| Render Free | ❌ Unbrauchbar. Nach 15 Minuten Inaktivität wird der Dienst schlafen gelegt, und das Dateisystem ist flüchtig – die WhatsApp-Session und die XP wären nach jedem Neustart weg. |
| Fly.io | ❌ Kein echter Always-Free-Tarif mehr. |
| Koyeb | ❌ Free-Tier stark eingeschränkt, kein Dauerbetrieb garantiert. |
| Railway | ❌ Nur Testguthaben, kein dauerhaftes Free-Tier. |
| Heroku | ❌ Free-Tier 2022 abgeschafft. |
| AWS Free Tier | ❌ Nur 12 Monate, danach kostenpflichtig. |
| Google Cloud e2-micro | ⚠️ Dauerhaft kostenlos möglich, aber geografisch weit entfernt und mit Netzwerk-/Traffic-Grenzen. Als Ausweichoption genannt. |

**Empfehlung: Oracle Cloud Always Free.**

### Die Falle, die du kennen musst

Oracle hat eine **Idle-Reclamation-Policy**. Eine A1.Flex-Instanz gilt als „ungenutzt" und kann zurückgeholt werden, wenn sie **7 Tage lang** gleichzeitig:
- CPU-Auslastung im 95. Perzentil unter 20 %,
- Netzwerkauslastung unter 20 %,
- Speicherauslastung unter 20 %

bleibt. Ein WhatsApp-Bot ist genau so ein Fall: Er wartet die meiste Zeit auf Nachrichten. Drei ehrliche Gegenmaßnahmen stehen in `DEPLOYMENT.md`:
1. Eine kleine Dauerlast erzeugen (z. B. ein Cronjob, der regelmäßig eine minimale Rechenoperation ausführt).
2. Speicher dauerhaft belegen (z. B. ein Prozess, der ~3 GB hält).
3. Regelmäßig Netzwerkverkehr erzeugen.

Das ist kein Bug, sondern eine dokumentierte Richtlinie – ich nenne sie hier, damit du nicht in 7 Tagen überrascht wirst.

---

## Frage 4: Ist SyrakBot dort schon eingerichtet?

**Nein.**

Ich habe **keinen** Server eingerichtet, weil ich es nicht konnte. Für ein Oracle-Cloud-Konto sind drei Dinge nötig, die nur du hast:

1. Deine E-Mail-Adresse (Bestätigungslink)
2. Deine Telefonnummer (SMS-Code)
3. Eine Kreditkarte oder ein PayPal-Konto zur Identitätsprüfung (es wird nichts abgebucht, aber ohne diese Prüfung gibt es kein Konto)

Ich habe stattdessen alles vorbereitet, damit du es in etwa 30 Minuten selbst erledigen kannst:
- `DEPLOYMENT.md` Abschnitt **10c „Oracle Always Free – Schritt für Schritt"** – von der Kontoeinrichtung über die Instanz bis zum fertigen Bot, inklusive kompletter Bash-Befehle.
- `ecosystem.config.js` für PM2 (Auto-Restart).
- `.env.example` mit allen Variablen inklusive der neuen `XP_*`-Einstellungen.
- Eine Checkliste am Ende von `DEPLOYMENT.md` für den 24/7-Betrieb.

---

## Frage 5: Läuft der Bot wirklich 24/7?

**Nein – und ich habe es nicht behauptet.**

Ich habe **nicht** getestet, ob der Bot 24/7 läuft, weil es ohne Server nichts zu testen gibt. Was ich getestet habe, sind die Code-Pfade, die dafür nötig sind:

- ✅ **Persistenz:** Der Test „persistence across reopen()" in `test/leveling.test.js` schließt den Store, öffnet ihn neu und prüft, dass XP und Level unverändert sind. Das ist der Mechanismus, der nach einem Neustart greift.
- ✅ **PM2-Konfiguration:** `ecosystem.config.js` ist vorhanden und setzt `autorestart: true`.
- ✅ **Autostart-Dokumentation:** `pm2 startup` + `pm2 save` sind in `DEPLOYMENT.md` beschrieben.
- ❌ **Nicht getestet:** ob PM2 auf einem echten Server nach einem echten Reboot den Bot wieder hochbringt.
- ❌ **Nicht getestet:** ob Oracle die Instanz nach 7 Tagen Idle zurückholt.

Der Unterschied ist wichtig: Der Code ist bereit für 24/7, aber „bereit" ist nicht „läuft". Wenn du willst, dass ich es verifiziere, brauche ich Zugang zu einer laufenden Instanz – dann teste ich Reboot und Persistenz wirklich.

---

## Frage 6: Was musst du noch tun?

1. **Oracle-Cloud-Konto anlegen** – mit deiner E-Mail, deiner Telefonnummer und Kreditkarte/PayPal zur Identitätsprüfung. Es wird nichts abgebucht.
2. **Budget-Warnung auf 1 € setzen** – in der Oracle-Konsole unter „Billing → Budgets". Damit merkst du sofort, falls doch etwas kostenpflichtig wird.
3. **Instanz erstellen** – A1.Flex, 2 OCPU, 12 GB RAM, Ubuntu 22.04, 200 GB Block Storage. Anleitung: `DEPLOYMENT.md` Abschnitt 10c.
4. **Ports freigeben** – in der Oracle-Security-List und in `ufw`.
5. **Setup-Skript ausführen** – die Bash-Blöcke aus `DEPLOYMENT.md` Abschnitt 10c der Reihe nach.
6. **QR-Code einmal scannen** – mit dem WhatsApp-Konto des Bots. Das ist der einzige Schritt, den niemand für dich machen kann.
7. **Gegen Idle-Reclamation absichern** – eine der drei Maßnahmen aus `DEPLOYMENT.md` umsetzen.
8. **Selbst verifizieren:**
   ```
   sudo reboot
   # 2 Minuten warten, dann per SSH wieder verbinden:
   pm2 status
   ```
   Danach in WhatsApp `!rank` schicken. Wenn dieselben XP wie vorher erscheinen, funktioniert die Persistenz. Wenn PM2 den Bot automatisch gestartet hat, funktioniert der Autostart.

**Sicherheit – drei Regeln, die du einhalten musst:**
- `auth_info/` (die WhatsApp-Session) und `.env` niemals veröffentlichen oder in ein Repo committen. Beide stehen in `.gitignore`.
- Die Session nur sicher übertragen (z. B. per `scp`), niemals per Chat oder E-Mail.
- **Niemals zwei Instanzen mit derselben Session** betreiben. Das führt zu Verbindungsabbrüchen und im schlimmsten Fall zur Sperrung der Nummer.

---

## Kurzfassung

| Frage | Antwort |
|---|---|
| 1. Fehler behoben? | `!owner` und `!info` zeigen den Owner jetzt korrekt an (Ursache: nur `ownerNumbers` geprüft). Audit über 1152 Aufrufe: keine weiteren Defekte. |
| 2. Neue Funktionen? | Level-System mit 6 Befehlen, Charakter-Modul, ausgebautes `!about`, `!joke`, `!fact`. |
| 3. Freier Server? | Oracle Cloud Always Free (2 OCPU / 12 GB / 200 GB) – die einzige seriöse Dauerlösung, mit Idle-Reclamation-Falle. |
| 4. Dort eingerichtet? | **Nein.** Kontoerstellung braucht deine E-Mail, Telefonnummer und Karte. Alles andere ist vorbereitet. |
| 5. Wirklich 24/7? | **Nicht getestet.** Code-Pfade getestet, echter Serverbetrieb nicht. |
| 6. Was noch tun? | Oracle-Konto, Instanz, Setup-Skript, QR-Code scannen, Budget-Warnung, Reboot-Test. |
