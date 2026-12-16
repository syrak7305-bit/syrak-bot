'use strict';

/**
 * ============================================================================
 *  SyrakBot – Gemeinsame Hilfsfunktionen
 * ============================================================================
 *
 *  Diese Funktionen kennen keinen Socket und keinen Zustand (bis auf einen
 *  kleinen Cache für gesendete Nachrichten). Dadurch sind sie in Tests direkt
 *  aufrufbar und überall wiederverwendbar.
 */

const config = require('../config');
const { jidNormalizedUser } = require('@whiskeysockets/baileys');

/**
 * Nachrichten-Helfer werden hier erneut exportiert.
 *
 * Befehle greifen über `ctx.helpers` auf alles zu. In 3.0 fehlten hier
 * `getMentionedJids`, `getQuotedSender`, `getMessageType`, `unwrapMessage`
 * und `getQuotedMessage` – dadurch warfen `!kick`, `!promote`, `!demote` und
 * `!sticker` zur Laufzeit einen TypeError.
 */
const messageHelpers = require('./message');

/** Cache für gesendete Nachrichten (wird für Retry-Receipts gebraucht) */
const sentMessageCache = new Map();
const SENT_CACHE_LIMIT = 200;

/**
 * Entfernt alles außer Ziffern.
 *
 * @param {string} value
 * @returns {string}
 */
function digitsOnly(value) {
  return String(value || '').replace(/\D/g, '');
}

/**
 * Meinen zwei JIDs dieselbe Person?
 *
 * @param {string} a
 * @param {string} b
 * @returns {boolean}
 */
function sameUser(a, b) {
  if (!a || !b) return false;
  if (a === b) return true;
  const digitsA = digitsOnly(String(a).split('@')[0]);
  const digitsB = digitsOnly(String(b).split('@')[0]);
  return digitsA !== '' && digitsA === digitsB;
}

/**
 * Sucht einen Teilnehmer in den Gruppen-Metadaten.
 *
 * Berücksichtigt `id`, `lid`, `phoneNumber` und `jid`, weil WhatsApp je nach
 * Gruppe unterschiedliche Identifier liefert.
 *
 * @param {object|null} metadata
 * @param {string} jid
 * @returns {object|null}
 */
function findParticipant(metadata, jid) {
  if (!metadata || !Array.isArray(metadata.participants) || !jid) return null;

  return (
    metadata.participants.find((participant) => {
      const ids = [participant.id, participant.lid, participant.phoneNumber, participant.jid].filter(
        Boolean,
      );
      return ids.some((id) => sameUser(id, jid));
    }) || null
  );
}

/**
 * Ergänzt die Kennungen eines Absenders um alle Varianten aus den
 * Gruppen-Metadaten (LID ↔ Telefonnummer).
 *
 * Hintergrund: WhatsApp liefert in Gruppen je nach Konto und Einstellung nur
 * die LID (`…@lid`). Ohne diese Ergänzung würde `OWNER_NUMBERS` dort nicht
 * greifen, obwohl der Owner in der Teilnehmerliste mit seiner Nummer steht.
 *
 * @param {string[]|string} candidates
 * @param {object|null} metadata
 * @returns {string[]}
 */
function expandSenderCandidates(candidates, metadata) {
  const list = Array.isArray(candidates) ? candidates.filter(Boolean) : [candidates].filter(Boolean);
  if (!metadata || !Array.isArray(metadata.participants) || list.length === 0) return list;

  const result = new Set(list);

  for (const participant of metadata.participants) {
    const ids = [participant.id, participant.lid, participant.phoneNumber, participant.jid].filter(
      Boolean,
    );

    const matches = ids.some((id) => list.some((candidate) => sameUser(id, candidate)));
    if (!matches) continue;

    for (const id of ids) result.add(id);
  }

  return [...result];
}

/**
 * Ist die JID Admin (oder Superadmin) der Gruppe?
 *
 * @param {object|null} metadata
 * @param {string} jid
 * @returns {boolean}
 */
function isGroupAdmin(metadata, jid) {
  const participant = findParticipant(metadata, jid);
  if (!participant) return false;

  return Boolean(
    participant.admin === 'admin' ||
      participant.admin === 'superadmin' ||
      participant.isAdmin === true ||
      participant.isSuperAdmin === true,
  );
}

/**
 * Ist die JID Ersteller/Gründer der Gruppe?
 *
 * @param {object|null} metadata
 * @param {string} jid
 * @returns {boolean}
 */
