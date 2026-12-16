'use strict';

/**
 * ============================================================================
 *  Tests: Verbindungsverwaltung / Reconnect
 * ============================================================================
 *
 *  Geprüft wird die Reconnect-Logik aus `lib/connection-manager.js` und der
 *  Instanz-Lock aus `lib/instance-lock.js`.
 *
 *  WICHTIG: Das sind **Simulationen**. Es wird keine echte
 *  WhatsApp-Verbindung aufgebaut. Getestet wird ausschließlich, wie der Bot
 *  auf `connection.update`-Ereignisse reagiert.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { createConnectionManager } = require('../lib/connection-manager');
const { acquireLock, releaseLock, isProcessAlive } = require('../lib/instance-lock');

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

/**
 * Baut einen ConnectionManager mit kurzen Wartezeiten.
 *
 * @param {object} [options]
 * @returns {object}
 */
function createManager(options = {}) {
  const events = {
    started: 0,
    cleared: 0,
    opened: 0,
    closed: [],
    qr: [],
    fatal: [],
  };

  const manager = createConnectionManager({
    config: {
      reconnectBaseDelayMs: 10,
      reconnectMaxDelayMs: 50,
    },
    logger: silentLogger,
    start: async () => {
      events.started += 1;
    },
    clearSession: async () => {
      events.cleared += 1;
    },
    onOpen: () => {
      events.opened += 1;
    },
    onClose: (code) => {
      events.closed.push(code);
    },
    onQr: (qr) => {
      events.qr.push(qr);
    },
    onFatal: (code) => {
      events.fatal.push(code);
    },
    ...options,
  });

  return { manager, events };
}

/** Wartet eine kurze Zeit. */
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/* -------------------------------------------------------------------------- */
/*  Verbindungsstatus                                                         */
/* -------------------------------------------------------------------------- */

test('Startzustand ist "idle"', () => {
  const { manager } = createManager();

  assert.equal(manager.status, 'idle');
  assert.equal(manager.attempts, 0);
  assert.equal(manager.hasPendingReconnect, false);
});

test('connection=connecting setzt den Status', async () => {
  const { manager } = createManager();

  await manager.handleConnectionUpdate({ connection: 'connecting' });

  assert.equal(manager.status, 'connecting');
});

test('connection=open setzt Status und ruft onOpen', async () => {
  const { manager, events } = createManager();

  await manager.handleConnectionUpdate({ connection: 'open' });

  assert.equal(manager.status, 'open');
  assert.equal(events.opened, 1);
});

test('QR-Code wird durchgereicht', async () => {
  const { manager, events } = createManager();

  await manager.handleConnectionUpdate({ qr: 'ABC123' });

  assert.equal(manager.status, 'qr');
  assert.deepEqual(events.qr, ['ABC123']);
});

/* -------------------------------------------------------------------------- */
/*  Reconnect-Fälle                                                           */
/* -------------------------------------------------------------------------- */

test('restartRequired verbindet sofort neu', async () => {
  const { manager, events } = createManager();

  await manager.handleConnectionUpdate({
    connection: 'close',
    lastDisconnect: { error: { output: { statusCode: 515 } } },
  });

  assert.equal(manager.hasPendingReconnect, true);
  await wait(40);

  assert.equal(events.started, 1);
});

test('loggedOut verwirft die Session und verbindet neu', async () => {
  const { manager, events } = createManager();

  await manager.handleConnectionUpdate({
    connection: 'close',
    lastDisconnect: { error: { output: { statusCode: 401 } } },
  });

  assert.equal(events.cleared, 1);
  // Nach loggedOut wartet der Manager bewusst 1 Sekunde, bevor er neu startet.
  await wait(1200);

  assert.equal(events.started, 1);
  manager.stop();
});

test('connectionReplaced gilt als fatal und verbindet nicht neu', async () => {
  const { manager, events } = createManager();

  await manager.handleConnectionUpdate({
    connection: 'close',
    lastDisconnect: { error: { output: { statusCode: 440 } } },
  });

  assert.deepEqual(events.fatal, [440]);
  assert.equal(manager.hasPendingReconnect, false);
});

