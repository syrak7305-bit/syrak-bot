'use strict';

/**
 * !status – technischer Zustand des Bots (Owner und Admins).
 *
 * Zeigt bewusst keine Secrets, keine Umgebungsvariablen und keine
 * IP-Adressen. Nur Laufzeit, Verbindung, KI-Status und Zähler.
 */

const { formatDuration, formatBytes, processMemory } = require('../lib/format');

module.exports = {
  name: 'status',
  aliases: ['zustand'],
  description: 'Zeigt den technischen Zustand des Bots.',
  usage: '!status',
  category: 'Info',
  adminOnly: true,

  async execute(ctx) {
    const { config, logger, reply, ai, reminders, chatHistory, commands } = ctx;

    const mem = processMemory();
    const aiInfo = ai.describe();

    const lines = [
      '📊 *Bot-Status*',
      '',
      `🤖 *Version:* ${config.version}`,
      `⏱️ *Laufzeit:* ${formatDuration(process.uptime() * 1000)}`,
      `🧠 *Speicher (RSS):* ${formatBytes(mem.rss)}`,
      `📦 *Heap:* ${formatBytes(mem.heapUsed)} / ${formatBytes(mem.heapTotal)}`,
      `🟢 *Node:* ${process.version}`,
      '',
      `🔌 *KI:* ${aiInfo.configured ? `aktiv (${aiInfo.provider}/${aiInfo.model})` : 'nicht konfiguriert'}`,
      `💬 *Chat-Modus:* ${config.chatMode.defaultMode}`,
      `📝 *Befehle geladen:* ${new Set([...commands.values()].map((c) => c.name)).size}`,
      `⏰ *Aktive Erinnerungen:* ${reminders ? reminders.all().length : 0}`,
      `🗂️ *Chat-Verläufe:* ${chatHistory ? chatHistory.size ?? '–' : '–'}`,
    ];

    logger.debug('Status abgefragt');

    await reply(lines.join('\n'));
  },
};
