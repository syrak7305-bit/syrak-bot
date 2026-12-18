'use strict';

/**
 * ============================================================================
 *  SyrakBot 3.0 – Zentrale Konfiguration
 * ============================================================================
 *
 *  Alle Werte lassen sich über Umgebungsvariablen setzen (empfohlen) oder hier
 *  als Standard hinterlegen. Umgebungsvariablen haben immer Vorrang.
 *
 *  Secrets (Owner-Nummern, API-Keys) gehören NICHT in Git, sondern in eine
 *  `.env`-Datei oder in die Server-Konfiguration (PM2/systemd/Docker).
 *  Eine Vorlage liegt in `.env.example`.
 *
 *  Die Datei lädt beim Start automatisch `./.env`, ohne gesetzte
 *  Umgebungsvariablen zu überschreiben.
 */

const path = require('path');
const { loadEnv } = require('./lib/env');

// .env laden, bevor irgendein Wert gelesen wird
loadEnv();

/**
 * "a, b ,c" → ['a','b','c']
 *
 * @param {string|undefined} value
 * @param {string[]} fallback
 * @returns {string[]}
 */
function toList(value, fallback = []) {
  if (value === undefined || value === null || String(value).trim() === '') return fallback;

  return String(value)
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean);
}

/**
 * "true"/"1"/"ja"/"on" → true
 *
 * @param {string|undefined} value
 * @param {boolean} fallback
 * @returns {boolean}
 */
function toBool(value, fallback) {
  if (value === undefined || value === null || value === '') return fallback;
  return ['1', 'true', 'yes', 'on', 'ja', 'an'].includes(String(value).toLowerCase());
}

/**
 * Zahl aus Env lesen, mit Fallback bei ungültigen Eingaben.
 *
 * @param {string|undefined} value
 * @param {number} fallback
 * @param {number} min
 * @returns {number}
 */
function toNumber(value, fallback, min = 0) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < min) return fallback;
  return parsed;
}

/**
 * Entfernt alles außer Ziffern.
 *
 * @param {string} value
 * @returns {string}
 */
function digitsOnly(value) {
  return String(value || '').replace(/\D/g, '');
}

const dataDir = process.env.DATA_DIR || './data';

