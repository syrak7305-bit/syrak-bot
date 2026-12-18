'use strict';

/**
 * ============================================================================
 *  Tests: Control Center Dashboard (SyrakBot 4.0)
 * ============================================================================
 *
 *  Prüft den HTTP-Server des Control Centers:
 *    - Token-Auth (Bearer + Cookie), Login/Logout
 *    - API-Endpunkte (overview, groups, commands, activity, errors, settings)
 *    - Gruppen-Einstellungen (POST) inkl. Validierung
 *    - Sicherheitsheader, Pfad-Traversal-Schutz
 *    - SSE-Stream (Snapshot + Live-Events)
 *    - Rate-Limiting bei Login-Fehlern
 *    - Automatische Token-Erzeugung (Datei, 0600)
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { createDashboardServer, safeEqual, parseCookies } = require('../lib/dashboard/server');
const { createTelemetry } = require('../lib/telemetry');
const { Store } = require('../lib/store');

const TOKEN = 'test-token-0123456789abcdef';
const GROUP_JID = '120363000000000001@g.us';
const GROUP_JID_2 = '120363000000000002@g.us';

/* -------------------------------------------------------------------------- */
/*  Hilfsmittel                                                               */
/* -------------------------------------------------------------------------- */

function makeTempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'syrak-dashboard-'));
}

