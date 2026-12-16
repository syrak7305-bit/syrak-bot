'use strict';

/**
 * ============================================================================
 *  SyrakBot – HTTP-Hilfsfunktionen
 * ============================================================================
 *
 *  Dünne Hülle um das native `fetch` (Node 18+). Ersetzt `axios`, damit
 *  keine zusätzliche Abhängigkeit nötig ist.
 *
 *  Eigenschaften:
 *    - Timeout über AbortController
 *    - Query-Parameter bequem als Objekt
 *    - Aussagekräftige Fehler (Status, URL)
 *    - Optionaler JSON-Parser
 */

const DEFAULT_TIMEOUT_MS = 10_000;

/**
 * Fehler mit HTTP-Kontext.
 */
class HttpError extends Error {
  constructor(message, options = {}) {
    super(message);
    this.name = 'HttpError';
    this.status = options.status || 0;
    this.url = options.url || '';
    this.code = options.code || 'http_error';
  }
}

/**
 * Baut eine URL mit Query-Parametern.
 *
 * @param {string} baseUrl
 * @param {object} [params]
 * @returns {string}
 */
function buildUrl(baseUrl, params) {
  if (!params || typeof params !== 'object') return baseUrl;

  const url = new URL(baseUrl);
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null) continue;
    url.searchParams.set(key, String(value));
  }
  return url.toString();
}

/**
 * Führt eine GET-Anfrage aus und gibt den JSON-Body zurück.
 *
 * @param {string} baseUrl
 * @param {object} [options]
 * @param {object} [options.params]
 * @param {object} [options.headers]
 * @param {number} [options.timeoutMs]
 * @returns {Promise<any>}
 */
async function fetchJson(baseUrl, options = {}) {
  const {
    params = null,
    headers = {},
    timeoutMs = DEFAULT_TIMEOUT_MS,
  } = options;

  const url = buildUrl(baseUrl, params);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  let response;
  try {
    response = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: 'application/json', ...headers },
    });
  } catch (error) {
    if (error.name === 'AbortError') {
      throw new HttpError('Zeitüberschreitung bei der Anfrage', {
        url,
        code: 'timeout',
      });
    }
    throw new HttpError(`Netzwerkfehler: ${error.message}`, {
      url,
      code: 'network_error',
    });
  } finally {
    clearTimeout(timer);
  }

  if (!response.ok) {
    throw new HttpError(`HTTP ${response.status}`, {
      status: response.status,
      url,
      code: 'http_error',
    });
  }

  try {
    return await response.json();
  } catch (error) {
    throw new HttpError('Antwort war kein gültiges JSON', {
      status: response.status,
      url,
      code: 'invalid_json',
    });
  }
}

module.exports = {
  fetchJson,
  buildUrl,
  HttpError,
  DEFAULT_TIMEOUT_MS,
};
