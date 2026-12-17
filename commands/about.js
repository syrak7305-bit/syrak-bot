'use strict';

/**
 * !about – ausführliche Vorstellung des Bots.
 *
 * Der Text selbst liegt in `lib/personality.js` (`aboutText`). Hier werden nur
 * die dynamischen Werte eingesammelt: Versionsnummer, Befehlsanzahl, Laufzeit.
 * So bleibt der Charakter an einer Stelle pflegbar und die Zahlen kommen
 * trotzdem aus dem laufenden System.
 */

const { formatUptime } = require('../lib/helpers');

module.exports = {
  name: 'about',
  aliases: ['über', 'ueber'],
  description: 'Stellt den Bot, seine Entwicklung und seinen Entwickler vor.',
  usage: '!about',
  category: 'Allgemein',
  cooldownMs: 3000,

  async execute(ctx) {
    const { config, prefix, reply, commands, personality } = ctx;

    const commandCount = new Set([...commands.values()].map((command) => command.name)).size;
    const uptime = formatUptime(process.uptime() * 1000);

    const text =
      typeof personality?.aboutText === 'function'
        ? personality.aboutText({ config, prefix, commandCount, uptime })
        : `🤖 *${config.botName}* ${config.version}\n\nEin modularer WhatsApp-Bot auf Basis von Baileys.\n\n*Befehle:* ${commandCount}\n*Hilfe:* ${prefix}help`;

    await reply(text);
  },
};
