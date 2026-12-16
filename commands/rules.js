'use strict';

/**
 * !rules – Gruppenregeln anzeigen und verwalten.
 *
 *   !rules                 → Regeln anzeigen (für alle Mitglieder)
 *   !rules set <Text>      → Regeln ersetzen (nur Admins/Owner)
 *   !rules add <Text>      → Regel anhängen (nur Admins/Owner)
 *   !rules clear           → Regeln löschen (nur Admins/Owner)
 *
 * Anzeigen darf jedes Mitglied, ändern nur Admins. Deshalb steht
 * `adminOnly` absichtlich *nicht* am Befehl selbst – die Prüfung erfolgt
 * gezielt in den schreibenden Unterbefehlen.
 */

const MAX_RULES_LENGTH = 3000;
const MAX_RULE_COUNT = 20;
const MAX_RULE_LENGTH = 300;

/**
 * Zerlegt eine Eingabe in einzelne Regeln.
 *
 * Regeln werden durch Zeilenumbrüche getrennt. Führende Nummerierungen
 * wie "1." oder "1)" werden entfernt, damit kopierte Listen sauber
 * aussehen.
 *
 * @param {string} input
 * @returns {string[]}
 */
function parseRules(input) {
  return String(input)
    .split(/\r?\n/)
    .map((line) => line.trim())
    .map((line) => line.replace(/^\d+[.)]\s*/, '').trim())
    .filter((line) => line.length > 0);
}

/**
 * Formatiert die Regelliste für die Ausgabe.
 *
 * @param {string[]} list
 * @returns {string}
 */
function formatRules(list) {
  return list.map((rule, index) => `${index + 1}. ${rule}`).join('\n');
}

module.exports = {
  name: 'rules',
  aliases: ['regeln', 'regel'],
  description: 'Zeigt die Gruppenregeln an oder legt sie fest.',
  usage: '!rules [set <Text> | add <Text> | clear]',
  category: 'Gruppe',
  groupOnly: true,
  needsMetadata: true,

  async execute(ctx) {
    const { args, argsText, chatId, groupMetadata, isAdmin, isOwner, store, prefix, reply } = ctx;

    const action = (args[0] || 'show').toLowerCase();
    const subject = groupMetadata?.subject || 'diese Gruppe';
    const current = store.getChat(chatId).rules;
    const list = Array.isArray(current?.list) ? current.list : [];

    const canEdit = isOwner === true || isAdmin === true;
    const deny = async () => {
      await reply('⛔ Nur Gruppen-Admins dürfen die Regeln ändern.');
    };

    /* ---- anzeigen -------------------------------------------------- */
    if (action === 'show' || action === 'status' || action === 'liste') {
      if (list.length === 0) {
        await reply(
          [
            `📋 Für *${subject}* sind noch keine Regeln gesetzt.`,
            '',
            canEdit
              ? `Festlegen mit: *${prefix}rules set <Text>*`
              : 'Ein Admin kann mit dem Befehl Regeln festlegen.',
          ].join('\n'),
        );
        return;
      }

      await reply(
        [
          `📋 *Regeln für ${subject}*`,
          '',
          formatRules(list),
          '',
          `_${list.length} ${list.length === 1 ? 'Regel' : 'Regeln'}_`,
        ].join('\n'),
      );
      return;
    }

    /* ---- setzen ---------------------------------------------------- */
    if (action === 'set' || action === 'ersetzen') {
      if (!canEdit) {
        await deny();
        return;
      }

      const raw = argsText.slice(args[0].length).trim();
      if (!raw) {
        await reply(`❓ Nutzung: *${prefix}rules set <Text>*\nMehrere Regeln durch Zeilenumbrüche trennen.`);
        return;
      }

      if (raw.length > MAX_RULES_LENGTH) {
        await reply(`⚠️ Der Text ist zu lang (max. ${MAX_RULES_LENGTH} Zeichen).`);
        return;
      }

      const parsed = parseRules(raw);
      if (parsed.length === 0) {
        await reply('⚠️ Es wurde keine gültige Regel erkannt.');
        return;
      }

      if (parsed.length > MAX_RULE_COUNT) {
        await reply(`⚠️ Maximal ${MAX_RULE_COUNT} Regeln sind erlaubt.`);
        return;
      }

      const tooLong = parsed.find((rule) => rule.length > MAX_RULE_LENGTH);
      if (tooLong) {
        await reply(`⚠️ Eine Regel ist zu lang (max. ${MAX_RULE_LENGTH} Zeichen).`);
        return;
      }

      store.updateChat(chatId, {
        rules: {
          list: parsed,
          updatedAt: Date.now(),
          updatedBy: ctx.sender || null,
        },
      });

      await reply(
        [
          `✅ *${parsed.length} ${parsed.length === 1 ? 'Regel' : 'Regeln'} gespeichert.*`,
          '',
          formatRules(parsed),
        ].join('\n'),
      );
      return;
    }

    /* ---- anhängen -------------------------------------------------- */
    if (action === 'add' || action === 'hinzufuegen' || action === 'hinzufügen') {
      if (!canEdit) {
        await deny();
        return;
      }

      const raw = argsText.slice(args[0].length).trim();
      if (!raw) {
        await reply(`❓ Nutzung: *${prefix}rules add <Text>*`);
        return;
      }

      const parsed = parseRules(raw);
      if (parsed.length === 0) {
        await reply('⚠️ Es wurde keine gültige Regel erkannt.');
        return;
      }

      if (list.length + parsed.length > MAX_RULE_COUNT) {
        await reply(
          `⚠️ Maximal ${MAX_RULE_COUNT} Regeln sind erlaubt (aktuell ${list.length}).`,
        );
        return;
      }

      const tooLong = parsed.find((rule) => rule.length > MAX_RULE_LENGTH);
      if (tooLong) {
        await reply(`⚠️ Eine Regel ist zu lang (max. ${MAX_RULE_LENGTH} Zeichen).`);
        return;
      }

      const merged = [...list, ...parsed];

      store.updateChat(chatId, {
        rules: {
          list: merged,
          updatedAt: Date.now(),
          updatedBy: ctx.sender || null,
        },
      });

      await reply(
        [
          `✅ *Regel hinzugefügt.* Insgesamt ${merged.length}.`,
          '',
          formatRules(merged),
        ].join('\n'),
      );
      return;
    }

    /* ---- löschen --------------------------------------------------- */
    if (action === 'clear' || action === 'reset' || action === 'loeschen' || action === 'löschen') {
      if (!canEdit) {
        await deny();
        return;
      }

      store.updateChat(chatId, { rules: { list: [], updatedAt: Date.now() } });
      await reply('🗑️ Die Regeln wurden gelöscht.');
      return;
    }

    /* ---- unbekannt ------------------------------------------------- */
    await reply(
      [
        `❓ Unbekannte Aktion *${action}*.`,
        '',
        `Nutzung: *${prefix}rules [set <Text> | add <Text> | clear]*`,
      ].join('\n'),
    );
  },
};

module.exports.parseRules = parseRules;
module.exports.formatRules = formatRules;
module.exports.MAX_RULES_LENGTH = MAX_RULES_LENGTH;
module.exports.MAX_RULE_COUNT = MAX_RULE_COUNT;
