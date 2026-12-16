'use strict';

/**
 * ============================================================================
 *  Tests: Owner-Erkennung
 * ============================================================================
 *
 *  Der Owner muss über Telefonnummer **und** LID erkannt werden, weil
 *  WhatsApp in Gruppen zunehmend LIDs (`…@lid`) statt Nummern liefert.
 *
 *  Alle Tests laufen gegen den echten Handler mit Fake-Socket.
 */

const test = require('node:test');
const assert = require('node:assert/strict');

const {
  createHarness,
  buildMessage,
  buildGroupMetadata,
  BOT_JID,
  OWNER_JID,
  OWNER_NUMBER,
  USER_JID,
  USER_NUMBER,
  GROUP_JID,
} = require('./helpers/harness');

const { getSender, getSenderCandidates } = require('../lib/message');
const { isOwner } = require('../lib/helpers');
const config = require('../config');

/* -------------------------------------------------------------------------- */
/*  Reine Funktionen                                                          */
/* -------------------------------------------------------------------------- */

test('getSender nutzt participant in Gruppen', () => {
  const msg = buildMessage({ chatId: GROUP_JID, sender: USER_JID, text: 'x' });

  assert.equal(getSender(msg), USER_JID);
});

test('getSender nutzt remoteJid im Privatchat', () => {
  const msg = buildMessage({ chatId: USER_JID, text: 'x' });

  assert.equal(getSender(msg), USER_JID);
});

test('getSenderCandidates liefert Telefonnummer und LID', () => {
  const msg = {
    key: {
      remoteJid: GROUP_JID,
      participant: '99999@lid',
      participantAlt: USER_JID,
    },
  };

  const candidates = getSenderCandidates(msg);

  assert.ok(candidates.includes('99999@lid'));
  assert.ok(candidates.includes(USER_JID));
});

test('getSenderCandidates entfernt Duplikate', () => {
  const msg = {
    key: {
      remoteJid: GROUP_JID,
      participant: USER_JID,
      participantAlt: USER_JID,
    },
  };

  const candidates = getSenderCandidates(msg);

  // Gruppen-JID + Absender (participant/participantAlt sind identisch)
  assert.equal(candidates.length, 2);
  assert.equal(candidates.filter((jid) => jid === USER_JID).length, 1);
});

test('isOwner erkennt die Owner-Telefonnummer', () => {
  const originalNumbers = config.ownerNumbers;
  const originalLids = config.ownerLids;

  try {
    config.ownerNumbers = [OWNER_NUMBER];
    config.ownerLids = [];

    assert.equal(isOwner([OWNER_JID]), true);
  } finally {
    config.ownerNumbers = originalNumbers;
    config.ownerLids = originalLids;
  }
});

test('isOwner erkennt die Nummer auch mit Gerätekennung', () => {
  const originalNumbers = config.ownerNumbers;
  const originalLids = config.ownerLids;

  try {
    config.ownerNumbers = [OWNER_NUMBER];
    config.ownerLids = [];

    assert.equal(isOwner([`${OWNER_NUMBER}:12@s.whatsapp.net`]), true);
  } finally {
    config.ownerNumbers = originalNumbers;
    config.ownerLids = originalLids;
  }
});

test('isOwner verweigert fremde Nummern', () => {
  assert.equal(isOwner([USER_JID]), false);
});

test('isOwner verweigert leere Eingaben', () => {
  assert.equal(isOwner([]), false);
  assert.equal(isOwner(null), false);
});

test('config.isOwnerJid erkennt Telefonnummer und LID', () => {
  const originalNumbers = config.ownerNumbers;
  const originalLids = config.ownerLids;

  try {
    config.ownerNumbers = [OWNER_NUMBER];
    config.ownerLids = ['1234567890@lid'];

    assert.equal(config.isOwnerJid(OWNER_JID), true);
    assert.equal(config.isOwnerJid('1234567890@lid'), true);
    assert.equal(config.isOwnerJid(USER_JID), false);
  } finally {
    config.ownerNumbers = originalNumbers;
    config.ownerLids = originalLids;
  }
});

