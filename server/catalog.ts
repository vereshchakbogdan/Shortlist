import { createHmac } from 'node:crypto'
import { KINDS, type Kind, type SearchHit, type SearchKind } from '../shared/types.ts'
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

async function getJson(url: string, headers: Record<string, string> = {}, timeout = 7000): Promise<any> {
  const request = () =>
    fetch(url, { headers: { accept: 'application/json', ...headers }, signal: AbortSignal.timeout(timeout) })
  // One more try after a dropped connection, but not after a timeout: the person is waiting.
  const res = await request().catch((e) => {
    if (e.name === 'TimeoutError') throw e
    return request()
  })
  if (!res.ok) throw new Error(`${new URL(url).host} responded ${res.status}`)
  return res.json()
}

/** `multi` looks for films and series at once. */
async function tmdb(type: 'movie' | 'tv' | 'multi', q: string, key: string): Promise<CatalogItem[]> {
  const url = new URL(`https://api.themoviedb.org/3/search/${type}`)
  url.search = new URLSearchParams({ query: q, language: 'ru-RU', include_adult: 'false' }).toString()
  // TMDB issues two credentials: a long v4 token (header) and a short v3 key (query).
  const headers: Record<string, string> = {}
  if (key.length > 40) headers.authorization = `Bearer ${key}`
  else url.searchParams.set('api_key', key)

  const data = await getJson(url.href, headers)
  const works = data.results.map((r: any) => ({ ...r, kind: type === 'multi' ? r.media_type : type }))
  // A search for both also returns people.
  return works.filter((r: any) => r.kind === 'movie' || r.kind === 'tv').map((r: any) => {
    const title = r.title ?? r.name
    const original = r.original_title ?? r.original_name
    return {
      ref: `tmdb:${r.kind}:${r.id}`,
      kind: r.kind,
      title,
      subtitle: join(year(r.release_date ?? r.first_air_date), original !== title && original),
      cover: r.poster_path ? `https://image.tmdb.org/t/p/w342${r.poster_path}` : null,
    }
  })
}

/** Runs the album and track searches together; one of them is enough if the other fails. */
async function albumsAndTracks(search: (type: 'album' | 'track') => Promise<CatalogItem[]>): Promise<CatalogItem[]> {
  const found = await Promise.allSettled([search('album'), search('track')])
  if (found[0].status === 'rejected' && found[1].status === 'rejected') throw found[0].reason
  const [albums, tracks] = found.map((f) => {
    if (f.status === 'rejected') return []
    // Reissues and compilations repeat the same work; the first hit is the most popular one.
    const seen = new Set<string>()
    return f.value.filter((i) => {
      const key = `${i.title}\n${i.subtitle}`.toLowerCase()
      return !seen.has(key) && seen.add(key)
    })
  })
  // Interleave so that neither albums nor tracks bury the other.
  const out: CatalogItem[] = []
  for (let i = 0; i < Math.max(albums.length, tracks.length); i++) {
    if (albums[i]) out.push(albums[i])
    if (tracks[i]) out.push(tracks[i])
  }
  return out
}

const MUSIC_LABEL = { album: 'альбом', track: 'трек' }
/** Short, so that the second music source still answers while the person is waiting. */
const MUSIC_TIMEOUT = 4000

/** Both services turn away some requests from shared hosting addresses and accept them a moment later. */
async function persist<T>(tries: number, request: () => Promise<T>): Promise<T> {
  for (let left = tries - 1; ; left--) {
    try {
      return await request()
    } catch (e: any) {
      if (!left || e.name === 'TimeoutError') throw e
      await new Promise((done) => setTimeout(done, 500))
    }
  }
}

const deezer = (q: string) =>
  albumsAndTracks(async (type) => {
    const url = `https://api.deezer.com/search/${type}?${new URLSearchParams({ q, limit: '20' })}`
    const found = await persist(2, async () => {
      const reply = await getJson(url, {}, MUSIC_TIMEOUT)
      // Deezer reports its own errors, the request quota included, with status 200.
      if (!reply.data) throw new Error(`api.deezer.com: ${reply.error?.message ?? 'unexpected reply'}`)
      return reply.data
    })
    return found.map((r: any) => ({
      ref: `deezer:${type}:${r.id}`,
      kind: 'music',
      title: r.title,
      subtitle: join(r.artist?.name, MUSIC_LABEL[type]),
      cover: (type === 'album' ? r : r.album)?.cover_medium ?? null,
    }))
  })

const itunes = (q: string) =>
  albumsAndTracks(async (type) => {
    const params = new URLSearchParams({ term: q, media: 'music', entity: type === 'album' ? 'album' : 'song', limit: '20' })
    const { results } = await persist(3, () => getJson(`https://itunes.apple.com/search?${params}`, {}, MUSIC_TIMEOUT))
    return results.map((r: any) => ({
      ref: `itunes:${type}:${type === 'album' ? r.collectionId : r.trackId}`,
      kind: 'music',
      title: (type === 'album' ? r.collectionName : r.trackName)?.replace(/ - Single$/, ''),
      subtitle: join(r.artistName, MUSIC_LABEL[type]),
      cover: r.artworkUrl100?.replace('100x100', '300x300') ?? null,
    }))
  })

/** Deezer first, iTunes when it fails or finds nothing. A failure puts Deezer second for a minute. */
function createMusicSearch(): Provider {
  let deezerDownUntil = 0
  const tryDeezer = (q: string) =>
    deezer(q).catch((e) => {
      deezerDownUntil = Date.now() + 60_000
      throw e
    })
  return async (q) => {
    const sources = Date.now() < deezerDownUntil ? [itunes, tryDeezer] : [tryDeezer, itunes]
    let failure: unknown
    let answered = false
    for (const source of sources) {
      try {
        const items = await source(q)
        if (items.length) return items
        answered = true
      } catch (e) {
        console.error('music source failed:', e)
        failure = e
      }
    }
    if (!answered) throw failure
    return []
  }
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
  const providers: Partial<Record<SearchKind, Provider>> = {
    ...(tmdbKey && {
      movie: (q: string) => tmdb('movie', q, tmdbKey),
      tv: (q: string) => tmdb('tv', q, tmdbKey),
      screen: (q: string) => tmdb('multi', q, tmdbKey),
    }),
    music: createMusicSearch(),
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

    async search(kind: SearchKind, query: string): Promise<SearchHit[]> {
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
