'use strict';

/**
 * !kick – entfernt ein oder mehrere Mitglieder aus der Gruppe.
 * Nur für Gruppen-Admins; der Bot muss selbst Admin sein.
 */

/**
 * Ermittelt die Ziel-JIDs aus Mentions, Zitat oder Telefonnummern.
 * @param {object} ctx
 * @returns {string[]}
 */
function resolveTargets(ctx) {
  const { helpers, content, args, groupMetadata } = ctx;
  const raw = new Set();

  for (const jid of helpers.getMentionedJids(content)) raw.add(jid);

  const quotedSender = helpers.getQuotedSender(content);
  if (quotedSender) raw.add(quotedSender);

  for (const arg of args) {
    const digits = helpers.digitsOnly(arg);
    if (digits.length >= 7 && digits.length <= 15) {
      raw.add(`${digits}@s.whatsapp.net`);
    }
  }

  // Nur Personen, die tatsächlich in der Gruppe sind
  return [...raw]
    .map((jid) => helpers.findParticipant(groupMetadata, jid))
    .filter(Boolean)
    .map((participant) => participant.id);
}

module.exports = {
  name: 'kick',
  aliases: ['remove', 'entfernen'],
  description: 'Entfernt Mitglieder aus der Gruppe.',
  usage: '!kick @user (oder auf eine Nachricht antworten)',
  category: 'Moderation',
  groupOnly: true,
  adminOnly: true,
  botAdminOnly: true,
  needsMetadata: true,

  async execute(ctx) {
    const { sock, chatId, groupMetadata, helpers, reply, logger } = ctx;

    const targets = resolveTargets(ctx);
    if (targets.length === 0) {
      await reply(
        'ℹ️ *Nutzung:* `!kick @user`\n' +
          'Alternativ: auf die Nachricht der Person antworten oder die Nummer angeben.',
      );
      return;
    }

    const botJids = ctx.botJids || [];
    const removable = [];
    const skipped = [];

    for (const jid of targets) {
      if (botJids.some((botJid) => helpers.sameUser(jid, botJid))) {
        skipped.push(`• @${helpers.digitsOnly(String(jid).split('@')[0])} – ich kann mich nicht selbst entfernen.`);
        continue;
      }
      if (helpers.isGroupOwner(groupMetadata, jid)) {
        skipped.push(`• @${helpers.digitsOnly(String(jid).split('@')[0])} – der Gruppen-Ersteller kann nicht entfernt werden.`);
        continue;
      }
      if (helpers.isGroupAdmin(groupMetadata, jid)) {
        skipped.push(`• @${helpers.digitsOnly(String(jid).split('@')[0])} – Admins müssen zuerst degradiert werden.`);
        continue;
      }
      removable.push(jid);
    }

    if (removable.length === 0) {
      await reply(['⚠️ Keine gültigen Ziele gefunden.', '', ...skipped].join('\n'));
      return;
    }

    let results = [];
    try {
      results = await sock.groupParticipantsUpdate(chatId, removable, 'remove');
    } catch (error) {
      logger.error({ err: error, chatId }, 'kick fehlgeschlagen');
      await reply('❌ WhatsApp hat die Aktion abgelehnt. Bin ich wirklich Admin?');
      return;
    }

    helpers.invalidateGroupCache(chatId);

    const success = [];
    const failed = [];

    for (const result of results || []) {
      const jid = result.jid || '';
      const number = helpers.digitsOnly(String(jid).split('@')[0]);
      if (String(result.status) === '200') success.push(`• +${number}`);
      else failed.push(`• +${number} (Status ${result.status ?? '?'})`);
    }

    const lines = ['🛡️ *Kick-Ergebnis*', ''];
    if (success.length > 0) lines.push(`✅ Entfernt (${success.length}):`, ...success);
    if (failed.length > 0) lines.push('', `❌ Fehlgeschlagen (${failed.length}):`, ...failed);
    if (skipped.length > 0) lines.push('', `ℹ️ Übersprungen (${skipped.length}):`, ...skipped);

    await reply(lines.join('\n'));
  },
};
