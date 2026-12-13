import { createCipheriv, createDecipheriv, createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import { env } from '../env'

const key = Buffer.from(env.TOKEN_ENCRYPTION_KEY, 'hex')

/** Enkripsi AES-256-GCM. Format: v1:<iv>:<tag>:<ciphertext> (base64). */
export function encrypt(plain: string): string {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', key, iv)
  const data = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()])
  return ['v1', iv.toString('base64'), cipher.getAuthTag().toString('base64'), data.toString('base64')].join(':')
}

export function decrypt(payload: string): string {
  const [version, iv, tag, data] = payload.split(':')
  if (version !== 'v1' || !iv || !tag || !data) throw new Error('Format token terenkripsi tidak dikenal')
  const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(iv, 'base64'))
  decipher.setAuthTag(Buffer.from(tag, 'base64'))
  return Buffer.concat([decipher.update(Buffer.from(data, 'base64')), decipher.final()]).toString('utf8')
}

const hmac = (value: string) => createHmac('sha256', key).update(value).digest('base64url')

export function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a)
  const bb = Buffer.from(b)
  return ab.length === bb.length && timingSafeEqual(ab, bb)
}

/** State OAuth bertanda tangan (HMAC) dengan masa berlaku. */
export function signState(data: Record<string, unknown>, ttlSeconds = 600): string {
  const payload = Buffer.from(
    JSON.stringify({ ...data, n: randomBytes(8).toString('hex'), exp: Date.now() + ttlSeconds * 1000 }),
  ).toString('base64url')
  return `${payload}.${hmac(payload)}`
}

export type StateResult<T> =
  | { ok: true; data: T }
  /** signature = ditandatangani dengan kunci lain (TOKEN_ENCRYPTION_KEY berbeda), expired = lewat masa berlaku. */
  | { ok: false; reason: 'format' | 'signature' | 'expired' }

export function verifyState<T extends Record<string, unknown>>(state: string): StateResult<T> {
  const [payload, sig] = state.split('.')
  if (!payload || !sig) return { ok: false, reason: 'format' }
  if (!safeEqual(sig, hmac(payload))) return { ok: false, reason: 'signature' }
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'))
    if (typeof data.exp !== 'number' || data.exp < Date.now()) return { ok: false, reason: 'expired' }
    return { ok: true, data: data as T }
  } catch {
    return { ok: false, reason: 'format' }
  }
}
