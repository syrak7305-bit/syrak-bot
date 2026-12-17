/**
 * !resetxp – setzt die Level-Daten eines Mitglieds zurück.
 *
 *   !rank reset @user   (Alias über !rank nicht vorhanden – bewusst eigener Befehl)
 *   !resetxp @user
 *
 * Nur für Gruppen-Admins. Gedacht für den Fall, dass jemand die Bestenliste
 * mit Spam vollgeschrieben hat. Der Eintrag wird nicht gelöscht, sondern auf
 * null gesetzt – das tiefe Merge des Stores würde ein `delete` ignorieren.
 */

const view = require('../lib/ranking-view');

module.exports = {
  name: 'resetxp',
  aliases: ['xpreset', 'resetrank'],
  description: 'Setzt die XP einer Person in diesem Chat zurück.',
  usage: '!resetxp @user',
  category: 'Level',
  adminOnly: true,
  groupOnly: true,
  needsMetadata: true,

  async execute(ctx) {
    const { leveling, chatId, reply, helpers } = ctx;

    if (!leveling) {
      await reply('⚠️ Das Level-System ist gerade nicht verfügbar.');
      return;
    }

    const target = view.resolveTarget(ctx);

    if (!target.explicit) {
      await reply(
        `ℹ️ *Nutzung:* \`${ctx.prefix}resetxp @user\`\n` +
          'Alternativ: auf die Nachricht der Person antworten.',
      );
      return;
    }

    const key = leveling.resolveUserKey(chatId, target.candidates);

    if (!key) {
      await reply('🤔 Diese Person konnte ich nicht zuordnen.');
      return;
    }

    const record = leveling.getRecord(chatId, key);
    const name = view.displayName({ record, jid: key, fallback: key });

    if (!record.messages && !record.xp) {
      await reply(`ℹ️ *${name}* hat in diesem Chat noch keine XP gesammelt.`);
      return;
    }

    const done = leveling.reset(chatId, key);

    if (!done) {
      await reply('❌ Zurücksetzen hat nicht funktioniert.');
      return;
    }

    const mention = view.mentionOf(key);
    await reply(
      `🧹 *Zurückgesetzt:* ${name}\n` +
        `Vorher: Level ${record.level} · ${view.formatNumber(record.xp)} XP · ${view.formatNumber(record.messages)} Nachrichten\n` +
        '_Jetzt wieder bei null. Nicht persönlich nehmen._',
      mention ? { mentions: [key] } : {},
    );
  },
};
