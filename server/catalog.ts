import { createHmac } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { KINDS, type ItemDetails, type SearchHit, type SearchKind } from '../shared/types.ts'
import { safeEqual } from './auth.ts'
import { fetchDetails } from './details.ts'
import { createSources, POPULAR, type CatalogItem } from './sources.ts'

export type { CatalogItem }

/** The most that one search can turn up. */
export const MAX_HITS = 300

interface CatalogOptions {
  tmdbKey?: string
  secret: string
  /** Where popular works outlive a restart. */
  popularFile?: string
  /** Called with every new set of popular works. */
  onPopular?: (items: CatalogItem[]) => void
  /** Where details are kept between visits. */
  details?: { load: (ref: string) => { at: number; details: ItemDetails } | null; save: (ref: string, details: ItemDetails) => void }
}

export function createCatalog(opts: CatalogOptions) {
  const { secret, popularFile, onPopular } = opts
  const sources = createSources(opts.tmdbKey)

  const cache = new Map<string, { at: number; items: CatalogItem[] }>()
  const CACHE_MS = 60 * 60 * 1000

  // The client gets a signed copy of every hit and returns it when adding, so nothing is
  // stored for searches that lead nowhere and nobody can forge shared titles or covers.
  const sign = (body: string) => createHmac('sha256', secret).update(body).digest()
  const seal = (item: CatalogItem) => {
    const body = Buffer.from(JSON.stringify(item)).toString('base64url')
    return `${body}.${sign(body).toString('base64url')}`
  }

  const toHit = (item: CatalogItem): SearchHit => {
    const { ref: _, ...rest } = item
    return { ...rest, token: seal(item) }
  }

  const POPULAR_MS = 12 * 60 * 60 * 1000
  const RETRY_MS = 60 * 1000
  const popular = new Map<SearchKind, { items: CatalogItem[]; staleAt: number; loading?: Promise<void> }>()
  if (popularFile) {
    try {
      const saved = JSON.parse(readFileSync(popularFile, 'utf8')) as Record<SearchKind, { items: CatalogItem[]; staleAt: number }>
      for (const [kind, entry] of Object.entries(saved)) popular.set(kind as SearchKind, entry)
    } catch {
      // The first start, or a damaged file: everything is fetched again.
    }
  }
  const savePopular = () => {
    if (!popularFile) return
    const entries = [...popular].map(([kind, { items, staleAt }]) => [kind, { items, staleAt }])
    writeFileSync(popularFile, JSON.stringify(Object.fromEntries(entries)))
  }

  /** Popular works of a kind. Old ones are served while new ones load, and kept if that fails. */
  async function loadPopular(kind: SearchKind): Promise<CatalogItem[]> {
    const source = sources[kind]
    if (!source) return []
    let entry = popular.get(kind)
    if (!entry) popular.set(kind, (entry = { items: [], staleAt: 0 }))
    const current = entry
    if (Date.now() >= current.staleAt && !current.loading) {
      current.loading = source
        .popular()
        .then((items) => {
          if (!items.length) throw new Error('nothing came back')
          current.items = items.filter((i) => i.title).slice(0, POPULAR)
          current.staleAt = Date.now() + POPULAR_MS
          savePopular()
          onPopular?.(current.items)
        })
        .catch((e) => {
          console.error(`popular ${kind} failed:`, e)
          current.staleAt = Date.now() + RETRY_MS
        })
        .finally(() => (current.loading = undefined))
    }
    if (!current.items.length) await current.loading
    return current.items
  }

  const DETAILS_MS = 30 * 24 * 60 * 60 * 1000
  const loadingDetails = new Map<string, Promise<ItemDetails>>()

  /** Old details are better than none when the catalogue does not answer. */
  async function loadDetails(ref: string): Promise<ItemDetails> {
    const kept = opts.details?.load(ref)
    if (kept && Date.now() - kept.at < DETAILS_MS) return kept.details
    try {
      const details = await fetchDetails(ref, opts.tmdbKey)
      opts.details?.save(ref, details)
      return details
    } catch (e) {
      if (!kept) throw e
      console.error(`details of ${ref} failed:`, e)
      return kept.details
    }
  }

  return {
    details(ref: string) {
      let job = loadingDetails.get(ref)
      if (!job) loadingDetails.set(ref, (job = loadDetails(ref).finally(() => loadingDetails.delete(ref))))
      return job
    },

    searchable: KINDS.filter((k) => sources[k]),

    popular: async (kind: SearchKind) => (await loadPopular(kind)).map((item) => ({ ref: item.ref, hit: toHit(item) })),

    /** Fetches the popular works in advance, so that the first visitor does not wait for them. */
    warm: () => void Promise.all((Object.keys(sources) as SearchKind[]).map(loadPopular)),

    async search(kind: SearchKind, query: string, limit: number): Promise<SearchHit[]> {
      const source = sources[kind]
      const q = query.trim().toLowerCase()
      if (!source || q.length < 2) return []

      const key = `${kind}:${q}`
      const cached = cache.get(key)
      if (cached && Date.now() - cached.at < CACHE_MS) return cached.items.slice(0, limit).map(toHit)

      const items = (await source.search(q)).filter((i) => i.title).slice(0, MAX_HITS)
      if (cache.size >= 300) cache.delete(cache.keys().next().value!)
      cache.set(key, { at: Date.now(), items })
      return items.slice(0, limit).map(toHit)
    },

    open(token: string): CatalogItem | null {
      const [body, mac] = token.split('.')
      if (!body || !mac || !safeEqual(sign(body), Buffer.from(mac, 'base64url'))) return null
      return JSON.parse(Buffer.from(body, 'base64url').toString())
    },
  }
}

export type Catalog = ReturnType<typeof createCatalog>
