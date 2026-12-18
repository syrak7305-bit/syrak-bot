'use strict';

/**
 * ============================================================================
 *  SyrakBot 4.0 – Control Center (Dashboard-Server)
 * ============================================================================
 *
 *  Ein eigener HTTP-Server nur mit Node-Bordmitteln (http, fs, crypto) –
 *  bewusst ohne Express o. Ä., damit SyrakBot auch auf Termux/Android ohne
 *  zusätzliche Abhängigkeiten läuft.
 *
 *  Sicherheit:
 *    - Token-Pflicht für alle /api/*-Endpunkte (außer /api/health und Login).
 *    - Token aus `DASHBOARD_TOKEN` oder automatisch erzeugt und in
 *      `data/dashboard-token` (0600) gespeichert. Wird nie geloggt.
 *    - Login per HttpOnly-Cookie (SameSite=Strict) oder Bearer-Header.
 *    - Rate-Limit gegen Passwort-Raten und allgemeine Überlastung.
 *    - Security-Header (CSP, X-Frame-Options, nosniff, Referrer-Policy).
 *    - Keine CORS-Freigabe – das Dashboard ist same-origin.
 *    - Static-Files nur aus dem `dashboard/`-Ordner, kein Path-Traversal.
 *
 *  Endpunkte:
 *    GET  /api/health          öffentlich, minimale Info
 *    POST /api/login           {token} → Cookie
 *    POST /api/logout          Cookie löschen
 *    GET  /api/overview        Verbindung, Statistiken, System, AI, Verlauf
 *    GET  /api/groups          aktive Gruppen + Einstellungen
 *    GET  /api/commands        Befehlsübersicht
 *    GET  /api/activity        letzte Aktivitäten
 *    GET  /api/errors          Fehlerprotokoll
 *    GET  /api/settings        Einstellungen (ohne Secrets)
 *    POST /api/settings        Gruppen-Toggles ändern (persistiert im Store)
 *    GET  /api/stream          Server-Sent-Events (Live-Updates)
 */

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const DASHBOARD_DIR = path.join(__dirname, '..', '..', 'dashboard');

/** MIME-Typen für die statischen Dateien */
const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};

/** Erlaubte Gruppen-Toggles im Dashboard (gleiche Schlüssel wie !settings) */
const GROUP_TOGGLES = {
  welcome: {
    read: (chat) => chat.welcome?.enabled === true,
    write: (chat, enabled) => ({ welcome: { ...(chat.welcome || {}), enabled } }),
  },
  goodbye: {
    read: (chat) => chat.goodbye?.enabled === true,
    write: (chat, enabled) => ({ goodbye: { ...(chat.goodbye || {}), enabled } }),
  },
  antilink: {
    read: (chat) => chat.antilink?.enabled === true,
    write: (chat, enabled) => ({ antilink: { ...(chat.antilink || {}), enabled } }),
  },
  chatMode: {
    read: (chat) => chat.chatMode === true,
    write: (chat, enabled) => ({ chatMode: enabled }),
  },
};

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'Permissions-Policy': 'geolocation=(), microphone=(), camera=()',
  'Content-Security-Policy':
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; font-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
};

const BODY_LIMIT = 64 * 1024;
const RATE_LIMIT = { windowMs: 60_000, maxRequests: 600, maxAuthFailures: 10 };

/* -------------------------------------------------------------------------- */
/*  Kleine Helfer                                                            */
/* -------------------------------------------------------------------------- */

/**
 * Zeitkonstanter Token-Vergleich.
 *
 * @param {string} a
 * @param {string} b
 * @returns {boolean}
 */
function safeEqual(a, b) {
  const textA = String(a == null ? '' : a);
  const textB = String(b == null ? '' : b);
  if (textA.length === 0 || textB.length === 0) return false;
  const bufferA = Buffer.from(textA);
  const bufferB = Buffer.from(textB);
  if (bufferA.length !== bufferB.length) return false;
  return crypto.timingSafeEqual(bufferA, bufferB);
}

/**
 * Parst den Cookie-Header.
 *
 * @param {string} header
 * @returns {Record<string, string>}
 */
function parseCookies(header) {
  const cookies = {};
  if (!header) return cookies;

  for (const part of String(header).split(';')) {
    const index = part.indexOf('=');
    if (index === -1) continue;
    const key = part.slice(0, index).trim();
    const value = part.slice(index + 1).trim();
    if (key) cookies[key] = decodeURIComponent(value);
  }
  return cookies;
}

/**
 * Sliding-Window-Rate-Limit (einfach, in-memory).
 *
 * @param {Map<string, {count:number, resetAt:number}>} buckets
 * @param {string} key
 * @param {number} limit
 * @param {number} windowMs
 * @returns {boolean}
 */
