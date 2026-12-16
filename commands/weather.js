'use strict';

/**
 * !weather – aktuelles Wetter + Kurzvorhersage für einen Ort.
 * Datenquelle: Open-Meteo (kostenlos, kein API-Key nötig).
 */

const { fetchJson } = require('../lib/http');

const HTTP_HEADERS = {
  'User-Agent': 'SyrakBot/2.0 (WhatsApp-Bot; +https://github.com/syrak7305-bit/syrak-bot)',
};

/** WMO-Wettercodes → Emoji + deutsche Beschreibung */
const WMO_CODES = {
  0: ['☀️', 'Klarer Himmel'],
  1: ['🌤️', 'Überwiegend klar'],
  2: ['⛅', 'Teilweise bewölkt'],
  3: ['☁️', 'Bedeckt'],
  45: ['🌫️', 'Nebel'],
  48: ['🌫️', 'Reifnebel'],
  51: ['🌦️', 'Leichter Nieselregen'],
  53: ['🌦️', 'Nieselregen'],
  55: ['🌧️', 'Starker Nieselregen'],
  56: ['🌧️', 'Leichter gefrierender Nieselregen'],
  57: ['🌧️', 'Gefrierender Nieselregen'],
  61: ['🌦️', 'Leichter Regen'],
  63: ['🌧️', 'Regen'],
  65: ['🌧️', 'Starker Regen'],
  66: ['🌧️', 'Leichter gefrierender Regen'],
  67: ['🌧️', 'Gefrierender Regen'],
  71: ['🌨️', 'Leichter Schneefall'],
  73: ['🌨️', 'Schneefall'],
  75: ['❄️', 'Starker Schneefall'],
  77: ['❄️', 'Schneegriesel'],
  80: ['🌦️', 'Leichte Regenschauer'],
  81: ['🌧️', 'Regenschauer'],
  82: ['⛈️', 'Heftige Regenschauer'],
  85: ['🌨️', 'Leichte Schneeschauer'],
  86: ['❄️', 'Starke Schneeschauer'],
  95: ['⛈️', 'Gewitter'],
  96: ['⛈️', 'Gewitter mit leichtem Hagel'],
  99: ['⛈️', 'Gewitter mit starkem Hagel'],
};

/**
 * @param {number} code
 * @returns {{emoji: string, label: string}}
 */
function describeWeather(code) {
  const entry = WMO_CODES[code] || ['🌡️', 'Unbekannt'];
  return { emoji: entry[0], label: entry[1] };
}

/**
 * Zahl deutsch formatieren.
 * @param {number|string} value
 * @param {number} digits
 * @returns {string}
 */
function formatNumber(value, digits = 1) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return '–';
  return parsed.toFixed(digits).replace('.', ',');
}

/**
 * Wochentag aus einem ISO-Datum (YYYY-MM-DD) in der Ziel-Zeitzone.
 * @param {string} isoDate
 * @param {string} timeZone
 * @returns {string}
 */
function weekday(isoDate, timeZone) {
  try {
    const date = new Date(`${isoDate}T12:00:00Z`);
    return new Intl.DateTimeFormat('de-DE', { weekday: 'short', timeZone }).format(date);
  } catch {
    return isoDate;
  }
}

/**
 * Ort suchen.
 * @param {string} query
 * @param {string} lang
 * @returns {Promise<object|null>}
 */
async function geocode(query, lang) {
  const data = await fetchJson('https://geocoding-api.open-meteo.com/v1/search', {
    params: { name: query, count: 1, language: lang, format: 'json' },
    headers: HTTP_HEADERS,
    timeoutMs: 10_000,
  });
  return data?.results?.[0] || null;
}

/**
 * Wetterdaten laden.
 * @param {number} latitude
 * @param {number} longitude
 * @returns {Promise<object>}
 */