test('Unbekannter Fehler führt zu einem Reconnect mit Backoff', async () => {
  const { manager, events } = createManager();

  // 999 ist kein bekannter DisconnectReason und landet im generischen Backoff.
  await manager.handleConnectionUpdate({
    connection: 'close',
    lastDisconnect: { error: { output: { statusCode: 999 } } },
  });

  assert.equal(manager.hasPendingReconnect, true);
  // Backoff = Basisverzögerung + bis zu 750 ms Jitter
  await wait(900);

  assert.equal(events.started, 1);
  assert.equal(manager.attempts, 1);
  manager.stop();
});

test('Backoff wächst mit jedem Fehlversuch', async () => {
  const { manager } = createManager();

  await manager.handleConnectionUpdate({
    connection: 'close',
    lastDisconnect: { error: { output: { statusCode: 999 } } },
  });
  await wait(900);
  const first = manager.attempts;

  await manager.handleConnectionUpdate({
    connection: 'close',
    lastDisconnect: { error: { output: { statusCode: 999 } } },
  });
  await wait(900);

  assert.ok(manager.attempts > first, 'Der Zähler ist nicht gestiegen');
  manager.stop();
});

test('Erfolgreiche Verbindung setzt den Versuchszähler zurück', async () => {
  const { manager } = createManager();

  await manager.handleConnectionUpdate({
    connection: 'close',
    lastDisconnect: { error: { output: { statusCode: 999 } } },
  });
  await wait(900);

  assert.equal(manager.attempts, 1);

  await manager.handleConnectionUpdate({ connection: 'open' });

  assert.equal(manager.attempts, 0);
});

test('stop() verhindert weitere Reconnects', async () => {
  const { manager, events } = createManager();

  manager.stop();

  await manager.handleConnectionUpdate({
    connection: 'close',
    lastDisconnect: { error: { output: { statusCode: 500 } } },
  });

  await wait(900);

  assert.equal(events.started, 0);
  assert.equal(manager.hasPendingReconnect, false);
});

test('Nach stop() wird ein close-Ereignis ignoriert', async () => {
  const { manager, events } = createManager();

  manager.stop();
  await manager.handleConnectionUpdate({
    connection: 'close',
    lastDisconnect: { error: { output: { statusCode: 401 } } },
  });

  assert.equal(events.cleared, 0);
});

test('onClose erhält den Statuscode', async () => {
  const { manager, events } = createManager();

  await manager.handleConnectionUpdate({
    connection: 'close',
    lastDisconnect: { error: { output: { statusCode: 428 } } },
  });

  assert.deepEqual(events.closed, [428]);
  manager.stop();
});

/* -------------------------------------------------------------------------- */
/*  Instanz-Lock                                                              */
/* -------------------------------------------------------------------------- */

