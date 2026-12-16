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
  version: '3.0.0',

  /** Anzeigename des Bots */
  botName: (process.env.BOT_NAME || 'SyrakBot').trim(),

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

  /** Name in der Kontaktkarte von !owner */
  ownerDisplayName: process.env.OWNER_NAME || 'SyrakBot Owner',

  /** Kontakt für !support (z. B. eine Nummer oder ein Link) */
  supportContact: process.env.SUPPORT_CONTACT || '',

  /** Repository-Link für !about */
  repoUrl: process.env.REPO_URL || 'https://github.com/syrak7305-bit/syrak-bot',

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
   * false (Standard): Der Bot ignoriert alles, was von der eigenen Nummer
   * kommt. Sicher, aber man kann den Bot nicht von der eigenen Nummer aus
   * steuern.
   *
   * true: Der Bot verarbeitet auch eigene Nachrichten. Nachrichten, die der
   * Bot selbst gesendet hat, werden trotzdem erkannt und übersprungen.
   * Nützlich zum Testen – bewusst einschalten.
   */
  processOwnMessages: toBool(process.env.PROCESS_OWN_MESSAGES, false),

  /** Auch `append`-Events (Offline-Historie) verarbeiten */
  processAppend: toBool(process.env.PROCESS_APPEND, false),

  /**
   * Baileys soll eigene Events emittieren. Wird nur gebraucht, wenn
   * `processOwnMessages` aktiv ist.
   */
  emitOwnEvents: toBool(process.env.EMIT_OWN_EVENTS, false),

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

function isOwnerJid(jid) {
  if (!jid) return false;

  const value = String(jid).trim();
  const numeric = digitsOnly(stripDevice(value));
  if (!numeric) return false;

  if (config.ownerNumbers.some((owner) => digitsOnly(stripDevice(owner)) === numeric)) return true;

  // LID-Vergleich: exakt oder über den numerischen Teil
  return config.ownerLids.some((lid) => {
    const lidString = String(lid).trim();
    if (lidString === value) return true;
    return digitsOnly(stripDevice(lidString)) === numeric;
  });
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
});
