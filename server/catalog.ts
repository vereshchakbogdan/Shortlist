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
  const res = await fetch(url, {
    headers: { accept: 'application/json', ...headers },
    signal: AbortSignal.timeout(7000),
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

async function itunes(q: string): Promise<CatalogItem[]> {
  const search = (entity: string, limit: number) =>
    getJson(`https://itunes.apple.com/search?${new URLSearchParams({ term: q, media: 'music', entity, limit: String(limit) })}`)
  const [albums, songs] = await Promise.all([search('album', 8), search('song', 16)])
  const cover = (r: any) => r.artworkUrl100?.replace('100x100', '400x400') ?? null

  const albumHits: CatalogItem[] = albums.results.map((r: any) => ({
    ref: `itunes:album:${r.collectionId}`,
    kind: 'music',
    title: r.collectionName,
    subtitle: join(r.artistName, 'альбом', year(r.releaseDate)),
    cover: cover(r),
  }))
  const songHits: CatalogItem[] = songs.results.map((r: any) => ({
    ref: `itunes:song:${r.trackId}`,
    kind: 'music',
    title: r.trackName,
    subtitle: join(r.artistName, 'трек', year(r.releaseDate)),
    cover: cover(r),
  }))
  // Interleave so that neither albums nor songs bury the other.
  const out: CatalogItem[] = []
  for (let i = 0; i < Math.max(albumHits.length, songHits.length); i++) {
    if (albumHits[i]) out.push(albumHits[i])
    if (songHits[i]) out.push(songHits[i])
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
    music: itunes,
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
