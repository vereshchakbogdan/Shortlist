import { createHmac, timingSafeEqual } from 'node:crypto'

export interface TgUser {
  tgId: number
  name: string
  username: string | null
  photo: string | null
}

const MAX_AGE_SECONDS = 24 * 60 * 60

const hmac = (key: string | Buffer, data: string) => createHmac('sha256', key).update(data).digest()

export function safeEqual(a: Buffer, b: Buffer) {
  return a.length === b.length && timingSafeEqual(a, b)
}

/**
 * Checks the signature Telegram puts on Mini App launch data.
 * https://core.telegram.org/bots/webapps#validating-data-received-via-the-mini-app
 */
export function verifyInitData(initData: string, botToken: string, now = Date.now()): TgUser | null {
  const params = new URLSearchParams(initData)
  const hash = params.get('hash')
  if (!hash || !/^[0-9a-f]{64}$/.test(hash)) return null
  params.delete('hash')

  const checkString = [...params].map(([k, v]) => `${k}=${v}`).sort().join('\n')
  const expected = hmac(hmac('WebAppData', botToken), checkString)
  if (!safeEqual(expected, Buffer.from(hash, 'hex'))) return null

  const authDate = Number(params.get('auth_date'))
  if (!authDate || now / 1000 - authDate > MAX_AGE_SECONDS) return null

  try {
    const u = JSON.parse(params.get('user') ?? '')
    if (typeof u.id !== 'number') return null
    const name = [u.first_name, u.last_name].filter(Boolean).join(' ').trim()
    return {
      tgId: u.id,
      name: name || u.username || 'Без имени',
      username: u.username ?? null,
      photo: typeof u.photo_url === 'string' && u.photo_url.startsWith('https://') ? u.photo_url : null,
    }
  } catch {
    return null
  }
}

/** Local development only: turns `dev alice` into a stable fake Telegram user. */
export function devUser(name: string): TgUser | null {
  if (!/^[a-z0-9_]{2,32}$/.test(name)) return null
  let id = 0
  for (const ch of name) id = (id * 31 + ch.charCodeAt(0)) % 1_000_000_007
  return { tgId: -id - 1, name: name[0].toUpperCase() + name.slice(1), username: name, photo: null }
}
