'use strict';

/**
 * ============================================================================
 *  Level- und Ranking-System
 * ============================================================================
 *
 *  Jede Nachricht bringt XP. XP werden **pro Chat** (also pro Gruppe) getrennt
 *  gespeichert, damit eine große Gruppe die kleine nicht dominiert.
 *
 *  Gespeichert wird in `data/state.json` unter `chats[chatId].levels[userId]`:
 *
 *    {
 *      xp: 1240,          // Gesamt-XP (nie negativ)
 *      level: 4,          // aus xp abgeleitet, redundant gespeichert
 *      messages: 87,      // Nachrichten, die XP gebracht haben
 *      lastXpAt: 1797526324000,
 *      windowStart: ...,  // Beginn des Stunde-Fensters (Anti-Farm)
 *      windowXp: 120,
 *      lastHash: 'abc',   // normalisierter Text der letzten XP-Nachricht
 *      lastHashAt: ...,
 *      dailyAt: ...,      // letzter !daily-Anspruch
 *      name: 'Max'        // Anzeigename, damit !top lesbar bleibt
 *    }
 *
 *  Warum kein `delete`: `store.updateChat()` führt ein tiefes Merge aus.
 *  Ein `delete` auf dem Patch-Objekt würde den Eintrag nicht entfernen.
 *  `reset()` schreibt deshalb explizite Nullwerte.
 */

const { sameUser } = require('./helpers');

/** XP, die man für Level 1, 2, 3 … zusätzlich braucht: 100, 200, 300 … */
const LEVEL_STEP = 100;

/** Ab dieser Textlänge gibt es den ersten Längenbonus */
const LENGTH_BONUS_STEP = 20;

/** Höchstes erreichbares Level (Schutz gegen Absurdwerte) */
const MAX_LEVEL = 500;

/** Ein doppelter Text innerhalb dieses Fensters bringt kein XP */
const DUPLICATE_WINDOW_MS = 10 * 60 * 1000;

/**
 * Wie viel Gesamt-XP braucht man für ein Level?
 *
 * Level 0 = 0 XP, Level 1 = 100, Level 2 = 300, Level 3 = 600, Level 4 = 1000 …
 * (Dreieckszahl: 100 * n * (n + 1) / 2)
 *
 * @param {number} level
 * @returns {number}
 */
function xpForLevel(level) {
  const safe = Math.max(0, Math.min(MAX_LEVEL, Math.floor(Number(level) || 0)));
  return (LEVEL_STEP * safe * (safe + 1)) / 2;
}

/**
 * Welches Level gehört zu einer XP-Zahl?
 *
 * @param {number} xp
 * @returns {number}
 */
function levelForXp(xp) {
  const total = Math.max(0, Math.floor(Number(xp) || 0));
  // Direkte Auflösung der Dreieckszahl, danach eine Korrektur nach unten,
  // damit Rundungsfehler nicht ein Level zu hoch anzeigen.
  let level = Math.floor((-1 + Math.sqrt(1 + (8 * total) / LEVEL_STEP)) / 2);
  if (level < 0) level = 0;
  if (level > MAX_LEVEL) level = MAX_LEVEL;
  while (level > 0 && xpForLevel(level) > total) level -= 1;
  while (level < MAX_LEVEL && xpForLevel(level + 1) <= total) level += 1;
  return level;
}

/**
 * Fortschritt innerhalb des aktuellen Levels.
 *
 * @param {number} xp
 * @returns {{level: number, current: number, needed: number, percent: number, total: number}}
 */
function progressFor(xp) {
  const total = Math.max(0, Math.floor(Number(xp) || 0));
  const level = levelForXp(total);
  const base = xpForLevel(level);
  const next = xpForLevel(level + 1);
  const needed = Math.max(1, next - base);
  const current = total - base;

  return {
    level,
    current,
    needed,
    percent: Math.max(0, Math.min(100, Math.round((current / needed) * 100))),
    total,
  };
}

/**
 * Normalisiert Text für die Duplikat-Erkennung.
 *
 * @param {string} text
 * @returns {string}
 */
function normalizeForHash(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .slice(0, 200);
}

/**
 * Erzeugt einen einfachen, stabilen Hash (FNV-1a, 32 Bit).
 * Kein Krypto-Bedarf – es geht nur um Gleichheit.
 *
 * @param {string} text
 * @returns {string}
 */
function hashText(text) {
  let hash = 0x811c9dc5;
  const value = normalizeForHash(text);
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16);
}

/**
 * Baut einen Fortschrittsbalken.
 *
 * @param {number} percent 0–100
 * @param {number} [width]
 * @returns {string}
 */
