'use strict';

/**
 * ============================================================================
 *  Tests: SyrakBot 3.2 – neue Befehle und Funktionen
 * ============================================================================
 *
 *  Abgedeckt:
 *    - Utility:   !hash, !b64, !password, !timestamp
 *    - Spaß:      !dice, !coinflip, !8ball, !rps
 *    - Wissen:    !faq (+ lib/faq)
 *    - Moderation: !warn, !warns, !unwarn, !del, Antilink
 *    - Gruppe:    !settings
 *    - Info:      !stats
 *    - Begrüßung: createGreetingSender
 *
 *  Alle Tests laufen offline und deterministisch: keine Netzwerkaufrufe,
 *  keine echten Telefonnummern (nur die Testnummern aus dem Harness).
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');

const {
  createHarness,
  buildGroupMetadata,
  buildMessage,
  GROUP_JID,
  USER_JID,
  OWNER_JID,
  BOT_JID,
} = require('./helpers/harness');

const faq = require('../lib/faq');
const moderation = require('../lib/moderation');
const { createGreetingSender, renderTemplate } = require('../lib/greetings');

const ADMIN_JID = '4915133333333@s.whatsapp.net';

/**
 * Standard-Umgebung mit Admin-Rechten für den Bot.
 *
 * @param {object} [overrides]
 * @returns {object}
 */
function setup(overrides = {}) {
  return createHarness({
    groupMetadata: buildGroupMetadata({
      owner: OWNER_JID,
      admins: [ADMIN_JID, BOT_JID],
      members: [USER_JID],
    }),
    ...overrides,
  });
}

/* ========================================================================== */
/*  Utility: !hash                                                            */
/* ========================================================================== */

test('!hash berechnet SHA256 (Standard)', async () => {
  const h = setup();
  try {
    const sent = await h.runCommand('!hash hallo');
    const expected = crypto.createHash('sha256').update('hallo', 'utf8').digest('hex');

    assert.match(sent.content.text, /SHA256/);
    assert.ok(sent.content.text.includes(expected), 'Hash stimmt nicht mit crypto überein');
  } finally {
    h.cleanup();
  }
});

test('!hash akzeptiert einen Algorithmus', async () => {
  const h = setup();
  try {
    const sent = await h.runCommand('!hash md5 test');
    const expected = crypto.createHash('md5').update('test', 'utf8').digest('hex');

    assert.match(sent.content.text, /MD5/);
    assert.ok(sent.content.text.includes(expected));
  } finally {
    h.cleanup();
  }
});

test('!hash ohne Text zeigt die Nutzung', async () => {
  const h = setup();
  try {
    const sent = await h.runCommand('!hash');
    assert.match(sent.content.text, /Nutzung/i);
  } finally {
    h.cleanup();
  }
});

test('!hash behandelt Anführungszeichen korrekt', async () => {
  const h = setup();
  try {
    const sent = await h.runCommand('!hash "a b"');
    const expected = crypto.createHash('sha256').update('a b', 'utf8').digest('hex');
    assert.ok(sent.content.text.includes(expected));
  } finally {
    h.cleanup();
  }
});

/* ========================================================================== */
/*  Utility: !b64                                                             */
/* ========================================================================== */

test('!b64 kodiert Text', async () => {
  const h = setup();
  try {
    const sent = await h.runCommand('!b64 hallo');
    assert.ok(sent.content.text.includes(Buffer.from('hallo').toString('base64')));
  } finally {
    h.cleanup();
  }
});

test('!b64 dekodiert Base64', async () => {
  const h = setup();
  try {
    const sent = await h.runCommand('!b64 decode aGFsbG8=');
    assert.match(sent.content.text, /dekodiert/i);
    assert.ok(sent.content.text.includes('hallo'));
  } finally {
    h.cleanup();
  }
});

test('!b64 erkennt Base64 auch ohne Modus', async () => {
  const h = setup();
  try {
    const sent = await h.runCommand('!b64 aGFsbG8=');
    assert.ok(sent.content.text.includes('hallo'));
  } finally {
    h.cleanup();
  }
});

test('!b64 lehnt ungültiges Base64 ab', async () => {
  const h = setup();
  try {
    const sent = await h.runCommand('!b64 decode !!!nicht-base64!!!');
    assert.match(sent.content.text, /nicht nach gültigem Base64/i);
  } finally {
    h.cleanup();
  }
});

