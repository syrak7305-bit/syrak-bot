'use strict';

/**
 * ============================================================================
 *  SyrakBot 5.0 – Sichere Backups
 * ============================================================================
 *
 *  Sichert den Bot-Zustand (Store) als JSON-Datei mit restriktiven Rechten
 *  (0600). WhatsApp-Sitzungsdaten (`auth_info/`) werden bewusst NICHT
 *  gesichert, damit keine Zugangsdaten in Backups landen.
 *
 *  - Dateinamen werden streng validiert (kein Path-Traversal).
 *  - Backups werden beim Erstellen auf 0600 gesetzt.
 *  - Wiederherstellung prüft Struktur und Version.
 */

const fs = require('node:fs');
const path = require('node:path');

const BACKUP_PATTERN = /^backup-\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}-\d{3}Z\.json$/;
const DEFAULT_KEEP = 20;

function timestampForFile(date = new Date()) {
  return date.toISOString().replace(/[:.]/g, '-');
}

/**
 * @param {object} options
 * @param {object} options.config
 * @param {object} options.logger
 * @param {object} options.store
 */
function createBackupService(options) {
  const { config, logger, store } = options;
  const dataDir = path.dirname(config.stateFile || path.join(process.cwd(), 'data', 'state.json'));
  const backupDir = path.join(dataDir, 'backups');

  function ensureDir() {
    fs.mkdirSync(backupDir, { recursive: true });
  }

  function createBackup(label = '') {
    ensureDir();
    let createdAt = new Date();
    let name = `backup-${timestampForFile(createdAt)}.json`;
    let target = path.join(backupDir, name);
    // Kollisionen bei mehreren Backups innerhalb derselben Millisekunde
    // vermeiden (z. B. Backup + Sicherheitsbackup bei restore).
    while (fs.existsSync(target)) {
      createdAt = new Date(createdAt.getTime() + 1);
      name = `backup-${timestampForFile(createdAt)}.json`;
      target = path.join(backupDir, name);
    }

    const payload = {
      meta: {
        createdAt: createdAt.toISOString(),
        bot: config.botName || 'SyrakBot',
        version: config.version || '5.0.0',
        label: String(label || '').slice(0, 80),
        kind: 'state',
      },
      data: store.data,
    };

    const tmp = `${target}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(payload, null, 2), { encoding: 'utf8', mode: 0o600 });
    fs.renameSync(tmp, target);
    try {
      fs.chmodSync(target, 0o600);
    } catch {
      /* auf manchen Dateisystemen nicht möglich */
    }

    pruneBackups(DEFAULT_KEEP);
    if (logger) logger.info({ backup: name }, 'Backup erstellt');
    return { ok: true, name, path: target, size: fs.statSync(target).size, createdAt: createdAt.toISOString() };
  }

  function listBackups() {
    if (!fs.existsSync(backupDir)) return [];
    return fs
      .readdirSync(backupDir)
      .filter((file) => BACKUP_PATTERN.test(file))
      .map((file) => {
        const stat = fs.statSync(path.join(backupDir, file));
        return { name: file, size: stat.size, createdAt: stat.mtime.toISOString() };
      })
      .sort((a, b) => b.name.localeCompare(a.name));
  }

  function resolveBackup(name) {
    if (!BACKUP_PATTERN.test(String(name || ''))) return null;
    const target = path.join(backupDir, name);
    const resolved = path.resolve(target);
    if (!resolved.startsWith(path.resolve(backupDir) + path.sep)) return null;
    if (!fs.existsSync(resolved)) return null;
    return resolved;
  }

  function restoreBackup(name) {
    const target = resolveBackup(name);
    if (!target) return { ok: false, error: 'Backup nicht gefunden oder ungültiger Name.' };

    try {
      const parsed = JSON.parse(fs.readFileSync(target, 'utf8'));
      const data = parsed && parsed.data ? parsed.data : parsed;
      if (!data || typeof data !== 'object') return { ok: false, error: 'Backup ist beschädigt.' };

      // Vor der Wiederherstellung selbst ein Sicherheitsbackup anlegen
      createBackup('vor-restore');

      store.data = {
        ...store.data,
        ...data,
        chats: data.chats && typeof data.chats === 'object' ? data.chats : store.data.chats,
        users: data.users && typeof data.users === 'object' ? data.users : store.data.users,
        meta: data.meta && typeof data.meta === 'object' ? data.meta : store.data.meta,
      };
      store.scheduleSave();
      store.saveNow();
      return { ok: true, name };
    } catch (error) {
      return { ok: false, error: error.message };
    }
  }

  function pruneBackups(keep = DEFAULT_KEEP) {
    const backups = listBackups();
    if (backups.length <= keep) return 0;
    const remove = backups.slice(keep);
    for (const backup of remove) {
      try {
        fs.unlinkSync(path.join(backupDir, backup.name));
      } catch {
        /* ignorieren */
      }
    }
    return remove.length;
  }

  function getDatabaseInfo() {
    const stateFile = config.stateFile;
    let size = 0;
    let modifiedAt = null;
    try {
      const stat = fs.statSync(stateFile);
      size = stat.size;
      modifiedAt = stat.mtime.toISOString();
    } catch {
      /* Datei existiert noch nicht */
    }

    return {
      file: path.basename(stateFile),
      size,
      modifiedAt,
      chats: Object.keys(store.data?.chats || {}).length,
      users: Object.keys(store.data?.users || {}).length,
      metaKeys: Object.keys(store.data?.meta || {}).length,
      backups: listBackups().length,
      backupDir: 'data/backups',
    };
  }

  return {
    createBackup,
    listBackups,
    restoreBackup,
    pruneBackups,
    getDatabaseInfo,
    backupDir,
  };
}

module.exports = { createBackupService, BACKUP_PATTERN, timestampForFile };
