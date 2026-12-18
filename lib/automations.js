'use strict';

/**
 * ============================================================================
 *  SyrakBot 5.0 – Automatisierungs-Engine
 * ============================================================================
 *
 *  Verwaltet eigenständig konfigurierte Aufgaben pro Chat:
 *
 *    - announcement : geplante Gruppenankündigungen
 *    - reminder     : wiederkehrende Erinnerungen
 *    - report       : automatische Gruppen-/Tagesberichte
 *    - keyword      : ereignisbasierte Regeln (Schlüsselwort → Antwort)
 *    - event        : ereignisbasierte Regeln (member_join / member_leave)
 *    - welcome / goodbye : Verweis auf die bestehenden Begrüßungssysteme
 *
 *  Jede Aufgabe ist einzeln ein-/ausschaltbar, besitzt einen Zeitplan und
 *  eine eigene Historie. Die Daten liegen im Store (überlebt Neustarts).
 *
 *  Zeitpläne:
 *    { kind: 'once',     at: <timestamp ms> }
 *    { kind: 'interval', everyMs: <ms> }
 *    { kind: 'daily',    time: 'HH:MM' }
 *    { kind: 'weekly',   time: 'HH:MM', days: [0..6] }  (0 = Sonntag)
 *
 *  Alles ist ohne KI nutzbar.
 */

const MAX_TASKS = 200;
const MAX_HISTORY = 100;
const TICK_MS = 30 * 1000;

const TASK_TYPES = ['announcement', 'reminder', 'report', 'keyword', 'event', 'welcome', 'goodbye'];
const EVENT_TYPES = ['member_join', 'member_leave', 'message'];

/** Erlaubte Platzhalter in Nachrichtentexten */
const PLACEHOLDERS = ['{group}', '{date}', '{time}', '{stats}', '{count}', '{bot}'];

/**
 * Erzeugt eine kurze, eindeutige ID.
 *
 * @param {string} prefix
 * @returns {string}
 */
function makeId(prefix = 'auto') {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

/**
 * Parst "HH:MM" in { hours, minutes }.
 *
 * @param {string} value
 * @returns {{hours: number, minutes: number}|null}
 */
function parseTime(value) {
  const match = /^(\d{1,2}):(\d{2})$/.exec(String(value || '').trim());
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) return null;
  return { hours, minutes };
}

/**
 * Parst eine Dauer wie "10m", "1h30m", "2d" in Millisekunden.
 *
 * @param {string} input
 * @returns {number|null}
 */
function parseDuration(input) {
  const units = { s: 1000, m: 60 * 1000, h: 60 * 60 * 1000, d: 24 * 60 * 60 * 1000 };
  const pattern = /(\d+)\s*(s|m|h|d)/gi;
  let total = 0;
  let matched = false;
  let match;
  while ((match = pattern.exec(String(input || ''))) !== null) {
    matched = true;
    total += Number(match[1]) * units[match[2].toLowerCase()];
  }
  return matched && total > 0 ? total : null;
}

/**
 * Nächster Ausführungszeitpunkt für einen Zeitplan.
 *
 * @param {object} schedule
 * @param {number} [from]
 * @returns {number|null}
 */
function computeNextRun(schedule, from = Date.now()) {
  if (!schedule || typeof schedule !== 'object') return null;

  if (schedule.kind === 'once') {
    const at = Number(schedule.at);
    if (!Number.isFinite(at)) return null;
    return at > from ? at : null;
  }

  if (schedule.kind === 'interval') {
    const everyMs = Number(schedule.everyMs);
    if (!Number.isFinite(everyMs) || everyMs < 1000) return null;
    return from + everyMs;
  }

  if (schedule.kind === 'daily' || schedule.kind === 'weekly') {
    const time = parseTime(schedule.time);
    if (!time) return null;

    const base = new Date(from);
    const candidate = new Date(from);
    candidate.setHours(time.hours, time.minutes, 0, 0);

    if (schedule.kind === 'daily') {
      if (candidate.getTime() <= from) candidate.setDate(candidate.getDate() + 1);
      return candidate.getTime();
    }

    const days = Array.isArray(schedule.days)
      ? schedule.days.map(Number).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6)
      : [];
    if (days.length === 0) return null;

    for (let offset = 0; offset < 8; offset += 1) {
      const probe = new Date(candidate.getTime());
      probe.setDate(base.getDate() + offset);
      probe.setHours(time.hours, time.minutes, 0, 0);
      if (days.includes(probe.getDay()) && probe.getTime() > from) return probe.getTime();
    }
    return null;
  }

  return null;
}

