import { createHmac } from 'node:crypto'
import { KINDS, type Kind, type SearchHit } from '../shared/types.ts'
import { safeEqual } from './auth.ts'

/** A work from an external catalogue, before it is stored. `ref` is unique across sources. */
export interface CatalogItem {
  ref: string
  kind: Kind
  title: string
  subtitle: string
  cover: string | null
}

const join = (...parts: unknown[]) => parts.filter(Boolean).join(' · ')
const year = (date: unknown) => (typeof date === 'string' ? date.slice(0, 4) : '')

async function getJson(url: string, headers: Record<string, string> = {}): Promise<any> {
  const request = () =>
    fetch(url, { headers: { accept: 'application/json', ...headers }, signal: AbortSignal.timeout(7000) })
  // One more try after a dropped connection, but not after a timeout: the person is waiting.
  const res = await request().catch((e) => {
    if (e.name === 'TimeoutError') throw e
    return request()
  })
  if (!res.ok) throw new Error(`${new URL(url).host} responded ${res.status}`)
  return res.json()
}

async function tmdb(type: 'movie' | 'tv', q: string, key: string): Promise<CatalogItem[]> {
  const url = new URL(`https://api.themoviedb.org/3/search/${type}`)
  url.search = new URLSearchParams({ query: q, language: 'ru-RU', include_adult: 'false' }).toString()
  // TMDB issues two credentials: a long v4 token (header) and a short v3 key (query).
  const headers: Record<string, string> = {}
  if (key.length > 40) headers.authorization = `Bearer ${key}`
  else url.searchParams.set('api_key', key)

  const data = await getJson(url.href, headers)
  return data.results.map((r: any) => {
    const title = r.title ?? r.name
    const original = r.original_title ?? r.original_name
    return {
      ref: `tmdb:${type}:${r.id}`,
      kind: type,
      title,
      subtitle: join(year(r.release_date ?? r.first_air_date), original !== title && original),
      cover: r.poster_path ? `https://image.tmdb.org/t/p/w342${r.poster_path}` : null,
    }
  })
}

async function deezer(q: string): Promise<CatalogItem[]> {
  const search = async (type: 'album' | 'track') => {
    const data = await getJson(`https://api.deezer.com/search/${type}?${new URLSearchParams({ q, limit: '20' })}`)
    const seen = new Set<string>()
    const items: CatalogItem[] = data.data.map((r: any) => ({
      ref: `deezer:${type}:${r.id}`,
      kind: 'music',
      title: r.title,
      subtitle: join(r.artist.name, type === 'album' ? 'альбом' : 'трек'),
      cover: (type === 'album' ? r : r.album).cover_medium ?? null,
    }))
    // Reissues and compilations repeat the same work; the first hit is the most popular one.
    return items.filter((i) => {
      const key = `${i.title}\n${i.subtitle}`.toLowerCase()
      return !seen.has(key) && seen.add(key)
    })
  }
  const [albums, tracks] = await Promise.all([search('album'), search('track')])
  // Interleave so that neither albums nor tracks bury the other.
  const out: CatalogItem[] = []
  for (let i = 0; i < Math.max(albums.length, tracks.length); i++) {
    if (albums[i]) out.push(albums[i])
    if (tracks[i]) out.push(tracks[i])
  }
  return out
}

async function openLibrary(q: string): Promise<CatalogItem[]> {
  const params = new URLSearchParams({ q, limit: '20', lang: 'ru', fields: 'key,title,author_name,first_publish_year,cover_i' })
  const data = await getJson(`https://openlibrary.org/search.json?${params}`)
  return data.docs.map((r: any) => ({
    ref: `ol:${r.key}`,
    kind: 'book',
    title: r.title,
    subtitle: join(r.author_name?.[0], r.first_publish_year),
    cover: r.cover_i ? `https://covers.openlibrary.org/b/id/${r.cover_i}-M.jpg` : null,
  }))
}

async function steam(q: string): Promise<CatalogItem[]> {
  const params = new URLSearchParams({ term: q, l: 'russian', cc: 'US' })
  const data = await getJson(`https://store.steampowered.com/api/storesearch/?${params}`)
  return data.items.map((r: any) => ({
    ref: `steam:${r.id}`,
    kind: 'game',
    title: r.name,
    subtitle: 'Steam',
    cover: r.tiny_image ?? null,
  }))
}

type Provider = (q: string) => Promise<CatalogItem[]>

export function createCatalog(opts: { tmdbKey?: string; secret: string }) {
  const { tmdbKey, secret } = opts
  const providers: Partial<Record<Kind, Provider>> = {
    ...(tmdbKey && {
      movie: (q: string) => tmdb('movie', q, tmdbKey),
      tv: (q: string) => tmdb('tv', q, tmdbKey),
    }),
    music: deezer,
    book: openLibrary,
    game: steam,
  }

  const cache = new Map<string, { at: number; hits: SearchHit[] }>()
  const CACHE_MS = 60 * 60 * 1000

  // The client gets a signed copy of every hit and returns it when adding, so nothing is
  // stored for searches that lead nowhere and nobody can forge shared titles or covers.
  const sign = (body: string) => createHmac('sha256', secret).update(body).digest()
  const seal = (item: CatalogItem) => {
    const body = Buffer.from(JSON.stringify(item)).toString('base64url')
    return `${body}.${sign(body).toString('base64url')}`
  }

  return {
    searchable: KINDS.filter((k) => providers[k]),

    async search(kind: Kind, query: string): Promise<SearchHit[]> {
      const provider = providers[kind]
      const q = query.trim().toLowerCase()
      if (!provider || q.length < 2) return []

      const key = `${kind}:${q}`
      const cached = cache.get(key)
      if (cached && Date.now() - cached.at < CACHE_MS) return cached.hits

      const items = (await provider(q)).filter((i) => i.title).slice(0, 20)
      const hits = items.map(({ ref: _, ...rest }, i) => ({ ...rest, token: seal(items[i]) }))
      if (cache.size >= 1000) cache.delete(cache.keys().next().value!)
      cache.set(key, { at: Date.now(), hits })
      return hits
    },

    open(token: string): CatalogItem | null {
      const [body, mac] = token.split('.')
      if (!body || !mac || !safeEqual(sign(body), Buffer.from(mac, 'base64url'))) return null
      return JSON.parse(Buffer.from(body, 'base64url').toString())
    },
  }
}

export type Catalog = ReturnType<typeof createCatalog>
