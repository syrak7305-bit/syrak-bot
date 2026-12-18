'use strict';

/**
 * !groupstats – Gruppenprofil und Aktivitätsübersicht.
 *
 * Zeigt Metadaten (Nachrichten, aktive Nutzer, Top-Nutzer, Moderationszahlen)
 * und das konfigurierte Gruppenprofil. Keine privaten Nachrichteninhalte.
 */

module.exports = {
  name: 'groupstats',
  aliases: ['gruppenstats', 'gstats'],
  description: 'Zeigt Statistiken und Profil dieser Gruppe.',
  usage: '!groupstats',
  category: 'Gruppe',
  groupOnly: true,

  async execute(ctx) {
    const { chatId, groups, groupMetadata, prefix, reply } = ctx;

    if (!groups) {
      await reply('⚠️ Der Gruppendienst ist nicht verfügbar.');
      return;
    }

    const stats = groups.getStats(chatId);
    const profile = stats.profile;

    const lines = [
      '📊 *Gruppenstatistik*',
      '',
      `👥 *Gruppe:* ${profile.title || groupMetadata?.subject || chatId}`,
      `💬 *Nachrichten:* ${stats.totalMessages}`,
      `⌨️ *Befehle:* ${stats.totalCommands}`,
      `🙋 *Aktive Nutzer:* ${stats.activeUsers}`,
      `🛡️ *Moderation:* ${stats.moderation.entries} Einträge (${stats.moderation.warnings} Verwarnungen, ${stats.moderation.deletes} Löschungen)`,
    ];

    if (profile.description) lines.push('', `📝 ${profile.description}`);
    if (profile.rules.length > 0) {
      lines.push('', '📜 *Regeln:*');
      profile.rules.forEach((rule, index) => lines.push(`${index + 1}. ${rule}`));
    }

    if (stats.topUsers.length > 0) {
      lines.push('', '🏆 *Top-Nutzer:*');
      stats.topUsers.slice(0, 5).forEach((user, index) => {
        lines.push(`${index + 1}. ${user.name || user.userId.split('@')[0]} – ${user.messages} Nachrichten`);
      });
    }

    lines.push('', `Mehr: *${prefix}activity* · *${prefix}leaderboard* · *${prefix}groupconfig*`);
    await reply(lines.join('\n'));
  },
};