async function fetchWeather(latitude, longitude) {
  const data = await fetchJson('https://api.open-meteo.com/v1/forecast', {
    params: {
      latitude,
      longitude,
      current: [
        'temperature_2m',
        'relative_humidity_2m',
        'apparent_temperature',
        'is_day',
        'precipitation',
        'weather_code',
        'wind_speed_10m',
        'wind_gusts_10m',
      ].join(','),
      daily: [
        'weather_code',
        'temperature_2m_max',
        'temperature_2m_min',
        'precipitation_probability_max',
        'sunrise',
        'sunset',
      ].join(','),
      timezone: 'auto',
      forecast_days: 4,
      wind_speed_unit: 'kmh',
    },
    headers: HTTP_HEADERS,
    timeoutMs: 10_000,
  });
  return data;
}

module.exports = {
  name: 'weather',
  aliases: ['wetter', 'w'],
  description: 'Zeigt aktuelles Wetter und Vorhersage für einen Ort.',
  usage: '!weather <ort>',
  category: 'Tools',

  async execute(ctx) {
    const { argsText, config, reply, logger } = ctx;

    if (!argsText) {
      await reply('🌍 *Nutzung:* `!weather Berlin`\nBeispiel: `!weather New York`');
      return;
    }

    let place;
    try {
      place = await geocode(argsText, config.weatherLang);
    } catch (error) {
      logger.error({ err: error }, 'Geocoding fehlgeschlagen');
      await reply('❌ Der Ort konnte nicht gesucht werden. Bitte später erneut versuchen.');
      return;
    }

    if (!place) {
      await reply(`❓ Ort *${argsText}* nicht gefunden. Bitte Schreibweise prüfen.`);
      return;
    }

    let weather;
    try {
      weather = await fetchWeather(place.latitude, place.longitude);
    } catch (error) {
      logger.error({ err: error }, 'Wetterdaten konnten nicht geladen werden');
      await reply('❌ Die Wetterdaten konnten nicht geladen werden. Bitte später erneut versuchen.');
      return;
    }

    const current = weather?.current;
    const daily = weather?.daily;

    if (!current || !daily) {
      await reply('❌ Unvollständige Wetterdaten erhalten.');
      return;
    }

    const timeZone = weather.timezone || 'UTC';
    const now = describeWeather(current.weather_code);
    const placeName = [place.name, place.admin1, place.country].filter(Boolean).join(', ');

    const lines = [
      `${now.emoji} *Wetter für ${placeName}*`,
      `_Ortszeit: ${new Intl.DateTimeFormat('de-DE', {
        timeZone,
        dateStyle: 'short',
        timeStyle: 'short',
      }).format(new Date())}_`,
      '',
      '*── Aktuell ──*',
      `• Zustand: ${now.label}`,
      `• Temperatur: *${formatNumber(current.temperature_2m)} °C* (gefühlt ${formatNumber(current.apparent_temperature)} °C)`,
      `• Luftfeuchtigkeit: ${formatNumber(current.relative_humidity_2m, 0)} %`,
      `• Wind: ${formatNumber(current.wind_speed_10m, 0)} km/h (Böen ${formatNumber(current.wind_gusts_10m, 0)} km/h)`,
      `• Niederschlag: ${formatNumber(current.precipitation)} mm`,
      '',
      '*── Vorhersage ──*',
    ];

    const days = Array.isArray(daily.time) ? daily.time.slice(0, 4) : [];
    for (let index = 0; index < days.length; index += 1) {
      const condition = describeWeather(daily.weather_code?.[index]);
      const min = formatNumber(daily.temperature_2m_min?.[index], 0);
      const max = formatNumber(daily.temperature_2m_max?.[index], 0);
      const rain = daily.precipitation_probability_max?.[index];
      const rainText = Number.isFinite(Number(rain)) ? ` · 💧 ${formatNumber(rain, 0)} %` : '';
      const label = index === 0 ? 'Heute' : weekday(days[index], timeZone);
      lines.push(`• *${label}:* ${condition.emoji} ${min}–${max} °C${rainText}`);
    }

    if (daily.sunrise?.[0] && daily.sunset?.[0]) {
      const sunrise = String(daily.sunrise[0]).split('T')[1] || '';
      const sunset = String(daily.sunset[0]).split('T')[1] || '';
      if (sunrise && sunset) {
        lines.push('', `🌅 Sonnenaufgang: ${sunrise} · 🌇 Untergang: ${sunset}`);
      }
    }

    lines.push('', '_Daten: Open-Meteo.com_');

    await reply(lines.join('\n'));
  },
};
