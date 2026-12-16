'use strict';

/**
 * ============================================================================
 *  SyrakBot – Wikipedia-Zugriff
 * ============================================================================
 *
 *  Wird von !wiki und !define genutzt. Beide brauchen keinen API-Key.
 *
 *  Zwei Endpunkte:
 *    - Action API  (/w/api.php)      → Suche nach dem besten Titel
 *    - REST API    (/api/rest_v1/…)  → Zusammenfassung/Text
 *
 *  Wikipedia verlangt einen aussagekräftigen User-Agent. Ohne ihn antwortet
 *  die API teilweise mit 403.
 */

const USER_AGENT = 'SyrakBot/3.0 (WhatsApp-Bot; https://github.com/syrak7305-bit/syrak-bot)';
const DEFAULT_TIMEOUT_MS = 8000;

/**
 * Kürzt Text sauber an einer Wortgrenze.
 *
 * @param {string} text
 * @param {number} maxLength
 * @returns {string}
 */
function truncate(text, maxLength = 700) {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  if (clean.length <= maxLength) return clean;

  const cut = clean.slice(0, maxLength);
  const lastSpace = cut.lastIndexOf(' ');
  const base = lastSpace > maxLength * 0.6 ? cut.slice(0, lastSpace) : cut;

  return `${base.trim()} …`;
}

/**
 * Führt eine fetch-Anfrage mit Timeout aus.
 *
 * @param {string} url
 * @param {number} [timeoutMs]
 * @returns {Promise<object|null>}
 */
async function fetchJson(url, timeoutMs = DEFAULT_TIMEOUT_MS) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(url, {
      headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
      signal: controller.signal,
    });

    if (!response.ok) return null;
    return await response.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Sucht den passendsten Artikeltitel zu einer Anfrage.
 *
 * @param {string} query
 * @param {{lang?: string}} [options]
 * @returns {Promise<string|null>}
 */
async function searchTitle(query, options = {}) {
  const lang = options.lang || 'de';
  const term = String(query || '').trim();
  if (!term) return null;

  const url =
    `https://${lang}.wikipedia.org/w/api.php?action=query&list=search&format=json` +
    `&srlimit=1&srsearch=${encodeURIComponent(term)}`;

  const data = await fetchJson(url);
  const hit = data?.query?.search?.[0];

  return hit?.title || null;
}

/**
 * Zusammenfassung eines Artikels über die REST-API.
 *
 * @param {string} title
 * @param {{lang?: string}} [options]
 * @returns {Promise<object|null>}
 */
async function fetchSummary(title, options = {}) {
  const lang = options.lang || 'de';
  if (!title) return null;

  const url = `https://${lang}.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(
    String(title).replace(/ /g, '_'),
  )}`;

  const data = await fetchJson(url);
  if (!data || data.type === 'disambiguation') return null;

  return {
    title: data.title || title,
    description: data.description || '',
    extract: data.extract || '',
    url: data.content_urls?.desktop?.page || `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(title)}`,
    thumbnail: data.thumbnail?.source || null,
    lang,
  };
}

/**
 * Längerer Auszug über die Action-API (nur Einleitung).
 *
 * @param {string} title
 * @param {{lang?: string, chars?: number}} [options]
 * @returns {Promise<string|null>}
 */
async function fetchExtract(title, options = {}) {
  const lang = options.lang || 'de';
  const chars = options.chars || 1200;
  if (!title) return null;

  const url =
    `https://${lang}.wikipedia.org/w/api.php?action=query&format=json&prop=extracts` +
    `&exintro=1&explaintext=1&redirects=1&exchars=${chars}` +
    `&titles=${encodeURIComponent(title)}`;

  const data = await fetchJson(url);
  const pages = data?.query?.pages;
  if (!pages) return null;

  const page = Object.values(pages)[0];
  return page?.extract || null;
}

/**
 * Vollständige Suche: Titel finden, dann Zusammenfassung holen.
 *
 * @param {string} query
 * @param {{lang?: string, maxLength?: number}} [options]
 * @returns {Promise<object|null>}
 */
async function lookup(query, options = {}) {
  const lang = options.lang || 'de';
  const maxLength = options.maxLength || 700;

  const title = await searchTitle(query, { lang });
  if (!title) return null;

  const summary = await fetchSummary(title, { lang });
  if (!summary) return null;

  return {
    ...summary,
    extract: truncate(summary.extract, maxLength),
  };
}

module.exports = {
  USER_AGENT,
  truncate,
  searchTitle,
  fetchSummary,
  fetchExtract,
  lookup,
};
