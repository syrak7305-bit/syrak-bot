'use strict';

/**
 * !demote – entzieht einem Gruppen-Admin die Admin-Rechte.
 */

/**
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

  return [...raw]
    .map((jid) => helpers.findParticipant(groupMetadata, jid))
    .filter(Boolean)
    .map((participant) => participant.id);
}

module.exports = {
  name: 'demote',
  aliases: ['unadmin', 'degradieren'],
  description: 'Entzieht einem Admin die Admin-Rechte.',
  usage: '!demote @user (oder auf eine Nachricht antworten)',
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
        'ℹ️ *Nutzung:* `!demote @user`\n' +
          'Alternativ: auf die Nachricht der Person antworten oder die Nummer angeben.',
      );
      return;
    }

    const botJids = ctx.botJids || [];
    const demotable = [];
    const skipped = [];

    for (const jid of targets) {
      const number = helpers.digitsOnly(String(jid).split('@')[0]);

      if (helpers.isGroupOwner(groupMetadata, jid)) {
        skipped.push(`• @${number} – der Gruppen-Ersteller kann nicht degradiert werden.`);
        continue;
      }
      if (botJids.some((botJid) => helpers.sameUser(jid, botJid))) {
        skipped.push(`• @${number} – ich kann mir nicht selbst die Rechte entziehen.`);
        continue;
      }
      if (!helpers.isGroupAdmin(groupMetadata, jid)) {
        skipped.push(`• @${number} – ist kein Admin.`);
        continue;
      }

      demotable.push(jid);
    }

    if (demotable.length === 0) {
      await reply(['⚠️ Keine gültigen Ziele gefunden.', '', ...skipped].join('\n'));
      return;
    }

    let results = [];
    try {
      results = await sock.groupParticipantsUpdate(chatId, demotable, 'demote');
    } catch (error) {
      logger.error({ err: error, chatId }, 'demote fehlgeschlagen');
      await reply('❌ WhatsApp hat die Aktion abgelehnt. Bin ich wirklich Admin?');
      return;
    }

    helpers.invalidateGroupCache(chatId);

    const success = [];
    const failed = [];

    for (const result of results || []) {
      const number = helpers.digitsOnly(String(result.jid || '').split('@')[0]);
      if (String(result.status) === '200') success.push(`• +${number}`);
      else failed.push(`• +${number} (Status ${result.status ?? '?'})`);
    }

    const lines = ['🔻 *Demote-Ergebnis*', ''];
    if (success.length > 0) lines.push(`✅ Admin-Rechte entzogen (${success.length}):`, ...success);
    if (failed.length > 0) lines.push('', `❌ Fehlgeschlagen (${failed.length}):`, ...failed);
    if (skipped.length > 0) lines.push('', `ℹ️ Übersprungen (${skipped.length}):`, ...skipped);

    await reply(lines.join('\n'));
  },
};