const config = {
  /* ------------------------------------------------------------------ */
  /*  Identität                                                          */
  /* ------------------------------------------------------------------ */

  /** Version – wird in !about / !status angezeigt */
  version: '4.0.0',

  /** Anzeigename des Bots */
  botName: (process.env.BOT_NAME || 'SyrakBot').trim(),

  /** Kurzbeschreibung des Projekts (für !owner / Dashboard) */
  description: (
    process.env.BOT_DESCRIPTION ||
    'Modularer WhatsApp-Bot mit KI-Chatmodus, Control Center und konfigurierbarem Owner-Profil.'
  ).trim(),

  /** Befehlspräfix */
  prefix: process.env.BOT_PREFIX || '!',

  /**
   * Owner-Nummern im internationalen Format, ohne "+", ohne Leerzeichen.
   * Beispiel: OWNER_NUMBERS=4915112345678
   */
  ownerNumbers: toList(process.env.OWNER_NUMBERS, []),

  /**
   * Zusätzliche Owner-Identitäten als LID (`…@lid`).
   * WhatsApp verwendet in Gruppen zunehmend LIDs statt Telefonnummern.
   * Wenn der Owner in Gruppen nicht erkannt wird, hier die LID eintragen.
   */
  ownerLids: toList(process.env.OWNER_LIDS, []),

  /**
   * Zusätzliche Owner-Identitäten als vollständige JID.
   * Erlaubt beide Formen: `4915112345678@s.whatsapp.net` und `123456789@lid`.
   * Praktisch, wenn man die JID direkt aus den Logs kennt.
   */
  ownerJids: toList(process.env.OWNER_JIDS, []),

  /**
   * Ländervorwahl für nationale Nummern.
   * `0151 12345678` wird damit zu `4915112345678`.
   */
  defaultCountryCode: digitsOnly(process.env.DEFAULT_COUNTRY_CODE || '49') || '49',

  /**
   * Das eigene WhatsApp-Konto (die Nummer, mit der der Bot verbunden ist)
   * gilt automatisch als Owner.
   *
   * Das ist der Normalfall: Der Bot läuft auf dem Konto seines Besitzers.
   * Ohne diese Automatik müsste man die eigene Nummer zusätzlich in
   * `OWNER_NUMBERS` eintragen – und genau daran ist 3.0 gescheitert.
   */
  ownerAutoSelf: toBool(process.env.OWNER_AUTO_SELF, true),

  /** Name in der Kontaktkarte von !owner */
  ownerDisplayName: process.env.OWNER_NAME || 'SyrakBot Owner',

  /** Kontakt für !support (z. B. eine Nummer oder ein Link) */
  supportContact: process.env.SUPPORT_CONTACT || '',

  /** Repository-Link für !about */
  repoUrl: process.env.REPO_URL || 'https://github.com/syrak7305-bit/syrak-bot',

  /**
   * Eigene Owner-Profil-Konfiguration (JSON).
   *
   * Alle Angaben für `!owner` (Über mich, Projekte, Vision …) kommen aus dieser
   * Datei. Fehlt sie, werden nur die sicheren Standardwerte verwendet
   * (Anzeigename + Rolle) – es werden niemals persönliche Daten erfunden.
   *
   * Die Datei gehört nicht ins Repository: `config/owner.json` ist gitignored,
   * eine Vorlage liegt unter `config/owner.example.json`.
   */
  ownerProfileFile: process.env.OWNER_PROFILE_FILE || path.join(__dirname, 'config', 'owner.json'),

  /* ------------------------------------------------------------------ */
  /*  Gruppen-Betrieb                                                    */
  /* ------------------------------------------------------------------ */

  /** Leer = alle Gruppen. Gefüllt = nur diese (JID oder reine Zahl). */
  allowedGroups: toList(process.env.ALLOWED_GROUPS, []),

  /** Gruppen, in denen der Bot komplett stumm bleibt */
  blockedGroups: toList(process.env.BLOCKED_GROUPS, []),

  /** Bot reagiert nur auf Nachrichten mit Präfix */
  prefixRequired: toBool(process.env.PREFIX_REQUIRED, true),

  /** Auf unbekannte Befehle antworten */
  replyToUnknownCommands: toBool(process.env.REPLY_TO_UNKNOWN_COMMANDS, true),

  /* ------------------------------------------------------------------ */
  /*  Rate-Limiting                                                      */
  /* ------------------------------------------------------------------ */

  /** Mindestabstand zwischen zwei Befehlen desselben Nutzers (ms) */
  commandCooldownMs: toNumber(process.env.COMMAND_COOLDOWN_MS, 3000),

  /** Owner sind vom Cooldown ausgenommen */
  ownerBypassCooldown: toBool(process.env.OWNER_BYPASS_COOLDOWN, true),

  /** Maximale Anzahl Mentions für !tagall */
  maxTagCount: toNumber(process.env.MAX_TAG_COUNT, 100, 1),

  /** Maximale Laufzeit eines einzelnen Befehls (ms) */
  commandTimeoutMs: toNumber(process.env.COMMAND_TIMEOUT_MS, 30000, 1000),

  /* ------------------------------------------------------------------ */
  /*  Level- und Ranking-System                                          */
  /* ------------------------------------------------------------------ */

  /** Level-System aktiv? */
  xpEnabled: toBool(process.env.XP_ENABLED, true),

  /** Grund-XP pro Nachricht (vor Bonus) */
  xpPerMessage: toNumber(process.env.XP_PER_MESSAGE, 10, 1),

  /**
   * Mindestabstand zwischen zwei XP-Vergaben pro Nutzer und Chat (ms).
   * Verhindert, dass jemand in einer Minute ein ganzes Level farmt.
   */
  xpCooldownMs: toNumber(process.env.XP_COOLDOWN_MS, 20000, 0),

  /** Nachrichten k\u00fcrzer als das bekommen kein XP (z. B. "ok", "lol") */
  xpMinLength: toNumber(process.env.XP_MIN_LENGTH, 4, 1),

  /** Obergrenze pro Nutzer und Chat innerhalb einer Stunde */
  xpHourlyCap: toNumber(process.env.XP_HOURLY_CAP, 600, 0),

  /** Maximale XP f\u00fcr eine einzelne Nachricht (Deckel f\u00fcr Langtexte) */
  xpMaxPerMessage: toNumber(process.env.XP_MAX_PER_MESSAGE, 25, 1),

  /** Level-Up automatisch in den Chat schreiben */
  xpAnnounceLevelUp: toBool(process.env.XP_ANNOUNCE_LEVEL_UP, true),

  /** Bonus-XP f\u00fcr !daily */
  xpDailyBonus: toNumber(process.env.XP_DAILY_BONUS, 150, 0),

  /** Wie viele Eintr\u00e4ge !top standardm\u00e4\u00dfig zeigt */
  xpTopLimit: toNumber(process.env.XP_TOP_LIMIT, 10, 1),

  /* ------------------------------------------------------------------ */
  /*  Verbindung / Session                                               */
  /* ------------------------------------------------------------------ */

  /** Ordner für die WhatsApp-Session (nicht einchecken!) */
  sessionDir: process.env.SESSION_DIR || './auth_info',

  /** pino-Log-Level */
  logLevel: process.env.LOG_LEVEL || 'info',

  /** Immer online erscheinen */
  markOnlineOnConnect: toBool(process.env.MARK_ONLINE, true),

  /** Kompletten Chatverlauf synchronisieren (mehr RAM) */
  syncFullHistory: toBool(process.env.SYNC_FULL_HISTORY, false),

  /** Wartezeit zwischen Reconnect-Versuchen */
  reconnectBaseDelayMs: toNumber(process.env.RECONNECT_BASE_DELAY_MS, 2000, 500),

  /** Maximales Reconnect-Intervall */
  reconnectMaxDelayMs: toNumber(process.env.RECONNECT_MAX_DELAY_MS, 60000, 5000),

  /** Timeout für WhatsApp-Queries */
  defaultQueryTimeoutMs: toNumber(process.env.QUERY_TIMEOUT_MS, 60000, 5000),

  /** Gruppen-Metadaten-Cache (ms) */
  groupMetadataCacheMs: toNumber(process.env.GROUP_CACHE_MS, 60000, 0),

  /**
   * Eigene Nachrichten verarbeiten?
   *
   * true (Standard): Der Bot verarbeitet auch Nachrichten des eigenen Kontos.
   * Das ist der Normalfall, weil der Bot auf dem Konto seines Besitzers läuft –
   * nur so kann der Owner vom eigenen Handy aus Befehle senden.
   *
   * Nachrichten, die der Bot selbst gesendet hat, werden über die
   * Nachrichten-ID **und** über einen Text-Abgleich erkannt und übersprungen.
   * Damit ist eine Antwort-Schleife ausgeschlossen.
   */
  processOwnMessages: toBool(process.env.PROCESS_OWN_MESSAGES, true),

  /** Auch `append`-Events (Offline-Historie) verarbeiten */
  processAppend: toBool(process.env.PROCESS_APPEND, false),

  /**
   * Baileys soll eigene Events emittieren.
   *
   * Wird gebraucht, damit Nachrichten, die vom Handy des Owners gesendet
   * werden, beim Bot ankommen (Multi-Device).
   */
  emitOwnEvents: toBool(process.env.EMIT_OWN_EVENTS, true),

  /* ------------------------------------------------------------------ */
  /*  Daten / Persistenz                                                 */
  /* ------------------------------------------------------------------ */

  /** Verzeichnis für Laufzeitdaten (gitignored) */
  dataDir,

  /** Zustandsdatei (Chat-Modus, Regeln, Erinnerungen …) */
  stateFile: process.env.STATE_FILE || path.join(dataDir, 'state.json'),

  /** Lock-Datei gegen Doppelstart */
  lockFile: process.env.LOCK_FILE || path.join(dataDir, 'bot.lock'),

  /* ------------------------------------------------------------------ */
  /*  Überwachung                                                        */
  /* ------------------------------------------------------------------ */

  /** Intervall der Speicherprüfung (ms) */
  memoryCheckIntervalMs: toNumber(process.env.MEMORY_CHECK_INTERVAL_MS, 5 * 60 * 1000, 10000),

  /** Ab dieser RSS-Größe wird gewarnt */
  memoryWarnBytes: toNumber(process.env.MEMORY_WARN_MB, 512, 64) * 1024 * 1024,

  /* ------------------------------------------------------------------ */
  /*  KI (austauschbar)                                                  */
  /* ------------------------------------------------------------------ */

  ai: {
    /** openai | ollama | none */
    provider: (process.env.AI_PROVIDER || 'none').toLowerCase(),

    /** Basis-URL der OpenAI-kompatiblen API */
    baseUrl:
      process.env.AI_BASE_URL ||
      (process.env.AI_PROVIDER === 'ollama' ? 'http://127.0.0.1:11434/v1' : 'https://api.openai.com/v1'),

    /** API-Key – ausschließlich aus der Umgebung! */
    apiKey: process.env.AI_API_KEY || '',

    /** Modellname */
    model: process.env.AI_MODEL || '',

    /** Maximale Antwortlänge in Tokens */
    maxTokens: toNumber(process.env.AI_MAX_TOKENS, 400, 32),

    /** Kreativität (0–2) */
    temperature: (() => {
      const value = Number(process.env.AI_TEMPERATURE);
      return Number.isFinite(value) && value >= 0 && value <= 2 ? value : 0.7;
    })(),

    /** Timeout pro Anfrage (ms) */
    timeoutMs: toNumber(process.env.AI_TIMEOUT_MS, 30000, 2000),

    /**
     * Modell für Sprachnachrichten-Transkription (OpenAI-kompatible
     * `/audio/transcriptions`-API, z. B. `whisper-1`).
     *
     * Leer = Transkription deaktiviert. Ohne diesen Wert bleibt der Bot
     * voll funktionsfähig und antwortet bei Sprachnachrichten ehrlich, dass
     * die Analyse nicht konfiguriert ist.
     */
    transcribeModel: process.env.AI_TRANSCRIBE_MODEL || '',

    /** Maximale Größe einer Sprachnachricht in Bytes (Standard 16 MB) */
    voiceMaxBytes: toNumber(process.env.AI_VOICE_MAX_BYTES, 16 * 1024 * 1024, 1024),
  },

  /* ------------------------------------------------------------------ */
  /*  Control Center (Web-Dashboard)                                     */
  /* ------------------------------------------------------------------ */

  dashboard: {
    /** Dashboard aktiv? (Standard: an, nur lokal erreichbar) */
    enabled: toBool(process.env.DASHBOARD_ENABLED, true),

    /** Bind-Adresse. 127.0.0.1 = nur lokal; 0.0.0.0 = im Netzwerk erreichbar */
    host: process.env.DASHBOARD_HOST || '127.0.0.1',

    /** Port des Dashboards */
    port: (() => {
      const value = Number(process.env.DASHBOARD_PORT);
      return Number.isInteger(value) && value >= 1 && value <= 65535 ? value : 3000;
    })(),

    /**
     * Zugangstoken. Leer = beim Start wird ein zufälliges Token erzeugt und
     * nach `data/dashboard-token` geschrieben (Rechte 0600). Secrets gehören
     * ausschließlich in die Umgebung, nie ins Repository.
     */
    token: process.env.DASHBOARD_TOKEN || '',

    /** Intervall für Live-Updates per SSE (ms) */
    streamIntervalMs: toNumber(process.env.DASHBOARD_STREAM_INTERVAL_MS, 2000, 500),
  },

  /* ------------------------------------------------------------------ */
  /*  Chat-Modus                                                         */
  /* ------------------------------------------------------------------ */

  chatMode: {
    /**
     * Standard-Zustand, wenn ein Chat noch nie umgeschaltet wurde:
     *   off  – überall aus (muss mit !chat on aktiviert werden)
     *   dm   – im Privatchat an, in Gruppen aus  (Standard)
     *   all  – überall an
     */
    defaultMode: (process.env.CHAT_MODE_DEFAULT || 'dm').toLowerCase(),

    /** Mindestabstand zwischen zwei KI-Antworten pro Chat (ms) */
    cooldownMs: toNumber(process.env.CHAT_COOLDOWN_MS, 8000, 0),

    /** Maximale KI-Antworten pro Chat und Stunde */
    maxPerHour: toNumber(process.env.CHAT_MAX_PER_HOUR, 30, 1),

    /** Zusätzliche Anreden, auf die der Bot in Gruppen hört */
    aliases: toList(process.env.CHAT_ALIASES, []),

    /** Eigenes System-Prompt (überschreibt den Standard) */
    systemPrompt: process.env.AI_SYSTEM_PROMPT || '',
  },

  /* ------------------------------------------------------------------ */
  /*  Erinnerungen                                                       */
  /* ------------------------------------------------------------------ */

  reminders: {
    /** Maximale Anzahl offener Erinnerungen pro Chat */
    maxPerChat: toNumber(process.env.REMINDERS_MAX_PER_CHAT, 20, 1),
  },

  /* ------------------------------------------------------------------ */
  /*  Begrüßung / Abschied                                               */
  /* ------------------------------------------------------------------ */

  welcome: {
    defaultWelcome:
      process.env.WELCOME_TEXT ||
      '👋 Willkommen {user} in *{group}*! Du bist Mitglied Nummer {count}.',
    defaultGoodbye:
      process.env.GOODBYE_TEXT || '👋 {user} hat *{group}* verlassen. Alles Gute!',
    /** Verzögerung, bevor die Nachricht rausgeht (ms) */
    delayMs: toNumber(process.env.WELCOME_DELAY_MS, 2000, 0),
  },

  /* ------------------------------------------------------------------ */
  /*  Feature-Einstellungen                                              */
  /* ------------------------------------------------------------------ */

  /** Sprache für !wiki / !define */
  wikiLang: (process.env.WIKI_LANG || 'de').toLowerCase(),

  /** Standard-Sprache für !weather */
  weatherLang: (process.env.WEATHER_LANG || 'de').toLowerCase(),

  /** Zeitzone für Zeitangaben */
  timeZone: process.env.TIME_ZONE || 'Europe/Berlin',

  /** Sticker-Metadaten */
  sticker: {
    packName: process.env.STICKER_PACK || 'SyrakBot',
    author: process.env.STICKER_AUTHOR || 'Syrak',
    /** Maximale Kantenlänge in px (WhatsApp erlaubt max. 512) */
    size: toNumber(process.env.STICKER_SIZE, 512, 64),
    /** WebP-Qualität (0–100) */
    quality: toNumber(process.env.STICKER_QUALITY, 80, 10),
    /** WhatsApp-Limit für Sticker in Bytes (1 MB) */
    maxBytes: 1024 * 1024,
  },
};

