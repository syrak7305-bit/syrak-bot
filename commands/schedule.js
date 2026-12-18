'use strict';

/**
 * !schedule – geplante Aufgaben anlegen.
 *
 *   !schedule list
 *   !schedule daily HH:MM <Text>
 *   !schedule weekly <0-6,0-6> HH:MM <Text>
 *   !schedule every <Minuten> <Text>
 *   !schedule once <Minuten> <Text>
 */

const { parseDuration } = require('../lib/automations');

const DAY_NAMES = { so: 0, mo: 1, di: 2, mi: 3, do: 4, fr: 5, sa: 6 };

function parseDays(value) {
  return String(value || '')
    .split(/[,;]/)
    .map((part) => part.trim().toLowerCase())
    .map((part) => (part in DAY_NAMES ? DAY_NAMES[part] : Number(part)))
    .filter((day) => Number.isInteger(day) && day >= 0 && day <= 6);
}

module.exports = {
  name: 'schedule',
  aliases: ['zeitplan', 'plane'],
  description: 'Legt zeitgesteuerte Aufgaben an (täglich, wöchentlich, Intervall).',
  usage: '!schedule <daily|weekly|every|once|list> ...',
  category: 'Automatisierung',
  groupOnly: true,
  adminOnly: true,

  async execute(ctx) {
    const { args, argsText, automations, chatId, sender, prefix, reply, isGroup, isAdmin, isOwner } = ctx;

    if (!automations) {
      await reply('⚠️ Die Automatisierungs-Engine ist nicht verfügbar.');
      return;
    }

    const action = (args[0] || '').toLowerCase();

    if (action === 'list' || action === 'liste') {
      const tasks = automations.list(chatId).filter((task) => task.type === 'announcement');
      if (tasks.length === 0) {
        await reply(`ℹ️ Keine geplanten Aufgaben. Beispiel: *${prefix}schedule daily 09:00 Guten Morgen!*`);
        return;
      }
      const lines = ['🗓️ *Geplante Aufgaben*', ''];
      for (const task of tasks) {
        lines.push(`${task.enabled ? '✅' : '⛔'} \`${task.id}\` – ${task.name}`);
      }
      await reply(lines.join('\n'));
      return;
    }

    if (action === 'daily' || action === 'täglich') {
      const time = args[1];
      const text = argsText.split(/\s+/).slice(2).join(' ').trim();
      if (!time || !text) {
        await reply(`ℹ️ Nutzung: *${prefix}schedule daily HH:MM <Text>*`);
        return;
      }
      const result = automations.create({
        type: 'announcement',
        chatId,
        name: `Täglich ${time}`,
        text,
        schedule: { kind: 'daily', time },
        createdBy: sender,
      });
      await reply(
        result.ok
          ? `✅ Tägliche Aufgabe angelegt (\`${result.task.id}\`) um ${time}.`
          : `⚠️ ${result.error}`,
      );
      return;
    }

    if (action === 'weekly' || action === 'wöchentlich') {
      const days = parseDays(args[1]);
      const time = args[2];
      const text = argsText.split(/\s+/).slice(3).join(' ').trim();
      if (days.length === 0 || !time || !text) {
        await reply(`ℹ️ Nutzung: *${prefix}schedule weekly <mo,mi,fr> HH:MM <Text>*`);
        return;
      }
      const result = automations.create({
        type: 'announcement',
        chatId,
        name: `Wöchentlich ${time}`,
        text,
        schedule: { kind: 'weekly', time, days },
        createdBy: sender,
      });
      await reply(
        result.ok
          ? `✅ Wöchentliche Aufgabe angelegt (\`${result.task.id}\`).`
          : `⚠️ ${result.error}`,
      );
      return;
    }

    if (action === 'every' || action === 'interval' || action === 'alle') {
      const minutes = Number(args[1]);
      const text = argsText.split(/\s+/).slice(2).join(' ').trim();
      if (!Number.isFinite(minutes) || minutes < 1 || !text) {
        await reply(`ℹ️ Nutzung: *${prefix}schedule every <Minuten> <Text>*`);
        return;
      }
      const result = automations.create({
        type: 'announcement',
        chatId,
        name: `Alle ${minutes} Min.`,
        text,
        schedule: { kind: 'interval', everyMs: minutes * 60 * 1000 },
        createdBy: sender,
      });
      await reply(
        result.ok
          ? `✅ Wiederkehrende Aufgabe angelegt (\`${result.task.id}\`), alle ${minutes} Minuten.`
          : `⚠️ ${result.error}`,
      );
      return;
    }

    if (action === 'once' || action === 'einmalig') {
      const duration = parseDuration(args[1]);
      const text = argsText.split(/\s+/).slice(2).join(' ').trim();
      if (!duration || !text) {
        await reply(`ℹ️ Nutzung: *${prefix}schedule once <z.B. 10m> <Text>*`);
        return;
      }
      const result = automations.create({
        type: 'announcement',
        chatId,
        name: 'Einmalig',
        text,
        schedule: { kind: 'once', at: Date.now() + duration },
        createdBy: sender,
      });
      await reply(
        result.ok
          ? `✅ Einmalige Aufgabe angelegt (\`${result.task.id}\`) in ${args[1]}.`
          : `⚠️ ${result.error}`,
      );
      return;
    }

    await reply(
      [
        '🗓️ *Zeitplan-Befehl*',
        '',
        `• *${prefix}schedule daily HH:MM <Text>*`,
        `• *${prefix}schedule weekly <mo,mi,fr> HH:MM <Text>*`,
        `• *${prefix}schedule every <Minuten> <Text>*`,
        `• *${prefix}schedule once <10m> <Text>*`,
        `• *${prefix}schedule list*`,
      ].join('\n'),
    );
  },
};
