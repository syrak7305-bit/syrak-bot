'use strict';

/**
 * ============================================================================
 *  Tests: Rechteprüfung
 * ============================================================================
 *
 *  Prüft die zentrale Rechteprüfung (`lib/permissions.js`) und deren
 *  Durchsetzung im Handler:
 *
 *    - ownerOnly  gewinnt immer
 *    - groupOnly  verhindert Nutzung im Privatchat
 *    - adminOnly  gilt für Gruppen-Admins und Owner
 *    - botAdminOnly verlangt Admin-Rechte des Bots
 *    - Superadmin zählt als Admin
 */

const test = require('node:test');
const assert = require('node:assert/strict');

const {
  createHarness,
  buildGroupMetadata,
  BOT_JID,
  OWNER_JID,
  USER_JID,
  GROUP_JID,
} = require('./helpers/harness');

const {
  MESSAGES,
  evaluateCommandAccess,
  resolveGroupRole,
  resolveBotAdmin,
} = require('../lib/permissions');

/* -------------------------------------------------------------------------- */
/*  Reine Funktionen                                                          */
/* -------------------------------------------------------------------------- */

test('evaluateCommandAccess: freier Befehl ist überall erlaubt', () => {
  const result = evaluateCommandAccess({
    command: {},
    isGroup: false,
    isOwner: false,
    isAdmin: false,
    isBotAdmin: false,
  });

  assert.equal(result.allowed, true);
  assert.equal(result.reason, null);
});

test('evaluateCommandAccess: ownerOnly verweigert Nicht-Owner', () => {
  const result = evaluateCommandAccess({
    command: { ownerOnly: true },
    isGroup: true,
    isOwner: false,
    isAdmin: true,
    isBotAdmin: true,
  });

  assert.equal(result.allowed, false);
  assert.equal(result.code, 'ownerOnly');
  assert.equal(result.reason, MESSAGES.ownerOnly);
});

test('evaluateCommandAccess: ownerOnly erlaubt den Owner', () => {
  const result = evaluateCommandAccess({
    command: { ownerOnly: true },
    isGroup: false,
    isOwner: true,
    isAdmin: false,
    isBotAdmin: false,
  });

  assert.equal(result.allowed, true);
});

test('evaluateCommandAccess: groupOnly verweigert den Privatchat', () => {
  const result = evaluateCommandAccess({
    command: { groupOnly: true },
    isGroup: false,
    isOwner: true,
    isAdmin: false,
    isBotAdmin: false,
  });

  assert.equal(result.allowed, false);
  assert.equal(result.code, 'groupOnly');
});

test('evaluateCommandAccess: adminOnly verweigert einfache Mitglieder', () => {
  const result = evaluateCommandAccess({
    command: { groupOnly: true, adminOnly: true },
    isGroup: true,
    isOwner: false,
    isAdmin: false,
    isBotAdmin: true,
  });

  assert.equal(result.allowed, false);
  assert.equal(result.code, 'adminOnly');
});

test('evaluateCommandAccess: adminOnly erlaubt Gruppen-Admins', () => {
  const result = evaluateCommandAccess({
    command: { groupOnly: true, adminOnly: true },
    isGroup: true,
    isOwner: false,
    isAdmin: true,
    isBotAdmin: false,
  });

  assert.equal(result.allowed, true);
});

test('evaluateCommandAccess: adminOnly erlaubt den Owner ohne Adminrechte', () => {
  const result = evaluateCommandAccess({
    command: { groupOnly: true, adminOnly: true },
    isGroup: true,
    isOwner: true,
    isAdmin: false,
    isBotAdmin: false,
  });

  assert.equal(result.allowed, true);
});

test('evaluateCommandAccess: botAdminOnly verweigert ohne Bot-Adminrechte', () => {
  const result = evaluateCommandAccess({
    command: { groupOnly: true, botAdminOnly: true },
    isGroup: true,
    isOwner: false,
    isAdmin: true,
    isBotAdmin: false,
  });

  assert.equal(result.allowed, false);
  assert.equal(result.code, 'botAdminOnly');
});

test('evaluateCommandAccess: fehlende Metadaten blockieren adminOnly', () => {
  const result = evaluateCommandAccess({
    command: { groupOnly: true, adminOnly: true },
    isGroup: true,
    isOwner: false,
    isAdmin: false,
    isBotAdmin: false,
    metadataMissing: true,
  });

  assert.equal(result.allowed, false);
  assert.equal(result.code, 'metadataMissing');
});

