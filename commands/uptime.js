'use strict';

/**
 * !uptime – wie lange läuft der Bot schon?
 */

const { formatDuration } = require('../lib/format');

module.exports = {
  name: 'uptime',
  aliases: ['laufzeit'],
  description: 'Zeigt, wie lange der Bot bereits läuft.',
  usage: '!uptime',
  category: 'Info',

  async execute(ctx) {
    const { helpers, reply } = ctx;

    const uptimeMs = process.uptime() * 1000;

    const lines = [
      '⏱️ *Laufzeit*',
      '',
      `*Bot:* ${formatDuration(uptimeMs)}`,
      `*Serverzeit:* ${helpers.formatTime()}`,
    ];

    await reply(lines.join('\n'));
  },
};
