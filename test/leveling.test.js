'use strict';

/**
 * ============================================================================
 *  Tests: Level- und Ranking-System
 * ============================================================================
 *
 *  Geprüft wird die echte Logik aus `lib/leveling.js` und
 *  `lib/ranking-view.js` – einmal als reine Rechnung, einmal über den
 *  kompletten Weg durch den Handler (Nachricht → XP → Antwort).
 *
 *  Schwerpunkte:
 *    - XP-Kurve und Level-Berechnung
 *    - XP für jede Nachricht, nicht nur für Befehle
 *    - Trennung pro Chat
 *    - Spam-Schutz (Abstand, gleicher Text, Stundenlimit)
 *    - Persistenz über einen Neustart hinweg
 *    - Ausgabe von !rank, !top, !level, !profile, !daily
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const config = require('../config');
const { Store } = require('../lib/store');
const {
  createLeveling,
  xpForLevel,
  levelForXp,
  progressFor,
  progressBar,
  pickUserKey,
  LEVEL_STEP,
} = require('../lib/leveling');
const view = require('../lib/ranking-view');

const {
  createHarness,
  buildMessage,
  buildGroupMetadata,
  OWNER_JID,
  USER_JID,
  GROUP_JID,
} = require('./helpers/harness');

const silentLogger = {
  level: 'silent',
  fatal: () => {},
  error: () => {},
  warn: () => {},
  info: () => {},
  debug: () => {},
  trace: () => {},
  child: () => silentLogger,
};

const OTHER_GROUP_JID = '120363000000000002@g.us';
const SECOND_USER_JID = '4915133333333@s.whatsapp.net';

/**
 * Baut einen Leveling-Dienst mit eigenem Store in einem temporären Ordner.
 *
 * @param {object} [overrides]
 * @returns {{leveling: object, store: object, dir: string, reopen: Function, cleanup: Function}}
 */
function createFixture(overrides = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'syrak-level-'));
  const file = path.join(dir, 'state.json');

  const original = {};
  const defaults = {
    xpEnabled: true,
    xpPerMessage: 10,
    xpCooldownMs: 0,
    xpMinLength: 4,
    xpHourlyCap: 600,
    xpMaxPerMessage: 25,
    xpAnnounceLevelUp: true,
    xpDailyBonus: 150,
    xpTopLimit: 10,
  };

  for (const [key, value] of Object.entries({ ...defaults, ...overrides })) {
    original[key] = config[key];
    config[key] = value;
  }

  let store = new Store(file, { logger: silentLogger, saveDelayMs: 0 });
  store.load();

  const build = () => createLeveling({ store, config, logger: silentLogger });
  let leveling = build();

  return {
    get leveling() {
      return leveling;
    },
    get store() {
      return store;
    },
    dir,
    /** Simuliert einen Neustart: Store schließen, neu laden, Dienst neu bauen. */
    reopen() {
      store.saveNow();
      store.close();
      store = new Store(file, { logger: silentLogger, saveDelayMs: 0 });
      store.load();
      leveling = build();
      return leveling;
    },
    cleanup() {
      try {
        store.close();
      } catch {
        /* ignorieren */
      }
      try {
        fs.rmSync(dir, { recursive: true, force: true });
      } catch {
        /* ignorieren */
      }
      for (const [key, value] of Object.entries(original)) {
        config[key] = value;
      }
    },
  };
}

/* -------------------------------------------------------------------------- */
/*  Reine Rechnung                                                            */
/* -------------------------------------------------------------------------- */

test('xpForLevel folgt der Dreieckskurve', () => {
  assert.equal(xpForLevel(0), 0);
  assert.equal(xpForLevel(1), LEVEL_STEP);
  assert.equal(xpForLevel(2), 3 * LEVEL_STEP);
  assert.equal(xpForLevel(3), 6 * LEVEL_STEP);
  assert.equal(xpForLevel(4), 10 * LEVEL_STEP);
  assert.equal(xpForLevel(10), 55 * LEVEL_STEP);
});

test('levelForXp ist die Umkehrung von xpForLevel', () => {
  for (let level = 0; level <= 60; level += 1) {
    assert.equal(levelForXp(xpForLevel(level)), level, `Level ${level}`);
    if (level > 0) {
      assert.equal(levelForXp(xpForLevel(level) - 1), level - 1, `Level ${level} minus 1 XP`);
    }
  }
});

