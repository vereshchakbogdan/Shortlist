import type { Kind, SearchKind } from '../shared/types.ts'
import { openLibraryCover } from './covers.ts'

/** A work from an external catalogue, before it is stored. `ref` is unique across sources. */
export interface CatalogItem {
  ref: string
  kind: Kind
  title: string
  subtitle: string
  cover: string | null
}

const join = (...parts: unknown[]) => parts.filter(Boolean).join(' · ')
export const year = (date: unknown) => (typeof date === 'string' ? date.slice(0, 4) : '')

export async function getJson(url: string, headers: Record<string, string> = {}, timeout = 7000): Promise<any> {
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

type TmdbType = 'movie' | 'tv' | 'multi'

export function tmdbGet(path: string, key: string, params: Record<string, string> = {}) {
  const url = new URL(`https://api.themoviedb.org/3/${path}`)
  url.search = new URLSearchParams({ language: 'ru-RU', ...params }).toString()
  // TMDB issues two credentials: a long v4 token (header) and a short v3 key (query).
  const headers: Record<string, string> = {}
  if (key.length > 40) headers.authorization = `Bearer ${key}`
  else url.searchParams.set('api_key', key)
  return getJson(url.href, headers)
}

/** `multi` covers films and series at once. */
async function tmdb(path: string, type: TmdbType, key: string, params?: Record<string, string>): Promise<CatalogItem[]> {
  const data = await tmdbGet(path, key, params)
  const works = data.results.map((r: any) => ({ ...r, kind: type === 'multi' ? r.media_type : type }))
  // Replies about both also hold people.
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

const TMDB_PAGES = [1, 2, 3]
const tmdbSearch = (type: TmdbType, key: string) => async (q: string) => {
  const page = (n: number) => tmdb(`search/${type}`, type, key, { query: q, include_adult: 'false', page: String(n) })
  // The first page is what people came for; the search still works without the others.
  const pages = await Promise.all(TMDB_PAGES.map((n) => (n === 1 ? page(n) : page(n).catch(() => []))))
  const seen = new Set<string>()
  return pages.flat().filter((i) => !seen.has(i.ref) && seen.add(i.ref))
}
const tmdbTrending = (type: TmdbType, key: string) => () => tmdb(`trending/${type === 'multi' ? 'all' : type}/week`, type, key)

type MusicType = keyof typeof MUSIC_LABEL
const MUSIC_LABEL = { album: 'альбом', single: 'сингл', track: 'трек' }

interface MusicWork {
  type: MusicType
  ref: string
  title: string
  artist: string
  cover: string | null
}

const musicItem = ({ type, ref, title, artist, cover }: MusicWork): CatalogItem =>
  ({ ref, kind: 'music', title, subtitle: join(artist, MUSIC_LABEL[type]), cover })

/** Runs the album and track searches together; one of them is enough if the other fails. */
async function albumsAndTracks(search: (type: 'album' | 'track') => Promise<MusicWork[]>): Promise<CatalogItem[]> {
  const found = await Promise.allSettled([search('track'), search('album')])
  if (found[0].status === 'rejected' && found[1].status === 'rejected') throw found[0].reason
  // Reissues and compilations repeat the same work, and most singles are a track once more.
  // The first hit is the most popular one, and tracks go first to win over their singles.
  const seen = new Set<string>()
  const [tracks, albums] = found.map((f) => (f.status === 'rejected' ? [] : f.value).filter((w) => {
    if (!w.title) return false
    const song = w.type === 'album' ? 'album' : 'song'
    const key = [song, w.artist, song === 'song' ? w.title.replace(/ [([](?:feat|ft)\..*$/i, '') : w.title].join('\n').toLowerCase()
    return !seen.has(key) && seen.add(key)
  }).map(musicItem))
  // Interleave so that neither albums nor tracks bury the other.
  const out: CatalogItem[] = []
  for (let i = 0; i < Math.max(albums.length, tracks.length); i++) {
    if (albums[i]) out.push(albums[i])
    if (tracks[i]) out.push(tracks[i])
  }
  return out
}

/** How many popular works to offer; fills whole rows of three. */
export const POPULAR = 18

/** Short, so that the second music source still answers while the person is waiting. */
const MUSIC_TIMEOUT = 4000

/** Both services turn away some requests from shared hosting addresses and accept them a moment later. */
export async function persist<T>(tries: number, request: () => Promise<T>): Promise<T> {
  for (let left = tries - 1; ; left--) {
    try {
      return await request()
    } catch (e: any) {
      if (!left || e.name === 'TimeoutError') throw e
      await new Promise((done) => setTimeout(done, 500))
    }
  }
}

export const deezerGet = (path: string, params: Record<string, string> = {}): Promise<any> =>
  persist(2, async () => {
    const reply = await getJson(`https://api.deezer.com/${path}?${new URLSearchParams(params)}`, {}, MUSIC_TIMEOUT)
    // Deezer reports its own errors, the request quota included, with status 200.
    if (reply.error) throw new Error(`api.deezer.com: ${reply.error.message}`)
    return reply
  })

const deezerList = async (path: string, params: Record<string, string>): Promise<any[]> => {
  const { data } = await deezerGet(path, params)
  if (!data) throw new Error('api.deezer.com: unexpected reply')
  return data
}

const deezerWork = (type: 'album' | 'track', r: any): MusicWork => ({
  type: r.record_type === 'single' ? 'single' : type,
  ref: `deezer:${type}:${r.id}`,
  title: r.title,
  artist: r.artist?.name,
  cover: (type === 'album' ? r : r.album)?.cover_medium ?? null,
})

/** The most Deezer gives at once. */
const DEEZER_PAGE = 100

const deezer = (q: string) =>
  albumsAndTracks(async (type) => {
    const page = (index: number) => deezerList(`search/${type}`, { q, limit: String(DEEZER_PAGE), index: String(index) })
    const pages = await Promise.all([page(0), type === 'track' ? page(DEEZER_PAGE).catch(() => []) : []])
    return pages.flat().map((r) => deezerWork(type, r))
  })

/** The best known album of each artist in the chart: the album chart itself is mostly this week's releases. */
async function deezerPopular(): Promise<CatalogItem[]> {
  const artists = await deezerList('chart/0/artists', { limit: String(POPULAR) })
  const albums = await Promise.all(
    artists.map(async (artist) => {
      const found = await deezerList('search/album', { q: artist.name, limit: '10' }).catch(() => [])
      const own = found.filter((a) => a.artist.id === artist.id)
      return own.find((a) => a.record_type === 'album') ?? own[0]
    }),
  )
  const items = albums.filter(Boolean).map((a) => musicItem(deezerWork('album', a)))
  if (!items.length) throw new Error('api.deezer.com: no popular albums')
  return items
}

async function itunesPopular(): Promise<CatalogItem[]> {
  const { feed } = await persist(3, () => getJson(`https://itunes.apple.com/us/rss/topalbums/limit=${POPULAR}/json`))
  return feed.entry.map((r: any) => ({
    ref: `itunes:album:${r.id.attributes['im:id']}`,
    kind: 'music',
    title: r['im:name'].label.replace(/ - Single$/, ''),
    subtitle: join(r['im:artist'].label, MUSIC_LABEL.album),
    cover: r['im:image'].at(-1)?.label.replace(/\d+x\d+bb/, '300x300bb') ?? null,
  }))
}

/** The store that spells Russian artists in Cyrillic. */
export const ITUNES_COUNTRY = 'ru'

const itunes = (q: string) =>
  albumsAndTracks(async (type) => {
    const params = new URLSearchParams({ term: q, media: 'music', entity: type === 'album' ? 'album' : 'song', limit: '200', country: ITUNES_COUNTRY })
    const { results } = await persist(3, () => getJson(`https://itunes.apple.com/search?${params}`, {}, MUSIC_TIMEOUT))
    return results.map((r: any): MusicWork => ({
      type: type === 'album' && / - Single$/.test(r.collectionName) ? 'single' : type,
      ref: `itunes:${type}:${type === 'album' ? r.collectionId : r.trackId}`,
      title: (type === 'album' ? r.collectionName : r.trackName)?.replace(/ - Single$/, ''),
      artist: r.artistName,
      cover: r.artworkUrl100?.replace('100x100', '300x300') ?? null,
    }))
  })

/** Deezer first, iTunes when it fails or finds nothing. A failure puts Deezer second for a minute. */
function createMusicSearch(): Search {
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
  const params = new URLSearchParams({ q, limit: '100', lang: 'ru', fields: 'key,title,author_name,first_publish_year,cover_i' })
  const data = await getJson(`https://openlibrary.org/search.json?${params}`)
  return data.docs.map((r: any) => ({
    ref: `ol:${r.key}`,
    kind: 'book',
    title: r.title,
    subtitle: join(r.author_name?.[0], r.first_publish_year),
    cover: r.cover_i ? openLibraryCover(r.cover_i) : null,
  }))
}

/** The most read books that have a Russian edition; those with a known Russian title come first. */
async function openLibraryPopular(): Promise<CatalogItem[]> {
  const params = new URLSearchParams({
    q: 'language:rus',
    sort: 'readinglog',
    limit: '50',
    lang: 'ru',
    fields: 'key,title,author_name,first_publish_year,cover_i,editions,editions.title,editions.cover_i',
  })
  // Slow, but nobody waits for it: the result is prepared in advance.
  const data = await getJson(`https://openlibrary.org/search.json?${params}`, {}, 30_000)
  const russianFirst: CatalogItem[] = []
  const rest: CatalogItem[] = []
  for (const r of data.docs) {
    const edition = r.editions?.docs?.[0]
    // Many editions are transliterated or mislabelled; only a Cyrillic title is surely Russian.
    const russian = /^[^a-z]*[а-яё][^a-z]*$/i.test(edition?.title ?? '') ? edition : null
    const cover = russian?.cover_i ?? r.cover_i
    ;(russian ? russianFirst : rest).push({
      ref: `ol:${r.key}`,
      kind: 'book',
      title: russian?.title ?? r.title,
      subtitle: join(r.author_name?.[0], r.first_publish_year),
      cover: cover ? openLibraryCover(cover) : null,
    })
  }
  return [...russianFirst, ...rest]
}

type Search = (q: string) => Promise<CatalogItem[]>

/** What can be searched, and what is popular there now. */
export const createSources = (tmdbKey?: string): Partial<Record<SearchKind, { search: Search; popular: () => Promise<CatalogItem[]> }>> => ({
  ...(tmdbKey && {
    movie: { search: tmdbSearch('movie', tmdbKey), popular: tmdbTrending('movie', tmdbKey) },
    tv: { search: tmdbSearch('tv', tmdbKey), popular: tmdbTrending('tv', tmdbKey) },
    screen: { search: tmdbSearch('multi', tmdbKey), popular: tmdbTrending('multi', tmdbKey) },
  }),
  music: { search: createMusicSearch(), popular: () => deezerPopular().catch(itunesPopular) },
  book: { search: openLibrary, popular: openLibraryPopular },
})
