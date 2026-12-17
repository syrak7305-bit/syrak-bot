'use strict';

/**
 * !profile – das etwas ausführlichere Spielerprofil.
 *
 *   !profile        → eigenes Profil
 *   !profile @user  → Profil dieser Person
 *
 * Zeigt bewusst nur Dinge, die der Bot wirklich weiß: Level, XP, Nachrichten,
 * Platz, Fortschritt, Tagesbonus-Status. Keine erfundenen Abzeichen, keine
 * geschätzten Werte.
 */

const view = require('../lib/ranking-view');

/** Ein Tag in Millisekunden. */
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Formatiert einen Zeitpunkt als kurzes deutsches Datum.
 *
 * @param {number} timestamp
 * @returns {string}
 */
function formatDate(timestamp) {
  const value = Number(timestamp);
  if (!Number.isFinite(value) || value <= 0) return '–';
  return new Date(value).toLocaleDateString('de-DE', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

/**
 * Formatiert eine Restzeit grob (Stunden/Minuten).
 *
 * @param {number} ms
 * @returns {string}
 */
function formatWait(ms) {
  const total = Math.max(0, Math.floor(Number(ms) || 0));
  const hours = Math.floor(total / 3_600_000);
  const minutes = Math.floor((total % 3_600_000) / 60_000);

  if (hours > 0) return `${hours} h ${minutes} min`;
  if (minutes > 0) return `${minutes} min`;
  return 'weniger als eine Minute';
}

module.exports = {
  name: 'profile',
  aliases: ['profil', 'spielerprofil', 'card'],
  description: 'Zeigt das Spielerprofil mit Level, XP und Fortschritt.',
  usage: '!profile [@user]',
  category: 'Level',
  cooldownMs: 2000,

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

    const target = view.resolveTarget(ctx);
    const key = leveling.resolveUserKey(chatId, target.candidates);

    if (!key) {
      await reply('🤔 Ich konnte nicht herausfinden, wessen Profil du sehen willst.');
      return;
    }

    const record = leveling.getRecord(chatId, key);
    const progress = view.progressLine(record.xp);
    const rank = leveling.getRank(chatId, key);
    const board = leveling.getLeaderboard(chatId);
    const name = view.displayName({ record, jid: key, fallback: ctx.sender });
    const mention = view.mentionOf(key);

    const dailyReady = !record.dailyAt || Date.now() - record.dailyAt >= DAY_MS;
    const dailyLine = dailyReady
      ? `✅ verfügbar – \`${ctx.prefix}daily\``
      : `⏳ in ${formatWait(DAY_MS - (Date.now() - record.dailyAt))}`;

    const lines = [
      '╭─「 *SPIELERPROFIL* 」',
      `│ 👤 *Name:* ${name}`,
      `│ 🏅 *Level:* ${progress.level} – _${view.levelTitle(progress.level)}_`,
      `│ ⚡ *XP gesamt:* ${view.formatNumber(record.xp)}`,
      `│ 💬 *Nachrichten:* ${view.formatNumber(record.messages)}`,
      rank > 0 ? `│ 📈 *Platz:* ${rank} von ${board.length}` : '│ 📈 *Platz:* noch nicht gelistet',
      `│ 🎁 *Tagesbonus:* ${dailyLine}`,
      `│ 📅 *Dabei seit:* ${formatDate(record.firstSeenAt || record.lastXpAt)}`,
      '╰───────────────────',
      '',
      `*Fortschritt:* ${progress.text}`,
      `*Nächstes Level:* noch ${view.formatNumber(view.xpToNextLevel(record.xp))} XP`,
      '',
      `_${personality.rankComment(progress.level)}_`,
    ];

    await reply(lines.join('\n'), mention ? { mentions: [key] } : {});
  },
};
