'use strict';

/**
 * ============================================================================
 *  SyrakBot – sicherer Rechenausdruck-Parser
 * ============================================================================
 *
 *  Warum kein `eval`?
 *  Weil `eval` jeden Code ausführt, den ein Gruppenmitglied schickt. Ein Bot,
 *  der fremde Nachrichten verarbeitet, darf das niemals tun. Deshalb ein
 *  kleiner, abgeschlossener Parser, der ausschließlich Zahlen, Operatoren,
 *  Klammern und eine feste Liste von Funktionen kennt.
 *
 *  Unterstützt:
 *    + - * / % ^   (Potenz, rechtsassoziativ)
 *    Klammern, Vorzeichen
 *    Konstanten: pi, e
 *    Funktionen: sqrt, cbrt, abs, round, floor, ceil, sin, cos, tan,
 *                asin, acos, atan, log, ln, exp
 *    Mehrargumentig: min, max, pow
 *
 *  Deutsche Schreibweise:
 *    "2,5 + 1,5"  → 4
 *    "max(3, 7)"  → 7   (Komma bleibt Argumenttrenner)
 *
 *  Beispiele:
 *    2+3*4          → 14
 *    (2+3)*4        → 20
 *    sqrt(16)+2^3   → 12
 *    2^3^2          → 512
 */

const MAX_LENGTH = 200;

/** Funktionen mit genau einem Argument */
const FUNCTIONS = {
  sqrt: (x) => Math.sqrt(x),
  cbrt: (x) => Math.cbrt(x),
  abs: (x) => Math.abs(x),
  round: (x) => Math.round(x),
  floor: (x) => Math.floor(x),
  ceil: (x) => Math.ceil(x),
  sin: (x) => Math.sin(x),
  cos: (x) => Math.cos(x),
  tan: (x) => Math.tan(x),
  asin: (x) => Math.asin(x),
  acos: (x) => Math.acos(x),
  atan: (x) => Math.atan(x),
  log: (x) => Math.log10(x),
  ln: (x) => Math.log(x),
  exp: (x) => Math.exp(x),
};

/** Funktionen mit mehreren Argumenten */
const MULTI_FUNCTIONS = {
  min: (...values) => Math.min(...values),
  max: (...values) => Math.max(...values),
  pow: (a, b) => Math.pow(a, b),
};

/** Konstanten */
const CONSTANTS = {
  pi: Math.PI,
  e: Math.E,
};

/** Fehlerklasse, damit der Command sauber zwischen "Rechenfehler" und "Bug" trennt */
class MathError extends Error {
  constructor(message) {
    super(message);
    this.name = 'MathError';
  }
}

/**
 * Normalisiert die Eingabe.
 *
 * Das Komma ist doppeldeutig: Dezimaltrennzeichen ("2,5") oder
 * Argumenttrenner ("max(3, 7)"). Deshalb wird Zeichen für Zeichen durch die
 * Eingabe gegangen und der Klammer-Kontext mitgeführt.
 *
 * @param {string} input
 * @returns {string}
 */
function normalize(input) {
  const source = String(input || '')
    .replace(/×/g, '*')
    .replace(/÷/g, '/')
    .replace(/−/g, '-')
    .replace(/π/g, 'pi')
    .trim();

  const stack = [];
  let out = '';

  for (let i = 0; i < source.length; i += 1) {
    const ch = source[i];

    if (ch === '(') {
      const match = /([a-zA-Z_][a-zA-Z0-9_]*)\s*$/.exec(out);
      stack.push(match ? match[1].toLowerCase() : null);
      out += ch;
      continue;
    }

    if (ch === ')') {
      stack.pop();
      out += ch;
      continue;
    }

    if (ch === ',') {
      const enclosing = stack.length > 0 ? stack[stack.length - 1] : null;
      const isSeparator = enclosing !== null && Boolean(MULTI_FUNCTIONS[enclosing]);

      if (!isSeparator) {
        const prev = source[i - 1];
        const next = source[i + 1];
        if (prev && next && /\d/.test(prev) && /\d/.test(next)) {
          out += '.';
          continue;
        }
      }

      out += ',';
      continue;
    }

    out += ch;
  }

  return out;
}

/**
 * Zerlegt den Ausdruck in Tokens.
 *
 * @param {string} input
 * @returns {Array<{type:string, value:string}>}
 */
function tokenize(input) {
  const tokens = [];
  let index = 0;

  while (index < input.length) {
    const ch = input[index];

    if (/\s/.test(ch)) {
      index += 1;
      continue;
    }

    if (/[0-9.]/.test(ch)) {
      let number = '';
      let dots = 0;

      while (index < input.length && /[0-9.]/.test(input[index])) {
        if (input[index] === '.') dots += 1;
        number += input[index];
        index += 1;
      }

      if (dots > 1 || number === '.') {
        throw new MathError(`Ungültige Zahl: ${number}`);
      }

      tokens.push({ type: 'number', value: number });
      continue;
    }

    if (/[a-zA-Z_]/.test(ch)) {
      let name = '';
      while (index < input.length && /[a-zA-Z0-9_]/.test(input[index])) {
        name += input[index];
        index += 1;
      }
      tokens.push({ type: 'name', value: name.toLowerCase() });
      continue;
    }

    if ('+-*/%^(),'.includes(ch)) {
      tokens.push({ type: 'operator', value: ch });
      index += 1;
      continue;
    }

    throw new MathError(`Ungültiges Zeichen: ${ch}`);
  }

  return tokens;
}