test('levelForXp verträgt Unsinn', () => {
  assert.equal(levelForXp(0), 0);
  assert.equal(levelForXp(-500), 0);
  assert.equal(levelForXp(NaN), 0);
  assert.equal(levelForXp(null), 0);
  assert.equal(levelForXp(Infinity), 500);
});

test('progressFor liefert Prozent und Rest-XP', () => {
  const progress = progressFor(1240);
  assert.equal(progress.level, 4);
  assert.equal(progress.current, 240);
  assert.equal(progress.needed, 500);
  assert.equal(progress.percent, 48);
});

test('progressBar hat immer die gewünschte Breite', () => {
  for (const percent of [0, 1, 33, 50, 99, 100]) {
    const bar = progressBar(percent, 12);
    assert.equal([...bar].length, 12, `Prozent ${percent}`);
  }
});

test('pickUserKey bevorzugt die Telefonnummer', () => {
  assert.equal(pickUserKey(['123@lid', '4915111111111@s.whatsapp.net']), '4915111111111@s.whatsapp.net');
  assert.equal(pickUserKey(['123@lid']), '123@lid');
  assert.equal(pickUserKey([]), '');
});

test('displayName fällt sauber zurück', () => {
  assert.equal(view.displayName({ record: { name: 'Anna' }, jid: USER_JID }), 'Anna');
  assert.equal(view.displayName({ record: { name: '' }, jid: USER_JID }), `@${USER_JID.split('@')[0]}`);
  assert.equal(view.displayName({ record: null, jid: '123@lid' }), 'Unbekannt');
  assert.equal(view.displayName({ record: null, jid: '4915111111111@s.whatsapp.net' }), '@4915111111111');
});

/* -------------------------------------------------------------------------- */
/*  XP vergeben                                                               */
/* -------------------------------------------------------------------------- */

test('Eine Nachricht bringt XP und zählt Nachrichten', () => {
  const fx = createFixture();

  try {
    const result = fx.leveling.addMessageXp({
      chatId: GROUP_JID,
      candidates: [USER_JID],
      text: 'Hallo zusammen, ich bin neu hier',
      name: 'Testnutzer',
    });

    assert.ok(result, 'XP sollten vergeben werden');
    assert.ok(result.gained > 0);
    assert.equal(result.record.messages, 1);
    assert.equal(result.record.xp, result.gained);
    assert.equal(result.record.name, 'Testnutzer');
  } finally {
    fx.cleanup();
  }
});

test('Zu kurze Nachrichten bringen kein XP', () => {
  const fx = createFixture({ xpMinLength: 4 });

  try {
    const result = fx.leveling.addMessageXp({ chatId: GROUP_JID, candidates: [USER_JID], text: 'ok' });
    assert.equal(result, null);
  } finally {
    fx.cleanup();
  }
});

test('Der Mindestabstand verhindert XP-Spam', () => {
  const fx = createFixture({ xpCooldownMs: 60_000 });

  try {
    const first = fx.leveling.addMessageXp({
      chatId: GROUP_JID,
      candidates: [USER_JID],
      text: 'Erste Nachricht mit Inhalt',
    });
    const second = fx.leveling.addMessageXp({
      chatId: GROUP_JID,
      candidates: [USER_JID],
      text: 'Zweite Nachricht mit anderem Inhalt',
    });

    assert.ok(first);
    assert.equal(second, null, 'zweite Nachricht muss im Cooldown verfallen');
  } finally {
    fx.cleanup();
  }
});

test('Derselbe Text zählt innerhalb des Fensters nur einmal', () => {
  const fx = createFixture({ xpCooldownMs: 0 });

  try {
    const text = 'Immer exakt derselbe Text';
    assert.ok(fx.leveling.addMessageXp({ chatId: GROUP_JID, candidates: [USER_JID], text }));
    assert.equal(fx.leveling.addMessageXp({ chatId: GROUP_JID, candidates: [USER_JID], text }), null);
  } finally {
    fx.cleanup();
  }
});

test('Das Stundenlimit deckelt die XP', () => {
  const fx = createFixture({ xpCooldownMs: 0, xpHourlyCap: 25, xpPerMessage: 10 });

  try {
    let total = 0;
    for (let index = 0; index < 10; index += 1) {
      const result = fx.leveling.addMessageXp({
        chatId: GROUP_JID,
        candidates: [USER_JID],
        text: `Nachricht Nummer ${index} mit wechselndem Inhalt`,
      });
      if (result) total += result.gained;
    }

    assert.ok(total <= 25, `Stundenlimit überschritten: ${total}`);
    assert.ok(total > 0);
  } finally {
    fx.cleanup();
  }
});

