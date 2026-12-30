const SENSITIVE_KEY_PATTERN =
  /(password|secret|token|apikey|api_key|authorization|cookie|mongodb_uri|connectionstring|credential)/i

function redactValue(key, value) {
  if (SENSITIVE_KEY_PATTERN.test(String(key))) {
    return '[REDACTED]'
  }
  if (typeof value === 'string') {
    // Redact MongoDB credentials or Bearer tokens embedded inside strings
    return value
      .replace(/(mongodb(?:\+srv)?:\/\/)([^:@/\s]+):([^@/\s]+)@/gi, '$1***:***@')
      .replace(/(Bearer\s+)[A-Za-z0-9\-._~+/]+=*/gi, '$1[REDACTED]')
  }
  return value
}

export function sanitizeLogMeta(meta) {
  if (!meta || typeof meta !== 'object') return undefined
  if (meta instanceof Error) {
    return {
      name: meta.name,
      message: redactValue('message', meta.message),
      ...(process.env.NODE_ENV !== 'production' && meta.stack ? { stack: meta.stack } : {}),
    }
  }

  const out = {}
  for (const [k, v] of Object.entries(meta)) {
    if (v === undefined) continue
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      out[k] = sanitizeLogMeta(v)
    } else {
      out[k] = redactValue(k, v)
    }
  }
  return out
}

function writeLog(level, message, meta) {
  const entry = {
    timestamp: new Date().toISOString(),
    level,
    message: redactValue('message', String(message)),
    ...(meta !== undefined ? { meta: sanitizeLogMeta(meta) } : {}),
  }

  const isProd = process.env.NODE_ENV === 'production'
  const line = isProd
    ? JSON.stringify(entry)
    : `[${entry.timestamp}] [${level.toUpperCase()}] ${entry.message}${
        entry.meta ? ` ${JSON.stringify(entry.meta)}` : ''
      }`

  if (level === 'error') {
    console.error(line)
  } else if (level === 'warn') {
    console.warn(line)
  } else {
    console.log(line)
  }
}

export const logger = {
  info: (message, meta) => writeLog('info', message, meta),
  warn: (message, meta) => writeLog('warn', message, meta),
  error: (message, meta) => writeLog('error', message, meta),
}

export default logger
