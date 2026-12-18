'use strict';

/**
 * ============================================================================
 *  Tests: Control Center 2.0 (SyrakBot 5.0)
 * ============================================================================
 *
 *  Prüft die neuen Dashboard-Endpunkte und die Login-Reparatur:
 *    - Auth-Pflicht für alle neuen Endpunkte (401 ohne Token)
 *    - Command Manager (enabled/uses, Umschalten, Validierung)
 *    - Automation Manager (CRUD, Toggle, sofortiges Ausführen)
 *    - AI Manager (Status ohne AI_API_KEY)
 *    - System Manager (Module, Backups, Diagnose, Befehls-Einstellungen)
 *    - Game Center (Saison, Leaderboard)
 *    - Login-Regression: [hidden]-CSS-Regel, kein Fremdscript, Login blendet
 *      das Login-Fenster aus und zeigt die App
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { createDashboardServer } = require('../lib/dashboard/server');
const { createTelemetry } = require('../lib/telemetry');
const { Store } = require('../lib/store');
const { createAutomationEngine } = require('../lib/automations');
const { createIntelligence } = require('../lib/intelligence');
const { createGroupService } = require('../lib/groups');
const { createGameCenter } = require('../lib/gamecenter');
const { createModuleRegistry } = require('../lib/modules');
const { createBackupService } = require('../lib/backup');
const { createLeveling } = require('../lib/leveling');

const TOKEN = 'test-token-0123456789abcdef';
const GROUP_JID = '120363000000000001@g.us';

const silentLogger = { info() {}, warn() {}, error() {}, debug() {} };

function fakeAi() {
  return {
    getSettings: () => ({
      provider: 'none',
      model: null,
      baseUrl: null,
      configured: false,
      hasApiKey: false,
      maxTokens: 500,
      temperature: 0.5,
      timeoutMs: 1000,
      transcribeModel: null,
      transcriptionConfigured: false,
      voiceMaxBytes: 1024,
    }),
  };
}

function fakeCommands() {
  const map = new Map();
  map.set('ping', {
    name: 'ping',
    aliases: ['p'],
    description: 'Antwortet mit Pong.',
    usage: '!ping',
    category: 'Allgemein',
  });
  map.set('owner', {
    name: 'owner',
    aliases: [],
    description: 'Zeigt den Owner.',
    usage: '!owner',
    category: 'Sonstiges',
    ownerOnly: true,
  });
  return map;
}

async function startServer(options = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'syrak-dashboard5-'));
  const stateFile = path.join(dir, 'state.json');
  const tokenFile = path.join(dir, 'dashboard-token');

  const store = new Store(stateFile, { logger: silentLogger, saveDelayMs: 0 });
  store.load();

  const telemetry = createTelemetry({ config: { botName: 'SyrakBot', version: '5.0.0' } });
  telemetry.setConnection('open');

  const config = {
    botName: 'SyrakBot',
    prefix: '!',
    version: '5.0.0',
    description: 'Testbeschreibung',
    repoUrl: 'https://example.invalid/repo',
    stateFile,
    ownerNumbers: ['4915111111111'],
    dashboard: {
      enabled: true,
      host: '127.0.0.1',
      port: 0,
      token: TOKEN,
      streamIntervalMs: 500,
    },
  };

  const sent = [];
  const leveling = createLeveling({ store, config, logger: silentLogger });
  const automations = createAutomationEngine({
    config,
    logger: silentLogger,
    store,
    send: async (chatId, text) => {
      sent.push({ chatId, text });
      return { ok: true };
    },
    getStats: () => ({ messages: 0, commands: 0, errors: 0 }),
    getGroups: () => [],
  });
  const groups = createGroupService({ config, logger: silentLogger, store, leveling });
  const gamecenter = createGameCenter({ config, logger: silentLogger, store });
  const modules = createModuleRegistry({
    config,
    logger: silentLogger,
    store,
    services: { automations, groups, gamecenter },
  });
  const backup = createBackupService({ config, logger: silentLogger, store });
  const ai = fakeAi();
  const intelligence = createIntelligence({
    config,
    logger: silentLogger,
    store,
    ai,
    getCommands: fakeCommands,
    telemetry,
    getStats: () => ({ messages: 12, commands: 4, errors: 1, byCommand: { ping: 3, owner: 1 } }),
    getModules: () => modules,
    getDashboard: () => null,
  });

  const server = createDashboardServer({
    config,
    logger: silentLogger,
    store,
    telemetry,
    ai,
    getStats: () => ({ messages: 12, commands: 4, errors: 1, byCommand: { ping: 3, owner: 1 } }),
    getCommands: fakeCommands,
    getGroups: () => telemetry.getGroups(),
    automations,
    intelligence,
    groups,
    gamecenter,
    modules,
    backup,
    port: 0,
    tokenFile,
  });

  const started = await server.start();
  const baseUrl = started.url;

  return {
    dir,
    stateFile,
    store,
    telemetry,
    server,
    baseUrl,
    sent,
    automations,
    intelligence,
    groups,
    gamecenter,
    modules,
    backup,
    async close() {
      await server.stop();
      await store.close();
      fs.rmSync(dir, { recursive: true, force: true });
    },
  };
}

function authHeaders(token = TOKEN) {
  return { Authorization: `Bearer ${token}` };
}

function postJson(url, body, token = TOKEN) {
  return fetch(url, {
    method: 'POST',
    headers: { ...authHeaders(token), 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

/* -------------------------------------------------------------------------- */
/*  Auth-Pflicht für alle neuen Endpunkte                                     */
/* -------------------------------------------------------------------------- */

