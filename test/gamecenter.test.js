'use strict';

/**
 * ============================================================================
 *  Tests: Game Center (SyrakBot 5.0)
 * ============================================================================
 *
 *  Prüft das Game Center isoliert:
 *    - Quiz starten und beantworten (richtig/falsch/ungültig)
 *    - Schere-Stein-Papier und Würfel
 *    - Tägliche Herausforderung (einmal pro Tag)
 *    - Erfolge, Abzeichen, Saison und Rangliste
 *    - Fairness: keine Einsätze, keine Echtgeld-Wetten
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { Store } = require('../lib/store');
const { createGameCenter, QUESTIONS, ACHIEVEMENTS, RPS_CHOICES } = require('../lib/gamecenter');

const CHAT = '120363000000000001@g.us';
const USER = '4915122222222@s.whatsapp.net';

function makeGameCenter() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'syrak-gc-'));
  const store = new Store(path.join(dir, 'state.json'), { saveDelayMs: 0 });
  store.load();

  const gamecenter = createGameCenter({
    config: { prefix: '!', botName: 'SyrakBot' },
    logger: null,
    store,
  });

  return {
    dir,
    store,
    gamecenter,
    close() {
      gamecenter.cleanup();
      store.close();
      fs.rmSync(dir, { recursive: true, force: true });
    },
  };
}

/* -------------------------------------------------------------------------- */
/*  Quiz                                                                      */
/* -------------------------------------------------------------------------- */

test('Quiz starten und richtig beantworten vergibt XP', () => {
  const h = makeGameCenter();
  try {
    const started = h.gamecenter.startQuiz({ chatId: CHAT, userId: USER });
    assert.equal(started.ok, true);
    const { session } = started;
    assert.ok(session.question.options.length >= 2);

    const answer = h.gamecenter.answerQuiz({
      chatId: CHAT,
      userId: USER,
      answerIndex: session.question.answer,
    });
    assert.equal(answer.ok, true);
    assert.equal(answer.correct, true);
    assert.equal(answer.xp, 10);
    assert.ok(answer.player.xp >= 10);
  } finally {
    h.close();
  }
});

test('Falsche Antwort vergibt weniger XP', () => {
  const h = makeGameCenter();
  try {
    const { session } = h.gamecenter.startQuiz({ chatId: CHAT, userId: USER });
    const wrongIndex = (session.question.answer + 1) % session.question.options.length;
    const answer = h.gamecenter.answerQuiz({ chatId: CHAT, userId: USER, answerIndex: wrongIndex });
    assert.equal(answer.ok, true);
    assert.equal(answer.correct, false);
    assert.equal(answer.xp, 2);
  } finally {
    h.close();
  }
});

test('Quiz ohne offene Frage liefert Fehler', () => {
  const h = makeGameCenter();
  try {
    const answer = h.gamecenter.answerQuiz({ chatId: CHAT, userId: USER, answerIndex: 0 });
    assert.equal(answer.ok, false);
    assert.match(answer.error, /Keine offene Frage/);
  } finally {
    h.close();
  }
});

test('Ungültige Antwortnummer wird abgelehnt', () => {
  const h = makeGameCenter();
  try {
    h.gamecenter.startQuiz({ chatId: CHAT, userId: USER });
    const answer = h.gamecenter.answerQuiz({ chatId: CHAT, userId: USER, answerIndex: 99 });
    assert.equal(answer.ok, false);
    assert.match(answer.error, /Ungültige Antwortnummer/);
  } finally {
    h.close();
  }
});

test('Zweiter Quizstart bei offener Frage wird abgelehnt', () => {
  const h = makeGameCenter();
  try {
    h.gamecenter.startQuiz({ chatId: CHAT, userId: USER });
    const second = h.gamecenter.startQuiz({ chatId: CHAT, userId: USER });
    assert.equal(second.ok, false);
    assert.match(second.error, /bereits eine offene Frage/);
  } finally {
    h.close();
  }
});

/* -------------------------------------------------------------------------- */
/*  RPS & Würfel                                                              */
/* -------------------------------------------------------------------------- */

test('Schere-Stein-Papier liefert gültiges Ergebnis', () => {
  const h = makeGameCenter();
  try {
    const result = h.gamecenter.playRps(USER, 'stein');
    assert.equal(result.ok, true);
    assert.equal(result.choice, 'stein');
    assert.ok(RPS_CHOICES.includes(result.botChoice));
    assert.ok(['win', 'lose', 'draw'].includes(result.result));
    assert.ok(result.xp >= 2);
  } finally {
    h.close();
  }
});

