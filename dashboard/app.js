/* ==========================================================================
   SyrakBot 5.0 – Control Center 2.0 Frontend
   Kein Framework, keine externen Abhängigkeiten.
   Ansichten: Dashboard · Command Manager · Automation Manager ·
              AI Manager · System Manager
   ========================================================================== */

(function () {
  'use strict';

  const state = {
    overview: null,
    groups: [],
    commands: [],
    automations: [],
    automationHistory: [],
    ai: null,
    system: null,
    settings: null,
    activity: [],
    errors: [],
    stream: null,
    streamConnected: false,
    view: 'dashboard',
    commandFilter: '',
    commandCategory: '',
  };

  const $ = (id) => document.getElementById(id);

  /* ----------------------------- Formatter ------------------------------- */

  function formatNumber(value) {
    const number = Number(value) || 0;
    return number.toLocaleString('de-DE');
  }

  function formatDuration(ms) {
    const total = Math.max(0, Math.floor((Number(ms) || 0) / 1000));
    const days = Math.floor(total / 86400);
    const hours = Math.floor((total % 86400) / 3600);
    const minutes = Math.floor((total % 3600) / 60);
    const seconds = total % 60;

    if (days > 0) return `${days}T ${hours}Std ${minutes}Min`;
    if (hours > 0) return `${hours}Std ${minutes}Min`;
    if (minutes > 0) return `${minutes}Min ${seconds}Sek`;
    return `${seconds}Sek`;
  }

  function formatBytes(bytes) {
    const value = Number(bytes) || 0;
    if (value < 1024) return `${value} B`;
    const units = ['KB', 'MB', 'GB', 'TB'];
    let size = value / 1024;
    let index = 0;
    while (size >= 1024 && index < units.length - 1) {
      size /= 1024;
      index += 1;
    }
    return `${size.toFixed(size >= 10 ? 0 : 1)} ${units[index]}`;
  }

  function formatTime(timestamp) {
    if (!timestamp) return '—';
    const date = new Date(timestamp);
    if (Number.isNaN(date.getTime())) return '—';
    return date.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  }

  function formatDateTime(timestamp) {
    if (!timestamp) return '—';
    const date = new Date(timestamp);
    if (Number.isNaN(date.getTime())) return '—';
    return date.toLocaleString('de-DE', {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  }

  function escapeHtml(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function toast(message, kind = '') {
    const stack = $('toastStack');
    if (!stack) return;
    const node = document.createElement('div');
    node.className = `toast ${kind}`.trim();
    node.textContent = message;
    stack.appendChild(node);
    setTimeout(() => node.remove(), 4200);
  }

  /* ------------------------------- API ----------------------------------- */

  async function api(path, options = {}) {
    const response = await fetch(path, {
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
      ...options,
    });

    let data = null;
    try {
      data = await response.json();
    } catch {
      data = null;
    }

    if (response.status === 401) {
      showLogin();
      throw new Error('Nicht angemeldet.');
    }

    if (!response.ok) {
      throw new Error((data && data.error) || `Anfrage fehlgeschlagen (${response.status})`);
    }

    return data;
  }

  /* ------------------------------- Auth ---------------------------------- */

  function showLogin() {
    $('loginScreen').hidden = false;
    $('app').hidden = true;
    closeStream();
    const input = $('tokenInput');
    if (input) input.focus();
  }

  function showApp() {
    $('loginScreen').hidden = true;
    $('app').hidden = false;
  }

  async function login(token) {
    const errorBox = $('loginError');
    errorBox.textContent = '';

    try {
      const response = await fetch('/api/login', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token }),
      });
      const data = await response.json().catch(() => null);

      if (!response.ok) {
        errorBox.textContent = (data && data.error) || 'Anmeldung fehlgeschlagen.';
        return;
      }

      $('tokenInput').value = '';
      showApp();
      await loadAll();
      connectStream();
    } catch {
      errorBox.textContent = 'Server nicht erreichbar.';
    }
  }

  async function logout() {
    try {
      await fetch('/api/logout', { method: 'POST', credentials: 'same-origin' });
    } catch {
      /* ignorieren */
    }
    closeStream();
    showLogin();
  }

  /* ------------------------------ Laden ---------------------------------- */

  async function loadAll() {
    try {
      const [overview, commands, settings] = await Promise.all([
        api('/api/overview'),
        api('/api/commands'),
        api('/api/settings'),
      ]);

      state.overview = overview;
      state.commands = Array.isArray(commands.commands) ? commands.commands : [];
      state.settings = settings;
      state.groups = Array.isArray(overview.groups) ? overview.groups : [];
      state.activity = Array.isArray(overview.activity) ? overview.activity : [];
      state.errors = Array.isArray(overview.errors) ? overview.errors : [];

      renderAll();
      await loadViewData(state.view);
    } catch (error) {
      if (error && error.message !== 'Nicht angemeldet.') toast(error.message, 'err');
    }
  }

  async function loadViewData(view) {
    try {
      if (view === 'automations') {
        const data = await api('/api/automations');
        state.automations = Array.isArray(data.tasks) ? data.tasks : [];
        state.automationHistory = Array.isArray(data.history) ? data.history : [];
        renderAutomations();
      } else if (view === 'ai') {
        state.ai = await api('/api/ai');
        renderAi();
      } else if (view === 'system') {
        state.system = await api('/api/system');
        renderSystem();
      }
    } catch (error) {
      if (error && error.message !== 'Nicht angemeldet.') toast(error.message, 'err');
    }
  }

  /* ------------------------------- SSE ----------------------------------- */

  function connectStream() {
    closeStream();
    if (typeof EventSource === 'undefined') return;

    const stream = new EventSource('/api/stream', { withCredentials: true });
    state.stream = stream;

    stream.addEventListener('snapshot', (event) => {
      try {
        const data = JSON.parse(event.data);
        state.overview = data;
        state.groups = Array.isArray(data.groups) ? data.groups : state.groups;
        state.activity = Array.isArray(data.activity) ? data.activity : state.activity;
        state.errors = Array.isArray(data.errors) ? data.errors : state.errors;
        setStreamConnected(true);
        renderDashboard();
        renderConnection();
      } catch {
        /* ignorieren */
      }
    });

    stream.addEventListener('connection', (event) => {
      try {
        const connection = JSON.parse(event.data);
        if (state.overview) state.overview.connection = connection;
        renderConnection();
      } catch {
        /* ignorieren */
      }
    });

    stream.addEventListener('activity', (event) => {
      try {
        const item = JSON.parse(event.data);
        state.activity.unshift(item);
        if (state.activity.length > 250) state.activity.length = 250;
        renderDashboard();
      } catch {
        /* ignorieren */
      }
    });

    stream.addEventListener('error', () => {
      setStreamConnected(false);
    });

    stream.onopen = () => setStreamConnected(true);
  }

  function closeStream() {
    if (state.stream) {
      try {
        state.stream.close();
      } catch {
        /* ignorieren */
      }
      state.stream = null;
    }
    setStreamConnected(false);
  }

  function setStreamConnected(connected) {
    state.streamConnected = connected;
    const dot = $('liveDot');
    const label = $('liveLabel');
    if (dot) dot.className = `live-dot ${connected ? 'on' : 'off'}`;
    if (label) label.textContent = connected ? 'Live verbunden' : 'Nicht verbunden';
  }

  /* --------------------------- Darstellung ------------------------------- */

  function renderAll() {
    renderDashboard();
    renderCommands();
    renderConnection();
    if (state.view === 'automations') renderAutomations();
    if (state.view === 'ai') renderAi();
    if (state.view === 'system') renderSystem();
  }

  function renderConnection() {
    const connection = (state.overview && state.overview.connection) || {};
    const stateName = connection.state || 'unknown';
    const labels = {
      open: 'Verbunden',
      qr: 'QR-Code nötig',
      connecting: 'Verbinde …',
      starting: 'Startet …',
      reconnecting: 'Verbinde neu …',
      closed: 'Getrennt',
      logged_out: 'Abgemeldet',
      error: 'Fehler',
      unknown: 'Unbekannt',
    };

    const badge = $('connectionBadge');
    if (badge) badge.className = `status-badge ${stateName}`;
    const text = $('connectionText');
    if (text) text.textContent = labels[stateName] || stateName;

    const statConnection = $('statConnection');
    if (statConnection) statConnection.textContent = labels[stateName] || stateName;
    const sub = $('statConnectionSub');
    if (sub) sub.textContent = connection.updatedAt ? `Stand ${formatTime(connection.updatedAt)}` : '—';
  }

  function renderDashboard() {
    const overview = state.overview || {};
    const stats = overview.stats || {};
    const system = overview.system || {};

    if (overview.version) {
      const version = $('brandVersion');
      if (version) version.textContent = `v${overview.version}`;
    }
    if (overview.botName) {
      const brand = $('brandName');
      if (brand) brand.textContent = overview.botName;
    }

    const set = (id, value) => {
      const node = $(id);
      if (node) node.textContent = value;
    };

    set('statUptime', formatDuration(system.uptimeMs));
    set('statMessages', formatNumber(stats.messages));
    set('statCommands', formatNumber(stats.commands));
    set('statErrors', formatNumber(stats.errors));
    set('statGroups', formatNumber((state.groups || []).length));
    renderConnection();

    // Aktivität
    const activityList = $('activityList');
    if (activityList) {
      const items = (state.activity || []).slice(0, 12);
      if (items.length === 0) {
        activityList.innerHTML = '<div class="empty">Noch keine Aktivität.</div>';
      } else {
        activityList.innerHTML = items
          .map((item) => {
            const title = item.command ? `!${escapeHtml(item.command)}` : escapeHtml(item.type || 'Ereignis');
            const meta = [item.chatId ? escapeHtml(item.chatId) : '', formatTime(item.at || item.timestamp)]
              .filter(Boolean)
              .join(' · ');
            return `<div class="list-item"><div class="body"><div class="title">${title}</div><div class="meta">${meta}</div></div></div>`;
          })
          .join('');
      }
    }

    // System-Meter
    const meters = $('systemMeters');
    if (meters) {
      const memory = system.memory || {};
      const rows = [];
      if (typeof memory.rss === 'number') {
        rows.push(barRow('Speicher (RSS)', formatBytes(memory.rss), Math.min(100, (memory.rss / (memory.heapTotal || memory.rss * 1.5)) * 100)));
      }
      if (typeof system.loadAverage === 'number') {
        rows.push(barRow('Load Average', system.loadAverage.toFixed(2), Math.min(100, system.loadAverage * 25)));
      }
      if (typeof system.cpuCount === 'number') {
        rows.push(statusRow('CPU-Kerne', String(system.cpuCount)));
      }
      if (typeof system.node === 'string') {
        rows.push(statusRow('Node.js', system.node));
      }
      if (typeof system.platform === 'string') {
        rows.push(statusRow('Plattform', `${system.platform} ${system.arch || ''}`.trim()));
      }
      meters.innerHTML = rows.length ? `<div class="status-list">${rows.join('')}</div>` : '<div class="empty">Keine Systemdaten.</div>';
    }
  }

  function statusRow(label, value, kind = '') {
    return `<div class="status-row"><span class="label">${escapeHtml(label)}</span><span class="value ${kind}">${escapeHtml(value)}</span></div>`;
  }

  function barRow(label, value, percent) {
    const safe = Math.max(0, Math.min(100, Number(percent) || 0));
    return `<div class="bar-row"><div class="bar-head"><span>${escapeHtml(label)}</span><span>${escapeHtml(value)}</span></div><div class="bar-track"><div class="bar-fill" style="width:${safe.toFixed(1)}%"></div></div></div>`;
  }

  /* --------------------------- Command Manager --------------------------- */

  function renderCommands() {
    const grid = $('commandGrid');
    if (!grid) return;

    const categories = [...new Set(state.commands.map((c) => c.category || 'Allgemein'))].sort((a, b) => a.localeCompare(b, 'de'));
    const select = $('commandCategory');
    if (select) {
      const current = state.commandCategory;
      select.innerHTML =
        '<option value="">Alle Kategorien</option>' +
        categories.map((cat) => `<option value="${escapeHtml(cat)}">${escapeHtml(cat)}</option>`).join('');
      select.value = current;
    }

    const filter = state.commandFilter.trim().toLowerCase();
    const filtered = state.commands.filter((command) => {
      if (state.commandCategory && (command.category || 'Allgemein') !== state.commandCategory) return false;
      if (!filter) return true;
      const haystack = [command.name, command.description, ...(command.aliases || [])].join(' ').toLowerCase();
      return haystack.includes(filter);
    });

    const hint = $('commandCountHint');
    if (hint) hint.textContent = `${filtered.length} von ${state.commands.length} Befehlen`;

    if (filtered.length === 0) {
      grid.innerHTML = '<div class="empty">Keine Befehle gefunden.</div>';
      return;
    }

    grid.innerHTML = filtered
      .map((command) => {
        const chips = [];
        if (command.ownerOnly) chips.push('<span class="chip owner">Owner</span>');
        if (command.adminOnly) chips.push('<span class="chip admin">Admin</span>');
        if (command.groupOnly) chips.push('<span class="chip">Gruppe</span>');
        if (command.uses) chips.push(`<span class="chip">${formatNumber(command.uses)}×</span>`);
        const aliases = (command.aliases || []).length ? `Aliase: ${escapeHtml(command.aliases.join(', '))}` : '';
        const toggleLabel = command.enabled ? 'Deaktivieren' : 'Aktivieren';
        return `
          <div class="command-card ${command.enabled ? '' : 'disabled'}">
            <div class="name">!${escapeHtml(command.name)}</div>
            <div class="desc">${escapeHtml(command.description || '')}</div>
            <div class="usage">${escapeHtml(command.usage || '')}</div>
            <div class="meta" style="font-size:0.74rem;color:var(--muted);margin-top:6px">${aliases}</div>
            <div class="chips">${chips.join('')}</div>
            <div class="card-actions">
              <span class="pill ${command.enabled ? 'on' : 'off'}">${command.enabled ? 'aktiv' : 'deaktiviert'}</span>
              <button class="btn btn-small" type="button" data-command-toggle="${escapeHtml(command.name)}" data-enabled="${command.enabled ? 'false' : 'true'}">${toggleLabel}</button>
            </div>
          </div>`;
      })
      .join('');
  }

  async function toggleCommand(name, enabled) {
    try {
      await api('/api/commands/toggle', { method: 'POST', body: JSON.stringify({ name, enabled }) });
      const data = await api('/api/commands');
      state.commands = Array.isArray(data.commands) ? data.commands : state.commands;
      renderCommands();
      toast(`!${name} ${enabled ? 'aktiviert' : 'deaktiviert'}`, 'ok');
    } catch (error) {
      if (error && error.message !== 'Nicht angemeldet.') toast(error.message, 'err');
    }
  }

  /* ------------------------- Automation Manager -------------------------- */

  function scheduleLabel(task) {
    const schedule = task.schedule || {};
    if (schedule.kind === 'daily') return `täglich ${schedule.time}`;
    if (schedule.kind === 'weekly') return `wöchentlich ${schedule.time}`;
    if (schedule.kind === 'interval') return `alle ${Math.round((schedule.everyMs || 0) / 60000)} Min`;
    if (schedule.kind === 'once') return `einmalig ${formatDateTime(schedule.at)}`;
    return task.event ? `Ereignis: ${task.event}` : '—';
  }

  function renderAutomations() {
    const list = $('automationList');
    const history = $('automationHistory');
    const hint = $('automationCountHint');
    if (hint) hint.textContent = `${state.automations.length} Automatisierungen`;

    if (list) {
      if (state.automations.length === 0) {
        list.innerHTML = '<div class="empty">Keine Automatisierungen angelegt.</div>';
      } else {
        list.innerHTML = state.automations
          .map((task) => {
            const title = `${escapeHtml(task.name || task.type)} <span class="pill ${task.enabled ? 'on' : 'off'}">${task.enabled ? 'aktiv' : 'pausiert'}</span>`;
            const meta = [
              escapeHtml(task.type),
              escapeHtml(task.chatId),
              scheduleLabel(task),
              task.nextRunAt ? `nächste: ${formatDateTime(task.nextRunAt)}` : '',
            ]
              .filter(Boolean)
              .join(' · ');
            return `
              <div class="item-row">
                <div class="item-main">
                  <div class="item-title">${title}</div>
                  <div class="item-meta">${meta}</div>
                </div>
                <div class="item-actions">
                  <button class="btn btn-small" type="button" data-automation-toggle="${escapeHtml(task.id)}" data-enabled="${task.enabled ? 'false' : 'true'}">${task.enabled ? 'Pausieren' : 'Aktivieren'}</button>
                  <button class="btn btn-small" type="button" data-automation-run="${escapeHtml(task.id)}">Jetzt</button>
                  <button class="btn btn-small" type="button" data-automation-delete="${escapeHtml(task.id)}">Löschen</button>
                </div>
              </div>`;
          })
          .join('');
      }
    }

    if (history) {
      if (state.automationHistory.length === 0) {
        history.innerHTML = '<div class="empty">Kein Verlauf.</div>';
      } else {
        history.innerHTML = state.automationHistory
          .slice(0, 20)
          .map((entry) => {
            const title = escapeHtml(entry.name || entry.type || 'Ausführung');
            const meta = [formatDateTime(entry.at), entry.chatId ? escapeHtml(entry.chatId) : '', entry.ok === false ? 'fehlgeschlagen' : 'ok']
              .filter(Boolean)
              .join(' · ');
            return `<div class="list-item"><div class="body"><div class="title">${title}</div><div class="meta">${meta}</div></div></div>`;
          })
          .join('');
      }
    }
  }

  async function reloadAutomations() {
    const data = await api('/api/automations');
    state.automations = Array.isArray(data.tasks) ? data.tasks : [];
    state.automationHistory = Array.isArray(data.history) ? data.history : [];
    renderAutomations();
  }

  async function createAutomation(event) {
    event.preventDefault();
    const errorBox = $('automationError');
    if (errorBox) errorBox.textContent = '';

    const type = $('autoType').value;
    const chatId = $('autoChat').value.trim();
    const name = $('autoName').value.trim();
    const text = $('autoText').value.trim();
    const scheduleKind = $('autoSchedule').value;
    const value = $('autoValue').value.trim();
    const keyword = $('autoKeyword').value.trim();
    const eventType = $('autoEvent').value;

    const payload = { chatId, type, name, text };

    if (type === 'keyword') {
      payload.keyword = keyword;
      payload.event = 'message';
    } else if (type === 'event') {
      payload.event = eventType;
    } else {
      if (scheduleKind === 'daily') payload.schedule = { kind: 'daily', time: value || '09:00' };
      else if (scheduleKind === 'interval') payload.schedule = { kind: 'interval', everyMs: Math.max(1, Number(value) || 60) * 60000 };
      else payload.schedule = { kind: 'once', at: Date.now() + Math.max(1, Number(value) || 10) * 60000 };
    }

    try {
      await api('/api/automations', { method: 'POST', body: JSON.stringify(payload) });
      $('automationForm').reset();
      await reloadAutomations();
      toast('Automatisierung angelegt', 'ok');
    } catch (error) {
      if (errorBox) errorBox.textContent = error.message;
    }
  }

  async function automationAction(action, id, enabled) {
    try {
      if (action === 'toggle') {
        await api('/api/automations/toggle', { method: 'POST', body: JSON.stringify({ id, enabled }) });
      } else if (action === 'delete') {
        await api('/api/automations/delete', { method: 'POST', body: JSON.stringify({ id }) });
      } else if (action === 'run') {
        await api('/api/automations/run', { method: 'POST', body: JSON.stringify({ id }) });
      }
      await reloadAutomations();
    } catch (error) {
      if (error && error.message !== 'Nicht angemeldet.') toast(error.message, 'err');
    }
  }

  /* ----------------------------- AI Manager ------------------------------ */

  function renderAi() {
    const box = $('aiStatus');
    const insightsBox = $('aiInsights');
    if (!box || !insightsBox) return;

    const data = state.ai || {};
    const status = data.status || {};
    const settings = data.settings || {};
    const features = status.features || {};

    const rows = [
      statusRow('KI konfiguriert', status.configured ? 'ja' : 'nein', status.configured ? 'ok' : ''),
      statusRow('Provider', status.provider || '—'),
      statusRow('Modell', status.model || '—'),
      statusRow('Chat-Funktionen', features.chat ? 'aktiv' : 'aus'),
      statusRow('Sprachfunktionen', features.voice ? 'aktiv' : 'aus'),
      statusRow('Lokale Intelligenz', features.localIntelligence ? 'aktiv' : 'aus', features.localIntelligence ? 'ok' : ''),
    ];
    if (settings && settings.baseUrl) rows.push(statusRow('Base-URL', settings.baseUrl));

    box.innerHTML = `<div class="status-list">${rows.join('')}</div>${
      status.note ? `<p class="hint" style="margin-top:12px">${escapeHtml(status.note)}</p>` : ''
    }`;

    const insights = data.insights || {};
    const parts = [];
    if (typeof insights.totalCommands === 'number') parts.push(statusRow('Befehle gesamt', formatNumber(insights.totalCommands)));
    if (typeof insights.totalMessages === 'number') parts.push(statusRow('Nachrichten gesamt', formatNumber(insights.totalMessages)));
    if (typeof insights.uniqueChats === 'number') parts.push(statusRow('Aktive Chats', formatNumber(insights.uniqueChats)));
    if (Array.isArray(insights.topCommands)) {
      for (const entry of insights.topCommands.slice(0, 5)) {
        parts.push(statusRow(entry.name || entry.command || '—', formatNumber(entry.count || entry.uses || 0)));
      }
    }
    insightsBox.innerHTML = parts.length ? `<div class="status-list">${parts.join('')}</div>` : '<div class="empty">Keine Daten.</div>';
  }

  /* --------------------------- System Manager ---------------------------- */

  function renderSystem() {
    const data = state.system || {};

    // Module
    const moduleList = $('moduleList');
    const moduleHint = $('moduleCountHint');
    const modules = Array.isArray(data.modules) ? data.modules : [];
    if (moduleHint) moduleHint.textContent = `${modules.length} Module`;
    if (moduleList) {
      if (modules.length === 0) {
        moduleList.innerHTML = '<div class="empty">Keine Module registriert.</div>';
      } else {
        moduleList.innerHTML = modules
          .map((mod) => {
            const title = `${escapeHtml(mod.name || mod.id)} <span class="pill ${mod.state === 'running' ? 'on' : 'off'}">${escapeHtml(mod.state || 'unbekannt')}</span>`;
            const meta = [escapeHtml(mod.id), `v${escapeHtml(mod.version || '—')}`, mod.description ? escapeHtml(mod.description) : '']
              .filter(Boolean)
              .join(' · ');
            return `
              <div class="item-row">
                <div class="item-main">
                  <div class="item-title">${title}</div>
                  <div class="item-meta">${meta}</div>
                </div>
                <div class="item-actions">
                  <button class="btn btn-small" type="button" data-module-toggle="${escapeHtml(mod.id)}" data-enabled="${mod.state === 'running' ? 'false' : 'true'}">${mod.state === 'running' ? 'Deaktivieren' : 'Aktivieren'}</button>
                  <button class="btn btn-small" type="button" data-module-reload="${escapeHtml(mod.id)}">Neu laden</button>
                </div>
              </div>`;
          })
          .join('');
      }
    }

    // Backups
    const backupList = $('backupList');
    const backups = Array.isArray(data.backups) ? data.backups : [];
    if (backupList) {
      if (backups.length === 0) {
        backupList.innerHTML = '<div class="empty">Keine Backups.</div>';
      } else {
        backupList.innerHTML = backups
          .map((item) => {
            const meta = [formatDateTime(item.createdAt), formatBytes(item.size)].filter(Boolean).join(' · ');
            return `<div class="list-item"><div class="body"><div class="title">${escapeHtml(item.name)}</div><div class="meta">${meta}</div></div></div>`;
          })
          .join('');
      }
    }

    // Datenbankinfo
    const dbBox = $('databaseInfo');
    if (dbBox) {
      const db = data.database || {};
      const rows = [];
      if (db.path) rows.push(statusRow('Pfad', db.path));
      if (typeof db.size === 'number') rows.push(statusRow('Größe', formatBytes(db.size)));
      if (typeof db.chats === 'number') rows.push(statusRow('Chats', formatNumber(db.chats)));
      if (typeof db.users === 'number') rows.push(statusRow('Nutzer', formatNumber(db.users)));
      dbBox.innerHTML = rows.join('');
    }

    // Diagnose
    const diagnoseBox = $('diagnoseBox');
    if (diagnoseBox) {
      const diagnose = data.diagnose;
      if (!diagnose) {
        diagnoseBox.innerHTML = '<div class="empty">Keine Diagnose verfügbar.</div>';
      } else {
        const checks = Array.isArray(diagnose.checks) ? diagnose.checks : [];
        const rows = checks.map((check) =>
          statusRow(check.name || check.label || '—', check.ok ? 'ok' : check.message || 'Problem', check.ok ? 'ok' : 'err'),
        );
        diagnoseBox.innerHTML = rows.length
          ? `<div class="status-list">${rows.join('')}</div>`
          : `<pre style="white-space:pre-wrap;font-size:0.8rem">${escapeHtml(JSON.stringify(diagnose, null, 2))}</pre>`;
      }
    }

    // Fehler
    const errorList = $('errorList');
    const errors = (state.overview && state.overview.errors) || state.errors || [];
    const errorHint = $('errorCountHint');
    if (errorHint) errorHint.textContent = `${errors.length} Einträge`;
    if (errorList) {
      if (errors.length === 0) {
        errorList.innerHTML = '<div class="empty">Keine Fehler.</div>';
      } else {
        errorList.innerHTML = errors
          .slice(0, 20)
          .map((item) => {
            const title = escapeHtml(item.message || 'Fehler');
            const meta = [formatDateTime(item.at || item.timestamp), item.source || item.command || ''].filter(Boolean).join(' · ');
            return `<div class="list-item"><div class="body"><div class="title">${title}</div><div class="meta">${escapeHtml(meta)}</div></div></div>`;
          })
          .join('');
      }
    }

    // Gruppen-Einstellungen
    const groupBox = $('groupSettings');
    if (groupBox) {
      const groups = state.groups || [];
      if (groups.length === 0) {
        groupBox.innerHTML = '<div class="empty">Keine Gruppen bekannt.</div>';
      } else {
        groupBox.innerHTML = groups
          .map((group) => {
            const settings = group.settings || {};
            const toggles = Object.entries(settings)
              .map(
                ([key, value]) => `
                <label class="toggle">
                  <input type="checkbox" data-group-toggle="${escapeHtml(group.jid)}" data-key="${escapeHtml(key)}" ${value ? 'checked' : ''} />
                  <span class="switch"></span>
                  <span>${escapeHtml(key)}</span>
                </label>`,
              )
              .join('');
            return `
              <div class="group-card">
                <div class="group-top">
                  <div class="group-name">${escapeHtml(group.subject || group.jid)}</div>
                  <div class="group-meta">${formatNumber(group.participants || 0)} Mitglieder</div>
                </div>
                <div class="group-toggles">${toggles}</div>
              </div>`;
          })
          .join('');
      }
    }
  }

  async function toggleGroupSetting(chatId, key, enabled, input) {
    try {
      if (input) input.closest('.toggle')?.classList.add('saving');
      await api('/api/settings', { method: 'POST', body: JSON.stringify({ chatId, key, enabled }) });
      const groups = await api('/api/groups');
      state.groups = Array.isArray(groups.groups) ? groups.groups : state.groups;
      if (state.overview) state.overview.groups = state.groups;
      renderSystem();
    } catch (error) {
      if (input) input.checked = !enabled;
      if (error && error.message !== 'Nicht angemeldet.') toast(error.message, 'err');
    } finally {
      if (input) input.closest('.toggle')?.classList.remove('saving');
    }
  }

  async function createBackup() {
    try {
      await api('/api/system/backup', { method: 'POST', body: '{}' });
      toast('Backup erstellt', 'ok');
      await loadViewData('system');
    } catch (error) {
      if (error && error.message !== 'Nicht angemeldet.') toast(error.message, 'err');
    }
  }

  async function moduleAction(action, id, enabled) {
    try {
      if (action === 'toggle') {
        await api('/api/system/modules/toggle', { method: 'POST', body: JSON.stringify({ id, enabled }) });
      } else if (action === 'reload') {
        await api('/api/system/modules/reload', { method: 'POST', body: JSON.stringify({ id }) });
      }
      toast('Modul aktualisiert', 'ok');
      await loadViewData('system');
    } catch (error) {
      if (error && error.message !== 'Nicht angemeldet.') toast(error.message, 'err');
    }
  }

  /* ------------------------------ Ansichten ------------------------------ */

  const VIEW_META = {
    dashboard: ['Dashboard', 'Live-Status des Bots'],
    commands: ['Command Manager', 'Befehle einsehen und verwalten'],
    automations: ['Automation Manager', 'Zeitpläne, Regeln und Ereignisse'],
    ai: ['AI Manager', 'KI-Status und lokale Analyse'],
    system: ['System Manager', 'Module, Backups, Diagnose und Fehler'],
  };

  function switchView(view) {
    if (!VIEW_META[view]) return;
    state.view = view;

    document.querySelectorAll('#nav button').forEach((button) => {
      button.classList.toggle('active', button.dataset.view === view);
    });

    document.querySelectorAll('.view').forEach((section) => {
      section.classList.toggle('active', section.id === `view-${view}`);
    });

    const [title, subtitle] = VIEW_META[view];
    $('viewTitle').textContent = title;
    $('viewSubtitle').textContent = subtitle;

    loadViewData(view);
  }

  /* ------------------------------- Init ---------------------------------- */

  function bindEvents() {
    $('loginForm').addEventListener('submit', (event) => {
      event.preventDefault();
      const token = $('tokenInput').value.trim();
      if (!token) return;
      login(token);
    });

    $('logoutButton').addEventListener('click', logout);

    document.querySelectorAll('#nav button').forEach((button) => {
      button.addEventListener('click', () => switchView(button.dataset.view));
    });

    $('commandSearch').addEventListener('input', (event) => {
      state.commandFilter = event.target.value;
      renderCommands();
    });

    $('commandCategory').addEventListener('change', (event) => {
      state.commandCategory = event.target.value;
      renderCommands();
    });

    $('commandGrid').addEventListener('click', (event) => {
      const button = event.target.closest('[data-command-toggle]');
      if (!button) return;
      toggleCommand(button.dataset.commandToggle, button.dataset.enabled === 'true');
    });

    $('automationForm').addEventListener('submit', createAutomation);

    $('automationList').addEventListener('click', (event) => {
      const toggle = event.target.closest('[data-automation-toggle]');
      if (toggle) return automationAction('toggle', toggle.dataset.automationToggle, toggle.dataset.enabled === 'true');
      const run = event.target.closest('[data-automation-run]');
      if (run) return automationAction('run', run.dataset.automationRun);
      const del = event.target.closest('[data-automation-delete]');
      if (del) return automationAction('delete', del.dataset.automationDelete);
      return undefined;
    });

    $('createBackupButton').addEventListener('click', createBackup);

    $('moduleList').addEventListener('click', (event) => {
      const toggle = event.target.closest('[data-module-toggle]');
      if (toggle) return moduleAction('toggle', toggle.dataset.moduleToggle, toggle.dataset.enabled === 'true');
      const reload = event.target.closest('[data-module-reload]');
      if (reload) return moduleAction('reload', reload.dataset.moduleReload);
      return undefined;
    });

    $('groupSettings').addEventListener('change', (event) => {
      const input = event.target.closest('[data-group-toggle]');
      if (!input) return;
      toggleGroupSetting(input.dataset.groupToggle, input.dataset.key, input.checked, input);
    });

    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && !$('app').hidden) {
        loadAll();
        if (!state.stream) connectStream();
      }
    });
  }

  async function init() {
    bindEvents();
    switchView('dashboard');

    try {
      const response = await fetch('/api/overview', { credentials: 'same-origin' });
      if (!response.ok) {
        showLogin();
        return;
      }

      const overview = await response.json();
      state.overview = overview;
      state.groups = Array.isArray(overview.groups) ? overview.groups : [];
      state.activity = Array.isArray(overview.activity) ? overview.activity : [];
      state.errors = Array.isArray(overview.errors) ? overview.errors : [];

      showApp();
      await loadAll();
      connectStream();
    } catch {
      showLogin();
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
