import { supabase } from '../../supabaseClient'
import { compressImageToWebp } from './imageCompression'

// In-memory cache of signed GET URLs so switching tabs stays snappy
const urlCache = new Map() // key -> { url, expiresAt }
const CACHE_TTL_MS = 50 * 60 * 1000 // refresh 10 min before 1h expiry

async function getAccessToken() {
  const { data } = await supabase.auth.getSession()
  const token = data?.session?.access_token
  if (!token) throw new Error('You must be signed in to access screenshots.')
  return token
}

async function callR2Api(payload) {
  const token = await getAccessToken()
  const res = await fetch('/api/r2', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(payload),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    throw new Error(data.error || `R2 request failed (${res.status})`)
  }
  return data
}

/**
 * Compresses an image to 0.75 WebP and uploads it directly to private Cloudflare R2.
 * Returns the R2 object key.
 */
export async function uploadScreenshotToR2({ file, scope, tradeDay }) {
  const webpBlob = await compressImageToWebp(file, { maxWidth: 1920, quality: 0.75 })
  const { uploadUrl, key, contentType } = await callR2Api({
    action: 'presign-put',
    scope,
    tradeDay,
    contentType: 'image/webp',
  })

  let putRes
  try {
    putRes = await fetch(uploadUrl, {
      method: 'PUT',
      headers: { 'Content-Type': contentType || 'image/webp' },
      body: webpBlob,
    })
  } catch (err) {
    throw new Error(
      `Direct R2 upload failed (${err.message || 'network error'}). Check R2 CORS AllowedOrigins (no trailing slash) and R2_ACCOUNT_ID.`
    )
  }
  if (!putRes.ok) {
    throw new Error(`R2 upload failed (${putRes.status})`)
  }
  return key
}

/**
 * Resolves an array of R2 object keys into short-lived signed GET URLs (cached in memory).
 */
export async function resolveR2ImageUrls(keys) {
  const uniqueKeys = [...new Set((keys || []).filter((k) => typeof k === 'string' && k.startsWith('v2/')))]
  if (!uniqueKeys.length) return {}

  const now = Date.now()
  const result = {}
  const missing = []

  for (const key of uniqueKeys) {
    const cached = urlCache.get(key)
    if (cached && cached.expiresAt > now) {
      result[key] = cached.url
    } else {
      missing.push(key)
    }
  }

  if (missing.length) {
    const { urls } = await callR2Api({ action: 'presign-get-batch', keys: missing })
    const expiresAt = now + CACHE_TTL_MS
    for (const [key, url] of Object.entries(urls || {})) {
      urlCache.set(key, { url, expiresAt })
      result[key] = url
    }
  }

  return result
}

/**
 * Deletes one or more R2 object keys via the authenticated Vercel API.
 */
export async function deleteR2Images(keys) {
  const safeKeys = (keys || []).filter((k) => typeof k === 'string' && k.startsWith('v2/'))
  if (!safeKeys.length) return
  safeKeys.forEach((k) => urlCache.delete(k))
  await callR2Api({ action: 'delete', keys: safeKeys })
}

/**
 * Extracts all R2 keys from a v2_trade record's screenshots jsonb object.
 */
export function collectTradeScreenshotKeys(trade) {
  const s = trade?.screenshots || {}
  return [
    ...(Array.isArray(s.entry) ? s.entry : []),
    ...(Array.isArray(s.during) ? s.during : []),
    ...(Array.isArray(s.after) ? s.after : []),
  ].filter(Boolean)
}

/**
 * Opens an ordered list of URLs in new browser tabs synchronously.
 * Returns the count of tabs blocked by the browser popup blocker.
 */
export function openUrlsInNewTabs(urls) {
  let blocked = 0
  for (const url of urls || []) {
    if (!url) continue
    const win = window.open(url, '_blank', 'noopener,noreferrer')
    if (!win) blocked += 1
  }
  return blocked
}
