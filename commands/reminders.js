'use strict';

/**
 * !reminders – Verwaltung wiederkehrender und einmaliger Erinnerungen.
 *
 *   !reminders                 → eigene Erinnerungen in diesem Chat
 *   !reminders all             → alle Erinnerungen (Admin)
 *   !reminders add <zeit> <text>
 *   !reminders del <id>
 *   !reminders clear           → eigene Erinnerungen löschen
 *
 * Baut auf dem bestehenden ReminderService (lib/reminders.js) auf. Der
 * Unterschied zu !remind ist die Übersicht und die Verwaltung mehrerer
 * Erinnerungen auf einmal.
 */

const { formatDuration } = require('../lib/format');

function parseDuration(input) {
  if (!input || typeof input !== 'string') return null;
  const units = { s: 1000, m: 60000, h: 3600000, d: 86400000 };
  const pattern = /(\d+)\s*(s|m|h|d)/gi;
  let total = 0;
  let matched = false;
  let match;
  while ((match = pattern.exec(input)) !== null) {
    matched = true;
    total += Number(match[1]) * units[match[2].toLowerCase()];
  }
  return matched && total > 0 ? total : null;
}

module.exports = {
  name: 'reminders',
  aliases: ['erinnerungen', 'erinnerungsliste'],
  description: 'Zeigt und verwaltet deine Erinnerungen.',
  usage: '!reminders [all|add <zeit> <text>|del <id>|clear]',
  category: 'Automatisierung',

  async execute(ctx) {
    const { args, argsText, chatId, sender, reminders, isAdmin, isOwner, prefix, reply, logger } = ctx;

    if (!reminders) {
      await reply('⚠️ Der Erinnerungsdienst ist nicht verfügbar.');
      return;
    }

    const action = (args[0] || '').toLowerCase();

    /* ---- Alle Erinnerungen (Admin) ---------------------------------- */
    if (action === 'all' || action === 'alle') {
      if (!isAdmin && !isOwner) {
        await reply('⛔ Nur Admins können alle Erinnerungen sehen.');
        return;
      }

      const list = reminders.list(chatId, null);
      if (list.length === 0) {
        await reply('ℹ️ In diesem Chat gibt es keine Erinnerungen.');
        return;
      }

      const lines = ['⏰ *Alle Erinnerungen*', ''];
      for (const reminder of list) {
        const remaining = Math.max(0, reminder.dueAt - Date.now());
        lines.push(`• \`${reminder.id}\` in ${formatDuration(remaining)} – ${reminder.text}`);
      }
      await reply(lines.join('\n'));
      return;
    }

    /* ---- Hinzufügen -------------------------------------------------- */
    if (action === 'add' || action === 'neu' || action === 'anlegen') {
      const durationText = args[1];
      const durationMs = parseDuration(durationText);
      if (!durationMs) {
        await reply(`❓ Nutzung: *${prefix}reminders add <zeit> <text>*\nBeispiel: *${prefix}reminders add 15m Tee*`);
        return;
      }

      const text = argsText.slice(args[0].length).trim().slice(durationText.length).trim();
      if (!text) {
        await reply('❓ Bitte gib an, woran ich dich erinnern soll.');
        return;
      }

      const result = reminders.add({ chatId, userId: sender, text, dueAt: Date.now() + durationMs });
      if (!result.ok) {
        await reply(`⚠️ ${result.error || 'Erinnerung konnte nicht gespeichert werden.'}`);
        return;
      }

      logger.debug({ id: result.reminder.id }, 'Erinnerung über !reminders angelegt');
      await reply(`⏰ *Erinnerung gesetzt* in ${formatDuration(durationMs)}:\n${text}\n\n_ID:_ \`${result.reminder.id}\``);
      return;
    }

    /* ---- Löschen ----------------------------------------------------- */
    if (action === 'del' || action === 'delete' || action === 'löschen') {
      const id = (args[1] || '').trim();
      if (!id) {
        await reply(`❓ Nutzung: *${prefix}reminders del <id>*`);
        return;
      }
      const result = reminders.remove(chatId, sender, id);
      await reply(result.ok ? `🗑️ Erinnerung \`${id}\` gelöscht.` : `❓ Keine Erinnerung mit ID \`${id}\`.`);
      return;
    }

    /* ---- Eigene löschen --------------------------------------------- */
    if (action === 'clear' || action === 'leeren') {
      const list = reminders.list(chatId, sender);
      let removed = 0;
      for (const reminder of list) {
        if (reminders.remove(chatId, sender, reminder.id).ok) removed += 1;
      }
      await reply(`🗑️ ${removed} Erinnerung(en) gelöscht.`);
      return;
    }

    /* ---- Übersicht --------------------------------------------------- */
    const list = reminders.list(chatId, sender);
    if (list.length === 0) {
      await reply(`ℹ️ Du hast keine aktiven Erinnerungen.\n\nNeu: *${prefix}reminders add 10m Tee*`);
      return;
    }

    const lines = ['⏰ *Deine Erinnerungen*', ''];
    for (const reminder of list) {
      const remaining = Math.max(0, reminder.dueAt - Date.now());
      lines.push(`• \`${reminder.id}\` in ${formatDuration(remaining)} – ${reminder.text}`);
    }
    lines.push('', `Löschen: *${prefix}reminders del <id>*`);
    await reply(lines.join('\n'));
  },
};
