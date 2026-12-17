'use strict';

/**
 * ============================================================================
 *  SyrakBot – Darstellungs-Helfer für das Level-System
 * ============================================================================
 *
 *  Die vier Rang-Befehle (`!rank`, `!top`, `!level`, `!profile`) teilen sich
 *  eine ganze Menge Logik: Zielperson herausfinden, Namen hübsch anzeigen,
 *  Zahlen formatieren, Fortschrittsbalken bauen. Damit diese Logik nicht
 *  viermal kopiert wird (und beim nächsten Fix nur an drei Stellen geändert
 *  wird), liegt sie hier.
 *
 *  Das Modul ist bewusst frei von WhatsApp-Aufrufen – es bekommt nur Daten
 *  und gibt Text zurück. Dadurch ist es ohne Socket testbar.
 */

const { progressFor, progressBar } = require('./leveling');

/** Ab dieser Länge gilt eine Zahl im Befehl als Telefonnummer. */
const MIN_PHONE_DIGITS = 7;
const MAX_PHONE_DIGITS = 15;

/** Medaillen für die ersten drei Plätze. */
const MEDALS = ['🥇', '🥈', '🥉'];

/**
 * Formatiert eine Zahl mit deutschen Tausenderpunkten.
 *
 * @param {number} value
 * @returns {string}
 */
function formatNumber(value) {
  const number = Number(value);
  return new Intl.NumberFormat('de-DE').format(Number.isFinite(number) ? Math.max(0, Math.floor(number)) : 0);
}

/**
 * Baut aus einer JID eine Mention-fähige Erwähnung.
 *
 * Nur echte Telefon-JIDs lassen sich erwähnen. Eine `…@lid` ist eine interne
 * Kennung und würde in WhatsApp als leerer Verweis erscheinen – dort nehmen
 * wir lieber den gespeicherten Namen.
 *
 * @param {string} jid
 * @returns {string}
 */
function mentionOf(jid) {
  const value = String(jid || '');
  if (!value.endsWith('@s.whatsapp.net')) return '';
  const number = value.split('@')[0].split(':')[0];
  return /^\d+$/.test(number) ? `@${number}` : '';
}

/**
 * Ermittelt einen lesbaren Namen für einen Level-Eintrag.
 *
 * Reihenfolge: gespeicherter Name → Mention (falls Telefonnummer) → Nummer.
 *
 * @param {{record?: object, jid?: string, fallback?: string}} params
 * @returns {string}
 */
function displayName({ record = null, jid = '', fallback = '' } = {}) {
  const stored = record && typeof record.name === 'string' ? record.name.trim() : '';
  if (stored) return stored;

  const mention = mentionOf(jid);
  if (mention) return mention;

  const raw = String(jid || '').split('@')[0].split(':')[0];
  if (String(jid || '').endsWith('@s.whatsapp.net') && /^\d+$/.test(raw)) return `+${raw}`;

  return fallback || 'Unbekannt';
}

/**
 * Findet die Zielperson eines Befehls.
 *
 * Reihenfolge: Mention → zitierte Nachricht → Telefonnummer im Text →
 * der Absender selbst. Die Kennungen werden – wenn Gruppen-Metadaten
 * vorliegen – um LID/Telefonnummer ergänzt, damit ein Nutzer nicht zwei
 * getrennte Profile bekommt.
 *
 * @param {object} ctx
 * @returns {{candidates: string[], isSelf: boolean, explicit: boolean}}
 */
function resolveTarget(ctx) {
  const { helpers, content, args = [], groupMetadata, sender, senderCandidates } = ctx;

  const raw = [];

  for (const jid of helpers.getMentionedJids(content) || []) raw.push(jid);

  const quoted = helpers.getQuotedSender(content);
  if (quoted) raw.push(quoted);

  for (const arg of args) {
    const digits = helpers.digitsOnly(arg);
    if (digits.length >= MIN_PHONE_DIGITS && digits.length <= MAX_PHONE_DIGITS) {
      raw.push(`${digits}@s.whatsapp.net`);
    }
  }

  if (raw.length === 0) {
    const own = Array.isArray(senderCandidates) && senderCandidates.length > 0 ? senderCandidates : [sender];
    return {
      candidates: helpers.expandSenderCandidates(own.filter(Boolean), groupMetadata),
      isSelf: true,
      explicit: false,
    };
  }

  return {
    candidates: helpers.expandSenderCandidates(raw.filter(Boolean), groupMetadata),
    isSelf: false,
    explicit: true,
  };
}

/**
 * Baut die Fortschrittszeile für einen XP-Stand.
 *
 * @param {number} xp
 * @returns {{level: number, current: number, needed: number, percent: number, bar: string, text: string}}
 */
function progressLine(xp) {
  const progress = progressFor(xp);
  const bar = progressBar(progress.percent);

  return {
    ...progress,
    bar,
    text: `${bar} ${progress.percent}% (${formatNumber(progress.current)}/${formatNumber(progress.needed)} XP)`,
  };
}

/**
 * Wie viele XP fehlen bis zum nächsten Level?
 *
 * @param {number} xp
 * @returns {number}
 */
function xpToNextLevel(xp) {
  const progress = progressFor(xp);
  return Math.max(0, progress.needed - progress.current);
}

/**
 * Kurze, freche Einordnung eines Levels (für `!rank` und `!profile`).
 *
 * @param {number} level
 * @returns {string}
 */
function levelTitle(level) {
  const value = Math.max(0, Math.floor(Number(level) || 0));

  if (value === 0) return 'Frischfleisch';
  if (value < 3) return 'Gruppen-Neuling';
  if (value < 6) return 'Stammgast';
  if (value < 10) return 'Dauerschreiber';
  if (value < 15) return 'Gruppen-Urgestein';
  if (value < 25) return 'Legende des Chats';
  if (value < 40) return 'Chat-Denkmal';
  return 'Endgegner';
}

/**
 * Rang-Zeile für die Bestenliste.
 *
 * @param {number} index 0-basiert
 * @returns {string}
 */
function rankBadge(index) {
  return MEDALS[index] || `*${index + 1}.*`;
}

module.exports = {
  formatNumber,
  mentionOf,
  displayName,
  resolveTarget,
  progressLine,
  xpToNextLevel,
  levelTitle,
  rankBadge,
  MEDALS,
};
