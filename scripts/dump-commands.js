#!/usr/bin/env node
'use strict';

/**
 * Hilfsskript: listet alle geladenen Befehle mit Metadaten auf.
 * Nur für Entwickler/Dokumentation – nicht Teil des Bot-Betriebs.
 */

const { loadCommands } = require('../lib/command-loader');

const registry = loadCommands();

const rows = [...new Set(registry.values())]
  .map((command) => ({
    name: command.name,
    aliases: command.aliases || [],
    category: command.category || '–',
    description: command.description || '–',
    usage: command.usage || `!${command.name}`,
    ownerOnly: Boolean(command.ownerOnly),
    adminOnly: Boolean(command.adminOnly),
    groupOnly: Boolean(command.groupOnly),
    botAdminOnly: Boolean(command.botAdminOnly),
    hidden: Boolean(command.hidden),
    file: command.file ? command.file.split('/').pop() : '?',
  }))
  .sort((a, b) => a.category.localeCompare(b.category) || a.name.localeCompare(b.name));

for (const row of rows) {
  const flags = [
    row.ownerOnly ? 'owner' : '',
    row.adminOnly ? 'admin' : '',
    row.groupOnly ? 'group' : '',
    row.botAdminOnly ? 'botAdmin' : '',
    row.hidden ? 'hidden' : '',
  ]
    .filter(Boolean)
    .join(',') || 'alle';

  console.log(
    [
      row.name.padEnd(11),
      row.category.padEnd(9),
      flags.padEnd(14),
      (row.aliases.length ? row.aliases.join('/') : '-').padEnd(22),
      row.file.padEnd(16),
      row.description,
    ].join('| ')
  );
}

console.log(`\nGesamt: ${rows.length} Befehle`);
