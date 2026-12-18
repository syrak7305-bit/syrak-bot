'use strict';

/**
 * !activity – Aktivitätsübersicht der Gruppe.
 *
 *   !activity            → Top-Nutzer nach Nachrichten
 *   !activity commands   → Top-Nutzer nach Befehlen
 */

module.exports = {
  name: 'activity',
  aliases: ['aktivität', 'aktivitaet'],
  description: 'Zeigt die Aktivität der Gruppe.',
  usage: '!activity [commands]',
  category: 'Gruppe',
  groupOnly: true,

  async execute(ctx) {
    const { chatId, groups, args, reply, prefix } = ctx;

    if (!groups) {
      await reply('⚠️ Der Gruppendienst ist nicht verfügbar.');
      return;
    }

    const stats = groups.getStats(chatId);
    const byCommands = (args[0] || '').toLowerCase().startsWith('command');

    const users = [...stats.topUsers].sort((a, b) =>
      byCommands ? (b.commands || 0) - (a.commands || 0) : (b.messages || 0) - (a.messages || 0),
    );

    if (users.length === 0) {
      await reply(`ℹ️ Noch keine Aktivität erfasst.\n\nTipp: *${prefix}groupstats* zeigt die Übersicht.`);
      return;
    }

    const lines = [
      byCommands ? '⌨️ *Aktivste Befehlsnutzer*' : '💬 *Aktivste Mitglieder*',
      '',
    ];
    users.slice(0, 10).forEach((user, index) => {
      const name = user.name || user.userId.split('@')[0];
      const value = byCommands ? `${user.commands || 0} Befehle` : `${user.messages || 0} Nachrichten`;
      lines.push(`${index + 1}. ${name} – ${value}`);
    });
    lines.push('', `Gesamt: ${stats.totalMessages} Nachrichten · ${stats.totalCommands} Befehle`);
    await reply(lines.join('\n'));
  },
};
