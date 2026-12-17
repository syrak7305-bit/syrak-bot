'use strict';

/**
 * ============================================================================
 *  SyrakBot – FAQ / Wissensbasis
 * ============================================================================
 *
 *  Diese Datei enthält **kuratierte** Antworten zu Fragen über den Bot.
 *  Sie ist bewusst keine KI: Der Bot erfindet hier nichts, sondern gibt
 *  ausschließlich das wieder, was in diesem Modul steht.
 *
 *  Regeln:
 *    - Jedes Thema hat eine feste ID, Stichwörter und eine Antwort.
 *    - Passt keine Frage, sagt der Bot das offen und schlägt Themen vor.
 *    - Antworten enthalten keine Telefonnummern, Tokens oder Zugangsdaten.
 *
 *  Erweiterbar: einfach ein Objekt in `TOPICS` ergänzen.
 */

/**
 * Normalisiert Text für den Vergleich (Kleinschreibung, Umlaute, Satzzeichen).
 *
 * @param {string} value
 * @returns {string}
 */
function normalize(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/ä/g, 'ae')
    .replace(/ö/g, 'oe')
    .replace(/ü/g, 'ue')
    .replace(/ß/g, 'ss')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Zerlegt Text in Wörter (ohne sehr kurze Füllwörter).
 *
 * @param {string} value
 * @returns {string[]}
 */
function tokenize(value) {
  const stopwords = new Set([
    'der', 'die', 'das', 'und', 'oder', 'ist', 'sind', 'ein', 'eine', 'einen',
    'wie', 'was', 'wer', 'wo', 'wann', 'warum', 'ich', 'du', 'er', 'sie', 'es',
    'kann', 'kannst', 'muss', 'soll', 'man', 'mit', 'für', 'fuer', 'von', 'zu',
    'im', 'in', 'am', 'an', 'auf', 'den', 'dem', 'des', 'nicht', 'auch', 'noch',
    'bitte', 'mal', 'gibt', 'es', 'hat', 'haben', 'wird', 'werden', 'bei',
  ]);

  return normalize(value)
    .split(' ')
    .filter((word) => word.length > 2 && !stopwords.has(word));
}

/**
 * Die Wissensbasis.
 *
 * `keywords` werden für die Trefferbewertung genutzt, `title` erscheint in
 * der Übersicht, `answer` ist der tatsächlich gesendete Text.
 */