function allow(buckets, key, limit, windowMs) {
  const now = Date.now();
  const entry = buckets.get(key);

  if (!entry || entry.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }

  entry.count += 1;
  return entry.count <= limit;
}

/**
 * Räumt abgelaufene Rate-Limit-Einträge auf.
 *
 * @param {Map<string, {count:number, resetAt:number}>} buckets
 */
function cleanupBuckets(buckets) {
  const now = Date.now();
  for (const [key, entry] of buckets) {
    if (entry.resetAt <= now) buckets.delete(key);
  }
}

/* -------------------------------------------------------------------------- */
/*  Server                                                                    */
/* -------------------------------------------------------------------------- */

/**
 * Erzeugt den Dashboard-Server.
 *
 * @param {object} options
 * @param {object} options.config
 * @param {object} [options.logger]
 * @param {object} [options.store]
 * @param {object} [options.telemetry]
 * @param {object} [options.ai]
 * @param {() => object} [options.getStats]
 * @param {() => Map<string, object>} [options.getCommands]
 * @param {() => object[]} [options.getGroups]
 * @param {boolean} [options.enabled]
 * @param {string} [options.host]
 * @param {number} [options.port]
 * @param {number} [options.streamIntervalMs]
 * @param {string} [options.staticDir]
 * @param {string} [options.tokenFile]
 */
