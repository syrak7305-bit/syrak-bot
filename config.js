'use strict';

/**
 * ============================================================================
 *  SyrakBot – Zentrale Konfiguration
 * ============================================================================
 *
 *  Alle Werte lassen sich entweder hier direkt oder (empfohlen) über
 *  Umgebungsvariablen setzen. Umgebungsvariablen haben immer Vorrang, damit
 *  du Secrets (z. B. Owner-Nummern) nicht in Git einchecken musst.
 *
 *  Beispiel (.env oder PM2 ecosystem.config.js -> env):
 *    BOT_NAME=SyrakBot
 *    BOT_PREFIX=!
 *    OWNER_NUMBERS=4915112345678,4917098765432
 *    ALLOWED_GROUPS=120363012345678901@g.us
 *    COMMAND_COOLDOWN_MS=3000
 */

/**
 * Wandelt "a, b ,c" in ['a','b','c'] um.
 * @param {string|undefined} value
 * @param {string[]} fallback
 * @returns {string[]}
 */
function toList(value, fallback = []) {
  if (value === undefined || value === null || String(value).trim() === '') {
    return fallback;
  }
  return String(value)
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean);
}

/**
 * Wandelt "true"/"1"/"ja"/"on" in true um.
 * @param {string|undefined} value
 * @param {boolean} fallback
 * @returns {boolean}
 */
function toBool(value, fallback) {
  if (value === undefined || value === null || value === '') return fallback;
  return ['1', 'true', 'yes', 'on', 'ja', 'an'].includes(String(value).toLowerCase());
}

/**
 * Zahl aus Env lesen, inkl. Fallback bei ungültigen Eingaben.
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

const config = {
  /* ------------------------------------------------------------------ */
  /*  Identität                                                          */
  /* ------------------------------------------------------------------ */

  /** Anzeigename des Bots (wird in !info, !help und im Sticker-Kontext genutzt) */
  botName: (process.env.BOT_NAME || 'SyrakBot').trim(),

  /** Befehlspräfix – genau ein Zeichen oder eine kurze Zeichenkette */
  prefix: process.env.BOT_PREFIX || '!',

  /**
   * Owner-Nummern im internationalen Format, ohne "+", ohne Leerzeichen.
   * Beispiel: ['4915112345678']
   * Owner dürfen alles: Cooldowns ignorieren, Admin-Befehle ausführen,
   * den Bot in Gruppen verwalten.
   */
  ownerNumbers: toList(process.env.OWNER_NUMBERS, []),

  /** Name, der in der Kontaktkarte von !owner angezeigt wird */
  ownerDisplayName: process.env.OWNER_NAME || 'SyrakBot Owner',

  /* ------------------------------------------------------------------ */
  /*  Gruppen-Betrieb                                                    */
  /* ------------------------------------------------------------------ */

  /**
   * Whitelist für Gruppen.
   *  - Leeres Array  -> der Bot arbeitet in ALLEN Gruppen, in die er
   *                     eingeladen wurde (Standard).
   *  - Gefülltes Array -> nur diese Gruppen werden bedient.
   *
   * Akzeptiert sowohl die vollständige JID ("1203630...@g.us") als auch
   * nur den numerischen Teil ("1203630...").
   */
  allowedGroups: toList(process.env.ALLOWED_GROUPS, []),

  /** Gruppen, in denen der Bot komplett stumm bleibt (Blacklist) */
  blockedGroups: toList(process.env.BLOCKED_GROUPS, []),

  /** Bot reagiert nur auf Nachrichten, die mit dem Präfix beginnen */
  prefixRequired: toBool(process.env.PREFIX_REQUIRED, true),

  /** Auf unbekannte Befehle antworten (in großen Gruppen ggf. abschalten) */
  replyToUnknownCommands: toBool(process.env.REPLY_TO_UNKNOWN_COMMANDS, false),

  /* ------------------------------------------------------------------ */
  /*  Rate-Limiting / Cooldown                                           */
  /* ------------------------------------------------------------------ */

  /** Mindestabstand zwischen zwei Befehlen desselben Nutzers in ms */
  commandCooldownMs: toNumber(process.env.COMMAND_COOLDOWN_MS, 3000),

  /** Owner sind vom Cooldown ausgenommen */
  ownerBypassCooldown: toBool(process.env.OWNER_BYPASS_COOLDOWN, true),

  /** Maximale Anzahl Mentions, die !tagall in den Text schreibt */
  maxTagCount: toNumber(process.env.MAX_TAG_COUNT, 100, 1),

  /* ------------------------------------------------------------------ */
  /*  Verbindung / Session                                               */
  /* ------------------------------------------------------------------ */

  /** Ordner für die WhatsApp-Session (nicht einchecken!) */
  sessionDir: process.env.SESSION_DIR || './auth_info',

  /** pino-Log-Level: trace | debug | info | warn | error | fatal | silent */
  logLevel: process.env.LOG_LEVEL || 'info',

  /** Immer online erscheinen (für 24/7-Betrieb sinnvoll) */
  markOnlineOnConnect: toBool(process.env.MARK_ONLINE, true),

  /** Kompletten Chatverlauf beim Verbinden synchronisieren (mehr RAM!) */
  syncFullHistory: toBool(process.env.SYNC_FULL_HISTORY, false),

  /** Wartezeit zwischen Reconnect-Versuchen (Basis für Backoff) */
  reconnectBaseDelayMs: toNumber(process.env.RECONNECT_BASE_DELAY_MS, 2000, 500),

  /** Maximales Reconnect-Intervall */
  reconnectMaxDelayMs: toNumber(process.env.RECONNECT_MAX_DELAY_MS, 60000, 5000),

  /** Timeout für einzelne WhatsApp-Queries */
  defaultQueryTimeoutMs: toNumber(process.env.QUERY_TIMEOUT_MS, 60000, 5000),

  /** Grupp-Metadaten-Cache (ms) – reduziert API-Aufrufe bei Admin-Checks */
  groupMetadataCacheMs: toNumber(process.env.GROUP_CACHE_MS, 60000, 0),

  /* ------------------------------------------------------------------ */
  /*  Feature-Einstellungen                                              */
  /* ------------------------------------------------------------------ */

  /** Sprache für !wiki (Wikipedia-Subdomain) */
  wikiLang: (process.env.WIKI_LANG || 'de').toLowerCase(),

  /** Standard-Sprache für !weather */
  weatherLang: (process.env.WEATHER_LANG || 'de').toLowerCase(),

  /** Zeitzone für Zeitangaben in !info / !ping */
  timeZone: process.env.TIME_ZONE || 'Europe/Berlin',

  /** Sticker-Metadaten (werden von WhatsApp aktuell nur teilweise genutzt) */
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
/*  Validierung – harte Fehler sofort beim Start melden                    */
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

