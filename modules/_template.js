'use strict';

/**
 * ============================================================================
 *  SyrakBot – Modul-Vorlage
 * ============================================================================
 *
 *  Diese Datei beginnt mit `_` und wird daher NICHT automatisch geladen.
 *  Kopiere sie zu `mein-modul.js`, passe ID/Name/Version an und implementiere
 *  deine Logik in `setup(api)`.
 *
 *  Die vollständige Dokumentation steht in `modules/README.md`.
 */

module.exports = {
  id: 'mein-modul',
  name: 'Mein Modul',
  version: '1.0.0',
  description: 'Beschreibe hier, was dein Modul tut.',
  dependencies: [],
  apiVersion: 1,

  setup(api) {
    api.registerCommand({
      name: 'meinbefehl',
      aliases: ['mb'],
      description: 'Ein Beispielbefehl aus einem Modul.',
      usage: '!meinbefehl',
      category: 'Modul',
      execute(ctx) {
        ctx.reply(`Hallo! Dieses Modul läuft mit API v${api.apiVersion}.`);
      },
    });
  },

  stop() {
    // Optional: Ressourcen freigeben.
  },
};
