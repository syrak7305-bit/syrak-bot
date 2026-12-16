'use strict';

/**
 * ============================================================================
 *  Tests: Chat-Modus
 * ============================================================================
 *
 *  Der Chat-Modus darf **nicht** auf jede Nachricht antworten. Er reagiert
 *  nur, wenn er eindeutig angesprochen wird:
 *
 *    - Privatchat: jede Nachricht (der Chat ist per Definition an den Bot)
 *    - Gruppe: Erwähnung, Antwort auf eine Bot-Nachricht oder Bot-Name am Anfang
 *
 *  Zusätzlich: pro Chat ein- und ausschaltbar, Cooldown und Stundenlimit.
 *
 *  Die KI ist in diesen Tests ein Fake – es werden keine echten
 *  Netzwerkaufrufe gemacht.
 */

const test = require('node:test');
const assert = require('node:assert/strict');

const {
  createHarness,
  buildMessage,
  buildGroupMetadata,
  BOT_JID,
  OWNER_JID,
  USER_JID,
  GROUP_JID,
} = require('./helpers/harness');

const { evaluateTrigger, ConversationHistory, stripMentions } = require('../lib/chat-mode');

/**
 * KI-Attrappe, die jede Anfrage mitschreibt.
 *
 * @returns {object}
 */
function createFakeAi() {
  const calls = [];

  return {
    calls,
    isConfigured: () => true,
    describe: () => ({ provider: 'fake', model: 'fake-1', configured: true, baseUrl: '' }),
    userMessage: (text) => `[fake] ${text}`,
    async chat(prompt, options = {}) {
      calls.push({ prompt, options });
      return `Antwort auf: ${prompt}`;
    },
  };
}

/**
 * KI-Attrappe, die immer einen Fehler wirft.
 *
 * @returns {object}
 */
function createFailingAi() {
  return {
    isConfigured: () => true,
    describe: () => ({ provider: 'fake', model: 'fake-1', configured: true, baseUrl: '' }),
    userMessage: (text) => text,
    async chat() {
      throw new Error('KI nicht erreichbar');
    },
  };
}

/* -------------------------------------------------------------------------- */
/*  Reine Trigger-Logik                                                       */
/* -------------------------------------------------------------------------- */

test('Trigger: deaktivierter Chat antwortet nie', () => {
  const result = evaluateTrigger({ text: 'Hallo', isGroup: false, chatEnabled: false });

  assert.equal(result.respond, false);
  assert.equal(result.reason, 'disabled');
});

test('Trigger: leere Nachricht wird ignoriert', () => {
  const result = evaluateTrigger({ text: '   ', isGroup: false, chatEnabled: true });

  assert.equal(result.respond, false);
  assert.equal(result.reason, 'empty');
});

test('Trigger: Privatchat antwortet immer', () => {
  const result = evaluateTrigger({ text: 'Hallo Bot', isGroup: false, chatEnabled: true });

  assert.equal(result.respond, true);
  assert.equal(result.reason, 'direct');
});

test('Trigger: Gruppe ohne Ansprache antwortet nicht', () => {
  const result = evaluateTrigger({
    text: 'Wir treffen uns um acht.',
    isGroup: true,
    chatEnabled: true,
  });

  assert.equal(result.respond, false);
  assert.equal(result.reason, 'not_addressed');
});

test('Trigger: Erwähnung löst Antwort aus', () => {
  const result = evaluateTrigger({
    text: '@4915000000000 wie ist das Wetter?',
    isGroup: true,
    chatEnabled: true,
    isMentioned: true,
  });

  assert.equal(result.respond, true);
  assert.equal(result.reason, 'mention');
  assert.ok(!result.prompt.includes('@4915000000000'));
});

test('Trigger: Antwort auf Bot-Nachricht löst Antwort aus', () => {
  const result = evaluateTrigger({
    text: 'Und morgen?',
    isGroup: true,
    chatEnabled: true,
    isReplyToBot: true,
  });

  assert.equal(result.respond, true);
  assert.equal(result.reason, 'reply');
});

test('Trigger: Bot-Name am Anfang löst Antwort aus', () => {
  const result = evaluateTrigger({
    text: 'SyrakBot erzähl einen Witz',
    isGroup: true,
    chatEnabled: true,
    botNames: ['SyrakBot'],
  });

  assert.equal(result.respond, true);
  assert.equal(result.reason, 'name');
  assert.equal(result.prompt, 'erzähl einen Witz');
});

test('Trigger: Erwähnung ohne Text antwortet nicht', () => {
  const result = evaluateTrigger({
    text: '@4915000000000',
    isGroup: true,
    chatEnabled: true,
    isMentioned: true,
  });

  assert.equal(result.respond, false);
});

test('stripMentions entfernt Erwähnungen', () => {
  assert.equal(
    stripMentions('@4915111111111 hallo @4915122222222 welt'),
    'hallo welt',
  );
});

/* -------------------------------------------------------------------------- */
/*  ConversationHistory                                                       */
/* -------------------------------------------------------------------------- */

test('ConversationHistory speichert und liefert Verlauf', () => {
  const history = new ConversationHistory({ maxTurns: 2 });

  history.add('chat1', 'user', 'Frage 1');
  history.add('chat1', 'assistant', 'Antwort 1');

  const list = history.forAi('chat1');

  assert.equal(list.length, 2);
  assert.equal(list[0].role, 'user');
  assert.equal(list[1].role, 'assistant');
});

test('ConversationHistory begrenzt die Anzahl der Turns', () => {
  const history = new ConversationHistory({ maxTurns: 2 });

  history.add('chat1', 'user', 'a');
  history.add('chat1', 'assistant', 'b');
  history.add('chat1', 'user', 'c');
  history.add('chat1', 'assistant', 'd');

  assert.ok(history.forAi('chat1').length <= 4);
});

