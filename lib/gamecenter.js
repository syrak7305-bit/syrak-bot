'use strict';

/**
 * ============================================================================
 *  SyrakBot 5.0 – Game Center
 * ============================================================================
 *
 *  Ein faires, eigenständiges Unterhaltungssystem:
 *
 *    - tägliche Herausforderungen
 *    - Quiz & Trivia (lokale Fragenbank, keine KI nötig)
 *    - Schere-Stein-Papier & Würfelspiele
 *    - Zufallsereignisse
 *    - XP, Erfolge, Abzeichen, Spielerprofile
 *    - saisonale Ranglisten
 *
 *  Fairness: keine Echtgeld-Wetten, kein Glücksspiel um Geld, keine
 *  manipulativen Belohnungsmechanismen. XP wird nur für spielerische
 *  Aktivität vergeben und ist nicht käuflich.
 */

const QUESTIONS = [
  { q: 'Welcher Planet ist der Sonne am nächsten?', options: ['Merkur', 'Venus', 'Erde', 'Mars'], answer: 0, category: 'Wissen' },
  { q: 'Wie viele Bundesländer hat Deutschland?', options: ['14', '15', '16', '17'], answer: 2, category: 'Wissen' },
  { q: 'Welches Element hat das Symbol "O"?', options: ['Gold', 'Sauerstoff', 'Osmium', 'Zink'], answer: 1, category: 'Wissen' },
  { q: 'Wer schrieb "Faust"?', options: ['Schiller', 'Goethe', 'Kafka', 'Brecht'], answer: 1, category: 'Literatur' },
  { q: 'Wie viele Minuten hat eine Stunde?', options: ['30', '45', '60', '90'], answer: 2, category: 'Alltag' },
  { q: 'Welches Tier ist das größte lebende Landtier?', options: ['Elefant', 'Giraffe', 'Nashorn', 'Flusspferd'], answer: 0, category: 'Natur' },
  { q: 'Was ist die Hauptstadt von Frankreich?', options: ['Lyon', 'Marseille', 'Paris', 'Nizza'], answer: 2, category: 'Geografie' },
  { q: 'Wie viele Seiten hat ein Würfel?', options: ['4', '6', '8', '12'], answer: 1, category: 'Spiele' },
  { q: 'Welche Farbe entsteht aus Blau und Gelb?', options: ['Grün', 'Orange', 'Lila', 'Rot'], answer: 0, category: 'Alltag' },
  { q: 'Wer entwickelte die Relativitätstheorie?', options: ['Newton', 'Einstein', 'Galilei', 'Tesla'], answer: 1, category: 'Wissen' },
  { q: 'Wie heißt der längste Fluss Deutschlands?', options: ['Donau', 'Elbe', 'Rhein', 'Weser'], answer: 2, category: 'Geografie' },
  { q: 'Welches dieser Tiere legt Eier?', options: ['Fledermaus', 'Pinguin', 'Delfin', 'Känguru'], answer: 1, category: 'Natur' },
  { q: 'Wie viele Sekunden hat eine Minute?', options: ['30', '60', '100', '120'], answer: 1, category: 'Alltag' },
  { q: 'Welches Metall ist bei Raumtemperatur flüssig?', options: ['Eisen', 'Quecksilber', 'Kupfer', 'Aluminium'], answer: 1, category: 'Wissen' },
  { q: 'In welchem Jahr fiel die Berliner Mauer?', options: ['1987', '1989', '1990', '1991'], answer: 1, category: 'Geschichte' },
  { q: 'Was ist 7 × 8?', options: ['54', '56', '58', '64'], answer: 1, category: 'Mathe' },
  { q: 'Welche Sprache wird in Brasilien gesprochen?', options: ['Spanisch', 'Portugiesisch', 'Französisch', 'Englisch'], answer: 1, category: 'Geografie' },
  { q: 'Wie viele Kontinente gibt es?', options: ['5', '6', '7', '8'], answer: 2, category: 'Geografie' },
  { q: 'Welcher Buchstabe kommt im deutschen Alphabet an letzter Stelle?', options: ['Y', 'Z', 'Ä', 'Ü'], answer: 1, category: 'Alltag' },
  { q: 'Was ist die kleinste Primzahl?', options: ['0', '1', '2', '3'], answer: 2, category: 'Mathe' },
];