/**
 * Erzeugt einen Parser über der Tokenliste.
 *
 * @param {Array<{type:string, value:string}>} tokens
 */
function createParser(tokens) {
  let position = 0;

  const peek = () => tokens[position] || null;
  const isOperator = (value) => {
    const token = peek();
    return Boolean(token && token.type === 'operator' && token.value === value);
  };
  const consume = () => {
    const token = tokens[position];
    position += 1;
    return token;
  };

  /** expression := term (('+'|'-') term)* */
  function parseExpression() {
    let value = parseTerm();

    while (isOperator('+') || isOperator('-')) {
      const operator = consume().value;
      const right = parseTerm();
      value = operator === '+' ? value + right : value - right;
    }

    return value;
  }

  /** term := factor (('*'|'/'|'%') factor)* */
  function parseTerm() {
    let value = parseFactor();

    while (isOperator('*') || isOperator('/') || isOperator('%')) {
      const operator = consume().value;
      const right = parseFactor();

      if (operator === '*') {
        value *= right;
      } else if (operator === '/') {
        if (right === 0) throw new MathError('Division durch 0 ist nicht erlaubt.');
        value /= right;
      } else {
        if (right === 0) throw new MathError('Modulo durch 0 ist nicht erlaubt.');
        value %= right;
      }
    }

    return value;
  }

  /** factor := unary ('^' factor)?  (rechtsassoziativ) */
  function parseFactor() {
    const base = parseUnary();

    if (isOperator('^')) {
      consume();
      const exponent = parseFactor();
      return base ** exponent;
    }

    return base;
  }

  /** unary := ('+'|'-') unary | primary */
  function parseUnary() {
    if (isOperator('+')) {
      consume();
      return parseUnary();
    }
    if (isOperator('-')) {
      consume();
      return -parseUnary();
    }
    return parsePrimary();
  }

  /** primary := number | constant | function '(' args ')' | '(' expression ')' */
  function parsePrimary() {
    const token = peek();

    if (!token) throw new MathError('Ausdruck ist unvollständig.');

    if (token.type === 'number') {
      consume();
      return Number(token.value);
    }

    if (token.type === 'name') {
      consume();
      const name = token.value;

      if (isOperator('(')) {
        consume();

        const args = [];
        if (!isOperator(')')) {
          args.push(parseExpression());
          while (isOperator(',')) {
            consume();
            args.push(parseExpression());
          }
        }

        if (!isOperator(')')) throw new MathError('Erwartet: )');
        consume();

        if (Object.prototype.hasOwnProperty.call(MULTI_FUNCTIONS, name)) {
          if (args.length < 2) {
            throw new MathError(`${name}() braucht mindestens zwei Argumente.`);
          }
          return MULTI_FUNCTIONS[name](...args);
        }

        if (Object.prototype.hasOwnProperty.call(FUNCTIONS, name)) {
          if (args.length !== 1) {
            throw new MathError(`${name}() braucht genau ein Argument.`);
          }
          return FUNCTIONS[name](args[0]);
        }

        throw new MathError(`Unbekannte Funktion: ${name}`);
      }

      if (Object.prototype.hasOwnProperty.call(CONSTANTS, name)) {
        return CONSTANTS[name];
      }

      throw new MathError(`Unbekannter Name: ${name}`);
    }

    if (token.type === 'operator' && token.value === '(') {
      consume();
      const value = parseExpression();
      if (!isOperator(')')) throw new MathError('Erwartet: )');
      consume();
      return value;
    }

    throw new MathError(`Unerwartetes Zeichen: ${token.value}`);
  }

  return {
    parse() {
      const value = parseExpression();
      if (position < tokens.length) {
        throw new MathError(`Unerwartetes Zeichen: ${tokens[position].value}`);
      }
      return value;
    },
  };
}

/**
 * Wertet einen Ausdruck aus.
 *
 * @param {string} input
 * @returns {number}
 * @throws {MathError}
 */
function evaluate(input) {
  const normalized = normalize(input);

  if (!normalized) throw new MathError('Kein Ausdruck angegeben.');
  if (normalized.length > MAX_LENGTH) {
    throw new MathError(`Der Ausdruck ist zu lang (maximal ${MAX_LENGTH} Zeichen).`);
  }

  const tokens = tokenize(normalized);
  if (tokens.length === 0) throw new MathError('Kein Ausdruck angegeben.');

  const result = createParser(tokens).parse();

  if (typeof result !== 'number' || Number.isNaN(result)) {
    throw new MathError('Das Ergebnis ist keine gültige Zahl.');
  }
  if (!Number.isFinite(result)) {
    throw new MathError('Das Ergebnis ist zu groß (unendlich).');
  }

  return result;
}

/**
 * Formatiert das Ergebnis lesbar mit deutschem Dezimalkomma.
 *
 * @param {number} value
 * @returns {string}
 */
function formatResult(value) {
  if (!Number.isFinite(value)) return String(value);

  if (Number.isInteger(value) && Math.abs(value) < 1e15) {
    return String(value);
  }

  const absolute = Math.abs(value);
  if (absolute !== 0 && (absolute >= 1e15 || absolute < 1e-6)) {
    return value.toExponential(6).replace('.', ',');
  }

  const fixed = value.toFixed(10).replace(/0+$/, '').replace(/\.$/, '');
  return fixed.replace('.', ',');
}

module.exports = {
  MAX_LENGTH,
  FUNCTIONS,
  MULTI_FUNCTIONS,
  CONSTANTS,
  MathError,
  normalize,
  tokenize,
  evaluate,
  formatResult,
};
