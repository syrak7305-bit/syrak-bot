'use strict';

/**
 * !ping – prüft, ob der Bot lebt und wie schnell er antwortet.
 */

module.exports = {
  name: 'ping',
  aliases: ['p', 'speed'],
  description: 'Misst die Antwortzeit des Bots.',
  usage: '!ping',
  category: 'Allgemein',

  async execute(ctx) {
    const { sock, msg, chatId, helpers, reply } = ctx;

    const startedAt = Date.now();
    const placeholder = await reply('🏓 *Ping …*');
    const latency = Date.now() - startedAt;

    const timestamp = Number(msg?.messageTimestamp) * 1000;
    const queueTime = Number.isFinite(timestamp) && timestamp > 0 ? Math.max(0, Date.now() - timestamp) : null;

    const lines = [
      '🏓 *Pong!*',
      '',
      `⚡ *Antwortzeit:* ${latency} ms`,
      queueTime !== null ? `📥 *Nachricht → Bot:* ${queueTime} ms` : null,
      `⏱️ *Laufzeit:* ${helpers.formatUptime(process.uptime() * 1000)}`,
      `🕒 *Serverzeit:* ${helpers.formatTime()}`,
    ].filter(Boolean);

    const text = lines.join('\n');

    // Wenn möglich, die Platzhalter-Nachricht bearbeiten (weniger Spam im Chat).
    if (placeholder && placeholder.key) {
      try {
        await sock.sendMessage(chatId, { text, edit: placeholder.key });
        return;
      } catch (error) {
        ctx.logger.debug({ err: error }, 'Nachricht konnte nicht bearbeitet werden – sende neu.');
      }
    }

    await reply(text);
  },
};
