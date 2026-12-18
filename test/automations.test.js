'use strict';

/**
 * ============================================================================
 *  Tests: Automatisierungssystem (SyrakBot 5.0)
 * ============================================================================
 *
 *  Prüft die Automatisierungs-Engine isoliert:
 *    - Zeitplan-Normalisierung und nächste Ausführung
 *    - Anlegen, Auflisten, Umschalten, Entfernen
 *    - Ausführen (tick) inkl. Historie und Fehlerbehandlung
 *    - Ereignis- und Keyword-Automatisierungen
 *    - Gruppenspezifische Automatisierungsprofile
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { Store } = require('../lib/store');
const {
  createAutomationEngine,
  computeNextRun,
  normalizeSchedule,
  parseTime,
  parseDuration,
  renderTemplate,
  TASK_TYPES,
  EVENT_TYPES,
} = require('../lib/automations');

const CHAT = '120363000000000001@g.us';

function makeEngine(options = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'syrak-auto-'));
  const store = new Store(path.join(dir, 'state.json'), { saveDelayMs: 0 });
  store.load();

  const sent = [];
  const engine = createAutomationEngine({
    config: { prefix: '!', botName: 'SyrakBot' },
    logger: null,
    store,
    send: async (chatId, text) => {
      sent.push({ chatId, text });
      return { key: { id: 'X' } };
    },
    getStats: () => ({ messages: 5, commands: 2, errors: 0, byCommand: { ping: 2 } }),
    getGroups: () => [{ jid: CHAT, subject: 'Testgruppe', participants: 3 }],
    ...options,
  });

  return {
    dir,
    store,
    engine,
    sent,
    close() {
      engine.stop();
      store.close();
      fs.rmSync(dir, { recursive: true, force: true });
    },
  };
}

/* -------------------------------------------------------------------------- */
/*  Hilfsfunktionen                                                           */
/* -------------------------------------------------------------------------- */

test('parseTime parst gültige Uhrzeiten', () => {
  assert.deepEqual(parseTime('09:30'), { hours: 9, minutes: 30 });
  assert.deepEqual(parseTime('23:59'), { hours: 23, minutes: 59 });
  assert.equal(parseTime('24:00'), null);
  assert.equal(parseTime('12:60'), null);
  assert.equal(parseTime('abc'), null);
});

test('parseDuration parst Dauern', () => {
  assert.equal(parseDuration('10m'), 10 * 60 * 1000);
  assert.equal(parseDuration('1h30m'), 90 * 60 * 1000);
  assert.equal(parseDuration('2d'), 2 * 24 * 60 * 60 * 1000);
  assert.equal(parseDuration('quatsch'), null);
});

test('renderTemplate ersetzt Platzhalter', () => {
  assert.equal(renderTemplate('Hallo {name}, {count}x', { name: 'Welt', count: 3 }), 'Hallo Welt, 3x');
  assert.equal(renderTemplate('Kein Platzhalter', {}), 'Kein Platzhalter');
});

test('normalizeSchedule validiert Zeitpläne', () => {
  const daily = normalizeSchedule({ kind: 'daily', time: '08:00' });
  assert.equal(daily.ok, true);
  assert.equal(daily.schedule.kind, 'daily');

  const badTime = normalizeSchedule({ kind: 'daily', time: '99:99' });
  assert.equal(badTime.ok, false);

  const tooFast = normalizeSchedule({ kind: 'interval', everyMs: 1000 });
  assert.equal(tooFast.ok, false);

  const weekly = normalizeSchedule({ kind: 'weekly', time: '10:00', days: [1, 3, 3] });
  assert.equal(weekly.ok, true);
  assert.deepEqual(weekly.schedule.days, [1, 3]);

  const noDays = normalizeSchedule({ kind: 'weekly', time: '10:00', days: [] });
  assert.equal(noDays.ok, false);

  const past = normalizeSchedule({ kind: 'once', at: Date.now() - 1000 });
  assert.equal(past.ok, false);
});

test('computeNextRun liefert zukünftige Zeitpunkte', () => {
  const now = Date.now();
  const interval = computeNextRun({ kind: 'interval', everyMs: 60000 }, now);
  assert.equal(interval, now + 60000);

  const daily = computeNextRun({ kind: 'daily', time: '12:00' }, now);
  assert.ok(daily > now);

  const weekly = computeNextRun({ kind: 'weekly', time: '12:00', days: [0, 1, 2, 3, 4, 5, 6] }, now);
  assert.ok(weekly > now);

  assert.equal(computeNextRun({ kind: 'once', at: now - 1 }, now), null);
});

/* -------------------------------------------------------------------------- */
/*  Engine                                                                    */
/* -------------------------------------------------------------------------- */

test('Automatisierung anlegen, auflisten und entfernen', () => {
  const h = makeEngine();
  try {
    const created = h.engine.create({
      type: 'announcement',
      chatId: CHAT,
      text: 'Hallo Gruppe!',
      schedule: { kind: 'daily', time: '09:00' },
    });
    assert.equal(created.ok, true);
    assert.ok(created.task.id);

    const list = h.engine.list(CHAT);
    assert.equal(list.length, 1);
    assert.equal(list[0].type, 'announcement');

    const removed = h.engine.remove(created.task.id);
    assert.equal(removed.ok, true);
    assert.equal(h.engine.list(CHAT).length, 0);
  } finally {
    h.close();
  }
});