const ACHIEVEMENTS = [
  { id: 'first_game', title: 'Erster Schritt', description: 'Das erste Spiel gespielt.', badge: '🎮' },
  { id: 'quiz_rookie', title: 'Quiz-Neuling', description: '5 Quizfragen beantwortet.', badge: '🧠' },
  { id: 'quiz_pro', title: 'Quiz-Profi', description: '10 Quizfragen richtig beantwortet.', badge: '🏆' },
  { id: 'rps_winner', title: 'Schere-Stein-Papier-Meister', description: 'Ein RPS-Duell gewonnen.', badge: '✂️' },
  { id: 'daily_streak', title: 'Dranbleiber', description: '3 tägliche Herausforderungen abgeschlossen.', badge: '📅' },
  { id: 'dice_master', title: 'Glückspilz', description: 'Einen Würfelwurf mit 6 geworfen.', badge: '🎲' },
  { id: 'veteran', title: 'Veteran', description: '20 Spiele gespielt.', badge: '⭐' },
];

const RPS_CHOICES = ['schere', 'stein', 'papier'];
const RPS_ALIASES = { scissors: 'schere', rock: 'stein', paper: 'papier', s: 'schere', r: 'stein', p: 'papier' };

const DAILY_CHALLENGES = [
  { id: 'quiz_3', title: 'Beantworte 3 Quizfragen', xp: 30 },
  { id: 'rps_2', title: 'Spiele 2 Runden Schere-Stein-Papier', xp: 20 },
  { id: 'dice_3', title: 'Wirf 3-mal den Würfel', xp: 15 },
];

