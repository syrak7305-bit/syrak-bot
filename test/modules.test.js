'use strict';

/**
 * ============================================================================
 *  Tests: Modulsystem (SyrakBot 5.0)
 * ============================================================================
 *
 *  Prüft die zentrale Modul-Registry:
 *    - Validierung von Modul-Manifesten
 *    - Registrierung, Abhängigkeiten und Isolation fehlerhafter Module
 *    - Kontrolliertes Neuladen, Aktivieren und Deaktivieren
 *    - Laden lokaler Erweiterungsmodule inkl. Befehlsregistrierung
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { Store } = require('../lib/store');
const { createModuleRegistry, API_VERSION, compareVersions, ID_PATTERN } = require('../lib/modules');

function makeRegistry() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'syrak-mod-'));
  const store = new Store(path.join(dir, 'state.json'), { saveDelayMs: 0 });
  store.load();

  const registry = createModuleRegistry({
    config: { prefix: '!', botName: 'SyrakBot' },
    logger: null,
    store,
    services: { demo: { hello: () => 'hi' } },
  });

  return {
    dir,
    store,
    registry,
    close() {
      registry.stopAll();
      store.close();
      fs.rmSync(dir, { recursive: true, force: true });
    },
  };
}

function goodModule(overrides = {}) {
  return {
    id: 'testmod',
    name: 'Testmodul',
    version: '1.0.0',
    description: 'Ein Testmodul',
    dependencies: [],
    setup(api) {
      api.registerCommand({
        name: 'testcmd',
        description: 'Testbefehl',
        execute: async () => 'ok',
      });
    },
    ...overrides,
  };
}

/* -------------------------------------------------------------------------- */
/*  Hilfsfunktionen                                                           */
/* -------------------------------------------------------------------------- */

test('compareVersions vergleicht Versionen korrekt', () => {
  assert.ok(compareVersions('1.2.0', '1.1.9') > 0);
  assert.ok(compareVersions('1.0.0', '1.0.0') === 0);
  assert.ok(compareVersions('0.9.0', '1.0.0') < 0);
});

test('ID_PATTERN akzeptiert nur gültige Modul-IDs', () => {
  assert.equal(ID_PATTERN.test('example'), true);
  assert.equal(ID_PATTERN.test('my-module_1'), true);
  assert.equal(ID_PATTERN.test('UPPER'), false);
  assert.equal(ID_PATTERN.test('a'), false);
  assert.equal(ID_PATTERN.test('mit leerzeichen'), false);
});

/* -------------------------------------------------------------------------- */
/*  Validierung & Registrierung                                               */
/* -------------------------------------------------------------------------- */

test('gültiges Modul wird registriert', () => {
  const h = makeRegistry();
  try {
    const result = h.registry.register(goodModule());
    assert.equal(result.ok, true);
    assert.equal(result.id, 'testmod');

    const status = h.registry.status();
    assert.equal(status.length, 1);
    assert.equal(status[0].state, 'registered');
  } finally {
    h.close();
  }
});

test('ungültige Modul-Manifeste werden abgelehnt', () => {
  const h = makeRegistry();
  try {
    assert.equal(h.registry.register(null).ok, false);
    assert.equal(h.registry.register({ id: 'BAD', name: 'x', version: '1.0.0' }).ok, false);
    assert.equal(h.registry.register({ id: 'okid', name: '', version: '1.0.0' }).ok, false);
    assert.equal(h.registry.register({ id: 'okid', name: 'x', version: '1.0' }).ok, false);
    assert.equal(
      h.registry.register({ id: 'okid', name: 'x', version: '1.0.0', apiVersion: 99 }).ok,
      false,
    );
    assert.equal(
      h.registry.register({ id: 'okid', name: 'x', version: '1.0.0', dependencies: 'nope' }).ok,
      false,
    );
  } finally {
    h.close();
  }
});

test('doppelte Modul-ID wird abgelehnt', () => {
  const h = makeRegistry();
  try {
    assert.equal(h.registry.register(goodModule()).ok, true);
    const second = h.registry.register(goodModule());
    assert.equal(second.ok, false);
    assert.match(second.error, /bereits registriert/);
  } finally {
    h.close();
  }
});

/* -------------------------------------------------------------------------- */
/*  Initialisierung & Isolation                                               */
/* -------------------------------------------------------------------------- */

test('Modul wird initialisiert und registriert Befehle', () => {
  const h = makeRegistry();
  try {
    h.registry.register(goodModule());
    const init = h.registry.initModule('testmod');
    assert.equal(init.ok, true);

    const entry = h.registry.get('testmod');
    assert.equal(entry.state, 'active');

    const commands = h.registry.getExtensionCommands();
    assert.ok(commands.has('testcmd'));
  } finally {
    h.close();
  }
});

test('fehlerhaftes Modul wird isoliert und bricht den Start nicht ab', () => {
  const h = makeRegistry();
  try {
    h.registry.register(
      goodModule({
        id: 'broken',
        name: 'Kaputt',
        setup() {
          throw new Error('Absichtlicher Fehler');
        },
      }),
    );
    h.registry.register(goodModule({ id: 'healthy', name: 'Gesund' }));

    const results = h.registry.startAll();
    const broken = results.find((r) => r.id === 'broken');
    const healthy = results.find((r) => r.id === 'healthy');

    assert.equal(broken.ok, false);
    assert.match(broken.error, /Absichtlicher Fehler/);
    assert.equal(healthy.ok, true);

    const entry = h.registry.get('broken');
    assert.equal(entry.state, 'error');
  } finally {
    h.close();
  }
});

