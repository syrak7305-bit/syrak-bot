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
 *  Verhalten in SyrakBot 3.1:
 *
 *    - `key.fromMe` wird standardmäßig **verarbeitet**
 *      (`config.processOwnMessages = true`), weil der Bot auf dem Konto
 *      seines Besitzers läuft und der Owner vom eigenen Handy aus steuern
 *      können muss.
 *    - Vom Bot selbst gesendete Nachrichten werden über ihre Nachrichten-ID
 *      (`isOwnSentId`) **und** über einen Text-Abgleich (`isOwnTextEcho`)
 *      erkannt und ignoriert.
 *    - Mit `processOwnMessages = false` bleibt alles gesperrt.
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

test('processOwnMessages ist standardmäßig aktiviert', () => {
  const config = require('../config');

  assert.equal(config.processOwnMessages, true);
});

test('emitOwnEvents ist standardmäßig aktiviert', () => {
  const config = require('../config');

  assert.equal(config.emitOwnEvents, true);
});

test('Eigene Nachricht wird mit Freigabe verarbeitet', async () => {
  const env = createHarness();

  try {
    await env.dispatch(
      buildMessage({ chatId: USER_JID, sender: USER_JID, text: '!ping', fromMe: true }),
    );

    assert.match(env.lastSent()?.content?.text || '', /Pong/i);
  } finally {
    env.cleanup();
  }
});

test('Eigene Gruppennachricht wird mit Freigabe verarbeitet', async () => {
  const env = createHarness();

  try {
    await env.dispatch(
      buildMessage({ chatId: GROUP_JID, sender: USER_JID, text: '!ping', fromMe: true }),
    );

    assert.match(env.lastSent()?.content?.text || '', /Pong/i);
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
/*  Abschalten                                                                */
/* -------------------------------------------------------------------------- */

test('Ohne Freigabe wird eine eigene Nachricht ignoriert', async () => {
  const env = createHarness({ configOverrides: { processOwnMessages: false } });

  try {
    await env.dispatch(
      buildMessage({ chatId: USER_JID, sender: USER_JID, text: '!ping', fromMe: true }),
    );

    assert.equal(env.lastSent(), null);
  } finally {
    env.cleanup();
  }
});

test('Ohne Freigabe löst auch eine Bot-Nachricht nichts aus', async () => {
  const env = createHarness({ configOverrides: { processOwnMessages: false } });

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

/* -------------------------------------------------------------------------- */
/*  Schleifenschutz                                                           */
/* -------------------------------------------------------------------------- */

test('Bereits gesendete Nachricht wird nicht doppelt verarbeitet', async () => {
  const env = createHarness();

  try {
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

test('Text-Echo wird erkannt, auch wenn die Nachrichten-ID unbekannt ist', async () => {
  const env = createHarness();

  try {
    await env.handler.sendText(USER_JID, 'Antwort des Bots');

    assert.equal(env.handler.isOwnTextEcho(USER_JID, 'Antwort des Bots'), true);
    assert.equal(env.handler.isOwnTextEcho(USER_JID, 'Etwas anderes'), false);
    assert.equal(env.handler.isOwnTextEcho(GROUP_JID, 'Antwort des Bots'), false);
  } finally {
    env.cleanup();
  }
});

test('Unbekannte ID mit identischem Text löst keine zweite Antwort aus', async () => {
  const env = createHarness();

  try {
    // Der Bot sendet eine Nachricht; die ID wird gemerkt, der Text ebenfalls.
    await env.handler.sendText(USER_JID, 'Antwort des Bots');
    const before = env.socket.sent.length;

    // WhatsApp spiegelt die Nachricht mit einer *anderen* ID zurück.
    await env.dispatch({
      key: { remoteJid: USER_JID, fromMe: true, id: 'FREMDE-ID-123', participant: BOT_JID },
      message: { conversation: 'Antwort des Bots' },
    });

    assert.equal(env.socket.sent.length, before, 'Der Text-Abgleich hat nicht gegriffen');
  } finally {
    env.cleanup();
  }
});

test('Bot antwortet nicht auf seine eigene Antwort', async () => {
  const env = createHarness();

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

test('Eigene Nachricht gilt als Owner-Nachricht', async () => {
  const env = createHarness({ configOverrides: { ownerNumbers: [], ownerLids: [] } });

  try {
    // fromMe = eigenes Konto = Owner, auch ohne OWNER_NUMBERS
    await env.dispatch(
      buildMessage({ chatId: OWNER_JID, sender: OWNER_JID, text: '!server', fromMe: true }),
    );

    assert.match(env.lastSent()?.content?.text || '', /Server-Informationen/i);
  } finally {
    env.cleanup();
  }
});
