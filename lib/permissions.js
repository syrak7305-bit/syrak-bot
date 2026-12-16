'use strict';

/**
 * ============================================================================
 *  SyrakBot – Rechteprüfung
 * ============================================================================
 *
 *  Die Rechteprüfung ist bewusst an EINER Stelle gebündelt. Vorher lag sie
 *  verstreut im Nachrichten-Handler; dadurch konnte eine neue Bedingung leicht
 *  eine bestehende überschreiben.
 *
 *  Regeln (in dieser Reihenfolge):
 *    1. ownerOnly   → nur Bot-Owner (nie in Gruppen "irgendein Admin")
 *    2. groupOnly   → nur in Gruppen, nie im Privatchat
 *    3. adminOnly   → nur Gruppen-Admins oder Bot-Owner
 *    4. botAdminOnly→ der Bot selbst muss Admin sein
 *
 *  Wichtig: Ein `adminOnly`-Befehl darf im Privatchat NICHT durchgehen – sonst
 *  könnte man Gruppenbefehle per DM auslösen. Das war in 2.0 korrekt und bleibt
 *  es.
 */

const { isGroupAdmin, isGroupOwner } = require('./helpers');

/** Fertige Antworttexte – einheitlich und leicht änderbar */
const MESSAGES = {
  ownerOnly: '🔒 Dieser Befehl ist nur für den Bot-Owner.',
  groupOnly: '👥 Dieser Befehl funktioniert nur in Gruppen.',
  adminOnly: '🔒 Dieser Befehl ist nur für Gruppen-Admins.',
  botAdminOnly: '⚠️ Ich benötige Admin-Rechte in dieser Gruppe, um das auszuführen.',
  metadataMissing: '⚠️ Gruppeninformationen konnten nicht geladen werden.',
};

/**
 * Prüft, ob ein Befehl ausgeführt werden darf.
 *
 * @param {object} params
 * @param {object} params.command
 * @param {boolean} params.isGroup
 * @param {boolean} params.isOwner
 * @param {boolean} params.isAdmin
 * @param {boolean} params.isBotAdmin
 * @param {boolean} [params.metadataMissing]
 * @returns {{allowed: boolean, reason: string|null, code: string|null}}
 */
function evaluateCommandAccess(params) {
  const {
    command,
    isGroup,
    isOwner,
    isAdmin,
    isBotAdmin,
    metadataMissing = false,
  } = params;

  if (command.ownerOnly && !isOwner) {
    return { allowed: false, reason: MESSAGES.ownerOnly, code: 'ownerOnly' };
  }

  if (command.groupOnly && !isGroup) {
    return { allowed: false, reason: MESSAGES.groupOnly, code: 'groupOnly' };
  }

  if (command.adminOnly) {
    if (!isGroup) {
      return { allowed: false, reason: MESSAGES.groupOnly, code: 'groupOnly' };
    }
    if (!isOwner) {
      if (metadataMissing) {
        return { allowed: false, reason: MESSAGES.metadataMissing, code: 'metadataMissing' };
      }
      if (!isAdmin) {
        return { allowed: false, reason: MESSAGES.adminOnly, code: 'adminOnly' };
      }
    }
  }

  if (command.botAdminOnly) {
    if (!isGroup) {
      return { allowed: false, reason: MESSAGES.groupOnly, code: 'groupOnly' };
    }
    if (!isBotAdmin) {
      return { allowed: false, reason: MESSAGES.botAdminOnly, code: 'botAdminOnly' };
    }
  }

  return { allowed: true, reason: null, code: null };
}

/**
 * Ermittelt die Rolle eines Absenders in einer Gruppe.
 *
 * @param {object|null} metadata
 * @param {string[]} candidates
 * @returns {{isAdmin: boolean, isGroupOwner: boolean}}
 */
function resolveGroupRole(metadata, candidates) {
  const list = Array.isArray(candidates) ? candidates : [candidates].filter(Boolean);

  return {
    isAdmin: Boolean(metadata) && list.some((jid) => isGroupAdmin(metadata, jid)),
    isGroupOwner: Boolean(metadata) && list.some((jid) => isGroupOwner(metadata, jid)),
  };
}

/**
 * Ist der Bot in dieser Gruppe Admin?
 *
 * @param {object|null} metadata
 * @param {string[]} botJids
 * @returns {boolean}
 */
function resolveBotAdmin(metadata, botJids) {
  if (!metadata) return false;
  const list = Array.isArray(botJids) ? botJids : [];
  return list.some((jid) => isGroupAdmin(metadata, jid));
}

module.exports = {
  MESSAGES,
  evaluateCommandAccess,
  resolveGroupRole,
  resolveBotAdmin,
};