test('Lock wird angelegt und wieder freigegeben', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'syrak-lock-'));
  const file = path.join(dir, 'bot.lock');

  try {
    const result = acquireLock(file, { logger: silentLogger });
    assert.equal(result.ok, true);
    assert.equal(fs.existsSync(file), true);

    assert.equal(releaseLock(file), true);
    assert.equal(fs.existsSync(file), false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('Eigener Lock wird als eigener erkannt (kein Doppelstart-Fehler)', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'syrak-lock-'));
  const file = path.join(dir, 'bot.lock');

  try {
    assert.equal(acquireLock(file, { logger: silentLogger }).ok, true);

    const second = acquireLock(file, { logger: silentLogger });

    assert.equal(second.ok, true);
    assert.equal(second.reason, 'own_lock');
  } finally {
    releaseLock(file);
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('Zweiter Start scheitert, wenn ein anderer Prozess den Lock hält', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'syrak-lock-'));
  const file = path.join(dir, 'bot.lock');

  try {
    // Elternprozess lebt garantiert und ist nicht wir selbst
    fs.writeFileSync(file, String(process.ppid), 'utf8');

    const result = acquireLock(file, { logger: silentLogger });

    assert.equal(result.ok, false);
    assert.equal(result.reason, 'already_running');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('Veralteter Lock eines toten Prozesses wird übernommen', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'syrak-lock-'));
  const file = path.join(dir, 'bot.lock');

  try {
    // PID 999999 existiert praktisch nie
    fs.writeFileSync(file, '999999', 'utf8');

    const result = acquireLock(file, { logger: silentLogger });

    assert.equal(result.ok, true);
    assert.equal(result.reason, 'stale_taken');
  } finally {
    releaseLock(file);
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('releaseLock gibt fremden Lock nicht frei', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'syrak-lock-'));
  const file = path.join(dir, 'bot.lock');

  try {
    fs.writeFileSync(file, String(process.ppid), 'utf8');

    assert.equal(releaseLock(file), false);
    assert.equal(fs.existsSync(file), true);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('isProcessAlive erkennt den eigenen Prozess', () => {
  assert.equal(isProcessAlive(process.pid), true);
});

test('isProcessAlive erkennt eine ungültige PID', () => {
  assert.equal(isProcessAlive(999999), false);
  assert.equal(isProcessAlive(0), false);
  assert.equal(isProcessAlive(-1), false);
});

/* -------------------------------------------------------------------------- */
/*  QR-Code-Ausgabe (Regression: Bot blieb stumm bei "warte auf QR-Code")      */
/* -------------------------------------------------------------------------- */

test('Ohne onQr rendert der Manager den QR-Code selbst (Fallback)', async () => {
  const rendered = [];

  const { manager } = createManager({
    onQr: null,
    qrRenderer: (qr) => {
      rendered.push(qr);
      return true;
    },
  });

  await manager.handleConnectionUpdate({ qr: 'QR-FALLBACK' });

  assert.deepEqual(rendered, ['QR-FALLBACK'], 'Der Fallback-Renderer wurde nicht benutzt');
  assert.equal(manager.status, 'qr');
});

test('onQr hat Vorrang vor dem Fallback-Renderer', async () => {
  const rendered = [];

  const { manager, events } = createManager({
    qrRenderer: (qr) => {
      rendered.push(qr);
      return true;
    },
  });

  await manager.handleConnectionUpdate({ qr: 'QR-CALLBACK' });

  assert.deepEqual(events.qr, ['QR-CALLBACK']);
  assert.deepEqual(rendered, [], 'Der Fallback lief, obwohl onQr vorhanden war');
});

test('Ein fehlerhaftes onQr fällt auf den Renderer zurück', async () => {
  const rendered = [];

  const { manager } = createManager({
    onQr: () => {
      throw new Error('kaputt');
    },
    qrRenderer: (qr) => {
      rendered.push(qr);
      return true;
    },
  });

  await manager.handleConnectionUpdate({ qr: 'QR-RETTUNG' });

  assert.deepEqual(rendered, ['QR-RETTUNG'], 'Der Fallback griff nicht');
});

test('qrCount zählt die ausgegebenen QR-Codes und wird bei open zurückgesetzt', async () => {
  const { manager } = createManager();

  await manager.handleConnectionUpdate({ qr: 'A' });
  await manager.handleConnectionUpdate({ qr: 'B' });

  assert.equal(manager.qrCount, 2);

  await manager.handleConnectionUpdate({ connection: 'open' });

  assert.equal(manager.qrCount, 0);
  assert.equal(manager.status, 'open');
});

test('badSession (500) archiviert die Session und verbindet neu', async () => {
  const { manager, events } = createManager();

  await manager.handleConnectionUpdate({
    connection: 'close',
    lastDisconnect: { error: { output: { statusCode: 500 } } },
  });

  assert.equal(events.cleared, 1, 'Die Session wurde nicht archiviert');
  assert.equal(manager.hasPendingReconnect, true);

  await wait(1200);
  assert.equal(events.started, 1);
  manager.stop();
});

test('Ein Fehler in onOpen bricht den Manager nicht ab', async () => {
  const { manager } = createManager({
    onOpen: () => {
      throw new Error('onOpen kaputt');
    },
  });

  await manager.handleConnectionUpdate({ connection: 'open' });

  assert.equal(manager.status, 'open');
});
