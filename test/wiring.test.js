'use strict';

/**
 * ============================================================================
 *  Tests: Verdrahtung von index.js → lib/handler.js
 * ============================================================================
 *
 *  Diese Datei prüft genau den Fehler, der SyrakBot 3.1 lahmgelegt hat:
 *
 *    index.js rief `handler.handleMessage(socket, msg)` und
 *    `handler.handleMessagesUpsert(socket, payload)` auf. Der Handler erwartet
 *    aber `handleMessage(msg)` bzw. `handleMessagesUpsert(payload)`. Dadurch
 *    bekam er den Socket als „Nachricht“, fand kein `msg.key` und brach ab –
 *    **jede** eingehende Nachricht wurde verworfen.
 *
 *  Die Tests gehen bewusst über die öffentliche API von `index.js` (nicht über
 *  den Handler direkt), damit ein solcher Verdrahtungsfehler nie wieder
 *  unbemerkt bleibt.
 */

// WICHTIG: Die Umgebung muss *vor* dem Laden von `config.js` gesetzt werden.
// `config.js` liest `process.env` beim ersten `require` ein – werden die
// Variablen später gesetzt, gelten weiter die Standardwerte (z. B. 3 s
// Befehls-Cooldown, der den zweiten `!ping`-Aufruf blockieren würde).
process.env.OWNER_AUTO_SELF = 'true';
process.env.PROCESS_OWN_MESSAGES = 'true';
process.env.EMIT_OWN_EVENTS = 'true';
process.env.OWNER_NUMBERS = '4915111111111';
process.env.COMMAND_COOLDOWN_MS = '0';
process.env.LOG_LEVEL = 'silent';

const test = require('node:test');
const assert = require('node:assert/strict');

const { buildMessage, OWNER_JID, USER_JID, GROUP_JID, BOT_JID } = require('./helpers/harness');

const bot = require('../index');

/**
 * Baut einen Fake-Socket, der alle Sendungen mitschreibt.
 *
 * @returns {object}
 */
function createSocket() {
  const sent = [];

  const socket = {
    sent,
    user: { id: BOT_JID, lid: '999999999999999@lid', name: 'SyrakBot' },
    async sendMessage(jid, content) {
      sent.push({ jid, content });
      return {
        key: { id: `SENT${sent.length}`, remoteJid: jid, fromMe: true },
        message: content,
      };
    },
    async sendPresenceUpdate() {},
    async groupMetadata() {
      return null;
    },
    end() {},
    ev: { on() {}, off() {}, removeAllListeners() {} },
  };

  return socket;
}

/**
 * @param {object} socket
 * @returns {string[]}
 */
function sentTexts(socket) {
  return socket.sent.map((entry) => entry.content?.text || '').filter(Boolean);
}

test('index.js: handleMessage(socket, msg) verarbeitet die Nachricht', async () => {
  const socket = createSocket();
  bot._internal.setSocket(socket);
  bot.loadCommands();

  await bot.handleMessage(socket, buildMessage({ text: '!ping', chatId: USER_JID, sender: USER_JID }));

  assert.ok(sentTexts(socket).some((text) => /Pong/i.test(text)), 'Ping-Antwort fehlt');
});

test('index.js: handleMessagesUpsert(socket, payload) verarbeitet das Payload', async () => {
  const socket = createSocket();
  bot._internal.setSocket(socket);
  bot.loadCommands();

  const handled = await bot.handleMessagesUpsert(socket, {
    messages: [buildMessage({ text: '!ping', chatId: USER_JID, sender: USER_JID })],
    type: 'notify',
  });

  assert.equal(handled, 1);
  assert.ok(sentTexts(socket).some((text) => /Pong/i.test(text)), 'Ping-Antwort fehlt');
});

test('index.js: eigene Nachricht (fromMe) des Owners wird beantwortet', async () => {
  const socket = createSocket();
  bot._internal.setSocket(socket);
  bot.loadCommands();

  const handled = await bot.handleMessagesUpsert(socket, {
    messages: [
      buildMessage({
        text: '!ping',
        chatId: OWNER_JID,
        sender: OWNER_JID,
        fromMe: true,
      }),
    ],
    type: 'notify',
  });

  assert.equal(handled, 1);
  assert.ok(sentTexts(socket).some((text) => /Pong/i.test(text)), 'Owner bekam keine Antwort');
});

test('index.js: eigene Nachricht in einer Gruppe wird beantwortet', async () => {
  const socket = createSocket();
  bot._internal.setSocket(socket);
  bot.loadCommands();

  const handled = await bot.handleMessagesUpsert(socket, {
    messages: [
      buildMessage({
        text: '!ping',
        chatId: GROUP_JID,
        sender: OWNER_JID,
        fromMe: true,
      }),
    ],
    type: 'notify',
  });

  assert.equal(handled, 1);
  assert.ok(sentTexts(socket).some((text) => /Pong/i.test(text)), 'Owner bekam keine Gruppen-Antwort');
});

test('index.js: Historie (type=append) wird nicht verarbeitet', async () => {
  const socket = createSocket();
  bot._internal.setSocket(socket);
  bot.loadCommands();

  const handled = await bot.handleMessagesUpsert(socket, {
    messages: [buildMessage({ text: '!ping', chatId: USER_JID, sender: USER_JID })],
    type: 'append',
  });

  assert.equal(handled, 0);
  assert.equal(socket.sent.length, 0);
});

test('index.js: leeres Payload führt nicht zu einem Fehler', async () => {
  const socket = createSocket();
  bot._internal.setSocket(socket);

  assert.equal(await bot.handleMessagesUpsert(socket, undefined), 0);
  assert.equal(await bot.handleMessagesUpsert(socket, {}), 0);
  assert.equal(await bot.handleMessagesUpsert(socket, { messages: [] }), 0);
});

test('index.js: Antwort des Bots löst keinen zweiten Befehl aus (keine Schleife)', async () => {
  const socket = createSocket();
  bot._internal.setSocket(socket);
  bot.loadCommands();

  // 1. Befehl des Owners
  await bot.handleMessagesUpsert(socket, {
    messages: [
      buildMessage({ text: '!ping', chatId: OWNER_JID, sender: OWNER_JID, fromMe: true, id: 'OWN1' }),
    ],
    type: 'notify',
  });

  const afterFirst = socket.sent.length;
  assert.ok(afterFirst > 0);

  // 2. WhatsApp spiegelt die Bot-Antwort als eigene Nachricht zurück.
  //    Sie muss anhand der Nachrichten-ID erkannt und ignoriert werden.
  const echo = {
    key: { remoteJid: OWNER_JID, fromMe: true, id: 'SENT1' },
    message: { conversation: '!ping' },
    messageTimestamp: Math.floor(Date.now() / 1000),
  };

  await bot.handleMessagesUpsert(socket, { messages: [echo], type: 'notify' });

  assert.equal(socket.sent.length, afterFirst, 'Bot hat auf die eigene Antwort reagiert');
});

test('index.js: unbekannte Nachricht ohne Text wird ignoriert', async () => {
  const socket = createSocket();
  bot._internal.setSocket(socket);
  bot.loadCommands();

  const handled = await bot.handleMessagesUpsert(socket, {
    messages: [{ key: { remoteJid: USER_JID, fromMe: false, id: 'X1' }, message: null }],
    type: 'notify',
  });

  assert.equal(handled, 1); // gezählt, aber ohne Wirkung
  assert.equal(socket.sent.length, 0);
});