function fakeAi() {
  return {
    getSettings: () => ({
      provider: 'openai',
      model: 'gpt-test',
      baseUrl: 'https://example.invalid/v1',
      configured: true,
      hasApiKey: true,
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

/**
 * Startet einen Server mit temporärem Store und Telemetrie.
 *
 * @param {object} [options]
 * @returns {Promise<object>}
 */
async function startServer(options = {}) {
  const dir = makeTempDir();
  const stateFile = path.join(dir, 'state.json');
  const tokenFile = path.join(dir, 'dashboard-token');

  const store = new Store(stateFile, { saveDelayMs: 0 });
  const telemetry = createTelemetry({ config: { botName: 'SyrakBot', version: '4.0.0' } });

  telemetry.setConnection('open');
  telemetry.setGroups([
    { jid: GROUP_JID, subject: 'Testgruppe', participants: 3, admins: 1 },
    { jid: GROUP_JID_2, subject: 'Zweite Gruppe', participants: 5, admins: 2 },
  ]);

  const config = {
    botName: 'SyrakBot',
    prefix: '!',
    version: '4.0.0',
    description: 'Testbeschreibung',
    repoUrl: 'https://example.invalid/repo',
    stateFile,
    dashboard: {
      enabled: true,
      host: '127.0.0.1',
      port: 0,
      token: options.token === undefined ? TOKEN : options.token,
      streamIntervalMs: 500,
    },
  };

  const server = createDashboardServer({
    config,
    logger: null,
    store,
    telemetry,
    ai: options.ai === undefined ? fakeAi() : options.ai,
    getStats: () => ({
      messages: 12,
      commands: 4,
      errors: 1,
      byCommand: { ping: 3, owner: 1 },
      since: Date.now() - 5000,
    }),
    getCommands: fakeCommands,
    getGroups: () => telemetry.getGroups(),
    port: 0,
    tokenFile,
  });

  const started = await server.start();
  const baseUrl = started.url;

  return {
    dir,
    stateFile,
    tokenFile,
    store,
    telemetry,
    server,
    baseUrl,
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

/* -------------------------------------------------------------------------- */
/*  Helfer-Funktionen                                                         */
/* -------------------------------------------------------------------------- */

test('safeEqual vergleicht Tokens zeitkonstant', () => {
  assert.equal(safeEqual('abc', 'abc'), true);
  assert.equal(safeEqual('abc', 'abd'), false);
  assert.equal(safeEqual('abc', 'abcd'), false);
  assert.equal(safeEqual('', ''), false);
});

test('parseCookies liest Cookies', () => {
  assert.deepEqual(parseCookies('a=1; syrak_dashboard=xyz; b=2'), {
    a: '1',
    syrak_dashboard: 'xyz',
    b: '2',
  });
  assert.deepEqual(parseCookies(''), {});
});

/* -------------------------------------------------------------------------- */
/*  Öffentliche Endpunkte & Auth                                              */
/* -------------------------------------------------------------------------- */

test('GET /api/health ist ohne Token erreichbar', async () => {
  const ctx = await startServer();
  try {
    const response = await fetch(`${ctx.baseUrl}/api/health`);
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.ok, true);
    assert.equal(body.version, '4.0.0');
    assert.equal(body.dashboard, true);
  } finally {
    await ctx.close();
  }
});

test('geschützte Endpunkte liefern ohne Token 401', async () => {
  const ctx = await startServer();
  try {
    for (const endpoint of ['/api/overview', '/api/groups', '/api/commands', '/api/settings']) {
      const response = await fetch(`${ctx.baseUrl}${endpoint}`);
      assert.equal(response.status, 401, endpoint);
      const body = await response.json();
      assert.equal(body.ok, false);
    }
  } finally {
    await ctx.close();
  }
});

test('Login mit falschem Token schlägt fehl, mit richtigem Token wird ein Cookie gesetzt', async () => {
  const ctx = await startServer();
  try {
    const wrong = await fetch(`${ctx.baseUrl}/api/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: 'falsch' }),
    });
    assert.equal(wrong.status, 401);

    const right = await fetch(`${ctx.baseUrl}/api/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: TOKEN }),
    });
    assert.equal(right.status, 200);
    const cookie = right.headers.get('set-cookie') || '';
    assert.match(cookie, /syrak_dashboard=/);
    assert.match(cookie, /HttpOnly/);
    assert.match(cookie, /SameSite=Strict/);
  } finally {
    await ctx.close();
  }
});

test('Cookie aus dem Login wird für API-Aufrufe akzeptiert', async () => {
  const ctx = await startServer();
  try {
    const login = await fetch(`${ctx.baseUrl}/api/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: TOKEN }),
    });
    const cookie = (login.headers.get('set-cookie') || '').split(';')[0];

    const response = await fetch(`${ctx.baseUrl}/api/overview`, {
      headers: { Cookie: cookie },
    });
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.ok, true);
  } finally {
    await ctx.close();
  }
});

test('Logout löscht das Cookie', async () => {
  const ctx = await startServer();
  try {
    const response = await fetch(`${ctx.baseUrl}/api/logout`, { method: 'POST' });
    assert.equal(response.status, 200);
    assert.match(response.headers.get('set-cookie') || '', /Max-Age=0/);
  } finally {
    await ctx.close();
  }
});

/* -------------------------------------------------------------------------- */
/*  Datenendpunkte                                                            */
/* -------------------------------------------------------------------------- */

test('GET /api/overview liefert Statistik, Verbindung, Gruppen und Befehlszahl', async () => {
  const ctx = await startServer();
  try {
    const response = await fetch(`${ctx.baseUrl}/api/overview`, { headers: authHeaders() });
    assert.equal(response.status, 200);
    const body = await response.json();

    assert.equal(body.ok, true);
    assert.equal(body.version, '4.0.0');
    assert.equal(body.connection.state, 'open');
    assert.equal(body.stats.messages, 12);
    assert.equal(body.stats.commands, 4);
    assert.equal(body.stats.byCommand.ping, 3);
    assert.equal(body.groups.length, 2);
    assert.equal(body.commandCount, 2);
    assert.ok(body.system && typeof body.system.uptimeMs === 'number');
  } finally {
    await ctx.close();
  }
});

test('GET /api/commands liefert die Befehlsübersicht', async () => {
  const ctx = await startServer();
  try {
    const response = await fetch(`${ctx.baseUrl}/api/commands`, { headers: authHeaders() });
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.ok, true);
    const names = body.commands.map((command) => command.name);
    assert.deepEqual(names, ['owner', 'ping']);
    const owner = body.commands.find((command) => command.name === 'owner');
    assert.equal(owner.ownerOnly, true);
  } finally {
    await ctx.close();
  }
});

test('GET /api/groups liefert Gruppen inklusive Einstellungen', async () => {
  const ctx = await startServer();
  try {
    ctx.store.updateChat(GROUP_JID, { welcome: { enabled: true } });

    const response = await fetch(`${ctx.baseUrl}/api/groups`, { headers: authHeaders() });
    assert.equal(response.status, 200);
    const body = await response.json();
    const group = body.groups.find((item) => item.jid === GROUP_JID);
    assert.ok(group);
    assert.equal(group.settings.welcome, true);
    assert.equal(group.settings.goodbye, false);
  } finally {
    await ctx.close();
  }
});

test('GET /api/settings enthält keine Secrets', async () => {
  const ctx = await startServer();
  try {
    const response = await fetch(`${ctx.baseUrl}/api/settings`, { headers: authHeaders() });
    assert.equal(response.status, 200);
    const body = await response.json();

    assert.equal(body.bot.version, '4.0.0');
    assert.equal(body.ai.hasApiKey, true);
    assert.equal(body.ai.configured, true);
    assert.equal(body.dashboard.tokenConfigured, true);
    assert.equal(body.dashboard.tokenSource, 'env');
    // Kein Token / API-Key im Payload
    const serialized = JSON.stringify(body);
    assert.ok(!serialized.includes(TOKEN));
    assert.ok(!serialized.includes('apiKey'));
  } finally {
    await ctx.close();
  }
});

test('POST /api/settings setzt Gruppen-Toggles und speichert sie im Store', async () => {
  const ctx = await startServer();
  try {
    const response = await fetch(`${ctx.baseUrl}/api/settings`, {
      method: 'POST',
      headers: { ...authHeaders(), 'Content-Type': 'application/json' },
      body: JSON.stringify({ chatId: GROUP_JID, key: 'welcome', enabled: true }),
    });
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.ok, true);
    assert.equal(body.settings.welcome, true);

    assert.equal(ctx.store.getChat(GROUP_JID).welcome.enabled, true);

    // Abschalten
    const off = await fetch(`${ctx.baseUrl}/api/settings`, {
      method: 'POST',
      headers: { ...authHeaders(), 'Content-Type': 'application/json' },
      body: JSON.stringify({ chatId: GROUP_JID, settings: { welcome: false, antilink: true } }),
    });
    assert.equal(off.status, 200);
    const offBody = await off.json();
    assert.equal(offBody.settings.welcome, false);
    assert.equal(offBody.settings.antilink, true);
    assert.equal(ctx.store.getChat(GROUP_JID).antilink.enabled, true);
  } finally {
    await ctx.close();
  }
});

test('POST /api/settings lehnt ungültige Eingaben ab', async () => {
  const ctx = await startServer();
  try {
    const post = (payload) =>
      fetch(`${ctx.baseUrl}/api/settings`, {
        method: 'POST',
        headers: { ...authHeaders(), 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

    // Keine Gruppen-JID
    assert.equal((await post({ chatId: '4915111111111@s.whatsapp.net', key: 'welcome', enabled: true })).status, 400);
    // Unbekannter Schlüssel
    assert.equal((await post({ chatId: GROUP_JID, key: 'unbekannt', enabled: true })).status, 400);
    // Kein Boolean
    assert.equal((await post({ chatId: GROUP_JID, key: 'welcome', enabled: 'ja' })).status, 400);
    // Keine Einstellung
    assert.equal((await post({ chatId: GROUP_JID })).status, 400);
  } finally {
    await ctx.close();
  }
});

test('GET /api/activity und /api/errors liefern die Puffer', async () => {
  const ctx = await startServer();
  try {
    ctx.telemetry.recordActivity({ type: 'command', chatId: GROUP_JID, command: 'ping', ok: true });
    ctx.telemetry.recordError({ scope: 'command', message: 'Testfehler', chatId: GROUP_JID });

    const activity = await (await fetch(`${ctx.baseUrl}/api/activity?limit=10`, { headers: authHeaders() })).json();
    assert.equal(activity.ok, true);
    assert.ok(activity.activity.length >= 1);
    assert.equal(activity.activity[0].command, 'ping');

    const errors = await (await fetch(`${ctx.baseUrl}/api/errors?limit=10`, { headers: authHeaders() })).json();
    assert.equal(errors.ok, true);
    assert.ok(errors.errors.length >= 1);
    assert.equal(errors.errors[0].message, 'Testfehler');
  } finally {
    await ctx.close();
  }
});

/* -------------------------------------------------------------------------- */
/*  Sicherheit                                                                */
/* -------------------------------------------------------------------------- */

test('API-Antworten enthalten Sicherheitsheader', async () => {
  const ctx = await startServer();
  try {
    const response = await fetch(`${ctx.baseUrl}/api/overview`, { headers: authHeaders() });
    assert.match(response.headers.get('content-security-policy') || '', /default-src 'self'/);
    assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(response.headers.get('x-frame-options'), 'DENY');
    assert.equal(response.headers.get('referrer-policy'), 'no-referrer');
  } finally {
    await ctx.close();
  }
});

test('Pfad-Traversal wird blockiert', async () => {
  const ctx = await startServer();
  try {
    const attempts = ['/../package.json', '/..%2fpackage.json', '/%2e%2e/package.json'];
    for (const attempt of attempts) {
      const response = await fetch(`${ctx.baseUrl}${attempt}`);
      assert.ok([403, 404].includes(response.status), `${attempt} → ${response.status}`);
      const text = await response.text();
      assert.ok(!text.includes('"dependencies"'), 'package.json darf nicht ausgeliefert werden');
    }
  } finally {
    await ctx.close();
  }
});

test('Login-Rate-Limit greift nach zu vielen Fehlversuchen', async () => {
  const ctx = await startServer();
  try {
    let lastStatus = 0;
    for (let i = 0; i < 12; i += 1) {
      const response = await fetch(`${ctx.baseUrl}/api/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: `falsch-${i}` }),
      });
      lastStatus = response.status;
      if (lastStatus === 429) break;
    }
    assert.equal(lastStatus, 429);
  } finally {
    await ctx.close();
  }
});

