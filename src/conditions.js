/**
 * A deliberately small, safe condition language.
 *
 * Grammar (no parentheses, no function calls, no code evaluation):
 *   condition := andGroup ( '||' andGroup )*
 *   andGroup  := clause ( '&&' clause )*
 *   clause    := field operator literal?
 * Operators: > >= < <= == != = contains starts-with ends-with in exists not-exists
 *
 * Example: duration_ms > 60000 && project == "my-app"
 */

import { getField, isPlainObject } from './protocol.js'

const OPERATORS = [
  '>', '>=', '<', '<=', '==', '!=', '=', 'contains', 'starts-with', 'starts_with',
  'ends-with', 'ends_with', 'not-exists', 'not_exists', 'in', 'exists',
]

const WORD_OPERATORS = new Set([
  'contains', 'starts-with', 'starts_with', 'ends-with', 'ends_with', 'not-exists',
  'not_exists', 'in', 'exists',
])

const FIELD_RE = /^[A-Za-z0-9_.$-]+$/

/** Split on a logical separator while ignoring separators inside quoted strings. */
function splitLogical(text, separator) {
  const parts = []
  let current = ''
  let quote = null
  let escaped = false
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index]
    if (escaped) {
      current += char
      escaped = false
      continue
    }
    if (char === '\\' && quote !== null) {
      current += char
      escaped = true
      continue
    }
    if (quote !== null) {
      current += char
      if (char === quote) quote = null
      continue
    }
    if (char === '"' || char === "'") {
      quote = char
      current += char
      continue
    }
    if (text.startsWith(separator, index)) {
      parts.push(current)
      current = ''
      index += separator.length - 1
      continue
    }
    current += char
  }
  if (quote !== null) throw new Error('Unterminated string literal')
  parts.push(current)
  return parts
}

function readQuoted(text) {
  const quote = text[0]
  let out = ''
  for (let index = 1; index < text.length - 1; index += 1) {
    const char = text[index]
    if (char === '\\' && index + 1 < text.length - 1) {
      const next = text[index + 1]
      index += 1
      if (next === 'n') out += '\n'
      else if (next === 't') out += '\t'
      else out += next
      continue
    }
    out += char
  }
  return out.replace(new RegExp(`${quote}$`), '')
}

function parseScalar(raw) {
  const text = raw.trim()
  if (text.length === 0) return { ok: true, value: '' }
  if ((text.startsWith('"') && text.endsWith('"') && text.length >= 2)
    || (text.startsWith("'") && text.endsWith("'") && text.length >= 2)) {
    return { ok: true, value: readQuoted(text) }
  }
  if (/^-?(?:0|[1-9]\d*)(?:\.\d+)?$/.test(text)) return { ok: true, value: Number(text) }
  if (text === 'true') return { ok: true, value: true }
  if (text === 'false') return { ok: true, value: false }
  if (text === 'null') return { ok: true, value: null }
  if (text.startsWith('[') || text.startsWith('{')) {
    // JSON containers are accepted as literals; anything malformed is an error.
    try {
      return { ok: true, value: JSON.parse(text) }
    } catch {
      return { ok: false, error: `Invalid JSON literal: ${text.slice(0, 40)}` }
    }
  }
  return { ok: true, value: text }
}

function parseList(raw) {
  // Strip optional surrounding brackets for `in (a, b)` / `in [a, b]` / `in a, b`.
  let text = raw.trim()
  if ((text.startsWith('[') && text.endsWith(']')) || (text.startsWith('(') && text.endsWith(')'))) {
    text = text.slice(1, -1)
  }
  const items = []
  let current = ''
  let quote = null
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index]
    if (quote !== null) {
      current += char
      if (char === quote && text[index - 1] !== '\\') quote = null
      continue
    }
    if (char === '"' || char === "'") {
      quote = char
      current += char
      continue
    }
    if (char === ',') {
      if (current.trim().length > 0) items.push(current)
      current = ''
      continue
    }
    current += char
  }
  if (current.trim().length > 0) items.push(current)
  return items.map(rawItem => parseScalar(rawItem).value)
}

