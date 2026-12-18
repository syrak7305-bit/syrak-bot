'use strict';

/**
 * ============================================================================
 *  Tests: Gruppenfunktionen (SyrakBot 5.0)
 * ============================================================================
 *
 *  Prüft den Gruppen-Service isoliert:
 *    - Gruppenprofil (Titel, Regeln, Willkommenstext, Moderationsregeln)
 *    - Aktivitätszählung und Rangliste
 *    - Gruppen-Challenges und Wettbewerbe
 *    - Umfragen inkl. Auswertung
 *    - Moderationsprotokoll und -statistik
 *    - Spam-/Flood-Erkennung nur bei aktivierter Regel
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { Store } = require('../lib/store');
const { createGroupService } = require('../lib/groups');

const CHAT = '120363000000000001@g.us';
const USER_A = '4915122222222@s.whatsapp.net';
const USER_B = '4915133333333@s.whatsapp.net';

function makeService() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'syrak-groups-'));
  const store = new Store(path.join(dir, 'state.json'), { saveDelayMs: 0 });
  store.load();

  const groups = createGroupService({
    config: { prefix: '!', botName: 'SyrakBot' },
    logger: null,
    store,
    leveling: null,
  });

  return {
    dir,
    store,
    groups,
    close() {
      store.close();
      fs.rmSync(dir, { recursive: true, force: true });
    },
  };
}

/* -------------------------------------------------------------------------- */
/*  Gruppenprofil                                                             */
/* -------------------------------------------------------------------------- */

test('Gruppenprofil lässt sich lesen und aktualisieren', () => {
  const h = makeService();
  try {
    const initial = h.groups.getProfile(CHAT);
    assert.equal(initial.title, '');
    assert.equal(initial.moderation.antispam, false);

    h.groups.setProfile(CHAT, {
      title: 'Testgruppe',
      description: 'Eine Beschreibung',
      rules: ['Sei nett', 'Kein Spam'],
      welcomeText: 'Willkommen!',
    });

    const updated = h.groups.getProfile(CHAT);
    assert.equal(updated.title, 'Testgruppe');
    assert.deepEqual(updated.rules, ['Sei nett', 'Kein Spam']);
    assert.equal(updated.welcomeText, 'Willkommen!');
  } finally {
    h.close();
  }
});

test('Moderationsregeln werden mit Grenzen normalisiert', () => {
  const h = makeService();
  try {
    h.groups.setProfile(CHAT, {
      moderation: { antispam: true, floodLimit: 1, floodWindowMs: 999999999 },
    });
    const profile = h.groups.getProfile(CHAT);
    assert.equal(profile.moderation.antispam, true);
    assert.equal(profile.moderation.floodLimit, 2);
    assert.equal(profile.moderation.floodWindowMs, 120000);
  } finally {
    h.close();
  }
});

/* -------------------------------------------------------------------------- */
/*  Aktivität                                                                 */
/* -------------------------------------------------------------------------- */

test('recordActivity zählt Nachrichten und Befehle', () => {
  const h = makeService();
  try {
    h.groups.recordActivity(CHAT, USER_A, { name: 'Alice' });
    h.groups.recordActivity(CHAT, USER_A, { command: true, name: 'Alice' });
    h.groups.recordActivity(CHAT, USER_B, { name: 'Bob' });

    const stats = h.groups.getStats(CHAT);
    assert.equal(stats.totalMessages, 3);
    assert.equal(stats.totalCommands, 1);
    assert.equal(stats.activeUsers, 2);
    assert.equal(stats.topUsers[0].userId, USER_A);
    assert.equal(stats.topUsers[0].messages, 2);
  } finally {
    h.close();
  }
});

test('recordActivity ignoriert Nicht-Gruppen-Chats', () => {
  const h = makeService();
  try {
    h.groups.recordActivity('4915122222222@s.whatsapp.net', USER_A);
    const stats = h.groups.getStats('4915122222222@s.whatsapp.net');
    assert.equal(stats.totalMessages, 0);
  } finally {
    h.close();
  }
});

test('getLeaderboard liefert sortierte Einträge', () => {
  const h = makeService();
  try {
    h.groups.recordActivity(CHAT, USER_A, { name: 'Alice' });
    h.groups.recordActivity(CHAT, USER_A, { name: 'Alice' });
    h.groups.recordActivity(CHAT, USER_B, { name: 'Bob' });

    const board = h.groups.getLeaderboard(CHAT, 5);
    assert.equal(board.length, 2);
    assert.equal(board[0].userId, USER_A);
    assert.equal(board[0].messages, 2);
  } finally {
    h.close();
  }
});