test('Ein Level-Up wird erkannt und gemeldet', () => {
  const fx = createFixture({ xpCooldownMs: 0, xpPerMessage: 25, xpMaxPerMessage: 25 });

  try {
    let levelUp = null;
    for (let index = 0; index < 10; index += 1) {
      const result = fx.leveling.addMessageXp({
        chatId: GROUP_JID,
        candidates: [USER_JID],
        text: `Level-Test Nachricht ${index} – lang genug`,
      });
      if (result && result.levelUp) {
        levelUp = result;
        break;
      }
    }

    assert.ok(levelUp, 'irgendwann muss ein Level-Up kommen');
    assert.equal(levelUp.level, 1);
    assert.equal(levelUp.previousLevel, 0);
  } finally {
    fx.cleanup();
  }
});

/* -------------------------------------------------------------------------- */
/*  Trennung pro Chat und Persistenz                                          */
/* -------------------------------------------------------------------------- */

test('XP werden pro Chat getrennt gezählt', () => {
  const fx = createFixture({ xpCooldownMs: 0 });

  try {
    fx.leveling.addMessageXp({ chatId: GROUP_JID, candidates: [USER_JID], text: 'Nachricht in Gruppe A' });
    fx.leveling.addMessageXp({
      chatId: OTHER_GROUP_JID,
      candidates: [USER_JID],
      text: 'Nachricht in Gruppe B',
    });

    const a = fx.leveling.getRecord(GROUP_JID, USER_JID);
    const b = fx.leveling.getRecord(OTHER_GROUP_JID, USER_JID);

    assert.equal(a.messages, 1);
    assert.equal(b.messages, 1);
    assert.equal(fx.leveling.getLeaderboard(GROUP_JID).length, 1);
    assert.equal(fx.leveling.getLeaderboard(OTHER_GROUP_JID).length, 1);
  } finally {
    fx.cleanup();
  }
});

test('XP überleben einen Neustart', () => {
  const fx = createFixture({ xpCooldownMs: 0 });

  try {
    fx.leveling.addMessageXp({
      chatId: GROUP_JID,
      candidates: [USER_JID],
      text: 'Diese Nachricht muss den Neustart überleben',
      name: 'Testnutzer',
    });

    const before = fx.leveling.getRecord(GROUP_JID, USER_JID);
    assert.ok(before.xp > 0);

    const reopened = fx.reopen();
    const after = reopened.getRecord(GROUP_JID, USER_JID);

    assert.equal(after.xp, before.xp);
    assert.equal(after.messages, before.messages);
    assert.equal(after.name, 'Testnutzer');
  } finally {
    fx.cleanup();
  }
});

test('Wechselnde Kennungen erzeugen kein zweites Profil', () => {
  const fx = createFixture({ xpCooldownMs: 0 });
  const lid = '99887766554433@lid';

  try {
    fx.leveling.addMessageXp({
      chatId: GROUP_JID,
      candidates: [USER_JID, lid],
      text: 'Erste Nachricht mit beiden Kennungen',
    });

    // Zweite Nachricht kommt nur noch mit der LID an.
    fx.leveling.addMessageXp({ chatId: GROUP_JID, candidates: [lid], text: 'Zweite Nachricht nur mit LID' });

    const board = fx.leveling.getLeaderboard(GROUP_JID);
    assert.equal(board.length, 1, 'es darf nur ein Profil geben');
    assert.equal(board[0].messages, 2);
  } finally {
    fx.cleanup();
  }
});

/* -------------------------------------------------------------------------- */
/*  Bestenliste, Platz, Reset, Tagesbonus                                     */
/* -------------------------------------------------------------------------- */

test('Die Bestenliste sortiert nach XP', () => {
  const fx = createFixture({ xpCooldownMs: 0, xpPerMessage: 10, xpMaxPerMessage: 25 });

  try {
    for (let index = 0; index < 3; index += 1) {
      fx.leveling.addMessageXp({
        chatId: GROUP_JID,
        candidates: [USER_JID],
        text: `Nachricht ${index} von Nutzer eins`,
      });
    }
    fx.leveling.addMessageXp({
      chatId: GROUP_JID,
      candidates: [SECOND_USER_JID],
      text: 'Eine einzelne Nachricht von Nutzer zwei',
    });

    const board = fx.leveling.getLeaderboard(GROUP_JID);
    assert.equal(board.length, 2);
    assert.equal(board[0].userId, USER_JID);
    assert.equal(fx.leveling.getRank(GROUP_JID, USER_JID), 1);
    assert.equal(fx.leveling.getRank(GROUP_JID, SECOND_USER_JID), 2);
    assert.equal(fx.leveling.getRank(GROUP_JID, '4915199999999@s.whatsapp.net'), 0);
  } finally {
    fx.cleanup();
  }
});