/** Find the operator separating the field from the literal. */
function splitClause(text) {
  const trimmed = text.trim()
  if (trimmed.length === 0) throw new Error('Empty condition')
  const fieldMatch = /^([A-Za-z0-9_.$-]+)\s*/.exec(trimmed)
  if (fieldMatch === null) throw new Error(`Condition must start with a field name: ${trimmed.slice(0, 40)}`)
  const field = fieldMatch[1]
  let rest = trimmed.slice(fieldMatch[0].length)
  // Longest operator first so `>=` is not read as `>`.
  const candidates = [...OPERATORS].sort((left, right) => right.length - left.length)
  let matchedOperator = null
  for (const candidate of candidates) {
    if (WORD_OPERATORS.has(candidate)) {
      const word = rest.match(new RegExp(`^${candidate.replace(/[-_]/g, '[-_]')}(?![A-Za-z0-9_.-])`, 'i'))
      if (word !== null) {
        matchedOperator = word[0].toLowerCase()
        rest = rest.slice(word[0].length)
        break
      }
    } else if (rest.startsWith(candidate)) {
      matchedOperator = candidate
      rest = rest.slice(candidate.length)
      break
    }
  }
  if (matchedOperator === null) throw new Error(`Missing operator after "${field}"`)
  let operator = matchedOperator.replace(/_/g, '-')
  if (operator === '=') operator = '=='
  const operand = rest.trim()
  if (operator === 'exists' || operator === 'not-exists') {
    if (operand.length > 0) throw new Error(`"${operator}" takes no value`)
    return { field, operator }
  }
  if (operand.length === 0) throw new Error(`Missing value after "${field} ${operator}"`)
  if (operator === 'in') {
    return { field, operator, value: parseList(operand) }
  }
  const scalar = parseScalar(operand)
  if (!scalar.ok) throw new Error(scalar.error)
  return { field, operator, value: scalar.value }
}

/**
 * Parse condition text into an OR-of-ANDs AST.
 * @returns {{ok: true, ast: {anyOf: Array<Array<object>>}} | {ok: false, error: string}}
 */
export function parseCondition(text) {
  if (text === undefined || text === null) return { ok: true, ast: { anyOf: [] } }
  if (typeof text !== 'string') return { ok: false, error: 'Condition must be text' }
  const trimmed = text.trim()
  if (trimmed.length === 0) return { ok: true, ast: { anyOf: [] } }
  try {
    const groups = splitLogical(trimmed, '||')
    const anyOf = groups.map((group) => {
      const clauses = splitLogical(group, '&&')
      return clauses.map((clause) => splitClause(clause))
    })
    return { ok: true, ast: { anyOf } }
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) }
  }
}

function looseEqual(left, right) {
  if (left === right) return true
  if (typeof left === 'number' && typeof right === 'string' && right.trim() !== '' && Number.isFinite(Number(right))) {
    return left === Number(right)
  }
  if (typeof right === 'number' && typeof left === 'string' && left.trim() !== '' && Number.isFinite(Number(left))) {
    return right === Number(left)
  }
  if (isPlainObject(left) && isPlainObject(right)) {
    try {
      return JSON.stringify(left) === JSON.stringify(right)
    } catch {
      return false
    }
  }
  return false
}

function numeric(left, right) {
  const a = typeof left === 'number' ? left : typeof left === 'string' && left.trim() !== '' && Number.isFinite(Number(left)) ? Number(left) : undefined
  const b = typeof right === 'number' ? right : typeof right === 'string' && right.trim() !== '' && Number.isFinite(Number(right)) ? Number(right) : undefined
  if (a === undefined || b === undefined) return undefined
  return [a, b]
}

function compare(operator, actual, expected) {
  switch (operator) {
    case '>':
    case '>=':
    case '<':
    case '<=': {
      const pair = numeric(actual, expected)
      if (pair === undefined) return false
      const [a, b] = pair
      if (operator === '>') return a > b
      if (operator === '>=') return a >= b
      if (operator === '<') return a < b
      return a <= b
    }
    case '==':
      return looseEqual(actual, expected)
    case '!=':
      return !looseEqual(actual, expected)
    case 'contains':
      if (Array.isArray(actual)) return actual.some(item => looseEqual(item, expected))
      if (typeof actual === 'string') return actual.includes(String(expected))
      if (isPlainObject(actual)) return Object.prototype.hasOwnProperty.call(actual, String(expected))
      return false
    case 'starts-with':
      return typeof actual === 'string' && actual.startsWith(String(expected))
    case 'ends-with':
      return typeof actual === 'string' && actual.endsWith(String(expected))
    case 'in':
      return Array.isArray(expected) && expected.some(item => looseEqual(actual, item))
    default:
      return false
  }
}

function evaluateClause(clause, event) {
  const actual = getField(event, clause.field)
  if (clause.operator === 'exists') return actual !== undefined && actual !== null && actual !== ''
  if (clause.operator === 'not-exists') return actual === undefined || actual === null || actual === ''
  if (actual === undefined) return false
  return compare(clause.operator, actual, clause.value)
}

/** Evaluate a parsed AST. An empty AST matches every event. */
export function evaluateCondition(ast, event) {
  if (ast === undefined || ast === null) return true
  const groups = Array.isArray(ast.anyOf) ? ast.anyOf : []
  if (groups.length === 0) return true
  return groups.some(group => group.every(clause => evaluateClause(clause, event)))
}

/** Parse and evaluate in one step; invalid text fails closed (no match). */
export function conditionMatches(text, event) {
  const parsed = parseCondition(text)
  return parsed.ok && evaluateCondition(parsed.ast, event)
}

/** Validate condition text without evaluating it. */
export function validateCondition(text) {
  return parseCondition(text)
}