const TOPICS = [
  {
    id: 'befehle',
    title: 'Welche Befehle gibt es?',
    keywords: ['befehl', 'befehle', 'commands', 'liste', 'übersicht', 'uebersicht', 'help', 'hilfe', 'menu'],
    answer:
      'Alle Befehle findest du mit *!help* (ausführlich) oder *!menu* (kompakt).\n' +
      'Details zu einem einzelnen Befehl zeigt *!help <befehl>*, zum Beispiel *!help sticker*.',
    related: ['prefix', 'version'],
  },
  {
    id: 'prefix',
    title: 'Welches Präfix benutzt der Bot?',
    keywords: ['präfix', 'praefix', 'prefix', 'zeichen', 'anfang', 'ausrufezeichen'],
    answer:
      'Befehle beginnen standardmäßig mit *!* – also zum Beispiel *!ping*.\n' +
      'Das Präfix lässt sich über die Umgebungsvariable *PREFIX* ändern; nach einem Neustart gilt das neue Zeichen.',
    related: ['befehle'],
  },
  {
    id: 'owner',
    title: 'Wer ist der Owner und was darf er?',
    keywords: ['owner', 'besitzer', 'admin', 'rechte', 'berechtigung', 'erlaubnis', 'owneronly'],
    answer:
      'Der Owner ist das Konto, auf dem der Bot läuft, plus alle Nummern aus *OWNER_NUMBERS*.\n' +
      'Owner dürfen Owner-Befehle nutzen (z. B. *!owner*, *!reload*) und sind vom Cooldown ausgenommen.\n' +
      'Der Bot vergibt Owner-Rechte niemals automatisch an Fremde – das geht nur über die Konfiguration.',
    related: ['sicherheit', 'befehle'],
  },
  {
    id: 'chatmodus',
    title: 'Was ist der Chat-Modus?',
    keywords: ['chatmodus', 'chat', 'ki', 'ai', 'antwortet', 'unterhaltung', 'smart'],
    answer:
      'Im Chat-Modus antwortet der Bot auch ohne Befehl, wenn er erwähnt oder direkt angeschrieben wird.\n' +
      'Ein-/ausschalten pro Chat: *!chat on* und *!chat off*, Status mit *!chat*.\n' +
      'Der Chat-Modus braucht eine konfigurierte KI (siehe *!faq ki*). Ohne KI sagt der Bot das ehrlich statt zu raten.',
    related: ['ki', 'befehle'],
  },
  {
    id: 'ki',
    title: 'Braucht der Bot eine KI?',
    keywords: ['ki', 'ai', 'openai', 'ollama', 'modell', 'künstliche', 'kuenstliche', 'intelligenz'],
    answer:
      'Nein – alle Befehle funktionieren ohne KI. Nur der Chat-Modus und *!summarize* nutzen ein Sprachmodell.\n' +
      'Unterstützt werden OpenAI-kompatible Schnittstellen und ein lokales Ollama.\n' +
      'Ohne Konfiguration bleibt der Chat-Modus einfach aus; der Bot erfindet keine Antworten.',
    related: ['chatmodus', 'kosten'],
  },
  {
    id: 'gruppen',
    title: 'Wie funktioniert der Bot in Gruppen?',
    keywords: ['gruppe', 'gruppen', 'group', 'mitglieder', 'admin', 'verwalten', 'kick', 'promote'],
    answer:
      'In Gruppen gelten zusätzliche Rechte: Manche Befehle brauchen Gruppen-Admin-Rechte (*!kick*, *!promote*, *!tagall*), manche zusätzlich Bot-Admin-Rechte.\n' +
      'Der Bot prüft das vor jedem Befehl und erklärt freundlich, wenn etwas fehlt.\n' +
      'Einstellungen pro Gruppe: *!settings*, *!welcome*, *!goodbye*, *!antilink*, *!rules*.',
    related: ['begruessung', 'moderation', 'einstellungen'],
  },
  {
    id: 'begruessung',
    title: 'Wie richte ich Begrüßung und Abschied ein?',
    keywords: ['begrüßung', 'begruessung', 'welcome', 'abschied', 'goodbye', 'willkommen', 'neu'],
    answer:
      'Mit *!welcome on* aktivierst du die Begrüßung, mit *!welcome set <text>* änderst du den Text.\n' +
      'Platzhalter: *{user}* (Erwähnung), *{name}*, *{group}*, *{count}*.\n' +
      'Abschied funktioniert genauso über *!goodbye*. Testen kannst du beides mit *!welcome test*.',
    related: ['gruppen', 'einstellungen'],
  },
  {
    id: 'erinnerungen',
    title: 'Wie funktionieren Erinnerungen?',
    keywords: ['erinnerung', 'erinnerungen', 'remind', 'reminder', 'timer', 'später', 'spaeter'],
    answer:
      'Mit *!remind 10m Tee trinken* erinnert der Bot nach 10 Minuten.\n' +
      'Einheiten: *s*, *m*, *h*, *d*. Mit *!remind list* siehst du offene Erinnerungen, mit *!remind del <id>* löschst du eine.\n' +
      'Erinnerungen überleben einen Neustart, weil sie gespeichert werden.',
    related: ['befehle'],
  },
  {
    id: 'moderation',
    title: 'Welche Moderationsfunktionen gibt es?',
    keywords: ['moderation', 'verwarnen', 'warn', 'warnung', 'antilink', 'links', 'löschen', 'loeschen', 'del'],
    answer:
      'Verwarnungen: *!warn @user [grund]*, Übersicht mit *!warns*, zurücknehmen mit *!unwarn @user*.\n' +
      'Antilink: *!antilink on* entfernt Links von Nicht-Admins (nur wenn der Bot Gruppen-Admin ist).\n' +
      'Nachricht löschen: *!del* als Antwort auf die Nachricht (Admin nötig).',
    related: ['gruppen', 'einstellungen'],
  },
  {
    id: 'einstellungen',
    title: 'Welche Einstellungen gibt es pro Gruppe?',
    keywords: ['einstellungen', 'settings', 'konfiguration', 'pro', 'gruppe', 'optionen'],
    answer:
      'Mit *!settings* siehst du alle Gruppenoptionen auf einen Blick.\n' +
      'Ändern mit *!settings <option> <wert>*, z. B. *!settings antilink on* oder *!settings welcome on*.\n' +
      'Die Einstellungen werden pro Gruppe gespeichert und überleben Neustarts.',
    related: ['gruppen', 'moderation', 'begruessung'],
  },
  {
    id: 'datenschutz',
    title: 'Welche Daten speichert der Bot?',
    keywords: ['daten', 'datenschutz', 'speichert', 'gespeichert', 'privat', 'privacy', 'logs', 'protokoll'],
    answer:
      'Der Bot speichert lokal in *data/store.json*: Chat-Einstellungen, Gruppenregeln, Verwarnungen und offene Erinnerungen.\n' +
      'Nachrichteninhalte werden nicht dauerhaft gespeichert; der Chat-Modus hält nur einen kurzen Verlauf im Arbeitsspeicher.\n' +
      'Die WhatsApp-Session liegt in *auth_info/* und wird niemals weitergegeben. Logs enthalten keine Telefonnummern im Klartext.',
    related: ['sicherheit'],
  },
  {
    id: 'sicherheit',
    title: 'Wie sicher ist der Bot?',
    keywords: ['sicherheit', 'sicher', 'sicherheitslücke', 'sicherheitsluecke', 'hack', 'schutz', 'token'],
    answer:
      'Der Bot prüft bei jedem Befehl Rechte, Eingabelängen und Cooldowns.\n' +
      'Es gibt keine versteckten Owner-Hintertüren: Owner-Rechte kommen ausschließlich aus der Konfiguration.\n' +
      'Zugangsdaten (.env, auth_info/) gehören nie ins Repository. Wenn du einen Fehler findest, melde ihn über *!support*.',
    related: ['owner', 'datenschutz'],
  },
  {
    id: 'kosten',
    title: 'Was kostet der Betrieb?',
    keywords: ['kosten', 'preis', 'gratis', 'kostenlos', 'free', 'hosting', 'server', 'bezahlen'],
    answer:
      'Der Bot selbst ist kostenlos und läuft auf Node.js.\n' +
      'Kosten entstehen nur, wenn du eine kostenpflichtige KI oder einen kostenpflichtigen Server nutzt.\n' +
      'Für den Dauerbetrieb reicht ein kleiner Server oder ein Heimgerät; Details stehen in *DEPLOYMENT.md*.',
    related: ['hosting', 'ki'],
  },
  {
    id: 'hosting',
    title: 'Wie läuft der Bot dauerhaft (24/7)?',
    keywords: ['hosting', '24', 'dauerbetrieb', 'server', 'pm2', 'neustart', 'vps', 'läuft', 'laeuft'],
    answer:
      'Für Dauerbetrieb: *pm2 start ecosystem.config.js*, danach *pm2 save* und *pm2 startup*.\n' +
      'PM2 startet den Bot nach einem Absturz neu und hält Logs vor.\n' +
      'Ein Laptop oder Chromebook ist kein echter 24/7-Server – es schläft im Standby. Details in *DEPLOYMENT.md*.',
    related: ['kosten'],
  },
  {
    id: 'version',
    title: 'Welche Version läuft gerade?',
    keywords: ['version', 'update', 'neu', 'changelog', 'release', '3'],
    answer:
      'Die installierte Version zeigt *!status* oder *!info*.\n' +
      'Die Änderungen der letzten Version stehen in *CHANGELOG-3.2.md*.',
    related: ['befehle'],
  },
  {
    id: 'probleme',
    title: 'Der Bot antwortet nicht – was tun?',
    keywords: ['antwortet', 'nicht', 'fehler', 'problem', 'hängt', 'haengt', 'stumm', 'offline', 'verbindung'],
    answer:
      'Prüfe der Reihe nach:\n' +
      '1. *!ping* – antwortet der Bot überhaupt?\n' +
      '2. *!status* – ist die WhatsApp-Verbindung grün?\n' +
      '3. Beginnt deine Nachricht mit dem Präfix *!*?\n' +
      '4. Ist der Befehl für Gruppen/Admins gesperrt? Der Bot sagt es dir normalerweise.\n' +
      'Wenn nichts hilft: Logs ansehen (*logs/*) und den Bot mit *pm2 restart* neu starten.',
    related: ['prefix', 'version'],
  },
];