test('getLeaderboard respektiert das Limit', () => {
  const fx = createFixture({ xpCooldownMs: 0 });

  try {
    for (let index = 0; index < 5; index += 1) {
      fx.leveling.addMessageXp({
        chatId: GROUP_JID,
        candidates: [`49151000000${index}@s.whatsapp.net`],
        text: `Nachricht von Nutzer ${index}`,
      });
    }

    assert.equal(fx.leveling.getLeaderboard(GROUP_JID).length, 5);
    assert.equal(fx.leveling.getLeaderboard(GROUP_JID, 3).length, 3);
  } finally {
    fx.cleanup();
  }
});

test('reset setzt XP zurück, ohne den Namen zu verlieren', () => {
  const fx = createFixture({ xpCooldownMs: 0 });

  try {
    fx.leveling.addMessageXp({
      chatId: GROUP_JID,
      candidates: [USER_JID],
      text: 'Diese Nachricht wird gleich zurückgesetzt',
      name: 'Testnutzer',
    });

    assert.equal(fx.leveling.reset(GROUP_JID, USER_JID), true);

    const record = fx.leveling.getRecord(GROUP_JID, USER_JID);
    assert.equal(record.xp, 0);
    assert.equal(record.messages, 0);
    assert.equal(record.level, 0);
    assert.equal(record.name, 'Testnutzer');
  } finally {
    fx.cleanup();
  }
});

test('Der Tagesbonus gibt es nur einmal pro Tag', () => {
  const fx = createFixture({ xpDailyBonus: 150 });

  try {
    const first = fx.leveling.claimDaily(GROUP_JID, USER_JID, 'Testnutzer');
    assert.equal(first.claimed, true);
    assert.equal(first.gained, 150);

    const second = fx.leveling.claimDaily(GROUP_JID, USER_JID, 'Testnutzer');
    assert.equal(second.claimed, false);
    assert.ok(second.waitMs > 0);
    assert.equal(fx.leveling.getRecord(GROUP_JID, USER_JID).xp, 150);
  } finally {
    fx.cleanup();
  }
});

/* -------------------------------------------------------------------------- */
/*  Befehle über den Handler                                                  */
/* -------------------------------------------------------------------------- */

test('!rank zeigt Level, XP und Platz', async () => {
  const env = createHarness({ configOverrides: { xpCooldownMs: 0 } });

  try {
    await env.dispatch(buildMessage({ chatId: GROUP_JID, sender: USER_JID, text: 'Hallo, ich schreibe etwas' }));
    env.socket.sent.length = 0;

    await env.runCommand('!rank', { chatId: GROUP_JID, sender: USER_JID });

    const text = env.lastSent()?.content?.text || '';
    assert.match(text, /Rang von/);
    assert.match(text, /Level:/);
    assert.match(text, /XP:/);
    assert.match(text, /Platz:/);
  } finally {
    env.cleanup();
  }
});

test('!top listet die aktivsten Mitglieder', async () => {
  const env = createHarness({ configOverrides: { xpCooldownMs: 0 } });

  try {
    for (let index = 0; index < 3; index += 1) {
      await env.dispatch(
        buildMessage({ chatId: GROUP_JID, sender: USER_JID, text: `Nachricht ${index} von Nutzer eins` }),
      );
    }
    await env.dispatch(
      buildMessage({ chatId: GROUP_JID, sender: SECOND_USER_JID, text: 'Eine Nachricht von Nutzer zwei' }),
    );
    env.socket.sent.length = 0;

    await env.runCommand('!top', { chatId: GROUP_JID, sender: USER_JID });

    const text = env.lastSent()?.content?.text || '';
    assert.match(text, /Top 2/);
    assert.match(text, /🥇/);
    assert.match(text, /🥈/);
  } finally {
    env.cleanup();
  }
});

test('!top sagt freundlich Bescheid, wenn noch nichts passiert ist', async () => {
  // xpMinLength hoch setzen, damit der Befehlstext selbst kein XP erzeugt.
  const env = createHarness({ configOverrides: { xpMinLength: 20 } });

  try {
    await env.runCommand('!top', { chatId: GROUP_JID, sender: USER_JID });

    const text = env.lastSent()?.content?.text || '';
    assert.match(text, /Noch keine Rangliste/i);
  } finally {
    env.cleanup();
  }
});

