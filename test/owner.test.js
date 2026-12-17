'use strict';

/**
 * ============================================================================
 *  Tests: Owner-Erkennung und Owner-Anzeige
 * ============================================================================
 *
 *  Hintergrund: `!owner` hat behauptet, es sei kein Owner eingerichtet,
 *  obwohl der Bot den Absender sehr wohl als Owner erkannt hat. Ursache war,
 *  dass der Befehl ausschließlich `OWNER_NUMBERS` geprüft hat. Bei
 *  `OWNER_AUTO_SELF` (Standard) steht dort aber nichts.
 *
 *  Diese Tests halten den korrigierten Zustand fest – für alle vier Quellen:
 *    OWNER_NUMBERS, OWNER_AUTO_SELF, OWNER_JIDS, OWNER_LIDS
 */

const test = require('node:test');
const assert = require('node:assert/strict');

const {
  createHarness,
  buildGroupMetadata,
  OWNER_JID,
  USER_JID,
  GROUP_JID,
} = require('./helpers/harness');

/* -------------------------------------------------------------------------- */
/*  !owner                                                                    */
/* -------------------------------------------------------------------------- */

test('!owner schickt eine Kontaktkarte, wenn OWNER_NUMBERS gesetzt ist', async () => {
  const env = createHarness({
    configOverrides: { ownerNumbers: ['4915111111111'], ownerAutoSelf: false },
  });

  try {
    await env.runCommand('!owner', { chatId: GROUP_JID, sender: USER_JID });

    const sent = env.lastSent();
    assert.ok(sent, 'es muss etwas gesendet worden sein');
    assert.ok(sent.content.contacts, 'es muss eine Kontaktkarte sein');
    assert.equal(sent.content.contacts.contacts.length, 1);
    assert.match(sent.content.contacts.contacts[0].vcard, /TEL;type=CELL;type=VOICE;waid=4915111111111/);
  } finally {
    env.cleanup();
  }
});

test('!owner behauptet bei OWNER_AUTO_SELF nicht, es gäbe keinen Owner', async () => {
  const env = createHarness({ configOverrides: { ownerNumbers: [], ownerAutoSelf: true } });

  try {
    // Eigenes Konto ist der Owner – so wie es `OWNER_AUTO_SELF` vorsieht.
    env.config.setSelfJids([OWNER_JID]);

    await env.runCommand('!owner', { chatId: GROUP_JID, sender: OWNER_JID });

    const sent = env.lastSent();
    const text = sent?.content?.text || '';

    assert.ok(!/keinen Owner/i.test(text), `falsche Aussage: ${text}`);

    // Bei bekannter Nummer kommt eine Kontaktkarte – das ist die beste Antwort.
    const vcard = sent?.content?.contacts?.contacts?.[0]?.vcard || '';
    assert.match(vcard, /4915111111111/);
  } finally {
    env.cleanup();
  }
});

test('!owner erklärt den Zustand, wenn nur eine LID bekannt ist', async () => {
  const env = createHarness({ configOverrides: { ownerNumbers: [], ownerLids: ['99887766554433@lid'] } });

  try {
    env.config.setSelfJids([]);

    await env.runCommand('!owner', { chatId: GROUP_JID, sender: USER_JID });

    const text = env.lastSent()?.content?.text || '';
    assert.ok(!/keinen Owner/i.test(text));
    assert.match(text, /OWNER_LIDS/);
  } finally {
    env.cleanup();
  }
});

test('!owner sagt ehrlich Bescheid, wenn wirklich nichts konfiguriert ist', async () => {
  const env = createHarness({ configOverrides: { ownerNumbers: [], ownerLids: [], ownerJids: [] } });

  try {
    env.config.setSelfJids([]);

    await env.runCommand('!owner', { chatId: GROUP_JID, sender: USER_JID });

    const text = env.lastSent()?.content?.text || '';
    assert.match(text, /OWNER_NUMBERS/);
    assert.match(text, /OWNER_AUTO_SELF/);
  } finally {
    env.cleanup();
  }
});

/* -------------------------------------------------------------------------- */
/*  !info                                                                     */
/* -------------------------------------------------------------------------- */

test('!info zeigt den Owner als konfiguriert (OWNER_NUMBERS)', async () => {
  const env = createHarness({
    configOverrides: { ownerNumbers: ['4915111111111'], ownerAutoSelf: false },
  });

  try {
    await env.runCommand('!info', { chatId: GROUP_JID, sender: USER_JID });

    const text = env.lastSent()?.content?.text || '';
    assert.match(text, /Owner:/);
    assert.match(text, /1 Nummer/);
    assert.match(text, /OWNER_NUMBERS/);
    assert.ok(!/nicht eingerichtet/i.test(text), `falsche Aussage: ${text}`);
  } finally {
    env.cleanup();
  }
});

test('!info erkennt das eigene Konto als Owner (OWNER_AUTO_SELF)', async () => {
  const env = createHarness({ configOverrides: { ownerNumbers: [], ownerAutoSelf: true } });

  try {
    env.config.setSelfJids([OWNER_JID]);

    await env.runCommand('!info', { chatId: GROUP_JID, sender: USER_JID });

    const text = env.lastSent()?.content?.text || '';
    assert.match(text, /Owner:/);
    assert.match(text, /OWNER_AUTO_SELF/);
    assert.ok(!/nicht eingerichtet/i.test(text), `falsche Aussage: ${text}`);
  } finally {
    env.cleanup();
  }
});

test('!info sagt nur dann "nicht eingerichtet", wenn es stimmt', async () => {
  const env = createHarness({ configOverrides: { ownerNumbers: [], ownerLids: [], ownerJids: [] } });

  try {
    env.config.setSelfJids([]);

    await env.runCommand('!info', { chatId: GROUP_JID, sender: USER_JID });

    const text = env.lastSent()?.content?.text || '';
    assert.match(text, /nicht eingerichtet/);
  } finally {
    env.cleanup();
  }
});

/* -------------------------------------------------------------------------- */
/*  Owner-Rechte                                                              */
/* -------------------------------------------------------------------------- */

test('Der Owner wird in der Gruppe als Owner erkannt', async () => {
  const env = createHarness({
    configOverrides: { ownerNumbers: ['4915111111111'] },
    groupMetadata: buildGroupMetadata({ members: [USER_JID, OWNER_JID] }),
  });

  try {
    await env.runCommand('!info', { chatId: GROUP_JID, sender: OWNER_JID });

    const text = env.lastSent()?.content?.text || '';
    assert.match(text, /Owner:/);
  } finally {
    env.cleanup();
  }
});

test('getOwnerSummary liefert nachvollziehbare Quellen', () => {
  const env = createHarness({
    configOverrides: { ownerNumbers: ['4915111111111'], ownerAutoSelf: false },
  });

  try {
    const summary = env.config.getOwnerSummary();
    assert.equal(summary.configured, true);
    assert.deepEqual(summary.numbers, ['4915111111111']);
    assert.equal(summary.source, 'OWNER_NUMBERS');
  } finally {
    env.cleanup();
  }
});

test('getOwnerSummary nennt OWNER_AUTO_SELF als Quelle', () => {
  const env = createHarness({ configOverrides: { ownerNumbers: [], ownerAutoSelf: true } });

  try {
    env.config.setSelfJids([OWNER_JID]);

    const summary = env.config.getOwnerSummary();
    assert.equal(summary.configured, true);
    assert.equal(summary.source, 'OWNER_AUTO_SELF');
    assert.deepEqual(summary.selfJids, [OWNER_JID]);
  } finally {
    env.cleanup();
  }
});