/**
 * Validiert und normalisiert einen Zeitplan aus Benutzereingaben.
 *
 * @param {object} schedule
 * @returns {{ok: boolean, schedule?: object, error?: string}}
 */
function normalizeSchedule(schedule) {
  if (!schedule || typeof schedule !== 'object') {
    return { ok: false, error: 'Zeitplan fehlt.' };
  }

  if (schedule.kind === 'once') {
    const at = Number(schedule.at);
    if (!Number.isFinite(at) || at <= Date.now()) {
      return { ok: false, error: 'Der Zeitpunkt muss in der Zukunft liegen.' };
    }
    return { ok: true, schedule: { kind: 'once', at } };
  }

  if (schedule.kind === 'interval') {
    const everyMs = Number(schedule.everyMs);
    if (!Number.isFinite(everyMs) || everyMs < 60 * 1000) {
      return { ok: false, error: 'Das Intervall muss mindestens 1 Minute betragen.' };
    }
    return { ok: true, schedule: { kind: 'interval', everyMs } };
  }

  if (schedule.kind === 'daily') {
    const time = parseTime(schedule.time);
    if (!time) return { ok: false, error: 'Ungültige Uhrzeit (erwartet HH:MM).' };
    return { ok: true, schedule: { kind: 'daily', time: schedule.time } };
  }

  if (schedule.kind === 'weekly') {
    const time = parseTime(schedule.time);
    if (!time) return { ok: false, error: 'Ungültige Uhrzeit (erwartet HH:MM).' };
    const days = Array.isArray(schedule.days)
      ? [...new Set(schedule.days.map(Number).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))]
      : [];
    if (days.length === 0) return { ok: false, error: 'Mindestens einen Wochentag angeben (0-6).' };
    return { ok: true, schedule: { kind: 'weekly', time: schedule.time, days } };
  }

  return { ok: false, error: 'Unbekannter Zeitplan-Typ.' };
}

/**
 * Ersetzt Platzhalter in einem Text.
 *
 * @param {string} text
 * @param {object} values
 * @returns {string}
 */
function renderTemplate(text, values = {}) {
  let result = String(text || '');
  for (const [key, value] of Object.entries(values)) {
    result = result.split(`{${key}}`).join(String(value == null ? '' : value));
  }
  return result;
}

/**
 * @param {object} options
 * @param {object} options.config
 * @param {object} options.logger
 * @param {object} options.store
 * @param {(chatId: string, text: string, options?: object) => Promise<*>} options.send
 * @param {() => object} [options.getStats]
 * @param {() => object[]} [options.getGroups]
 */
