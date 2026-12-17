'use strict';

/**
 * !stats – Nutzungsstatistik des Bots.
 *
 *   !stats        → Übersicht
 *   !stats top    → meistgenutzte Befehle (Top 10)
 *
 * Zählt Nachrichten und Befehle seit dem ersten Start. Die Zähler liegen
 * im Arbeitsspeicher und werden regelmäßig in den Store geschrieben.
 * Es werden keine Nachrichteninhalte gespeichert – nur Zahlen.
 */

const { formatDuration } = require('../lib/format');

/**
 * Formatiert eine Zahl mit Tausenderpunkten.
 *
 * @param {number} value
 * @returns {string}
 */
function formatNumber(value) {
  return new Intl.NumberFormat('de-DE').format(Number(value) || 0);
}

module.exports = {
  name: 'stats',
  aliases: ['statistik', 'zahlen', 'counter'],
  description: 'Zeigt Nutzungsstatistiken des Bots.',
  usage: '!stats [top]',
  category: 'Info',

  async execute(ctx) {
    const { getStats, store, prefix, reply, args, commands } = ctx;

    const stats = typeof getStats === 'function' ? getStats() : null;

    if (!stats) {
      await reply('⚠️ Statistiken sind gerade nicht verfügbar.');
      return;
    }

    const chats = Object.keys(store?.data?.chats || {});
    const groups = chats.filter((chatId) => chatId.endsWith('@g.us'));
    const uniqueCommands = new Set([...commands.values()].map((command) => command.name)).size;

    const sorted = Object.entries(stats.byCommand).sort((a, b) => b[1] - a[1]);

    /* ---- Top-Liste --------------------------------------------------- */
    if (String(args[0] || '').toLowerCase() === 'top') {
      if (sorted.length === 0) {
        await reply('📊 Noch keine Befehle ausgeführt.');
        return;
      }

      const lines = ['🏆 *Meistgenutzte Befehle*', ''];

      sorted.slice(0, 10).forEach(([name, count], index) => {
        lines.push(`${index + 1}. *${prefix}${name}* – ${formatNumber(count)}×`);
      });

      await reply(lines.join('\n'));
      return;
    }

    const lines = [
      '📊 *Statistik*',
      '',
      `💬 *Nachrichten verarbeitet:* ${formatNumber(stats.messages)}`,
      `⚡ *Befehle ausgeführt:* ${formatNumber(stats.commands)}`,
      `❌ *Befehlsfehler:* ${formatNumber(stats.errors)}`,
      `📚 *Befehle verfügbar:* ${uniqueCommands}`,
      '',
      `👥 *Bekannte Chats:* ${chats.length} (davon ${groups.length} Gruppen)`,
      `⏱️ *Laufzeit (Prozess):* ${formatDuration(process.uptime() * 1000)}`,
      `📅 *Zähler seit:* ${new Date(stats.since).toLocaleDateString('de-DE')}`,
      '',
      `*Top-Befehle:* *${prefix}stats top*`,
      `_Es werden nur Zahlen gespeichert, keine Nachrichteninhalte._`,
    ];

    await reply(lines.join('\n'));
  },
};
