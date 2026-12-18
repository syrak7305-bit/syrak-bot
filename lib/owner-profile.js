'use strict';

/**
 * ============================================================================
 *  SyrakBot 4.0 – Owner-Profil
 * ============================================================================
 *
 *  Lädt das konfigurierbare Owner-Profil aus `config/owner.json` (Pfad über
 *  `OWNER_PROFILE_FILE` / `config.ownerProfileFile` änderbar) und rendert es
 *  für `!owner`.
 *
 *  Grundsätze:
 *    - Es werden NIE persönliche Daten erfunden. Fehlt ein Feld, wird es
 *      einfach nicht angezeigt.
 *    - Kontaktdaten erscheinen nur, wenn sie ausdrücklich im Profil stehen.
 *      Telefonnummern aus `OWNER_NUMBERS` werden NICHT automatisch ins Profil
 *      übernommen – die Kontaktkarte von `!owner` bleibt davon unberührt.
 *    - Alle Werte werden gekürzt und bereinigt, damit eine kaputte oder
 *      riesige JSON-Datei den Chat nicht flutet.
 *    - Die Datei ist in `.gitignore` – persönliche Daten gehören nicht ins
 *      Repository.
 */

const fs = require('node:fs');
const path = require('node:path');

/* -------------------------------------------------------------------------- */
/*  Grenzen                                                                   */
/* -------------------------------------------------------------------------- */

const LIMITS = {
  text: 600,
  shortText: 160,
  listItems: 12,
  listItemLength: 200,
  projects: 12,
  projectName: 120,
  projectDescription: 300,
  contactKeys: 8,
};

/** Erlaubte Kontaktfelder – alles andere wird ignoriert (Schutz vor Zufall) */
const CONTACT_FIELDS = [
  { key: 'email', label: 'E-Mail' },
  { key: 'website', label: 'Website' },
  { key: 'github', label: 'GitHub' },
  { key: 'whatsapp', label: 'WhatsApp' },
  { key: 'signal', label: 'Signal' },
  { key: 'telegram', label: 'Telegram' },
  { key: 'discord', label: 'Discord' },
  { key: 'other', label: 'Sonstiges' },
];

/* -------------------------------------------------------------------------- */
/*  Bereinigung                                                               */
/* -------------------------------------------------------------------------- */

/**
 * Bereinigt einen Textwert.
 *
 * @param {any} value
 * @param {number} [maxLength]
 * @returns {string}
 */
function cleanText(value, maxLength = LIMITS.text) {
  if (value === null || value === undefined) return '';
  if (typeof value !== 'string' && typeof value !== 'number') return '';

  const text = String(value).replace(/\r\n/g, '\n').replace(/[ \t]+/g, ' ').trim();
  if (!text) return '';
  return text.length > maxLength ? `${text.slice(0, maxLength - 1)}…` : text;
}

/**
 * Bereinigt eine Liste von Texten.
 *
 * @param {any} value
 * @param {number} [maxItems]
 * @param {number} [maxItemLength]
 * @returns {string[]}
 */
function cleanList(value, maxItems = LIMITS.listItems, maxItemLength = LIMITS.listItemLength) {
  if (!Array.isArray(value)) {
    // Ein einzelner String ist auch erlaubt
    const single = cleanText(value, maxItemLength);
    return single ? [single] : [];
  }

  const result = [];
  for (const entry of value) {
    const text = cleanText(entry, maxItemLength);
    if (text && !result.includes(text)) result.push(text);
    if (result.length >= maxItems) break;
  }
  return result;
}

/**
 * Bereinigt Projekte. Akzeptiert Strings oder `{name, description}`.
 *
 * @param {any} value
 * @returns {Array<{name: string, description: string}>}
 */
function cleanProjects(value) {
  if (!Array.isArray(value)) return [];

  const result = [];
  for (const entry of value) {
    if (typeof entry === 'string') {
      const name = cleanText(entry, LIMITS.projectName);
      if (name) result.push({ name, description: '' });
    } else if (entry && typeof entry === 'object') {
      const name = cleanText(entry.name || entry.title, LIMITS.projectName);
      const description = cleanText(entry.description || entry.text, LIMITS.projectDescription);
      if (name || description) result.push({ name: name || 'Projekt', description });
    }
    if (result.length >= LIMITS.projects) break;
  }
  return result;
}

/**
 * Bereinigt die Kontaktdaten. Nur explizit gesetzte, bekannte Felder.
 *
 * @param {any} value
 * @returns {object|null}
 */
function cleanContact(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;

  const contact = {};
  let count = 0;

  for (const field of CONTACT_FIELDS) {
    const text = cleanText(value[field.key], LIMITS.shortText);
    if (text) {
      contact[field.key] = text;
      count += 1;
    }
    if (count >= LIMITS.contactKeys) break;
  }

  return count > 0 ? contact : null;
}

/**
 * Normalisiert ein rohes Profil-JSON.
 *
 * @param {any} raw
 * @returns {object|null}
 */