/* -------------------------------------------------------------------------- */
/*  Über den Handler                                                          */
/* -------------------------------------------------------------------------- */

test('Owner wird im Privatchat erkannt', async () => {
  const env = createHarness();

  try {
    const msg = buildMessage({ chatId: OWNER_JID, sender: OWNER_JID, text: '!ping' });
    await env.dispatch(msg);

    assert.match(env.lastSent()?.content?.text || '', /Pong/i);
  } finally {
    env.cleanup();
  }
});

test('Owner wird in der Gruppe über die Telefonnummer erkannt', async () => {
  const env = createHarness({
    groupMetadata: buildGroupMetadata({
      admins: [USER_JID],
      owner: USER_JID,
      members: [OWNER_JID, USER_JID, BOT_JID],
    }),
  });

  try {
    await env.runCommand('!server', { chatId: GROUP_JID, sender: OWNER_JID });
    const text = env.lastSent()?.content?.text || '';

    assert.match(text, /Server-Informationen/i);
  } finally {
    env.cleanup();
  }
});

test('Owner wird in der Gruppe über die LID erkannt', async () => {
  const ownerLid = '1234567890@lid';

  const env = createHarness({
    configOverrides: { ownerNumbers: [], ownerLids: [ownerLid] },
    groupMetadata: buildGroupMetadata({
      admins: [USER_JID],
      owner: USER_JID,
      members: [ownerLid, USER_JID, BOT_JID],
    }),
  });

  try {
    const msg = buildMessage({
      chatId: GROUP_JID,
      sender: ownerLid,
      text: '!server',
    });

    await env.dispatch(msg);

    assert.match(env.lastSent()?.content?.text || '', /Server-Informationen/i);
  } finally {
    env.cleanup();
  }
});

test('Fremder Nutzer bekommt keinen Owner-Befehl', async () => {
  const env = createHarness();

  try {
    await env.runCommand('!server', { chatId: USER_JID, sender: USER_JID });

    assert.match(env.lastSent()?.content?.text || '', /nur für den Bot-Owner/i);
  } finally {
    env.cleanup();
  }
});

test('Bot-eigene Nummer gilt automatisch als Owner (OWNER_AUTO_SELF)', () => {
  const env = createHarness();

  try {
    assert.equal(config.isOwnerJid(BOT_JID), true);
  } finally {
    env.cleanup();
  }
});

test('Mit OWNER_AUTO_SELF=false gilt nur die konfigurierte Nummer', () => {
  const env = createHarness({ configOverrides: { ownerAutoSelf: false } });

  try {
    assert.equal(config.isOwnerJid(BOT_JID), false);
    assert.equal(config.isOwnerJid(OWNER_JID), true);
  } finally {
    env.cleanup();
  }
});

test('Ohne OWNER_NUMBERS ist niemand Owner', async () => {
  const env = createHarness({ configOverrides: { ownerNumbers: [], ownerLids: [] } });

  try {
    await env.runCommand('!server', { chatId: OWNER_JID, sender: OWNER_JID });

    assert.match(env.lastSent()?.content?.text || '', /nur für den Bot-Owner/i);
  } finally {
    env.cleanup();
  }
});

test('Mehrere Owner-Nummern werden alle erkannt', () => {
  const originalNumbers = config.ownerNumbers;
  const originalLids = config.ownerLids;

  try {
    config.ownerNumbers = [OWNER_NUMBER, USER_NUMBER];
    config.ownerLids = [];

    assert.equal(config.isOwnerJid(OWNER_JID), true);
    assert.equal(config.isOwnerJid(USER_JID), true);
  } finally {
    config.ownerNumbers = originalNumbers;
    config.ownerLids = originalLids;
  }
});
