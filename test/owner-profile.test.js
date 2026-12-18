'use strict';

/**
 * ============================================================================
 *  Tests: Owner-Profil (SyrakBot 4.0)
 * ============================================================================
 *
 *  Prüft:
 *    - Normalisierung / Bereinigung der Profildaten
 *    - Laden aus config/owner.json (fehlend, kaputt, gültig)
 *    - Rendering aller Felder inkl. Kontakt nur wenn explizit gesetzt
 *    - !owner sendet Profil + bestehende Kontaktkarte
 *    - Keine automatische Veröffentlichung von OWNER_NUMBERS im Profil
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const {
  loadOwnerProfile,
  normalizeProfile,
  renderOwnerProfile,
  cleanText,
  cleanList,
  cleanProjects,
  cleanContact,
} = require('../lib/owner-profile');

const { createHarness, GROUP_JID, USER_JID } = require('./helpers/harness');

/* -------------------------------------------------------------------------- */
/*  Hilfsfunktionen                                                           */
/* -------------------------------------------------------------------------- */

function tempProfileFile(content) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'syrak-owner-'));
  const file = path.join(dir, 'owner.json');
  if (content !== undefined) {
    fs.writeFileSync(file, typeof content === 'string' ? content : JSON.stringify(content), 'utf8');
  }
  return { dir, file };
}

function fullProfile() {
  return {
    name: 'Test Owner',
    role: 'Projektinhaber und Entwickler von SyrakBot',
    project: 'SyrakBot',
    about: 'Ich baue Bots in meiner Freizeit.',
    interests: ['Programmierung', 'Open Source'],
    skills: ['JavaScript', 'Node.js'],
    projects: [{ name: 'SyrakBot', description: 'WhatsApp-Bot' }],
    currentWork: ['SyrakBot 4.0'],
    vision: 'Ein hilfreicher Bot für alle.',
    status: 'In Entwicklung',
    contact: { github: 'https://github.com/example', email: 'owner@example.test' },
  };
}

/* -------------------------------------------------------------------------- */
/*  Bereinigung                                                               */
/* -------------------------------------------------------------------------- */

test('cleanText kürzt und bereinigt', () => {
  assert.equal(cleanText('  Hallo   Welt  '), 'Hallo Welt');
  assert.equal(cleanText(null), '');
  assert.equal(cleanText({}), '');
  assert.ok(cleanText('x'.repeat(1000)).length <= 600);
});

test('cleanList akzeptiert Strings und Arrays, entfernt Duplikate', () => {
  assert.deepEqual(cleanList('Einzelwert'), ['Einzelwert']);
  assert.deepEqual(cleanList(['A', 'B', 'A', '', null, 'C']), ['A', 'B', 'C']);
  assert.deepEqual(cleanList([]), []);
  assert.deepEqual(cleanList(null), []);
});

test('cleanProjects akzeptiert Strings und Objekte', () => {
  assert.deepEqual(cleanProjects(['Projekt A', { name: 'Projekt B', description: 'Beschreibung' }]), [
    { name: 'Projekt A', description: '' },
    { name: 'Projekt B', description: 'Beschreibung' },
  ]);
  assert.deepEqual(cleanProjects('kein Array'), []);
});

test('cleanContact ignoriert unbekannte und leere Felder', () => {
  assert.deepEqual(cleanContact({ github: 'https://github.com/x', geheim: 'secret', email: '' }), {
    github: 'https://github.com/x',
  });
  assert.equal(cleanContact({}), null);
  assert.equal(cleanContact(null), null);
});

test('normalizeProfile liefert null bei leeren Daten', () => {
  assert.equal(normalizeProfile({}), null);
  assert.equal(normalizeProfile(null), null);
  assert.equal(normalizeProfile([]), null);
  assert.equal(normalizeProfile({ name: '   ' }), null);
});

