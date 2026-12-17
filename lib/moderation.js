'use strict';

/**
 * ============================================================================
 *  SyrakBot – Moderations-Helfer
 * ============================================================================
 *
 *  Verwarnungen ("Warns") pro Gruppe und pro Mitglied. Gespeichert wird im
 *  normalen Store (`chat.warnings`), damit die Daten einen Neustart überleben.
 *
 *  Struktur:
 *    chat.warnings = {
 *      "4915111111111@s.whatsapp.net": {
 *        count: 2,
 *        entries: [{ reason, by, at }]
 *      }
 *    }
 *
 *  Bewusst schlank: keine automatischen Bans, keine Kettenreaktionen. Der Bot
 *  zählt nur mit und meldet, wenn eine Grenze erreicht ist – die Entscheidung
 *  (Kick/Ban) bleibt beim Menschen.
 */

const MAX_REASON_LENGTH = 200;
const MAX_ENTRIES = 20;

/**
 * Standard-Grenze, ab der eine Verwarnung als "kritisch" gilt.
 */
const DEFAULT_LIMIT = 3;

/**
 * Kürzt und säubert einen Grund.
 *
 * @param {string} reason
 * @returns {string}
 */
function cleanReason(reason) {
  const value = String(reason || '').replace(/\s+/g, ' ').trim();
  if (!value) return 'Kein Grund angegeben';
  return value.length > MAX_REASON_LENGTH ? `${value.slice(0, MAX_REASON_LENGTH - 1)}…` : value;
}

/**
 * Liest die Verwarnungen eines Mitglieds.
 *
 * @param {object} store
 * @param {string} chatId
 * @param {string} userId
 * @returns {{count: number, entries: object[]}}
 */
function getWarnings(store, chatId, userId) {
  const chat = store.getChat(chatId) || {};
  const all = chat.warnings || {};
  const entry = all[userId];

  if (!entry || typeof entry !== 'object') {
    return { count: 0, entries: [] };
  }

  return {
    count: Number(entry.count) || 0,
    entries: Array.isArray(entry.entries) ? entry.entries : [],
  };
}

/**
 * Fügt eine Verwarnung hinzu.
 *
 * @param {object} store
 * @param {string} chatId
 * @param {string} userId
 * @param {{reason?: string, by?: string, limit?: number}} [options]
 * @returns {{count: number, limit: number, reached: boolean, reason: string}}
 */
function addWarning(store, chatId, userId, options = {}) {
  const limit = Number(options.limit) > 0 ? Number(options.limit) : DEFAULT_LIMIT;
  const current = getWarnings(store, chatId, userId);
  const reason = cleanReason(options.reason);

  const entries = [
    ...current.entries,
    { reason, by: options.by || null, at: Date.now() },
  ].slice(-MAX_ENTRIES);

  const count = current.count + 1;

  const chat = store.getChat(chatId) || {};
  store.updateChat(chatId, {
    warnings: {
      ...(chat.warnings || {}),
      [userId]: { count, entries },
    },
  });

  return { count, limit, reached: count >= limit, reason };
}

/**
 * Nimmt die letzte Verwarnung zurück.
 *
 * @param {object} store
 * @param {string} chatId
 * @param {string} userId
 * @returns {{count: number, removed: boolean}}
 */
function removeWarning(store, chatId, userId) {
  const current = getWarnings(store, chatId, userId);

  if (current.count === 0) return { count: 0, removed: false };

  const entries = current.entries.slice(0, -1);
  const count = Math.max(0, current.count - 1);

  const chat = store.getChat(chatId) || {};
  const warnings = { ...(chat.warnings || {}) };

  // Wichtig: `store.updateChat` fuehrt ein tiefes Merge aus. Ein `delete` auf
  // dem Patch-Objekt wuerde den alten Eintrag daher NICHT entfernen. Deshalb
  // wird der Eintrag explizit auf 0 gesetzt.
  warnings[userId] = { count, entries };

  store.updateChat(chatId, { warnings });
  return { count, removed: true };
}

/**
 * Löscht alle Verwarnungen eines Mitglieds.
 *
 * @param {object} store
 * @param {string} chatId
 * @param {string} userId
 * @returns {{removed: number}}
 */
