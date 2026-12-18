'use strict';

/**
 * !events – ereignisbasierte Automatisierungen.
 *
 *   !events list
 *   !events add join <text>        → Text bei Mitglieds-Beitritt
 *   !events add leave <text>       → Text bei Mitglieds-Austritt
 *   !events add keyword <wort> <text> → Antwort, wenn ein Wort fällt
 *   !events del <id>
 *
 * Ereignis-Automatisierungen laufen über die zentrale Engine
 * (lib/automations.js) und werden über `handleEvent` ausgelöst.
 * Platzhalter im Text: {group}, {date}, {time}, {count}, {bot}.
 */

const { EVENT_TYPES } = require('../lib/automations');

const EVENT_ALIASES = {
  join: 'member_join',
  beitritt: 'member_join',
  member_join: 'member_join',
  leave: 'member_leave',
  austritt: 'member_leave',
  member_leave: 'member_leave',
  message: 'message',
  nachricht: 'message',
};

module.exports = {
  name: 'events',
  aliases: ['ereignisse', 'event'],
  description: 'Verwaltet ereignisbasierte Automatisierungen.',
  usage: '!events add <join|leave|keyword> ...',
  category: 'Automatisierung',
  groupOnly: true,
  adminOnly: true,

  async execute(ctx) {
    const { args, argsText, chatId, sender, automations, prefix, reply } = ctx;

    if (!automations) {
      await reply('⚠️ Die Automatisierungs-Engine ist nicht verfügbar.');
      return;
    }

    const action = (args[0] || '').toLowerCase();

    /* ---- Liste ------------------------------------------------------- */
    if (!action || action === 'list' || action === 'liste') {
      const tasks = automations.list(chatId).filter((task) => task.type === 'event' || task.type === 'keyword');
      if (tasks.length === 0) {
        await reply(
          [
            'ℹ️ Keine Ereignis-Automatisierungen in diesem Chat.',
            '',
            `Neu: *${prefix}events add join Willkommen {mention}!*`,
            `Oder: *${prefix}events add keyword hilfe Nutze das Hilfe-Menü*`,
          ].join('\n'),
        );
        return;
      }

      const lines = ['⚡ *Ereignis-Automatisierungen*', ''];
      for (const task of tasks) {
        const icon = task.type === 'keyword' ? '🔎' : '🎯';
        const trigger = task.type === 'keyword' ? `Schlüsselwort „${task.keyword}"` : task.event;
        lines.push(
          `${icon} \`${task.id}\` – ${trigger} – ${task.enabled ? 'an ✅' : 'aus ❌'}\n   _${task.text.slice(0, 80)}_`,
        );
      }
      lines.push('', `Löschen: *${prefix}events del <id>*`);
      await reply(lines.join('\n'));
      return;
    }

    /* ---- Löschen ----------------------------------------------------- */
    if (action === 'del' || action === 'delete' || action === 'löschen') {
      const id = (args[1] || '').trim();
      if (!id) {
        await reply(`❓ Nutzung: *${prefix}events del <id>*`);
        return;
      }
      const result = automations.remove(id);
      await reply(result.ok ? `🗑️ Ereignis-Automatisierung \`${id}\` gelöscht.` : `❓ Keine Automatisierung mit ID \`${id}\`.`);
      return;
    }

    /* ---- Anlegen ----------------------------------------------------- */
    if (action === 'add' || action === 'neu' || action === 'anlegen') {
      const kind = (args[1] || '').toLowerCase();

      if (kind === 'keyword' || kind === 'schlüsselwort' || kind === 'wort') {
        const keyword = (args[2] || '').trim();
        const text = args.slice(3).join(' ').trim();
        if (!keyword || !text) {
          await reply(`❓ Nutzung: *${prefix}events add keyword <wort> <text>*`);
          return;
        }
        const result = automations.create({
          type: 'keyword',
          chatId,
          name: `keyword:${keyword}`,
          keyword,
          text,
          createdBy: sender,
        });
        if (!result.ok) {
          await reply(`⚠️ ${result.error}`);
          return;
        }
        await reply(`✅ Keyword-Automatisierung angelegt: „${keyword}" → \`${result.task.id}\``);
        return;
      }

      const event = EVENT_ALIASES[kind];
      if (!event || !EVENT_TYPES.includes(event)) {
        await reply(
          [
            `❓ Unbekanntes Ereignis *${kind || '—'}*.`,
            '',
            `*Verfügbar:* ${EVENT_TYPES.join(', ')}`,
            `Beispiel: *${prefix}events add join Willkommen {mention}!*`,
          ].join('\n'),
        );
        return;
      }

      const text = argsText.split(/\s+/).slice(2).join(' ').trim();
      if (!text) {
        await reply(`❓ Bitte gib einen Text an: *${prefix}events add ${kind} <text>*`);
        return;
      }

      const result = automations.create({
        type: 'event',
        chatId,
        name: `event:${event}`,
        event,
        text,
        createdBy: sender,
      });
      if (!result.ok) {
        await reply(`⚠️ ${result.error}`);
        return;
      }
      await reply(`✅ Ereignis-Automatisierung für *${event}* angelegt: \`${result.task.id}\``);
      return;
    }

    await reply(
      [
        `❓ Unbekannte Aktion *${action}*.`,
        '',
        `• *${prefix}events list*`,
        `• *${prefix}events add join <text>*`,
        `• *${prefix}events add leave <text>*`,
        `• *${prefix}events add keyword <wort> <text>*`,
        `• *${prefix}events del <id>*`,
      ].join('\n'),
    );
  },
};