test('alle neuen Endpunkte verlangen eine Anmeldung', async () => {
  const ctx = await startServer();
  try {
    const getEndpoints = ['/api/automations', '/api/ai', '/api/system', '/api/gamecenter'];
    for (const endpoint of getEndpoints) {
      const response = await fetch(`${ctx.baseUrl}${endpoint}`);
      assert.equal(response.status, 401, endpoint);
    }

    const postEndpoints = [
      '/api/commands/toggle',
      '/api/automations',
      '/api/automations/toggle',
      '/api/automations/delete',
      '/api/automations/run',
      '/api/system/backup',
      '/api/system/modules/toggle',
      '/api/system/modules/reload',
    ];
    for (const endpoint of postEndpoints) {
      const response = await postJson(`${ctx.baseUrl}${endpoint}`, {}, 'falscher-token');
      assert.equal(response.status, 401, endpoint);
    }
  } finally {
    await ctx.close();
  }
});

/* -------------------------------------------------------------------------- */
/*  Command Manager                                                           */
/* -------------------------------------------------------------------------- */

test('GET /api/commands liefert enabled und uses', async () => {
  const ctx = await startServer();
  try {
    const response = await fetch(`${ctx.baseUrl}/api/commands`, { headers: authHeaders() });
    assert.equal(response.status, 200);
    const body = await response.json();
    const ping = body.commands.find((c) => c.name === 'ping');
    assert.ok(ping);
    assert.equal(ping.enabled, true);
    assert.equal(ping.uses, 3);
    const owner = body.commands.find((c) => c.name === 'owner');
    assert.equal(owner.ownerOnly, true);
  } finally {
    await ctx.close();
  }
});

test('POST /api/commands/toggle deaktiviert und aktiviert Befehle dauerhaft', async () => {
  const ctx = await startServer();
  try {
    const off = await postJson(`${ctx.baseUrl}/api/commands/toggle`, { name: 'ping', enabled: false });
    assert.equal(off.status, 200);
    const offBody = await off.json();
    assert.equal(offBody.ok, true);
    assert.equal(offBody.enabled, false);
    assert.deepEqual(ctx.store.getMeta('commandSettings'), { disabled: ['ping'] });

    const list = await (await fetch(`${ctx.baseUrl}/api/commands`, { headers: authHeaders() })).json();
    assert.equal(list.commands.find((c) => c.name === 'ping').enabled, false);

    const on = await postJson(`${ctx.baseUrl}/api/commands/toggle`, { name: 'ping', enabled: true });
    assert.equal(on.status, 200);
    assert.deepEqual(ctx.store.getMeta('commandSettings'), { disabled: [] });
  } finally {
    await ctx.close();
  }
});

test('POST /api/commands/toggle validiert Eingaben', async () => {
  const ctx = await startServer();
  try {
    const missing = await postJson(`${ctx.baseUrl}/api/commands/toggle`, { enabled: false });
    assert.equal(missing.status, 400);

    const wrongType = await postJson(`${ctx.baseUrl}/api/commands/toggle`, { name: 'ping', enabled: 'ja' });
    assert.equal(wrongType.status, 400);

    const unknown = await postJson(`${ctx.baseUrl}/api/commands/toggle`, { name: 'gibtsnicht', enabled: false });
    assert.equal(unknown.status, 404);
    const body = await unknown.json();
    assert.match(body.error, /Unbekannter Befehl/);
  } finally {
    await ctx.close();
  }
});