/* -------------------------------------------------------------------------- */
/*  Statische Dateien                                                         */
/* -------------------------------------------------------------------------- */

test('Dashboard-HTML und Assets werden ausgeliefert', async () => {
  const ctx = await startServer();
  try {
    const html = await fetch(`${ctx.baseUrl}/`);
    assert.equal(html.status, 200);
    assert.match(html.headers.get('content-type') || '', /text\/html/);
    const body = await html.text();
    assert.match(body, /SyrakBot Control Center/);
    assert.match(body, /app\.js/);

    const css = await fetch(`${ctx.baseUrl}/style.css`);
    assert.equal(css.status, 200);
    assert.match(css.headers.get('content-type') || '', /text\/css/);

    const js = await fetch(`${ctx.baseUrl}/app.js`);
    assert.equal(js.status, 200);
    assert.match(js.headers.get('content-type') || '', /javascript/);
  } finally {
    await ctx.close();
  }
});

/* -------------------------------------------------------------------------- */
/*  SSE                                                                       */
/* -------------------------------------------------------------------------- */

test('SSE-Stream sendet initial einen Snapshot und danach Live-Events', async () => {
  const ctx = await startServer();
  try {
    const controller = new AbortController();
    const response = await fetch(`${ctx.baseUrl}/api/stream`, {
      headers: authHeaders(),
      signal: controller.signal,
    });
    assert.equal(response.status, 200);
    assert.match(response.headers.get('content-type') || '', /text\/event-stream/);

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';

    async function readUntil(needle) {
      const deadline = Date.now() + 3000;
      while (Date.now() < deadline) {
        if (buffer.includes(needle)) return true;
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
      }
      return buffer.includes(needle);
    }

    assert.equal(await readUntil('event: snapshot'), true, 'Snapshot-Event fehlt');

    ctx.telemetry.recordActivity({ type: 'command', chatId: GROUP_JID, command: 'ping', ok: true });
    assert.equal(await readUntil('event: activity'), true, 'Activity-Event fehlt');

    controller.abort();
    try {
      await reader.cancel();
    } catch {
      /* ignorieren */
    }
  } finally {
    await ctx.close();
  }
});