test('!level zeigt das Level einer erwähnten Person', async () => {
  const env = createHarness({
    configOverrides: { xpCooldownMs: 0 },
    groupMetadata: buildGroupMetadata({ members: [USER_JID, SECOND_USER_JID] }),
  });

  try {
    await env.dispatch(
      buildMessage({ chatId: GROUP_JID, sender: SECOND_USER_JID, text: 'Ich schreibe hier auch mit' }),
    );
    env.socket.sent.length = 0;

    await env.runCommand(`!level @${USER_JID.split('@')[0]}`, {
      chatId: GROUP_JID,
      sender: USER_JID,
      mentions: [SECOND_USER_JID],
    });

    const text = env.lastSent()?.content?.text || '';
    assert.match(text, /Level/);
    assert.match(text, /XP/);
  } finally {
    env.cleanup();
  }
});

test('!profile zeigt das Spielerprofil', async () => {
  const env = createHarness({ configOverrides: { xpCooldownMs: 0 } });

  try {
    await env.dispatch(buildMessage({ chatId: GROUP_JID, sender: USER_JID, text: 'Profil bitte befüllen' }));
    env.socket.sent.length = 0;

    await env.runCommand('!profile', { chatId: GROUP_JID, sender: USER_JID });

    const text = env.lastSent()?.content?.text || '';
    assert.match(text, /SPIELERPROFIL/);
    assert.match(text, /Level:/);
    assert.match(text, /Tagesbonus:/);
    assert.match(text, /Fortschritt:/);
  } finally {
    env.cleanup();
  }
});

test('!daily vergibt den Bonus und blockt die Wiederholung', async () => {
  const env = createHarness({ configOverrides: { xpDailyBonus: 150, xpCooldownMs: 0 } });

  try {
    await env.runCommand('!daily', { chatId: GROUP_JID, sender: USER_JID });
    const first = env.lastSent()?.content?.text || '';
    assert.match(first, /Täglicher Bonus/);

    env.socket.sent.length = 0;
    await env.runCommand('!daily', { chatId: GROUP_JID, sender: USER_JID });
    const second = env.lastSent()?.content?.text || '';
    assert.match(second, /Schon abgeholt/);
  } finally {
    env.cleanup();
  }
});

test('Ein Level-Up wird automatisch in die Gruppe geschrieben', async () => {
  const env = createHarness({
    configOverrides: { xpCooldownMs: 0, xpPerMessage: 25, xpMaxPerMessage: 25, xpAnnounceLevelUp: true },
  });

  try {
    let announced = false;

    for (let index = 0; index < 12; index += 1) {
      await env.dispatch(
        buildMessage({ chatId: GROUP_JID, sender: USER_JID, text: `Level-Test Nachricht ${index}` }),
      );
      if (env.sentTexts().some((text) => /Level-Up/.test(text))) {
        announced = true;
        break;
      }
    }

    assert.ok(announced, 'es muss eine Level-Up-Nachricht im Chat geben');
  } finally {
    env.cleanup();
  }
});

test('Bei abgeschaltetem Level-System wird kein XP vergeben', async () => {
  const env = createHarness({ configOverrides: { xpEnabled: false } });

  try {
    await env.dispatch(buildMessage({ chatId: GROUP_JID, sender: USER_JID, text: 'Diese Nachricht bringt nichts' }));

    const chat = env.store.getChat(GROUP_JID);
    const levels = (chat && chat.levels) || {};
    assert.equal(Object.keys(levels).length, 0);

    env.socket.sent.length = 0;
    await env.runCommand('!rank', { chatId: GROUP_JID, sender: USER_JID });
    assert.match(env.lastSent()?.content?.text || '', /abgeschaltet/i);
  } finally {
    env.cleanup();
  }
});

test('Der Bot reagiert auch auf Nachrichten von Nicht-Ownern', async () => {
  const env = createHarness();

  try {
    await env.runCommand('!ping', { chatId: GROUP_JID, sender: USER_JID });
    assert.match(env.lastSent()?.content?.text || '', /Pong/i);

    await env.runCommand('!ping', { chatId: GROUP_JID, sender: OWNER_JID });
    assert.match(env.lastSent()?.content?.text || '', /Pong/i);
  } finally {
    env.cleanup();
  }
});
