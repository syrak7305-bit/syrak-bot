'use strict';

/**
 * ============================================================================
 *  Tests: Owner-Konfiguration und -Erkennung (SyrakBot 3.1)
 * ============================================================================
 *
 *  Deckt genau die Fehler ab, die in 3.0 dazu geführt haben, dass der Owner
 *  nicht erkannt wurde:
 *
 *    1. Telefonnummern wurden nicht normalisiert (`0163…` ≠ `49163…`).
 *    2. `OWNER_JIDS` wurde gar nicht gelesen.
 *    3. Das eigene Bot-Konto galt nicht als Owner.
 *    4. In Gruppen liefert WhatsApp nur die LID – die Telefonnummer aus
 *       `OWNER_NUMBERS` griff dort nicht.
 *    5. Nach einem Neustart war die Konfiguration weg.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const {
  createHarness,
  buildMessage,
  buildGroupMetadata,
  BOT_JID,
  OWNER_JID,
  OWNER_NUMBER,
  USER_JID,
  GROUP_JID,
} = require('./helpers/harness');

const config = require('../config');
const { upsertKey } = require('../scripts/setup-owner');

/* -------------------------------------------------------------------------- */
/*  1. Normalisierung                                                         */
/* -------------------------------------------------------------------------- */

test('normalizePhone erkennt internationale Schreibweisen', () => {
  assert.equal(config.normalizePhone('+49 151 12345678'), '4915112345678');
  assert.equal(config.normalizePhone('0049 151 12345678'), '4915112345678');
  assert.equal(config.normalizePhone('4915112345678'), '4915112345678');
  assert.equal(config.normalizePhone('+49 (0) 151 12345678'), '4915112345678');
});

test('normalizePhone erkennt nationale Schreibweise', () => {
  assert.equal(config.normalizePhone('0151 12345678'), '4915112345678');
  assert.equal(config.normalizePhone('0151/12345678'), '4915112345678');
});

test('normalizePhone ignoriert Gerätekennungen und JID-Suffixe', () => {
  assert.equal(config.normalizePhone('4915112345678:12@s.whatsapp.net'), '4915112345678');
  assert.equal(config.normalizePhone('4915112345678@s.whatsapp.net'), '4915112345678');
});

test('normalizePhone liefert bei Unsinn eine leere Zeichenkette', () => {
  assert.equal(config.normalizePhone(''), '');
  assert.equal(config.normalizePhone(null), '');
  assert.equal(config.normalizePhone('abc'), '');
});

/* -------------------------------------------------------------------------- */
/*  2. isOwnerJid                                                             */
/* -------------------------------------------------------------------------- */

test('isOwnerJid erkennt die Nummer in jeder Schreibweise', () => {
  const env = createHarness({
    configOverrides: { ownerNumbers: ['+49 151 12345678'], ownerLids: [], ownerJids: [] },
  });

  try {
    assert.equal(config.isOwnerJid('4915112345678@s.whatsapp.net'), true);
    assert.equal(config.isOwnerJid('4915112345678:7@s.whatsapp.net'), true);
  } finally {
    env.cleanup();
  }
});

test('isOwnerJid erkennt OWNER_JIDS (Telefon und LID)', () => {
  const env = createHarness({
    configOverrides: {
      ownerNumbers: [],
      ownerLids: [],
      ownerJids: ['4915112345678@s.whatsapp.net', '99887766554433@lid'],
    },
  });

  try {
    assert.equal(config.isOwnerJid('4915112345678@s.whatsapp.net'), true);
    assert.equal(config.isOwnerJid('99887766554433@lid'), true);
    assert.equal(config.isOwnerJid(USER_JID), false);
  } finally {
    env.cleanup();
  }
});

test('Eine LID wird nicht mit einer Telefonnummer verwechselt', () => {
  const env = createHarness({
    configOverrides: { ownerNumbers: ['99887766554433'], ownerLids: [], ownerJids: [] },
  });

  try {
    // Gleiche Ziffern, aber eine LID – darf nicht als Telefonnummer gelten
    assert.equal(config.isOwnerJid('99887766554433@lid'), false);
    assert.equal(config.isOwnerJid('99887766554433@s.whatsapp.net'), true);
  } finally {
    env.cleanup();
  }
});

test('Das eigene Konto gilt als Owner (OWNER_AUTO_SELF)', () => {
  const env = createHarness({ configOverrides: { ownerNumbers: [], ownerLids: [], ownerJids: [] } });

  try {
    assert.equal(config.isOwnerJid(BOT_JID), true);
  } finally {
    env.cleanup();
  }
});

test('Mit OWNER_AUTO_SELF=false zählt nur die Konfiguration', () => {
  const env = createHarness({
    configOverrides: { ownerAutoSelf: false, ownerNumbers: [OWNER_NUMBER], ownerLids: [] },
  });

  try {
    assert.equal(config.isOwnerJid(BOT_JID), false);
    assert.equal(config.isOwnerJid(OWNER_JID), true);
  } finally {
    env.cleanup();
  }
});

/* -------------------------------------------------------------------------- */
/*  3. LID ↔ Telefonnummer in Gruppen                                         */
/* -------------------------------------------------------------------------- */

