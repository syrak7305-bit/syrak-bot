'use strict';

/**
 * ============================================================================
 *  Tests: Fehlerbehandlung
 * ============================================================================
 *
 *  Ein einzelner fehlerhafter Befehl darf den Bot **nie** zum Absturz
 *  bringen. Diese Tests prüfen:
 *
 *    - Fehler in einem Befehl werden abgefangen und gemeldet
 *    - Timeouts greifen
 *    - fehlerhafte Nachrichten werden ignoriert
 *    - der Handler bleibt nach einem Fehler funktionsfähig
 *    - Befehle mit fehlenden Argumenten antworten statt zu werfen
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

/* -------------------------------------------------------------------------- */
/*  Fehler im Befehl                                                          */
/* -------------------------------------------------------------------------- */

test('Ein werfender Befehl stürzt den Bot nicht ab', async () => {
  const env = createHarness();

  try {
    // Befehl in die Registry einschleusen, der immer wirft
    env.registry.set('boom', {
      name: 'boom',
      aliases: [],
      description: 'Testbefehl',
      category: 'Sonstiges',
      async execute() {
        throw new Error('Absichtlicher Testfehler');
      },
    });

    await env.dispatch(buildMessage({ chatId: USER_JID, sender: USER_JID, text: '!boom' }));

    const text = env.lastSent()?.content?.text || '';
    assert.match(text, /Fehler/i);
    assert.match(text, /boom/);
  } finally {
    env.cleanup();
  }
});

test('Nach einem Fehler funktionieren andere Befehle weiter', async () => {
  const env = createHarness();

  try {
    env.registry.set('boom', {
      name: 'boom',
      aliases: [],
      description: 'Testbefehl',
      category: 'Sonstiges',
      async execute() {
        throw new Error('Absichtlicher Testfehler');
      },
    });

    await env.dispatch(buildMessage({ chatId: USER_JID, sender: USER_JID, text: '!boom' }));
    await env.runCommand('!ping', { chatId: USER_JID, sender: USER_JID });

    assert.match(env.lastSent()?.content?.text || '', /Pong/i);
  } finally {
    env.cleanup();
  }
});

test('Ein hängender Befehl läuft in den Timeout', async () => {
  const env = createHarness({ configOverrides: { commandTimeoutMs: 120 } });

  try {
    env.registry.set('haengt', {
      name: 'haengt',
      aliases: [],
      description: 'Testbefehl',
      category: 'Sonstiges',
      async execute() {
        await new Promise((resolve) => setTimeout(resolve, 2000));
      },
    });

    await env.dispatch(buildMessage({ chatId: USER_JID, sender: USER_JID, text: '!haengt' }));

    const text = env.lastSent()?.content?.text || '';
    assert.match(text, /Zeitüberschreitung|Fehler/i);
  } finally {
    env.cleanup();
  }
});

test('Senden schlägt fehl – der Bot bleibt stabil', async () => {
  const env = createHarness();

  try {
    env.socket.sendMessage = async () => {
      throw new Error('Netzwerk weg');
    };

    await env.dispatch(buildMessage({ chatId: USER_JID, sender: USER_JID, text: '!ping' }));

    // Kein Absturz – danach wieder normal arbeiten
    env.socket.sendMessage = async (jid, content, options) => {
      const entry = { jid, content, options, id: 'X1' };
      env.socket.sent.push(entry);
      return { key: { id: 'X1', remoteJid: jid, fromMe: true }, message: content };
    };

    await env.runCommand('!ping', { chatId: USER_JID, sender: USER_JID });
    assert.match(env.lastSent()?.content?.text || '', /Pong/i);
  } finally {
    env.cleanup();
  }
});

/* -------------------------------------------------------------------------- */
/*  Fehlerhafte Eingaben                                                      */
/* -------------------------------------------------------------------------- */

test('Nachricht ohne Inhalt wird ignoriert', async () => {
  const env = createHarness();

  try {
    await env.dispatch({ key: { remoteJid: USER_JID, id: 'E1', fromMe: false }, message: null });

    assert.equal(env.lastSent(), null);
  } finally {
    env.cleanup();
  }
});

