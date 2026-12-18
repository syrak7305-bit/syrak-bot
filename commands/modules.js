'use strict';

/**
 * !modules – Übersicht und Verwaltung der SyrakBot-Module.
 *
 *   !modules                → Liste aller Module mit Status
 *   !modules reload <id>    → Modul kontrolliert neu laden (Owner)
 *   !modules enable <id>    → Modul aktivieren (Owner)
 *   !modules disable <id>   → Modul deaktivieren (Owner)
 *
 * Module laufen isoliert: Ein fehlerhaftes Modul setzt nur sich selbst auf
 * "error" und reißt den Bot nicht mit. Fremde Module werden nie ungeprüft
 * ausgeführt – Erweiterungen liegen lokal in `modules/` und werden nur mit
 * gültigem Manifest geladen.
 */

const STATE_LABELS = {
  registered: 'registriert',
  active: 'aktiv',
  disabled: 'deaktiviert',
  error: 'Fehler',
};

module.exports = {
  name: 'modules',
  aliases: ['module', 'modul', 'erweiterungen'],
  description: 'Zeigt und verwaltet die Module des Bots.',
  usage: '!modules [reload|enable|disable <id>]',
  category: 'System',

  async execute(ctx) {
    const { modules, args, reply, isOwner } = ctx;

    if (!modules) {
      await reply('⚠️ Das Modulsystem ist nicht verfügbar.');
      return;
    }

    const sub = String(args[0] || '').toLowerCase();

    if (!sub) {
      const list = modules.status();
      if (list.length === 0) {
        await reply('🧩 Es sind keine Module registriert.');
        return;
      }

      const lines = list.map((mod) => {
        const label = STATE_LABELS[mod.state] || mod.state;
        const builtin = mod.builtin ? ' (integriert)' : '';
        const err = mod.error ? `\n   ⚠️ ${mod.error}` : '';
        return `• *${mod.name}* \`${mod.id}\` v${mod.version} – ${label}${builtin}${err}`;
      });

      await reply(`🧩 *Module (${list.length})*\n\n${lines.join('\n')}`);
      return;
    }

    if (['reload', 'enable', 'disable'].includes(sub)) {
      if (!isOwner) {
        await reply('⛔ Nur der Owner kann Module verwalten.');
        return;
      }

      const id = String(args[1] || '').trim();
      if (!id) {
        await reply(`ℹ️ Nutzung: *!modules ${sub} <id>*`);
        return;
      }

      let result;
      if (sub === 'reload') result = await modules.reload(id);
      else if (sub === 'enable') result = modules.enable(id);
      else result = modules.disable(id);

      if (!result || !result.ok) {
        await reply(`⚠️ ${result?.error || 'Aktion fehlgeschlagen.'}`);
        return;
      }

      const action = sub === 'reload' ? 'neu geladen' : sub === 'enable' ? 'aktiviert' : 'deaktiviert';
      await reply(`✅ Modul \`${id}\` wurde ${action}.`);
      return;
    }

    await reply('ℹ️ Nutzung: *!modules* · *!modules reload|enable|disable <id>*');
  },
};
