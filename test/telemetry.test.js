'use strict';

/**
 * ============================================================================
 *  Tests: Telemetrie (SyrakBot 4.0)
 * ============================================================================
 *
 *  Prüft die Datengrundlage des Control Center Dashboards:
 *    - Verbindungsstatus inkl. Zustandsdauer
 *    - Aktivitäts- und Fehler-Ringpuffer mit Obergrenzen
 *    - Datenschutz: keine DM-Nummern, keine Nachrichteninhalte, Sanitizing
 *    - Gruppen-Metadaten und Aktivitätszähler
 *    - Verlaufsproben und Snapshot
 *    - Subscribe/Emit
 */

const test = require('node:test');
const assert = require('node:assert/strict');

const { createTelemetry, sanitizeText, chatRef } = require('../lib/telemetry');

/* -------------------------------------------------------------------------- */
/*  Sanitizing                                                                */
/* -------------------------------------------------------------------------- */

test('sanitizeText maskiert Telefonnummern, JIDs und Tokens', () => {
  assert.equal(sanitizeText('Fehler bei 4915111111111@s.whatsapp.net'), 'Fehler bei [jid]');
  assert.match(sanitizeText('Anruf von +49 151 11111111 fehlgeschlagen'), /\[nummer\]/);
  assert.equal(sanitizeText('Authorization: Bearer abc.def.ghi'), 'Authorization: Bearer [token]');
  assert.match(sanitizeText('Key sk-abcdefghijklmnopqrstuvwxyz'), /\[secret\]/);
  assert.match(sanitizeText('hash 0123456789abcdef0123456789abcdef'), /\[hex\]/);
  assert.equal(sanitizeText(null), '');
  assert.equal(sanitizeText(undefined), '');
});

test('sanitizeText kürzt überlange Texte', () => {
  const result = sanitizeText('x'.repeat(2000));
  assert.ok(result.length <= 500);
  assert.ok(result.endsWith('...'));
});

test('chatRef trennt Gruppen von Direktchats', () => {
  assert.deepEqual(chatRef('120363000000000001@g.us'), {
    ref: '120363000000000001@g.us',
    type: 'group',
  });
  assert.deepEqual(chatRef('4915111111111@s.whatsapp.net'), { ref: 'direct', type: 'direct' });
  assert.deepEqual(chatRef('123456789012345@lid'), { ref: 'direct', type: 'direct' });
  assert.deepEqual(chatRef(''), { ref: 'other', type: 'other' });
});

/* -------------------------------------------------------------------------- */
/*  Verbindung                                                                */
/* -------------------------------------------------------------------------- */

test('setConnection verfolgt Statuswechsel und Zustandsdauer', () => {
  let clock = 1000;
  const telemetry = createTelemetry({ now: () => clock });

  assert.equal(telemetry.getConnection().state, 'starting');

  telemetry.setConnection('qr', { qr: true });
  assert.equal(telemetry.getConnection().state, 'qr');
  assert.equal(telemetry.getConnection().lastQrAt, 1000);

  clock = 5000;
  telemetry.setConnection('open', { botJid: '4915000000000@s.whatsapp.net' });
  const open = telemetry.getConnection();
  assert.equal(open.state, 'open');
  assert.equal(open.since, 5000);
  assert.equal(open.lastError, null);
  assert.equal(open.botJid, '4915000000000@s.whatsapp.net');

  clock = 9000;
  assert.equal(telemetry.getConnection().stateDurationMs, 4000);

  telemetry.setConnection('reconnecting', { attempts: 3, error: 'Verbindung zu 4915111111111@s.whatsapp.net verloren' });
  const reconnecting = telemetry.getConnection();
  assert.equal(reconnecting.attempts, 3);
  assert.equal(reconnecting.lastError, 'Verbindung zu [jid] verloren');

  telemetry.setConnection('open');
  assert.equal(telemetry.getConnection().lastError, null);
});