function clearWarnings(store, chatId, userId) {
  const current = getWarnings(store, chatId, userId);
  const chat = store.getChat(chatId) || {};
  const warnings = { ...(chat.warnings || {}) };

  // Siehe removeWarning: kein `delete`, sondern ein leerer Eintrag, damit das
  // tiefe Merge des Stores den alten Zaehler wirklich ueberschreibt.
  warnings[userId] = { count: 0, entries: [] };
  store.updateChat(chatId, { warnings });

  return { removed: current.count };
}

/**
 * Listet alle Mitglieder mit Verwarnungen, absteigend nach Anzahl.
 *
 * @param {object} store
 * @param {string} chatId
 * @returns {{userId: string, count: number, lastReason: string|null}[]}
 */
function listWarnings(store, chatId) {
  const chat = store.getChat(chatId) || {};
  const all = chat.warnings || {};

  return Object.entries(all)
    .map(([userId, entry]) => {
      const entries = Array.isArray(entry?.entries) ? entry.entries : [];
      const last = entries[entries.length - 1];
      return {
        userId,
        count: Number(entry?.count) || 0,
        lastReason: last?.reason || null,
      };
    })
    .filter((entry) => entry.count > 0)
    .sort((a, b) => b.count - a.count || a.userId.localeCompare(b.userId));
}

/**
 * Erkennt Links in einem Text.
 *
 * Erfasst http(s)://, www., gängige TLDs und WhatsApp-Gruppen-Einladungen.
 * Bewusst konservativ: lieber einen Link übersehen als normale Nachrichten
 * fälschlich löschen.
 *
 * @param {string} text
 * @returns {boolean}
 */
function containsLink(text) {
  const value = String(text || '');
  if (!value) return false;

  return (
    /https?:\/\/\S+/i.test(value) ||
    /\bwww\.\S+/i.test(value) ||
    /\bchat\.whatsapp\.com\/\S+/i.test(value) ||
    /\b[a-z0-9-]+\.(com|net|org|de|at|ch|io|me|tv|info|xyz|link|app|shop|online)\b/i.test(value)
  );
}

/**
 * Ermittelt die Ziel-JIDs aus Erwähnungen, Zitat oder Telefonnummern.
 *
 * @param {object} ctx  Befehls-Kontext
 * @param {{requireMember?: boolean}} [options]
 * @returns {string[]}
 */
function resolveTargets(ctx, options = {}) {
  const { helpers, content, args, groupMetadata } = ctx;
  const requireMember = options.requireMember !== false;
  const raw = new Set();

  for (const jid of helpers.getMentionedJids(content)) raw.add(jid);

  const quotedSender = helpers.getQuotedSender(content);
  if (quotedSender) raw.add(quotedSender);

  for (const arg of args || []) {
    const digits = helpers.digitsOnly(arg);
    if (digits.length >= 7 && digits.length <= 15) {
      raw.add(`${digits}@s.whatsapp.net`);
    }
  }

  const list = [...raw].filter(Boolean);

  if (!requireMember) return list;

  return list
    .map((jid) => helpers.findParticipant(groupMetadata, jid))
    .filter(Boolean)
    .map((participant) => participant.id);
}

/**
 * Entfernt den Ziel-Teil aus dem Grundtext.
 *
 * `!warn @user spammt` → `spammt`
 *
 * @param {string} argsText
 * @param {string[]} args
 * @returns {string}
 */
function stripTargetFromReason(argsText, args) {
  const text = String(argsText || '').trim();
  if (!text) return '';

  const first = String((args || [])[0] || '');
  if (!first) return text;

  // Nur entfernen, wenn das erste Wort tatsächlich ein Ziel war
  const isTarget = /^@/.test(first) || /^\d{7,15}$/.test(first.replace(/\D/g, ''));
  if (!isTarget) return text;

  return text.slice(first.length).trim();
}

module.exports = {
  DEFAULT_LIMIT,
  resolveTargets,
  stripTargetFromReason,
  MAX_REASON_LENGTH,
  getWarnings,
  addWarning,
  removeWarning,
  clearWarnings,
  listWarnings,
  containsLink,
  cleanReason,
};
