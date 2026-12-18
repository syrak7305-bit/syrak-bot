'use strict';

/**
 * !gamecenter – Übersicht des Game Centers.
 *
 * Zeigt Spielerprofil, Tageschallenge, Saison und alle Minispiele.
 * Fair: keine Echtgeld-Wetten, kein Glücksspiel um Geld.
 */

module.exports = {
  name: 'gamecenter',
  aliases: ['gc', 'spiele', 'minigames'],
  description: 'Zeigt die Übersicht des Game Centers.',
  usage: '!gamecenter',
  category: 'Game Center',

  async execute(ctx) {
    const { sender, gamecenter, prefix, reply } = ctx;

    if (!gamecenter) {
      await reply('⚠️ Das Game Center ist nicht verfügbar.');
      return;
    }

    const profile = gamecenter.getProfile(sender);
    const daily = gamecenter.getDailyChallenge(sender);
    const season = gamecenter.getSeason();
    const badges = gamecenter.getBadges(sender);

    const lines = [
      '🎮 *Game Center*',
      '',
      `👤 *Spieler:* ${sender.split('@')[0]}`,
      `⭐ *XP:* ${profile.xp} · *Saison-XP:* ${profile.seasonXp}`,
      `🎲 *Spiele:* ${profile.games} · *Siege:* ${profile.wins}`,
      `🎖️ *Abzeichen:* ${badges.length}`,
      `🗓️ *Saison:* ${season.current}`,
      '',
      `🎯 *Tageschallenge:* ${daily.title} ${daily.completed ? '✅' : ''}`,
      '',
      '🎮 *Minispiele:*',
      `• *${prefix}quiz* – Quizfragen`,
      `• *${prefix}trivia* – Trivia`,
      `• *${prefix}challenge* – Tageschallenge`,
      `• *${prefix}rps* – Schere-Stein-Papier`,
      `• *${prefix}dice* – Würfel`,
      '',
      `🏅 *${prefix}achievements* · 🎖️ *${prefix}badges* · 🗓️ *${prefix}season*`,
    ];
    await reply(lines.join('\n'));
  },
};