function normalizeProfile(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;

  const profile = {
    name: cleanText(raw.name, LIMITS.shortText),
    role: cleanText(raw.role, LIMITS.shortText),
    project: cleanText(raw.project, LIMITS.shortText),
    about: cleanText(raw.about || raw.aboutMe),
    interests: cleanList(raw.interests),
    skills: cleanList(raw.skills || raw.programmingSkills),
    projects: cleanProjects(raw.projects),
    currentWork: cleanList(raw.currentWork || raw.current),
    vision: cleanText(raw.vision),
    status: cleanText(raw.status, LIMITS.shortText),
    contact: cleanContact(raw.contact),
  };

  const hasContent =
    Boolean(profile.name) ||
    Boolean(profile.role) ||
    Boolean(profile.about) ||
    profile.interests.length > 0 ||
    profile.skills.length > 0 ||
    profile.projects.length > 0 ||
    profile.currentWork.length > 0 ||
    Boolean(profile.vision) ||
    Boolean(profile.contact);

  return hasContent ? profile : null;
}

/* -------------------------------------------------------------------------- */
/*  Laden                                                                     */
/* -------------------------------------------------------------------------- */

/**
 * Lädt das Owner-Profil von der Platte.
 *
 * @param {string} filePath
 * @param {{logger?: object}} [options]
 * @returns {{profile: object|null, filePath: string, exists: boolean, error: string|null}}
 */
function loadOwnerProfile(filePath, options = {}) {
  const logger = options.logger || null;
  const resolved = path.resolve(String(filePath || 'config/owner.json'));

  if (!fs.existsSync(resolved)) {
    return { profile: null, filePath: resolved, exists: false, error: null };
  }

  try {
    const raw = JSON.parse(fs.readFileSync(resolved, 'utf8'));
    const profile = normalizeProfile(raw);

    if (!profile) {
      return {
        profile: null,
        filePath: resolved,
        exists: true,
        error: 'Das Owner-Profil enthält keine verwertbaren Felder.',
      };
    }

    return { profile, filePath: resolved, exists: true, error: null };
  } catch (error) {
    if (logger && typeof logger.warn === 'function') {
      logger.warn({ err: error, file: path.basename(resolved) }, 'Owner-Profil konnte nicht gelesen werden');
    }
    return {
      profile: null,
      filePath: resolved,
      exists: true,
      error: 'Das Owner-Profil ist kein gültiges JSON.',
    };
  }
}

/* -------------------------------------------------------------------------- */
/*  Rendern                                                                   */
/* -------------------------------------------------------------------------- */

/**
 * Rendert das Owner-Profil als WhatsApp-Text.
 *
 * @param {object|null} profile Normalisiertes Profil (oder null)
 * @param {{config: object, prefix?: string, ownerName?: string}} options
 * @returns {string}
 */
function renderOwnerProfile(profile, options = {}) {
  const config = options.config || {};
  const data = profile || {};

  const lines = [];
  const name = data.name || options.ownerName || config.ownerDisplayName || '';
  const project = data.project || config.botName || 'SyrakBot';
  const interests = Array.isArray(data.interests) ? data.interests : [];
  const skills = Array.isArray(data.skills) ? data.skills : [];
  const projects = Array.isArray(data.projects) ? data.projects : [];
  const currentWork = Array.isArray(data.currentWork) ? data.currentWork : [];

  lines.push('👑 *SYRAKBOT OWNER*');
  lines.push('');

  if (name) lines.push(`*Name:* ${name}`);
  if (data.role) lines.push(`*Rolle:* ${data.role}`);
  lines.push(`*Projekt:* ${project}`);

  if (interests.length > 0) {
    lines.push('');
    lines.push(`*Interessen:* ${interests.join(' · ')}`);
  }

  if (data.about) {
    lines.push('', '*ÜBER MICH*', data.about);
  }

  if (skills.length > 0) {
    lines.push('', '*KENNTNISSE*', skills.map((skill) => `• ${skill}`).join('\n'));
  }

  if (projects.length > 0) {
    lines.push('', '*MEINE PROJEKTE*');
    for (const entry of projects) {
      lines.push(entry.description ? `• *${entry.name}* – ${entry.description}` : `• *${entry.name}*`);
    }
  }

  if (currentWork.length > 0) {
    lines.push('', '*AKTUELLE ARBEIT*', currentWork.map((item) => `• ${item}`).join('\n'));
  }

  if (data.vision) {
    lines.push('', '*VISION*', data.vision);
  }

  if (data.contact) {
    const contactLines = [];
    for (const field of CONTACT_FIELDS) {
      if (data.contact[field.key]) contactLines.push(`• ${field.label}: ${data.contact[field.key]}`);
    }
    if (contactLines.length > 0) {
      lines.push('', '*KONTAKT*', contactLines.join('\n'));
    }
  }

  // ---- Projekt-Fußzeile (immer faktisch aus der Konfiguration) -----------
  lines.push('', '*SYRAKBOT*');
  lines.push(`• Version: ${config.version || 'unbekannt'}`);
  lines.push(`• Entwicklungsstand: ${data.status || `Version ${config.version || 'unbekannt'}`}`);
  if (config.description) lines.push(`• Projektbeschreibung: ${config.description}`);

  return lines.join('\n');
}

module.exports = {
  loadOwnerProfile,
  normalizeProfile,
  renderOwnerProfile,
  cleanText,
  cleanList,
  cleanProjects,
  cleanContact,
  CONTACT_FIELDS,
  LIMITS,
};