/* -------------------------------------------------------------------------- */
/*  Automation Manager                                                        */
/* -------------------------------------------------------------------------- */

test('Automation Manager: anlegen, auflisten, umschalten, ausführen, löschen', async () => {
  const ctx = await startServer();
  try {
    const created = await postJson(`${ctx.baseUrl}/api/automations`, {
      chatId: GROUP_JID,
      type: 'announcement',
      text: 'Hallo Gruppe',
      schedule: { kind: 'daily', time: '09:00' },
    });
    assert.equal(created.status, 200);
    const createdBody = await created.json();
    assert.equal(createdBody.ok, true);
    const id = createdBody.task.id;
    assert.ok(id);

    const list = await (await fetch(`${ctx.baseUrl}/api/automations`, { headers: authHeaders() })).json();
    assert.equal(list.tasks.length, 1);
    assert.equal(list.tasks[0].id, id);
    assert.ok(Array.isArray(list.history));

    const toggled = await postJson(`${ctx.baseUrl}/api/automations/toggle`, { id, enabled: false });
    assert.equal(toggled.status, 200);
    assert.equal((await toggled.json()).task.enabled, false);

    await postJson(`${ctx.baseUrl}/api/automations/toggle`, { id, enabled: true });

    const run = await postJson(`${ctx.baseUrl}/api/automations/run`, { id });
    assert.equal(run.status, 200);
    assert.equal(ctx.sent.length, 1);
    assert.equal(ctx.sent[0].chatId, GROUP_JID);
    assert.equal(ctx.sent[0].text, 'Hallo Gruppe');

    const deleted = await postJson(`${ctx.baseUrl}/api/automations/delete`, { id });
    assert.equal(deleted.status, 200);
    const after = await (await fetch(`${ctx.baseUrl}/api/automations`, { headers: authHeaders() })).json();
    assert.equal(after.tasks.length, 0);
  } finally {
    await ctx.close();
  }
});

test('Automation Manager: ungültige Eingaben und unbekannte IDs', async () => {
  const ctx = await startServer();
  try {
    const invalid = await postJson(`${ctx.baseUrl}/api/automations`, {
      chatId: GROUP_JID,
      type: 'gibtsnicht',
      text: 'x',
    });
    assert.equal(invalid.status, 400);

    const missing = await postJson(`${ctx.baseUrl}/api/automations/toggle`, { id: 'nope', enabled: true });
    assert.equal(missing.status, 404);

    const missingDelete = await postJson(`${ctx.baseUrl}/api/automations/delete`, { id: 'nope' });
    assert.equal(missingDelete.status, 404);

    const missingRun = await postJson(`${ctx.baseUrl}/api/automations/run`, { id: 'nope' });
    assert.equal(missingRun.status, 404);
  } finally {
    await ctx.close();
  }
});

/* -------------------------------------------------------------------------- */
/*  AI Manager                                                                */
/* -------------------------------------------------------------------------- */

test('GET /api/ai meldet Betrieb ohne AI_API_KEY', async () => {
  const ctx = await startServer();
  try {
    const response = await fetch(`${ctx.baseUrl}/api/ai`, { headers: authHeaders() });
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.ok, true);
    assert.equal(body.status.configured, false);
    assert.equal(body.status.features.localIntelligence, true);
    assert.ok(body.insights);
    assert.equal(body.settings.provider, 'none');
  } finally {
    await ctx.close();
  }
});

/* -------------------------------------------------------------------------- */
/*  System Manager                                                            */
/* -------------------------------------------------------------------------- */

test('GET /api/system liefert Module, Backups, Datenbank und Diagnose', async () => {
  const ctx = await startServer();
  try {
    ctx.modules.register({ id: 'demo', name: 'Demo-Modul', version: '1.0.0', setup() {} }, { builtin: true });

    const response = await fetch(`${ctx.baseUrl}/api/system`, { headers: authHeaders() });
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.ok, true);
    assert.equal(body.modules.length, 1);
    assert.equal(body.modules[0].id, 'demo');
    assert.ok(Array.isArray(body.backups));
    assert.ok(body.database);
    assert.ok(body.diagnose);
    assert.ok(Array.isArray(body.diagnose.checks));
    assert.deepEqual(body.commandSettings, { disabled: [] });
  } finally {
    await ctx.close();
  }
});

test('POST /api/system/backup erstellt ein Backup', async () => {
  const ctx = await startServer();
  try {
    const response = await postJson(`${ctx.baseUrl}/api/system/backup`, {});
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.ok, true);
    assert.match(body.backup.name, /^backup-.*\.json$/);
    assert.equal(ctx.backup.listBackups().length, 1);
  } finally {
    await ctx.close();
  }
});