function progressBar(percent, width = 12) {
  const safe = Math.max(0, Math.min(100, Number(percent) || 0));
  const filled = Math.round((safe / 100) * width);
  return '█'.repeat(filled) + '░'.repeat(Math.max(0, width - filled));
}

/**
 * Wählt aus mehreren Kennungen die bevorzugte Schlüssel-JID.
 *
 * WhatsApp liefert in Gruppen je nach Version die Telefonnummer
 * (`…@s.whatsapp.net`) oder eine LID (`…@lid`). Damit ein Nutzer nicht zwei
 * Einträge bekommt, wird immer die Telefonnummer bevorzugt.
 *
 * @param {string[]|string} candidates
 * @returns {string}
 */
function pickUserKey(candidates) {
  const list = (Array.isArray(candidates) ? candidates : [candidates])
    .filter(Boolean)
    .map((value) => String(value).trim())
    .filter(Boolean);

  const phone = list.find((id) => id.endsWith('@s.whatsapp.net'));
  if (phone) return phone;

  const lid = list.find((id) => id.endsWith('@lid'));
  if (lid) return lid;

  return list[0] || '';
}

/**
 * Behält nur echte Personen-Kennungen übrig.
 *
 * `getSenderCandidates()` liefert bewusst auch `remoteJid` – in einem
 * Direktchat ist das die Person selbst, in einer Gruppe aber die *Gruppe*.
 * Ohne diesen Filter würde die Gruppen-JID als Alias im Profil landen und
 * beim nächsten Mitglied fälschlich „dieselbe Person“ erkannt werden.
 *
 * @param {string[]|string} candidates
 * @returns {string[]}
 */
function sanitizeCandidates(candidates) {
  const list = Array.isArray(candidates) ? candidates : [candidates];

  return [
    ...new Set(
      list
        .filter(Boolean)
        .map((value) => String(value).trim())
        .filter((id) => id.endsWith('@s.whatsapp.net') || id.endsWith('@lid')),
    ),
  ];
}

/**
 * @param {object} options
 * @param {object} options.store
 * @param {object} options.config
 * @param {object} [options.logger]
 * @returns {object}
 */
