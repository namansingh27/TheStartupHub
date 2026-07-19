import { Ratelimit } from '@upstash/ratelimit'
import { Redis } from '@upstash/redis'

// ============================================================================
// REDIS CLIENT SETUP
// ============================================================================

let redis = null
let rateLimiters = {}

/**
 * Initialize Redis client lazily to avoid errors if env vars missing in dev
 */
function getRedis() {
  if (!redis) {
    const url = process.env.UPSTASH_REDIS_REST_URL
    const token = process.env.UPSTASH_REDIS_REST_TOKEN

    if (!url || !token) {
      console.warn('[RateLimit] Upstash credentials missing — rate limiting disabled')
      return null
    }

    redis = new Redis({ url, token })
  }
  return redis
}

// ============================================================================
// RATE LIMIT CONFIGURATIONS
// ============================================================================

const RATE_LIMIT_CONFIGS = {
  'ai-match': {
    limit: 5,
    window: '1 h',
    name: 'AI Job Matching',
    costUSD: 0.05,
  },
  'cover-letter': {
    limit: 10,
    window: '1 h',
    name: 'Cover Letter Generation',
    costUSD: 0.01,
  },
  'find-contact': {
    limit: 3,
    window: '1 h',
    name: 'Find Contact (per job)',
    costUSD: 0.15,
  },
  'contact-finder': {
    limit: 3,
    window: '1 h',
    name: 'Contact Finder (standalone)',
    costUSD: 0.20,
  },
  'check-email': {
    limit: 20,
    window: '1 h',
    name: 'Email existence check',
    costUSD: 0,
  },
}

/**
 * Get or create rate limiter for a specific endpoint
 */
function getRateLimiter(endpoint) {
  const redisClient = getRedis()
  if (!redisClient) return null

  if (!rateLimiters[endpoint]) {
    const config = RATE_LIMIT_CONFIGS[endpoint]
    if (!config) {
      throw new Error(`No rate limit config found for endpoint: ${endpoint}`)
    }

    rateLimiters[endpoint] = new Ratelimit({
      redis: redisClient,
      limiter: Ratelimit.slidingWindow(config.limit, config.window),
      analytics: true,
      prefix: `ratelimit:${endpoint}`,
    })
  }

  return rateLimiters[endpoint]
}

// ============================================================================
// BOT PROTECTION HELPERS
// ============================================================================

const BLOCKED_USER_AGENTS = [
  'curl',
  'wget',
  'python-requests',
  'go-http-client',
  'java/',
  'scrapy',
  'bot',
  'spider',
  'crawl',
]

const MAX_PAYLOAD_SIZE = {
  'ai-match': 15 * 1024 * 1024,      // 15 MB (PDF + text)
  'cover-letter': 15 * 1024 * 1024,  // 15 MB
  'find-contact': 15 * 1024 * 1024,  // 15 MB
  'contact-finder': 15 * 1024 * 1024, // 15 MB
}

/**
 * Extract client IP from request headers (works on Vercel)
 */
export function getClientIP(request) {
  // Vercel forwards real IP in x-forwarded-for
  const forwarded = request.headers.get('x-forwarded-for')
  if (forwarded) {
    return forwarded.split(',')[0].trim()
  }

  // Fallback to x-real-ip
  const realIP = request.headers.get('x-real-ip')
  if (realIP) return realIP

  // Last resort fallback
  return 'unknown'
}

/**
 * Check if user agent looks like a bot
 */
export function isSuspiciousUserAgent(request) {
  const ua = request.headers.get('user-agent') || ''

  // Reject empty user agents
  if (!ua.trim()) {
    return { blocked: true, reason: 'Empty user-agent' }
  }

  // Check against known bot patterns
  const uaLower = ua.toLowerCase()
  for (const pattern of BLOCKED_USER_AGENTS) {
    if (uaLower.includes(pattern)) {
      return { blocked: true, reason: `Blocked user-agent: ${pattern}` }
    }
  }

  return { blocked: false }
}

/**
 * Check payload size
 */
export async function checkPayloadSize(request, endpoint) {
  const maxSize = MAX_PAYLOAD_SIZE[endpoint]
  if (!maxSize) return { valid: true }

  try {
    const contentLength = request.headers.get('content-length')
    if (contentLength && parseInt(contentLength) > maxSize) {
      return {
        valid: false,
        reason: `Payload too large: ${(parseInt(contentLength) / 1024 / 1024).toFixed(2)}MB (max: ${(maxSize / 1024 / 1024)}MB)`,
      }
    }
  } catch (err) {
    console.error('[PayloadCheck] Error:', err)
  }

  return { valid: true }
}

