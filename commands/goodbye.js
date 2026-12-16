'use strict';

/**
 * !goodbye – Abschiedstext für Mitglieder, die die Gruppe verlassen.
 */

const { createGreetingCommand } = require('../lib/greetings');

module.exports = createGreetingCommand({
  key: 'goodbye',
  name: 'goodbye',
  aliases: ['abschied', 'tschüss', 'tschuess'],
  description: 'Verwaltet den Abschiedstext für Mitglieder, die die Gruppe verlassen.',
  usage: '!goodbye [show|on|off|set <text>|test|reset]',
  label: 'Abschied',
  icon: '👋',
  defaultText: 'Bis bald, {name}! 👋',
});