/* ---------------------------------------------------------------------- */
/*  Hilfsfunktionen für die Konfiguration                                  */
/* ---------------------------------------------------------------------- */

/**
 * Entfernt alles außer Ziffern aus einer Telefonnummer.
 * @param {string} value
 * @returns {string}
 */
function digitsOnly(value) {
  return String(value || '').replace(/\D/g, '');
}

/**
 * Prüft, ob eine Gruppen-JID in einer Liste (JID oder reine Zahl) enthalten ist.
 * @param {string} jid
 * @param {string[]} list
 * @returns {boolean}
 */
function jidInList(jid, list) {
  if (!jid || !Array.isArray(list) || list.length === 0) return false;
  const numeric = digitsOnly(String(jid).split('@')[0]);
  return list.some((entry) => {
    const entryString = String(entry).trim();
    if (entryString === jid) return true;
    return numeric !== '' && digitsOnly(entryString.split('@')[0]) === numeric;
  });
}

/**
 * Prüft, ob eine Gruppe bedient werden darf.
 * @param {string} chatId
 * @returns {boolean}
 */
function isGroupAllowed(chatId) {
  if (jidInList(chatId, config.blockedGroups)) return false;
  if (config.allowedGroups.length === 0) return true;
  return jidInList(chatId, config.allowedGroups);
}

/**
 * Prüft, ob eine Nummer/JID zum Owner gehört.
 * @param {string} jid
 * @returns {boolean}
 */
function isOwnerJid(jid) {
  if (!jid) return false;
  const numeric = digitsOnly(String(jid).split('@')[0]);
  if (!numeric) return false;
  return config.ownerNumbers.some((owner) => digitsOnly(owner) === numeric);
}

// Wichtig: dieselbe Objektreferenz exportieren, damit die Prüffunktionen
// und der exportierte Config-Block immer denselben Zustand sehen.
module.exports = Object.assign(config, {
  isGroupAllowed,
  isOwnerJid,
  jidInList,
  digitsOnly,
});

