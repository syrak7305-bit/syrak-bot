'use strict';

/**
 * !help – zeigt alle Befehle, gruppiert nach Kategorien.
 * !help <befehl> – zeigt Details zu einem Befehl.
 */

const CATEGORY_ORDER = [
  'Allgemein',
  'Info',
  'Wissen',
  'Chat',
  'Moderation',
  'Gruppe',
  'Tools',
  'Spaß',
  'Sonstiges',
];

/**
 * @param {object[]} list
 * @returns {Map<string, object[]>}
 */
function groupByCategory(list) {
  const groups = new Map();
  for (const command of list) {
    const category = command.category || 'Sonstiges';
    if (!groups.has(category)) groups.set(category, []);
    groups.get(category).push(command);
  }

  return new Map(
    [...groups.entries()].sort((a, b) => {
      const indexA = CATEGORY_ORDER.indexOf(a[0]);
      const indexB = CATEGORY_ORDER.indexOf(b[0]);
      return (indexA === -1 ? 99 : indexA) - (indexB === -1 ? 99 : indexB) || a[0].localeCompare(b[0]);
    }),
  );
}

/**
 * @param {object} command
 * @param {string} prefix
 * @returns {string[]}
 */
function badges(command) {
  const result = [];
  if (command.ownerOnly) result.push('👑 Owner');
  if (command.adminOnly) result.push('🛡️ Admin');
  if (command.botAdminOnly) result.push('🤖 Bot-Admin');
  if (command.groupOnly) result.push('👥 Gruppe');
  return result;
}

module.exports = {
  name: 'help',
  aliases: ['h', 'commands', 'hilfe'],
  description: 'Zeigt alle verfügbaren Befehle.',
  usage: '!help [befehl]',
  category: 'Allgemein',

  async execute(ctx) {
    const { args, commands, prefix, config, reply, isGroup } = ctx;

    const unique = [...new Set(commands.values())]
      .filter((command) => !command.hidden)
      .sort((a, b) => a.name.localeCompare(b.name));

    /* ---- Detailansicht: !help sticker ---- */
    const query = (args[0] || '').toLowerCase();
    if (query) {
      const command = commands.get(query);

      if (!command) {
        await reply(`❓ Kein Befehl *${query}* gefunden.\nTippe *${prefix}help* für die Übersicht.`);
        return;
      }

      const lines = [
        `📖 *${prefix}${command.name}*`,
        '',
        command.description || 'Keine Beschreibung vorhanden.',
        '',
        `*Nutzung:* ${command.usage || `${prefix}${command.name}`}`,
      ];

      if (command.aliases.length > 0) {
        lines.push(`*Aliase:* ${command.aliases.map((alias) => `${prefix}${alias}`).join(', ')}`);
      }

      const flags = badges(command);
      if (flags.length > 0) lines.push(`*Benötigt:* ${flags.join(', ')}`);

      await reply(lines.join('\n'));
      return;
    }

    /* ---- Übersicht ---- */
    const groups = groupByCategory(unique);
    const lines = [
      `🤖 *${config.botName}* – Befehlsübersicht`,
      '',
      `Präfix: *${prefix}*  ·  Befehle: *${unique.length}*`,
      isGroup ? 'Modus: *Gruppe*' : 'Modus: *Privatchat*',
    ];

    for (const [category, list] of groups) {
      lines.push('', `*── ${category} ──*`);
      for (const command of list) {
        const flags = badges(command);
        const suffix = flags.length > 0 ? `  _(${flags.join(', ')})_` : '';
        lines.push(`• *${prefix}${command.name}* – ${command.description || 'Keine Beschreibung'}${suffix}`);
      }
    }

    lines.push(
      '',
      `ℹ️ Details: *${prefix}help <befehl>*`,
      `ℹ️ Bot-Infos: *${prefix}info*`,
    );

    await reply(lines.join('\n'));
  },
};
