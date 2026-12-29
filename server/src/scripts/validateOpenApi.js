import { pathToFileURL } from 'url'
import app from '../app.js'
import { buildOpenApiSpec } from '../config/swagger.js'

const HTTP_METHODS = new Set(['get', 'post', 'put', 'patch', 'delete'])

function extractRouterPrefix(regexp) {
  if (!regexp) return ''
  const raw = regexp.toString()
  // Express mount regex format: /^\/api\/auth\/?(?=\/|$)/i
  const match = raw.match(/^\/\^\\\/(.+?)\\\/\?\(\?=\\\/\|\$\)\/[a-z]*$/)
  if (!match) return ''
  return '/' + match[1].replace(/\\\//g, '/')
}

function normalizePath(prefix, routePath) {
  const joined = `${prefix}${routePath === '/' ? '' : routePath}`
    .replace(/\/+/g, '/')
    .replace(/\/$/, '')
  // Convert Express :id params to OpenAPI {id}
  return joined.replace(/:([A-Za-z0-9_]+)/g, '{$1}')
}

/**
 * Introspect the live Express router stack to enumerate every active /api/* route.
 */
export function extractExpressApiRoutes(expressApp = app) {
  const routes = []
  const stack = expressApp?._router?.stack || []

  function walk(layers, prefix = '') {
    for (const layer of layers) {
      if (layer.route && layer.route.path) {
        const paths = Array.isArray(layer.route.path) ? layer.route.path : [layer.route.path]
        const methods = Object.keys(layer.route.methods || {})
          .map((m) => m.toLowerCase())
          .filter((m) => HTTP_METHODS.has(m))

        for (const p of paths) {
          if (typeof p !== 'string' || p.includes('*')) continue
          const fullPath = normalizePath(prefix, p)
          if (!fullPath.startsWith('/api/')) continue
          if (fullPath === '/api/docs' || fullPath === '/api/docs.json') continue

          for (const method of methods) {
            routes.push({ method, path: fullPath })
          }
        }
      } else if (layer.name === 'router' && layer.handle?.stack) {
        const mountPrefix = extractRouterPrefix(layer.regexp)
        walk(layer.handle.stack, `${prefix}${mountPrefix}`)
      }
    }
  }

  walk(stack, '')

  // Deduplicate and sort deterministically
  const uniqueMap = new Map()
  for (const r of routes) {
    uniqueMap.set(`${r.method.toUpperCase()} ${r.path}`, r)
  }
  return Array.from(uniqueMap.values()).sort((a, b) =>
    `${a.path} ${a.method}`.localeCompare(`${b.path} ${b.method}`)
  )
}

function resolveRef(rootSpec, refString) {
  if (typeof refString !== 'string' || !refString.startsWith('#/')) {
    return false
  }
  const segments = refString
    .slice(2)
    .split('/')
    .map((s) => s.replace(/~1/g, '/').replace(/~0/g, '~'))

  let current = rootSpec
  for (const seg of segments) {
    if (current == null || typeof current !== 'object' || !(seg in current)) {
      return false
    }
    current = current[seg]
  }
  return current !== undefined
}

function collectRefs(node, found = []) {
  if (!node || typeof node !== 'object') return found
  if (Array.isArray(node)) {
    for (const item of node) collectRefs(item, found)
    return found
  }
  for (const [k, v] of Object.entries(node)) {
    if (k === '$ref' && typeof v === 'string') {
      found.push(v)
    } else if (typeof v === 'object' && v !== null) {
      collectRefs(v, found)
    }
  }
  return found
}

/**
 * Validate OpenAPI 3.1 structure, $ref integrity, operation metadata, and 100% route coverage.
 */
export function validateOpenApiSpecification(spec = buildOpenApiSpec(), expressApp = app) {
  const errors = []

  if (!spec || typeof spec !== 'object') {
    return { valid: false, errors: ['OpenAPI specification is empty or invalid'], stats: {} }
  }

  if (spec.openapi !== '3.1.0') {
    errors.push(`Expected openapi version "3.1.0", received "${spec.openapi}"`)
  }
  if (!spec.info?.title || !spec.info?.version) {
    errors.push('Missing required info.title or info.version')
  }
  if (!spec.paths || typeof spec.paths !== 'object' || Object.keys(spec.paths).length === 0) {
    errors.push('Specification has no documented paths')
  }
  if (!spec.components?.schemas || !spec.components?.securitySchemes || !spec.components?.responses) {
    errors.push('Missing required components.schemas, components.responses, or components.securitySchemes')
  }

  // Validate all $ref pointers resolve cleanly
  const allRefs = collectRefs(spec)
  for (const ref of allRefs) {
    if (!resolveRef(spec, ref)) {
      errors.push(`Unresolved $ref pointer: ${ref}`)
    }
  }

  const declaredTags = new Set((spec.tags || []).map((t) => t.name))
  const operationIds = new Set()
  const documentedKeys = new Set()

  for (const [docPath, pathItem] of Object.entries(spec.paths || {})) {
    for (const [method, operation] of Object.entries(pathItem || {})) {
      const m = method.toLowerCase()
      if (!HTTP_METHODS.has(m)) continue
      const key = `${m.toUpperCase()} ${docPath}`
      documentedKeys.add(key)

      if (!operation.operationId) {
        errors.push(`Missing operationId for ${key}`)
      } else if (operationIds.has(operation.operationId)) {
        errors.push(`Duplicate operationId "${operation.operationId}" on ${key}`)
      } else {
        operationIds.add(operation.operationId)
      }

      if (!Array.isArray(operation.tags) || operation.tags.length === 0) {
        errors.push(`Missing tags for ${key}`)
      } else {
        for (const tag of operation.tags) {
          if (!declaredTags.has(tag)) {
            errors.push(`Undeclared tag "${tag}" used on ${key}`)
          }
        }
      }

      if (!operation.responses || Object.keys(operation.responses).length === 0) {
        errors.push(`Missing responses for ${key}`)
      }

      if (!Array.isArray(operation.security)) {
        errors.push(`Missing explicit security declaration for ${key}`)
      }

      if (!operation['x-required-role']) {
        errors.push(`Missing x-required-role metadata for ${key}`)
      }
    }
  }

  // Compare live Express routes against documented OpenAPI paths/methods
  const activeRoutes = extractExpressApiRoutes(expressApp)
  const activeKeys = new Set(activeRoutes.map((r) => `${r.method.toUpperCase()} ${r.path}`))

  const undocumentedRoutes = []
  for (const key of activeKeys) {
    if (!documentedKeys.has(key)) {
      undocumentedRoutes.push(key)
      errors.push(`Undocumented active Express route: ${key}`)
    }
  }

  const staleDocumentedRoutes = []
  for (const key of documentedKeys) {
    if (!activeKeys.has(key)) {
      staleDocumentedRoutes.push(key)
      errors.push(`Documented route does not match any active Express route: ${key}`)
    }
  }

  const coveragePercent =
    activeKeys.size === 0
      ? 100
      : Math.round(((activeKeys.size - undocumentedRoutes.length) / activeKeys.size) * 10000) / 100

  return {
    valid: errors.length === 0,
    errors,
    stats: {
      openapiVersion: spec.openapi,
      activeRoutesCount: activeKeys.size,
      documentedOperationsCount: documentedKeys.size,
      uniqueOperationIdsCount: operationIds.size,
      resolvedRefsCount: allRefs.length,
      undocumentedRoutes,
      staleDocumentedRoutes,
      coveragePercent,
    },
  }
}

const isDirectExecution =
  process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href

if (isDirectExecution) {
  const result = validateOpenApiSpecification()
  if (result.valid) {
    console.log(
      `✅ OpenAPI ${result.stats.openapiVersion} specification is valid: ${result.stats.documentedOperationsCount}/${result.stats.activeRoutesCount} active API routes covered (${result.stats.coveragePercent}%), ${result.stats.resolvedRefsCount} $ref pointers resolved.`
    )
    process.exit(0)
  } else {
    console.error('❌ OpenAPI 3.1 validation failed:')
    for (const err of result.errors) {
      console.error(`  - ${err}`)
    }
    process.exit(1)
  }
}
