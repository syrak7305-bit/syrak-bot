'use strict';

/**
 * ============================================================================
 *  SyrakBot – Nachrichten-Parsing
 * ============================================================================
 *
 *  Alles, was eine eingehende WhatsApp-Nachricht "auspackt" und lesbar macht:
 *
 *    - Wrapper entfernen (ephemeral, view-once, edited, …)
 *    - Inhaltstyp bestimmen
 *    - sichtbaren Text extrahieren (inkl. Bild-/Video-Captions)
 *    - contextInfo (Zitate, Mentions) auslesen
 *    - Absender-JIDs ermitteln (PN **und** LID)
 *
 *  Dieses Modul ist bewusst frei von Socket-Logik und damit gut testbar.
 */

const { getContentType } = require('@whiskeysockets/baileys');

/** Nachrichten-Wrapper, die Baileys je nach Chattyp zusätzlich einpackt */
const MESSAGE_WRAPPERS = [
  'ephemeralMessage',
  'viewOnceMessage',
  'viewOnceMessageV2',
  'viewOnceMessageV2Extension',
  'documentWithCaptionMessage',
  'editedMessage',
];

/**
 * Entfernt verschachtelte Wrapper.
 *
 * @param {object|null} message
 * @returns {object|null}
 */
function unwrapMessage(message) {
  let current = message;

  for (let depth = 0; depth < 6 && current; depth += 1) {
    let next = null;
    for (const wrapper of MESSAGE_WRAPPERS) {
      if (current[wrapper] && current[wrapper].message) {
        next = current[wrapper].message;
        break;
      }
    }
    if (!next) break;
    current = next;
  }

  return current || null;
}

/**
 * Inhaltstyp einer (bereits entpackten) Nachricht.
 *
 * @param {object|null} message
 * @returns {string|null}
 */
function getMessageType(message) {
  if (!message) return null;
  try {
    return getContentType(message) || null;
  } catch {
    return null;
  }
}

/**
 * Extrahiert den sichtbaren Text.
 *
 * @param {object|null} message
 * @returns {string}
 */
function extractText(message) {
  if (!message) return '';

  const type = getMessageType(message);
  if (!type) return '';

  const content = message[type] || {};

  switch (type) {
    case 'conversation':
      return typeof message.conversation === 'string' ? message.conversation : '';

    case 'extendedTextMessage':
      return content.text || '';

    case 'imageMessage':
    case 'videoMessage':
    case 'documentMessage':
    case 'audioMessage':
      return content.caption || '';

    case 'buttonsResponseMessage':
      return content.selectedButtonId || content.selectedDisplayText || '';

    case 'listResponseMessage':
      return content.singleSelectReply?.selectedRowId || content.title || '';

    case 'templateButtonReplyMessage':
      return content.selectedId || content.selectedDisplayText || '';

    case 'interactiveResponseMessage': {
      const params = content.nativeFlowResponseMessage?.paramsJson;
      if (!params) return '';
      try {
        const parsed = JSON.parse(params);
        return parsed.id || parsed.title || '';
      } catch {
        return '';
      }
    }

    default:
      return '';
  }
}

/**
 * contextInfo (Zitate, Mentions, Reply-Kontext).
 *
 * @param {object|null} message
 * @returns {object|null}
 */
function getContextInfo(message) {
  const type = getMessageType(message);
  if (!type) return null;
  return message[type]?.contextInfo || null;
}

/**
 * Zitierte Nachricht (bereits entpackt) oder null.
 *
 * @param {object|null} message
 * @returns {object|null}
 */
function getQuotedMessage(message) {
  const context = getContextInfo(message);
  if (!context || !context.quotedMessage) return null;
  return unwrapMessage(context.quotedMessage);
}

/**
 * Erwähnte JIDs.
 *
 * @param {object|null} message
 * @returns {string[]}
 */
function getMentionedJids(message) {
  const context = getContextInfo(message);
  return Array.isArray(context?.mentionedJid) ? context.mentionedJid : [];
}

/**
 * Absender der zitierten Nachricht.
 *
 * @param {object|null} message
 * @returns {string|null}
 */
function getQuotedSender(message) {
  return getContextInfo(message)?.participant || null;
}

/**
 * Absender der aktuellen Nachricht.
 * In Gruppen ist das `participant`, im Privatchat `remoteJid`.
 *
 * @param {object} msg
 * @returns {string|null}
 */
function getSender(msg) {
  const key = msg?.key || {};
  return key.participant || key.participantAlt || key.remoteJid || null;
}

/**
 * Alle bekannten JIDs eines Absenders (Telefonnummer **und** LID).
 *
 * WhatsApp stellt in Gruppen zunehmend LIDs (`…@lid`) statt Telefonnummern
 * bereit. Für Owner- und Admin-Prüfungen müssen deshalb alle Varianten
 * betrachtet werden – sonst wird der Owner nicht erkannt.
 *
 * @param {object} msg
 * @returns {string[]}
 */
function getSenderCandidates(msg) {
  const key = msg?.key || {};
  const values = [
    key.participant,
    key.participantAlt,
    key.participantPn,
    key.participantLid,
    key.senderPn,
    key.senderLid,
    key.remoteJid,
    key.remoteJidAlt,
  ].filter((value) => typeof value === 'string' && value.length > 0);
  return [...new Set(values)];
}

/**
 * Ist die Nachricht von der eigenen Bot-Nummer?
 *
 * @param {object} msg
 * @param {string[]} [botJids]
 * @returns {boolean}
 */
function isFromMe(msg, botJids = []) {
  if (msg?.key?.fromMe) return true;
  const sender = getSender(msg);
  if (!sender) return false;
  return botJids.some((jid) => String(jid).split('@')[0] === String(sender).split('@')[0]);
}

module.exports = {
  MESSAGE_WRAPPERS,
  unwrapMessage,
  getMessageType,
  getMessageTypeCompat: getMessageType,
  extractText,
  getContextInfo,
  getQuotedMessage,
  getMentionedJids,
  getQuotedSender,
  getSender,
  getSenderCandidates,
  isFromMe,
};