/* -------------------------------------------------------------------------- */
/*  Token-Erzeugung                                                           */
/* -------------------------------------------------------------------------- */

test('Ohne Token in der Konfiguration wird ein Token in Datei (0600) erzeugt', async () => {
  const ctx = await startServer({ token: '' });
  try {
    const tokenFile = ctx.tokenFile;
    assert.ok(fs.existsSync(tokenFile), 'Token-Datei fehlt');

    const token = fs.readFileSync(tokenFile, 'utf8').trim();
    assert.ok(token.length >= 32);

    const mode = fs.statSync(tokenFile).mode & 0o777;
    assert.equal(mode, 0o600);

    const status = ctx.server.getStatus();
    assert.equal(status.tokenSource, 'file');
    assert.equal(status.tokenConfigured, true);

    // Mit dem erzeugten Token ist ein Login möglich
    const login = await fetch(`${ctx.baseUrl}/api/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token }),
    });
    assert.equal(login.status, 200);
  } finally {
    await ctx.close();
  }
});

test('Deaktiviertes Dashboard startet nicht', async () => {
  const dir = makeTempDir();
  const server = createDashboardServer({
    config: { stateFile: path.join(dir, 'state.json'), dashboard: { enabled: false } },
    enabled: false,
    port: 0,
    tokenFile: path.join(dir, 'token'),
  });
  try {
    const started = await server.start();
    assert.equal(started, null);
    assert.equal(server.getStatus().running, false);
  } finally {
    await server.stop();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
