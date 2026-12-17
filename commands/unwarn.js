'use strict';

/**
 * !unwarn – nimmt eine Verwarnung zurück.
 *
 *   !unwarn @user        → letzte Verwarnung löschen
 *   !unwarn @user all    → alle Verwarnungen löschen
 */

const moderation = require('../lib/moderation');

module.exports = {
  name: 'unwarn',
  aliases: ['entwarnen', 'unwarnung'],
  description: 'Nimmt eine Verwarnung zurück.',
  usage: '!unwarn @user [all]',
  category: 'Moderation',
  groupOnly: true,
  adminOnly: true,
  needsMetadata: true,

  async execute(ctx) {
    const { chatId, store, helpers, reply, prefix, args } = ctx;

    const targets = moderation.resolveTargets(ctx);

    if (targets.length === 0) {
      await reply(
        [`❓ Nutzung: *${prefix}unwarn @user [all]*`, '', 'Alternativ: auf eine Nachricht antworten.'].join(
          '\n',
        ),
      );
      return;
    }

    const clearAll = (args || []).some((arg) => String(arg).toLowerCase() === 'all');

    const lines = ['🧹 *Verwarnungen zurücknehmen*', ''];

    for (const jid of targets) {
      const digits = helpers.digitsOnly(String(jid).split('@')[0]);

      if (clearAll) {
        const { removed } = moderation.clearWarnings(store, chatId, jid);
        lines.push(
          removed > 0
            ? `• @${digits} – *${removed}* Verwarnung(en) gelöscht.`
            : `• @${digits} – hatte keine Verwarnungen.`,
        );
        continue;
      }

      const { count, removed } = moderation.removeWarning(store, chatId, jid);
      lines.push(
        removed
          ? `• @${digits} – Verwarnung zurückgenommen, jetzt *${count}* offen.`
          : `• @${digits} – hatte keine Verwarnungen.`,
      );
    }

    await reply(lines.join('\n'), { mentions: targets });
  },
};