/* -------------------------------------------------------------------------- */
/*  Challenges & Wettbewerbe                                                  */
/* -------------------------------------------------------------------------- */

test('Challenge anlegen, beitreten und beitragen', () => {
  const h = makeService();
  try {
    const created = h.groups.createChallenge(CHAT, { title: '100 Nachrichten', goal: 100 });
    assert.equal(created.ok, true);
    const id = created.challenge.id;

    const joined = h.groups.joinChallenge(CHAT, id, USER_A);
    assert.equal(joined.ok, true);

    h.groups.contributeChallenge(CHAT, USER_A, 30);
    const list = h.groups.listChallenges(CHAT);
    assert.equal(list.active.length, 1);
    assert.equal(list.active[0].progress, 30);
    assert.equal(list.active[0].participants[USER_A].contributions, 30);
  } finally {
    h.close();
  }
});

test('Challenge ohne Titel wird abgelehnt', () => {
  const h = makeService();
  try {
    const result = h.groups.createChallenge(CHAT, { goal: 10 });
    assert.equal(result.ok, false);
    assert.match(result.error, /Titel fehlt/);
  } finally {
    h.close();
  }
});

test('Challenge abschließen verschiebt sie in die Historie', () => {
  const h = makeService();
  try {
    const { challenge } = h.groups.createChallenge(CHAT, { title: 'Klein', goal: 2 });
    h.groups.joinChallenge(CHAT, challenge.id, USER_A);
    h.groups.contributeChallenge(CHAT, USER_A, 2);

    const list = h.groups.listChallenges(CHAT);
    assert.equal(list.active.length, 0);
    assert.equal(list.history.length, 1);
    assert.equal(list.history[0].status, 'completed');
  } finally {
    h.close();
  }
});

test('endChallenge beendet eine Challenge manuell', () => {
  const h = makeService();
  try {
    const { challenge } = h.groups.createChallenge(CHAT, { title: 'Manuell', goal: 50 });
    const ended = h.groups.endChallenge(CHAT, challenge.id);
    assert.equal(ended.ok, true);
    assert.equal(h.groups.listChallenges(CHAT).active.length, 0);
  } finally {
    h.close();
  }
});

test('Wettbewerb anlegen, punkten und beenden', () => {
  const h = makeService();
  try {
    const created = h.groups.createCompetition(CHAT, { title: 'Wettbewerb', description: 'Test' });
    assert.equal(created.ok, true);
    const id = created.competition.id;

    h.groups.scoreCompetition(CHAT, id, USER_A, 5);
    h.groups.scoreCompetition(CHAT, id, USER_B, 2);

    const list = h.groups.listCompetitions(CHAT);
    assert.equal(list.active.length, 1);
    assert.equal(list.active[0].participants[USER_A], 5);

    const ended = h.groups.endCompetition(CHAT, id);
    assert.equal(ended.ok, true);
    assert.equal(h.groups.listCompetitions(CHAT).history.length, 1);
  } finally {
    h.close();
  }
});

/* -------------------------------------------------------------------------- */
/*  Umfragen                                                                  */
/* -------------------------------------------------------------------------- */

test('Umfrage anlegen, abstimmen und auswerten', () => {
  const h = makeService();
  try {
    const created = h.groups.createPoll(CHAT, { question: 'Lieblingsfarbe?', options: ['Rot', 'Blau', 'Grün'] });
    assert.equal(created.ok, true);
    const pollId = created.poll.id;

    const vote = h.groups.votePoll(CHAT, pollId, USER_A, 1);
    assert.equal(vote.ok, true);
    assert.equal(vote.action, 'added');

    h.groups.votePoll(CHAT, pollId, USER_B, 1);

    const poll = h.groups.getPoll(CHAT, pollId);
    const results = h.groups.getPollResults(poll);
    assert.equal(results.total, 2);
    assert.equal(results.winner.label, 'Blau');
  } finally {
    h.close();
  }
});

test('Umfrage erfordert mindestens zwei Optionen', () => {
  const h = makeService();
  try {
    const result = h.groups.createPoll(CHAT, { question: 'Frage?', options: ['Nur eine'] });
    assert.equal(result.ok, false);
    assert.match(result.error, /Mindestens 2 Optionen/);
  } finally {
    h.close();
  }
});