test('normalizeProfile übernimmt alle Felder', () => {
  const profile = normalizeProfile(fullProfile());

  assert.equal(profile.name, 'Test Owner');
  assert.equal(profile.role, 'Projektinhaber und Entwickler von SyrakBot');
  assert.equal(profile.about, 'Ich baue Bots in meiner Freizeit.');
  assert.deepEqual(profile.interests, ['Programmierung', 'Open Source']);
  assert.deepEqual(profile.skills, ['JavaScript', 'Node.js']);
  assert.deepEqual(profile.projects, [{ name: 'SyrakBot', description: 'WhatsApp-Bot' }]);
  assert.deepEqual(profile.currentWork, ['SyrakBot 4.0']);
  assert.equal(profile.vision, 'Ein hilfreicher Bot für alle.');
  assert.deepEqual(profile.contact, { github: 'https://github.com/example', email: 'owner@example.test' });
});

test('normalizeProfile unterstützt alternative Feldnamen', () => {
  const profile = normalizeProfile({
    name: 'X',
    aboutMe: 'Über mich',
    programmingSkills: ['JS'],
    current: ['Arbeit'],
  });

  assert.equal(profile.about, 'Über mich');
  assert.deepEqual(profile.skills, ['JS']);
  assert.deepEqual(profile.currentWork, ['Arbeit']);
});

/* -------------------------------------------------------------------------- */
/*  Laden                                                                     */
/* -------------------------------------------------------------------------- */

test('loadOwnerProfile meldet fehlende Datei ohne Fehler', () => {
  const { file } = tempProfileFile();
  const result = loadOwnerProfile(file);

  assert.equal(result.exists, false);
  assert.equal(result.profile, null);
  assert.equal(result.error, null);
});

test('loadOwnerProfile lädt gültiges JSON', () => {
  const { file } = tempProfileFile(fullProfile());
  const result = loadOwnerProfile(file);

  assert.equal(result.exists, true);
  assert.equal(result.error, null);
  assert.equal(result.profile.name, 'Test Owner');
});

test('loadOwnerProfile meldet ungültiges JSON ehrlich', () => {
  const { file } = tempProfileFile('{ kaputt');
  const result = loadOwnerProfile(file);

  assert.equal(result.exists, true);
  assert.equal(result.profile, null);
  assert.match(result.error, /kein gültiges JSON/);
});

test('loadOwnerProfile meldet Profile ohne verwertbare Felder', () => {
  const { file } = tempProfileFile({ foo: 'bar' });
  const result = loadOwnerProfile(file);

  assert.equal(result.profile, null);
  assert.match(result.error, /keine verwertbaren Felder/);
});

/* -------------------------------------------------------------------------- */
/*  Rendern                                                                   */
/* -------------------------------------------------------------------------- */

test('renderOwnerProfile zeigt alle konfigurierten Bereiche', () => {
  const profile = normalizeProfile(fullProfile());
  const text = renderOwnerProfile(profile, {
    config: { version: '4.0.0', botName: 'SyrakBot', description: 'Beschreibung des Bots' },
  });

  assert.match(text, /👑 \*SYRAKBOT OWNER\*/);
  assert.match(text, /\*Name:\* Test Owner/);
  assert.match(text, /\*Rolle:\* Projektinhaber und Entwickler von SyrakBot/);
  assert.match(text, /\*Projekt:\* SyrakBot/);
  assert.match(text, /\*Interessen:\* Programmierung · Open Source/);
  assert.match(text, /\*ÜBER MICH\*/);
  assert.match(text, /\*KENNTNISSE\*/);
  assert.match(text, /\*MEINE PROJEKTE\*/);
  assert.match(text, /\*AKTUELLE ARBEIT\*/);
  assert.match(text, /\*VISION\*/);
  assert.match(text, /\*KONTAKT\*/);
  assert.match(text, /GitHub: https:\/\/github.com\/example/);
  assert.match(text, /E-Mail: owner@example\.test/);
  assert.match(text, /Version: 4\.0\.0/);
  assert.match(text, /Entwicklungsstand: In Entwicklung/);
  assert.match(text, /Projektbeschreibung: Beschreibung des Bots/);
});

