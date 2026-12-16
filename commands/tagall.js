'use strict';

/**
 * !tagall – erwähnt alle Mitglieder der Gruppe.
 * Nur für Admins, nur in Gruppen.
 */

module.exports = {
  name: 'tagall',
  aliases: ['everyone', 'all', 'mentionall'],
  description: 'Erwähnt alle Gruppenmitglieder.',
  usage: '!tagall [nachricht]',
  category: 'Moderation',
  groupOnly: true,
  adminOnly: true,
  needsMetadata: true,

  async execute(ctx) {
    const { groupMetadata, argsText, config, helpers, reply, send } = ctx;

    const participants = groupMetadata?.participants;
    if (!Array.isArray(participants) || participants.length === 0) {
      await reply('⚠️ Die Mitgliederliste konnte nicht geladen werden. Bitte später erneut versuchen.');
      return;
    }

    // Nur echte Mitglieder-JIDs, keine Duplikate – den Bot selbst nicht markieren
    const botJids = ctx.botJids || [];
    const allJids = [
      ...new Set(
        participants
          .map((participant) => participant.id)
          .filter(Boolean)
          .filter((jid) => !botJids.some((botJid) => helpers.sameUser(jid, botJid))),
      ),
    ];
    const limit = Math.min(config.maxTagCount, allJids.length);
    const mentions = allJids.slice(0, limit);

    const message = argsText || '📢 Aufmerksamkeit für alle!';
    const mentionLine = mentions
      .map((jid) => `@${helpers.digitsOnly(String(jid).split('@')[0])}`)
      .join(' ');

    const lines = [
      '📢 *Rundruf*',
      '',
      message,
      '',
      mentionLine,
    ];

    if (allJids.length > limit) {
      lines.push('', `_… und ${allJids.length - limit} weitere Mitglieder (Limit: ${limit})._`);
    }

    await send({ text: lines.join('\n'), mentions });
  },
};
