'use strict';

/**
 * !modlog – transparentes Moderationsprotokoll.
 *
 *   !modlog              → letzte Einträge
 *   !modlog stats        → Zusammenfassung nach Aktion
 *   !modlog add <aktion> <ziel> <grund>   (nur Admins)
 *
 * Einträge werden im Chat gespeichert (chat.modlog) und sind für alle
 * Mitglieder einsehbar – Moderation bleibt nachvollziehbar.
 */

const { formatDate } = require('../lib/format');

module.exports = {
  name: 'modlog',
  aliases: ['modprotokoll', 'moderation'],
  description: 'Zeigt das Moderationsprotokoll dieser Gruppe.',
  usage: '!modlog [stats|add <aktion> <ziel> <grund>]',
  category: 'Gruppe',
  groupOnly: true,

  async execute(ctx) {
    const { chatId, groups, args, argsText, sender, isAdmin, isOwner, prefix, reply } = ctx;

    if (!groups) {
      await reply('⚠️ Der Gruppendienst ist nicht verfügbar.');
      return;
    }

    const action = (args[0] || '').toLowerCase();

    if (action === 'stats' || action === 'statistik') {
      const stats = groups.getModStats(chatId);
      const lines = ['🛡️ *Moderationsstatistik*', '', `Gesamt: ${stats.total} Einträge`];
      for (const [key, value] of Object.entries(stats.byAction || {})) {
        lines.push(`• ${key}: ${value}`);
      }
      await reply(lines.join('\n'));
      return;
    }

    if (action === 'add' || action === 'eintrag') {
      if (!isAdmin && !isOwner) {
        await reply('⛔ Nur Admins können Einträge hinzufügen.');
        return;
      }
      const rest = argsText.slice(args[0].length).trim();
      const [modAction, target, ...reasonParts] = rest.split(/\s+/);
      if (!modAction || !target) {
        await reply(`❓ Nutzung: *${prefix}modlog add <aktion> <ziel> <grund>*`);
        return;
      }
      const entry = groups.addModLog(chatId, {
        action: modAction,
        target,
        by: sender,
        reason: reasonParts.join(' '),
      });
      await reply(`📝 Eintrag \`${entry.id}\` gespeichert.`);
      return;
    }

    const log = groups.getModLog(chatId, 15);
    if (log.length === 0) {
      await reply('ℹ️ Noch keine Moderationseinträge.');
      return;
    }

    const lines = ['🛡️ *Moderationsprotokoll*', ''];
    for (const entry of log) {
      const when = entry.at ? formatDate(entry.at) : '—';
      lines.push(
        `• ${when} – *${entry.action}* ${entry.target ? `→ ${entry.target}` : ''}${entry.reason ? `\n   _${entry.reason}_` : ''}`,
      );
    }
    lines.push('', `Statistik: *${prefix}modlog stats*`);
    await reply(lines.join('\n'));
  },
};