/* ========================================================================== */
/*  Utility: !password                                                        */
/* ========================================================================== */

test('!password erzeugt Passwort mit Standardlänge', async () => {
  const h = setup();
  try {
    const sent = await h.runCommand('!password');
    const match = sent.content.text.match(/`([^`]+)`/);

    assert.ok(match, 'Kein Passwort in der Antwort gefunden');
    assert.equal(match[1].length, 20);
  } finally {
    h.cleanup();
  }
});

test('!password respektiert die Länge', async () => {
  const h = setup();
  try {
    const sent = await h.runCommand('!password 32');
    const match = sent.content.text.match(/`([^`]+)`/);
    assert.equal(match[1].length, 32);
  } finally {
    h.cleanup();
  }
});

test('!password einfach enthält keine Sonderzeichen', async () => {
  const h = setup();
  try {
    const sent = await h.runCommand('!password 24 einfach');
    const match = sent.content.text.match(/`([^`]+)`/);
    assert.match(match[1], /^[A-Za-z0-9]+$/);
  } finally {
    h.cleanup();
  }
});

test('!password lehnt zu kurze Längen ab', async () => {
  const h = setup();
  try {
    const sent = await h.runCommand('!password 4');
    assert.match(sent.content.text, /zwischen 8 und 128/);
  } finally {
    h.cleanup();
  }
});

test('!password erzeugt jedes Mal ein anderes Passwort', async () => {
  const h = setup();
  try {
    const first = (await h.runCommand('!password')).content.text;
    const second = (await h.runCommand('!password')).content.text;
    assert.notEqual(first, second);
  } finally {
    h.cleanup();
  }
});

/* ========================================================================== */
/*  Utility: !timestamp                                                       */
/* ========================================================================== */

test('!timestamp ohne Argument zeigt die aktuelle Zeit', async () => {
  const h = setup();
  try {
    const sent = await h.runCommand('!timestamp');
    assert.match(sent.content.text, /Unix \(Sekunden\)/);
    assert.match(sent.content.text, /ISO 8601/);
  } finally {
    h.cleanup();
  }
});

test('!timestamp rechnet Sekunden in ein Datum um', async () => {
  const h = setup();
  try {
    const sent = await h.runCommand('!timestamp 1700000000');
    assert.match(sent.content.text, /2023/);
  } finally {
    h.cleanup();
  }
});

test('!timestamp rechnet ein Datum in Unix-Zeit um', async () => {
  const h = setup();
  try {
    const sent = await h.runCommand('!timestamp 2024-01-31');
    const expected = Math.floor(Date.UTC(2024, 0, 31) / 1000);
    assert.ok(sent.content.text.includes(String(expected)));
  } finally {
    h.cleanup();
  }
});

test('!timestamp erkennt unmögliche Daten', async () => {
  const h = setup();
  try {
    const sent = await h.runCommand('!timestamp 2024-02-31');
    assert.match(sent.content.text, /existiert nicht/);
  } finally {
    h.cleanup();
  }
});

test('!timestamp erklärt unbekannte Formate', async () => {
  const h = setup();
  try {
    const sent = await h.runCommand('!timestamp morgen');
    assert.match(sent.content.text, /Format kenne ich nicht/);
  } finally {
    h.cleanup();
  }
});

/* ========================================================================== */
/*  Spaß: !dice                                                               */
/* ========================================================================== */

test('!dice würfelt im gültigen Bereich', async () => {
  const h = setup();
  try {
    for (let i = 0; i < 10; i += 1) {
      const sent = await h.runCommand('!dice 6');
      const match = sent.content.text.match(/\*\*(\d+)\*\*/);
      const value = Number(match[1]);
      assert.ok(value >= 1 && value <= 6, `Ungültiger Wurf: ${value}`);
    }
  } finally {
    h.cleanup();
  }
});

test('!dice versteht 2d6 und zeigt Einzelwürfe', async () => {
  const h = setup();
  try {
    const sent = await h.runCommand('!dice 2d6');
    assert.match(sent.content.text, /Einzelwürfe/);
    assert.match(sent.content.text, /Summe der Würfe/);
  } finally {
    h.cleanup();
  }
});

test('!dice versteht einen Modifikator', async () => {
  const h = setup();
  try {
    const sent = await h.runCommand('!dice 1d6+2');
    assert.match(sent.content.text, /Modifikator/);
  } finally {
    h.cleanup();
  }
});

test('!dice lehnt unsinnige Eingaben ab', async () => {
  const h = setup();
  try {
    const sent = await h.runCommand('!dice 5d1');
    assert.match(sent.content.text, /2 bis 1000 Seiten/);
  } finally {
    h.cleanup();
  }
});

test('!dice begrenzt die Würfelanzahl', async () => {
  const h = setup();
  try {
    const sent = await h.runCommand('!dice 99d6');
    assert.match(sent.content.text, /zwischen 1 und 20/);
  } finally {
    h.cleanup();
  }
});

/* ========================================================================== */
/*  Spaß: !coinflip                                                           */
/* ========================================================================== */

test('!coinflip liefert Kopf oder Zahl', async () => {
  const h = setup();
  try {
    const sent = await h.runCommand('!coinflip');
    assert.match(sent.content.text, /Kopf|Zahl/);
  } finally {
    h.cleanup();
  }
});

test('!coinflip mit Ansage meldet Gewinn oder Verlust', async () => {
  const h = setup();
  try {
    const sent = await h.runCommand('!coinflip kopf');
    assert.match(sent.content.text, /Gewonnen|Verloren/);
  } finally {
    h.cleanup();
  }
});

test('!coinflip mit Anzahl zählt die Würfe', async () => {
  const h = setup();
  try {
    const sent = await h.runCommand('!coinflip 5');
    assert.match(sent.content.text, /Kopf:/);
    assert.match(sent.content.text, /Zahl:/);
  } finally {
    h.cleanup();
  }
});

test('!coinflip begrenzt die Anzahl', async () => {
  const h = setup();
  try {
    const sent = await h.runCommand('!coinflip 100');
    assert.match(sent.content.text, /zwischen 1 und 20/);
  } finally {
    h.cleanup();
  }
});

/* ========================================================================== */
/*  Spaß: !8ball                                                              */
/* ========================================================================== */

test('!8ball antwortet auf eine Frage', async () => {
  const h = setup();
  try {
    const sent = await h.runCommand('!8ball Wird das ein guter Tag?');
    assert.match(sent.content.text, /Magische Kugel/);
    assert.match(sent.content.text, /Frage:/);
    assert.match(sent.content.text, /Antwort:/);
    assert.match(sent.content.text, /keine echte Vorhersage/);
  } finally {
    h.cleanup();
  }
});

test('!8ball ohne Frage zeigt die Nutzung', async () => {
  const h = setup();
  try {
    const sent = await h.runCommand('!8ball');
    assert.match(sent.content.text, /Nutzung/i);
  } finally {
    h.cleanup();
  }
});

/* ========================================================================== */
/*  Spaß: !rps                                                                */
/* ========================================================================== */

test('!rps spielt gegen den Bot', async () => {
  const h = setup();
  try {
    const sent = await h.runCommand('!rps stein');
    assert.match(sent.content.text, /Du:/);
    assert.match(sent.content.text, /Ich:/);
    assert.match(sent.content.text, /gewinnst|gewinne|Unentschieden/i);
  } finally {
    h.cleanup();
  }
});

test('!rps akzeptiert englische Eingaben', async () => {
  const h = setup();
  try {
    const sent = await h.runCommand('!rps rock');
    assert.match(sent.content.text, /Stein/);
  } finally {
    h.cleanup();
  }
});

test('!rps lehnt unbekannte Eingaben ab', async () => {
  const h = setup();
  try {
    const sent = await h.runCommand('!rps eisen');
    assert.match(sent.content.text, /Nutzung/i);
  } finally {
    h.cleanup();
  }
});

/* ========================================================================== */
/*  Wissen: lib/faq + !faq                                                    */
/* ========================================================================== */

test('faq: Themen sind eindeutig und vollständig', () => {
  const ids = faq.TOPICS.map((topic) => topic.id);
  assert.equal(new Set(ids).size, ids.length, 'Doppelte Themen-IDs');

  for (const topic of faq.TOPICS) {
    assert.ok(topic.title, `${topic.id} hat keinen Titel`);
    assert.ok(topic.answer.length > 20, `${topic.id} hat eine zu kurze Antwort`);
    assert.ok(topic.keywords.length >= 2, `${topic.id} hat zu wenige Stichwörter`);
  }
});

test('faq: findet Themen über Stichwörter', () => {
  const result = faq.answer('Wie funktioniert der Chatmodus?');
  assert.ok(result, 'Keine Antwort gefunden');
  assert.equal(result.topic.id, 'chatmodus');
});

test('faq: findet Themen über die ID', () => {
  const topic = faq.getTopic('gruppen');
  assert.ok(topic);
  assert.equal(topic.id, 'gruppen');
});

test('faq: gibt bei unbekannten Fragen nichts Erfundenes zurück', () => {
  const result = faq.answer('Wie heißt der Hund von Angela Merkel?');
  assert.equal(result, null, 'FAQ hat eine Antwort erfunden');
});

test('faq: Suche liefert sortierte Treffer', () => {
  const results = faq.search('link', { limit: 5 });
  assert.ok(results.length > 0);
  assert.ok(results[0].score >= results[results.length - 1].score);
});

test('faq: verwandte Themen existieren wirklich', () => {
  for (const topic of faq.TOPICS) {
    for (const relatedId of topic.related || []) {
      assert.ok(faq.getTopic(relatedId), `${topic.id} verweist auf unbekanntes Thema ${relatedId}`);
    }
  }
});

test('!faq zeigt die Themenübersicht', async () => {
  const h = setup();
  try {
    const sent = await h.runCommand('!faq');
    assert.match(sent.content.text, /FAQ/);
    assert.match(sent.content.text, /befehle/);
  } finally {
    h.cleanup();
  }
});

test('!faq beantwortet ein Thema', async () => {
  const h = setup();
  try {
    const sent = await h.runCommand('!faq prefix');
    assert.match(sent.content.text, /Präfix/);
  } finally {
    h.cleanup();
  }
});

test('!faq macht bei unbekannten Fragen Vorschläge statt zu raten', async () => {
  const h = setup();
  try {
    const sent = await h.runCommand('!faq Wie wird das Wetter morgen in Berlin?');
    assert.match(sent.content.text, /keine gesicherte Antwort/);
    assert.match(sent.content.text, /erfinden/);
  } finally {
    h.cleanup();
  }
});

test('!faq suche findet Themen', async () => {
  const h = setup();
  try {
    const sent = await h.runCommand('!faq suche gruppe');
    assert.match(sent.content.text, /Suchergebnisse/);
  } finally {
    h.cleanup();
  }
});

/* ========================================================================== */
/*  Moderation: lib/moderation                                                */
/* ========================================================================== */

test('moderation: erkennt Links, aber keine normalen Nachrichten', () => {
  assert.equal(moderation.containsLink('Schau mal https://example.com'), true);
  assert.equal(moderation.containsLink('www.example.de'), true);
  assert.equal(moderation.containsLink('chat.whatsapp.com/abc123'), true);
  assert.equal(moderation.containsLink('example.com'), true);

  assert.equal(moderation.containsLink('Hallo, wie geht es dir?'), false);
  assert.equal(moderation.containsLink('Ich esse um 18.30 Uhr'), false);
  assert.equal(moderation.containsLink('Das kostet 3.50'), false);
});

test('moderation: Verwarnungen werden gezählt und zurückgenommen', () => {
  const h = setup();
  try {
    const first = moderation.addWarning(h.store, GROUP_JID, USER_JID, { reason: 'Spam' });
    assert.equal(first.count, 1);
    assert.equal(first.reached, false);

    const second = moderation.addWarning(h.store, GROUP_JID, USER_JID, { reason: 'Nochmal' });
    assert.equal(second.count, 2);

    const third = moderation.addWarning(h.store, GROUP_JID, USER_JID, {});
    assert.equal(third.count, 3);
    assert.equal(third.reached, true, 'Grenze von 3 wurde nicht erkannt');
    assert.equal(third.reason, 'Kein Grund angegeben');

    const removed = moderation.removeWarning(h.store, GROUP_JID, USER_JID);
    assert.equal(removed.count, 2);
    assert.equal(removed.removed, true);

    const cleared = moderation.clearWarnings(h.store, GROUP_JID, USER_JID);
    assert.equal(cleared.removed, 2);
    assert.equal(moderation.getWarnings(h.store, GROUP_JID, USER_JID).count, 0);
  } finally {
    h.cleanup();
  }
});

test('moderation: Verwarnungen überleben einen Neustart (Store)', () => {
  const h = setup();
  try {
    moderation.addWarning(h.store, GROUP_JID, USER_JID, { reason: 'Test' });
    h.store.saveNow();

    // Frischer Store auf derselben Datei
    const { Store } = require('../lib/store');
    const reloaded = new Store(h.stateFile, { saveDelayMs: 0 });
    reloaded.load();

    const warnings = moderation.getWarnings(reloaded, GROUP_JID, USER_JID);
    assert.equal(warnings.count, 1);
    assert.equal(warnings.entries[0].reason, 'Test');
    reloaded.close();
  } finally {
    h.cleanup();
  }
});

test('moderation: Gründe werden gekürzt', () => {
  const h = setup();
  try {
    const long = 'x'.repeat(500);
    const result = moderation.addWarning(h.store, GROUP_JID, USER_JID, { reason: long });
    assert.ok(result.reason.length <= moderation.MAX_REASON_LENGTH);
  } finally {
    h.cleanup();
  }
});

/* ========================================================================== */
/*  Moderation: !warn / !warns / !unwarn                                      */
/* ========================================================================== */

test('!warn verwarnt ein Mitglied', async () => {
  const h = setup();
  try {
    const sent = await h.runCommand('!warn @4915122222222 Spam', {
      chatId: GROUP_JID,
      sender: ADMIN_JID,
      mentions: [USER_JID],
    });

    assert.match(sent.content.text, /Verwarnung/);
    assert.match(sent.content.text, /1\/3/);

    const stored = moderation.getWarnings(h.store, GROUP_JID, USER_JID);
    assert.equal(stored.count, 1);
    assert.equal(stored.entries[0].reason, 'Spam');
  } finally {
    h.cleanup();
  }
});

test('!warn verweigert Selbst-Verwarnung', async () => {
  const h = setup();
  try {
    const sent = await h.runCommand('!warn @4915133333333', {
      chatId: GROUP_JID,
      sender: ADMIN_JID,
      mentions: [ADMIN_JID],
    });

    assert.match(sent.content.text, /nicht selbst|dich selbst/i);
  } finally {
    h.cleanup();
  }
});

test('!warn verweigert das Verwarnen von Admins', async () => {
  const h = setup();
  try {
    const sent = await h.runCommand('!warn @4915133333333', {
      chatId: GROUP_JID,
      sender: USER_JID,
      mentions: [ADMIN_JID],
    });

    // USER ist kein Admin → Rechteprüfung greift vorher
    assert.match(sent.content.text, /Admin/i);
  } finally {
    h.cleanup();
  }
});

test('!warn braucht Gruppen-Admin-Rechte', async () => {
  const h = setup();
  try {
    const sent = await h.runCommand('!warn @4915122222222', {
      chatId: GROUP_JID,
      sender: USER_JID,
      mentions: [USER_JID],
    });

    assert.match(sent.content.text, /Admin/i);
  } finally {
    h.cleanup();
  }
});

test('!warns zeigt die Übersicht', async () => {
  const h = setup();
  try {
    moderation.addWarning(h.store, GROUP_JID, USER_JID, { reason: 'Testgrund' });

    const sent = await h.runCommand('!warns', {
      chatId: GROUP_JID,
      sender: ADMIN_JID,
    });

    assert.match(sent.content.text, /Verwarnungen/);
    assert.match(sent.content.text, /Testgrund/);
  } finally {
    h.cleanup();
  }
});

test('!warns meldet, wenn es keine Verwarnungen gibt', async () => {
  const h = setup();
  try {
    const sent = await h.runCommand('!warns', { chatId: GROUP_JID, sender: ADMIN_JID });
    assert.match(sent.content.text, /Keine Verwarnungen/);
  } finally {
    h.cleanup();
  }
});

test('!unwarn nimmt eine Verwarnung zurück', async () => {
  const h = setup();
  try {
    moderation.addWarning(h.store, GROUP_JID, USER_JID, { reason: 'A' });
    moderation.addWarning(h.store, GROUP_JID, USER_JID, { reason: 'B' });

    const sent = await h.runCommand('!unwarn @4915122222222', {
      chatId: GROUP_JID,
      sender: ADMIN_JID,
      mentions: [USER_JID],
    });

    assert.match(sent.content.text, /zurückgenommen/);
    assert.equal(moderation.getWarnings(h.store, GROUP_JID, USER_JID).count, 1);
  } finally {
    h.cleanup();
  }
});

test('!unwarn all löscht alle Verwarnungen', async () => {
  const h = setup();
  try {
    moderation.addWarning(h.store, GROUP_JID, USER_JID, { reason: 'A' });
    moderation.addWarning(h.store, GROUP_JID, USER_JID, { reason: 'B' });

    const sent = await h.runCommand('!unwarn @4915122222222 all', {
      chatId: GROUP_JID,
      sender: ADMIN_JID,
      mentions: [USER_JID],
    });

    assert.match(sent.content.text, /2.*gelöscht/);
    assert.equal(moderation.getWarnings(h.store, GROUP_JID, USER_JID).count, 0);
  } finally {
    h.cleanup();
  }
});

/* ========================================================================== */
/*  Moderation: Antilink im Handler                                          */
/* ========================================================================== */

test('Antilink löscht Links von Nicht-Admins', async () => {
  const h = setup();
  try {
    h.store.updateChat(GROUP_JID, { antilink: { enabled: true } });

    await h.dispatch(
      buildMessage({
        text: 'Schaut mal https://example.com',
        chatId: GROUP_JID,
        sender: USER_JID,
      }),
    );

    const texts = h.sentTexts();
    assert.ok(
      texts.some((text) => /Link entfernt|Links sind hier nicht erlaubt/.test(text)),
      'Antilink hat nicht reagiert',
    );

    // Löschaufruf am Socket prüfen
    const deleted = h.socket.sent.some((entry) => entry.content && entry.content.delete);
    assert.ok(deleted, 'Nachricht wurde nicht gelöscht');
  } finally {
    h.cleanup();
  }
});

test('Antilink lässt Admins in Ruhe', async () => {
  const h = setup();
  try {
    h.store.updateChat(GROUP_JID, { antilink: { enabled: true } });

    await h.dispatch(
      buildMessage({
        text: 'Regeln: https://example.com',
        chatId: GROUP_JID,
        sender: ADMIN_JID,
      }),
    );

    assert.equal(h.socket.sent.length, 0, 'Admin-Nachricht wurde fälschlich behandelt');
  } finally {
    h.cleanup();
  }
});

test('Antilink ist standardmäßig aus', async () => {
  const h = setup();
  try {
    await h.dispatch(
      buildMessage({
        text: 'Schaut mal https://example.com',
        chatId: GROUP_JID,
        sender: USER_JID,
      }),
    );

    assert.equal(h.socket.sent.length, 0);
  } finally {
    h.cleanup();
  }
});

test('Antilink vergibt optional eine Verwarnung', async () => {
  const h = setup();
  try {
    h.store.updateChat(GROUP_JID, { antilink: { enabled: true, warn: true } });

    await h.dispatch(
      buildMessage({
        text: 'https://example.com',
        chatId: GROUP_JID,
        sender: USER_JID,
      }),
    );

    const warnings = moderation.getWarnings(h.store, GROUP_JID, USER_JID);
    assert.equal(warnings.count, 1);
  } finally {
    h.cleanup();
  }
});

/* ========================================================================== */
/*  Gruppe: !settings                                                         */
/* ========================================================================== */

test('!settings zeigt die Übersicht', async () => {
  const h = setup();
  try {
    const sent = await h.runCommand('!settings', { chatId: GROUP_JID, sender: ADMIN_JID });

    assert.match(sent.content.text, /Gruppen-Einstellungen/);
    assert.match(sent.content.text, /Antilink/);
    assert.match(sent.content.text, /Chat-Modus/);
  } finally {
    h.cleanup();
  }
});

test('!settings schaltet Antilink ein', async () => {
  const h = setup();
  try {
    const sent = await h.runCommand('!settings antilink on', { chatId: GROUP_JID, sender: ADMIN_JID });

    assert.match(sent.content.text, /an ✅/);
    assert.equal(h.store.getChat(GROUP_JID).antilink.enabled, true);
  } finally {
    h.cleanup();
  }
});

test('!settings schaltet die Begrüßung ein, ohne den Text zu verlieren', async () => {
  const h = setup();
  try {
    h.store.updateChat(GROUP_JID, { welcome: { text: 'Hallo {user}', enabled: false } });

    await h.runCommand('!settings welcome on', { chatId: GROUP_JID, sender: ADMIN_JID });

    const chat = h.store.getChat(GROUP_JID);
    assert.equal(chat.welcome.enabled, true);
    assert.equal(chat.welcome.text, 'Hallo {user}');
  } finally {
    h.cleanup();
  }
});

test('!settings lehnt unbekannte Optionen ab', async () => {
  const h = setup();
  try {
    const sent = await h.runCommand('!settings raketenantrieb on', {
      chatId: GROUP_JID,
      sender: ADMIN_JID,
    });

    assert.match(sent.content.text, /Unbekannte Option/);
  } finally {
    h.cleanup();
  }
});

test('!settings braucht Admin-Rechte', async () => {
  const h = setup();
  try {
    const sent = await h.runCommand('!settings', { chatId: GROUP_JID, sender: USER_JID });
    assert.match(sent.content.text, /Admin/i);
  } finally {
    h.cleanup();
  }
});

/* ========================================================================== */
/*  Info: !stats                                                              */
/* ========================================================================== */

test('!stats zählt Befehle und Nachrichten', async () => {
  const h = setup();
  try {
    await h.runCommand('!ping', { chatId: USER_JID, sender: USER_JID });
    await h.runCommand('!ping', { chatId: USER_JID, sender: USER_JID });

    const sent = await h.runCommand('!stats', { chatId: USER_JID, sender: USER_JID });

    assert.match(sent.content.text, /Statistik/);
    assert.match(sent.content.text, /Nachrichten verarbeitet/);
    assert.match(sent.content.text, /Befehle ausgeführt/);
  } finally {
    h.cleanup();
  }
});

test('!stats top zeigt die meistgenutzten Befehle', async () => {
  const h = setup();
  try {
    await h.runCommand('!ping', { chatId: USER_JID, sender: USER_JID });
    await h.runCommand('!ping', { chatId: USER_JID, sender: USER_JID });

    const sent = await h.runCommand('!stats top', { chatId: USER_JID, sender: USER_JID });

    assert.match(sent.content.text, /Meistgenutzte Befehle/);
    assert.match(sent.content.text, /ping/);
  } finally {
    h.cleanup();
  }
});

test('handler.getStats liefert eine Kopie', () => {
  const h = setup();
  try {
    const stats = h.handler.getStats();
    stats.commands = 9999;
    assert.notEqual(h.handler.getStats().commands, 9999);
  } finally {
    h.cleanup();
  }
});

/* ========================================================================== */
/*  Begrüßung / Abschied: tatsächliches Senden                                */
/* ========================================================================== */

test('greetings: renderTemplate ersetzt alle Platzhalter', () => {
  const text = renderTemplate('Hi {user} in {group} ({count}) – {name}', {
    mention: '@123',
    name: 'Max',
    group: 'Testgruppe',
    count: 5,
  });

  assert.equal(text, 'Hi @123 in Testgruppe (5) – Max');
});

test('greetings: Begrüßung wird nur bei Aktivierung gesendet', async () => {
  const h = setup();
  try {
    const sender = createGreetingSender({
      store: h.store,
      logger: null,
      sendText: (chatId, text, options) => h.handler.sendText(chatId, text, options),
      getGroupMetadata: async () => h.socket.__groupMetadata,
    });

    // aus → nichts
    const disabled = await sender.handleParticipantsUpdate({
      id: GROUP_JID,
      action: 'add',
      participants: [USER_JID],
    });
    assert.equal(disabled, 0);

    // an → eine Nachricht
    h.store.updateChat(GROUP_JID, { welcome: { enabled: true, text: 'Willkommen {user}!' } });

    const enabled = await sender.handleParticipantsUpdate({
      id: GROUP_JID,
      action: 'add',
      participants: [USER_JID],
    });

    assert.equal(enabled, 1);
    assert.match(h.sentTexts().join('\n'), /Willkommen/);
  } finally {
    h.cleanup();
  }
});

test('greetings: Abschied nutzt den goodbye-Text', async () => {
  const h = setup();
  try {
    h.store.updateChat(GROUP_JID, { goodbye: { enabled: true, text: 'Tschüss {name}!' } });

    const sender = createGreetingSender({
      store: h.store,
      logger: null,
      sendText: (chatId, text, options) => h.handler.sendText(chatId, text, options),
      getGroupMetadata: async () => h.socket.__groupMetadata,
    });

    const sent = await sender.handleParticipantsUpdate({
      id: GROUP_JID,
      action: 'remove',
      participants: [USER_JID],
    });

    assert.equal(sent, 1);
    assert.match(h.sentTexts().join('\n'), /Tschüss/);
  } finally {
    h.cleanup();
  }
});

test('greetings: andere Aktionen lösen nichts aus', async () => {
  const h = setup();
  try {
    h.store.updateChat(GROUP_JID, {
      welcome: { enabled: true },
      goodbye: { enabled: true },
    });

    const sender = createGreetingSender({
      store: h.store,
      logger: null,
      sendText: (chatId, text, options) => h.handler.sendText(chatId, text, options),
    });

    for (const action of ['promote', 'demote', 'invite']) {
      const sent = await sender.handleParticipantsUpdate({
        id: GROUP_JID,
        action,
        participants: [USER_JID],
      });
      assert.equal(sent, 0);
    }

    assert.equal(h.socket.sent.length, 0);
  } finally {
    h.cleanup();
  }
});

test('greetings: fehlerhafte Updates werden ignoriert', async () => {
  const h = setup();
  try {
    const sender = createGreetingSender({
      store: h.store,
      logger: null,
      sendText: async () => {},
    });

    assert.equal(await sender.handleParticipantsUpdate(null), 0);
    assert.equal(await sender.handleParticipantsUpdate({}), 0);
    assert.equal(await sender.handleParticipantsUpdate({ id: GROUP_JID, action: 'add' }), 0);
    assert.equal(
      await sender.handleParticipantsUpdate({ id: GROUP_JID, action: 'add', participants: [] }),
      0,
    );
  } finally {
    h.cleanup();
  }
});

test('greetings: ein Fehler bei einem Teilnehmer stoppt die anderen nicht', async () => {
  const h = setup();
  try {
    h.store.updateChat(GROUP_JID, { welcome: { enabled: true, text: 'Hi {user}' } });

    let calls = 0;
    const sender = createGreetingSender({
      store: h.store,
      logger: null,
      sendText: async () => {
        calls += 1;
        if (calls === 1) throw new Error('Testfehler');
      },
    });

    const sent = await sender.handleParticipantsUpdate({
      id: GROUP_JID,
      action: 'add',
      participants: [USER_JID, ADMIN_JID],
    });

    assert.equal(calls, 2, 'Zweiter Teilnehmer wurde nicht verarbeitet');
    assert.equal(sent, 1);
  } finally {
    h.cleanup();
  }
});

/* ========================================================================== */
/*  !help / !menu kennen die neuen Befehle                                    */
/* ========================================================================== */

test('!help listet die neuen Befehle auf', async () => {
  const h = setup();
  try {
    const sent = await h.runCommand('!help', { chatId: USER_JID, sender: USER_JID });
    const text = sent.content.text;

    for (const name of ['hash', 'b64', 'password', 'timestamp', 'dice', 'faq', 'warn', 'settings', 'stats']) {
      assert.ok(text.includes(name), `!help erwähnt *${name}* nicht`);
    }
  } finally {
    h.cleanup();
  }
});

test('!help <befehl> zeigt Details zu einem neuen Befehl', async () => {
  const h = setup();
  try {
    const sent = await h.runCommand('!help dice', { chatId: USER_JID, sender: USER_JID });
    assert.match(sent.content.text, /Würfelt/);
    assert.match(sent.content.text, /Nutzung/);
  } finally {
    h.cleanup();
  }
});

test('!menu enthält die Kategorien Wissen und Spaß', async () => {
  const h = setup();
  try {
    const sent = await h.runCommand('!menu', { chatId: USER_JID, sender: USER_JID });
    assert.match(sent.content.text, /Wissen/);
    assert.match(sent.content.text, /Spaß/);
  } finally {
    h.cleanup();
  }
});