function todayKey(now = Date.now()) {
  const date = new Date(now);
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}-${String(date.getUTCDate()).padStart(2, '0')}`;
}

function seasonKey(now = Date.now()) {
  const date = new Date(now);
  return `${date.getUTCFullYear()}-S${Math.floor(date.getUTCMonth() / 3) + 1}`;
}

function makeId(prefix = 'game') {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

/**
 * @param {object} options
 * @param {object} options.config
 * @param {object} options.logger
 * @param {object} options.store
 */
function createGameCenter(options) {
  const { config, logger, store } = options;

  /** Laufende Quiz-Sitzungen (flüchtig): chatId → session */
  const sessions = new Map();

  function loadState() {
    const raw = store.getMeta('gamecenter', null);
    const base = {
      players: {},
      season: { id: seasonKey(), startedAt: Date.now() },
      daily: { date: todayKey(), progress: {} },
      history: [],
    };
    if (!raw || typeof raw !== 'object') return base;

    return {
      players: raw.players && typeof raw.players === 'object' ? raw.players : {},
      season: raw.season && typeof raw.season === 'object' ? raw.season : base.season,
      daily: raw.daily && typeof raw.daily === 'object' ? raw.daily : base.daily,
      history: Array.isArray(raw.history) ? raw.history : [],
    };
  }

  function saveState(state) {
    store.setMeta('gamecenter', {
      players: state.players,
      season: state.season,
      daily: state.daily,
      history: state.history.slice(-200),
      updatedAt: Date.now(),
    });
  }

  function ensureSeason(state) {
    const current = seasonKey();
    if (!state.season || state.season.id !== current) {
      state.season = { id: current, startedAt: Date.now() };
      // Saison-XP zurücksetzen, Gesamt-XP bleibt erhalten
      for (const player of Object.values(state.players)) {
        player.seasonXp = 0;
      }
    }
  }

  function ensurePlayer(state, userId) {
    if (!state.players[userId]) {
      state.players[userId] = {
        userId,
        xp: 0,
        seasonXp: 0,
        games: 0,
        wins: 0,
        losses: 0,
        quizTotal: 0,
        quizCorrect: 0,
        rpsWins: 0,
        diceRolls: 0,
        dailyCompleted: 0,
        lastDaily: null,
        achievements: [],
        badges: [],
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };
    }
    return state.players[userId];
  }

  function awardAchievements(player) {
    const unlocked = [];
    const has = (id) => player.achievements.includes(id);

    const rules = {
      first_game: player.games >= 1,
      quiz_rookie: player.quizTotal >= 5,
      quiz_pro: player.quizCorrect >= 10,
      rps_winner: player.rpsWins >= 1,
      daily_streak: player.dailyCompleted >= 3,
      dice_master: player.diceRolls >= 1 && player.bestDice === 6,
      veteran: player.games >= 20,
    };

    for (const achievement of ACHIEVEMENTS) {
      if (!has(achievement.id) && rules[achievement.id]) {
        player.achievements.push(achievement.id);
        if (!player.badges.includes(achievement.badge)) player.badges.push(achievement.badge);
        unlocked.push(achievement);
      }
    }
    return unlocked;
  }

  function addXp(state, player, amount) {
    ensureSeason(state);
    player.xp = (player.xp || 0) + amount;
    player.seasonXp = (player.seasonXp || 0) + amount;
    player.updatedAt = Date.now();
  }

  /* ------------------------------------------------------------------ */
  /*  Quiz / Trivia                                                      */
  /* ------------------------------------------------------------------ */

  function pickQuestion(excludeIndex = -1) {
    let index = Math.floor(Math.random() * QUESTIONS.length);
    if (QUESTIONS.length > 1 && index === excludeIndex) {
      index = (index + 1) % QUESTIONS.length;
    }
    return { index, question: QUESTIONS[index] };
  }

  /**
   * Startet eine Quizfrage in einem Chat.
   *
   * @param {{chatId: string, userId: string, mode?: string}} params
   */
  function startQuiz({ chatId, userId, mode = 'quiz' }) {
    const existing = sessions.get(chatId);
    if (existing && existing.expiresAt > Date.now() && !existing.answered) {
      return { ok: false, error: 'Es läuft bereits eine offene Frage in diesem Chat.', session: existing };
    }

    const { index, question } = pickQuestion();
    const session = {
      id: makeId('quiz'),
      chatId,
      userId,
      mode,
      questionIndex: index,
      question,
      answered: false,
      createdAt: Date.now(),
      expiresAt: Date.now() + 2 * 60 * 1000,
    };

    sessions.set(chatId, session);
    return { ok: true, session };
  }

  /**
   * Beantwortet die offene Quizfrage.
   *
   * @param {{chatId: string, userId: string, answerIndex: number}} params
   */
  function answerQuiz({ chatId, userId, answerIndex }) {
    const session = sessions.get(chatId);
    if (!session || session.answered || session.expiresAt < Date.now()) {
      sessions.delete(chatId);
      return { ok: false, error: 'Keine offene Frage. Starte eine neue mit dem Quiz-Befehl.' };
    }

    const index = Number(answerIndex);
    if (!Number.isInteger(index) || index < 0 || index >= session.question.options.length) {
      return { ok: false, error: 'Ungültige Antwortnummer.' };
    }

    session.answered = true;
    const correct = index === session.question.answer;

    const state = loadState();
    ensureSeason(state);
    const player = ensurePlayer(state, userId);
    player.games += 1;
    player.quizTotal += 1;
    if (correct) {
      player.quizCorrect += 1;
      player.wins += 1;
      addXp(state, player, 10);
    } else {
      player.losses += 1;
      addXp(state, player, 2);
    }
    const unlocked = awardAchievements(player);
    state.history.push({ type: 'quiz', userId, chatId, correct, at: Date.now() });
    saveState(state);
    sessions.delete(chatId);

    return {
      ok: true,
      correct,
      correctIndex: session.question.answer,
      correctAnswer: session.question.options[session.question.answer],
      xp: correct ? 10 : 2,
      unlocked,
      player: { ...player },
    };
  }

  /* ------------------------------------------------------------------ */
  /*  Schere-Stein-Papier                                                */
  /* ------------------------------------------------------------------ */

  function playRps(userId, choiceInput) {
    const choice = RPS_ALIASES[String(choiceInput || '').toLowerCase()] || String(choiceInput || '').toLowerCase();
    if (!RPS_CHOICES.includes(choice)) {
      return { ok: false, error: `Ungültige Wahl. Erlaubt: ${RPS_CHOICES.join(', ')}` };
    }

    const botChoice = RPS_CHOICES[Math.floor(Math.random() * RPS_CHOICES.length)];
    let result = 'draw';
    if (choice !== botChoice) {
      const wins = { schere: 'papier', stein: 'schere', papier: 'stein' };
      result = wins[choice] === botChoice ? 'win' : 'lose';
    }

    const state = loadState();
    ensureSeason(state);
    const player = ensurePlayer(state, userId);
    player.games += 1;
    let xp = 2;
    if (result === 'win') {
      player.wins += 1;
      player.rpsWins += 1;
      xp = 10;
    } else if (result === 'lose') {
      player.losses += 1;
    }
    addXp(state, player, xp);
    const unlocked = awardAchievements(player);
    state.history.push({ type: 'rps', userId, result, at: Date.now() });
    saveState(state);

    return { ok: true, choice, botChoice, result, xp, unlocked, player: { ...player } };
  }

  /* ------------------------------------------------------------------ */
  /*  Würfel                                                             */
  /* ------------------------------------------------------------------ */

  function rollDice(userId, sides = 6) {
    const max = Math.min(100, Math.max(2, Number(sides) || 6));
    const value = Math.floor(Math.random() * max) + 1;

    const state = loadState();
    ensureSeason(state);
    const player = ensurePlayer(state, userId);
    player.games += 1;
    player.diceRolls += 1;
    if (value > (player.bestDice || 0)) player.bestDice = value;
    addXp(state, player, 3);
    const unlocked = awardAchievements(player);
    state.history.push({ type: 'dice', userId, value, sides: max, at: Date.now() });
    saveState(state);

    return { ok: true, value, sides: max, xp: 3, unlocked, player: { ...player } };
  }

  /* ------------------------------------------------------------------ */
  /*  Tägliche Herausforderung                                           */
  /* ------------------------------------------------------------------ */

  function getDailyChallenge(userId) {
    const today = todayKey();
    const challenge = DAILY_CHALLENGES[Math.abs(hashString(today)) % DAILY_CHALLENGES.length];
    const state = loadState();
    const done = Boolean(state.daily?.date === today && state.daily?.progress?.[userId]);
    return { ...challenge, date: today, completed: done };
  }

  function completeDaily(userId) {
    const today = todayKey();
    const state = loadState();
    if (state.daily.date !== today) {
      state.daily = { date: today, progress: {} };
    }
    if (state.daily.progress[userId]) {
      return { ok: false, error: 'Die tägliche Herausforderung wurde heute bereits abgeschlossen.' };
    }

    const challenge = getDailyChallenge(userId);
    ensureSeason(state);
    const player = ensurePlayer(state, userId);
    player.dailyCompleted = (player.dailyCompleted || 0) + 1;
    player.lastDaily = today;
    addXp(state, player, challenge.xp);
    state.daily.progress[userId] = true;
    const unlocked = awardAchievements(player);
    state.history.push({ type: 'daily', userId, at: Date.now() });
    saveState(state);

    return { ok: true, challenge, xp: challenge.xp, unlocked, player: { ...player } };
  }

  function hashString(value) {
    let hash = 0;
    for (let i = 0; i < value.length; i += 1) {
      hash = (hash << 5) - hash + value.charCodeAt(i);
      hash |= 0;
    }
    return hash;
  }

  /* ------------------------------------------------------------------ */
  /*  Zufallsereignis                                                    */
  /* ------------------------------------------------------------------ */

  function randomEvent() {
    const events = [
      { id: 'bonus', title: 'Glücksmoment!', description: 'Alle Spieler erhalten heute doppelte Quiz-XP.', icon: '✨' },
      { id: 'mystery', title: 'Mysteriöse Frage', description: 'Eine Bonusfrage erscheint im Quiz.', icon: '🔮' },
      { id: 'calm', title: 'Ruhiger Tag', description: 'Heute zählt vor allem Fairplay.', icon: '🌙' },
    ];
    return events[Math.floor(Math.random() * events.length)];
  }

  /* ------------------------------------------------------------------ */
  /*  Profile, Erfolge, Saison                                           */
  /* ------------------------------------------------------------------ */

  function getProfile(userId) {
    const state = loadState();
    ensureSeason(state);
    const player = ensurePlayer(state, userId);
    return { ...player };
  }

  function getAchievements(userId) {
    const player = getProfile(userId);
    return ACHIEVEMENTS.map((achievement) => ({
      ...achievement,
      unlocked: player.achievements.includes(achievement.id),
    }));
  }

  function getBadges(userId) {
    const player = getProfile(userId);
    return ACHIEVEMENTS.filter((achievement) => player.achievements.includes(achievement.id)).map(
      (achievement) => ({ id: achievement.id, title: achievement.title, badge: achievement.badge }),
    );
  }

  function getSeason() {
    const state = loadState();
    ensureSeason(state);
    return { ...state.season, current: seasonKey() };
  }

  function getLeaderboard(limit = 10) {
    const state = loadState();
    ensureSeason(state);
    return Object.values(state.players)
      .sort((a, b) => (b.seasonXp || 0) - (a.seasonXp || 0) || (b.xp || 0) - (a.xp || 0))
      .slice(0, limit)
      .map((player) => ({
        userId: player.userId,
        xp: player.xp || 0,
        seasonXp: player.seasonXp || 0,
        games: player.games || 0,
        wins: player.wins || 0,
        badges: player.badges || [],
      }));
  }

  function getSession(chatId) {
    const session = sessions.get(chatId);
    if (session && session.expiresAt < Date.now()) {
      sessions.delete(chatId);
      return null;
    }
    return session || null;
  }

  function cleanup() {
    const now = Date.now();
    for (const [chatId, session] of sessions) {
      if (session.expiresAt < now) sessions.delete(chatId);
    }
  }

  return {
    startQuiz,
    answerQuiz,
    playRps,
    rollDice,
    getDailyChallenge,
    completeDaily,
    randomEvent,
    getProfile,
    getAchievements,
    getBadges,
    getSeason,
    getLeaderboard,
    getSession,
    cleanup,
    QUESTIONS,
    ACHIEVEMENTS,
    RPS_CHOICES,
    DAILY_CHALLENGES,
  };
}

module.exports = {
  createGameCenter,
  QUESTIONS,
  ACHIEVEMENTS,
  RPS_CHOICES,
  DAILY_CHALLENGES,
  todayKey,
  seasonKey,
};
