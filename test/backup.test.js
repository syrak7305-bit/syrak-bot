'use strict';

/**
 * ============================================================================
 *  Tests: Sichere Backups (SyrakBot 5.0)
 * ============================================================================
 *
 *  Prüft den Backup-Service:
 *    - Backup erstellen (0600, valider Dateiname)
 *    - Auflisten, Wiederherstellen, Aufräumen
 *    - Schutz vor Path-Traversal und beschädigten Dateien
 *    - WhatsApp-Sitzungsdaten werden NICHT gesichert
 *    - Datenbank-Info
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { Store } = require('../lib/store');
const { createBackupService, BACKUP_PATTERN, timestampForFile } = require('../lib/backup');

function makeBackup() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'syrak-backup-'));
  const stateFile = path.join(dir, 'state.json');
  const store = new Store(stateFile, { saveDelayMs: 0 });
  store.load();
  store.updateChat('120363000000000001@g.us', { subject: 'Testgruppe' });
  store.updateUser('4915122222222@s.whatsapp.net', { name: 'Alice' });
  store.setMeta('demo', { value: 42 });
  store.saveNow();

  const backup = createBackupService({
    config: { botName: 'SyrakBot', version: '5.0.0', stateFile },
    logger: null,
    store,
  });

  return {
    dir,
    stateFile,
    store,
    backup,
    close() {
      store.close();
      fs.rmSync(dir, { recursive: true, force: true });
    },
  };
}

/* -------------------------------------------------------------------------- */
/*  Hilfsfunktionen                                                           */
/* -------------------------------------------------------------------------- */

test('timestampForFile erzeugt dateisystemtauglichen Zeitstempel', () => {
  const stamp = timestampForFile(new Date('2025-01-02T03:04:05.678Z'));
  assert.equal(stamp, '2025-01-02T03-04-05-678Z');
  assert.equal(BACKUP_PATTERN.test(`backup-${stamp}.json`), true);
  assert.equal(BACKUP_PATTERN.test('backup-falsch.json'), false);
});

/* -------------------------------------------------------------------------- */
/*  Erstellen & Auflisten                                                     */
/* -------------------------------------------------------------------------- */

test('Backup wird erstellt und mit 0600 gespeichert', () => {
  const h = makeBackup();
  try {
    const result = h.backup.createBackup('test');
    assert.equal(result.ok, true);
    assert.match(result.name, BACKUP_PATTERN);
    assert.ok(result.size > 0);

    const mode = fs.statSync(result.path).mode & 0o777;
    assert.equal(mode, 0o600);
  } finally {
    h.close();
  }
});

test('Backup enthält die Store-Daten', () => {
  const h = makeBackup();
  try {
    const { path: file } = h.backup.createBackup('inhalt');
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
    assert.equal(parsed.meta.kind, 'state');
    assert.equal(parsed.meta.label, 'inhalt');
    assert.ok(parsed.data.chats['120363000000000001@g.us']);
    assert.equal(parsed.data.meta.demo.value, 42);
  } finally {
    h.close();
  }
});

test('listBackups sortiert neueste zuerst', async () => {
  const h = makeBackup();
  try {
    h.backup.createBackup('erste');
    await new Promise((resolve) => setTimeout(resolve, 5));
    h.backup.createBackup('zweite');

    const list = h.backup.listBackups();
    assert.equal(list.length, 2);
    assert.ok(list[0].name > list[1].name);
  } finally {
    h.close();
  }
});

test('Backup-Verzeichnis liegt neben der Zustandsdatei', () => {
  const h = makeBackup();
  try {
    assert.equal(path.dirname(h.backup.backupDir), h.dir);
    assert.equal(path.basename(h.backup.backupDir), 'backups');
  } finally {
    h.close();
  }
});

test('WhatsApp-Sitzungsdaten werden nicht gesichert', () => {
  const h = makeBackup();
  try {
    // auth_info simulieren
    const authDir = path.join(h.dir, 'auth_info');
    fs.mkdirSync(authDir, { recursive: true });
    fs.writeFileSync(path.join(authDir, 'creds.json'), JSON.stringify({ secret: 'geheim' }));

    const { path: file } = h.backup.createBackup('ohne-auth');
    const raw = fs.readFileSync(file, 'utf8');
    assert.equal(raw.includes('geheim'), false);
    assert.equal(raw.includes('auth_info'), false);
  } finally {
    h.close();
  }
});