test('Stimme kann bei Mehrfachauswahl zurückgezogen werden', () => {
  const h = makeService();
  try {
    const { poll } = h.groups.createPoll(CHAT, { question: 'Frage?', options: ['A', 'B'], multiple: true });
    h.groups.votePoll(CHAT, poll.id, USER_A, 0);
    const second = h.groups.votePoll(CHAT, poll.id, USER_A, 0);
    assert.equal(second.action, 'removed');
    const results = h.groups.getPollResults(h.groups.getPoll(CHAT, poll.id));
    assert.equal(results.total, 0);
  } finally {
    h.close();
  }
});

test('Stimmwechsel bei Einfachauswahl ersetzt die alte Stimme', () => {
  const h = makeService();
  try {
    const { poll } = h.groups.createPoll(CHAT, { question: 'Frage?', options: ['A', 'B'] });
    h.groups.votePoll(CHAT, poll.id, USER_A, 0);
    h.groups.votePoll(CHAT, poll.id, USER_A, 1);
    const results = h.groups.getPollResults(h.groups.getPoll(CHAT, poll.id));
    assert.equal(results.total, 1);
    assert.equal(results.winner.label, 'B');
  } finally {
    h.close();
  }
});

test('Beendete Umfrage nimmt keine Stimmen mehr an', () => {
  const h = makeService();
  try {
    const { poll } = h.groups.createPoll(CHAT, { question: 'Frage?', options: ['A', 'B'] });
    h.groups.closePoll(CHAT, poll.id);
    const vote = h.groups.votePoll(CHAT, poll.id, USER_A, 0);
    assert.equal(vote.ok, false);
    assert.match(vote.error, /bereits beendet/);
  } finally {
    h.close();
  }
});

/* -------------------------------------------------------------------------- */
/*  Moderation & Spam                                                         */
/* -------------------------------------------------------------------------- */

test('Modlog protokolliert Aktionen und berechnet Statistiken', () => {
  const h = makeService();
  try {
    h.groups.addModLog(CHAT, { action: 'warn', target: USER_A, by: USER_B, reason: 'Regelverstoß' });
    h.groups.addModLog(CHAT, { action: 'delete', target: USER_A, by: USER_B, reason: 'Spam' });

    const log = h.groups.getModLog(CHAT);
    assert.equal(log.length, 2);
    assert.equal(log[0].action, 'delete');

    const stats = h.groups.getModStats(CHAT);
    assert.equal(stats.total, 2);
    assert.equal(stats.byAction.warn, 1);
    assert.equal(stats.byAction.delete, 1);
  } finally {
    h.close();
  }
});

test('Spam-Erkennung ist standardmäßig deaktiviert', () => {
  const h = makeService();
  try {
    const result = h.groups.checkSpam({ chatId: CHAT, userId: USER_A, text: 'hallo' });
    assert.equal(result.spam, false);
  } finally {
    h.close();
  }
});

test('Spam-Erkennung schlägt bei Flood an, wenn aktiviert', () => {
  const h = makeService();
  try {
    h.groups.setProfile(CHAT, { moderation: { antispam: true, floodLimit: 3, floodWindowMs: 10000 } });
    h.groups.resetSpam();

    h.groups.checkSpam({ chatId: CHAT, userId: USER_A, text: 'eins' });
    h.groups.checkSpam({ chatId: CHAT, userId: USER_A, text: 'zwei' });
    h.groups.checkSpam({ chatId: CHAT, userId: USER_A, text: 'drei' });
    const fourth = h.groups.checkSpam({ chatId: CHAT, userId: USER_A, text: 'vier' });

    assert.equal(fourth.spam, true);
    assert.equal(fourth.reason, 'flood');
  } finally {
    h.close();
  }
});

test('Spam-Erkennung erkennt Wiederholungen', () => {
  const h = makeService();
  try {
    h.groups.setProfile(CHAT, { moderation: { antispam: true, floodLimit: 10 } });
    h.groups.resetSpam();
    const result = h.groups.checkSpam({ chatId: CHAT, userId: USER_A, text: 'aaaaaaaaaaaaaaaaaaaaaaaaaa' });
    assert.equal(result.spam, true);
    assert.equal(result.reason, 'repetition');
  } finally {
    h.close();
  }
});
