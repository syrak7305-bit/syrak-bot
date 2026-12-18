'use strict';

/**
 * ============================================================================
 *  Tests: Neue Befehle in SyrakBot 5.0
 * ============================================================================
 *
 *  Prüft die neuen Befehle über die echte Registry und den echten Handler:
 *    - Automatisierung: !automations !schedule !announce !reminders !workflow
 *      !events !reports
 *    - Intelligence: !suggest !diagnose !insights !preferences !aistatus !modules
 *    - Gruppe: !groupstats !activity !groupchallenge !competition !polls !modlog
 *      !groupconfig
 *    - Game Center: !quiz !trivia !challenge !achievements !badges !season
 *      !gamecenter
 *    - System: !modules !backup
 *    - Berechtigungen, deaktivierte Befehle, unbekannte Befehle
 */

const test = require('node:test');
const assert = require('node:assert/strict');

const {
  createHarness,
  buildGroupMetadata,
  OWNER_JID,
  USER_JID,
  GROUP_JID,
} = require('./helpers/harness');

function text(harness) {
  const last = harness.lastSent();
  return last ? last.content.text || '' : '';
}

/* -------------------------------------------------------------------------- */
/*  Automatisierung                                                           */
/* -------------------------------------------------------------------------- */

test('!automations zeigt Übersicht', async () => {
  const h = createHarness();
  try {
    await h.runCommand('!automations', { sender: OWNER_JID, chatId: GROUP_JID });
    assert.match(text(h), /Automatisierungen/i);
  } finally {
    h.cleanup();
  }
});

test('!schedule daily legt eine tägliche Aufgabe an', async () => {
  const h = createHarness();
  try {
    h.setGroupMetadata(buildGroupMetadata({ admins: [OWNER_JID] }));
    await h.runCommand('!schedule daily 09:00 Guten Morgen!', { sender: OWNER_JID, chatId: GROUP_JID });
    assert.match(text(h), /Tägliche Aufgabe angelegt/);
    assert.equal(h.automations.list(GROUP_JID).length, 1);

    await h.runCommand('!schedule list', { sender: OWNER_JID, chatId: GROUP_JID });
    assert.match(text(h), /Geplante Aufgaben/);
  } finally {
    h.cleanup();
  }
});

test('!schedule lehnt ungültige Zeitpläne ab', async () => {
  const h = createHarness();
  try {
    h.setGroupMetadata(buildGroupMetadata({ admins: [OWNER_JID] }));
    await h.runCommand('!schedule daily 99:99 Test', { sender: OWNER_JID, chatId: GROUP_JID });
    assert.match(text(h), /Ungültig|Beispiel|Nutzung|!schedule/i);
    assert.equal(h.automations.list(GROUP_JID).length, 0);
  } finally {
    h.cleanup();
  }
});

test('!announce sendet eine Ankündigung', async () => {
  const h = createHarness();
  try {
    h.setGroupMetadata(buildGroupMetadata({ admins: [OWNER_JID] }));
    await h.runCommand('!announce Hallo Welt', { sender: OWNER_JID, chatId: GROUP_JID });
    assert.match(text(h), /Ankündigung/);
    assert.match(text(h), /Hallo Welt/);
  } finally {
    h.cleanup();
  }
});

test('!reminders legt eine Erinnerung an und listet sie', async () => {
  const h = createHarness();
  try {
    await h.runCommand('!reminders add 10m Tee trinken', { sender: OWNER_JID, chatId: GROUP_JID });
    assert.match(text(h), /Erinnerung gesetzt/);

    await h.runCommand('!reminders', { sender: OWNER_JID, chatId: GROUP_JID });
    assert.match(text(h), /Tee trinken/);
  } finally {
    h.cleanup();
  }
});

test('!workflow legt einen mehrstufigen Workflow an', async () => {
  const h = createHarness();
  try {
    h.setGroupMetadata(buildGroupMetadata({ admins: [OWNER_JID] }));
    await h.runCommand('!workflow add Test | 0m | Start | 1h | Ende', { sender: OWNER_JID, chatId: GROUP_JID });
    assert.match(text(h), /Workflow/);
    assert.ok(h.automations.list(GROUP_JID).length >= 1);
  } finally {
    h.cleanup();
  }
});

test('!events legt Ereignis- und Keyword-Automatisierungen an', async () => {
  const h = createHarness();
  try {
    h.setGroupMetadata(buildGroupMetadata({ admins: [OWNER_JID] }));
    await h.runCommand('!events add join Willkommen {mention}!', { sender: OWNER_JID, chatId: GROUP_JID });
    assert.match(text(h), /member_join/);

    await h.runCommand('!events add keyword hilfe Nutze !help', { sender: OWNER_JID, chatId: GROUP_JID });
    assert.match(text(h), /Keyword-Automatisierung/);

    const tasks = h.automations.list(GROUP_JID);
    assert.ok(tasks.some((t) => t.type === 'event'));
    assert.ok(tasks.some((t) => t.type === 'keyword'));
  } finally {
    h.cleanup();
  }
});

