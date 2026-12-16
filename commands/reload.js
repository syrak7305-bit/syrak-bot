'use strict';

/**
 * !reload – lädt alle Befehle neu (nur Owner).
 *
 * Praktisch nach dem Bearbeiten einer Befehlsdatei, ohne den Bot
 * komplett neu zu starten.
 */

module.exports = {
  name: 'reload',
  aliases: ['neuladen'],
  description: 'Lädt alle Befehle neu (nur Owner).',
  usage: '!reload',
  category: 'Sonstiges',
  ownerOnly: true,
  hidden: true,

  async execute(ctx) {
    const { reloadCommands, reply, logger, commands } = ctx;

    if (typeof reloadCommands !== 'function') {
      await reply('⚠️ Neuladen ist in dieser Umgebung nicht verfügbar.');
      return;
    }

    const before = new Set([...commands.values()].map((command) => command.name)).size;

    let registry;
    try {
      registry = reloadCommands();
    } catch (error) {
      logger.error({ err: error }, 'Neuladen fehlgeschlagen');
      await reply('❌ Beim Neuladen ist ein Fehler aufgetreten.');
      return;
    }

    const after = new Set([...registry.values()].map((command) => command.name)).length;

    await reply(
      [
        '🔄 *Befehle neu geladen*',
        '',
        `*Befehle vorher:* ${before}`,
        `*Befehle jetzt:* ${after}`,
        `*Einträge inkl. Aliase:* ${registry.size}`,
      ].join('\n'),
    );
  },
};
