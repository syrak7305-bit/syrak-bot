'use strict';

/**
 * !announce – Gruppenankündigung.
 *
 *   !announce <Text>            → sofort senden
 *   !announce in <10m> <Text>   → geplant senden
 */

const { parseDuration } = require('../lib/automations');

module.exports = {
  name: 'announce',
  aliases: ['ankündigung', 'ankuendigung'],
  description: 'Sendet oder plant eine Gruppenankündigung.',
  usage: '!announce [in <zeit>] <Text>',
  category: 'Automatisierung',
  groupOnly: true,
  adminOnly: true,

  async execute(ctx) {
    const { args, argsText, automations, chatId, sender, prefix, reply, send } = ctx;

    if (args.length === 0) {
      await reply(`ℹ️ Nutzung: *${prefix}announce <Text>* oder *${prefix}announce in 10m <Text>*`);
      return;
    }

    if ((args[0] || '').toLowerCase() === 'in') {
      const duration = parseDuration(args[1]);
      const text = argsText.split(/\s+/).slice(2).join(' ').trim();
      if (!duration || !text) {
        await reply(`ℹ️ Nutzung: *${prefix}announce in <10m> <Text>*`);
        return;
      }
      if (!automations) {
        await reply('⚠️ Die Automatisierungs-Engine ist nicht verfügbar.');
        return;
      }
      const result = automations.create({
        type: 'announcement',
        chatId,
        name: 'Ankündigung',
        text,
        schedule: { kind: 'once', at: Date.now() + duration },
        createdBy: sender,
      });
      await reply(
        result.ok
          ? `✅ Ankündigung geplant (\`${result.task.id}\`) in ${args[1]}.`
          : `⚠️ ${result.error}`,
      );
      return;
    }

    const text = argsText.trim();
    await send({ text: `📢 *Ankündigung*\n\n${text}` });
  },
};
