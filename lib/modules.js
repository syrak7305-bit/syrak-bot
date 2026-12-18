'use strict';

/**
 * ============================================================================
 *  SyrakBot 5.0 – Modulsystem
 * ============================================================================
 *
 *  Einheitliche Modul-Schnittstelle mit zentraler Registrierung:
 *
 *    {
 *      id: 'example',            // eindeutig, [a-z0-9_-]
 *      name: 'Beispielmodul',
 *      version: '1.0.0',
 *      description: '...',
 *      dependencies: ['core'],   // optionale Modul-IDs
 *      apiVersion: 1,            // Schnittstellenversion
 *      setup(api) { ... }        // optional; api.registerCommand(...)
 *    }
 *
 *  Eigenschaften:
 *    - Abhängigkeiten werden geprüft (fehlend → Modul bleibt isoliert).
 *    - Fehlerhafte Module werden isoliert und brechen den Start nicht ab.
 *    - Module lassen sich kontrolliert neu laden (`reload`).
 *    - Erweiterungsmodule liegen lokal in `modules/` und werden nur mit
 *      gültigem Manifest geladen. Fremde Module müssen vor dem Einsatz
 *      geprüft werden – Node.js bietet keine echte Sandbox.
 */

const fs = require('node:fs');
const path = require('node:path');

const API_VERSION = 1;
const ID_PATTERN = /^[a-z0-9][a-z0-9_-]{1,39}$/;

