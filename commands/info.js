'use strict';

/**
 * !info – technische und organisatorische Informationen über den Bot.
 */

const os = require('os');
const pkg = require('../package.json');

module.exports = {
  name: 'info',
  aliases: ['botinfo', 'bot'],
  description: 'Zeigt Infos und Laufzeitdaten des Bots.',
  usage: '!info',
  category: 'Info',

  async execute(ctx) {
    const { helpers, config, commands, reply, isGroup, isAdmin, isOwner, isBotAdmin } = ctx;

    // Gruppen-Metadaten bei Bedarf nachladen (info ist nicht groupOnly)
    const groupMetadata = ctx.groupMetadata || (isGroup ? await ctx.getGroupMetadata() : null);

    const memory = process.memoryUsage();
    const uniqueCommands = [...new Set(commands.values())].filter((command) => !command.hidden).length;

    // Owner-Angabe: `config.ownerNumbers` allein ist falsch, weil bei
    // OWNER_AUTO_SELF das eigene Konto der Owner ist, ohne dass eine Nummer
    // eingetragen wurde. `getOwnerSummary()` kennt alle Quellen.
    const ownerSummary =
      typeof config.getOwnerSummary === 'function'
        ? config.getOwnerSummary()
        : {
            configured: config.ownerNumbers.length > 0,
            numbers: config.ownerNumbers,
            selfJids: [],
            jids: [],
            lids: [],
            source: 'OWNER_NUMBERS',
          };

    let ownerLine;
    if (!ownerSummary.configured) {
      ownerLine = 'nicht eingerichtet';
    } else if (ownerSummary.numbers.length > 0) {
      ownerLine = `${ownerSummary.numbers.length} Nummer${
        ownerSummary.numbers.length === 1 ? '' : 'n'
      } (${ownerSummary.source})`;
    } else {
      ownerLine = `eigenes Konto (${ownerSummary.source})`;
    }

    const lines = [
      `🤖 *${config.botName}*`,
      `_${pkg.description || 'WhatsApp-Gruppenbot'}._`,
      '',
      '*── System ──*',
      `• Version: ${pkg.version}`,
      `• Uptime: ${helpers.formatUptime(process.uptime() * 1000)}`,
      `• Serverzeit: ${helpers.formatTime()}`,
      `• Node.js: ${process.version}`,
      `• Plattform: ${process.platform} (${process.arch})`,
      `• CPU-Kerne: ${os.cpus().length}`,
      `• RAM (Prozess): ${helpers.formatBytes(memory.rss)}`,
      `• Heap: ${helpers.formatBytes(memory.heapUsed)} / ${helpers.formatBytes(memory.heapTotal)}`,
      '',
      '*── Bot ──*',
      `• Präfix: ${config.prefix}`,
      `• Commands: ${uniqueCommands}`,
      `• Owner: ${ownerLine}`,
      `• Gruppen-Whitelist: ${
        config.allowedGroups.length === 0 ? 'alle Gruppen' : `${config.allowedGroups.length} Gruppen`
      }`,
      `• Cooldown: ${(config.commandCooldownMs / 1000).toFixed(1)} s`,
      `• Zeitzone: ${config.timeZone}`,
    ];

    if (isGroup) {
      lines.push(
        '',
        '*── Diese Gruppe ──*',
        `• Name: ${groupMetadata?.subject || 'unbekannt'}`,
        `• Mitglieder: ${groupMetadata?.participants?.length ?? '?'}`,
        `• Deine Rolle: ${isOwner ? 'Bot-Owner' : isAdmin ? 'Admin' : 'Mitglied'}`,
        `• Bot ist Admin: ${isBotAdmin ? 'ja' : 'nein'}`,
      );
    }

    lines.push('', `_${pkg.name} v${pkg.version} · ${pkg.license}_`);

    await reply(lines.join('\n'));
  },
};
