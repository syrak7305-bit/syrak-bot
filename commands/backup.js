'use strict';

/**
 * !backup – sichere Backups der Bot-Datenbank.
 *
 *   !backup                 → Übersicht (Datenbank + letzte Backups)
 *   !backup create [label]  → Backup erstellen
 *   !backup restore <name>  → Backup wiederherstellen (legt vorher ein Sicherheitsbackup an)
 *   !backup prune [keep]    → alte Backups aufräumen
 *
 * Nur der Owner kann Backups verwalten. Backups enthalten ausschließlich die
 * Zustandsdatei (Chats, Nutzer, Metadaten) – niemals die WhatsApp-Auth-Daten
 * (`auth_info/`) und niemals Secrets aus der `.env`.
 */

const { formatBytes } = require('../lib/format');

module.exports = {
  name: 'backup',
  aliases: ['backups', 'sicherung'],
  description: 'Erstellt, listet und stellt Backups der Bot-Datenbank wieder her.',
  usage: '!backup [create|restore|prune]',
  category: 'System',
  ownerOnly: true,

  async execute(ctx) {
    const { backup, args, reply } = ctx;

    if (!backup) {
      await reply('⚠️ Der Backup-Dienst ist nicht verfügbar.');
      return;
    }

    const sub = String(args[0] || '').toLowerCase();

    if (!sub || sub === 'list') {
      const info = backup.getDatabaseInfo();
      const backups = backup.listBackups();
      const lines = [
        '💾 *Backups*',
        `Datenbank: ${info.file} · ${formatBytes(info.size)} · ${info.chats} Chats · ${info.users} Nutzer`,
        `Backups: ${backups.length}`,
      ];
      if (backups.length > 0) {
        lines.push('');
        for (const item of backups.slice(0, 8)) {
          lines.push(`• \`${item.name}\` – ${formatBytes(item.size)}`);
        }
      }
      lines.push('', 'Nutzung: *!backup create* · *!backup restore <name>* · *!backup prune <anzahl>*');
      await reply(lines.join('\n'));
      return;
    }

    if (sub === 'create') {
      const label = args.slice(1).join(' ').trim();
      const result = backup.createBackup(label || 'manuell');
      if (!result.ok) {
        await reply(`⚠️ Backup fehlgeschlagen: ${result.error || 'unbekannter Fehler'}`);
        return;
      }
      await reply(`✅ Backup erstellt: \`${result.name}\` (${formatBytes(result.size)})`);
      return;
    }

    if (sub === 'restore') {
      const name = String(args[1] || '').trim();
      if (!name) {
        await reply('ℹ️ Nutzung: *!backup restore <name>*');
        return;
      }
      const result = backup.restoreBackup(name);
      if (!result.ok) {
        await reply(`⚠️ Wiederherstellung fehlgeschlagen: ${result.error || 'unbekannter Fehler'}`);
        return;
      }
      await reply(`✅ Backup \`${name}\` wiederhergestellt. Vorher wurde ein Sicherheitsbackup angelegt.`);
      return;
    }

    if (sub === 'prune') {
      const keep = Math.max(1, Math.min(50, Number(args[1]) || 5));
      const removed = backup.pruneBackups(keep);
      await reply(`🧹 ${removed} alte Backup(s) entfernt. Es bleiben die neuesten ${keep}.`);
      return;
    }

    await reply('ℹ️ Nutzung: *!backup* · *!backup create* · *!backup restore <name>* · *!backup prune <anzahl>*');
  },
};
