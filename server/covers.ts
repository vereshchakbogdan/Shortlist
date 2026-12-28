import { mkdirSync, readdirSync, statSync } from 'node:fs'
import { readFile, rename, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

const MAX_FILE = 500_000
const MAX_TOTAL = 100_000_000

export const openLibraryCover = (id: string | number) => `https://covers.openlibrary.org/b/id/${id}-M.jpg`

/**
 * Keeps book covers on disk. Open Library sends most of them through archive.org, which unpacks
 * them from zip files on every request, so a phone waits seconds for each.
 */
export function createCovers(dir: string) {
  mkdirSync(dir, { recursive: true })
  let total = readdirSync(dir).reduce((sum, name) => sum + statSync(join(dir, name)).size, 0)
  const loading = new Map<string, Promise<Buffer | null>>()

  async function load(id: string): Promise<Buffer | null> {
    const file = join(dir, `${id}.jpg`)
    const kept = await readFile(file).catch(() => null)
    if (kept) return kept
    try {
      const res = await fetch(openLibraryCover(id), { signal: AbortSignal.timeout(20_000) })
      if (!res.ok) throw new Error(`responded ${res.status}`)
      const image = Buffer.from(await res.arrayBuffer())
      // JPEG files start with these bytes; anything else is an error page.
      if (image.length > MAX_FILE || image.readUInt16BE(0) !== 0xffd8) throw new Error('not a cover')
      if (total + image.length <= MAX_TOTAL) {
        total += image.length
        // Renamed into place, so that a restart midway leaves no half of a picture.
        await writeFile(`${file}.tmp`, image)
        await rename(`${file}.tmp`, file)
      }
      return image
    } catch (e) {
      console.error(`cover ${id} failed:`, e)
      return null
    }
  }

  const get = (id: string) => {
    let job = loading.get(id)
    if (!job) loading.set(id, (job = load(id).finally(() => loading.delete(id))))
    return job
  }

  return {
    get,
    /** Fetches the covers among these addresses in advance, a few at a time. */
    async prefetch(urls: (string | null)[]) {
      const ids = urls.flatMap((url) => url?.match(/^https:\/\/covers\.openlibrary\.org\/b\/id\/(\d+)-M\.jpg$/)?.[1] ?? [])
      const next = async () => {
        for (let id = ids.shift(); id; id = ids.shift()) await get(id)
      }
      await Promise.all([next(), next(), next(), next()])
    },
  }
}

export type Covers = ReturnType<typeof createCovers>