function compareVersions(a, b) {
  const left = String(a || '0').split('.').map((n) => Number(n) || 0);
  const right = String(b || '0').split('.').map((n) => Number(n) || 0);
  for (let i = 0; i < 3; i += 1) {
    const diff = (left[i] || 0) - (right[i] || 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

/**
 * @param {object} options
 * @param {object} options.config
 * @param {object} options.logger
 * @param {object} options.store
 * @param {object} [options.services]
 */
function createModuleRegistry(options = {}) {
  const { config, logger, store, services = {} } = options;

  /** id → interner Eintrag */
  const modules = new Map();
  /** Von Erweiterungsmodulen registrierte Befehle */
  const extensionCommands = new Map();
  /** optionale Hooks: eventName → fn[] */
  const hooks = new Map();

  function loadDisabled() {
    const raw = store.getMeta('modules', null);
    return Array.isArray(raw?.disabled) ? raw.disabled : [];
  }

  function saveDisabled(disabled) {
    store.setMeta('modules', { disabled: [...new Set(disabled)], updatedAt: Date.now() });
  }

  function isDisabled(id) {
    return loadDisabled().includes(id);
  }

  function validate(def) {
    if (!def || typeof def !== 'object') return 'Modul exportiert kein Objekt.';
    if (typeof def.id !== 'string' || !ID_PATTERN.test(def.id)) return 'Ungültige Modul-ID.';
    if (typeof def.name !== 'string' || !def.name.trim()) return 'Feld "name" fehlt.';
    if (typeof def.version !== 'string' || !/^\d+\.\d+\.\d+$/.test(def.version)) return 'Ungültige Version.';
    if (def.apiVersion !== undefined && Number(def.apiVersion) !== API_VERSION) {
      return `Inkompatible apiVersion (erwartet ${API_VERSION}).`;
    }
    if (def.dependencies !== undefined && !Array.isArray(def.dependencies)) {
      return 'Feld "dependencies" muss ein Array sein.';
    }
    return null;
  }

  /**
   * Registriert ein Modul.
   *
   * @param {object} def
   * @param {{builtin?: boolean, file?: string}} [meta]
   */
  function register(def, meta = {}) {
    const error = validate(def);
    if (error) {
      if (logger) logger.warn({ err: error, id: def?.id }, 'Modul abgelehnt');
      return { ok: false, error };
    }

    if (modules.has(def.id)) {
      return { ok: false, error: `Modul-ID "${def.id}" ist bereits registriert.` };
    }

    modules.set(def.id, {
      def: { ...def, dependencies: Array.isArray(def.dependencies) ? def.dependencies : [] },
      builtin: Boolean(meta.builtin),
      file: meta.file || null,
      state: isDisabled(def.id) ? 'disabled' : 'registered',
      error: null,
      loadedAt: null,
    });

    return { ok: true, id: def.id };
  }

  /**
   * Baut die API, die ein Erweiterungsmodul erhält.
   *
   * @param {string} id
   * @returns {object}
   */
  function buildApi(id) {
    return {
      apiVersion: API_VERSION,
      moduleId: id,
      config,
      logger,
      store,
      services,
      registerCommand(command) {
        if (!command || typeof command.name !== 'string' || typeof command.execute !== 'function') {
          throw new Error('registerCommand: name und execute() sind Pflicht.');
        }
        const name = command.name.trim().toLowerCase();
        if (extensionCommands.has(name)) {
          throw new Error(`Befehl "${name}" ist bereits durch ein Modul belegt.`);
        }
        extensionCommands.set(name, { ...command, name, module: id });
      },
      on(event, handler) {
        if (typeof handler !== 'function') throw new Error('on: Handler muss eine Funktion sein.');
        if (!hooks.has(event)) hooks.set(event, []);
        hooks.get(event).push({ module: id, handler });
      },
    };
  }

  /**
   * Entfernt alle von einem Modul registrierten Befehle und Hooks.
   * Wird vor jeder (Re-)Initialisierung aufgerufen, damit `setup()` bei
   * erneutem Laden keine Duplikate anlegt.
   *
   * @param {string} id
   */
  function clearModuleArtifacts(id) {
    for (const [name, command] of extensionCommands) {
      if (command.module === id) extensionCommands.delete(name);
    }
    for (const [event, list] of hooks) {
      const remaining = list.filter((item) => item.module !== id);
      if (remaining.length === 0) hooks.delete(event);
      else hooks.set(event, remaining);
    }
  }

  function dependenciesReady(def) {
    const missing = [];
    for (const dep of def.dependencies || []) {
      const entry = modules.get(dep);
      if (!entry || entry.state === 'error' || entry.state === 'disabled') missing.push(dep);
    }
    return { ok: missing.length === 0, missing };
  }

  /**
   * Initialisiert ein einzelnes Modul (isoliert).
   *
   * @param {string} id
   * @returns {{ok: boolean, error?: string}}
   */
  function initModule(id) {
    const entry = modules.get(id);
    if (!entry) return { ok: false, error: 'Modul nicht gefunden.' };
    if (entry.state === 'disabled') return { ok: false, error: 'Modul ist deaktiviert.' };

    const deps = dependenciesReady(entry.def);
    if (!deps.ok) {
      entry.state = 'error';
      entry.error = `Fehlende Abhängigkeiten: ${deps.missing.join(', ')}`;
      return { ok: false, error: entry.error };
    }

    try {
      // Alte Registrierungen dieses Moduls entfernen (z. B. bei reload/enable).
      clearModuleArtifacts(id);
      if (typeof entry.def.setup === 'function') {
        entry.def.setup(buildApi(id));
      }
      entry.state = 'active';
      entry.error = null;
      entry.loadedAt = Date.now();
      if (logger) logger.debug({ module: id }, 'Modul initialisiert');
      return { ok: true };
    } catch (error) {
      entry.state = 'error';
      entry.error = error && error.message ? error.message : String(error);
      if (logger) logger.error({ err: error, module: id }, 'Modul konnte nicht initialisiert werden');
      return { ok: false, error: entry.error };
    }
  }

  function startAll() {
    const results = [];
    for (const [id, entry] of modules) {
      if (entry.state === 'disabled') {
        results.push({ id, ok: false, error: 'deaktiviert' });
        continue;
      }
      results.push({ id, ...initModule(id) });
    }
    return results;
  }

  function stopAll() {
    for (const entry of modules.values()) {
      try {
        if (typeof entry.def.stop === 'function') entry.def.stop();
      } catch (error) {
        if (logger) logger.warn({ err: error, module: entry.def.id }, 'Modul-Stop fehlgeschlagen');
      }
      if (entry.state === 'active') entry.state = 'registered';
    }
  }

  /**
   * Lädt ein Modul kontrolliert neu (nur Erweiterungsmodule mit Datei).
   *
   * @param {string} id
   */
  function reload(id) {
    const entry = modules.get(id);
    if (!entry) return { ok: false, error: 'Modul nicht gefunden.' };
    if (entry.builtin) {
      entry.state = 'registered';
      return initModule(id);
    }
    if (!entry.file) return { ok: false, error: 'Keine Moduldatei bekannt.' };

    try {
      delete require.cache[require.resolve(entry.file)];
      const loaded = require(entry.file);
      const def = loaded && loaded.default ? loaded.default : loaded;
      const error = validate(def);
      if (error) throw new Error(error);

      // Befehle und Hooks des alten Moduls entfernen
      for (const [name, command] of extensionCommands) {
        if (command.module === id) extensionCommands.delete(name);
      }
      for (const [event, list] of hooks) {
        hooks.set(event, list.filter((item) => item.module !== id));
      }

      entry.def = { ...def, dependencies: Array.isArray(def.dependencies) ? def.dependencies : [] };
      entry.error = null;
      entry.state = 'registered';
      return initModule(id);
    } catch (error) {
      entry.state = 'error';
      entry.error = error && error.message ? error.message : String(error);
      if (logger) logger.error({ err: error, module: id }, 'Modul-Neuladen fehlgeschlagen');
      return { ok: false, error: entry.error };
    }
  }

  function enable(id) {
    const entry = modules.get(id);
    if (!entry) return { ok: false, error: 'Modul nicht gefunden.' };
    saveDisabled(loadDisabled().filter((entryId) => entryId !== id));
    entry.state = 'registered';
    return initModule(id);
  }

  function disable(id) {
    const entry = modules.get(id);
    if (!entry) return { ok: false, error: 'Modul nicht gefunden.' };
    saveDisabled([...loadDisabled(), id]);
    entry.state = 'disabled';
    return { ok: true };
  }

  /**
   * Lädt lokale Erweiterungsmodule aus einem Verzeichnis.
   *
   * @param {string} directory
   * @returns {object[]} Ergebnisse
   */
  function loadExtensions(directory) {
    const results = [];
    if (!directory || !fs.existsSync(directory)) return results;

    const files = fs
      .readdirSync(directory)
      .filter((file) => file.endsWith('.js') && !file.startsWith('_'))
      .sort();

    for (const file of files) {
      const fullPath = path.resolve(directory, file);
      try {
        delete require.cache[require.resolve(fullPath)];
        const loaded = require(fullPath);
        const def = loaded && loaded.default ? loaded.default : loaded;
        const result = register(def, { builtin: false, file: fullPath });
        results.push({ file, ...result });
      } catch (error) {
        if (logger) logger.error({ err: error, file }, 'Erweiterungsmodul konnte nicht geladen werden');
        results.push({ file, ok: false, error: error.message });
      }
    }
    return results;
  }

  function status() {
    return [...modules.values()]
      .map((entry) => ({
        id: entry.def.id,
        name: entry.def.name,
        version: entry.def.version,
        description: entry.def.description || '',
        dependencies: entry.def.dependencies || [],
        builtin: entry.builtin,
        state: entry.state,
        error: entry.error,
        loadedAt: entry.loadedAt,
        file: entry.file ? path.basename(entry.file) : null,
      }))
      .sort((a, b) => a.id.localeCompare(b.id));
  }

  function get(id) {
    return modules.get(id) || null;
  }

  function getExtensionCommands() {
    return new Map(extensionCommands);
  }

  function emit(event, payload) {
    const list = hooks.get(event) || [];
    for (const item of list) {
      try {
        item.handler(payload);
      } catch (error) {
        if (logger) logger.warn({ err: error, module: item.module, event }, 'Modul-Hook fehlgeschlagen');
      }
    }
  }

  return {
    register,
    initModule,
    startAll,
    stopAll,
    reload,
    enable,
    disable,
    loadExtensions,
    status,
    get,
    getExtensionCommands,
    emit,
    API_VERSION,
    compareVersions,
  };
}

module.exports = { createModuleRegistry, API_VERSION, compareVersions, ID_PATTERN };