function createLeveling({ store, config, logger = null }) {
  /**
   * Findet den gespeicherten Schlüssel für einen Nutzer.
   *
   * Falls unter der bevorzugten JID noch nichts liegt, wird der Chat nach
   * einem Eintrag durchsucht, dessen Aliase zur selben Person gehören. Das
   * verhindert doppelte Profile, wenn WhatsApp die Kennung wechselt.
   *
   * @param {string} chatId
   * @param {string[]|string} candidates
   * @returns {string}
   */
  function resolveUserKey(chatId, candidates) {
    const list = sanitizeCandidates(candidates);

    if (list.length === 0) return '';

    const primary = pickUserKey(list);
    const chat = store.getChat(chatId);
    const levels = chat && chat.levels && typeof chat.levels === 'object' ? chat.levels : {};

    if (levels[primary]) return primary;

    for (const [key, record] of Object.entries(levels)) {
      const aliases = Array.isArray(record && record.aliases) ? record.aliases : [];
      const known = [key, ...aliases];

      if (known.some((id) => list.some((candidate) => sameUser(id, candidate)))) {
        return key;
      }
    }

    return primary;
  }

  /**
   * Liest den Eintrag eines Nutzers in einem Chat.
   *
   * @param {string} chatId
   * @param {string} userId
   * @returns {object}
   */
  function getRecord(chatId, userId) {
    if (!chatId || !userId) return emptyRecord();
    const chat = store.getChat(chatId);
    const levels = chat && chat.levels && typeof chat.levels === 'object' ? chat.levels : {};
    const record = levels[userId];

    if (!record || typeof record !== 'object') return emptyRecord();

    return {
      ...emptyRecord(),
      ...record,
      level: levelForXp(Number(record.xp) || 0),
    };
  }

  /**
   * @returns {object}
   */
  function emptyRecord() {
    return {
      xp: 0,
      level: 0,
      messages: 0,
      lastXpAt: 0,
      windowStart: 0,
      windowXp: 0,
      lastHash: '',
      lastHashAt: 0,
      dailyAt: 0,
      firstSeenAt: 0,
      name: '',
      aliases: [],
    };
  }

  /**
   * Schreibt einen Eintrag. Bewusst vollständig, damit das tiefe Merge des
   * Stores keine alten Werte stehen lässt.
   *
   * @param {string} chatId
   * @param {string} userId
   * @param {object} record
   * @returns {object}
   */
  function saveRecord(chatId, userId, record) {
    const chat = store.getChat(chatId);
    const levels = chat && chat.levels && typeof chat.levels === 'object' ? { ...chat.levels } : {};

    levels[userId] = {
      xp: Math.max(0, Math.floor(record.xp || 0)),
      level: levelForXp(record.xp || 0),
      messages: Math.max(0, Math.floor(record.messages || 0)),
      lastXpAt: record.lastXpAt || 0,
      windowStart: record.windowStart || 0,
      windowXp: Math.max(0, Math.floor(record.windowXp || 0)),
      lastHash: record.lastHash || '',
      lastHashAt: record.lastHashAt || 0,
      dailyAt: record.dailyAt || 0,
      firstSeenAt: record.firstSeenAt || record.lastXpAt || 0,
      name: record.name || '',
      aliases: Array.isArray(record.aliases) ? record.aliases.slice(0, 8) : [],
    };

    store.updateChat(chatId, { levels });
    return levels[userId];
  }

  /**
   * Wie viel XP bringt diese Nachricht?
   *
   * @param {string} text
   * @returns {number}
   */
  function xpForText(text) {
    const base = Math.max(1, Math.floor(config.xpPerMessage));
    const length = String(text || '').trim().length;
    const bonus = Math.min(2, Math.floor(length / (LENGTH_BONUS_STEP * 4)));
    return Math.min(config.xpMaxPerMessage, base + bonus);
  }

  /**
   * Verarbeitet eine Nachricht und vergibt XP.
   *
   * Gibt `null` zurück, wenn nichts vergeben wurde – dann schweigt der Bot.
   *
   * @param {{chatId: string, userId: string, text: string, name?: string}} params
   * @returns {{gained: number, levelUp: boolean, level: number, previousLevel: number, record: object, reason?: string}|null}
   */
  function addMessageXp({ chatId, userId = '', candidates = null, text, name = '' }) {
    if (!config.xpEnabled) return null;
    if (!chatId) return null;

    const key = resolveUserKey(chatId, candidates || userId);
    if (!key) return null;

    const value = String(text || '').trim();
    if (value.length < config.xpMinLength) return null;

    const now = Date.now();
    const record = getRecord(chatId, key);

    // Alle bekannten Kennungen mitschreiben, damit derselbe Mensch später
    // unter einer anderen JID nicht als zweites Profil auftaucht.
    const aliasList = [
      ...new Set(
        [...(record.aliases || []), ...sanitizeCandidates(candidates || userId)].filter((id) => id !== key),
      ),
    ].slice(0, 8);

    // ---- Anti-Farm 1: Mindestabstand -----------------------------------
    if (config.xpCooldownMs > 0 && now - record.lastXpAt < config.xpCooldownMs) {
      return null;
    }

    // ---- Anti-Farm 2: derselbe Text ------------------------------------
    const hash = hashText(value);
    if (hash === record.lastHash && now - record.lastHashAt < DUPLICATE_WINDOW_MS) {
      return null;
    }

    // ---- Anti-Farm 3: Stundenobergrenze --------------------------------
    let windowStart = record.windowStart || 0;
    let windowXp = record.windowXp || 0;

    if (now - windowStart > 60 * 60 * 1000) {
      windowStart = now;
      windowXp = 0;
    }

    if (config.xpHourlyCap > 0 && windowXp >= config.xpHourlyCap) {
      return null;
    }

    let gained = xpForText(value);
    if (config.xpHourlyCap > 0) {
      gained = Math.min(gained, Math.max(0, config.xpHourlyCap - windowXp));
    }
    if (gained <= 0) return null;

    const previousLevel = levelForXp(record.xp);
    const nextXp = record.xp + gained;
    const nextLevel = levelForXp(nextXp);

    const saved = saveRecord(chatId, key, {
      ...record,
      xp: nextXp,
      messages: record.messages + 1,
      lastXpAt: now,
      firstSeenAt: record.firstSeenAt || now,
      windowStart,
      windowXp: windowXp + gained,
      lastHash: hash,
      lastHashAt: now,
      name: name || record.name,
      aliases: aliasList,
    });

    if (logger && nextLevel > previousLevel) {
      logger.info({ chatId, userId: key, level: nextLevel }, 'Level-Up');
    }

    return {
      gained,
      levelUp: nextLevel > previousLevel,
      level: nextLevel,
      previousLevel,
      userId: key,
      record: saved,
    };
  }

  /**
   * Alle Einträge eines Chats, absteigend nach XP.
   *
   * @param {string} chatId
   * @param {number} [limit]
   * @returns {object[]}
   */
  function getLeaderboard(chatId, limit = 0) {
    const chat = store.getChat(chatId);
    const levels = chat && chat.levels && typeof chat.levels === 'object' ? chat.levels : {};

    const entries = Object.entries(levels)
      .map(([userId, record]) => ({
        userId,
        xp: Math.max(0, Math.floor(Number(record && record.xp) || 0)),
        level: levelForXp(Number(record && record.xp) || 0),
        messages: Math.max(0, Math.floor(Number(record && record.messages) || 0)),
        name: (record && record.name) || '',
      }))
      .filter((entry) => entry.xp > 0 || entry.messages > 0)
      .sort((a, b) => b.xp - a.xp || b.messages - a.messages || a.userId.localeCompare(b.userId));

    return limit > 0 ? entries.slice(0, limit) : entries;
  }

  /**
   * Platz eines Nutzers im Chat (1-basiert, 0 = nicht in der Liste).
   *
   * @param {string} chatId
   * @param {string} userId
   * @returns {number}
   */
  function getRank(chatId, userId) {
    const key = resolveUserKey(chatId, userId);
    const list = getLeaderboard(chatId);
    const index = list.findIndex((entry) => entry.userId === key);
    return index === -1 ? 0 : index + 1;
  }

  /**
   * Setzt einen Nutzer zurück (XP, Level, Nachrichten).
   *
   * @param {string} chatId
   * @param {string} userId
   * @returns {boolean}
   */
  function reset(chatId, userId) {
    if (!chatId || !userId) return false;

    const key = resolveUserKey(chatId, userId);
    const chat = store.getChat(chatId);
    const levels = chat && chat.levels && typeof chat.levels === 'object' ? { ...chat.levels } : {};

    if (!key || !levels[key]) return false;

    // Kein `delete` – das tiefe Merge des Stores würde es ignorieren.
    levels[key] = {
      xp: 0,
      level: 0,
      messages: 0,
      lastXpAt: 0,
      windowStart: 0,
      windowXp: 0,
      lastHash: '',
      lastHashAt: 0,
      dailyAt: 0,
      firstSeenAt: levels[key].firstSeenAt || 0,
      name: levels[key].name || '',
      aliases: Array.isArray(levels[key].aliases) ? levels[key].aliases : [],
    };

    store.updateChat(chatId, { levels });
    return true;
  }

  /**
   * Täglicher Bonus. Einmal pro 24 Stunden pro Nutzer und Chat.
   *
   * @param {string} chatId
   * @param {string} userId
   * @param {string} [name]
   * @returns {{claimed: boolean, gained: number, waitMs: number, levelUp: boolean, level: number, record: object}}
   */
  function claimDaily(chatId, userId, name = '') {
    const now = Date.now();
    const key = resolveUserKey(chatId, userId);
    if (!key) {
      return { claimed: false, gained: 0, waitMs: 0, levelUp: false, level: 0, record: emptyRecord() };
    }
    const record = getRecord(chatId, key);
    const dayMs = 24 * 60 * 60 * 1000;

    if (record.dailyAt && now - record.dailyAt < dayMs) {
      return {
        claimed: false,
        gained: 0,
        waitMs: dayMs - (now - record.dailyAt),
        levelUp: false,
        level: record.level,
        record,
      };
    }

    const bonus = Math.max(0, Math.floor(config.xpDailyBonus));
    const previousLevel = levelForXp(record.xp);
    const nextXp = record.xp + bonus;
    const nextLevel = levelForXp(nextXp);

    const saved = saveRecord(chatId, key, {
      ...record,
      xp: nextXp,
      dailyAt: now,
      firstSeenAt: record.firstSeenAt || now,
      name: name || record.name,
    });

    return {
      claimed: true,
      gained: bonus,
      waitMs: 0,
      levelUp: nextLevel > previousLevel,
      level: nextLevel,
      record: saved,
    };
  }

  /**
   * Entfernt alle Level-Daten eines Chats (z. B. wenn der Bot die Gruppe
   * verlässt). Bewusst nicht automatisch aufgerufen.
   *
   * @param {string} chatId
   */
  function clearChat(chatId) {
    if (!chatId) return;
    store.updateChat(chatId, { levels: {} });
  }

  return {
    getRecord,
    resolveUserKey,
    addMessageXp,
    getLeaderboard,
    getRank,
    reset,
    claimDaily,
    clearChat,
    xpForText,
    progressFor,
    levelForXp,
    xpForLevel,
    progressBar,
    hashText,
  };
}

module.exports = {
  createLeveling,
  xpForLevel,
  levelForXp,
  progressFor,
  progressBar,
  hashText,
  normalizeForHash,
  pickUserKey,
  sanitizeCandidates,
  LEVEL_STEP,
  MAX_LEVEL,
  DUPLICATE_WINDOW_MS,
};