test('resolveGroupRole erkennt Admin und Superadmin', () => {
  const metadata = buildGroupMetadata({
    admins: [USER_JID],
    owner: OWNER_JID,
    members: [USER_JID, OWNER_JID],
  });

  assert.equal(resolveGroupRole(metadata, [USER_JID]).isAdmin, true);
  assert.equal(resolveGroupRole(metadata, [OWNER_JID]).isGroupOwner, true);
  assert.equal(resolveGroupRole(metadata, [OWNER_JID]).isAdmin, true);
});

test('resolveGroupRole ohne Metadaten liefert false', () => {
  const role = resolveGroupRole(null, [USER_JID]);

  assert.equal(role.isAdmin, false);
  assert.equal(role.isGroupOwner, false);
});

test('resolveBotAdmin erkennt den Bot als Admin', () => {
  const metadata = buildGroupMetadata({
    admins: [BOT_JID],
    owner: BOT_JID,
    members: [BOT_JID, USER_JID],
  });

  assert.equal(resolveBotAdmin(metadata, [BOT_JID]), true);
  assert.equal(resolveBotAdmin(metadata, [USER_JID]), false);
  assert.equal(resolveBotAdmin(null, [BOT_JID]), false);
});

/* -------------------------------------------------------------------------- */
/*  Durchsetzung im Handler                                                   */
/* -------------------------------------------------------------------------- */

test('Owner-Befehl wird im Privatchat für Fremde blockiert', async () => {
  const env = createHarness();

  try {
    await env.runCommand('!server', { chatId: USER_JID, sender: USER_JID });

    assert.match(env.lastSent()?.content?.text || '', /nur für den Bot-Owner/i);
  } finally {
    env.cleanup();
  }
});

test('Gruppenbefehl wird im Privatchat blockiert', async () => {
  const env = createHarness();

  try {
    await env.runCommand('!poll Frage? | Ja | Nein', { chatId: USER_JID, sender: OWNER_JID });

    assert.match(env.lastSent()?.content?.text || '', /nur in Gruppen/i);
  } finally {
    env.cleanup();
  }
});

test('Admin-Befehl wird für einfache Mitglieder blockiert', async () => {
  const env = createHarness({
    groupMetadata: buildGroupMetadata({
      admins: [BOT_JID],
      owner: BOT_JID,
      members: [BOT_JID, USER_JID],
    }),
  });

  try {
    await env.runCommand('!poll Frage? | Ja | Nein', { chatId: GROUP_JID, sender: USER_JID });

    assert.match(env.lastSent()?.content?.text || '', /nur für Gruppen-Admins/i);
  } finally {
    env.cleanup();
  }
});

test('Admin-Befehl funktioniert für einen Gruppen-Admin', async () => {
  const env = createHarness({
    groupMetadata: buildGroupMetadata({
      admins: [USER_JID, BOT_JID],
      owner: USER_JID,
      members: [BOT_JID, USER_JID],
    }),
  });

  try {
    await env.runCommand('!poll Frage? | Ja | Nein', { chatId: GROUP_JID, sender: USER_JID });
    const last = env.lastSent();

    assert.ok(last?.content?.poll, 'Es wurde keine Umfrage gesendet');
    assert.equal(last.content.poll.name, 'Frage?');
  } finally {
    env.cleanup();
  }
});

test('Admin-Befehl funktioniert für den Owner ohne Adminrechte', async () => {
  const env = createHarness({
    groupMetadata: buildGroupMetadata({
      admins: [BOT_JID],
      owner: BOT_JID,
      members: [BOT_JID, USER_JID, OWNER_JID],
    }),
  });

  try {
    await env.runCommand('!poll Frage? | Ja | Nein', { chatId: GROUP_JID, sender: OWNER_JID });

    assert.ok(env.lastSent()?.content?.poll);
  } finally {
    env.cleanup();
  }
});

test('Superadmin wird wie ein Admin behandelt', async () => {
  const env = createHarness({
    groupMetadata: buildGroupMetadata({
      admins: [],
      owner: USER_JID,
      members: [BOT_JID, USER_JID],
    }),
  });

  try {
    await env.runCommand('!poll Frage? | Ja | Nein', { chatId: GROUP_JID, sender: USER_JID });

    assert.ok(env.lastSent()?.content?.poll);
  } finally {
    env.cleanup();
  }
});

test('Ohne Gruppenmetadaten wird ein Admin-Befehl abgelehnt', async () => {
  const env = createHarness({ groupMetadata: null });

  try {
    await env.runCommand('!poll Frage? | Ja | Nein', { chatId: GROUP_JID, sender: USER_JID });

    assert.match(
      env.lastSent()?.content?.text || '',
      /Gruppeninformationen konnten nicht geladen werden/i,
    );
  } finally {
    env.cleanup();
  }
});