/* ---------------------------------------------------------------------- */
/*  Normalisierung der Owner-Nummern                                       */
/* ---------------------------------------------------------------------- */

// "+49 151 12345678", "0151 12345678", "0049…" → immer "4915112345678".
// Dadurch sind Vergleiche, Kontaktkarten und Logs einheitlich.
config.ownerNumbers = config.ownerNumbers.map(normalizePhone).filter(Boolean);

/* ---------------------------------------------------------------------- */
/*  Validierung                                                            */
/* ---------------------------------------------------------------------- */

if (!config.botName) {
  throw new Error('Konfiguration ungültig: BOT_NAME darf nicht leer sein.');
}

if (typeof config.prefix !== 'string' || config.prefix.length === 0) {
  throw new Error('Konfiguration ungültig: BOT_PREFIX darf nicht leer sein.');
}

if (config.prefix.length > 3) {
  console.warn('[config] Warnung: Ein Präfix mit mehr als 3 Zeichen ist unpraktisch.');
}

if (!Number.isFinite(config.commandCooldownMs)) {
  config.commandCooldownMs = 3000;
}

if (!['off', 'dm', 'all'].includes(config.chatMode.defaultMode)) {
  config.chatMode.defaultMode = 'dm';
}

/* ---------------------------------------------------------------------- */
/*  Hilfsfunktionen                                                        */
/* ---------------------------------------------------------------------- */