function createAutomationEngine(options) {
  const { config, logger, store, send, getStats = () => ({}), getGroups = () => [] } = options;

  let timer = null;
  let started = false;

  /* ------------------------------------------------------------------ */
  /*  Persistenz                                                         */
  /* ------------------------------------------------------------------ */

  function loadState() {
    const raw = store.getMeta('automations', null);
    if (!raw || typeof raw !== 'object') return { tasks: [], history: [] };
    return {
      tasks: Array.isArray(raw.tasks) ? raw.tasks : [],
      history: Array.isArray(raw.history) ? raw.history : [],
    };
  }

  function saveState(state) {
    store.setMeta('automations', {
      tasks: state.tasks.slice(-MAX_TASKS),
      history: state.history.slice(-MAX_HISTORY),
      updatedAt: Date.now(),
    });
  }

  /* ------------------------------------------------------------------ */
  /*  CRUD                                                               */
  /* ------------------------------------------------------------------ */

  /**
   * Legt eine Automatisierung an.
   *
   * @param {object} input
   * @returns {{ok: boolean, task?: object, error?: string}}
   */
  function create(input = {}) {
    const type = String(input.type || '').toLowerCase();
    if (!TASK_TYPES.includes(type)) {
      return { ok: false, error: `Unbekannter Automatisierungstyp. Erlaubt: ${TASK_TYPES.join(', ')}` };
    }

    const chatId = String(input.chatId || '').trim();
    if (!chatId) return { ok: false, error: 'Chat-ID fehlt.' };

    const state = loadState();
    if (state.tasks.length >= MAX_TASKS) {
      return { ok: false, error: `Maximal ${MAX_TASKS} Automatisierungen erlaubt.` };
    }

    const text = String(input.text || '').trim();
    const needsText = ['announcement', 'reminder', 'report', 'keyword', 'event', 'welcome', 'goodbye'].includes(type);
    if (needsText && !text && type !== 'report') {
      return { ok: false, error: 'Text fehlt.' };
    }

    let schedule = input.schedule || null;
    let nextRunAt = null;

    if (schedule) {
      const normalized = normalizeSchedule(schedule);
      if (!normalized.ok) return { ok: false, error: normalized.error };
      schedule = normalized.schedule;
      nextRunAt = computeNextRun(schedule);
    } else if (type === 'keyword' || type === 'event') {
      // Ereignisbasierte Aufgaben brauchen keinen Zeitplan.
      schedule = null;
    } else {
      return { ok: false, error: 'Zeitplan fehlt.' };
    }

    const task = {
      id: makeId(type),
      type,
      chatId,
      name: String(input.name || type).slice(0, 80),
      text,
      schedule,
      nextRunAt,
      enabled: input.enabled !== false,
      createdBy: input.createdBy || null,
      createdAt: Date.now(),
      updatedAt: Date.now(),
      lastRunAt: null,
      runCount: 0,
      // Ereignis-/Keyword-spezifisch
      event: type === 'event' ? String(input.event || 'member_join') : null,
      keyword: type === 'keyword' ? String(input.keyword || '').trim().toLowerCase() : null,
      // Report-spezifisch
      reportKind: type === 'report' ? String(input.reportKind || 'daily') : null,
    };

    if (task.type === 'event' && !EVENT_TYPES.includes(task.event)) {
      return { ok: false, error: `Unbekanntes Ereignis. Erlaubt: ${EVENT_TYPES.join(', ')}` };
    }
    if (task.type === 'keyword' && !task.keyword) {
      return { ok: false, error: 'Schlüsselwort fehlt.' };
    }

    state.tasks.push(task);
    saveState(state);

    if (logger) logger.info({ taskId: task.id, type: task.type }, 'Automatisierung angelegt');
    return { ok: true, task };
  }

  function list(chatId = null) {
    const state = loadState();
    const tasks = chatId ? state.tasks.filter((task) => task.chatId === chatId) : state.tasks;
    return tasks.map((task) => ({ ...task }));
  }

  function get(id) {
    return loadState().tasks.find((task) => task.id === id) || null;
  }

  function toggle(id, enabled) {
    const state = loadState();
    const task = state.tasks.find((entry) => entry.id === id);
    if (!task) return { ok: false, error: 'Automatisierung nicht gefunden.' };

    task.enabled = typeof enabled === 'boolean' ? enabled : !task.enabled;
    task.updatedAt = Date.now();

    if (task.enabled && task.schedule && !task.nextRunAt) {
      task.nextRunAt = computeNextRun(task.schedule);
    }

    saveState(state);
    return { ok: true, task: { ...task } };
  }

  function remove(id) {
    const state = loadState();
    const index = state.tasks.findIndex((task) => task.id === id);
    if (index === -1) return { ok: false, error: 'Automatisierung nicht gefunden.' };
    const [task] = state.tasks.splice(index, 1);
    saveState(state);
    return { ok: true, task };
  }

  function update(id, patch = {}) {
    const state = loadState();
    const task = state.tasks.find((entry) => entry.id === id);
    if (!task) return { ok: false, error: 'Automatisierung nicht gefunden.' };

    if (patch.name !== undefined) task.name = String(patch.name).slice(0, 80);
    if (patch.text !== undefined) task.text = String(patch.text);
    if (patch.enabled !== undefined) task.enabled = Boolean(patch.enabled);
    if (patch.schedule !== undefined) {
      const normalized = normalizeSchedule(patch.schedule);
      if (!normalized.ok) return { ok: false, error: normalized.error };
      task.schedule = normalized.schedule;
      task.nextRunAt = computeNextRun(normalized.schedule);
    }
    if (patch.keyword !== undefined) task.keyword = String(patch.keyword).trim().toLowerCase();
    task.updatedAt = Date.now();

    saveState(state);
    return { ok: true, task: { ...task } };
  }

  /* ------------------------------------------------------------------ */
  /*  Historie                                                           */
  /* ------------------------------------------------------------------ */

  function pushHistory(entry) {
    const state = loadState();
    state.history.push({ ...entry, at: Date.now() });
    saveState(state);
  }

  function getHistory(chatId = null, limit = 50) {
    const state = loadState();
    const history = chatId
      ? state.history.filter((entry) => entry.chatId === chatId)
      : state.history;
    return history.slice(-limit).reverse();
  }

  /* ------------------------------------------------------------------ */
  /*  Ausführung                                                         */
  /* ------------------------------------------------------------------ */

  /**
   * Baut den Text für einen Report.
   *
   * @param {object} task
   * @returns {string}
   */
  function buildReportText(task) {
    const stats = getStats() || {};
    const groups = getGroups() || [];
    const group = groups.find((entry) => entry.jid === task.chatId);
    const lines = [
      `📊 *Automatischer Bericht* – ${task.name || 'Gruppe'}`,
      '',
      `Gruppe: ${group?.subject || task.chatId}`,
      `Nachrichten gesamt: ${stats.messages || 0}`,
      `Befehle gesamt: ${stats.commands || 0}`,
      `Fehler gesamt: ${stats.errors || 0}`,
      `Zeitpunkt: ${new Date().toLocaleString('de-DE', { timeZone: config.timeZone || 'Europe/Berlin' })}`,
    ];
    if (task.text) lines.push('', renderTemplate(task.text, reportValues(task)));
    return lines.join('\n');
  }

  function reportValues(task) {
    const stats = getStats() || {};
    const groups = getGroups() || [];
    const group = groups.find((entry) => entry.jid === task.chatId);
    const now = new Date();
    return {
      group: group?.subject || task.chatId,
      date: now.toLocaleDateString('de-DE', { timeZone: config.timeZone || 'Europe/Berlin' }),
      time: now.toLocaleTimeString('de-DE', { timeZone: config.timeZone || 'Europe/Berlin' }),
      stats: `${stats.messages || 0} Nachrichten / ${stats.commands || 0} Befehle`,
      count: stats.messages || 0,
      bot: config.botName || 'SyrakBot',
    };
  }

  /**
   * Führt eine Aufgabe aus.
   *
   * @param {object} task
   * @returns {Promise<boolean>}
   */
  async function runTask(task) {
    let text;

    if (task.type === 'report') {
      text = buildReportText(task);
    } else {
      text = renderTemplate(task.text, reportValues(task));
    }

    let ok = true;
    let error = null;

    try {
      if (typeof send === 'function') {
        await send(task.chatId, text);
      }
    } catch (err) {
      ok = false;
      error = err && err.message ? err.message : String(err);
      if (logger) logger.warn({ err, taskId: task.id }, 'Automatisierung konnte nicht ausgeführt werden');
    }

    // Nächsten Lauf berechnen
    const state = loadState();
    const stored = state.tasks.find((entry) => entry.id === task.id);
    if (stored) {
      stored.lastRunAt = Date.now();
      stored.runCount = (stored.runCount || 0) + 1;

      if (stored.schedule) {
        if (stored.schedule.kind === 'once') {
          stored.enabled = false;
          stored.nextRunAt = null;
        } else {
          stored.nextRunAt = computeNextRun(stored.schedule, Date.now());
        }
      }
    }

    state.history.push({
      taskId: task.id,
      chatId: task.chatId,
      type: task.type,
      name: task.name,
      ok,
      error,
      at: Date.now(),
    });

    saveState(state);
    return ok;
  }

  /**
   * Prüft alle fälligen Aufgaben. Öffentlich, damit Tests sie deterministisch
   * aufrufen können (`now` injizierbar).
   *
   * @param {number} [now]
   * @returns {Promise<number>} Anzahl ausgeführter Aufgaben
   */
  /**
   * Führt eine Automatisierung sofort aus (unabhängig vom Zeitplan).
   *
   * @param {string} id
   * @returns {Promise<{ok: boolean, executed?: boolean, task?: object, error?: string}>}
   */
  async function runNow(id) {
    const state = loadState();
    const task = state.tasks.find((entry) => entry.id === id);
    if (!task) return { ok: false, error: 'Automatisierung nicht gefunden.' };
    if (task.type === 'keyword' || task.type === 'event') {
      return { ok: false, error: 'Ereignis-Automatisierungen können nicht manuell ausgeführt werden.' };
    }
    const executed = await runTask({ ...task });
    return { ok: true, executed, task: get(id) };
  }

  async function tick(now = Date.now()) {
    const state = loadState();
    const due = state.tasks.filter(
      (task) => task.enabled && task.nextRunAt && task.nextRunAt <= now && task.type !== 'keyword' && task.type !== 'event',
    );

    let executed = 0;
    for (const task of due) {
      // eslint-disable-next-line no-await-in-loop
      await runTask(task);
      executed += 1;
    }
    return executed;
  }

  /**
   * Ereignisbasierte Automatisierungen (keyword/event).
   *
   * @param {string} eventType
   * @param {object} payload
   * @returns {Promise<number>}
   */
  async function handleEvent(eventType, payload = {}) {
    const state = loadState();
    const chatId = payload.chatId || null;
    const text = String(payload.text || '').toLowerCase();

    const matching = state.tasks.filter((task) => {
      if (!task.enabled) return false;
      if (chatId && task.chatId !== chatId) return false;

      if (task.type === 'keyword') {
        return eventType === 'message' && task.keyword && text.includes(task.keyword);
      }

      if (task.type === 'event') {
        return task.event === eventType;
      }

      return false;
    });

    let executed = 0;
    for (const task of matching) {
      const values = {
        ...reportValues(task),
        count: payload.count || 1,
      };
      const rendered = renderTemplate(task.text, values);

      try {
        if (typeof send === 'function') await send(task.chatId, rendered);
        pushHistory({
          taskId: task.id,
          chatId: task.chatId,
          type: task.type,
          name: task.name,
          ok: true,
          error: null,
        });
      } catch (err) {
        pushHistory({
          taskId: task.id,
          chatId: task.chatId,
          type: task.type,
          name: task.name,
          ok: false,
          error: err && err.message ? err.message : String(err),
        });
      }
      executed += 1;
    }
    return executed;
  }

  /* ------------------------------------------------------------------ */
  /*  Profile pro Gruppe                                                 */
  /* ------------------------------------------------------------------ */

  function getProfile(chatId) {
    const chat = store.getChat(chatId);
    const profile = chat.automationProfile;
    return {
      enabled: profile?.enabled !== false,
      timezone: profile?.timezone || config.timeZone || 'Europe/Berlin',
      quietHours: profile?.quietHours || null,
      updatedAt: profile?.updatedAt || null,
    };
  }

  function setProfile(chatId, patch = {}) {
    const current = getProfile(chatId);
    const next = {
      ...current,
      ...(patch.enabled !== undefined ? { enabled: Boolean(patch.enabled) } : {}),
      ...(patch.timezone ? { timezone: String(patch.timezone).slice(0, 64) } : {}),
      ...(patch.quietHours !== undefined ? { quietHours: patch.quietHours } : {}),
      updatedAt: Date.now(),
    };
    store.updateChat(chatId, { automationProfile: next });
    return next;
  }

  /* ------------------------------------------------------------------ */
  /*  Lifecycle                                                          */
  /* ------------------------------------------------------------------ */

  function start() {
    if (started) return;
    started = true;
    timer = setInterval(() => {
      tick().catch((err) => {
        if (logger) logger.warn({ err }, 'Automatisierungs-Tick fehlgeschlagen');
      });
    }, TICK_MS);
    if (typeof timer.unref === 'function') timer.unref();
    if (logger) logger.info('Automatisierungs-Engine gestartet.');
  }

  function stop() {
    if (timer) clearInterval(timer);
    timer = null;
    started = false;
  }

  return {
    create,
    list,
    get,
    toggle,
    remove,
    update,
    getHistory,
    runNow,
    tick,
    handleEvent,
    getProfile,
    setProfile,
    start,
    stop,
    isStarted: () => started,
    TASK_TYPES,
    EVENT_TYPES,
    PLACEHOLDERS,
  };
}

module.exports = {
  createAutomationEngine,
  computeNextRun,
  normalizeSchedule,
  parseTime,
  parseDuration,
  renderTemplate,
  makeId,
  TASK_TYPES,
  EVENT_TYPES,
  PLACEHOLDERS,
  MAX_TASKS,
  MAX_HISTORY,
};