test('System Manager: Module umschalten und neu laden', async () => {
  const ctx = await startServer();
  try {
    ctx.modules.register({ id: 'demo', name: 'Demo-Modul', version: '1.0.0', setup() {} }, { builtin: true });

    const disable = await postJson(`${ctx.baseUrl}/api/system/modules/toggle`, { id: 'demo', enabled: false });
    assert.equal(disable.status, 200);
    assert.equal(ctx.modules.get('demo').state, 'disabled');

    const enable = await postJson(`${ctx.baseUrl}/api/system/modules/toggle`, { id: 'demo', enabled: true });
    assert.equal(enable.status, 200);
    assert.equal(ctx.modules.get('demo').state, 'active');

    const reload = await postJson(`${ctx.baseUrl}/api/system/modules/reload`, { id: 'demo' });
    assert.equal(reload.status, 200);
    assert.equal((await reload.json()).ok, true);

    const unknown = await postJson(`${ctx.baseUrl}/api/system/modules/reload`, { id: 'gibtsnicht' });
    assert.equal(unknown.status, 400);
  } finally {
    await ctx.close();
  }
});

/* -------------------------------------------------------------------------- */
/*  Game Center                                                               */
/* -------------------------------------------------------------------------- */

test('GET /api/gamecenter liefert Saison und Leaderboard', async () => {
  const ctx = await startServer();
  try {
    const response = await fetch(`${ctx.baseUrl}/api/gamecenter`, { headers: authHeaders() });
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.ok, true);
    assert.match(body.season.current, /^\d{4}-S\d+$/);
    assert.ok(Array.isArray(body.leaderboard));
  } finally {
    await ctx.close();
  }
});

/* -------------------------------------------------------------------------- */
/*  Login-Reparatur (Regression)                                              */
/* -------------------------------------------------------------------------- */

test('Login: korrektes Token setzt Cookie und öffnet die API', async () => {
  const ctx = await startServer();
  try {
    const login = await fetch(`${ctx.baseUrl}/api/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: TOKEN }),
    });
    assert.equal(login.status, 200);
    const cookie = (login.headers.get('set-cookie') || '').split(';')[0];
    assert.match(cookie, /^syrak_dashboard=/);

    const overview = await fetch(`${ctx.baseUrl}/api/overview`, { headers: { Cookie: cookie } });
    assert.equal(overview.status, 200);
    const body = await overview.json();
    assert.equal(body.ok, true);
  } finally {
    await ctx.close();
  }
});

test('Login: falsches Token wird abgelehnt', async () => {
  const ctx = await startServer();
  try {
    const login = await fetch(`${ctx.baseUrl}/api/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: 'falsch' }),
    });
    assert.equal(login.status, 401);
    assert.equal(login.headers.get('set-cookie'), null);
  } finally {
    await ctx.close();
  }
});

test('Login-Fenster verschwindet nach Anmeldung (CSS + JS Regression)', () => {
  const root = path.join(__dirname, '..', 'dashboard');
  const css = fs.readFileSync(path.join(root, 'style.css'), 'utf8');
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const app = fs.readFileSync(path.join(root, 'app.js'), 'utf8');

  // [hidden] muss jedes Layout überstimmen, sonst bleibt das Login-Fenster sichtbar.
  assert.match(css, /\[hidden\]\s*\{[^}]*display:\s*none\s*!important/);

  // Die App startet versteckt, das Login-Fenster sichtbar.
  assert.match(html, /id="loginScreen"/);
  assert.match(html, /id="app"[^>]*hidden/);

  // Nach erfolgreichem Login wird das Login-Fenster ausgeblendet und die App gezeigt.
  assert.match(app, /loginScreen'\)\.hidden\s*=\s*true/);
  assert.match(app, /'app'\)\.hidden\s*=\s*false/);

  // Kein Fremdscript (frühere externe Einbindung) im Dashboard.
  assert.doesNotMatch(html, /sites\.super\.myninja\.ai/);
  assert.doesNotMatch(html, /ninja-daytona-script\.js/);

  // Control Center 2.0: alle fünf Ansichten vorhanden.
  for (const view of ['dashboard', 'commands', 'automations', 'ai', 'system']) {
    assert.match(html, new RegExp(`data-view="${view}"`), view);
    assert.match(html, new RegExp(`id="view-${view}"`), view);
  }
});