/**
 * Ist eine Gruppen-JID in einer Liste (JID oder reine Zahl) enthalten?
 *
 * @param {string} jid
 * @param {string[]} list
 * @returns {boolean}
 */
function jidInList(jid, list) {
  if (!jid || !Array.isArray(list) || list.length === 0) return false;

  const numeric = digitsOnly(stripDevice(jid));

  return list.some((entry) => {
    const entryString = String(entry).trim();
    if (entryString === jid) return true;
    return numeric !== '' && digitsOnly(stripDevice(entryString)) === numeric;
  });
}

/**
 * Darf die Gruppe bedient werden?
 *
 * @param {string} chatId
 * @returns {boolean}
 */
function isGroupAllowed(chatId) {
  if (jidInList(chatId, config.blockedGroups)) return false;
  if (config.allowedGroups.length === 0) return true;
  return jidInList(chatId, config.allowedGroups);
}

/**
 * Gehört eine Nummer/JID zum Bot-Owner?
 *
 * Prüft Telefonnummern **und** LIDs, weil WhatsApp in Gruppen je nach
 * Einstellung nur die LID liefert.
 *
 * @param {string} jid
 * @returns {boolean}
 */
/**
 * Entfernt eine Gerätekennung aus dem JID-Nutzerteil.
 *
 * Baileys liefert gelegentlich `4915111111111:12@s.whatsapp.net`.
 * Für Vergleiche zählt nur die Nummer bzw. die LID.
 *
 * @param {string} jid
 * @returns {string}
 */
