'use strict';

/**
 * !achievements – Erfolge des Spielers.
 *
 * Zeigt alle Erfolge mit Freischaltstatus und den Spielfortschritt.
 */

module.exports = {
  name: 'achievements',
  aliases: ['erfolge', 'achievement'],
  description: 'Zeigt deine Erfolge im Game Center.',
  usage: '!achievements',
  category: 'Game Center',

  async execute(ctx) {
    const { sender, gamecenter, reply } = ctx;

    if (!gamecenter) {
      await reply('⚠️ Das Game Center ist nicht verfügbar.');
      return;
    }

    const achievements = gamecenter.getAchievements(sender);
    const profile = gamecenter.getProfile(sender);
    const unlocked = achievements.filter((a) => a.unlocked).length;

    const lines = [
      '🏅 *Erfolge*',
      '',
      `Freigeschaltet: ${unlocked}/${achievements.length}`,
      `Spiele: ${profile.games} · Siege: ${profile.wins}`,
      '',
    ];
    for (const achievement of achievements) {
      lines.push(
        `${achievement.unlocked ? achievement.badge : '🔒'} *${achievement.title}* – ${achievement.description}`,
      );
    }
    await reply(lines.join('\n'));
  },
};