test('renderOwnerProfile lässt nicht konfigurierte Felder weg', () => {
  const profile = normalizeProfile({ name: 'Nur Name' });
  const text = renderOwnerProfile(profile, { config: { version: '4.0.0', botName: 'SyrakBot' } });

  assert.match(text, /\*Name:\* Nur Name/);
  assert.ok(!/ÜBER MICH/.test(text));
  assert.ok(!/KONTAKT/.test(text));
  assert.ok(!/VISION/.test(text));
});

/* -------------------------------------------------------------------------- */
/*  !owner mit Profil                                                         */
/* -------------------------------------------------------------------------- */

test('!owner sendet Profil und danach die Kontaktkarte', async () => {
  const { dir, file } = tempProfileFile(fullProfile());
  const env = createHarness({
    configOverrides: {
      ownerNumbers: ['4915111111111'],
      ownerAutoSelf: false,
      ownerProfileFile: file,
    },
  });

  try {
    await env.runCommand('!owner', { chatId: GROUP_JID, sender: USER_JID });

    const texts = env.sentTexts();
    assert.ok(texts.some((text) => text.includes('SYRAKBOT OWNER')), 'Profiltext muss gesendet werden');
    assert.ok(texts.some((text) => text.includes('Test Owner')));

    const last = env.lastSent();
    assert.ok(last.content.contacts, 'Kontaktkarte muss weiterhin gesendet werden');
    assert.match(last.content.contacts.contacts[0].vcard, /waid=4915111111111/);
  } finally {
    env.cleanup();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('!owner veröffentlicht OWNER_NUMBERS nicht automatisch im Profil', async () => {
  const { dir, file } = tempProfileFile(fullProfile());
  const env = createHarness({
    configOverrides: {
      ownerNumbers: ['4915111111111'],
      ownerAutoSelf: false,
      ownerProfileFile: file,
    },
  });

  try {
    await env.runCommand('!owner', { chatId: GROUP_JID, sender: USER_JID });

    const profileText = env.sentTexts().find((text) => text.includes('SYRAKBOT OWNER')) || '';
    assert.ok(profileText.length > 0);
    assert.ok(!profileText.includes('4915111111111'), 'Nummer darf nicht im Profiltext auftauchen');
    assert.ok(!/KONTAKT[\s\S]*4915111111111/.test(profileText));
  } finally {
    env.cleanup();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('!owner bleibt ohne Profildatei bei der bisherigen Ausgabe', async () => {
  const env = createHarness({
    configOverrides: {
      ownerNumbers: ['4915111111111'],
      ownerAutoSelf: false,
      ownerProfileFile: path.join(os.tmpdir(), 'gibt-es-nicht-syrak-owner.json'),
    },
  });

  try {
    await env.runCommand('!owner', { chatId: GROUP_JID, sender: USER_JID });

    const last = env.lastSent();
    assert.ok(last.content.contacts, 'Kontaktkarte wie bisher');
    assert.equal(env.sentTexts().filter((text) => text.includes('SYRAKBOT OWNER')).length, 0);
  } finally {
    env.cleanup();
  }
});

test('!owner zeigt bei LID-only weiterhin den Hinweis und das Profil', async () => {
  const { dir, file } = tempProfileFile(fullProfile());
  const env = createHarness({
    configOverrides: {
      ownerNumbers: [],
      ownerLids: ['99887766554433@lid'],
      ownerProfileFile: file,
    },
  });

  try {
    env.config.setSelfJids([]);
    await env.runCommand('!owner', { chatId: GROUP_JID, sender: USER_JID });

    const texts = env.sentTexts();
    assert.ok(texts.some((text) => text.includes('SYRAKBOT OWNER')));
    const last = env.lastSent()?.content?.text || '';
    assert.match(last, /OWNER_LIDS/);
    assert.ok(!/keinen Owner/i.test(last));
  } finally {
    env.cleanup();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