// ============================================================================
// MAIN RATE LIMITING FUNCTION
// ============================================================================

/**
 * Apply rate limiting to a request
 *
 * @param {Request} request - Next.js request object
 * @param {string} endpoint - Endpoint identifier (e.g., 'ai-match')
 * @returns {Promise<{ allowed: boolean, limit?: number, remaining?: number, reset?: number, error?: string }>}
 */
export async function applyRateLimit(request, endpoint) {
  const config = RATE_LIMIT_CONFIGS[endpoint]
  if (!config) {
    return {
      allowed: false,
      error: 'Invalid endpoint configuration',
    }
  }

  // 1. Check user agent
  const botCheck = isSuspiciousUserAgent(request)
  if (botCheck.blocked) {
    console.warn(`[RateLimit:${endpoint}] Blocked suspicious request: ${botCheck.reason}`)
    return {
      allowed: false,
      error: 'Request blocked',
      reason: botCheck.reason,
    }
  }

  // 2. Check payload size
  const sizeCheck = await checkPayloadSize(request, endpoint)
  if (!sizeCheck.valid) {
    console.warn(`[RateLimit:${endpoint}] Payload too large: ${sizeCheck.reason}`)
    return {
      allowed: false,
      error: 'Payload too large',
      reason: sizeCheck.reason,
    }
  }

  // 3. Get client IP
  const ip = getClientIP(request)
  const identifier = `${ip}:${endpoint}`

  // 4. Apply rate limiting (gracefully handle Redis failures)
  const limiter = getRateLimiter(endpoint)

  if (!limiter) {
    // Redis is unavailable — allow request but log warning
    console.warn(`[RateLimit:${endpoint}] Redis unavailable — rate limiting disabled for ${ip}`)
    return { allowed: true, degraded: true }
  }

  try {
    const { success, limit, remaining, reset } = await limiter.limit(identifier)

    if (!success) {
      const resetDate = new Date(reset)
      const minutesUntilReset = Math.ceil((reset - Date.now()) / 60000)

      console.warn(
        `[RateLimit:${endpoint}] Rate limit exceeded for ${ip} — ` +
        `${config.limit} requests/${config.window} — ` +
        `resets in ${minutesUntilReset}m`
      )

      return {
        allowed: false,
        limit,
        remaining: 0,
        reset,
        error: `Rate limit exceeded for ${config.name}. You can make ${config.limit} requests per hour. Try again in ${minutesUntilReset} minute${minutesUntilReset === 1 ? '' : 's'}.`,
      }
    }

    // Log successful rate limit check (only log when close to limit)
    if (remaining <= 2) {
      console.log(
        `[RateLimit:${endpoint}] ${ip} has ${remaining}/${limit} requests remaining`
      )
    }

    return {
      allowed: true,
      limit,
      remaining,
      reset,
    }
  } catch (err) {
    // Redis error — fail open (allow request) but log error
    console.error(`[RateLimit:${endpoint}] Redis error for ${ip}:`, err.message)
    return { allowed: true, degraded: true }
  }
}

// ============================================================================
// HELPER: CREATE TIMEOUT WRAPPER
// ============================================================================

/**
 * Wrap an async function with a timeout
 *
 * @param {Function} fn - Async function to wrap
 * @param {number} timeoutMs - Timeout in milliseconds
 * @param {string} errorMessage - Error message on timeout
 * @returns {Promise}
 */
export function withTimeout(fn, timeoutMs, errorMessage = 'Operation timed out') {
  return Promise.race([
    fn(),
    new Promise((_, reject) =>
      setTimeout(() => reject(new Error(errorMessage)), timeoutMs)
    ),
  ])
}

// ============================================================================
// HELPER: LOG RATE LIMIT VIOLATION
// ============================================================================

/**
 * Log rate limit violation for monitoring/analytics
 */
export async function logRateLimitViolation(endpoint, ip, userAgent) {
  // In production, send this to your monitoring service (Sentry, DataDog, etc.)
  const timestamp = new Date().toISOString()
  console.warn(
    `[RateLimitViolation] ${timestamp} | Endpoint: ${endpoint} | IP: ${ip} | UA: ${userAgent?.substring(0, 100)}`
  )

  // TODO: Send to monitoring service
  // await sendToSentry({ endpoint, ip, userAgent, timestamp })
}

// ============================================================================
// EXPORT CONFIGS FOR REFERENCE
// ============================================================================

export { RATE_LIMIT_CONFIGS }