test('Nachricht ohne key wird ignoriert', async () => {
  const env = createHarness();

  try {
    await env.dispatch({ message: { conversation: '!ping' } });

    assert.equal(env.lastSent(), null);
  } finally {
    env.cleanup();
  }
});

test('Leerer upsert-Nutzdatenblock wird ignoriert', async () => {
  const env = createHarness();

  try {
    await env.handler.handleMessagesUpsert({});
    await env.handler.handleMessagesUpsert({ messages: [] });

    assert.equal(env.lastSent(), null);
  } finally {
    env.cleanup();
  }
});

test('Unbekannter Befehl erhält einen Hinweis', async () => {
  const env = createHarness();

  try {
    await env.runCommand('!gibtsnicht', { chatId: USER_JID, sender: USER_JID });

    const text = env.lastSent()?.content?.text || '';
    assert.match(text, /Unbekannter Befehl/i);
    assert.match(text, /!help/i);
  } finally {
    env.cleanup();
  }
});

test('Unbekannter Befehl wird bei deaktivierter Option nicht beantwortet', async () => {
  const env = createHarness({ configOverrides: { replyToUnknownCommands: false } });

  try {
    await env.runCommand('!gibtsnicht', { chatId: USER_JID, sender: USER_JID });

    assert.equal(env.lastSent(), null);
  } finally {
    env.cleanup();
  }
});

test('Befehle mit fehlenden Argumenten antworten mit Nutzungshinweis', async () => {
  const env = createHarness();

  try {
    await env.runCommand('!translate', { chatId: USER_JID, sender: USER_JID });
    assert.match(env.lastSent()?.content?.text || '', /Nutzung/i);

    await env.runCommand('!calculate', { chatId: USER_JID, sender: USER_JID });
    assert.match(env.lastSent()?.content?.text || '', /Nutzung/i);

    await env.runCommand('!define', { chatId: USER_JID, sender: USER_JID });
    assert.match(env.lastSent()?.content?.text || '', /Nutzung/i);
  } finally {
    env.cleanup();
  }
});

test('Ungültiger Rechenausdruck führt zu einer Fehlermeldung', async () => {
  const env = createHarness();

  try {
    await env.runCommand('!calculate 2 +* / 3', { chatId: USER_JID, sender: USER_JID });

    const text = env.lastSent()?.content?.text || '';
    assert.ok(text.length > 0, 'Es wurde keine Antwort gesendet');
    assert.doesNotMatch(text, /NaN/);
  } finally {
    env.cleanup();
  }
});

test('Sehr langer Text wird abgelehnt statt zu blockieren', async () => {
  const env = createHarness();

  try {
    const longText = 'a'.repeat(5000);
    await env.runCommand(`!translate ${longText}`, { chatId: USER_JID, sender: USER_JID });

    const text = env.lastSent()?.content?.text || '';
    assert.ok(text.length > 0);
  } finally {
    env.cleanup();
  }
});

/* -------------------------------------------------------------------------- */
/*  Gruppen ohne Metadaten                                                    */
/* -------------------------------------------------------------------------- */

test('Gruppenbefehl ohne Metadaten antwortet freundlich', async () => {
  const env = createHarness({ groupMetadata: null });

  try {
    await env.runCommand('!groupinfo', { chatId: GROUP_JID, sender: USER_JID });

    assert.match(
      env.lastSent()?.content?.text || '',
      /Gruppeninformationen konnten nicht geladen werden/i,
    );
  } finally {
    env.cleanup();
  }
});

test('Metadaten-Fehler beim Laden führt zu keiner Ausnahme', async () => {
  const env = createHarness();

  try {
    env.socket.groupMetadata = async () => {
      throw new Error('Metadaten kaputt');
    };
    env.setGroupMetadata(null);

    await env.runCommand('!groupinfo', { chatId: GROUP_JID, sender: USER_JID });

    assert.ok((env.lastSent()?.content?.text || '').length > 0);
  } finally {
    env.cleanup();
  }
});