function stripDevice(jid) {
  return String(jid).trim().split('@')[0].split(':')[0];
}

/**
 * Normalisiert eine Telefonnummer auf die reine internationale Ziffernform.
 *
 * Beispiele (Standard-Ländervorwahl 49):
 *   "+49 151 12345678"     → 4915112345678
 *   "0049 151 12345678"    → 4915112345678
 *   "0151 12345678"        → 4915112345678
 *   "+49 (0) 151 12345678" → 4915112345678
 *   "4915112345678:12@s.whatsapp.net" → 4915112345678
 *
 * @param {string} value
 * @returns {string}
 */
function normalizePhone(value) {
  let digits = digitsOnly(stripDevice(value));
  if (!digits) return '';

  const countryCode = config.defaultCountryCode || '49';

  // Internationale Amtskennzahl "00" → entfernen
  if (digits.startsWith('00')) {
    digits = digits.slice(2);
  }

  if (digits.startsWith(`${countryCode}0`)) {
    // "+49 (0) 163 …" → die eingeklammerte Null entfernen
    digits = countryCode + digits.slice(countryCode.length + 1);
  } else if (digits.startsWith('0')) {
    // Nationale Schreibweise "0163 …" → Ländervorwahl davor
    digits = countryCode + digits.slice(1);
  }

  return digits;
}