test('unbekannter Verbindungsstatus wird als error behandelt', () => {
  const telemetry = createTelemetry();
  telemetry.setConnection('quatsch');
  assert.equal(telemetry.getConnection().state, 'error');
});

/* -------------------------------------------------------------------------- */
/*  Aktivität & Fehler                                                        */
/* -------------------------------------------------------------------------- */

test('recordActivity speichert Metadaten ohne DM-Nummern', () => {
  const telemetry = createTelemetry();

  const dm = telemetry.recordActivity({
    type: 'command',
    chatId: '4915111111111@s.whatsapp.net',
    command: 'ping',
    durationMs: 12.6,
  });

  assert.equal(dm.chatRef, 'direct');
  assert.equal(dm.chatType, 'direct');
  assert.equal(dm.command, 'ping');
  assert.equal(dm.durationMs, 13);
  assert.equal(JSON.stringify(dm).includes('4915111111111'), false);

  const group = telemetry.recordActivity({
    type: 'message',
    chatId: '120363000000000001@g.us',
    detail: 'Nachricht von 4915111111111@s.whatsapp.net',
  });
  assert.equal(group.chatRef, '120363000000000001@g.us');
  assert.equal(group.chatType, 'group');
  assert.equal(group.detail, 'Nachricht von [jid]');
});

test('Aktivitäts-Ringpuffer respektiert die Obergrenze und liefert neueste zuerst', () => {
  const telemetry = createTelemetry({ maxActivity: 5 });

  for (let index = 1; index <= 8; index += 1) {
    telemetry.recordActivity({ type: 'message', chatId: '120363000000000001@g.us', command: `cmd${index}` });
  }

  const activity = telemetry.getActivity(10);
  assert.equal(activity.length, 5);
  assert.equal(activity[0].command, 'cmd8');
  assert.equal(activity[4].command, 'cmd4');
});

test('recordError sanitized und begrenzt das Fehlerprotokoll', () => {
  const telemetry = createTelemetry({ maxErrors: 3 });

  for (let index = 1; index <= 5; index += 1) {
    telemetry.recordError({
      scope: 'handler',
      message: `Fehler ${index} bei 4915111111111@s.whatsapp.net`,
      code: 'E_TEST',
      chatId: '4915111111111@s.whatsapp.net',
    });
  }

  const errors = telemetry.getErrors(10);
  assert.equal(errors.length, 3);
  assert.equal(errors[0].message, 'Fehler 5 bei [jid]');
  assert.equal(errors[0].chatRef, 'direct');
  assert.equal(errors[0].code, 'E_TEST');
});

/* -------------------------------------------------------------------------- */
/*  Gruppen                                                                   */
/* -------------------------------------------------------------------------- */

test('setGroups übernimmt Metadaten und ignoriert Nicht-Gruppen', () => {
  const telemetry = createTelemetry();

  telemetry.setGroups([
    {
      jid: '120363000000000001@g.us',
      subject: 'Testgruppe',
      participants: [{ admin: 'superadmin' }, { admin: 'admin' }, {}],
    },
    { jid: '4915111111111@s.whatsapp.net', subject: 'Kein Gruppe' },
    null,
  ]);

  const groups = telemetry.getGroups();
  assert.equal(groups.length, 1);
  assert.equal(groups[0].subject, 'Testgruppe');
  assert.equal(groups[0].participants, 3);
  assert.equal(groups[0].admins, 2);
  assert.equal(groups[0].messages, 0);
});

test('recordGroupActivity zählt Nachrichten und Befehle', () => {
  const telemetry = createTelemetry();
  telemetry.setGroups([{ jid: '120363000000000001@g.us', subject: 'Testgruppe', participants: 2 }]);

  telemetry.recordGroupActivity('120363000000000001@g.us');
  telemetry.recordGroupActivity('120363000000000001@g.us', { command: true });
  telemetry.recordGroupActivity('4915111111111@s.whatsapp.net', { command: true });

  const [group] = telemetry.getGroups();
  assert.equal(group.messages, 2);
  assert.equal(group.commands, 1);
  assert.ok(group.lastActivityAt > 0);
});