function isGroupOwner(metadata, jid) {
  if (!metadata || !jid) return false;

  const participant = findParticipant(metadata, jid);
  if (participant?.admin === 'superadmin' || participant?.isSuperAdmin === true) return true;

  return sameUser(metadata.owner, jid) || sameUser(metadata.ownerPn, jid);
}

/**
 * Ist eine der JIDs der Bot-Owner?
 *
 * @param {string[]|string} candidates
 * @returns {boolean}
 */
function isOwner(candidates) {
  const list = Array.isArray(candidates) ? candidates : [candidates];
  return list.some((jid) => config.isOwnerJid(jid));
}

/**
 * Millisekunden als "1d 2h 3m 4s".
 *
 * @param {number} ms
 * @returns {string}
 */
function formatUptime(ms) {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  const parts = [];
  if (days > 0) parts.push(`${days}d`);
  if (hours > 0) parts.push(`${hours}h`);
  if (minutes > 0) parts.push(`${minutes}m`);
  if (parts.length === 0 || seconds > 0) parts.push(`${seconds}s`);

  return parts.join(' ');
}

/**
 * Bytes lesbar machen.
 *
 * @param {number} bytes
 * @returns {string}
 */
function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';

  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const exponent = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const value = bytes / 1024 ** exponent;

  return `${value.toFixed(exponent === 0 ? 0 : 1)} ${units[exponent]}`;
}

/**
 * Datum/Uhrzeit in der konfigurierten Zeitzone.
 *
 * @param {Date} [date]
 * @returns {string}
 */
function formatTime(date = new Date()) {
  try {
    return new Intl.DateTimeFormat('de-DE', {
      timeZone: config.timeZone,
      dateStyle: 'medium',
      timeStyle: 'medium',
    }).format(date);
  } catch {
    return date.toISOString();
  }
}

/**
 * Merkt sich eine gesendete Nachricht (für Retry-Receipts).
 *
 * @param {object|null} message
 */
function rememberMessage(message) {
  if (!message || !message.key || !message.key.id) return;

  sentMessageCache.set(message.key.id, message.message);
  if (sentMessageCache.size > SENT_CACHE_LIMIT) {
    const oldest = sentMessageCache.keys().next().value;
    sentMessageCache.delete(oldest);
  }
}

/**
 * Nachricht aus dem Cache holen (Baileys `getMessage`).
 *
 * @param {object} key
 * @returns {object|undefined}
 */
function getCachedMessage(key) {
  if (!key || !key.id) return undefined;
  return sentMessageCache.get(key.id);
}

/**
 * Sendet Text und schluckt Fehler (der Bot darf daran nicht sterben).
 *
 * @param {object} socket
 * @param {string} jid
 * @param {string} text
 * @param {object} [options]
 * @param {object} [logger]
 * @returns {Promise<object|null>}
 */
async function sendText(socket, jid, text, options = {}, logger = null) {
  try {
    const sent = await socket.sendMessage(jid, { text }, options);
    rememberMessage(sent);
    return sent || null;
  } catch (error) {
    if (logger && typeof logger.error === 'function') {
      logger.error({ err: error, jid }, 'Textnachricht konnte nicht gesendet werden');
    }
    return null;
  }
}

/**
 * Normalisiert eine JID auf die reine Nutzer-JID.
 *
 * @param {string} jid
 * @returns {string}
 */
function normalizeJid(jid) {
  try {
    return jidNormalizedUser(jid);
  } catch {
    return String(jid || '');
  }
}

module.exports = {
  // Nachrichten-Helfer (siehe oben)
  unwrapMessage: messageHelpers.unwrapMessage,
  getMessageType: messageHelpers.getMessageType,
  extractText: messageHelpers.extractText,
  getContextInfo: messageHelpers.getContextInfo,
  getQuotedMessage: messageHelpers.getQuotedMessage,
  getMentionedJids: messageHelpers.getMentionedJids,
  getQuotedSender: messageHelpers.getQuotedSender,
  getSender: messageHelpers.getSender,
  getSenderCandidates: messageHelpers.getSenderCandidates,
  isFromMe: messageHelpers.isFromMe,

  digitsOnly,
  sameUser,
  findParticipant,
  expandSenderCandidates,
  isGroupAdmin,
  isGroupOwner,
  isOwner,
  formatUptime,
  formatBytes,
  formatTime,
  rememberMessage,
  getCachedMessage,
  sendText,
  normalizeJid,
  jidNormalizedUser,
  sentMessageCache,
};
