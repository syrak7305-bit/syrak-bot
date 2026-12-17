'use strict';

/**
 * !warns – zeigt alle Verwarnungen der Gruppe.
 *
 *   !warns        → Übersicht
 *   !warns @user  → Details zu einer Person
 */

const moderation = require('../lib/moderation');

/**
 * Formatiert einen Zeitstempel kurz.
 *
 * @param {number} at
 * @returns {string}
 */
function shortDate(at) {
  if (!at) return '–';
  const date = new Date(at);
  const day = String(date.getDate()).padStart(2, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  return `${day}.${month}.${date.getFullYear()}`;
}

module.exports = {
  name: 'warns',
  aliases: ['verwarnungen', 'warnungen'],
  description: 'Zeigt die Verwarnungen in dieser Gruppe.',
  usage: '!warns [@user]',
  category: 'Moderation',
  groupOnly: true,
  needsMetadata: true,

  async execute(ctx) {
    const { chatId, store, helpers, reply, prefix } = ctx;

    /* ---- Details zu einer Person ------------------------------------ */
    const targets = moderation.resolveTargets(ctx);

    if (targets.length > 0) {
      const lines = ['📋 *Verwarnungen*', ''];

      for (const jid of targets) {
        const digits = helpers.digitsOnly(String(jid).split('@')[0]);
        const { count, entries } = moderation.getWarnings(store, chatId, jid);

        lines.push(`👤 @${digits} – *${count}* Verwarnung(en)`);

        if (entries.length === 0) {
          lines.push('  _Keine Einträge._');
        } else {
          for (const entry of entries.slice(-5)) {
            lines.push(`  • ${shortDate(entry.at)}: ${entry.reason}`);
          }
        }

        lines.push('');
      }

      await reply(lines.join('\n').trim(), { mentions: targets });
      return;
    }

    /* ---- Übersicht -------------------------------------------------- */
    const all = moderation.listWarnings(store, chatId);

    if (all.length === 0) {
      await reply(
        [
          '✅ *Keine Verwarnungen*',
          '',
          `Verwarnen mit *${prefix}warn @user [grund]*.`,
        ].join('\n'),
      );
      return;
    }

    const lines = [`📋 *Verwarnungen (${all.length})*`, ''];

    for (const entry of all) {
      const digits = helpers.digitsOnly(String(entry.userId).split('@')[0]);
      lines.push(`• @${digits} – *${entry.count}*${entry.lastReason ? ` · _${entry.lastReason}_` : ''}`);
    }

    lines.push('', `*Details:* *${prefix}warns @user*`);

    await reply(lines.join('\n'), { mentions: all.map((entry) => entry.userId) });
  },
};
