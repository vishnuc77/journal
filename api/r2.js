import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { createClient } from '@supabase/supabase-js'
import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectsCommand,
} from '@aws-sdk/client-s3'
import { getSignedUrl } from '@aws-sdk/s3-request-presigner'

// `vercel dev` doesn't always pass `.env.local` into serverless functions;
// load missing vars from `.env.local` / `.env` when running locally.
function hydrateLocalEnv() {
  if (process.env.SUPABASE_URL && process.env.R2_ACCOUNT_ID) return
  for (const file of ['.env.local', '.env']) {
    try {
      const fullPath = path.join(process.cwd(), file)
      if (!fs.existsSync(fullPath)) continue
      const lines = fs.readFileSync(fullPath, 'utf8').split(/\r?\n/)
      for (const line of lines) {
        const trimmed = line.trim()
        if (!trimmed || trimmed.startsWith('#')) continue
        const eqIdx = trimmed.indexOf('=')
        if (eqIdx === -1) continue
        const key = trimmed.slice(0, eqIdx).trim()
        let val = trimmed.slice(eqIdx + 1).trim()
        if (
          (val.startsWith('"') && val.endsWith('"')) ||
          (val.startsWith("'") && val.endsWith("'"))
        ) {
          val = val.slice(1, -1)
        }
        if (key && process.env[key] === undefined) {
          process.env[key] = val
        }
      }
    } catch {
      // Ignore filesystem errors in production serverless environments
    }
  }
}

const ALLOWED_CONTENT_TYPES = {
  'image/webp': 'webp',
  'image/jpeg': 'jpg',
  'image/png': 'png',
}

function getR2Client() {
  const rawAccountId = (process.env.R2_ACCOUNT_ID || '').trim()
  const accountId = rawAccountId
    .replace(/^https?:\/\//i, '')
    .replace(/\.r2\.cloudflarestorage\.com.*$/i, '')
    .replace(/\/+$/, '')
  const accessKeyId = (process.env.R2_ACCESS_KEY_ID || '').trim()
  const secretAccessKey = (process.env.R2_SECRET_ACCESS_KEY || '').trim()
  if (!accountId || !accessKeyId || !secretAccessKey) {
    throw new Error('Missing R2 credentials in environment variables.')
  }
  return new S3Client({
    region: 'auto',
    endpoint: `https://${accountId}.r2.cloudflarestorage.com`,
    credentials: { accessKeyId, secretAccessKey },
  })
}

async function verifyUser(req) {
  const authHeader = req.headers.authorization || ''
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : ''
  if (!token) return null

  const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL
  const supabaseAnonKey = process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY
  if (!supabaseUrl || !supabaseAnonKey) {
    throw new Error('Missing Supabase environment variables in server function.')
  }

  const supabase = createClient(supabaseUrl, supabaseAnonKey)
  const { data, error } = await supabase.auth.getUser(token)
  if (error || !data?.user) return null

  const allowedEmail = process.env.ALLOWED_USER_EMAIL?.trim().toLowerCase()
  if (allowedEmail && data.user.email?.toLowerCase() !== allowedEmail) {
    return null
  }
  return data.user
}

function sanitizeTradeDay(raw) {
  if (typeof raw === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    return raw
  }
  return new Date().toISOString().slice(0, 10)
}

function sanitizeKeys(rawKeys) {
  if (!Array.isArray(rawKeys)) return []
  return rawKeys
    .filter((k) => typeof k === 'string' && k.startsWith('v2/') && !k.includes('..'))
    .slice(0, 200)
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST')
    return res.status(405).json({ error: 'Method not allowed' })
  }

  try {
    hydrateLocalEnv()
    const user = await verifyUser(req)
    if (!user) {
      return res.status(401).json({ error: 'Unauthorized' })
    }

    const bucket = process.env.R2_BUCKET_NAME
    if (!bucket) {
      return res.status(500).json({ error: 'Missing R2_BUCKET_NAME environment variable.' })
    }

    const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {}
    const { action } = body
    const r2 = getR2Client()

    if (action === 'presign-put') {
      const scope = body.scope === 'context' ? 'context' : 'trade'
      const tradeDay = sanitizeTradeDay(body.tradeDay)
      const contentType = ALLOWED_CONTENT_TYPES[body.contentType]
        ? body.contentType
        : 'image/webp'
      const ext = ALLOWED_CONTENT_TYPES[contentType]
      const key = `v2/${scope}/${tradeDay}/${crypto.randomUUID()}.${ext}`

      const command = new PutObjectCommand({
        Bucket: bucket,
        Key: key,
        ContentType: contentType,
      })
      const uploadUrl = await getSignedUrl(r2, command, { expiresIn: 300 })
      return res.status(200).json({ uploadUrl, key, contentType })
    }

    if (action === 'presign-get-batch') {
      const keys = sanitizeKeys(body.keys)
      if (!keys.length) return res.status(200).json({ urls: {} })

      const entries = await Promise.all(
        keys.map(async (key) => {
          const command = new GetObjectCommand({ Bucket: bucket, Key: key })
          const url = await getSignedUrl(r2, command, { expiresIn: 3600 })
          return [key, url]
        })
      )
      return res.status(200).json({ urls: Object.fromEntries(entries) })
    }

    if (action === 'delete') {
      const keys = sanitizeKeys(body.keys)
      if (!keys.length) return res.status(200).json({ deleted: 0 })

      await r2.send(
        new DeleteObjectsCommand({
          Bucket: bucket,
          Delete: { Objects: keys.map((Key) => ({ Key })), Quiet: true },
        })
      )
      return res.status(200).json({ deleted: keys.length })
    }

    return res.status(400).json({ error: 'Invalid action' })
  } catch (err) {
    console.error('[api/r2] error:', err)
    return res.status(500).json({ error: err.message || 'R2 operation failed' })
  }
}