/**
 * Ist die JID eine Telefonnummer (PN)?
 *
 * @param {string} jid
 * @returns {boolean}
 */
function isPhoneJid(jid) {
  const value = String(jid || '').trim();
  if (!value) return false;
  return !value.includes('@') || value.endsWith('@s.whatsapp.net') || value.endsWith('@c.us');
}

/**
 * Ist die JID eine LID (`…@lid`)?
 *
 * @param {string} jid
 * @returns {boolean}
 */
function isLidJid(jid) {
  return String(jid || '').trim().endsWith('@lid');
}

/**
 * Bezeichnen zwei JIDs dieselbe Kennung? Gerätekennungen (`:12`) werden
 * ignoriert.
 *
 * @param {string} a
 * @param {string} b
 * @returns {boolean}
 */
function sameJid(a, b) {
  const left = String(a || '').trim();
  const right = String(b || '').trim();
  if (!left || !right) return false;
  if (left === right) return true;

  const digitsA = digitsOnly(stripDevice(left));
  const digitsB = digitsOnly(stripDevice(right));
  return digitsA !== '' && digitsA === digitsB;
}

/**
 * Eigene JIDs des Bot-Kontos (Nummer + LID).
 *
 * Wird beim Start aus den WhatsApp-Credentials gefüllt. Damit gilt das eigene
 * Konto automatisch als Owner (`OWNER_AUTO_SELF`).
 *
 * @type {string[]}
 */
const selfJids = [];

/**
 * Registriert die eigenen JIDs des Bot-Kontos.
 *
 * @param {string[]|string} jids
 * @returns {string[]}
 */
function registerSelfJids(jids) {
  const list = Array.isArray(jids) ? jids : [jids];

  for (const jid of list) {
    if (!jid) continue;
    const value = String(jid).trim();
    if (!value) continue;
    if (!selfJids.some((entry) => sameJid(entry, value))) selfJids.push(value);
  }

  return [...selfJids];
}

/**
 * @returns {string[]} Kopie der registrierten eigenen JIDs
 */
function getSelfJids() {
  return [...selfJids];
}

/**
 * Ersetzt die registrierten eigenen JIDs (für Tests).
 *
 * @param {string[]} jids
 * @returns {string[]}
 */
function setSelfJids(jids) {
  selfJids.length = 0;
  return registerSelfJids(jids || []);
}

/**
 * Gehört eine Nummer/JID zum Bot-Owner?
 *
 * Reihenfolge:
 *   1. eigenes Bot-Konto (OWNER_AUTO_SELF, Standard an)
 *   2. explizite JIDs (OWNER_JIDS)
 *   3. Telefonnummern (OWNER_NUMBERS, normalisiert)
 *   4. LIDs (OWNER_LIDS)
 *
 * @param {string} jid
 * @returns {boolean}
 */