test('fehlende Abhängigkeit führt zur Isolation', () => {
  const h = makeRegistry();
  try {
    h.registry.register(goodModule({ id: 'needsdep', name: 'Braucht Dep', dependencies: ['core'] }));
    const init = h.registry.initModule('needsdep');
    assert.equal(init.ok, false);
    assert.match(init.error, /Fehlende Abhängigkeiten/);

    const entry = h.registry.get('needsdep');
    assert.equal(entry.state, 'error');
  } finally {
    h.close();
  }
});

test('vorhandene Abhängigkeit erlaubt Initialisierung', () => {
  const h = makeRegistry();
  try {
    h.registry.register(goodModule({ id: 'core', name: 'Kern' }));
    h.registry.register(
      goodModule({
        id: 'plugin',
        name: 'Plugin',
        dependencies: ['core'],
        setup(api) {
          api.registerCommand({ name: 'plugincmd', description: 'Plugin', execute: async () => 'ok' });
        },
      }),
    );

    assert.equal(h.registry.initModule('core').ok, true);
    assert.equal(h.registry.initModule('plugin').ok, true);
  } finally {
    h.close();
  }
});

/* -------------------------------------------------------------------------- */
/*  Aktivieren, Deaktivieren, Neuladen                                        */
/* -------------------------------------------------------------------------- */

test('Modul deaktivieren und wieder aktivieren', () => {
  const h = makeRegistry();
  try {
    h.registry.register(goodModule());
    h.registry.initModule('testmod');

    const disabled = h.registry.disable('testmod');
    assert.equal(disabled.ok, true);
    assert.equal(h.registry.get('testmod').state, 'disabled');

    const enabled = h.registry.enable('testmod');
    assert.equal(enabled.ok, true);
    assert.equal(h.registry.get('testmod').state, 'active');
  } finally {
    h.close();
  }
});

test('deaktiviertes Modul bleibt nach Neustart deaktiviert', () => {
  const h = makeRegistry();
  try {
    h.registry.register(goodModule());
    h.registry.disable('testmod');

    const second = createModuleRegistry({
      config: { prefix: '!', botName: 'SyrakBot' },
      logger: null,
      store: h.store,
      services: {},
    });
    second.register(goodModule());
    assert.equal(second.get('testmod').state, 'disabled');
  } finally {
    h.close();
  }
});

test('Neuladen eines eingebauten Moduls funktioniert', () => {
  const h = makeRegistry();
  try {
    h.registry.register(goodModule(), { builtin: true });
    h.registry.initModule('testmod');
    const reloaded = h.registry.reload('testmod');
    assert.equal(reloaded.ok, true);
    assert.equal(h.registry.get('testmod').state, 'active');
  } finally {
    h.close();
  }
});

test('Neuladen eines unbekannten Moduls liefert Fehler', () => {
  const h = makeRegistry();
  try {
    const result = h.registry.reload('gibtsnicht');
    assert.equal(result.ok, false);
    assert.match(result.error, /nicht gefunden/);
  } finally {
    h.close();
  }
});

/* -------------------------------------------------------------------------- */
/*  Erweiterungsmodule                                                        */
/* -------------------------------------------------------------------------- */

test('Erweiterungsmodule aus Verzeichnis werden geladen und _-Dateien übersprungen', () => {
  const h = makeRegistry();
  try {
    const extDir = path.join(h.dir, 'modules');
    fs.mkdirSync(extDir, { recursive: true });

    fs.writeFileSync(
      path.join(extDir, 'ext.js'),
      `module.exports = {
        id: 'extmod',
        name: 'Erweiterung',
        version: '1.0.0',
        description: 'Test',
        setup(api) {
          api.registerCommand({ name: 'extcmd', description: 'Ext', execute: async () => 'ok' });
        },
      };`,
    );
    fs.writeFileSync(path.join(extDir, '_skip.js'), `module.exports = { id: 'skipped', name: 'x', version: '1.0.0' };`);
    fs.writeFileSync(path.join(extDir, 'broken.js'), `throw new Error('Ladefehler');`);

    const results = h.registry.loadExtensions(extDir);
    const ext = results.find((r) => r.file === 'ext.js');
    assert.ok(ext);
    assert.equal(ext.ok, true);

    const skipped = results.find((r) => r.file === '_skip.js');
    assert.equal(skipped, undefined);

    const broken = results.find((r) => r.file === 'broken.js');
    assert.equal(broken.ok, false);

    // Modul wurde registriert (noch nicht initialisiert)
    assert.ok(h.registry.get('extmod'));
  } finally {
    h.close();
  }
});

test('Beispielmodul im Projektverzeichnis ist gültig', () => {
  const h = makeRegistry();
  try {
    const modulesDir = path.join(__dirname, '..', 'modules');
    const results = h.registry.loadExtensions(modulesDir);
    const example = results.find((r) => r.file === 'example.js');
    assert.ok(example, 'example.js sollte geladen werden');
    assert.equal(example.ok, true);

    // Template-Datei wird wegen _-Präfix übersprungen
    const template = results.find((r) => r.file === '_template.js');
    assert.equal(template, undefined);
  } finally {
    h.close();
  }
});

test('API_VERSION ist 1', () => {
  assert.equal(API_VERSION, 1);
});
