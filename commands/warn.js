'use strict';

/**
 * !warn – verwarnt ein Gruppenmitglied.
 *
 *   !warn @user [grund]
 *   !warn (als Antwort auf eine Nachricht) [grund]
 *
 * Der Bot zählt nur mit und meldet, wenn die Grenze erreicht ist. Er kickt
 * niemanden automatisch – die Entscheidung bleibt beim Menschen.
 */

const moderation = require('../lib/moderation');

module.exports = {
  name: 'warn',
  aliases: ['verwarnen', 'warnung'],
  description: 'Verwarnt ein Gruppenmitglied und zählt die Verwarnungen.',
  usage: '!warn @user [grund]',
  category: 'Moderation',
  groupOnly: true,
  adminOnly: true,
  needsMetadata: true,

  async execute(ctx) {
    const { chatId, sender, store, helpers, reply, prefix, args, argsText } = ctx;

    const targets = moderation.resolveTargets(ctx);

    if (targets.length === 0) {
      await reply(
        [
          `❓ Nutzung: *${prefix}warn @user [grund]*`,
          '',
          'Alternativ: auf die Nachricht der Person antworten.',
        ].join('\n'),
      );
      return;
    }

    if (targets.length > 5) {
      await reply('⚠️ Bitte höchstens 5 Mitglieder gleichzeitig verwarnen.');
      return;
    }

    const reason = moderation.stripTargetFromReason(argsText, args);
    const lines = ['⚠️ *Verwarnung*', ''];

    for (const jid of targets) {
      const digits = helpers.digitsOnly(String(jid).split('@')[0]);

      if (helpers.sameUser(jid, sender)) {
        lines.push(`• @${digits} – dich selbst kannst du nicht verwarnen.`);
        continue;
      }

      if (helpers.isGroupAdmin(ctx.groupMetadata, jid)) {
        lines.push(`• @${digits} – Admins können nicht verwarnt werden.`);
        continue;
      }

      const result = moderation.addWarning(store, chatId, jid, {
        reason,
        by: sender,
      });

      lines.push(
        `• @${digits} – *${result.count}/${result.limit}* Verwarnungen` +
          (reason ? `\n  _Grund: ${result.reason}_` : ''),
      );

      if (result.reached) {
        lines.push(
          `  🚨 Grenze erreicht – ein Admin sollte jetzt entscheiden, ob @${digits} entfernt wird.`,
        );
      }
    }

    await reply(lines.join('\n'), { mentions: targets });
  },
};
