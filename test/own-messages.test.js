'use strict';

/**
 * ============================================================================
 *  Tests: Eigene Nachrichten / fromMe
 * ============================================================================
 *
 *  WhatsApp liefert über `messages.upsert` auch Nachrichten, die vom eigenen
 *  Konto stammen (z. B. von einem zweiten verknüpften Gerät). Ohne Schutz
 *  würde der Bot auf sich selbst reagieren und Schleifen erzeugen.
 *
 *  Verhalten in SyrakBot 3.0:
 *
 *    - `key.fromMe` wird standardmäßig **nicht** verarbeitet
 *      (`config.processOwnMessages = false`)
 *    - Vom Bot selbst gesendete Nachrichten werden zusätzlich über ihre
 *      Nachrichten-ID erkannt und ignoriert (`isOwnSentId`)
 *    - Mit `processOwnMessages = true` werden eigene Nachrichten bewusst
 *      verarbeitet – aber nur einmal (keine Schleife)
 */

const test = require('node:test');
const assert = require('node:assert/strict');

const {
  createHarness,
  buildMessage,
  BOT_JID,
  OWNER_JID,
  USER_JID,
  GROUP_JID,
} = require('./helpers/harness');

/* -------------------------------------------------------------------------- */
/*  Standardverhalten                                                         */
/* -------------------------------------------------------------------------- */

test('processOwnMessages ist standardmäßig deaktiviert', () => {
  const config = require('../config');

  assert.equal(config.processOwnMessages, false);
});

test('Eigene Nachricht wird ohne Freigabe ignoriert', async () => {
  const env = createHarness();

  try {
    await env.dispatch(
      buildMessage({ chatId: USER_JID, sender: USER_JID, text: '!ping', fromMe: true }),
    );

    assert.equal(env.lastSent(), null);
  } finally {
    env.cleanup();
  }
});

test('Eigene Gruppennachricht wird ohne Freigabe ignoriert', async () => {
  const env = createHarness();

  try {
    await env.dispatch(
      buildMessage({ chatId: GROUP_JID, sender: USER_JID, text: '!ping', fromMe: true }),
    );

    assert.equal(env.lastSent(), null);
  } finally {
    env.cleanup();
  }
});

test('Fremde Nachricht wird weiterhin verarbeitet', async () => {
  const env = createHarness();

  try {
    await env.dispatch(
      buildMessage({ chatId: USER_JID, sender: USER_JID, text: '!ping', fromMe: false }),
    );

    assert.match(env.lastSent()?.content?.text || '', /Pong/i);
  } finally {
    env.cleanup();
  }
});

/* -------------------------------------------------------------------------- */
/*  Bewusste Freigabe                                                         */
/* -------------------------------------------------------------------------- */

test('Mit Freigabe wird eine eigene Nachricht verarbeitet', async () => {
  const env = createHarness({ configOverrides: { processOwnMessages: true } });

  try {
    await env.dispatch(
      buildMessage({ chatId: OWNER_JID, sender: OWNER_JID, text: '!ping', fromMe: true }),
    );

    assert.match(env.lastSent()?.content?.text || '', /Pong/i);
  } finally {
    env.cleanup();
  }
});

test('Mit Freigabe wird eine bereits gesendete Nachricht nicht doppelt verarbeitet', async () => {
  const env = createHarness({ configOverrides: { processOwnMessages: true } });

  try {
    // Der Bot sendet selbst eine Nachricht – deren ID wird gemerkt
    const sent = await env.handler.sendText(USER_JID, 'Hallo von mir');
    const sentId = sent?.key?.id;

    assert.ok(sentId, 'Die gesendete Nachricht hat keine ID');

    const before = env.socket.sent.length;

    await env.dispatch({
      key: { remoteJid: USER_JID, fromMe: true, id: sentId, participant: BOT_JID },
      message: { conversation: '!ping' },
    });

    assert.equal(env.socket.sent.length, before, 'Die eigene Nachricht wurde erneut verarbeitet');
  } finally {
    env.cleanup();
  }
});

test('isOwnSentId erkennt eine selbst gesendete Nachricht', async () => {
  const env = createHarness();

  try {
    const sent = await env.handler.sendText(USER_JID, 'Test');

    assert.equal(env.handler.isOwnSentId(sent.key.id), true);
    assert.equal(env.handler.isOwnSentId('voellig-andere-id'), false);
  } finally {
    env.cleanup();
  }
});

/* -------------------------------------------------------------------------- */
/*  Schleifenschutz                                                           */
/* -------------------------------------------------------------------------- */

test('Bot antwortet nicht auf seine eigene Antwort', async () => {
  const env = createHarness({ configOverrides: { processOwnMessages: true } });

  try {
    await env.dispatch(
      buildMessage({ chatId: USER_JID, sender: USER_JID, text: '!ping', fromMe: true }),
    );

    const first = env.lastSent();
    assert.ok(first, 'Es wurde keine Antwort gesendet');

    const countBefore = env.socket.sent.length;

    // Die eigene Antwort kommt als upsert zurück
    await env.dispatch({
      key: {
        remoteJid: USER_JID,
        fromMe: true,
        id: first.key?.id || 'UNKNOWN',
        participant: BOT_JID,
      },
      message: first.content,
    });

    assert.equal(env.socket.sent.length, countBefore, 'Es entstand eine Antwortschleife');
  } finally {
    env.cleanup();
  }
});

test('Ohne Freigabe löst auch eine Bot-Nachricht nichts aus', async () => {
  const env = createHarness();

  try {
    await env.dispatch({
      key: { remoteJid: USER_JID, fromMe: true, id: 'BOTMSG1', participant: BOT_JID },
      message: { conversation: '!ping' },
    });

    assert.equal(env.lastSent(), null);
  } finally {
    env.cleanup();
  }
});
