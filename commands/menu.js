'use strict';

/**
 * !menu – kompakte Übersicht der wichtigsten Befehle.
 *
 * Anders als `!help` (das jeden Befehl einzeln auflistet) zeigt `!menu`
 * nur die Kurzform: eine Zeile pro Kategorie mit den Befehlsnamen.
 */

const CATEGORY_ICONS = {
  Allgemein: '🏠',
  Info: 'ℹ️',
  Wissen: '📚',
  Chat: '💬',
  Moderation: '🛡️',
  Gruppe: '👥',
  Tools: '🧰',
  'Spaß': '🎲',
  Level: '🏆',
  Sonstiges: '📦',
};

const CATEGORY_ORDER = [
  'Allgemein',
  'Info',
  'Wissen',
  'Chat',
  'Moderation',
  'Gruppe',
  'Tools',
  'Spaß',
  'Level',
];

module.exports = {
  name: 'menu',
  aliases: ['übersicht', 'uebersicht'],
  description: 'Zeigt eine kompakte Befehlsübersicht.',
  usage: '!menu',
  category: 'Allgemein',

  async execute(ctx) {
    const { commands, prefix, config, reply, isGroup } = ctx;

    const unique = [...new Set(commands.values())]
      .filter((command) => !command.hidden)
      .sort((a, b) => a.name.localeCompare(b.name, 'de'));

    const groups = new Map();
    for (const command of unique) {
      const category = command.category || 'Sonstiges';
      if (!groups.has(category)) groups.set(category, []);
      groups.get(category).push(command);
    }

    const ordered = [...groups.entries()].sort((a, b) => {
      const ia = CATEGORY_ORDER.indexOf(a[0]);
      const ib = CATEGORY_ORDER.indexOf(b[0]);
      return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib) || a[0].localeCompare(b[0], 'de');
    });

    const lines = [
      `🤖 *${config.botName}* – Menü`,
      '',
      `Präfix: *${prefix}* · Befehle: *${unique.length}* · ${isGroup ? 'Gruppe' : 'Privatchat'}`,
    ];

    for (const [category, list] of ordered) {
      const icon = CATEGORY_ICONS[category] || '•';
      const names = list.map((command) => `${prefix}${command.name}`).join(' · ');
      lines.push('', `${icon} *${category}*`, names);
    }

    lines.push(
      '',
      `ℹ️ Details zu einem Befehl: *${prefix}help <befehl>*`,
      `ℹ️ Vollständige Liste: *${prefix}help*`,
    );

    await reply(lines.join('\n'));
  },
};
