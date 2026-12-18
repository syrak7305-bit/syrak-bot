/* ==========================================================================
   SyrakBot 4.0 – Control Center Frontend
   Kein Framework, keine externen Abhängigkeiten.
   ========================================================================== */

(function () {
  'use strict';

  const state = {
    overview: null,
    groups: [],
    commands: [],
    settings: null,
    activity: [],
    errors: [],
    stream: null,
    streamConnected: false,
    view: 'overview',
    groupFilter: '',
    commandFilter: '',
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
      second: '2-digit',
    });
  }

  function formatRelative(timestamp) {
    if (!timestamp) return '—';
    const diff = Date.now() - Number(timestamp);
    if (diff < 0) return 'jetzt';
    const seconds = Math.floor(diff / 1000);
    if (seconds < 10) return 'gerade eben';
    if (seconds < 60) return `vor ${seconds}Sek`;
    const minutes = Math.floor(seconds / 60);
    if (minutes < 60) return `vor ${minutes}Min`;
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return `vor ${hours}Std`;
    const days = Math.floor(hours / 24);
    return `vor ${days}T`;
  }

  function escapeHtml(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  /* ------------------------------- Toast --------------------------------- */

  function toast(message, type) {
    const stack = $('toastStack');
    if (!stack) return;
    const element = document.createElement('div');
    element.className = `toast ${type === 'err' ? 'err' : 'ok'}`;
    element.textContent = message;
    stack.appendChild(element);
    setTimeout(() => {
      element.style.opacity = '0';
      element.style.transform = 'translateY(8px)';
      setTimeout(() => element.remove(), 250);
    }, 3200);
  }

  /* ------------------------------- API ----------------------------------- */

  async function api(path, options) {
    const response = await fetch(path, {
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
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

  /* ----------------------------- Auth ------------------------------------ */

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
    } catch (error) {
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
    } catch (error) {
      if (error && error.message !== 'Nicht angemeldet.') {
        toast(error.message, 'err');
      }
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
        renderAll();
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
        renderActivity();
      } catch {
        /* ignorieren */
      }
    });

    stream.addEventListener('error', (event) => {
      // EventSource-Fehler haben kein data-Feld; Telemetrie-Fehler schon.
      if (!event.data) {
        setStreamConnected(false);
        return;
      }
      try {
        const item = JSON.parse(event.data);
        state.errors.unshift(item);
        if (state.errors.length > 100) state.errors.length = 100;
        renderErrors();
      } catch {
        /* ignorieren */
      }
    });

    stream.addEventListener('groups', (event) => {
      try {
        const groups = JSON.parse(event.data);
        if (Array.isArray(groups)) {
          // Settings aus bestehender Liste bewahren
          const settingsByJid = new Map(state.groups.map((group) => [group.jid, group.settings || {}]));
          state.groups = groups.map((group) => ({
            ...group,
            settings: settingsByJid.get(group.jid) || group.settings || {},
          }));
          renderGroups();
        }
      } catch {
        /* ignorieren */
      }
    });

    stream.onerror = () => {
      setStreamConnected(false);
    };

    stream.onopen = () => {
      setStreamConnected(true);
    };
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
    if (!dot || !label) return;
    dot.classList.toggle('on', connected);
    dot.classList.toggle('off', !connected);
    label.textContent = connected ? 'Live verbunden' : 'Verbindung getrennt';
  }

  /* ----------------------------- Rendern --------------------------------- */

  function renderAll() {
    renderConnection();
    renderStats();
    renderSystem();
    renderChart();
    renderActivity();
    renderErrors();
    renderGroups();
    renderCommands();
    renderSettings();
    renderBrand();
  }

  function renderBrand() {
    const overview = state.overview || {};
    if (overview.botName) $('brandName').textContent = overview.botName;
    if (overview.version) $('brandVersion').textContent = `v${overview.version}`;
  }

  const CONNECTION_LABELS = {
    starting: 'Startet',
    connecting: 'Verbinde',
    qr: 'QR-Code nötig',
    open: 'Verbunden',
    reconnecting: 'Verbinde neu',
    closed: 'Getrennt',
    logged_out: 'Abgemeldet',
    error: 'Fehler',
    unknown: 'Unbekannt',
  };

  function renderConnection() {
    const connection = (state.overview && state.overview.connection) || { state: 'unknown' };
    const key = CONNECTION_LABELS[connection.state] ? connection.state : 'unknown';
    const label = CONNECTION_LABELS[key];

    const badge = $('connectionBadge');
    if (badge) {
      badge.className = `status-badge ${key}`;
      $('connectionText').textContent = label;
    }

    const statValue = $('statConnection');
    if (statValue) statValue.textContent = label;

    const statSub = $('statConnectionSub');
    if (statSub) {
      if (connection.state === 'open') {
        statSub.textContent = `stabil seit ${formatDuration(connection.stateDurationMs)}`;
      } else if (connection.lastError) {
        statSub.textContent = connection.lastError;
      } else if (connection.attempts) {
        statSub.textContent = `${connection.attempts} Versuch(e)`;
      } else {
        statSub.textContent = `seit ${formatDuration(connection.stateDurationMs)}`;
      }
    }
  }

  function renderStats() {
    const overview = state.overview || {};
    const stats = overview.stats || {};
    const system = overview.system || {};

    $('statUptime').textContent = formatDuration(system.uptimeMs);
    $('statUptimeSub').textContent = system.node ? `Node ${system.node}` : 'seit dem Start';

    $('statMessages').textContent = formatNumber(stats.messages);
    $('statCommands').textContent = formatNumber(stats.commands);
    $('statErrors').textContent = formatNumber(stats.errors);
    $('statGroups').textContent = formatNumber(state.groups.length);

    const since = stats.since ? formatRelative(stats.since) : '—';
    $('statMessagesSub').textContent = `seit ${since}`;
    $('statCommandsSub').textContent = `${Object.keys(stats.byCommand || {}).length} verschiedene`;
    $('statErrorsSub').textContent = `${state.errors.length} im Puffer`;
    $('statGroupsSub').textContent = 'bekannt';
  }

  function renderMeter(fillId, valueId, percent, text, warnAt, errAt) {
    const fill = $(fillId);
    const value = $(valueId);
    if (!fill || !value) return;
    const clamped = Math.max(0, Math.min(100, Number(percent) || 0));
    fill.style.width = `${clamped}%`;
    fill.classList.toggle('warn', clamped >= (warnAt || 75) && clamped < (errAt || 90));
    fill.classList.toggle('err', clamped >= (errAt || 90));
    value.textContent = text;
  }

  function renderSystem() {
    const system = (state.overview && state.overview.system) || null;
    const kv = $('systemKv');
    if (!kv) return;

    if (!system) {
      kv.innerHTML = '<dt>Status</dt><dd>Keine Systemdaten</dd>';
      return;
    }

    const memory = system.memory || {};
    const disk = system.disk || null;

    const rssPercent = memory.systemTotal ? (memory.rss / memory.systemTotal) * 100 : 0;
    renderMeter(
      'meterMemoryFill',
      'meterMemoryValue',
      rssPercent,
      `${formatBytes(memory.rss)} / ${formatBytes(memory.systemTotal)}`,
    );

    const heapPercent = memory.heapTotal ? (memory.heapUsed / memory.heapTotal) * 100 : 0;
    renderMeter(
      'meterHeapFill',
      'meterHeapValue',
      heapPercent,
      `${formatBytes(memory.heapUsed)} / ${formatBytes(memory.heapTotal)}`,
    );

    if (disk) {
      renderMeter(
        'meterDiskFill',
        'meterDiskValue',
        disk.usedPercent,
        `${formatBytes(disk.used)} / ${formatBytes(disk.total)} (${disk.usedPercent}%)`,
      );
    } else {
      renderMeter('meterDiskFill', 'meterDiskValue', 0, 'nicht verfügbar');
    }

    $('systemHint').textContent = system.os || 'System';

    const rows = [
      ['Betriebssystem', system.os || '—'],
      ['CPU', system.cpu || '—'],
      ['Load', Array.isArray(system.load) ? system.load.map((n) => Number(n).toFixed(2)).join(' / ') : '—'],
      ['Prozess', `PID ${system.pid || '—'}`],
      ['Prozess-Laufzeit', formatDuration(system.processUptimeMs)],
      ['Node', system.node || '—'],
    ];

    kv.innerHTML = rows
      .map(([key, value]) => `<dt>${escapeHtml(key)}</dt><dd>${escapeHtml(value)}</dd>`)
      .join('');
  }

  function renderChart() {
    const canvas = $('activityChart');
    if (!canvas) return;
    const context = canvas.getContext('2d');
    if (!context) return;

    const history = (state.overview && Array.isArray(state.overview.history) && state.overview.history) || [];

    const ratio = window.devicePixelRatio || 1;
    const width = canvas.clientWidth || 640;
    const height = 220;
    if (canvas.width !== Math.floor(width * ratio) || canvas.height !== Math.floor(height * ratio)) {
      canvas.width = Math.floor(width * ratio);
      canvas.height = Math.floor(height * ratio);
    }
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.clearRect(0, 0, width, height);

    const padding = { top: 16, right: 12, bottom: 22, left: 34 };
    const plotWidth = width - padding.left - padding.right;
    const plotHeight = height - padding.top - padding.bottom;

    // Raster
    context.strokeStyle = 'rgba(110, 150, 255, 0.12)';
    context.lineWidth = 1;
    for (let i = 0; i <= 4; i += 1) {
      const y = padding.top + (plotHeight / 4) * i;
      context.beginPath();
      context.moveTo(padding.left, y);
      context.lineTo(width - padding.right, y);
      context.stroke();
    }

    if (history.length < 2) {
      context.fillStyle = 'rgba(139, 160, 189, 0.85)';
      context.font = '12px "Segoe UI", system-ui, sans-serif';
      context.textAlign = 'center';
      context.fillText('Sammle Verlaufsdaten …', width / 2, height / 2);
      return;
    }

    // Delta-Werte pro Probe (neue Nachrichten/Befehle/Fehler)
    const points = [];
    for (let i = 1; i < history.length; i += 1) {
      const prev = history[i - 1];
      const current = history[i];
      points.push({
        at: current.at,
        messages: Math.max(0, (current.messages || 0) - (prev.messages || 0)),
        commands: Math.max(0, (current.commands || 0) - (prev.commands || 0)),
        errors: Math.max(0, (current.errors || 0) - (prev.errors || 0)),
      });
    }

    const maxValue = Math.max(
      1,
      ...points.map((point) => Math.max(point.messages, point.commands, point.errors)),
    );

    const stepX = points.length > 1 ? plotWidth / (points.length - 1) : plotWidth;

    function drawSeries(key, color) {
      context.beginPath();
      points.forEach((point, index) => {
        const x = padding.left + stepX * index;
        const y = padding.top + plotHeight - (point[key] / maxValue) * plotHeight;
        if (index === 0) context.moveTo(x, y);
        else context.lineTo(x, y);
      });
      context.strokeStyle = color;
      context.lineWidth = 2;
      context.lineJoin = 'round';
      context.stroke();

      // Fläche
      context.lineTo(padding.left + stepX * (points.length - 1), padding.top + plotHeight);
      context.lineTo(padding.left, padding.top + plotHeight);
      context.closePath();
      const gradient = context.createLinearGradient(0, padding.top, 0, padding.top + plotHeight);
      gradient.addColorStop(0, `${color}33`);
      gradient.addColorStop(1, `${color}00`);
      context.fillStyle = gradient;
      context.fill();
    }

    drawSeries('messages', '#38bdf8');
    drawSeries('commands', '#a855f7');
    drawSeries('errors', '#ef4444');

    // Y-Achse
    context.fillStyle = 'rgba(139, 160, 189, 0.75)';
    context.font = '10px "Segoe UI", system-ui, sans-serif';
    context.textAlign = 'right';
    for (let i = 0; i <= 4; i += 1) {
      const value = Math.round((maxValue / 4) * (4 - i));
      const y = padding.top + (plotHeight / 4) * i + 3;
      context.fillText(String(value), padding.left - 6, y);
    }

    // X-Achse (erste/letzte Zeit)
    context.textAlign = 'left';
    context.fillText(formatTime(points[0].at), padding.left, height - 6);
    context.textAlign = 'right';
    context.fillText(formatTime(points[points.length - 1].at), width - padding.right, height - 6);
  }

  function activityItemHtml(item) {
    const ok = item.ok !== false;
    const command = item.command ? `!${item.command}` : '';
    const title = command || (item.type === 'message' ? 'Nachricht' : item.type || 'Aktivität');
    const meta = [
      item.chatType === 'group' ? 'Gruppe' : item.chatType === 'direct' ? 'Direkt' : 'Sonstige',
      formatTime(item.at),
      item.durationMs != null ? `${item.durationMs} ms` : null,
      item.senderRole || null,
    ]
      .filter(Boolean)
      .join(' · ');

    return `
      <div class="list-item">
        <span class="tag ${ok ? 'ok' : 'err'}">${ok ? 'OK' : 'FEHLER'}</span>
        <div class="body">
          <div class="title">${escapeHtml(title)}${item.detail ? ` – ${escapeHtml(item.detail)}` : ''}</div>
          <div class="meta">${escapeHtml(meta)}</div>
        </div>
      </div>`;
  }

  function renderActivity() {
    const list = state.activity.slice(0, 30);
    const overviewBox = $('overviewActivity');
    const fullBox = $('activityList');

    const html = list.length
      ? list.map(activityItemHtml).join('')
      : '<div class="empty">Noch keine Aktivitäten aufgezeichnet.</div>';

    if (overviewBox) overviewBox.innerHTML = html;
    if (fullBox) fullBox.innerHTML = state.activity.length
      ? state.activity.slice(0, 200).map(activityItemHtml).join('')
      : '<div class="empty">Noch keine Aktivitäten aufgezeichnet.</div>';

    const hint = $('activityCountHint');
    if (hint) hint.textContent = `${state.activity.length} Einträge`;
    const hintFull = $('activityHint');
    if (hintFull) hintFull.textContent = `${state.activity.length} Einträge im Puffer`;
  }

  function errorItemHtml(item) {
    const meta = [
      item.scope || 'bot',
      item.code || null,
      item.command ? `!${item.command}` : null,
      formatDateTime(item.at),
    ]
      .filter(Boolean)
      .join(' · ');

    return `
      <div class="list-item">
        <span class="tag err">FEHLER</span>
        <div class="body">
          <div class="title">${escapeHtml(item.message || 'Unbekannter Fehler')}</div>
          <div class="meta">${escapeHtml(meta)}</div>
        </div>
      </div>`;
  }

  function renderErrors() {
    const list = state.errors.slice(0, 20);
    const overviewBox = $('overviewErrors');
    const fullBox = $('errorList');

    const html = list.length
      ? list.map(errorItemHtml).join('')
      : '<div class="empty">Keine Fehler protokolliert. 🎉</div>';

    if (overviewBox) overviewBox.innerHTML = html;
    if (fullBox) fullBox.innerHTML = state.errors.length
      ? state.errors.slice(0, 100).map(errorItemHtml).join('')
      : '<div class="empty">Keine Fehler protokolliert. 🎉</div>';

    const hint = $('errorCountHint');
    if (hint) hint.textContent = `${state.errors.length} Einträge`;
    const hintFull = $('errorsHint');
    if (hintFull) hintFull.textContent = `${state.errors.length} Einträge im Puffer`;
  }

  const TOGGLE_LABELS = {
    welcome: 'Willkommen',
    goodbye: 'Abschied',
    antilink: 'Anti-Link',
    chatMode: 'KI-Chatmodus',
  };

  function renderGroups() {
    const container = $('groupList');
    if (!container) return;

    const filter = state.groupFilter.trim().toLowerCase();
    const groups = state.groups.filter((group) => {
      if (!filter) return true;
      return String(group.subject || '').toLowerCase().includes(filter);
    });

    const hint = $('groupsHint');
    if (hint) hint.textContent = `${state.groups.length} Gruppen`;

    if (groups.length === 0) {
      container.innerHTML = `<div class="empty">${
        state.groups.length === 0 ? 'Noch keine Gruppen bekannt.' : 'Keine Gruppe passt zur Suche.'
      }</div>`;
      return;
    }

    container.innerHTML = groups
      .map((group) => {
        const settings = group.settings || {};
        const toggles = Object.keys(TOGGLE_LABELS)
          .map((key) => {
            const checked = Boolean(settings[key]);
            return `
              <label class="toggle" title="${escapeHtml(TOGGLE_LABELS[key])}">
                <input type="checkbox" data-jid="${escapeHtml(group.jid)}" data-key="${key}" ${checked ? 'checked' : ''} />
                <span class="switch"></span>
                <span>${escapeHtml(TOGGLE_LABELS[key])}</span>
              </label>`;
          })
          .join('');

        const meta = [
          `${group.participants || 0} Teilnehmer`,
          `${group.admins || 0} Admins`,
          `${group.messages || 0} Nachrichten`,
          group.lastActivityAt ? `zuletzt ${formatRelative(group.lastActivityAt)}` : 'keine Aktivität',
        ].join(' · ');

        return `
          <div class="group-card">
            <div class="group-top">
              <div>
                <div class="group-name">${escapeHtml(group.subject || 'Unbenannte Gruppe')}</div>
                <div class="group-meta">${escapeHtml(meta)}</div>
              </div>
            </div>
            <div class="group-toggles">${toggles}</div>
          </div>`;
      })
      .join('');

    container.querySelectorAll('input[type="checkbox"][data-jid]').forEach((input) => {
      input.addEventListener('change', () => toggleGroupSetting(input));
    });
  }

  async function toggleGroupSetting(input) {
    const jid = input.dataset.jid;
    const key = input.dataset.key;
    const enabled = input.checked;

    input.disabled = true;
    try {
      const result = await api('/api/settings', {
        method: 'POST',
        body: JSON.stringify({ chatId: jid, key, enabled }),
      });

      const group = state.groups.find((item) => item.jid === jid);
      if (group && result && result.settings) {
        group.settings = { ...group.settings, ...result.settings };
      }
      toast(`${TOGGLE_LABELS[key] || key} ${enabled ? 'aktiviert' : 'deaktiviert'}.`, 'ok');
    } catch (error) {
      input.checked = !enabled;
      toast(error.message || 'Speichern fehlgeschlagen.', 'err');
    } finally {
      input.disabled = false;
    }
  }

  function renderCommands() {
    const container = $('commandGrid');
    if (!container) return;

    const filter = state.commandFilter.trim().toLowerCase();
    const commands = state.commands.filter((command) => {
      if (!filter) return true;
      const haystack = [command.name, command.description, command.category, ...(command.aliases || [])]
        .join(' ')
        .toLowerCase();
      return haystack.includes(filter);
    });

    const hint = $('commandsHint');
    if (hint) hint.textContent = `${state.commands.length} Befehle`;

    if (commands.length === 0) {
      container.innerHTML = `<div class="empty">${
        state.commands.length === 0 ? 'Keine Befehle geladen.' : 'Kein Befehl passt zur Suche.'
      }</div>`;
      return;
    }

    container.innerHTML = commands
      .map((command) => {
        const chips = [];
        if (command.ownerOnly) chips.push('<span class="chip">Owner</span>');
        if (command.adminOnly) chips.push('<span class="chip">Admin</span>');
        if (command.groupOnly) chips.push('<span class="chip">Gruppe</span>');
        if (command.botAdminOnly) chips.push('<span class="chip">Bot-Admin</span>');
        if (command.category) chips.push(`<span class="chip">${escapeHtml(command.category)}</span>`);

        const aliases = Array.isArray(command.aliases) && command.aliases.length
          ? `Aliase: ${command.aliases.map((alias) => `!${alias}`).join(', ')}`
          : '';

        return `
          <div class="command-card">
            <div class="name">!${escapeHtml(command.name)}</div>
            <div class="desc">${escapeHtml(command.description || 'Keine Beschreibung.')}</div>
            <div class="usage">${escapeHtml(command.usage || '')}</div>
            ${aliases ? `<div class="usage">${escapeHtml(aliases)}</div>` : ''}
            <div class="chips">${chips.join('')}</div>
          </div>`;
      })
      .join('');
  }

  function renderSettings() {
    const settings = state.settings;
    if (!settings) return;

    const bot = settings.bot || {};
    const ai = settings.ai;
    const dashboard = settings.dashboard || {};

    const botRows = [
      ['Name', bot.name || '—'],
      ['Version', bot.version || '—'],
      ['Präfix', bot.prefix || '—'],
      ['Beschreibung', bot.description || '—'],
      ['Repository', bot.repoUrl || '—'],
    ];
    $('settingsBot').innerHTML = botRows
      .map(([key, value]) => `<dt>${escapeHtml(key)}</dt><dd>${escapeHtml(value)}</dd>`)
      .join('');

    let aiRows;
    if (!ai) {
      aiRows = [['Status', 'AI-Modul nicht geladen']];
    } else if (!ai.configured) {
      aiRows = [
        ['Status', 'Nicht konfiguriert'],
        ['Anbieter', ai.provider || 'none'],
        ['Hinweis', 'Bot läuft ohne KI. API-Schlüssel über Umgebungsvariablen setzen.'],
      ];
    } else {
      aiRows = [
        ['Status', 'Konfiguriert'],
        ['Anbieter', ai.provider || '—'],
        ['Modell', ai.model || '—'],
        ['API-Schlüssel', ai.hasApiKey ? 'gesetzt' : 'nicht gesetzt'],
        ['Sprachnachrichten', ai.transcriptionConfigured ? 'aktiv' : 'nicht aktiv'],
        ['Transkriptionsmodell', ai.transcribeModel || '—'],
      ];
    }
    $('settingsAi').innerHTML = aiRows
      .map(([key, value]) => `<dt>${escapeHtml(key)}</dt><dd>${escapeHtml(value)}</dd>`)
      .join('');

    const dashboardRows = [
      ['Status', dashboard.enabled ? 'aktiv' : 'deaktiviert'],
      ['Host', dashboard.host || '—'],
      ['Port', String(dashboard.port || '—')],
      ['Token', dashboard.tokenConfigured ? 'konfiguriert' : 'nicht konfiguriert'],
      ['Token-Quelle', dashboard.tokenSource || '—'],
      ['Aktualisierung', `${dashboard.streamIntervalMs || 0} ms`],
    ];
    $('settingsDashboard').innerHTML = dashboardRows
      .map(([key, value]) => `<dt>${escapeHtml(key)}</dt><dd>${escapeHtml(value)}</dd>`)
      .join('');
  }

  /* ----------------------------- Navigation ------------------------------ */

  const VIEW_META = {
    overview: ['Übersicht', 'Live-Status des Bots'],
    groups: ['Gruppen', 'Gruppen & Einstellungen verwalten'],
    commands: ['Befehle', 'Verfügbare Befehle des Bots'],
    activity: ['Aktivität', 'Letzte Nachrichten & Befehle'],
    errors: ['Fehler', 'Fehlerprotokoll'],
    settings: ['Einstellungen', 'Bot, AI Core & Dashboard'],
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

    if (view === 'overview') renderChart();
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

    $('groupSearch').addEventListener('input', (event) => {
      state.groupFilter = event.target.value;
      renderGroups();
    });

    $('commandSearch').addEventListener('input', (event) => {
      state.commandFilter = event.target.value;
      renderCommands();
    });

    window.addEventListener('resize', () => {
      if (state.view === 'overview') renderChart();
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
    switchView('overview');

    try {
      const response = await fetch('/api/overview', { credentials: 'same-origin' });
      if (response.status === 401) {
        showLogin();
        return;
      }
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