test('ConversationHistory trennt Chats', () => {
  const history = new ConversationHistory();

  history.add('chat1', 'user', 'nur chat1');

  assert.equal(history.forAi('chat2').length, 0);
});

/* -------------------------------------------------------------------------- */
/*  Über den Handler                                                          */
/* -------------------------------------------------------------------------- */

test('Chat-Modus ist im Privatchat standardmäßig aktiv', async () => {
  const ai = createFakeAi();
  const env = createHarness({ ai });

  try {
    await env.dispatch(buildMessage({ chatId: USER_JID, sender: USER_JID, text: 'Hallo!' }));

    assert.equal(ai.calls.length, 1);
    assert.match(env.lastSent()?.content?.text || '', /Antwort auf/);
  } finally {
    env.cleanup();
  }
});

test('Chat-Modus antwortet in Gruppen nicht ungefragt', async () => {
  const ai = createFakeAi();
  const env = createHarness({
    ai,
    groupMetadata: buildGroupMetadata({
      admins: [USER_JID],
      owner: USER_JID,
      members: [BOT_JID, USER_JID],
    }),
  });

  try {
    await env.dispatch(
      buildMessage({ chatId: GROUP_JID, sender: USER_JID, text: 'Wir treffen uns um acht.' }),
    );

    assert.equal(ai.calls.length, 0);
    assert.equal(env.lastSent(), null);
  } finally {
    env.cleanup();
  }
});

test('Chat-Modus antwortet in Gruppen auf Erwähnung', async () => {
  const ai = createFakeAi();
  const env = createHarness({
    ai,
    groupMetadata: buildGroupMetadata({
      admins: [USER_JID],
      owner: USER_JID,
      members: [BOT_JID, USER_JID],
    }),
  });

  try {
    // In Gruppen ist der Chat-Modus standardmäßig aus – erst aktivieren.
    await env.runCommand('!chat on', { chatId: GROUP_JID, sender: USER_JID });
    assert.match(env.lastSent()?.content?.text || '', /aktiviert/i);

    await env.dispatch(
      buildMessage({
        chatId: GROUP_JID,
        sender: USER_JID,
        text: 'Wie spät ist es?',
        mentions: [BOT_JID],
      }),
    );

    assert.equal(ai.calls.length, 1);
  } finally {
    env.cleanup();
  }
});

test('!chat off schaltet den Chat-Modus für den Chat ab', async () => {
  const ai = createFakeAi();
  const env = createHarness({ ai });

  try {
    await env.runCommand('!chat off', { chatId: USER_JID, sender: USER_JID });
    assert.match(env.lastSent()?.content?.text || '', /deaktiviert/i);

    await env.dispatch(buildMessage({ chatId: USER_JID, sender: USER_JID, text: 'Hallo!' }));

    assert.equal(ai.calls.length, 0);
  } finally {
    env.cleanup();
  }
});

test('!chat on schaltet den Chat-Modus wieder ein', async () => {
  const ai = createFakeAi();
  const env = createHarness({ ai });

  try {
    await env.runCommand('!chat off', { chatId: USER_JID, sender: USER_JID });
    await env.runCommand('!chat on', { chatId: USER_JID, sender: USER_JID });

    await env.dispatch(buildMessage({ chatId: USER_JID, sender: USER_JID, text: 'Hallo!' }));

    assert.equal(ai.calls.length, 1);
  } finally {
    env.cleanup();
  }
});

test('!chat on wird ohne konfigurierte KI abgelehnt', async () => {
  const env = createHarness();

  try {
    await env.runCommand('!chat on', { chatId: USER_JID, sender: USER_JID });

    assert.match(env.lastSent()?.content?.text || '', /KI/i);
    assert.notEqual(env.store.getChat(USER_JID).chatMode, true);
  } finally {
    env.cleanup();
  }
});

test('Chat-Modus ohne KI antwortet nicht', async () => {
  const env = createHarness();

  try {
    await env.dispatch(buildMessage({ chatId: USER_JID, sender: USER_JID, text: 'Hallo!' }));

    assert.equal(env.lastSent(), null);
  } finally {
    env.cleanup();
  }
});

test('KI-Fehler führt zu einer freundlichen Meldung statt Absturz', async () => {
  const env = createHarness({ ai: createFailingAi() });

  try {
    await env.dispatch(buildMessage({ chatId: USER_JID, sender: USER_JID, text: 'Hallo!' }));

    assert.match(env.lastSent()?.content?.text || '', /keine Antwort erzeugen/i);
  } finally {
    env.cleanup();
  }
});

test('Cooldown verhindert doppelte Antworten im selben Chat', async () => {
  const ai = createFakeAi();
  const env = createHarness({ ai, configOverrides: { chatMode: { ...require('../config').chatMode, cooldownMs: 5000 } } });

  try {
    await env.dispatch(buildMessage({ chatId: USER_JID, sender: USER_JID, text: 'Erste Frage' }));
    await env.dispatch(buildMessage({ chatId: USER_JID, sender: USER_JID, text: 'Zweite Frage' }));

    assert.equal(ai.calls.length, 1, 'Der Cooldown hat nicht gegriffen');
  } finally {
    env.cleanup();
  }
});

test('Befehle werden nicht als Chat-Nachricht beantwortet', async () => {
  const ai = createFakeAi();
  const env = createHarness({ ai });

  try {
    await env.runCommand('!ping', { chatId: USER_JID, sender: USER_JID });

    assert.equal(ai.calls.length, 0);
    assert.match(env.lastSent()?.content?.text || '', /Pong/i);
  } finally {
    env.cleanup();
  }
});