test('Ungültige RPS-Wahl wird abgelehnt', () => {
  const h = makeGameCenter();
  try {
    const result = h.gamecenter.playRps(USER, 'banane');
    assert.equal(result.ok, false);
    assert.match(result.error, /Ungültige Wahl/);
  } finally {
    h.close();
  }
});

test('Würfel liefert Wert im gültigen Bereich', () => {
  const h = makeGameCenter();
  try {
    const result = h.gamecenter.rollDice(USER, 6);
    assert.equal(result.ok, true);
    assert.ok(result.value >= 1 && result.value <= 6);
    assert.equal(result.sides, 6);
    assert.equal(result.xp, 3);
  } finally {
    h.close();
  }
});

test('Würfel-Seitenzahl wird begrenzt', () => {
  const h = makeGameCenter();
  try {
    const result = h.gamecenter.rollDice(USER, 10000);
    assert.equal(result.sides, 100);
    assert.ok(result.value >= 1 && result.value <= 100);
  } finally {
    h.close();
  }
});

/* -------------------------------------------------------------------------- */
/*  Tägliche Herausforderung                                                  */
/* -------------------------------------------------------------------------- */

test('Tägliche Herausforderung kann einmal pro Tag abgeschlossen werden', () => {
  const h = makeGameCenter();
  try {
    const daily = h.gamecenter.getDailyChallenge(USER);
    assert.ok(daily.id);
    assert.equal(daily.completed, false);

    const done = h.gamecenter.completeDaily(USER);
    assert.equal(done.ok, true);
    assert.ok(done.xp > 0);

    const second = h.gamecenter.completeDaily(USER);
    assert.equal(second.ok, false);
    assert.match(second.error, /bereits abgeschlossen/);
  } finally {
    h.close();
  }
});

/* -------------------------------------------------------------------------- */
/*  Erfolge, Abzeichen, Saison                                                */
/* -------------------------------------------------------------------------- */

test('Erfolge werden nach dem ersten Spiel freigeschaltet', () => {
  const h = makeGameCenter();
  try {
    const before = h.gamecenter.getAchievements(USER);
    assert.equal(before.find((a) => a.id === 'first_game').unlocked, false);

    h.gamecenter.playRps(USER, 'stein');

    const after = h.gamecenter.getAchievements(USER);
    assert.equal(after.find((a) => a.id === 'first_game').unlocked, true);

    const badges = h.gamecenter.getBadges(USER);
    assert.ok(badges.length >= 1);
    assert.ok(badges.some((b) => b.id === 'first_game'));
  } finally {
    h.close();
  }
});

test('Saison enthält aktuellen Schlüssel', () => {
  const h = makeGameCenter();
  try {
    const season = h.gamecenter.getSeason();
    assert.ok(season.current);
    assert.match(season.current, /^\d{4}-/);
  } finally {
    h.close();
  }
});

test('Rangliste sortiert nach Saison-XP', () => {
  const h = makeGameCenter();
  try {
    const other = '4915133333333@s.whatsapp.net';
    h.gamecenter.playRps(USER, 'stein');
    h.gamecenter.rollDice(USER, 6);
    h.gamecenter.playRps(other, 'stein');

    const board = h.gamecenter.getLeaderboard(10);
    assert.ok(board.length >= 2);
    assert.ok(board[0].seasonXp >= board[1].seasonXp);
  } finally {
    h.close();
  }
});

test('Spielerprofil startet mit Standardwerten', () => {
  const h = makeGameCenter();
  try {
    const profile = h.gamecenter.getProfile(USER);
    assert.equal(profile.userId, USER);
    assert.equal(profile.games, 0);
    assert.equal(profile.xp, 0);
    assert.ok(Array.isArray(profile.achievements));
  } finally {
    h.close();
  }
});

test('Fragenbank und Erfolge sind nicht leer', () => {
  assert.ok(QUESTIONS.length >= 10);
  assert.ok(ACHIEVEMENTS.length >= 5);
  for (const question of QUESTIONS) {
    assert.ok(question.options.length >= 2);
    assert.ok(question.answer >= 0 && question.answer < question.options.length);
  }
});
