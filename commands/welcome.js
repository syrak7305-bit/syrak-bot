'use strict';

/**
 * !welcome – Begrüßungstext für neue Gruppenmitglieder.
 */

const { createGreetingCommand } = require('../lib/greetings');

module.exports = createGreetingCommand({
  key: 'welcome',
  name: 'welcome',
  aliases: ['begrüßung', 'begruessung', 'willkommen'],
  description: 'Verwaltet den Begrüßungstext für neue Mitglieder.',
  usage: '!welcome [show|on|off|set <text>|test|reset]',
  label: 'Begrüßung',
  icon: '👋',
  defaultText: 'Willkommen in *{group}*, {user}! 🎉',
});