/* -------------------------------------------------------------------------- */
/*  Wiederherstellen                                                          */
/* -------------------------------------------------------------------------- */

test('Backup lässt sich wiederherstellen', () => {
  const h = makeBackup();
  try {
    const { name } = h.backup.createBackup('vorher');

    // Daten verändern
    h.store.updateChat('120363000000000001@g.us', { subject: 'Geändert' });
    h.store.setMeta('demo', { value: 999 });
    h.store.saveNow();

    const restored = h.backup.restoreBackup(name);
    assert.equal(restored.ok, true);
    assert.equal(h.store.getChat('120363000000000001@g.us').subject, 'Testgruppe');
    assert.equal(h.store.getMeta('demo').value, 42);
  } finally {
    h.close();
  }
});

test('Wiederherstellung legt vorher ein Sicherheitsbackup an', () => {
  const h = makeBackup();
  try {
    const { name } = h.backup.createBackup('original');
    const before = h.backup.listBackups().length;
    h.backup.restoreBackup(name);
    const after = h.backup.listBackups().length;
    assert.equal(after, before + 1);
  } finally {
    h.close();
  }
});

test('Path-Traversal-Namen werden abgelehnt', () => {
  const h = makeBackup();
  try {
    assert.equal(h.backup.restoreBackup('../../etc/passwd').ok, false);
    assert.equal(h.backup.restoreBackup('backup-x.json').ok, false);
    assert.equal(h.backup.restoreBackup('').ok, false);
    assert.equal(h.backup.restoreBackup(null).ok, false);
  } finally {
    h.close();
  }
});

test('Nicht existierendes Backup liefert Fehler', () => {
  const h = makeBackup();
  try {
    const result = h.backup.restoreBackup('backup-2020-01-01T00-00-00-000Z.json');
    assert.equal(result.ok, false);
    assert.match(result.error, /nicht gefunden/);
  } finally {
    h.close();
  }
});

test('Beschädigtes Backup wird erkannt', () => {
  const h = makeBackup();
  try {
    const { name, path: file } = h.backup.createBackup('kaputt');
    fs.writeFileSync(file, 'kein json', 'utf8');
    const result = h.backup.restoreBackup(name);
    assert.equal(result.ok, false);
  } finally {
    h.close();
  }
});

/* -------------------------------------------------------------------------- */
/*  Aufräumen & Info                                                          */
/* -------------------------------------------------------------------------- */

test('pruneBackups behält nur die angegebene Anzahl', async () => {
  const h = makeBackup();
  try {
    for (let i = 0; i < 5; i += 1) {
      h.backup.createBackup(`nr${i}`);
      await new Promise((resolve) => setTimeout(resolve, 3));
    }
    assert.equal(h.backup.listBackups().length, 5);

    const removed = h.backup.pruneBackups(2);
    assert.equal(removed, 3);
    assert.equal(h.backup.listBackups().length, 2);
  } finally {
    h.close();
  }
});

test('pruneBackups entfernt nichts, wenn weniger vorhanden sind', () => {
  const h = makeBackup();
  try {
    h.backup.createBackup('eins');
    assert.equal(h.backup.pruneBackups(10), 0);
    assert.equal(h.backup.listBackups().length, 1);
  } finally {
    h.close();
  }
});

test('getDatabaseInfo liefert Kennzahlen', () => {
  const h = makeBackup();
  try {
    h.backup.createBackup('info');
    const info = h.backup.getDatabaseInfo();
    assert.equal(info.file, 'state.json');
    assert.ok(info.size > 0);
    assert.equal(info.chats, 1);
    assert.equal(info.users, 1);
    assert.ok(info.metaKeys >= 1);
    assert.equal(info.backups, 1);
  } finally {
    h.close();
  }
});

test('listBackups liefert leere Liste ohne Backup-Verzeichnis', () => {
  const h = makeBackup();
  try {
    assert.deepEqual(h.backup.listBackups(), []);
  } finally {
    h.close();
  }
});