function createDashboardServer(options = {}) {
  const config = options.config || {};
  const logger = options.logger || null;
  const store = options.store || null;
  const telemetry = options.telemetry || null;
  const ai = options.ai || null;
  const getStats = options.getStats || (() => ({}));
  const getCommands = options.getCommands || (() => new Map());
  const getGroups = options.getGroups || (() => (telemetry ? telemetry.getGroups() : []));

  // 5.0-Dienste (alle optional – das Dashboard läuft auch ohne sie)
  const automations = options.automations || null;
  const intelligence = options.intelligence || null;
  const groupsService = options.groups || null;
  const gamecenter = options.gamecenter || null;
  const modules = options.modules || null;
  const backup = options.backup || null;

  const dashboardConfig = config.dashboard || {};
  const enabled = options.enabled !== undefined ? options.enabled : dashboardConfig.enabled !== false;
  const host = options.host || dashboardConfig.host || '127.0.0.1';
  const requestedPort = options.port !== undefined ? options.port : dashboardConfig.port ?? 3000;
  const streamIntervalMs = Math.max(500, Number(options.streamIntervalMs || dashboardConfig.streamIntervalMs) || 2000);
  const staticDir = path.resolve(options.staticDir || DASHBOARD_DIR);
  const dataDir = path.dirname(config.stateFile || path.join(process.cwd(), 'data', 'state.json'));
  const tokenFile = options.tokenFile || path.join(dataDir, 'dashboard-token');

  let token = '';
  let tokenSource = 'none';
  let server = null;
  let port = null;
  let streamTimer = null;
  let sampleTimer = null;
  let unsubscribeTelemetry = null;

  /** @type {Set<import('node:http').ServerResponse>} */
  const sseClients = new Set();
  const requestBuckets = new Map();
  const authBuckets = new Map();

  /* --------------------------- Token ------------------------------------ */

  /**
   * Ermittelt das Dashboard-Token: Env → Datei → neu erzeugen.
   *
   * @returns {string}
   */
  function resolveToken() {
    const fromEnv = String(dashboardConfig.token || '').trim();
    if (fromEnv) {
      token = fromEnv;
      tokenSource = 'env';
      return token;
    }

    try {
      if (fs.existsSync(tokenFile)) {
        const existing = fs.readFileSync(tokenFile, 'utf8').trim();
        if (existing.length >= 16) {
          token = existing;
          tokenSource = 'file';
          return token;
        }
      }
    } catch {
      /* ignorieren – unten wird neu erzeugt */
    }

    const generated = crypto.randomBytes(24).toString('hex');

    try {
      fs.mkdirSync(path.dirname(tokenFile), { recursive: true });
      fs.writeFileSync(tokenFile, `${generated}\n`, { mode: 0o600 });
      try {
        fs.chmodSync(tokenFile, 0o600);
      } catch {
        /* auf exotischen Dateisystemen nicht möglich */
      }
      tokenSource = 'file';
    } catch (error) {
      if (logger && typeof logger.warn === 'function') {
        logger.warn({ err: error }, 'Dashboard-Token konnte nicht gespeichert werden');
      }
      tokenSource = 'memory';
    }

    token = generated;
    return token;
  }

  /**
   * Liest das Token aus Authorization-Header oder Cookie.
   *
   * @param {import('node:http').IncomingMessage} req
   * @returns {string}
   */
  function providedToken(req) {
    const authorization = req.headers.authorization || '';
    if (authorization.startsWith('Bearer ')) return authorization.slice(7).trim();

    const cookies = parseCookies(req.headers.cookie || '');
    if (cookies.syrak_dashboard) return cookies.syrak_dashboard;

    return '';
  }

  /**
   * @param {import('node:http').IncomingMessage} req
   * @returns {boolean}
   */
  function isAuthorized(req) {
    const provided = providedToken(req);
    return Boolean(provided) && Boolean(token) && safeEqual(provided, token);
  }

  /* --------------------------- HTTP-Helfer ------------------------------- */

  /**
   * @param {import('node:http').ServerResponse} res
   * @param {number} status
   * @param {object} payload
   * @param {Record<string, string>} [extraHeaders]
   */
  function sendJson(res, status, payload, extraHeaders = {}) {
    const body = JSON.stringify(payload);
    res.writeHead(status, {
      ...SECURITY_HEADERS,
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Length': Buffer.byteLength(body),
      'Cache-Control': 'no-store',
      ...extraHeaders,
    });
    res.end(body);
  }

  /**
   * Liest einen JSON-Body mit Größenlimit.
   *
   * @param {import('node:http').IncomingMessage} req
   * @returns {Promise<object>}
   */
  function readJsonBody(req) {
    return new Promise((resolve, reject) => {
      const chunks = [];
      let size = 0;

      req.on('data', (chunk) => {
        size += chunk.length;
        if (size > BODY_LIMIT) {
          reject(Object.assign(new Error('Body zu groß'), { statusCode: 413 }));
          req.destroy();
          return;
        }
        chunks.push(chunk);
      });

      req.on('end', () => {
        if (chunks.length === 0) {
          resolve({});
          return;
        }
        try {
          const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'));
          resolve(parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {});
        } catch {
          reject(Object.assign(new Error('Ungültiges JSON'), { statusCode: 400 }));
        }
      });

      req.on('error', (error) => reject(error));
    });
  }

  /* --------------------------- Daten ------------------------------------ */

  /**
   * Befehlsübersicht ohne Funktionen.
   *
   * @returns {object[]}
   */
  /**
   * Gespeicherte Befehls-Einstellungen (deaktivierte Befehle).
   *
   * @returns {{disabled: string[]}}
   */
  function commandSettings() {
    const raw = store && typeof store.getMeta === 'function' ? store.getMeta('commandSettings') : null;
    const disabled = raw && Array.isArray(raw.disabled) ? raw.disabled.filter((n) => typeof n === 'string') : [];
    return { disabled };
  }

  /**
   * Befehlsübersicht ohne Funktionen.
   *
   * @returns {object[]}
   */
  function commandList() {
    const registry = getCommands();
    const list = [];
    const { disabled } = commandSettings();
    const stats = getStats() || {};
    const byCommand = stats.byCommand && typeof stats.byCommand === 'object' ? stats.byCommand : {};

    if (registry && typeof registry.values === 'function') {
      for (const command of registry.values()) {
        if (!command || !command.name) continue;
        list.push({
          name: command.name,
          aliases: Array.isArray(command.aliases) ? command.aliases : [],
          description: command.description || '',
          usage: command.usage || '',
          category: command.category || 'Allgemein',
          adminOnly: Boolean(command.adminOnly),
          ownerOnly: Boolean(command.ownerOnly),
          groupOnly: Boolean(command.groupOnly),
          botAdminOnly: Boolean(command.botAdminOnly),
          enabled: !disabled.includes(command.name),
          uses: Number(byCommand[command.name]) || 0,
        });
      }
    }

    return list.sort((a, b) => a.name.localeCompare(b.name, 'de'));
  }

  /**
   * Schaltet einen Befehl global ein oder aus (persistiert im Store).
   *
   * @param {object} body
   * @returns {{ok: boolean, status: number, error?: string, name?: string, enabled?: boolean}}
   */
  function applyCommandToggle(body) {
    if (!store || typeof store.setMeta !== 'function') {
      return { ok: false, status: 503, error: 'Kein Store verfügbar.' };
    }

    const name = String(body.name || '').trim().toLowerCase();
    if (!name) return { ok: false, status: 400, error: 'Befehlsname fehlt.' };
    if (typeof body.enabled !== 'boolean') {
      return { ok: false, status: 400, error: 'Wert für enabled muss true oder false sein.' };
    }

    const registry = getCommands();
    const command = registry && typeof registry.get === 'function' ? registry.get(name) : null;
    if (!command) return { ok: false, status: 404, error: `Unbekannter Befehl: ${name}` };

    const { disabled } = commandSettings();
    const next = new Set(disabled);
    if (body.enabled) next.delete(command.name);
    else next.add(command.name);

    store.setMeta('commandSettings', { disabled: [...next].sort() });

    if (logger && typeof logger.info === 'function') {
      logger.info({ command: command.name, enabled: body.enabled }, 'Dashboard: Befehl umgeschaltet');
    }

    return { ok: true, status: 200, name: command.name, enabled: body.enabled };
  }

  /**
   * Gruppen inklusive gespeicherter Einstellungen.
   *
   * @returns {object[]}
   */
  function groupList() {
    const groups = Array.isArray(getGroups()) ? getGroups() : [];

    return groups.map((group) => {
      const chat = store ? store.getChat(group.jid) : {};
      const settings = {};
      for (const [key, toggle] of Object.entries(GROUP_TOGGLES)) {
        settings[key] = toggle.read(chat);
      }
      return { ...group, settings };
    });
  }

  /**
   * Einstellungsübersicht ohne Secrets.
   *
   * @returns {object}
   */
  function settingsPayload() {
    return {
      bot: {
        name: config.botName || 'SyrakBot',
        prefix: config.prefix || '!',
        version: config.version || 'unbekannt',
        description: config.description || '',
        repoUrl: config.repoUrl || '',
      },
      ai: ai && typeof ai.getSettings === 'function' ? ai.getSettings() : null,
      dashboard: {
        enabled,
        host,
        port: port || requestedPort,
        streamIntervalMs,
        tokenConfigured: Boolean(token),
        tokenSource,
      },
      toggles: Object.keys(GROUP_TOGGLES),
      groups: groupList(),
    };
  }

  /**
   * Kompletter Übersichts-Snapshot für /api/overview und SSE.
   *
   * @returns {object}
   */
  function overviewPayload() {
    const stats = getStats() || {};
    const base = telemetry
      ? telemetry.snapshot({
          stats,
          version: config.version,
          botName: config.botName,
          ai: ai && typeof ai.getSettings === 'function' ? ai.getSettings() : null,
          dashboard: {
            enabled,
            host,
            port: port || requestedPort,
            streamIntervalMs,
            tokenConfigured: Boolean(token),
          },
        })
      : {
          generatedAt: Date.now(),
          version: config.version || 'unbekannt',
          botName: config.botName || 'SyrakBot',
          connection: { state: 'unknown' },
          stats: { messages: 0, commands: 0, errors: 0, byCommand: {}, since: Date.now(), ...stats },
          system: null,
          groups: [],
          activity: [],
          errors: [],
          history: [],
          ai: null,
          dashboard: null,
        };

    return {
      ...base,
      groups: groupList(),
      commandCount: commandList().length,
    };
  }

  /* --------------------------- Settings POST ----------------------------- */

  /**
   * Wendet Gruppen-Toggles an.
   *
   * @param {object} body
   * @returns {{ok: boolean, status: number, error?: string, chatId?: string, settings?: object}}
   */
  function applySettings(body) {
    if (!store) return { ok: false, status: 503, error: 'Kein Store verfügbar.' };

    const chatId = String(body.chatId || '').trim();
    if (!chatId.endsWith('@g.us')) {
      return { ok: false, status: 400, error: 'chatId muss eine Gruppen-JID sein.' };
    }

    let changes = {};
    if (body.settings && typeof body.settings === 'object' && !Array.isArray(body.settings)) {
      changes = body.settings;
    } else if (typeof body.key === 'string') {
      changes = { [body.key]: body.enabled };
    }

    const applied = [];
    let patch = {};

    for (const [key, value] of Object.entries(changes)) {
      const toggle = GROUP_TOGGLES[key];
      if (!toggle) return { ok: false, status: 400, error: `Unbekannte Einstellung: ${key}` };
      if (typeof value !== 'boolean') {
        return { ok: false, status: 400, error: `Wert für ${key} muss true oder false sein.` };
      }
      patch = { ...patch, ...toggle.write(store.getChat(chatId), value) };
      applied.push(key);
    }

    if (applied.length === 0) {
      return { ok: false, status: 400, error: 'Keine Einstellung übergeben.' };
    }

    const updated = store.updateChat(chatId, patch);
    const settings = {};
    for (const key of Object.keys(GROUP_TOGGLES)) settings[key] = GROUP_TOGGLES[key].read(updated);

    if (logger && typeof logger.info === 'function') {
      logger.info({ chatId, applied }, 'Dashboard: Gruppeneinstellungen geändert');
    }

    return { ok: true, status: 200, chatId, settings };
  }

  /* --------------------------- Static ------------------------------------ */

  /**
   * Liefert eine statische Datei aus dem Dashboard-Ordner.
   *
   * @param {import('node:http').IncomingMessage} req
   * @param {import('node:http').ServerResponse} res
   * @param {string} pathname
   */
  function serveStatic(req, res, pathname) {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      sendJson(res, 405, { ok: false, error: 'Methode nicht erlaubt.' });
      return;
    }

    const relative = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
    const filePath = path.resolve(staticDir, relative);

    // Path-Traversal verhindern
    if (filePath !== staticDir && !filePath.startsWith(`${staticDir}${path.sep}`)) {
      sendJson(res, 403, { ok: false, error: 'Zugriff verweigert.' });
      return;
    }

    // Keine versteckten Dateien
    if (path.basename(filePath).startsWith('.')) {
      sendJson(res, 404, { ok: false, error: 'Nicht gefunden.' });
      return;
    }

    let stat;
    try {
      stat = fs.statSync(filePath);
    } catch {
      sendJson(res, 404, { ok: false, error: 'Nicht gefunden.' });
      return;
    }

    if (!stat.isFile()) {
      sendJson(res, 404, { ok: false, error: 'Nicht gefunden.' });
      return;
    }

    const extension = path.extname(filePath).toLowerCase();
    const contentType = MIME_TYPES[extension] || 'application/octet-stream';

    res.writeHead(200, {
      ...SECURITY_HEADERS,
      'Content-Type': contentType,
      'Content-Length': stat.size,
      'Cache-Control': extension === '.html' ? 'no-cache' : 'public, max-age=300',
    });

    if (req.method === 'HEAD') {
      res.end();
      return;
    }

    fs.createReadStream(filePath).pipe(res);
  }

  /* --------------------------- SSE --------------------------------------- */

  /**
   * Öffnet einen SSE-Stream.
   *
   * @param {import('node:http').IncomingMessage} req
   * @param {import('node:http').ServerResponse} res
   */
  function openStream(req, res) {
    res.writeHead(200, {
      ...SECURITY_HEADERS,
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });

    res.write('retry: 3000\n\n');
    res.write(`event: snapshot\ndata: ${JSON.stringify(overviewPayload())}\n\n`);

    sseClients.add(res);

    req.on('close', () => {
      sseClients.delete(res);
    });
  }

  /**
   * Sendet ein Event an alle SSE-Clients.
   *
   * @param {string} event
   * @param {any} data
   */
  function broadcast(event, data) {
    if (sseClients.size === 0) return;
    const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;

    for (const client of sseClients) {
      try {
        client.write(payload);
      } catch {
        sseClients.delete(client);
      }
    }
  }

  function takeSample() {
    if (!telemetry || typeof telemetry.sample !== 'function') return;
    try {
      telemetry.sample(getStats() || {});
    } catch (error) {
      if (logger && typeof logger.debug === 'function') {
        logger.debug({ err: error }, 'Telemetrie-Probe fehlgeschlagen');
      }
    }
  }

  function startSampleTimer() {
    if (sampleTimer) return;
    takeSample();
    sampleTimer = setInterval(takeSample, Math.max(streamIntervalMs, 2000));
    if (typeof sampleTimer.unref === 'function') sampleTimer.unref();
  }

  function startStreamTimer() {
    if (streamTimer) return;

    streamTimer = setInterval(() => {
      if (sseClients.size === 0) return;
      try {
        broadcast('snapshot', overviewPayload());
      } catch (error) {
        if (logger && typeof logger.debug === 'function') {
          logger.debug({ err: error }, 'SSE-Snapshot fehlgeschlagen');
        }
      }
    }, streamIntervalMs);

    if (typeof streamTimer.unref === 'function') streamTimer.unref();
  }

  /* --------------------------- Router ------------------------------------ */

  /**
   * Verarbeitet eine Anfrage.
   *
   * @param {import('node:http').IncomingMessage} req
   * @param {import('node:http').ServerResponse} res
   */
  async function handle(req, res) {
    const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    const pathname = decodeURIComponent(url.pathname);
    const method = req.method || 'GET';
    const ip = req.socket?.remoteAddress || 'unknown';

    // Allgemeines Rate-Limit
    if (!allow(requestBuckets, ip, RATE_LIMIT.maxRequests, RATE_LIMIT.windowMs)) {
      sendJson(res, 429, { ok: false, error: 'Zu viele Anfragen. Bitte kurz warten.' });
      return;
    }

    // ---- Öffentliche Endpunkte -------------------------------------------
    if (pathname === '/api/health' && method === 'GET') {
      sendJson(res, 200, {
        ok: true,
        name: config.botName || 'SyrakBot',
        version: config.version || 'unbekannt',
        dashboard: true,
      });
      return;
    }

    if (pathname === '/api/login' && method === 'POST') {
      if (!allow(authBuckets, ip, RATE_LIMIT.maxAuthFailures, RATE_LIMIT.windowMs)) {
        sendJson(res, 429, { ok: false, error: 'Zu viele Login-Versuche. Bitte kurz warten.' });
        return;
      }

      let body;
      try {
        body = await readJsonBody(req);
      } catch (error) {
        sendJson(res, error.statusCode || 400, { ok: false, error: error.message });
        return;
      }

      if (!token || !body.token || !safeEqual(body.token, token)) {
        sendJson(res, 401, { ok: false, error: 'Ungültiges Token.' });
        return;
      }

      const cookie = `syrak_dashboard=${encodeURIComponent(token)}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${60 * 60 * 24 * 7}`;
      sendJson(res, 200, { ok: true }, { 'Set-Cookie': cookie });
      return;
    }

    if (pathname === '/api/logout' && method === 'POST') {
      sendJson(
        res,
        200,
        { ok: true },
        { 'Set-Cookie': 'syrak_dashboard=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0' },
      );
      return;
    }

    // ---- Ab hier: Auth erforderlich --------------------------------------
    if (pathname.startsWith('/api/')) {
      if (!isAuthorized(req)) {
        sendJson(res, 401, { ok: false, error: 'Nicht angemeldet.' });
        return;
      }
    }

    if (pathname === '/api/overview' && method === 'GET') {
      sendJson(res, 200, { ok: true, ...overviewPayload() });
      return;
    }

    if (pathname === '/api/groups' && method === 'GET') {
      sendJson(res, 200, { ok: true, groups: groupList() });
      return;
    }

    if (pathname === '/api/commands' && method === 'GET') {
      sendJson(res, 200, { ok: true, commands: commandList() });
      return;
    }

    if (pathname === '/api/commands/toggle' && method === 'POST') {
      let body;
      try {
        body = await readJsonBody(req);
      } catch (error) {
        sendJson(res, error.statusCode || 400, { ok: false, error: error.message });
        return;
      }
      const result = applyCommandToggle(body);
      if (!result.ok) {
        sendJson(res, result.status, { ok: false, error: result.error });
        return;
      }
      sendJson(res, 200, { ok: true, name: result.name, enabled: result.enabled });
      return;
    }

    /* ---- Automation Manager --------------------------------------------- */

    if (pathname === '/api/automations' && method === 'GET') {
      if (!automations) {
        sendJson(res, 503, { ok: false, error: 'Automatisierungsdienst nicht verfügbar.' });
        return;
      }
      const chatId = url.searchParams.get('chatId') || null;
      sendJson(res, 200, {
        ok: true,
        tasks: automations.list(chatId),
        history: automations.getHistory(chatId, 50),
      });
      return;
    }

    if (pathname === '/api/automations' && method === 'POST') {
      if (!automations) {
        sendJson(res, 503, { ok: false, error: 'Automatisierungsdienst nicht verfügbar.' });
        return;
      }
      let body;
      try {
        body = await readJsonBody(req);
      } catch (error) {
        sendJson(res, error.statusCode || 400, { ok: false, error: error.message });
        return;
      }
      const result = automations.create(body);
      if (!result.ok) {
        sendJson(res, 400, { ok: false, error: result.error });
        return;
      }
      sendJson(res, 200, { ok: true, task: result.task });
      return;
    }

    if (pathname === '/api/automations/toggle' && method === 'POST') {
      if (!automations) {
        sendJson(res, 503, { ok: false, error: 'Automatisierungsdienst nicht verfügbar.' });
        return;
      }
      let body;
      try {
        body = await readJsonBody(req);
      } catch (error) {
        sendJson(res, error.statusCode || 400, { ok: false, error: error.message });
        return;
      }
      const result = automations.toggle(String(body.id || ''), body.enabled === true);
      if (!result.ok) {
        sendJson(res, 404, { ok: false, error: result.error });
        return;
      }
      sendJson(res, 200, { ok: true, task: result.task });
      return;
    }

    if (pathname === '/api/automations/delete' && method === 'POST') {
      if (!automations) {
        sendJson(res, 503, { ok: false, error: 'Automatisierungsdienst nicht verfügbar.' });
        return;
      }
      let body;
      try {
        body = await readJsonBody(req);
      } catch (error) {
        sendJson(res, error.statusCode || 400, { ok: false, error: error.message });
        return;
      }
      const result = automations.remove(String(body.id || ''));
      if (!result.ok) {
        sendJson(res, 404, { ok: false, error: result.error });
        return;
      }
      sendJson(res, 200, { ok: true });
      return;
    }

    if (pathname === '/api/automations/run' && method === 'POST') {
      if (!automations) {
        sendJson(res, 503, { ok: false, error: 'Automatisierungsdienst nicht verfügbar.' });
        return;
      }
      let body;
      try {
        body = await readJsonBody(req);
      } catch (error) {
        sendJson(res, error.statusCode || 400, { ok: false, error: error.message });
        return;
      }
      const id = String(body.id || '');
      const result = await automations.runNow(id);
      if (!result.ok) {
        const status = result.error === 'Automatisierung nicht gefunden.' ? 404 : 400;
        sendJson(res, status, { ok: false, error: result.error });
        return;
      }
      sendJson(res, 200, { ok: true, executed: result.executed });
      return;
    }

    /* ---- AI Manager ----------------------------------------------------- */

    if (pathname === '/api/ai' && method === 'GET') {
      const status = intelligence && typeof intelligence.aiStatus === 'function' ? intelligence.aiStatus() : null;
      const insights = intelligence && typeof intelligence.insights === 'function' ? intelligence.insights() : null;
      sendJson(res, 200, {
        ok: true,
        status,
        insights,
        settings: ai && typeof ai.getSettings === 'function' ? ai.getSettings() : null,
      });
      return;
    }

    /* ---- System Manager ------------------------------------------------- */

    if (pathname === '/api/system' && method === 'GET') {
      sendJson(res, 200, {
        ok: true,
        modules: modules && typeof modules.status === 'function' ? modules.status() : [],
        backups: backup && typeof backup.listBackups === 'function' ? backup.listBackups() : [],
        database: backup && typeof backup.getDatabaseInfo === 'function' ? backup.getDatabaseInfo() : null,
        diagnose: intelligence && typeof intelligence.diagnose === 'function' ? intelligence.diagnose() : null,
        commandSettings: commandSettings(),
      });
      return;
    }

    if (pathname === '/api/system/backup' && method === 'POST') {
      if (!backup) {
        sendJson(res, 503, { ok: false, error: 'Backup-Dienst nicht verfügbar.' });
        return;
      }
      const result = backup.createBackup('dashboard');
      if (!result.ok) {
        sendJson(res, 500, { ok: false, error: result.error || 'Backup fehlgeschlagen.' });
        return;
      }
      sendJson(res, 200, { ok: true, backup: { name: result.name, size: result.size, createdAt: result.createdAt } });
      return;
    }

    if (pathname === '/api/system/modules/toggle' && method === 'POST') {
      if (!modules) {
        sendJson(res, 503, { ok: false, error: 'Modul-Registry nicht verfügbar.' });
        return;
      }
      let body;
      try {
        body = await readJsonBody(req);
      } catch (error) {
        sendJson(res, error.statusCode || 400, { ok: false, error: error.message });
        return;
      }
      const id = String(body.id || '');
      const result = body.enabled === true ? modules.enable(id) : modules.disable(id);
      if (!result.ok) {
        sendJson(res, 400, { ok: false, error: result.error });
        return;
      }
      sendJson(res, 200, { ok: true, id, enabled: body.enabled === true });
      return;
    }

    if (pathname === '/api/system/modules/reload' && method === 'POST') {
      if (!modules) {
        sendJson(res, 503, { ok: false, error: 'Modul-Registry nicht verfügbar.' });
        return;
      }
      let body;
      try {
        body = await readJsonBody(req);
      } catch (error) {
        sendJson(res, error.statusCode || 400, { ok: false, error: error.message });
        return;
      }
      const id = String(body.id || '');
      const result = await modules.reload(id);
      if (!result.ok) {
        sendJson(res, 400, { ok: false, error: result.error });
        return;
      }
      sendJson(res, 200, { ok: true, id });
      return;
    }

    /* ---- Game Center ---------------------------------------------------- */

    if (pathname === '/api/gamecenter' && method === 'GET') {
      if (!gamecenter) {
        sendJson(res, 503, { ok: false, error: 'Game Center nicht verfügbar.' });
        return;
      }
      sendJson(res, 200, {
        ok: true,
        season: gamecenter.getSeason(),
        leaderboard: gamecenter.getLeaderboard(10),
      });
      return;
    }

    if (pathname === '/api/activity' && method === 'GET') {
      const limit = Number(url.searchParams.get('limit')) || 50;
      sendJson(res, 200, {
        ok: true,
        activity: telemetry ? telemetry.getActivity(limit) : [],
      });
      return;
    }

    if (pathname === '/api/errors' && method === 'GET') {
      const limit = Number(url.searchParams.get('limit')) || 50;
      sendJson(res, 200, {
        ok: true,
        errors: telemetry ? telemetry.getErrors(limit) : [],
      });
      return;
    }

    if (pathname === '/api/settings' && method === 'GET') {
      sendJson(res, 200, { ok: true, ...settingsPayload() });
      return;
    }

    if (pathname === '/api/settings' && method === 'POST') {
      let body;
      try {
        body = await readJsonBody(req);
      } catch (error) {
        sendJson(res, error.statusCode || 400, { ok: false, error: error.message });
        return;
      }

      const result = applySettings(body);
      if (!result.ok) {
        sendJson(res, result.status, { ok: false, error: result.error });
        return;
      }

      sendJson(res, 200, { ok: true, chatId: result.chatId, settings: result.settings });
      return;
    }

    if (pathname === '/api/stream' && method === 'GET') {
      openStream(req, res);
      return;
    }

    if (pathname.startsWith('/api/')) {
      sendJson(res, 404, { ok: false, error: 'Unbekannter API-Endpunkt.' });
      return;
    }

    serveStatic(req, res, pathname);
  }

  /* --------------------------- Lifecycle --------------------------------- */

  /**
   * Startet den Server.
   *
   * @returns {Promise<{port: number, url: string}|null>}
   */
  async function start() {
    if (!enabled) {
      if (logger && typeof logger.info === 'function') {
        logger.info('Control Center Dashboard ist deaktiviert (DASHBOARD_ENABLED=false).');
      }
      return null;
    }

    if (server) return { port, url: getUrl() };

    resolveToken();

    server = http.createServer((req, res) => {
      handle(req, res).catch((error) => {
        if (logger && typeof logger.error === 'function') {
          logger.error({ err: error }, 'Dashboard-Anfrage fehlgeschlagen');
        }
        if (!res.headersSent) {
          sendJson(res, 500, { ok: false, error: 'Interner Serverfehler.' });
        } else {
          try {
            res.end();
          } catch {
            /* ignorieren */
          }
        }
      });
    });

    server.keepAliveTimeout = 30_000;

    await new Promise((resolve, reject) => {
      const onError = (error) => reject(error);
      server.once('error', onError);
      server.listen(requestedPort, host, () => {
        server.removeListener('error', onError);
        resolve();
      });
    });

    port = server.address().port;
    startStreamTimer();
    startSampleTimer();

    if (telemetry && typeof telemetry.subscribe === 'function') {
      unsubscribeTelemetry = telemetry.subscribe((event) => {
        broadcast(event.type, event.data);
      });
    }

    if (logger && typeof logger.info === 'function') {
      logger.info({ host, port, tokenSource }, 'Control Center Dashboard gestartet');
    }

    return { port, url: getUrl() };
  }

  /**
   * Stoppt den Server sauber.
   *
   * @returns {Promise<void>}
   */
  async function stop() {
    if (streamTimer) {
      clearInterval(streamTimer);
      streamTimer = null;
    }

    if (sampleTimer) {
      clearInterval(sampleTimer);
      sampleTimer = null;
    }

    if (unsubscribeTelemetry) {
      unsubscribeTelemetry();
      unsubscribeTelemetry = null;
    }

    for (const client of sseClients) {
      try {
        client.end();
      } catch {
        /* ignorieren */
      }
    }
    sseClients.clear();

    cleanupBuckets(requestBuckets);
    cleanupBuckets(authBuckets);

    if (!server) return;

    const active = server;
    server = null;

    await new Promise((resolve) => {
      active.close(() => resolve());
      if (typeof active.closeAllConnections === 'function') {
        active.closeAllConnections();
      }
    });

    port = null;
  }

  /**
   * @returns {string}
   */
  function getUrl() {
    const displayHost = host === '0.0.0.0' || host === '::' ? '127.0.0.1' : host;
    return `http://${displayHost}:${port || requestedPort}`;
  }

  /**
   * Status für !dashboard / Tests.
   *
   * @returns {object}
   */
  function getStatus() {
    return {
      enabled,
      running: Boolean(server),
      host,
      port: port || requestedPort,
      url: getUrl(),
      tokenSource,
      tokenConfigured: Boolean(token),
      streamIntervalMs,
      clients: sseClients.size,
    };
  }

  return {
    start,
    stop,
    handle,
    getUrl,
    getStatus,
    getToken: () => token,
    resolveToken,
    overviewPayload,
    settingsPayload,
    groupList,
    commandList,
    applySettings,
    broadcast,
    tokenFile,
    staticDir,
  };
}

module.exports = {
  createDashboardServer,
  GROUP_TOGGLES,
  SECURITY_HEADERS,
  MIME_TYPES,
  safeEqual,
  parseCookies,
};