/**
 * Index: ID → Thema.
 */
const BY_ID = new Map(TOPICS.map((topic) => [topic.id, topic]));

/**
 * Alle Themen (Kopie, damit Aufrufer die Liste nicht verändern).
 *
 * @returns {object[]}
 */
function listTopics() {
  return TOPICS.map((topic) => ({ id: topic.id, title: topic.title }));
}

/**
 * Findet ein Thema anhand der ID oder des Titels.
 *
 * @param {string} query
 * @returns {object|null}
 */
function getTopic(query) {
  const normalized = normalize(query);
  if (!normalized) return null;

  const byId = BY_ID.get(normalized.replace(/\s+/g, '-'));
  if (byId) return byId;

  // Exakter Titel oder exaktes Stichwort
  for (const topic of TOPICS) {
    if (normalize(topic.title) === normalized) return topic;
    if (topic.keywords.some((keyword) => normalize(keyword) === normalized)) return topic;
  }

  return null;
}

/**
 * Bewertet, wie gut ein Thema zu einer Frage passt.
 *
 * @param {object} topic
 * @param {string[]} tokens
 * @returns {number}
 */
function scoreTopic(topic, tokens) {
  let score = 0;

  for (const token of tokens) {
    for (const keyword of topic.keywords) {
      const normalizedKeyword = normalize(keyword);

      if (normalizedKeyword === token) {
        score += 3;
      } else if (normalizedKeyword.includes(token) || token.includes(normalizedKeyword)) {
        score += 1;
      }
    }

    if (normalize(topic.title).includes(token)) score += 1;
  }

  return score;
}

