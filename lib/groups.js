'use strict';

/**
 * ============================================================================
 *  SyrakBot 5.0 – Gruppenverwaltung
 * ============================================================================
 *
 *  Enthält alle gruppenbezogenen Funktionen:
 *
 *    - anpassbare Gruppenprofile (Titel, Beschreibung, Regeln)
 *    - Aktivitätsübersichten und Ranglisten
 *    - Gruppen-Challenges und Wettbewerbe
 *    - Abstimmungssystem mit Auswertung
 *    - transparente Moderationsprotokolle (Modlog)
 *    - Spam-/Flood-Erkennung (nur bei aktivierter Regel, nie heimlich)
 *
 *  Alle Daten liegen im Store und sind pro Chat getrennt.
 */

const MAX_ACTIVITY_USERS = 500;
const MAX_MODLOG = 200;
const MAX_POLLS = 100;
const MAX_CHALLENGES = 50;

function makeId(prefix = 'grp') {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

function nowIso() {
  return new Date().toISOString();
}

/**
 * @param {object} options
 * @param {object} options.config
 * @param {object} options.logger
 * @param {object} options.store
 * @param {object} [options.leveling]
 */
function createGroupService(options) {
  const { config, logger, store, leveling = null } = options;

  /** In-Memory-Fenster für Spam-Erkennung: key → timestamps[] */
  const spamWindows = new Map();

  /* ------------------------------------------------------------------ */
  /*  Gruppenprofil                                                      */
  /* ------------------------------------------------------------------ */

  function getProfile(chatId) {
    const chat = store.getChat(chatId);
    const profile = chat.groupProfile && typeof chat.groupProfile === 'object' ? chat.groupProfile : {};
    return {
      title: profile.title || '',
      description: profile.description || '',
      rules: Array.isArray(profile.rules) ? profile.rules : [],
      welcomeText: profile.welcomeText || '',
      moderation: {
        antispam: profile.moderation?.antispam === true,
        floodLimit: Number(profile.moderation?.floodLimit) || 5,
        floodWindowMs: Number(profile.moderation?.floodWindowMs) || 10000,
        deleteSpam: profile.moderation?.deleteSpam === true,
      },
      updatedAt: profile.updatedAt || null,
    };
  }

  function setProfile(chatId, patch = {}) {
    const current = getProfile(chatId);
    const next = {
      ...current,
      ...(patch.title !== undefined ? { title: String(patch.title).slice(0, 120) } : {}),
      ...(patch.description !== undefined ? { description: String(patch.description).slice(0, 500) } : {}),
      ...(patch.welcomeText !== undefined ? { welcomeText: String(patch.welcomeText).slice(0, 500) } : {}),
      ...(patch.rules !== undefined
        ? { rules: Array.isArray(patch.rules) ? patch.rules.map((r) => String(r).slice(0, 300)).slice(0, 30) : [] }
        : {}),
      ...(patch.moderation !== undefined
        ? {
            moderation: {
              ...current.moderation,
              ...(patch.moderation.antispam !== undefined ? { antispam: Boolean(patch.moderation.antispam) } : {}),
              ...(patch.moderation.floodLimit !== undefined
                ? { floodLimit: Math.min(50, Math.max(2, Number(patch.moderation.floodLimit) || 5)) }
                : {}),
              ...(patch.moderation.floodWindowMs !== undefined
                ? { floodWindowMs: Math.min(120000, Math.max(1000, Number(patch.moderation.floodWindowMs) || 10000)) }
                : {}),
              ...(patch.moderation.deleteSpam !== undefined
                ? { deleteSpam: Boolean(patch.moderation.deleteSpam) }
                : {}),
            },
          }
        : {}),
      updatedAt: Date.now(),
    };

    store.updateChat(chatId, { groupProfile: next });
    return next;
  }

  /* ------------------------------------------------------------------ */
  /*  Aktivität                                                          */
  /* ------------------------------------------------------------------ */

  /**
   * Zählt eine Gruppenaktivität (nur Metadaten, keine Nachrichteninhalte).
   *
   * @param {string} chatId
   * @param {string} userId
   * @param {{command?: boolean, name?: string}} [opts]
   */
  function recordActivity(chatId, userId, opts = {}) {
    if (!chatId || !chatId.endsWith('@g.us')) return;
    const chat = store.getChat(chatId);
    const activity = chat.activity && typeof chat.activity === 'object' ? chat.activity : { total: 0, commands: 0, users: {} };
    const users = activity.users && typeof activity.users === 'object' ? activity.users : {};

    activity.total = (Number(activity.total) || 0) + 1;
    if (opts.command) activity.commands = (Number(activity.commands) || 0) + 1;

    if (userId) {
      const entry = users[userId] && typeof users[userId] === 'object' ? users[userId] : { messages: 0, commands: 0 };
      entry.messages = (Number(entry.messages) || 0) + 1;
      if (opts.command) entry.commands = (Number(entry.commands) || 0) + 1;
      entry.lastSeen = Date.now();
      if (opts.name) entry.name = String(opts.name).slice(0, 40);
      users[userId] = entry;

      const keys = Object.keys(users);
      if (keys.length > MAX_ACTIVITY_USERS) {
        keys
          .sort((a, b) => (users[a].lastSeen || 0) - (users[b].lastSeen || 0))
          .slice(0, keys.length - MAX_ACTIVITY_USERS)
          .forEach((key) => delete users[key]);
      }
    }

    activity.updatedAt = Date.now();
    store.updateChat(chatId, { activity: { ...activity, users } });
  }

  /**
   * Zählt einen ausgeführten Befehl (ohne die Nachricht doppelt zu zählen).
   *
   * @param {string} chatId
   * @param {string} userId
   * @param {string} [name]
   */
  function recordCommand(chatId, userId, name = '') {
    if (!chatId || !chatId.endsWith('@g.us')) return;
    const chat = store.getChat(chatId);
    const activity = chat.activity && typeof chat.activity === 'object' ? chat.activity : { total: 0, commands: 0, users: {} };
    const users = activity.users && typeof activity.users === 'object' ? activity.users : {};

    activity.commands = (Number(activity.commands) || 0) + 1;

    if (userId) {
      const entry = users[userId] && typeof users[userId] === 'object' ? users[userId] : { messages: 0, commands: 0 };
      entry.commands = (Number(entry.commands) || 0) + 1;
      entry.lastSeen = Date.now();
      if (name) entry.name = String(name).slice(0, 40);
      users[userId] = entry;
    }

    activity.updatedAt = Date.now();
    store.updateChat(chatId, { activity: { ...activity, users } });
  }

  function getStats(chatId) {
    const chat = store.getChat(chatId);
    const activity = chat.activity && typeof chat.activity === 'object' ? chat.activity : { total: 0, commands: 0, users: {} };
    const users = activity.users || {};
    const topUsers = Object.entries(users)
      .map(([userId, entry]) => ({ userId, ...entry }))
      .sort((a, b) => (b.messages || 0) - (a.messages || 0))
      .slice(0, 10);

    const profile = getProfile(chatId);
    const modlog = getModLog(chatId, 1000);

    return {
      chatId,
      totalMessages: Number(activity.total) || 0,
      totalCommands: Number(activity.commands) || 0,
      activeUsers: Object.keys(users).length,
      topUsers,
      profile,
      moderation: {
        entries: modlog.length,
        warnings: modlog.filter((entry) => entry.action === 'warn').length,
        deletes: modlog.filter((entry) => entry.action === 'delete').length,
      },
      updatedAt: activity.updatedAt || null,
    };
  }

  function getLeaderboard(chatId, limit = 10) {
    if (leveling && typeof leveling.getLeaderboard === 'function') {
      return leveling.getLeaderboard(chatId, limit).map((entry) => ({
        userId: entry.userId,
        name: entry.name || entry.userId.split('@')[0],
        xp: entry.xp || 0,
        level: entry.level || 1,
        messages: entry.messages || 0,
      }));
    }

    const stats = getStats(chatId);
    return stats.topUsers.slice(0, limit).map((entry) => ({
      userId: entry.userId,
      name: entry.name || entry.userId.split('@')[0],
      xp: 0,
      level: 1,
      messages: entry.messages || 0,
    }));
  }

  /* ------------------------------------------------------------------ */
  /*  Challenges & Wettbewerbe                                           */
  /* ------------------------------------------------------------------ */

  function loadCollection(key) {
    const raw = store.getMeta(key, null);
    if (!raw || typeof raw !== 'object') return { byChat: {} };
    if (!raw.byChat || typeof raw.byChat !== 'object') raw.byChat = {};
    return raw;
  }

  function saveCollection(key, data) {
    store.setMeta(key, data);
  }

  /**
   * Legt eine Gruppen-Challenge an.
   *
   * @param {string} chatId
   * @param {{title: string, goal: number, unit?: string, endsAt?: number, createdBy?: string}} input
   */
  function createChallenge(chatId, input = {}) {
    const title = String(input.title || '').trim();
    if (!title) return { ok: false, error: 'Titel fehlt.' };

    const goal = Math.max(1, Number(input.goal) || 1);
    const data = loadCollection('groupChallenges');
    const bucket = data.byChat[chatId] || { active: [], history: [] };
    if (bucket.active.length >= 5) return { ok: false, error: 'Maximal 5 aktive Challenges pro Gruppe.' };

    const challenge = {
      id: makeId('chal'),
      chatId,
      title: title.slice(0, 120),
      goal,
      unit: String(input.unit || 'Beiträge').slice(0, 30),
      progress: 0,
      participants: {},
      endsAt: Number(input.endsAt) || Date.now() + 7 * 24 * 60 * 60 * 1000,
      createdBy: input.createdBy || null,
      createdAt: Date.now(),
      status: 'active',
    };

    bucket.active.push(challenge);
    bucket.active = bucket.active.slice(-MAX_CHALLENGES);
    data.byChat[chatId] = bucket;
    saveCollection('groupChallenges', data);
    return { ok: true, challenge };
  }

  function listChallenges(chatId) {
    const data = loadCollection('groupChallenges');
    const bucket = data.byChat[chatId] || { active: [], history: [] };
    return { active: bucket.active || [], history: bucket.history || [] };
  }

  function joinChallenge(chatId, challengeId, userId) {
    const data = loadCollection('groupChallenges');
    const bucket = data.byChat[chatId];
    if (!bucket) return { ok: false, error: 'Keine Challenge gefunden.' };
    const challenge = (bucket.active || []).find((entry) => entry.id === challengeId);
    if (!challenge) return { ok: false, error: 'Challenge nicht gefunden.' };
    challenge.participants[userId] = challenge.participants[userId] || { joinedAt: Date.now(), contributions: 0 };
    saveCollection('groupChallenges', data);
    return { ok: true, challenge };
  }

  function contributeChallenge(chatId, userId, amount = 1) {
    const data = loadCollection('groupChallenges');
    const bucket = data.byChat[chatId];
    if (!bucket) return null;
    const challenge = (bucket.active || []).find((entry) => entry.status === 'active');
    if (!challenge) return null;

    challenge.progress = (challenge.progress || 0) + amount;
    challenge.participants[userId] = challenge.participants[userId] || { joinedAt: Date.now(), contributions: 0 };
    challenge.participants[userId].contributions += amount;

    if (challenge.progress >= challenge.goal) {
      challenge.status = 'completed';
      challenge.completedAt = Date.now();
      bucket.history = [...(bucket.history || []), challenge].slice(-MAX_CHALLENGES);
      bucket.active = bucket.active.filter((entry) => entry.id !== challenge.id);
    }

    data.byChat[chatId] = bucket;
    saveCollection('groupChallenges', data);
    return challenge;
  }

  /**
   * Beendet eine Challenge vorzeitig und verschiebt sie in die Historie.
   *
   * @param {string} chatId
   * @param {string} challengeId
   * @returns {{ok: boolean, challenge?: object, error?: string}}
   */
  function endChallenge(chatId, challengeId) {
    const data = loadCollection('groupChallenges');
    const bucket = data.byChat[chatId];
    if (!bucket) return { ok: false, error: 'Keine Challenge gefunden.' };
    const challenge = (bucket.active || []).find((entry) => entry.id === challengeId);
    if (!challenge) return { ok: false, error: 'Challenge nicht gefunden.' };

    challenge.status = 'ended';
    challenge.endedAt = Date.now();
    bucket.history = [...(bucket.history || []), challenge].slice(-MAX_CHALLENGES);
    bucket.active = bucket.active.filter((entry) => entry.id !== challengeId);
    data.byChat[chatId] = bucket;
    saveCollection('groupChallenges', data);
    return { ok: true, challenge };
  }

  function createCompetition(chatId, input = {}) {
    const title = String(input.title || '').trim();
    if (!title) return { ok: false, error: 'Titel fehlt.' };

    const data = loadCollection('groupCompetitions');
    const bucket = data.byChat[chatId] || { active: [], history: [] };
    if (bucket.active.length >= 3) return { ok: false, error: 'Maximal 3 aktive Wettbewerbe pro Gruppe.' };

    const competition = {
      id: makeId('comp'),
      chatId,
      title: title.slice(0, 120),
      description: String(input.description || '').slice(0, 300),
      participants: {},
      endsAt: Number(input.endsAt) || Date.now() + 7 * 24 * 60 * 60 * 1000,
      createdBy: input.createdBy || null,
      createdAt: Date.now(),
      status: 'active',
    };

    bucket.active.push(competition);
    data.byChat[chatId] = bucket;
    saveCollection('groupCompetitions', data);
    return { ok: true, competition };
  }

  function listCompetitions(chatId) {
    const data = loadCollection('groupCompetitions');
    const bucket = data.byChat[chatId] || { active: [], history: [] };
    return { active: bucket.active || [], history: bucket.history || [] };
  }

  function scoreCompetition(chatId, competitionId, userId, points = 1) {
    const data = loadCollection('groupCompetitions');
    const bucket = data.byChat[chatId];
    if (!bucket) return { ok: false, error: 'Kein Wettbewerb gefunden.' };
    const competition = (bucket.active || []).find((entry) => entry.id === competitionId);
    if (!competition) return { ok: false, error: 'Wettbewerb nicht gefunden.' };
    competition.participants[userId] = (competition.participants[userId] || 0) + points;
    saveCollection('groupCompetitions', data);
    return { ok: true, competition };
  }

  function endCompetition(chatId, competitionId) {
    const data = loadCollection('groupCompetitions');
    const bucket = data.byChat[chatId];
    if (!bucket) return { ok: false, error: 'Kein Wettbewerb gefunden.' };
    const competition = (bucket.active || []).find((entry) => entry.id === competitionId);
    if (!competition) return { ok: false, error: 'Wettbewerb nicht gefunden.' };
    competition.status = 'ended';
    competition.endedAt = Date.now();
    bucket.history = [...(bucket.history || []), competition].slice(-MAX_CHALLENGES);
    bucket.active = bucket.active.filter((entry) => entry.id !== competitionId);
    data.byChat[chatId] = bucket;
    saveCollection('groupCompetitions', data);
    return { ok: true, competition };
  }

  /* ------------------------------------------------------------------ */
  /*  Abstimmungen / Umfragen                                            */
  /* ------------------------------------------------------------------ */

  function loadPolls() {
    const raw = store.getMeta('polls', null);
    if (!raw || typeof raw !== 'object') return { byChat: {} };
    if (!raw.byChat || typeof raw.byChat !== 'object') raw.byChat = {};
    return raw;
  }

  function createPoll(chatId, input = {}) {
    const question = String(input.question || '').trim();
    const options = Array.isArray(input.options)
      ? input.options.map((option) => String(option).trim()).filter(Boolean)
      : [];

    if (!question) return { ok: false, error: 'Frage fehlt.' };
    if (options.length < 2) return { ok: false, error: 'Mindestens 2 Optionen nötig.' };
    if (options.length > 10) return { ok: false, error: 'Maximal 10 Optionen.' };

    const data = loadPolls();
    const bucket = data.byChat[chatId] || [];
    if (bucket.length >= MAX_POLLS) return { ok: false, error: 'Maximal 100 Umfragen pro Gruppe.' };

    const poll = {
      id: makeId('poll'),
      chatId,
      question: question.slice(0, 300),
      options: options.map((label) => ({ label: label.slice(0, 120), votes: [] })),
      multiple: input.multiple === true,
      anonymous: input.anonymous === true,
      createdBy: input.createdBy || null,
      createdAt: Date.now(),
      closed: false,
      closedAt: null,
    };

    bucket.push(poll);
    data.byChat[chatId] = bucket;
    store.setMeta('polls', data);
    return { ok: true, poll };
  }

  function getPoll(chatId, pollId) {
    const data = loadPolls();
    const bucket = data.byChat[chatId] || [];
    return bucket.find((poll) => poll.id === pollId) || null;
  }

  function listPolls(chatId) {
    const data = loadPolls();
    return (data.byChat[chatId] || []).slice().reverse();
  }

  function votePoll(chatId, pollId, userId, optionIndex) {
    const data = loadPolls();
    const bucket = data.byChat[chatId] || [];
    const poll = bucket.find((entry) => entry.id === pollId);
    if (!poll) return { ok: false, error: 'Umfrage nicht gefunden.' };
    if (poll.closed) return { ok: false, error: 'Umfrage ist bereits beendet.' };

    const index = Number(optionIndex);
    if (!Number.isInteger(index) || index < 0 || index >= poll.options.length) {
      return { ok: false, error: 'Ungültige Option.' };
    }

    if (!poll.multiple) {
      for (const option of poll.options) {
        option.votes = option.votes.filter((vote) => vote !== userId);
      }
    }

    const option = poll.options[index];
    if (option.votes.includes(userId)) {
      option.votes = option.votes.filter((vote) => vote !== userId);
      store.setMeta('polls', data);
      return { ok: true, poll, action: 'removed' };
    }

    option.votes.push(userId);
    store.setMeta('polls', data);
    return { ok: true, poll, action: 'added' };
  }

  function closePoll(chatId, pollId) {
    const data = loadPolls();
    const bucket = data.byChat[chatId] || [];
    const poll = bucket.find((entry) => entry.id === pollId);
    if (!poll) return { ok: false, error: 'Umfrage nicht gefunden.' };
    poll.closed = true;
    poll.closedAt = Date.now();
    store.setMeta('polls', data);
    return { ok: true, poll };
  }

  function getPollResults(poll) {
    const results = poll.options.map((option, index) => ({
      index,
      label: option.label,
      votes: option.votes.length,
    }));
    const total = results.reduce((sum, entry) => sum + entry.votes, 0);
    const sorted = [...results].sort((a, b) => b.votes - a.votes);
    return { results, total, winner: sorted[0] && sorted[0].votes > 0 ? sorted[0] : null };
  }

  /* ------------------------------------------------------------------ */
  /*  Moderationsprotokoll                                               */
  /* ------------------------------------------------------------------ */

  function addModLog(chatId, entry = {}) {
    const chat = store.getChat(chatId);
    const log = Array.isArray(chat.modlog) ? chat.modlog : [];
    const record = {
      id: makeId('mod'),
      action: String(entry.action || 'note').slice(0, 40),
      target: entry.target || null,
      by: entry.by || null,
      reason: String(entry.reason || '').slice(0, 300),
      at: Date.now(),
    };
    log.push(record);
    store.updateChat(chatId, { modlog: log.slice(-MAX_MODLOG) });
    return record;
  }

  function getModLog(chatId, limit = 50) {
    const chat = store.getChat(chatId);
    const log = Array.isArray(chat.modlog) ? chat.modlog : [];
    return log.slice(-limit).reverse();
  }

  function getModStats(chatId) {
    const log = getModLog(chatId, MAX_MODLOG);
    const byAction = {};
    for (const entry of log) {
      byAction[entry.action] = (byAction[entry.action] || 0) + 1;
    }
    return { total: log.length, byAction };
  }

  /* ------------------------------------------------------------------ */
  /*  Spam-/Flood-Erkennung                                              */
  /* ------------------------------------------------------------------ */

  /**
   * Prüft eine Nachricht auf Spam/Flood. Nur aktiv, wenn die Gruppe die
   * Regel ausdrücklich aktiviert hat. Keine heimliche Überwachung.
   *
   * @param {{chatId: string, userId: string, text?: string}} params
   * @returns {{spam: boolean, reason?: string, count?: number}}
   */
  function checkSpam({ chatId, userId, text = '' }) {
    const profile = getProfile(chatId);
    if (!profile.moderation.antispam) return { spam: false };

    const key = `${chatId}|${userId}`;
    const now = Date.now();
    const windowMs = profile.moderation.floodWindowMs;
    const limit = profile.moderation.floodLimit;

    const timestamps = (spamWindows.get(key) || []).filter((at) => now - at <= windowMs);
    timestamps.push(now);
    spamWindows.set(key, timestamps);

    if (spamWindows.size > 5000) {
      for (const [entryKey, list] of spamWindows) {
        if (!list.length || now - list[list.length - 1] > windowMs) spamWindows.delete(entryKey);
      }
    }

    if (timestamps.length > limit) {
      return { spam: true, reason: 'flood', count: timestamps.length };
    }

    const value = String(text || '');
    if (value.length > 20 && /(.)\1{9,}/.test(value)) {
      return { spam: true, reason: 'repetition', count: timestamps.length };
    }

    return { spam: false, count: timestamps.length };
  }

  function resetSpam() {
    spamWindows.clear();
  }

  return {
    getProfile,
    setProfile,
    recordActivity,
    recordCommand,
    getStats,
    getLeaderboard,
    createChallenge,
    listChallenges,
    joinChallenge,
    contributeChallenge,
    endChallenge,
    createCompetition,
    listCompetitions,
    scoreCompetition,
    endCompetition,
    createPoll,
    getPoll,
    listPolls,
    votePoll,
    closePoll,
    getPollResults,
    addModLog,
    getModLog,
    getModStats,
    checkSpam,
    resetSpam,
  };
}

module.exports = { createGroupService };