test('Owner wird in der Gruppe erkannt, wenn WhatsApp nur die LID liefert', async () => {
  const ownerLid = '111222333444555@lid';

  const env = createHarness({
    configOverrides: { ownerNumbers: [OWNER_NUMBER], ownerLids: [], ownerJids: [] },
    groupMetadata: {
      id: GROUP_JID,
      subject: 'Testgruppe',
      participants: [
        // WhatsApp liefert die LID; die Telefonnummer steckt in phoneNumber
        { id: ownerLid, phoneNumber: OWNER_JID, admin: 'superadmin' },
        { id: USER_JID, admin: null },
      ],
    },
  });

  try {
    await env.runCommand('!server', { chatId: GROUP_JID, sender: ownerLid });

    assert.match(env.lastSent()?.content?.text || '', /Server-Informationen/i);
  } finally {
    env.cleanup();
  }
});

test('Fremde LID bleibt in der Gruppe fremd', async () => {
  const foreignLid = '999888777666555@lid';

  const env = createHarness({
    configOverrides: { ownerNumbers: [OWNER_NUMBER], ownerLids: [], ownerJids: [] },
    groupMetadata: {
      id: GROUP_JID,
      subject: 'Testgruppe',
      participants: [
        { id: foreignLid, phoneNumber: USER_JID, admin: 'admin' },
        { id: BOT_JID, admin: null },
      ],
    },
  });

  try {
    await env.runCommand('!server', { chatId: GROUP_JID, sender: foreignLid });

    assert.match(env.lastSent()?.content?.text || '', /nur für den Bot-Owner/i);
  } finally {
    env.cleanup();
  }
});

test('Owner-Befehl aus der Gruppe mit fromMe funktioniert ohne OWNER_NUMBERS', async () => {
  const env = createHarness({
    configOverrides: { ownerNumbers: [], ownerLids: [], ownerJids: [] },
    groupMetadata: buildGroupMetadata({ admins: [USER_JID], owner: USER_JID, members: [BOT_JID] }),
  });

  try {
    await env.dispatch(
      buildMessage({ chatId: GROUP_JID, sender: BOT_JID, text: '!server', fromMe: true }),
    );

    assert.match(env.lastSent()?.content?.text || '', /Server-Informationen/i);
  } finally {
    env.cleanup();
  }
});

/* -------------------------------------------------------------------------- */
/*  4. Persistenz der Konfiguration                                           */
/* -------------------------------------------------------------------------- */

test('OWNER_NUMBERS aus der .env überlebt einen Neustart', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'syrak-env-'));

  try {
    const envContent = upsertKey('', 'OWNER_NUMBERS', '+49 151 12345678');
    fs.writeFileSync(path.join(tmpDir, '.env'), upsertKey(envContent, 'OWNER_AUTO_SELF', 'true'));

    const configPath = path.join(__dirname, '..', 'config.js');

    const env = { ...process.env };
    delete env.OWNER_NUMBERS;
    delete env.OWNER_LIDS;
    delete env.OWNER_JIDS;
    delete env.OWNER_AUTO_SELF;

    const output = execFileSync(
      process.execPath,
      [
        '-e',
        `const c = require(${JSON.stringify(configPath)});` +
          `process.stdout.write(JSON.stringify({ numbers: c.ownerNumbers, self: configOwnerAutoSelf(c) }));` +
          'function configOwnerAutoSelf(c){ return c.ownerAutoSelf; }',
      ],
      { cwd: tmpDir, env, encoding: 'utf8' },
    );

    const parsed = JSON.parse(output);

    assert.deepEqual(parsed.numbers, ['4915112345678']);
    assert.equal(parsed.self, true);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('upsertKey ersetzt einen vorhandenen Eintrag statt ihn zu duplizieren', () => {
  const content = 'A=1\nOWNER_NUMBERS=491111\nB=2\nOWNER_NUMBERS=492222\n';
  const result = upsertKey(content, 'OWNER_NUMBERS', '4915112345678');

  assert.equal(content.match(/OWNER_NUMBERS/g).length, 2);
  assert.equal((result.match(/OWNER_NUMBERS/g) || []).length, 1);
  assert.match(result, /OWNER_NUMBERS=4915112345678/);
  assert.match(result, /A=1/);
  assert.match(result, /B=2/);
});

test('upsertKey fügt einen fehlenden Schlüssel hinzu', () => {
  const result = upsertKey('A=1\n', 'OWNER_NUMBERS', '4915112345678');

  assert.match(result, /OWNER_NUMBERS=4915112345678/);
  assert.match(result, /A=1/);
});

/* -------------------------------------------------------------------------- */
/*  5. Keine Zugangsdaten im Code                                             */
/* -------------------------------------------------------------------------- */

test('Im Code steht keine fest verdrahtete Owner-Nummer', () => {
  const root = path.join(__dirname, '..');
  const files = [
    'config.js',
    'index.js',
    'lib/handler.js',
    'lib/helpers.js',
    'commands/owner.js',
    'commands/support.js',
  ];

  for (const file of files) {
    const raw = fs.readFileSync(path.join(root, file), 'utf8');

    // Kommentarzeilen entfernen – dort stehen dokumentierte Beispiele.
    const code = raw
      .split(/\r?\n/)
      .filter((line) => {
        const trimmed = line.trim();
        return !trimmed.startsWith('*') && !trimmed.startsWith('//') && !trimmed.startsWith('#');
      })
      .join('\n');

    assert.equal(
      /OWNER_NUMBERS\s*=\s*['"]?\d{8,}/.test(code),
      false,
      `${file} enthält eine fest codierte Owner-Nummer`,
    );
  }
});
