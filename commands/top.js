'use strict';

/**
 * !top – die aktivsten Mitglieder dieses Chats.
 *
 *   !top        → Top 10
 *   !top 25     → Top 25 (maximal 50)
 *
 * Gezählt wird pro Chat. Eine Gruppe mit drei Vielschreibern hat hier also
 * eine andere Liste als eine Gruppe mit dreißig. Genau so ist es gedacht.
 */

const view = require('../lib/ranking-view');

/** Obergrenze, damit niemand versehentlich 5000 Zeilen anfordert. */
const MAX_LIMIT = 50;

module.exports = {
  name: 'top',
  aliases: ['leaderboard', 'rangliste', 'bestenliste', 'best'],
  description: 'Zeigt die aktivsten Mitglieder dieses Chats.',
  usage: '!top [Anzahl]',
  category: 'Level',
  cooldownMs: 3000,

  async execute(ctx) {
    const { leveling, personality, chatId, reply, args, config } = ctx;

    if (!leveling) {
      await reply('⚠️ Das Level-System ist gerade nicht verfügbar.');
      return;
    }

    if (config && config.xpEnabled === false) {
      await reply('😴 Das Level-System ist auf diesem Bot abgeschaltet.');
      return;
    }

    const requested = Number.parseInt(args[0], 10);
    const fallback = config && Number.isFinite(config.xpTopLimit) ? config.xpTopLimit : 10;
    const limit = Number.isFinite(requested) && requested > 0 ? Math.min(requested, MAX_LIMIT) : fallback;

    const board = leveling.getLeaderboard(chatId, limit);

    if (board.length === 0) {
      await reply(
        [
          '📭 *Noch keine Rangliste vorhanden.*',
          '',
          'Sobald hier ein paar Nachrichten geschrieben werden, füllt sich die Liste von selbst.',
          '_XP gibt es für jede Nachricht – nicht nur für Befehle._',
        ].join('\n'),
      );
      return;
    }

    const mentions = [];
    const lines = [`🏆 *Top ${board.length} – dieser Chat*`, ''];

    board.forEach((entry, index) => {
      const name = view.displayName({ record: entry, jid: entry.userId, fallback: entry.userId });
      const badge = view.rankBadge(index);
      const mention = view.mentionOf(entry.userId);
      if (mention) mentions.push(entry.userId);

      lines.push(
        `${badge} ${name} – *Level ${entry.level}* · ${view.formatNumber(entry.xp)} XP · ${view.formatNumber(entry.messages)} Nachrichten`,
      );
    });

    lines.push('', `_${personality.rankComment(board[0].level)}_`);
    lines.push(`_Deine eigenen Werte: \`${ctx.prefix}rank\`_`);

    await reply(lines.join('\n'), { mentions });
  },
};
