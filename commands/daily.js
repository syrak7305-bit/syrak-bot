'use strict';

/**
 * !daily – täglicher Bonus.
 *
 * Einmal pro 24 Stunden pro Person und Chat. Das ist Absicht: ein Bonus, den
 * man beliebig oft abholen kann, ist kein Bonus, sondern ein Freifahrtschein
 * für die Bestenliste.
 */

const view = require('../lib/ranking-view');

module.exports = {
  name: 'daily',
  aliases: ['täglich', 'taeglich', 'bonus'],
  description: 'Holt deinen täglichen XP-Bonus ab.',
  usage: '!daily',
  category: 'Level',
  cooldownMs: 3000,

  async execute(ctx) {
    const { leveling, personality, chatId, reply, config } = ctx;

    if (!leveling) {
      await reply('⚠️ Das Level-System ist gerade nicht verfügbar.');
      return;
    }

    if (config && config.xpEnabled === false) {
      await reply('😴 Das Level-System ist auf diesem Bot abgeschaltet.');
      return;
    }

    if (config && Number(config.xpDailyBonus) <= 0) {
      await reply('🙃 Der Tagesbonus ist auf diesem Bot abgeschaltet.');
      return;
    }

    const target = view.resolveTarget(ctx);
    const key = leveling.resolveUserKey(chatId, target.candidates);

    if (!key) {
      await reply('🤔 Ich konnte dich nicht zuordnen. Versuch es noch einmal.');
      return;
    }

    const name = view.displayName({ record: leveling.getRecord(chatId, key), jid: key, fallback: ctx.sender });
    const result = leveling.claimDaily(chatId, key, name);

    if (!result.claimed) {
      const hours = Math.max(1, Math.round(result.waitMs / 3_600_000));
      await reply(
        [
          '⏳ *Schon abgeholt.*',
          '',
          `Deinen nächsten Bonus gibt es in etwa *${hours} Stunde${hours === 1 ? '' : 'n'}*.`,
          '_Geduld ist auch eine Form von Skill._',
        ].join('\n'),
      );
      return;
    }

    const lines = [
      personality.dailyText({
        name,
        gained: view.formatNumber(result.gained),
        level: result.level,
        levelUp: result.levelUp,
      }),
      '',
      `⚡ *Gesamt:* ${view.formatNumber(result.record.xp)} XP`,
      `_Weiter geht es mit \`${ctx.prefix}rank\`._`,
    ];

    await reply(lines.join('\n'));
  },
};
