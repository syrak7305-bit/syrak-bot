'use strict';

/**
 * Tests für die aus SyrakBot 2.0 übernommenen Befehle.
 *
 * Geprüft wird, dass jeder Altbefehl weiterhin existiert und reagiert.
 * Netzwerkabhängige Befehle (weather, wiki) werden nur auf ihre
 * Fehlerbehandlung getestet, nicht auf echte API-Antworten.
 */

const test = require('node:test');
const assert = require('node:assert/strict');

const {
  createHarness,
  buildGroupMetadata,
  GROUP_JID,
  USER_JID,
  OWNER_JID,
  BOT_JID,
} = require('./helpers/harness');
const config = require('../config');

const ADMIN_JID = '4915133333333@s.whatsapp.net';

/**
 * Standardumgebung mit Admin-Rolle für den Owner.
 *
 * @param {object} [overrides]
 * @returns {object}
 */
function setup(overrides = {}) {
  return createHarness({
    groupMetadata: buildGroupMetadata({
      owner: OWNER_JID,
      admins: [ADMIN_JID],
      members: [USER_JID],
    }),
    ...overrides,
  });
}

/* -------------------------------------------------------------------------- */
/*  Registrierung                                                              */
/* -------------------------------------------------------------------------- */

test('Alle 11 Altbefehle sind registriert', () => {
  const env = setup();
  try {
    const expected = [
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

    for (const name of expected) {
      assert.ok(env.registry.has(name), `Befehl "${name}" fehlt in der Registry`);
    }
  } finally {
    env.cleanup();
  }
});

/* -------------------------------------------------------------------------- */
/*  !ping                                                                      */
/* -------------------------------------------------------------------------- */

test('!ping antwortet mit Pong und Antwortzeit', async () => {
  const env = setup();
  try {
    await env.runCommand('!ping', { chatId: GROUP_JID });
    const text = env.lastSent()?.content?.text || '';

    assert.match(text, /Pong/i);
    assert.match(text, /Antwortzeit/i);
  } finally {
    env.cleanup();
  }
});

test('!ping funktioniert auch im Privatchat', async () => {
  const env = setup();
  try {
    await env.runCommand('!ping', { chatId: USER_JID });
    const text = env.lastSent()?.content?.text || '';

    assert.match(text, /Pong/i);
  } finally {
    env.cleanup();
  }
});

/* -------------------------------------------------------------------------- */
/*  !help                                                                      */
/* -------------------------------------------------------------------------- */

test('!help listet Befehle nach Kategorien', async () => {
  const env = setup();
  try {
    await env.runCommand('!help', { chatId: USER_JID });
    const text = env.lastSent()?.content?.text || '';

    assert.match(text, /Befehlsübersicht/i);
    assert.match(text, /!ping/);
    assert.match(text, /!menu/);
    assert.match(text, /Allgemein/);
  } finally {
    env.cleanup();
  }
});

test('!help <befehl> zeigt Details', async () => {
  const env = setup();
  try {
    await env.runCommand('!help sticker', { chatId: USER_JID });
    const text = env.lastSent()?.content?.text || '';

    assert.match(text, /sticker/i);
    assert.match(text, /Nutzung/i);
  } finally {
    env.cleanup();
  }
});

test('!help mit unbekanntem Befehl gibt Hinweis', async () => {
  const env = setup();
  try {
    await env.runCommand('!help gibtEsNicht', { chatId: USER_JID });
    const text = env.lastSent()?.content?.text || '';

    assert.match(text, /Kein Befehl/i);
  } finally {
    env.cleanup();
  }
});

test('!help ist über Aliase h, commands und hilfe erreichbar', async () => {
  const env = setup();
  try {
    for (const alias of ['!h', '!commands', '!hilfe']) {
      await env.runCommand(alias, { chatId: USER_JID });
      const text = env.lastSent()?.content?.text || '';
      assert.match(text, /Befehlsübersicht/i, `Alias ${alias} funktioniert nicht`);
    }
  } finally {
    env.cleanup();
  }
});

/* -------------------------------------------------------------------------- */
/*  !info                                                                      */
/* -------------------------------------------------------------------------- */

test('!info zeigt Version und Systemdaten', async () => {
  const env = setup();
  try {
    await env.runCommand('!info', { chatId: USER_JID });
    const text = env.lastSent()?.content?.text || '';

    assert.match(text, new RegExp(config.version.replace(/\./g, '\\.')));
    assert.match(text, /Node\.js/i);
    assert.match(text, /Präfix/i);
  } finally {
    env.cleanup();
  }
});

test('!info ist über den Alias botinfo erreichbar', async () => {
  const env = setup();
  try {
    await env.runCommand('!botinfo', { chatId: USER_JID });
    const text = env.lastSent()?.content?.text || '';

    assert.match(text, new RegExp(config.version.replace(/\./g, '\\.')));
  } finally {
    env.cleanup();
  }
});

/* -------------------------------------------------------------------------- */
/*  !owner                                                                     */
/* -------------------------------------------------------------------------- */

test('!owner sendet die Kontaktkarte des Owners', async () => {
  const env = setup();
  try {
    await env.runCommand('!owner', { chatId: USER_JID });
    const content = env.lastSent()?.content || {};

    assert.ok(content.contacts, 'Es wurde keine Kontaktkarte gesendet');
    assert.ok(
      Array.isArray(content.contacts.contacts) && content.contacts.contacts.length > 0,
      'Die Kontaktliste ist leer',
    );
    assert.match(content.contacts.contacts[0].vcard, /BEGIN:VCARD/);
  } finally {
    env.cleanup();
  }
});

/* -------------------------------------------------------------------------- */
/*  !tagall                                                                   */
/* -------------------------------------------------------------------------- */

test('!tagall verweigert Nicht-Admins', async () => {
  const env = setup();
  try {
    await env.runCommand('!tagall', { chatId: GROUP_JID, sender: USER_JID });
    const text = env.lastSent()?.content?.text || '';

    assert.match(text, /nur für Gruppen-Admins/i);
  } finally {
    env.cleanup();
  }
});

test('!tagall funktioniert für Admins und erwähnt Mitglieder', async () => {
  const env = setup();
  try {
    await env.runCommand('!tagall Hallo', { chatId: GROUP_JID, sender: ADMIN_JID });
    const last = env.lastSent();

    assert.ok(last, 'Es wurde nichts gesendet');
    assert.ok(
      Array.isArray(last.content?.mentions) && last.content.mentions.length > 0,
      'Es wurden keine Mentions übergeben',
    );
  } finally {
    env.cleanup();
  }
});

test('!tagall verweigert die Nutzung im Privatchat', async () => {
  const env = setup();
  try {
    await env.runCommand('!tagall', { chatId: USER_JID, sender: ADMIN_JID });
    const text = env.lastSent()?.content?.text || '';

    assert.match(text, /nur in Gruppen/i);
  } finally {
    env.cleanup();
  }
});

/* -------------------------------------------------------------------------- */
/*  !kick / !promote / !demote                                                */
/* -------------------------------------------------------------------------- */

test('!kick verweigert Nicht-Admins', async () => {
  const env = setup();
  try {
    await env.runCommand('!kick @4915122222222', { chatId: GROUP_JID, sender: USER_JID });
    const text = env.lastSent()?.content?.text || '';

    assert.match(text, /nur für Gruppen-Admins/i);
  } finally {
    env.cleanup();
  }
});

test('!kick ohne Ziel gibt Hinweis (Bot ist Admin)', async () => {
  const env = createHarness({
    groupMetadata: buildGroupMetadata({
      owner: OWNER_JID,
      admins: [ADMIN_JID, BOT_JID],
      members: [USER_JID],
    }),
  });
  try {
    await env.runCommand('!kick', { chatId: GROUP_JID, sender: ADMIN_JID });
    const text = env.lastSent()?.content?.text || '';

    assert.match(text, /kick/i);
  } finally {
    env.cleanup();
  }
});

test('!kick verweigert, wenn der Bot kein Admin ist', async () => {
  const env = setup();
  try {
    await env.runCommand('!kick @4915122222222', { chatId: GROUP_JID, sender: ADMIN_JID });
    const text = env.lastSent()?.content?.text || '';

    assert.match(text, /Admin-Rechte/i);
  } finally {
    env.cleanup();
  }
});

test('!promote verweigert Nicht-Admins', async () => {
  const env = setup();
  try {
    await env.runCommand('!promote @4915122222222', { chatId: GROUP_JID, sender: USER_JID });
    const text = env.lastSent()?.content?.text || '';

    assert.match(text, /nur für Gruppen-Admins/i);
  } finally {
    env.cleanup();
  }
});

test('!demote verweigert Nicht-Admins', async () => {
  const env = setup();
  try {
    await env.runCommand('!demote @4915133333333', { chatId: GROUP_JID, sender: USER_JID });
    const text = env.lastSent()?.content?.text || '';

    assert.match(text, /nur für Gruppen-Admins/i);
  } finally {
    env.cleanup();
  }
});

/* -------------------------------------------------------------------------- */
/*  !sticker                                                                  */
/* -------------------------------------------------------------------------- */

test('!sticker ohne Bild gibt Hinweis', async () => {
  const env = setup();
  try {
    await env.runCommand('!sticker', { chatId: GROUP_JID });
    const text = env.lastSent()?.content?.text || '';

    assert.match(text, /sticker/i);
  } finally {
    env.cleanup();
  }
});

/* -------------------------------------------------------------------------- */
/*  !weather / !wiki – nur Fehlerbehandlung                                   */
/* -------------------------------------------------------------------------- */

test('!weather ohne Ort gibt Nutzungshinweis', async () => {
  const env = setup();
  try {
    await env.runCommand('!weather', { chatId: USER_JID });
    const text = env.lastSent()?.content?.text || '';

    assert.match(text, /weather|Ort/i);
  } finally {
    env.cleanup();
  }
});

test('!wiki ohne Begriff gibt Nutzungshinweis', async () => {
  const env = setup();
  try {
    await env.runCommand('!wiki', { chatId: USER_JID });
    const text = env.lastSent()?.content?.text || '';

    assert.match(text, /wiki|Nutzung/i);
  } finally {
    env.cleanup();
  }
});

/* -------------------------------------------------------------------------- */
/*  Unbekannter Befehl                                                        */
/* -------------------------------------------------------------------------- */

test('Unbekannter Befehl erhält hilfreiche Antwort', async () => {
  const env = setup();
  try {
    await env.runCommand('!gibtsnicht', { chatId: USER_JID });
    const text = env.lastSent()?.content?.text || '';

    assert.match(text, /Unbekannter Befehl/i);
    assert.match(text, /help/i);
  } finally {
    env.cleanup();
  }
});
