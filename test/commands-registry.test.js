'use strict';

/**
 * ============================================================================
 *  Tests: Befehlsregistry und Befehls-Smoke-Test (SyrakBot 3.1)
 * ============================================================================
 *
 *  Hintergrund: In 3.0 meldete der Bot beim Start „31 Befehle“, geplant waren
 *  32. Ursache: `commands/sticker.js` lud `sharp` am Dateianfang. Fehlte das
 *  native Modul, scheiterte der komplette Befehl beim Laden der Registry –
 *  und niemand hat es gemerkt, weil es nur eine Warnung im Log war.
 *
 *  Diese Tests stellen sicher, dass
 *    - alle 32 Befehle laden,
 *    - kein Alias doppelt vergeben ist,
 *    - alle Altbefehle aus 2.0 vorhanden sind,
 *    - jeder Befehl Metadaten besitzt und
 *    - jeder Befehl mindestens einmal fehlerfrei antwortet.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const {
  createHarness,
  buildGroupMetadata,
  GROUP_JID,
  OWNER_JID,
  BOT_JID,
} = require('./helpers/harness');
const { loadCommands } = require('../lib/command-loader');

const COMMANDS_DIR = path.join(__dirname, '..', 'commands');

/** Alle Dateien im Befehlsverzeichnis */
const commandFiles = fs
  .readdirSync(COMMANDS_DIR)
  .filter((file) => file.endsWith('.js') && !file.startsWith('_'));

/** Befehle aus SyrakBot 2.0, die auf keinen Fall verschwinden dürfen */
const LEGACY_COMMANDS = [
  'ping',
  'help',
  'info',
  'owner',
  'sticker',
  'tagall',
  'kick',
  'promote',
  'demote',
  'weather',
  'wiki',
];

/**
 * Befehle, die externe Dienste brauchen (Netzwerk oder KI). Sie werden im
 * Smoke-Test nur auf „hat geantwortet“ geprüft, nicht auf „kein Fehler“.
 */
const NETWORK_COMMANDS = new Set(['weather', 'wiki', 'define', 'translate', 'summarize', 'write']);

/* -------------------------------------------------------------------------- */
/*  Registry                                                                  */
/* -------------------------------------------------------------------------- */

test('Alle Befehlsdateien laden ohne Fehler', () => {
  const errors = [];
  const logger = {
    ...require('./helpers/harness').silentLogger,
    error: (payload, message) => errors.push({ payload, message }),
  };

  const registry = loadCommands(COMMANDS_DIR, { logger });

  assert.deepEqual(errors, [], `Befehle konnten nicht geladen werden: ${JSON.stringify(errors)}`);
  assert.ok(registry.size > 0);
});

test('Jede Befehlsdatei wird geladen (Datei- und Registry-Anzahl stimmen überein)', () => {
  const registry = loadCommands(COMMANDS_DIR, { logger: null });
  const unique = new Set(registry.values());

  // Bewusst keine feste Zahl: Neue Befehle sollen diesen Test nicht brechen.
  // Wichtig ist, dass *jede* Datei genau einen Befehl ergibt.
  assert.equal(
    unique.size,
    commandFiles.length,
    `${commandFiles.length} Dateien, aber ${unique.size} geladene Befehle`,
  );
  assert.ok(unique.size >= 48, `Es wurden nur ${unique.size} Befehle geladen`);
});

test('Kein Alias ist doppelt vergeben', () => {
  const registry = loadCommands(COMMANDS_DIR, { logger: null });

  // Jeder Eintrag muss auf genau einen Befehl zeigen; doppelte Aliase würden
  // dazu führen, dass ein Befehl einen anderen überschreibt.
  const seen = new Map();
  const conflicts = [];

  for (const command of new Set(registry.values())) {
    for (const name of [command.name, ...command.aliases]) {
      if (seen.has(name) && seen.get(name) !== command.name) {
        conflicts.push(`${name}: ${seen.get(name)} ↔ ${command.name}`);
      }
      seen.set(name, command.name);
    }
  }

  assert.deepEqual(conflicts, [], `Alias-Konflikte: ${conflicts.join(', ')}`);
});

test('„kontakt“ gehört zu !support, nicht zu !owner', () => {
  const registry = loadCommands(COMMANDS_DIR, { logger: null });

  assert.equal(registry.get('kontakt')?.name, 'support');
  assert.equal(registry.get('contact')?.name, 'support');
  assert.equal(registry.get('besitzer')?.name, 'owner');
});

test('Alle Befehle aus SyrakBot 2.0 sind vorhanden', () => {
  const registry = loadCommands(COMMANDS_DIR, { logger: null });

  for (const name of LEGACY_COMMANDS) {
    assert.ok(registry.has(name), `Altbefehl !${name} fehlt`);
  }
});

test('Jeder Befehl hat vollständige Metadaten', () => {
  const registry = loadCommands(COMMANDS_DIR, { logger: null });

  for (const command of new Set(registry.values())) {
    assert.ok(command.name, 'name fehlt');
    assert.ok(command.description, `!${command.name}: description fehlt`);
    assert.ok(command.usage, `!${command.name}: usage fehlt`);
    assert.ok(command.category, `!${command.name}: category fehlt`);
    assert.equal(typeof command.execute, 'function', `!${command.name}: execute fehlt`);
  }
});

test('Befehlsnamen sind eindeutig (keine Datei-Duplikate)', () => {
  const registry = loadCommands(COMMANDS_DIR, { logger: null });
  const names = [...new Set(registry.values())].map((command) => command.name);

  assert.equal(new Set(names).size, names.length);
});

/* -------------------------------------------------------------------------- */
/*  Smoke-Test: jeder Befehl antwortet                                        */
/* -------------------------------------------------------------------------- */

test('Jeder Befehl antwortet mindestens einmal ohne Absturz', async () => {
  const env = createHarness({
    groupMetadata: buildGroupMetadata({
      // Der Bot muss Admin sein, damit `botAdminOnly`-Befehle wirklich laufen
      // und nicht schon an der Rechteprüfung abbiegen.
      admins: [OWNER_JID, BOT_JID],
      owner: OWNER_JID,
      members: [OWNER_JID, BOT_JID],
    }),
  });

  const failures = [];

  try {
    const commands = [...new Set(env.registry.values())].sort((a, b) =>
      a.name.localeCompare(b.name),
    );

    for (const command of commands) {
      const before = env.socket.sent.length;

      const chatId = command.groupOnly || command.adminOnly || command.botAdminOnly ? GROUP_JID : OWNER_JID;

      // `!chat` würde den Chatmodus dauerhaft umschalten – deshalb nur
      // `!chat status` (verändert nichts).
      const text = command.name === 'chat' ? '!chat status' : `!${command.name}`;

      await env.runCommand(text, { chatId, sender: OWNER_JID });

      const after = env.socket.sent.length;
      const reply = env.sentTexts()[env.sentTexts().length - 1] || '';

      if (after === before) {
        failures.push(`!${command.name}: keine Antwort`);
        continue;
      }

      const isError = reply.startsWith('❌');
      if (isError && !NETWORK_COMMANDS.has(command.name)) {
        failures.push(`!${command.name}: ${reply.slice(0, 120)}`);
      }
    }
  } finally {
    env.cleanup();
  }

  assert.deepEqual(failures, [], failures.join('\n'));
});
