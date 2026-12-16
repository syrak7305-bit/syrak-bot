'use strict';

/**
 * !remind – Erinnerungen.
 *
 *   !remind 10m Tee aufsetzen
 *   !remind 2h Müll rausbringen
 *   !remind list
 *   !remind del <id>
 *
 * Zeitformate: 30s, 10m, 2h, 1d (kombinierbar: 1h30m).
 * Die Erinnerungen werden in data/state.json gespeichert und überleben
 * einen Neustart (lib/reminders.js).
 */

const { formatDuration } = require('../lib/format');

const UNIT_MS = {
  s: 1000,
  m: 60 * 1000,
  h: 60 * 60 * 1000,
  d: 24 * 60 * 60 * 1000,
};

/**
 * Parst eine Zeitangabe wie "1h30m" in Millisekunden.
 *
 * @param {string} input
 * @returns {number|null}
 */
function parseDuration(input) {
  if (!input || typeof input !== 'string') return null;

  const pattern = /(\d+)\s*(s|m|h|d)/gi;
  let total = 0;
  let matched = false;
  let match;

  while ((match = pattern.exec(input)) !== null) {
    matched = true;
    total += Number(match[1]) * UNIT_MS[match[2].toLowerCase()];
  }

  if (!matched) return null;
  return total > 0 ? total : null;
}

module.exports = {
  name: 'remind',
  aliases: ['erinnere', 'erinnerung', 'reminder'],
  description: 'Legt eine Erinnerung an.',
  usage: '!remind <zeit> <text>',
  category: 'Tools',

  async execute(ctx) {
    const { args, argsText, chatId, sender, reminders, prefix, reply, logger } = ctx;

    const action = (args[0] || '').toLowerCase();

    if (!reminders) {
      await reply('⚠️ Der Erinnerungsdienst ist nicht verfügbar.');
      return;
    }

    /* ---- Liste ------------------------------------------------------ */
    if (action === 'list' || action === 'liste') {
      const list = reminders.list(chatId, sender);

      if (list.length === 0) {
        await reply(`ℹ️ Du hast keine aktiven Erinnerungen.\n\nNeu: *${prefix}remind 10m Tee*`);
        return;
      }

      const lines = ['⏰ *Deine Erinnerungen*', ''];
      for (const reminder of list) {
        const remaining = Math.max(0, reminder.dueAt - Date.now());
        lines.push(
          `• \`${reminder.id}\` in ${formatDuration(remaining)} – ${reminder.text}`,
        );
      }
      lines.push('', `Löschen: *${prefix}remind del <id>*`);

      await reply(lines.join('\n'));
      return;
    }

    /* ---- Löschen ---------------------------------------------------- */
    if (action === 'del' || action === 'delete' || action === 'löschen') {
      const id = (args[1] || '').trim();
      if (!id) {
        await reply(`❓ Nutzung: *${prefix}remind del <id>*`);
        return;
      }

      const result = reminders.remove(chatId, sender, id);
      await reply(
        result.ok
          ? `🗑️ Erinnerung \`${id}\` wurde gelöscht.`
          : `❓ Keine Erinnerung mit der ID \`${id}\` gefunden.`,
      );
      return;
    }

    /* ---- Neue Erinnerung -------------------------------------------- */
    const durationText = args[0];
    const durationMs = parseDuration(durationText);

    if (!durationMs) {
      await reply(
        [
          `❓ Nutzung: *${prefix}remind <zeit> <text>*`,
          '',
          '*Zeitformate:* `30s` · `10m` · `2h` · `1d` · `1h30m`',
          `*Beispiel:* *${prefix}remind 15m Tee aufsetzen*`,
          '',
          `*Liste:* *${prefix}remind list*`,
        ].join('\n'),
      );
      return;
    }

    const text = argsText.slice(durationText.length).trim();

    if (!text) {
      await reply(`❓ Bitte gib an, woran ich dich erinnern soll.\nBeispiel: *${prefix}remind ${durationText} Tee aufsetzen*`);
      return;
    }

    const result = reminders.add({
      chatId,
      userId: sender,
      text,
      dueAt: Date.now() + durationMs,
    });

    if (!result.ok) {
      await reply(`⚠️ ${result.error || 'Die Erinnerung konnte nicht gespeichert werden.'}`);
      return;
    }

    logger.debug({ id: result.reminder.id, dueAt: result.reminder.dueAt }, 'Erinnerung angelegt');

    await reply(
      `⏰ *Erinnerung gesetzt*\n\nIn *${formatDuration(durationMs)}*: ${text}\n\n_ID:_ \`${result.reminder.id}\``,
    );
  },
};