/**
 * Sucht die besten Themen zu einer freien Frage.
 *
 * @param {string} query
 * @param {{limit?: number}} [options]
 * @returns {{topic: object, score: number}[]}
 */
function search(query, options = {}) {
  const limit = options.limit ?? 3;
  const tokens = tokenize(query);

  if (tokens.length === 0) return [];

  return TOPICS.map((topic) => ({ topic, score: scoreTopic(topic, tokens) }))
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score || a.topic.id.localeCompare(b.topic.id))
    .slice(0, limit);
}

/**
 * Beantwortet eine Frage – oder gibt `null` zurück, wenn nichts Passendes
 * in der Wissensbasis steht. Der Aufrufer entscheidet dann, wie er reagiert
 * (Vorschläge machen statt zu raten).
 *
 * @param {string} query
 * @returns {{topic: object, score: number, confident: boolean}|null}
 */
function answer(query) {
  const direct = getTopic(query);
  if (direct) return { topic: direct, score: 99, confident: true };

  const results = search(query, { limit: 1 });
  if (results.length === 0) return null;

  const best = results[0];
  // Ab 3 Punkten (mind. ein exaktes Stichwort) gilt die Antwort als sicher.
  return { ...best, confident: best.score >= 3 };
}

/**
 * Liefert verwandte Themen zu einem Thema.
 *
 * @param {object} topic
 * @returns {object[]}
 */
function relatedTopics(topic) {
  return (topic?.related || []).map((id) => BY_ID.get(id)).filter(Boolean);
}

module.exports = {
  TOPICS,
  listTopics,
  getTopic,
  search,
  answer,
  relatedTopics,
  normalize,
  tokenize,
};
