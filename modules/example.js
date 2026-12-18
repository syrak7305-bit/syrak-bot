'use strict';

/**
 * ============================================================================
 *  SyrakBot – Beispiel-Erweiterungsmodul
 * ============================================================================
 *
 *  Zeigt die Nutzung der Modul-Schnittstelle:
 *    - registriert den Befehl `!modulinfo`
 *    - registriert einen optionalen Hook für eingehende Nachrichten
 *
 *  Dieses Modul ist bewusst klein und harmlos und dient als Vorlage.
 */

const startedAt = Date.now();

module.exports = {
  id: 'example',
  name: 'Beispielmodul',
  version: '1.0.0',
  description: 'Beispielmodul, das die Modul-Schnittstelle demonstriert.',
  dependencies: [],
  apiVersion: 1,

  setup(api) {
    api.registerCommand({
      name: 'modulinfo',
      aliases: ['beispielmodul'],
      description: 'Zeigt Informationen zum Beispielmodul.',
      usage: '!modulinfo',
      category: 'Modul',
      execute(ctx) {
        const uptime = Math.max(0, Math.floor((Date.now() - startedAt) / 1000));
        ctx.reply(
          `🧩 *Beispielmodul* v1.0.0\n` +
            `Schnittstelle: API v${api.apiVersion}\n` +
            `Modul-ID: ${api.moduleId}\n` +
            `Aktiv seit: ${uptime}s`,
        );
      },
    });

    api.on('message', () => {
      // Absichtlich leer: zeigt, wie ein Hook registriert wird.
    });
  },

  stop() {
    // Keine Ressourcen freizugeben.
  },
};