test('Automatisierung mit ungültigem Typ wird abgelehnt', () => {
  const h = makeEngine();
  try {
    const result = h.engine.create({ type: 'unfug', chatId: CHAT, text: 'x' });
    assert.equal(result.ok, false);
    assert.match(result.error, /Unbekannter Automatisierungstyp/);
  } finally {
    h.close();
  }
});

test('Automatisierung ohne Text wird abgelehnt', () => {
  const h = makeEngine();
  try {
    const result = h.engine.create({
      type: 'announcement',
      chatId: CHAT,
      schedule: { kind: 'daily', time: '09:00' },
    });
    assert.equal(result.ok, false);
    assert.match(result.error, /Text fehlt/);
  } finally {
    h.close();
  }
});

test('Umschalten aktiviert und deaktiviert eine Automatisierung', () => {
  const h = makeEngine();
  try {
    const { task } = h.engine.create({
      type: 'reminder',
      chatId: CHAT,
      text: 'Erinnerung',
      schedule: { kind: 'interval', everyMs: 60000 },
    });

    const off = h.engine.toggle(task.id, false);
    assert.equal(off.ok, true);
    assert.equal(off.task.enabled, false);

    const on = h.engine.toggle(task.id, true);
    assert.equal(on.ok, true);
    assert.equal(on.task.enabled, true);
  } finally {
    h.close();
  }
});

test('tick führt fällige Automatisierungen aus und schreibt Historie', async () => {
  const h = makeEngine();
  try {
    const { task } = h.engine.create({
      type: 'announcement',
      chatId: CHAT,
      text: 'Automatische Nachricht',
      schedule: { kind: 'interval', everyMs: 60000 },
    });

    // Fällig machen
    const state = h.store.getMeta('automations');
    state.tasks[0].nextRunAt = Date.now() - 1000;
    h.store.setMeta('automations', state);

    const executed = await h.engine.tick(Date.now());
    assert.equal(executed, 1);
    assert.equal(h.sent.length, 1);
    assert.equal(h.sent[0].text, 'Automatische Nachricht');

    const history = h.engine.getHistory(CHAT);
    assert.equal(history.length, 1);
    assert.equal(history[0].ok, true);

    const updated = h.engine.get(task.id);
    assert.equal(updated.runCount, 1);
    assert.ok(updated.nextRunAt > Date.now());
  } finally {
    h.close();
  }
});

test('tick ignoriert deaktivierte Automatisierungen', async () => {
  const h = makeEngine();
  try {
    const { task } = h.engine.create({
      type: 'announcement',
      chatId: CHAT,
      text: 'Nicht senden',
      schedule: { kind: 'interval', everyMs: 60000 },
      enabled: false,
    });

    const state = h.store.getMeta('automations');
    state.tasks.find((entry) => entry.id === task.id).nextRunAt = Date.now() - 1000;
    h.store.setMeta('automations', state);

    const executed = await h.engine.tick(Date.now());
    assert.equal(executed, 0);
    assert.equal(h.sent.length, 0);
  } finally {
    h.close();
  }
});

test('handleEvent reagiert auf Ereignisse und Keywords', async () => {
  const h = makeEngine();
  try {
    h.engine.create({
      type: 'event',
      chatId: CHAT,
      text: 'Willkommen in {group}!',
      event: 'member_join',
    });
    h.engine.create({
      type: 'keyword',
      chatId: CHAT,
      text: 'Hilfe ist unterwegs!',
      keyword: 'hilfe',
    });

    const joinCount = await h.engine.handleEvent('member_join', { chatId: CHAT });
    assert.equal(joinCount, 1);
    assert.equal(h.sent[0].text, 'Willkommen in Testgruppe!');

    const keywordCount = await h.engine.handleEvent('message', { chatId: CHAT, text: 'Ich brauche HILFE' });
    assert.equal(keywordCount, 1);
    assert.equal(h.sent[1].text, 'Hilfe ist unterwegs!');

    const none = await h.engine.handleEvent('message', { chatId: CHAT, text: 'Alles gut' });
    assert.equal(none, 0);
  } finally {
    h.close();
  }
});

test('Gruppen-Automatisierungsprofil lässt sich lesen und setzen', () => {
  const h = makeEngine();
  try {
    const initial = h.engine.getProfile(CHAT);
    assert.equal(initial.enabled, true);

    h.engine.setProfile(CHAT, { enabled: false, timezone: 'Europe/Berlin' });
    const updated = h.engine.getProfile(CHAT);
    assert.equal(updated.enabled, false);
    assert.equal(updated.timezone, 'Europe/Berlin');
  } finally {
    h.close();
  }
});

test('TASK_TYPES und EVENT_TYPES enthalten die erwarteten Werte', () => {
  assert.ok(TASK_TYPES.includes('announcement'));
  assert.ok(TASK_TYPES.includes('reminder'));
  assert.ok(TASK_TYPES.includes('report'));
  assert.ok(EVENT_TYPES.includes('member_join'));
  assert.ok(EVENT_TYPES.includes('member_leave'));
  assert.ok(EVENT_TYPES.includes('message'));
});