test('!reports legt einen täglichen Bericht an', async () => {
  const h = createHarness();
  try {
    h.setGroupMetadata(buildGroupMetadata({ admins: [OWNER_JID] }));
    await h.runCommand('!reports add daily 20:00', { sender: OWNER_JID, chatId: GROUP_JID });
    assert.match(text(h), /Bericht/);
    assert.ok(h.automations.list(GROUP_JID).some((t) => t.type === 'report'));
  } finally {
    h.cleanup();
  }
});

/* -------------------------------------------------------------------------- */
/*  Intelligence                                                              */
/* -------------------------------------------------------------------------- */

test('!suggest liefert Befehlsvorschläge', async () => {
  const h = createHarness();
  try {
    await h.runCommand('!suggest ping', { sender: OWNER_JID, chatId: GROUP_JID });
    assert.match(text(h), /!ping/);
  } finally {
    h.cleanup();
  }
});

test('!diagnose ist nur für den Owner', async () => {
  const h = createHarness();
  try {
    await h.runCommand('!diagnose', { sender: OWNER_JID, chatId: GROUP_JID });
    assert.match(text(h), /Systemdiagnose/);

    h.socket.sent.length = 0;
    await h.runCommand('!diagnose', { sender: USER_JID, chatId: GROUP_JID });
    assert.match(text(h), /Owner/);
  } finally {
    h.cleanup();
  }
});

test('!insights zeigt die Nutzungsanalyse', async () => {
  const h = createHarness();
  try {
    await h.runCommand('!insights', { sender: OWNER_JID, chatId: GROUP_JID });
    assert.match(text(h), /Nutzungsanalyse/);
  } finally {
    h.cleanup();
  }
});

test('!preferences liest und ändert Chat-Präferenzen', async () => {
  const h = createHarness();
  try {
    await h.runCommand('!preferences', { sender: OWNER_JID, chatId: GROUP_JID });
    assert.match(text(h), /Intelligence-Einstellungen/);

    await h.runCommand('!preferences suggestions off', { sender: OWNER_JID, chatId: GROUP_JID });
    assert.match(text(h), /aus/i);
    assert.equal(h.intelligence.getPreferences(GROUP_JID).suggestions, false);
  } finally {
    h.cleanup();
  }
});

test('!aistatus meldet Betrieb ohne AI_API_KEY', async () => {
  const h = createHarness();
  try {
    await h.runCommand('!aistatus', { sender: OWNER_JID, chatId: GROUP_JID });
    const reply = text(h);
    assert.match(reply, /AI-Core Status/);
    assert.match(reply, /nicht konfiguriert/);
    assert.match(reply, /Lokale Intelligence/);
  } finally {
    h.cleanup();
  }
});

/* -------------------------------------------------------------------------- */
/*  Gruppenfunktionen                                                         */
/* -------------------------------------------------------------------------- */

test('!groupstats zeigt Gruppenstatistiken', async () => {
  const h = createHarness();
  try {
    await h.runCommand('!groupstats', { sender: OWNER_JID, chatId: GROUP_JID });
    assert.match(text(h), /Gruppenstatistik/);
  } finally {
    h.cleanup();
  }
});

test('!activity zeigt die aktivsten Mitglieder', async () => {
  const h = createHarness();
  try {
    await h.runCommand('!activity', { sender: OWNER_JID, chatId: GROUP_JID });
    assert.match(text(h), /Aktivste Mitglieder|Aktivität/i);
  } finally {
    h.cleanup();
  }
});

test('!groupchallenge create und list funktionieren', async () => {
  const h = createHarness();
  try {
    await h.runCommand('!groupchallenge create 100 Nachrichten | 100 | Nachrichten', {
      sender: OWNER_JID,
      chatId: GROUP_JID,
    });
    assert.match(text(h), /Challenge/);

    await h.runCommand('!groupchallenge list', { sender: OWNER_JID, chatId: GROUP_JID });
    assert.match(text(h), /100 Nachrichten/);
  } finally {
    h.cleanup();
  }
});

test('!competition create und list funktionieren', async () => {
  const h = createHarness();
  try {
    await h.runCommand('!competition create Quiz-Abend | Punkte sammeln', {
      sender: OWNER_JID,
      chatId: GROUP_JID,
    });
    assert.match(text(h), /Wettbewerb/);

    await h.runCommand('!competition list', { sender: OWNER_JID, chatId: GROUP_JID });
    assert.match(text(h), /Quiz-Abend/);
  } finally {
    h.cleanup();
  }
});

