import type { ItemDetails } from '../shared/types.ts'
import { deezerGet, getJson, ITUNES_COUNTRY, persist, tmdbGet, year } from './sources.ts'

const MAX_TEXT = 4000
const CAST = 6

const NOTHING: ItemDetails = { text: '', facts: [], tracks: [] }

/** Leaves out the facts that are not known. */
const facts = (rows: Record<string, string | number | false | null | undefined>) =>
  Object.entries(rows).flatMap(([label, value]) => (value ? [{ label, value: String(value) }] : []))

const names = (people: any[] | undefined, limit = 3) => [...new Set((people ?? []).map((p) => p.name))].slice(0, limit).join(', ')

function duration(minutes: number) {
  const hours = Math.floor(minutes / 60)
  return [hours && `${hours} ч`, minutes % 60 && `${minutes % 60} мин`].filter(Boolean).join(' ')
}

async function film(type: string, id: string, key: string): Promise<ItemDetails> {
  const r = await tmdbGet(`${type}/${id}`, key, { append_to_response: 'credits' })
  // Not everything is translated; a description in English is better than none.
  const text = r.overview || (await tmdbGet(`${type}/${id}`, key, { language: 'en-US' })).overview || ''
  const cast = names(r.credits?.cast, CAST)
  if (type === 'tv') {
    const [from, to] = [year(r.first_air_date), r.in_production ? '' : year(r.last_air_date)]
    return {
      ...NOTHING,
      text,
      facts: facts({
        Жанр: names(r.genres),
        Создатели: names(r.created_by),
        'В ролях': cast,
        Годы: from && (to === from ? from : to ? `${from}–${to}` : `с ${from}`),
        Сезонов: r.number_of_seasons,
        Серий: r.number_of_episodes,
      }),
    }
  }
  return {
    ...NOTHING,
    text,
    facts: facts({
      Жанр: names(r.genres),
      Режиссёр: names(r.credits?.crew?.filter((p: any) => p.job === 'Director')),
      'В ролях': cast,
      Длительность: r.runtime > 0 && duration(r.runtime),
    }),
  }
}

async function deezer(type: string, id: string): Promise<ItemDetails> {
  const r = await deezerGet(`${type}/${id}`)
  if (type === 'track') {
    return { ...NOTHING, facts: facts({ Альбом: r.album?.title, Год: year(r.release_date), Длительность: clock(r.duration) }) }
  }
  return {
    ...NOTHING,
    facts: facts({ Жанр: names(r.genres?.data), Год: year(r.release_date), Лейбл: r.label, Длительность: duration(Math.round(r.duration / 60)) }),
    tracks: (r.tracks?.data ?? []).map((t: any) => ({ title: t.title, length: clock(t.duration) })),
  }
}

async function itunes(type: string, id: string): Promise<ItemDetails> {
  const params = new URLSearchParams({ id, ...(type === 'album' && { entity: 'song', limit: '200' }) })
  const lookup = (country: string) =>
    persist(3, () => getJson(`https://itunes.apple.com/lookup?${params}&country=${country}`)).then((reply) => reply.results)
  let results = await lookup(ITUNES_COUNTRY)
  // Not every store sells everything; popular albums come from the American one.
  if (!results.length) results = await lookup('us')
  const [r, ...songs] = results
  if (!r) return NOTHING
  return {
    ...NOTHING,
    facts: facts({
      Альбом: type === 'track' && r.collectionName,
      Жанр: r.primaryGenreName,
      Год: year(r.releaseDate),
      Длительность: type === 'track' && clock(r.trackTimeMillis / 1000),
    }),
    tracks: songs.map((t: any) => ({ title: t.trackName, length: clock(t.trackTimeMillis / 1000) })),
  }
}

const clock = (seconds: number) =>
  seconds > 0 ? `${Math.floor(Math.round(seconds) / 60)}:${String(Math.round(seconds) % 60).padStart(2, '0')}` : ''

/** Open Library descriptions are Markdown written by readers: links to editions and plot retellings follow the point. */
export function plainText(markdown: string) {
  return markdown
    .replace(/\r/g, '')
    .replace(/^\s*#+ .*\n/, '')
    .split(/\n\s*(?:[-*_]{3,}\s*(?:\n|$)|#+ |see also\b|contains:?\s*\n|\[\d+\]:)/i)[0]
    .replace(/\(?\[source\](?:\[\d+\]|\([^)]*\))\)?/gi, '')
    .replace(/\[([^\]]+)\](?:\([^)]*\)|\[\d+\])/g, '$1')
    .replace(/\*+|__/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

async function book(path: string): Promise<ItemDetails> {
  let r = await getJson(`https://openlibrary.org${path}.json`, {}, 15_000)
  // Merged duplicates point at the work that was kept.
  if (/^\/works\/OL\d+W$/.test(r.location ?? '')) r = await getJson(`https://openlibrary.org${r.location}.json`, {}, 15_000)
  return {
    ...NOTHING,
    text: plainText(r.description?.value ?? r.description ?? ''),
    facts: facts({ Оригинал: r.title }),
  }
}

/** What the catalogue a work came from tells about it. Hand-typed works have nothing to add. */
export async function fetchDetails(ref: string, tmdbKey?: string): Promise<ItemDetails> {
  const [source, type, id] = ref.split(':')
  let details = NOTHING
  if (source === 'tmdb' && tmdbKey) details = await film(type, id, tmdbKey)
  if (source === 'deezer') details = await deezer(type, id)
  if (source === 'itunes') details = await itunes(type, id)
  if (source === 'ol') details = await book(type)
  const { text } = details
  return { ...details, text: text.length > MAX_TEXT ? `${text.slice(0, MAX_TEXT).trimEnd()}…` : text }
}
