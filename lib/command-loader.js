'use strict';

/**
 * ============================================================================
 *  SyrakBot – Command-Loader
 * ============================================================================
 *
 *  Jeder Befehl liegt in einer eigenen Datei unter `commands/`. Der Loader
 *  liest sie ein und baut daraus eine Registry (Name + Aliase).
 *
 *  Eigenschaften:
 *    - Ein kaputter Befehl darf den Start NICHT verhindern. Er wird geloggt
 *      und übersprungen; alle anderen laufen weiter.
 *    - Doppelte Namen sind ein Fehler (der zweite Befehl wird verworfen).
 *    - Doppelte Aliase werden nur gewarnt (der erste gewinnt).
 *    - Namen dürfen Unicode enthalten, damit deutsche Aliase wie
 *      "befördern" oder "wähle" funktionieren.
 *    - `reload: true` liest die Dateien neu ein (für !reload).
 */

const fs = require('fs');
const path = require('path');

/**
 * Erlaubte Zeichen für Befehlsnamen und Aliase.
 *
 * Unicode-freundlich: Buchstaben (inkl. ä, ö, ü, ß) und Ziffern am Anfang,
 * danach zusätzlich `_` und `-`. Höchstens 32 Zeichen.
 */
const NAME_PATTERN = /^[\p{L}\p{N}][\p{L}\p{N}_-]{0,31}$/u;

/** Standardwerte für ein Command-Modul */
const DEFAULTS = {
  aliases: [],
  description: '',
  usage: '',
  category: 'Allgemein',
  groupOnly: false,
  adminOnly: false,
  ownerOnly: false,
  botAdminOnly: false,
  needsMetadata: false,
  hidden: false,
  cooldownMs: null,
};

/**
 * Normalisiert ein geladenes Command-Modul.
 *
 * @param {object} command
 * @param {string} file
 * @returns {object}
 */
function normalizeCommand(command, file) {
  if (!command || typeof command !== 'object') {
    throw new Error('Modul exportiert kein Objekt.');
  }

  if (typeof command.name !== 'string' || command.name.trim() === '') {
    throw new Error('Feld "name" fehlt oder ist ungültig.');
  }

  if (typeof command.execute !== 'function') {
    throw new Error('Funktion "execute()" fehlt.');
  }

  const name = command.name.trim().toLowerCase();

  if (!NAME_PATTERN.test(name)) {
    throw new Error(`Befehlsname "${name}" enthält ungültige Zeichen.`);
  }

  const aliases = Array.isArray(command.aliases)
    ? command.aliases
        .map((alias) => String(alias || '').trim().toLowerCase())
        .filter((alias) => {
          if (!alias) return false;
          if (!NAME_PATTERN.test(alias)) {
            throw new Error(`Alias "${alias}" enthält ungültige Zeichen.`);
          }
          return alias !== name;
        })
    : [];

  return {
    ...DEFAULTS,
    ...command,
    name,
    aliases: [...new Set(aliases)],
    file,
  };
}

/**
 * Lädt alle Commands aus einem Verzeichnis.
 *
 * @param {string} [directory]
 * @param {{logger?: object, reload?: boolean}} [options]
 * @returns {Map<string, object>}
 */
function loadCommands(directory = path.join(__dirname, '..', 'commands'), options = {}) {
  const logger = options.logger || null;
  const registry = new Map();

  if (!fs.existsSync(directory)) {
    if (logger) logger.error(`Command-Verzeichnis nicht gefunden: ${directory}`);
    return registry;
  }

  const files = fs
    .readdirSync(directory)
    .filter((file) => file.endsWith('.js') && !file.startsWith('_'))
    .sort();

  for (const file of files) {
    const fullPath = path.resolve(directory, file);

    try {
      if (options.reload) delete require.cache[require.resolve(fullPath)];

      const loaded = require(fullPath);
      const raw = loaded && loaded.default ? loaded.default : loaded;
      const command = normalizeCommand(raw, file);

      if (registry.has(command.name)) {
        throw new Error(`Befehlsname "${command.name}" ist doppelt vergeben.`);
      }

      registry.set(command.name, command);

      for (const alias of command.aliases) {
        if (registry.has(alias)) {
          if (logger) {
            logger.warn(`Alias "${alias}" von "${command.name}" ist bereits vergeben – übersprungen.`);
          }
          continue;
        }
        registry.set(alias, command);
      }

      if (logger) logger.debug(`Command geladen: ${file} → ${command.name}`);
    } catch (error) {
      if (logger) logger.error({ err: error, file }, `Command "${file}" konnte nicht geladen werden`);
    }
  }

  if (logger) logger.info(`${registry.size} Command-Einträge geladen (inkl. Aliase).`);
  return registry;
}

/**
 * Alle Commands ohne Duplikate, alphabetisch sortiert.
 *
 * @param {Map<string, object>} registry
 * @param {{includeHidden?: boolean}} [options]
 * @returns {object[]}
 */
function getUniqueCommands(registry, options = {}) {
  const unique = [...new Set(registry.values())];
  const filtered = options.includeHidden ? unique : unique.filter((command) => !command.hidden);
  return filtered.sort((a, b) => a.name.localeCompare(b.name, 'de'));
}

/**
 * Nach Kategorie gruppiert, in fester Reihenfolge.
 *
 * @param {object[]} commands
 * @param {string[]} order
 * @returns {Map<string, object[]>}
 */
function groupByCategory(commands, order = []) {
  const groups = new Map();

  for (const command of commands) {
    const category = command.category || 'Sonstiges';
    if (!groups.has(category)) groups.set(category, []);
    groups.get(category).push(command);
  }

  return new Map(
    [...groups.entries()].sort((a, b) => {
      const indexA = order.indexOf(a[0]);
      const indexB = order.indexOf(b[0]);
      return (
        (indexA === -1 ? 99 : indexA) - (indexB === -1 ? 99 : indexB) || a[0].localeCompare(b[0], 'de')
      );
    }),
  );
}

module.exports = { loadCommands, getUniqueCommands, groupByCategory, normalizeCommand, NAME_PATTERN, DEFAULTS };
