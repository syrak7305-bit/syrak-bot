'use strict';

/**
 * !season – saisonale Rangliste des Game Centers.
 *
 *   !season       → aktuelle Saison + Top 10
 *   !season 20    → Top 20
 */

module.exports = {
  name: 'season',
  aliases: ['saison', 'saisonrangliste'],
  description: 'Zeigt die saisonale Rangliste.',
  usage: '!season [anzahl]',
  category: 'Game Center',

  async execute(ctx) {
    const { args, gamecenter, reply } = ctx;

    if (!gamecenter) {
      await reply('⚠️ Das Game Center ist nicht verfügbar.');
      return;
    }

    const season = gamecenter.getSeason();
    const limit = Math.min(25, Math.max(1, Number(args[0]) || 10));
    const board = gamecenter.getLeaderboard(limit);

    const lines = [`🗓️ *Saison ${season.current || season.key || ''}*`, ''];
    if (board.length === 0) {
      lines.push('Noch keine Spieler in dieser Saison.');
    } else {
      board.forEach((player, index) => {
        const medal = index === 0 ? '🥇' : index === 1 ? '🥈' : index === 2 ? '🥉' : `${index + 1}.`;
        lines.push(
          `${medal} ${player.userId.split('@')[0]} – ${player.seasonXp || 0} Saison-XP · ${player.games || 0} Spiele`,
        );
      });
    }
    await reply(lines.join('\n'));
  },
};