/* -------------------------------------------------------------------------- */
/*  Verlauf & Snapshot                                                        */
/* -------------------------------------------------------------------------- */

test('sample begrenzt die Verlaufshistorie', () => {
  const telemetry = createTelemetry({ maxSamples: 4 });

  for (let index = 1; index <= 6; index += 1) {
    telemetry.sample({ messages: index, commands: index * 2, errors: 0, groups: 1 });
  }

  const history = telemetry.getHistory();
  assert.equal(history.length, 4);
  assert.equal(history[0].messages, 3);
  assert.equal(history[3].messages, 6);
  assert.ok(history[0].rss > 0);
});

test('snapshot enthält alle Dashboard-Bereiche', () => {
  const telemetry = createTelemetry({ config: { version: '4.0.0', botName: 'SyrakBot' } });
  telemetry.setConnection('open');
  telemetry.setGroups([{ jid: '120363000000000001@g.us', subject: 'Testgruppe', participants: 2 }]);
  telemetry.recordActivity({ type: 'command', chatId: '120363000000000001@g.us', command: 'ping' });
  telemetry.recordError({ scope: 'handler', message: 'Boom' });
  telemetry.sample({ messages: 10, commands: 2, errors: 1, groups: 1 });

  const snapshot = telemetry.snapshot({
    stats: { messages: 10, commands: 2, errors: 1, byCommand: { ping: 2 }, since: 1 },
    ai: { configured: true, provider: 'openai' },
  });

  assert.equal(snapshot.version, '4.0.0');
  assert.equal(snapshot.botName, 'SyrakBot');
  assert.equal(snapshot.connection.state, 'open');
  assert.equal(snapshot.stats.messages, 10);
  assert.equal(snapshot.stats.byCommand.ping, 2);
  assert.equal(snapshot.groups.length, 1);
  assert.equal(snapshot.activity.length, 1);
  assert.equal(snapshot.errors.length, 1);
  assert.equal(snapshot.history.length, 1);
  assert.equal(snapshot.ai.configured, true);
  assert.ok(snapshot.system.memory.rss > 0);
  assert.ok(snapshot.system.uptimeMs >= 0);
});

/* -------------------------------------------------------------------------- */
/*  Events                                                                    */
/* -------------------------------------------------------------------------- */

test('subscribe erhält Ereignisse und unsubscribe beendet sie', () => {
  const telemetry = createTelemetry();
  const events = [];
  const unsubscribe = telemetry.subscribe((event) => events.push(event));

  telemetry.setConnection('open');
  telemetry.recordActivity({ type: 'command', command: 'ping' });
  telemetry.recordError({ message: 'Boom' });

  assert.deepEqual(events.map((event) => event.type), ['connection', 'activity', 'error']);

  unsubscribe();
  telemetry.recordActivity({ type: 'message' });
  assert.equal(events.length, 3);
});

test('fehlerhafte Listener stören die Telemetrie nicht', () => {
  const telemetry = createTelemetry();
  telemetry.subscribe(() => {
    throw new Error('kaputt');
  });

  assert.doesNotThrow(() => telemetry.recordActivity({ type: 'message' }));
  assert.equal(telemetry.getActivity(1).length, 1);
});

test('reset leert alle Puffer', () => {
  const telemetry = createTelemetry();
  telemetry.setConnection('open');
  telemetry.setGroups([{ jid: '120363000000000001@g.us', subject: 'Testgruppe', participants: 2 }]);
  telemetry.recordActivity({ type: 'message' });
  telemetry.recordError({ message: 'Boom' });
  telemetry.sample({ messages: 1 });

  telemetry.reset();

  assert.equal(telemetry.getActivity(10).length, 0);
  assert.equal(telemetry.getErrors(10).length, 0);
  assert.equal(telemetry.getGroups().length, 0);
  assert.equal(telemetry.getHistory().length, 0);
  assert.equal(telemetry.getConnection().state, 'starting');
});