test('!polls create, vote und results funktionieren', async () => {
  const h = createHarness();
  try {
    await h.runCommand('!polls create Pizza? | Ja | Nein', { sender: OWNER_JID, chatId: GROUP_JID });
    const created = text(h);
    assert.match(created, /Pizza\?/);

    const poll = h.groups.listPolls(GROUP_JID)[0];
    assert.ok(poll);

    await h.runCommand(`!polls vote ${poll.id} 1`, { sender: OWNER_JID, chatId: GROUP_JID });
    assert.match(text(h), /Stimme|abgestimmt/i);

    await h.runCommand(`!polls results ${poll.id}`, { sender: OWNER_JID, chatId: GROUP_JID });
    assert.match(text(h), /Ja/);
  } finally {
    h.cleanup();
  }
});

test('!modlog protokolliert Aktionen und zeigt Statistiken', async () => {
  const h = createHarness();
  try {
    await h.runCommand('!modlog add warn @user Regelverstoß', { sender: OWNER_JID, chatId: GROUP_JID });
    assert.match(text(h), /gespeichert/);

    await h.runCommand('!modlog stats', { sender: OWNER_JID, chatId: GROUP_JID });
    assert.match(text(h), /Moderation|Verwarnung|Eintrag/i);
  } finally {
    h.cleanup();
  }
});

test('!groupconfig ist nur für Admins', async () => {
  const h = createHarness();
  try {
    h.setGroupMetadata(buildGroupMetadata({ admins: [OWNER_JID], members: [USER_JID] }));

    await h.runCommand('!groupconfig title Meine Gruppe', { sender: OWNER_JID, chatId: GROUP_JID });
    assert.match(text(h), /Titel gesetzt/);
    assert.equal(h.groups.getProfile(GROUP_JID).title, 'Meine Gruppe');

    h.socket.sent.length = 0;
    await h.runCommand('!groupconfig title Fremd', { sender: USER_JID, chatId: GROUP_JID });
    assert.match(text(h), /Admin/i);
    assert.equal(h.groups.getProfile(GROUP_JID).title, 'Meine Gruppe');
  } finally {
    h.cleanup();
  }
});

test('!groupconfig antispam on aktiviert die Spam-Regel', async () => {
  const h = createHarness();
  try {
    h.setGroupMetadata(buildGroupMetadata({ admins: [OWNER_JID] }));
    await h.runCommand('!groupconfig antispam on', { sender: OWNER_JID, chatId: GROUP_JID });
    assert.match(text(h), /Antispam aktiviert/);
    assert.equal(h.groups.getProfile(GROUP_JID).moderation.antispam, true);
  } finally {
    h.cleanup();
  }
});

/* -------------------------------------------------------------------------- */
/*  Game Center                                                               */
/* -------------------------------------------------------------------------- */

test('!quiz startet eine Frage und nimmt eine Antwort an', async () => {
  const h = createHarness();
  try {
    await h.runCommand('!quiz', { sender: OWNER_JID, chatId: GROUP_JID });
    assert.match(text(h), /Quiz/);

    const session = h.gamecenter.getSession(GROUP_JID);
    assert.ok(session);

    h.socket.sent.length = 0;
    await h.runCommand(`!quiz ${session.question.answer + 1}`, { sender: OWNER_JID, chatId: GROUP_JID });
    assert.match(text(h), /Richtig|Falsch/);
  } finally {
    h.cleanup();
  }
});

test('!trivia startet eine Wissensfrage', async () => {
  const h = createHarness();
  try {
    await h.runCommand('!trivia', { sender: OWNER_JID, chatId: GROUP_JID });
    assert.match(text(h), /Quiz|Trivia|Wissensfrage/i);
  } finally {
    h.cleanup();
  }
});

test('!challenge zeigt die Tageschallenge und schließt sie ab', async () => {
  const h = createHarness();
  try {
    await h.runCommand('!challenge', { sender: OWNER_JID, chatId: GROUP_JID });
    assert.match(text(h), /Tägliche Herausforderung/);

    await h.runCommand('!challenge done', { sender: OWNER_JID, chatId: GROUP_JID });
    assert.match(text(h), /abgeschlossen/i);
  } finally {
    h.cleanup();
  }
});

test('!achievements und !badges funktionieren', async () => {
  const h = createHarness();
  try {
    await h.runCommand('!achievements', { sender: OWNER_JID, chatId: GROUP_JID });
    assert.match(text(h), /Erfolge/);

    await h.runCommand('!badges', { sender: OWNER_JID, chatId: GROUP_JID });
    assert.match(text(h), /Abzeichen|Game Center/i);
  } finally {
    h.cleanup();
  }
});