function isOwnerJid(jid) {
  if (!jid) return false;

  const value = String(jid).trim();
  if (!value) return false;

  // 1. Eigenes Konto
  if (config.ownerAutoSelf && selfJids.some((self) => sameJid(self, value))) return true;

  // 2. Explizit konfigurierte JIDs
  if (config.ownerJids.some((entry) => sameJid(entry, value))) return true;

  // 3. Telefonnummern – nur für Telefon-JIDs vergleichen, damit eine LID
  //    nicht versehentlich mit einer Nummer kollidiert.
  if (isPhoneJid(value)) {
    const numeric = normalizePhone(value);
    if (numeric && config.ownerNumbers.some((owner) => normalizePhone(owner) === numeric)) {
      return true;
    }
  }

  // 4. LIDs
  return config.ownerLids.some((lid) => sameJid(lid, value));
}

/**
 * Alle Telefonnummern, die als Owner gelten \u2013 inklusive des eigenen Kontos.
 *
 * `OWNER_NUMBERS` ist nur eine von mehreren Quellen. Wer `OWNER_AUTO_SELF`
 * aktiv hat (Standard), ist Owner, ohne dass irgendwo eine Nummer steht.
 * Fr\u00fchere Versionen haben f\u00fcr `!owner` und `!info` ausschlie\u00dflich
 * `config.ownerNumbers` betrachtet und deshalb behauptet, es sei kein Owner
 * eingerichtet \u2013 obwohl `isOwnerJid()` l\u00e4ngst `true` lieferte.
 *
 * @returns {string[]} normalisierte Nummern (ohne Duplikate)
 */
function getOwnerNumbers() {
  const numbers = new Set();

  const add = (value) => {
    const normalized = normalizePhone(value);
    if (normalized) numbers.add(normalized);
  };

  for (const number of config.ownerNumbers) add(number);

  // Eigenes Konto: nur Telefon-JIDs ergeben eine Nummer. Eine LID ist keine
  // Telefonnummer und darf nicht als solche ausgegeben werden.
  if (config.ownerAutoSelf) {
    for (const jid of selfJids) {
      if (isPhoneJid(jid)) add(jid);
    }
  }

  for (const jid of config.ownerJids) {
    if (isPhoneJid(jid)) add(jid);
  }

  return [...numbers];
}

/**
 * Beschreibt den Owner so, wie er tats\u00e4chlich konfiguriert ist.
 *
 * @returns {{configured: boolean, numbers: string[], selfJids: string[], jids: string[], lids: string[], source: string}}
 */
function getOwnerSummary() {
  const numbers = getOwnerNumbers();
  const self = [...selfJids];
  const jids = [...config.ownerJids];
  const lids = [...config.ownerLids];

  let source = 'keine';
  if (config.ownerNumbers.length > 0) source = 'OWNER_NUMBERS';
  else if (config.ownerAutoSelf && self.length > 0) source = 'OWNER_AUTO_SELF';
  else if (jids.length > 0) source = 'OWNER_JIDS';
  else if (lids.length > 0) source = 'OWNER_LIDS';

  return {
    configured: numbers.length > 0 || self.length > 0 || jids.length > 0 || lids.length > 0,
    numbers,
    selfJids: self,
    jids,
    lids,
    source,
  };
}

/**
 * Ist eine KI konfiguriert?
 *
 * @returns {boolean}
 */
function isAiConfigured() {
  const provider = String(config.ai.provider || 'none').toLowerCase();

  if (provider === 'none') return false;
  if (provider === 'ollama') return Boolean(config.ai.baseUrl && config.ai.model);

  return Boolean(config.ai.apiKey && config.ai.model && config.ai.baseUrl);
}

// Dieselbe Objektreferenz exportieren, damit Prüffunktionen und Config-Block
// immer denselben Zustand sehen.
module.exports = Object.assign(config, {
  isGroupAllowed,
  isOwnerJid,
  isAiConfigured,
  jidInList,
  digitsOnly,
  stripDevice,
  normalizePhone,
  sameJid,
  isPhoneJid,
  isLidJid,
  registerSelfJids,
  getSelfJids,
  setSelfJids,
  getOwnerNumbers,
  getOwnerSummary,
});