test('!season zeigt die Saisonrangliste', async () => {
  const h = createHarness();
  try {
    await h.runCommand('!season', { sender: OWNER_JID, chatId: GROUP_JID });
    assert.match(text(h), /Saison/);
  } finally {
    h.cleanup();
  }
});

test('!gamecenter zeigt Profil und Minispiele', async () => {
  const h = createHarness();
  try {
    await h.runCommand('!gamecenter', { sender: OWNER_JID, chatId: GROUP_JID });
    const reply = text(h);
    assert.match(reply, /Game Center/);
    assert.match(reply, /!quiz/);
  } finally {
    h.cleanup();
  }
});

/* -------------------------------------------------------------------------- */
/*  System: Module & Backups                                                  */
/* -------------------------------------------------------------------------- */

test('!modules zeigt registrierte Module', async () => {
  const h = createHarness();
  try {
    h.modules.register({
      id: 'demo',
      name: 'Demo-Modul',
      version: '1.0.0',
      description: 'Testmodul',
      setup() {},
    });

    await h.runCommand('!modules', { sender: OWNER_JID, chatId: GROUP_JID });
    assert.match(text(h), /Demo-Modul/);
  } finally {
    h.cleanup();
  }
});

test('!modules reload/enable/disable ist nur für den Owner', async () => {
  const h = createHarness();
  try {
    h.modules.register({ id: 'demo', name: 'Demo-Modul', version: '1.0.0', setup() {} });

    await h.runCommand('!modules disable demo', { sender: USER_JID, chatId: GROUP_JID });
    assert.match(text(h), /Owner/);
    assert.notEqual(h.modules.get('demo').state, 'disabled');

    h.socket.sent.length = 0;
    await h.runCommand('!modules disable demo', { sender: OWNER_JID, chatId: GROUP_JID });
    assert.equal(h.modules.get('demo').state, 'disabled');
  } finally {
    h.cleanup();
  }
});

test('!backup create erstellt ein Backup', async () => {
  const h = createHarness();
  try {
    await h.runCommand('!backup create testlauf', { sender: OWNER_JID, chatId: GROUP_JID });
    assert.match(text(h), /Backup erstellt/);
    assert.equal(h.backup.listBackups().length, 1);

    await h.runCommand('!backup', { sender: OWNER_JID, chatId: GROUP_JID });
    assert.match(text(h), /Backups/);
  } finally {
    h.cleanup();
  }
});

test('!backup ist nur für den Owner', async () => {
  const h = createHarness();
  try {
    await h.runCommand('!backup create fremd', { sender: USER_JID, chatId: GROUP_JID });
    assert.match(text(h), /Owner/);
    assert.equal(h.backup.listBackups().length, 0);
  } finally {
    h.cleanup();
  }
});

/* -------------------------------------------------------------------------- */
/*  Querschnitt: deaktivierte Befehle & unbekannte Befehle                    */
/* -------------------------------------------------------------------------- */

test('global deaktivierte Befehle werden still ignoriert', async () => {
  const h = createHarness();
  try {
    h.store.setMeta('commandSettings', { disabled: ['ping'] });

    h.socket.sent.length = 0;
    await h.runCommand('!ping', { sender: OWNER_JID, chatId: GROUP_JID });
    assert.equal(h.socket.sent.length, 0);

    h.store.setMeta('commandSettings', { disabled: [] });
    await h.runCommand('!ping', { sender: OWNER_JID, chatId: GROUP_JID });
    assert.ok(h.socket.sent.length > 0);
  } finally {
    h.cleanup();
  }
});

test('unbekannter Befehl erhält Vorschläge mit Help-Hinweis', async () => {
  const h = createHarness();
  try {
    await h.runCommand('!pign', { sender: OWNER_JID, chatId: GROUP_JID });
    const reply = text(h);
    assert.match(reply, /Unbekannter Befehl/);
    assert.match(reply, /!ping/);
    assert.match(reply, /!help/);
  } finally {
    h.cleanup();
  }
});

test('alle neuen Befehle sind in der Registry vorhanden', () => {
  const h = createHarness();
  try {
    const names = [
      'automations', 'schedule', 'announce', 'reminders', 'workflow', 'events', 'reports',
      'suggest', 'diagnose', 'insights', 'preferences', 'aistatus',
      'groupstats', 'activity', 'groupchallenge', 'competition', 'polls', 'modlog', 'groupconfig',
      'quiz', 'trivia', 'challenge', 'achievements', 'badges', 'season', 'gamecenter',
      'modules', 'backup',
    ];
    for (const name of names) {
      assert.ok(h.registry.get(name), `Befehl ${name} fehlt in der Registry`);
    }
  } finally {
    h.cleanup();
  }
});
