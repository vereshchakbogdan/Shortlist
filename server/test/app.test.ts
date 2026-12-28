import assert from 'node:assert/strict'
import { createHmac } from 'node:crypto'
import { mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { afterEach, beforeEach, describe, test } from 'node:test'
import type { FeedEvent, ItemDetails, ItemPage, ListDetail, Me, MyItem, PopularHit, Profile, RankedItem, Review, SearchHit, UserCard } from '../../shared/types.ts'
import { createApp } from '../app.ts'
import { verifyInitData } from '../auth.ts'
import { createCatalog } from '../catalog.ts'
import { createCovers } from '../covers.ts'
import { createStore, type Store } from '../store.ts'

const TOKEN = '123:test'
const LIST = { title: 'Лучшее', description: '', kind: null, visibility: 'public', sort: 'score' }

function initData(user: object, authDate = Math.floor(Date.now() / 1000), token = TOKEN) {
  const params = new URLSearchParams({ auth_date: String(authDate), query_id: 'q', user: JSON.stringify(user) })
  const check = [...params].map(([k, v]) => `${k}=${v}`).sort().join('\n')
  const key = createHmac('sha256', 'WebAppData').update(token).digest()
  params.set('hash', createHmac('sha256', key).update(check).digest('hex'))
  return params.toString()
}

let store: Store
let app: ReturnType<typeof createApp>
const realFetch = globalThis.fetch

beforeEach(() => {
  store = createStore(':memory:')
  app = createApp({
    store,
    catalog: createCatalog({ tmdbKey: 'short', secret: 's' }),
    botToken: TOKEN,
    devAuth: true,
    appLink: () => null,
  })
})
afterEach(() => {
  store.close()
  globalThis.fetch = realFetch
})

async function api<T = any>(who: string, method: string, path: string, body?: unknown): Promise<{ status: number; data: T }> {
  const res = await app.request(`/api${path}`, {
    method,
    headers: { authorization: `dev ${who}`, 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  return { status: res.status, data: res.status === 204 ? null : await res.json() }
}

const idOf = async (who: string) => (await api<Me>(who, 'GET', '/me')).data.user.id
const newList = async (who: string, over = {}) => (await api(who, 'POST', '/lists', { ...LIST, ...over })).data.id as string
const manual = (title: string, kind = 'movie') => ({ manual: { kind, title, subtitle: '' } })
const add = async (who: string, list: string, title: string, kind = 'movie') =>
  (await api(who, 'POST', `/lists/${list}/items`, manual(title, kind))).data.item.id as string
const rate = (who: string, item: string, score: number, note = '') => api(who, 'PUT', `/ratings/${item}`, { score, note })
const titles = (items: RankedItem[]) => items.map((i) => i.title)

describe('sign-in', () => {
  const user = { id: 42, first_name: 'Аня', last_name: 'К', username: 'anya' }

  test('accepts correctly signed launch data', () => {
    assert.deepEqual(verifyInitData(initData(user), TOKEN), { tgId: 42, name: 'Аня К', username: 'anya', photo: null })
  })

  test('rejects tampering, a foreign bot and stale data', () => {
    assert.equal(verifyInitData(initData(user).replace('42', '43'), TOKEN), null)
    assert.equal(verifyInitData(initData(user, undefined, '999:other'), TOKEN), null)
    assert.equal(verifyInitData(initData(user, Math.floor(Date.now() / 1000) - 90_000), TOKEN), null)
    assert.equal(verifyInitData('', TOKEN), null)
  })

  test('keeps the same account when the Telegram name changes', async () => {
    const me = async (u: object) =>
      (await (await app.request('/api/me', { headers: { authorization: `tma ${initData(u)}` } })).json()) as Me
    const before = await me(user)
    const after = await me({ ...user, first_name: 'Анна' })
    assert.equal(after.user.id, before.user.id)
    assert.equal(after.user.name, 'Анна К')
  })

  test('refuses anonymous requests, and dev sign-in when it is off', async () => {
    assert.equal((await app.request('/api/me')).status, 401)
    const prod = createApp({ store, catalog: createCatalog({ secret: 's' }), botToken: TOKEN, appLink: () => null })
    assert.equal((await prod.request('/api/me', { headers: { authorization: 'dev alice' } })).status, 401)
  })
})

describe('lists', () => {
  test('rank by score, unrated last', async () => {
    const list = await newList('alice')
    const a = await add('alice', list, 'A')
    await add('alice', list, 'B')
    const c = await add('alice', list, 'C')
    await rate('alice', a, 7)
    await rate('alice', c, 9, 'шедевр')
    const { data } = await api<ListDetail>('alice', 'GET', `/lists/${list}`)
    assert.deepEqual(titles(data.items), ['C', 'A', 'B'])
    assert.equal(data.items[0].note, 'шедевр')
  })

  test('switching to manual keeps the visible order, then drag order sticks', async () => {
    const list = await newList('alice')
    const [a, b, c] = [await add('alice', list, 'A'), await add('alice', list, 'B'), await add('alice', list, 'C')]
    await rate('alice', c, 10)
    assert.equal((await api('alice', 'PUT', `/lists/${list}/order`, { itemIds: [a, b, c] })).status, 409)
    await api('alice', 'PATCH', `/lists/${list}`, { ...LIST, sort: 'manual' })
    const order = async () => titles((await api<ListDetail>('alice', 'GET', `/lists/${list}`)).data.items)
    assert.deepEqual(await order(), ['C', 'A', 'B'])
    await api('alice', 'PUT', `/lists/${list}/order`, { itemIds: [b, c, a] })
    assert.deepEqual(await order(), ['B', 'C', 'A'])
  })

  test('adding twice keeps one entry', async () => {
    const list = await newList('alice')
    assert.equal(await add('alice', list, 'Дюна'), await add('alice', list, 'дюна'))
    assert.equal((await api<ListDetail>('alice', 'GET', `/lists/${list}`)).data.items.length, 1)
  })

  test('a list for one category refuses the others', async () => {
    const list = await newList('alice', { kind: 'book' })
    assert.equal((await api('alice', 'POST', `/lists/${list}/items`, manual('X', 'movie'))).status, 409)
    const mixed = await newList('alice')
    await add('alice', mixed, 'X', 'movie')
    assert.equal((await api('alice', 'PATCH', `/lists/${mixed}`, { ...LIST, kind: 'book' })).status, 409)
  })

  test('only the owner can change a list', async () => {
    const list = await newList('alice')
    const item = await add('alice', list, 'A')
    for (const [method, path, body] of [
      ['PATCH', '', LIST],
      ['DELETE', '', undefined],
      ['POST', '/items', manual('B')],
      ['DELETE', `/items/${item}`, undefined],
      ['PUT', '/order', { itemIds: [] }],
    ] as const) {
      assert.equal((await api('bob', method, `/lists/${list}${path}`, body)).status, 404, `${method} ${path}`)
    }
    assert.equal((await api<ListDetail>('alice', 'GET', `/lists/${list}`)).data.items.length, 1)
  })

  test('visitors see the owner’s scores next to their own', async () => {
    const list = await newList('alice')
    const a = await add('alice', list, 'A')
    await rate('alice', a, 9)
    await rate('bob', a, 4)
    const { data } = await api<ListDetail>('bob', 'GET', `/lists/${list}`)
    assert.equal(data.mine, false)
    assert.equal(data.items[0].score, 9)
    assert.equal(data.items[0].myScore, 4)
  })
})

describe('privacy', () => {
  test('private lists are hidden, public ones are open', async () => {
    const [priv, open] = [await newList('alice', { visibility: 'private' }), await newList('alice')]
    assert.equal((await api('bob', 'GET', `/lists/${priv}`)).status, 404)
    assert.equal((await api('bob', 'GET', `/lists/${open}`)).status, 200)
    const id = await idOf('alice')
    assert.equal((await api<Profile>('bob', 'GET', `/users/${id}`)).data.lists.length, 1)
    assert.equal((await api<Profile>('alice', 'GET', `/users/${id}`)).data.lists.length, 2)
  })

  test('scores from a non-public list stay off the profile until the item is in a public one', async () => {
    const id = await idOf('alice')
    const secret = await newList('alice', { visibility: 'private' })
    const item = await add('alice', secret, 'Тайное')
    await rate('alice', item, 10)

    const seen = async (who: string) => {
      const { data } = await api<Profile>(who, 'GET', `/users/${id}`)
      const top = await api<RankedItem[]>(who, 'GET', `/users/${id}/top/movie`)
      return [data.stats.ratings, data.tops.length, top.data.length]
    }
    assert.deepEqual(await seen('bob'), [0, 0, 0])
    assert.deepEqual(await seen('alice'), [1, 1, 1])
    assert.equal((await api<UserCard[]>('bob', 'GET', '/users?q=alice')).data[0].ratings, 0)

    const open = await newList('alice')
    await api('alice', 'POST', `/lists/${open}/items`, { id: item })
    assert.deepEqual(await seen('bob'), [1, 1, 1])
  })

  test('a private rating is seen by its owner only, everywhere', async () => {
    const id = await idOf('alice')
    const list = await newList('alice')
    const item = await add('alice', list, 'Тайное')
    const set = (isPrivate: boolean) => api('alice', 'PUT', `/ratings/${item}`, { score: 3, note: 'стыдно', isPrivate })
    const seen = async (who: string) => {
      const profile = (await api<Profile>(who, 'GET', `/users/${id}`)).data
      const [entry] = (await api<ListDetail>(who, 'GET', `/lists/${list}`)).data.items
      const top = (await api<RankedItem[]>(who, 'GET', `/users/${id}/top/movie`)).data
      return [profile.stats.ratings, profile.tops.length, top.length, entry.score, entry.note]
    }
    const inFeed = async (who: string) => (await api<FeedEvent[]>(who, 'GET', '/feed')).data.some((e) => e.type === 'rating')

    await set(true)
    assert.deepEqual(await seen('bob'), [0, 0, 0, null, ''])
    assert.deepEqual(await seen('alice'), [1, 1, 1, 3, 'стыдно'])
    assert.equal((await api<UserCard[]>('bob', 'GET', '/users?q=alice')).data[0].ratings, 0)
    assert.deepEqual([await inFeed('bob'), await inFeed('alice')], [false, false])
    assert.equal((await api<MyItem>('alice', 'POST', '/items', { id: item })).data.myPrivate, true)
    assert.equal((await api<MyItem>('bob', 'POST', '/items', { id: item })).data.myPrivate, false)

    await set(false)
    assert.deepEqual(await seen('bob'), [1, 1, 1, 3, 'стыдно'])
    assert.equal(await inFeed('bob'), true)
  })

  test('a database from before private ratings opens with its ratings public', () => {
    const dir = mkdtempSync(join(tmpdir(), 'shortlist-'))
    try {
      const path = join(dir, 'old.db')
      const first = createStore(path)
      const { id } = first.signIn({ tgId: 1, name: 'А', username: null, photo: null })
      const item = first.putItem({ ref: 'x', kind: 'movie', title: 'Дюна', subtitle: '', cover: null })
      first.rate(id, item, 9, '')
      first.close()
      const raw = new DatabaseSync(path)
      raw.exec('ALTER TABLE ratings DROP COLUMN private')
      raw.close()

      const later = createStore(path)
      assert.equal(later.feed('someone', 10).length, 1)
      later.rate(id, item, 9, '', true)
      assert.equal(later.feed('someone', 10).length, 0)
      later.close()
    } finally {
      rmSync(dir, { recursive: true })
    }
  })
})

describe('people', () => {
  test('search by name in any case, follow and unfollow', async () => {
    store.signIn({ tgId: 7, name: 'Борис Ёлкин', username: 'boris', photo: null })
    const [found] = (await api<UserCard[]>('alice', 'GET', `/users?q=${encodeURIComponent('ЁЛК')}`)).data
    assert.equal(found.username, 'boris')
    assert.equal((await api<UserCard[]>('alice', 'GET', '/users?q=@BORIS')).data.length, 1)

    await api('alice', 'PUT', `/users/${found.id}/follow`)
    const profile = (await api<Profile>('alice', 'GET', `/users/${found.id}`)).data
    assert.equal(profile.following, true)
    assert.equal(profile.stats.followers, 1)
    assert.equal((await api<UserCard[]>('alice', 'GET', '/users')).data.length, 1)

    await api('alice', 'DELETE', `/users/${found.id}/follow`)
    assert.equal((await api<UserCard[]>('alice', 'GET', '/users')).data.length, 0)
    assert.equal((await api('alice', 'PUT', `/users/${await idOf('alice')}/follow`)).status, 400)
  })
})

describe('feed', () => {
  const feed = async (who: string) =>
    (await api<FeedEvent[]>(who, 'GET', '/feed')).data.map((e) => (e.type === 'rating' ? `${e.item.title} ${e.item.score}` : e.list.title))

  test('shows everyone the public ratings and lists of everyone', async () => {
    const [open, secret] = [await newList('alice', { title: 'Открытый' }), await newList('alice', { title: 'Тайный', visibility: 'private' })]
    await newList('alice', { title: 'Пустой' })
    await rate('alice', await add('alice', open, 'Дюна'), 9)
    await rate('alice', await add('alice', secret, 'Скрытое'), 10)
    for (const who of ['bob', 'alice']) assert.deepEqual((await feed(who)).sort(), ['Дюна 9', 'Открытый'])
  })

  test('puts the newest first and respects the limit', async () => {
    const items = []
    for (const title of ['Первый', 'Второй']) {
      items.push((await api('alice', 'POST', '/items', manual(title))).data.id)
      await rate('alice', items.at(-1), 7)
      await new Promise((r) => setTimeout(r, 3))
    }
    assert.deepEqual(await feed('bob'), ['Второй 7', 'Первый 7'])
    await rate('alice', items[0], 8)
    assert.deepEqual(await feed('bob'), ['Первый 8', 'Второй 7'])
    assert.equal((await api('bob', 'GET', '/feed?limit=1')).data.length, 1)
  })
})

describe('catalogue', () => {
  const reply = (routes: Record<string, unknown>) => {
    globalThis.fetch = (async (url: string) => {
      const hit = Object.entries(routes).find(([part]) => String(url).includes(part))
      return hit ? Response.json(hit[1]) : new Response('', { status: 503 })
    }) as typeof fetch
  }
  const search = (kind: string, q = 'дюна') => api<SearchHit[]>('alice', 'GET', `/search?kind=${kind}&q=${encodeURIComponent(q)}`)

  test('movies: hit goes into a list with its cover; the same film is shared between people', async () => {
    reply({
      '/search/movie': {
        results: [{ id: 1, title: 'Дюна', original_title: 'Dune', release_date: '2021-09-15', poster_path: '/p.jpg' }],
      },
    })
    const [hit] = (await search('movie')).data
    assert.equal(hit.subtitle, '2021 · Dune')
    const ids = []
    for (const who of ['alice', 'bob']) {
      const list = await newList(who)
      const { data } = await api(who, 'POST', `/lists/${list}/items`, { token: hit.token })
      assert.equal(data.item.cover, 'https://image.tmdb.org/t/p/w342/p.jpg')
      ids.push(data.item.id)
    }
    assert.equal(ids[0], ids[1])
  })

  test('films and series are found together, people are left out', async () => {
    reply({
      '/search/multi': {
        results: [
          { id: 1, media_type: 'movie', title: 'Фарго', original_title: 'Fargo', release_date: '1996-03-08' },
          { id: 1, media_type: 'tv', name: 'Фарго', original_name: 'Fargo', first_air_date: '2014-04-15' },
          { id: 2, media_type: 'person', name: 'Фарго' },
        ],
      },
      '/search/tv': { results: [{ id: 1, name: 'Фарго', original_name: 'Fargo', first_air_date: '2014-04-15' }] },
    })
    const { data } = await search('screen', 'фарго')
    assert.deepEqual(data.map((h) => [h.kind, h.subtitle]), [['movie', '1996 · Fargo'], ['tv', '2014 · Fargo']])
    const stored = async (token: string) => (await api('alice', 'POST', '/items', { token })).data.id
    assert.equal(await stored(data[1].token), await stored((await search('tv', 'фарго')).data[0].token))
    assert.notEqual(await stored(data[0].token), await stored(data[1].token))
  })

  test('music and books are parsed', async () => {
    reply({
      'deezer.com/search/album': { data: [{ id: 1, title: 'Kid A', artist: { name: 'Radiohead' }, cover_medium: 'https://x/a.jpg' }] },
      'deezer.com/search/track': {
        data: [1, 2].map((id) => ({ id, title: 'Idioteque', artist: { name: 'Radiohead' }, album: { cover_medium: 'https://x/t.jpg' } })),
      },
      'openlibrary.org': { docs: [{ key: '/works/1', title: 'Dune', author_name: ['Frank Herbert'], first_publish_year: 1965, cover_i: 5 }] },
    })
    const music = (await search('music')).data
    assert.deepEqual(music.map((m) => m.subtitle), ['Radiohead · альбом', 'Radiohead · трек'])
    assert.equal(music[1].cover, 'https://x/t.jpg')
    assert.equal((await search('book')).data[0].subtitle, 'Frank Herbert · 1965')
  })

  test('music falls back to iTunes when Deezer is over its quota or down', async (t) => {
    t.mock.method(console, 'error', () => {})
    const itunes = {
      'entity=album': { results: [{ collectionId: 1, collectionName: 'Kid A - Single', artistName: 'Radiohead', artworkUrl100: 'https://x/100x100bb.jpg' }] },
      'entity=song': { results: [{ trackId: 2, trackName: 'Idioteque', artistName: 'Radiohead' }] },
    }
    reply({ 'deezer.com': { error: { type: 'Exception', message: 'Quota limit exceeded', code: 4 } }, ...itunes })
    const { data } = await search('music')
    assert.deepEqual(data.map((m) => m.title), ['Kid A', 'Idioteque'])
    assert.equal(data[0].cover, 'https://x/300x300bb.jpg')
    reply(itunes)
    assert.equal((await search('music', 'other')).data.length, 2)
    reply({})
    assert.equal((await search('music', 'third')).status, 502)
  })

  test('music: one half of a source is enough, and nothing found is not an error', async (t) => {
    t.mock.method(console, 'error', () => {})
    reply({ 'deezer.com/search/track': { data: [{ id: 1, title: 'Idioteque', artist: { name: 'Radiohead' }, album: null }] } })
    assert.deepEqual((await search('music')).data.map((m) => m.title), ['Idioteque'])
    reply({ 'deezer.com': { data: [] } })
    const { status, data } = await search('music', 'nothing')
    assert.equal(status, 200)
    assert.deepEqual(data, [])
  })

  test('popular works carry the viewer\'s own score and can be scored', async () => {
    reply({ '/trending/all/week': { results: [
      { id: 1, media_type: 'movie', title: 'Дюна', release_date: '2021-09-15' },
      { id: 2, media_type: 'tv', name: 'Фарго', first_air_date: '2014-04-15' },
      { id: 3, media_type: 'person', name: 'Кто-то' },
    ] } })
    const popular = async (who: string) => (await api<PopularHit[]>(who, 'GET', '/popular?kind=screen')).data
    const [dune, fargo] = await popular('alice')
    assert.deepEqual([dune.title, dune.myScore, fargo.kind, fargo.myScore], ['Дюна', null, 'tv', null])
    const item = (await api('alice', 'POST', '/items', { token: dune.token })).data.id
    await rate('alice', item, 9)
    // The works come from memory now, the scores do not.
    reply({})
    assert.deepEqual((await popular('alice')).map((p) => p.myScore), [9, null])
    assert.deepEqual((await popular('bob')).map((p) => p.myScore), [null, null])
    assert.equal(JSON.stringify(await popular('bob')).includes('tmdb:'), false)
    assert.equal((await api('alice', 'GET', '/popular?kind=nope')).status, 400)
    assert.deepEqual((await api('alice', 'GET', '/popular?kind=other')).data, [])
  })

  test('popular music and books are parsed; a failing source gives an empty list', async (t) => {
    t.mock.method(console, 'error', () => {})
    const popular = async (kind: string) => (await api<PopularHit[]>('alice', 'GET', `/popular?kind=${kind}`)).data
    reply({
      'chart/0/artists': { data: [{ id: 7, name: 'Radiohead' }, { id: 8, name: 'Unknown' }] },
      'deezer.com/search/album': { data: [{ id: 1, title: 'Tribute', artist: { id: 9, name: 'X' } }, { id: 2, title: 'Kid A', artist: { id: 7, name: 'Radiohead' } }] },
      'openlibrary.org': { docs: [
        { key: '/works/1', title: 'Dune', editions: { docs: [{ title: 'Dyuna' }] } },
        { key: '/works/2', title: 'It', cover_i: 1, editions: { docs: [{ title: 'Оно', cover_i: 5 }] } },
      ] },
    })
    assert.deepEqual((await popular('music')).map((p) => p.title), ['Kid A'])
    assert.deepEqual((await popular('book')).map((p) => [p.title, p.cover]), [['Оно', 'https://covers.openlibrary.org/b/id/5-M.jpg'], ['Dune', null]])
    reply({})
    assert.deepEqual((await popular('movie')), [])
  })

  test('popular works outlive a restart and announce their covers once', async (t) => {
    t.mock.method(console, 'error', () => {})
    const dir = mkdtempSync(join(tmpdir(), 'shortlist-'))
    t.after(() => rmSync(dir, { recursive: true }))
    const announced: (string | null)[] = []
    const start = () =>
      createCatalog({ secret: 's', popularFile: join(dir, 'popular.json'), onPopular: (items) => void announced.push(...items.map((i) => i.cover)) })
    reply({ 'openlibrary.org': { docs: [{ key: '/works/1', title: 'Dune', cover_i: 5 }] } })
    await start().popular('book')
    reply({})
    assert.deepEqual((await start().popular('book')).map((p) => p.hit.title), ['Dune'])
    assert.deepEqual(announced, ['https://covers.openlibrary.org/b/id/5-M.jpg'])
  })

  test('book covers are fetched once and kept on disk; failures send the phone to the source', async (t) => {
    t.mock.method(console, 'error', () => {})
    const dir = mkdtempSync(join(tmpdir(), 'shortlist-'))
    t.after(() => rmSync(dir, { recursive: true }))
    let requests = 0
    globalThis.fetch = (async (url: string) => {
      requests++
      return String(url).includes('/5-M.jpg') ? new Response(new Uint8Array([0xff, 0xd8, 1, 2])) : new Response('<html>sorry</html>')
    }) as typeof fetch
    const appWith = () => createApp({ store, catalog: createCatalog({ secret: 's' }), covers: createCovers(dir), devAuth: true, appLink: () => null })
    const covers = createCovers(dir)
    await covers.prefetch(['https://covers.openlibrary.org/b/id/5-M.jpg', 'https://elsewhere/6-M.jpg', null])
    assert.equal(requests, 1)
    const res = await appWith().request('/covers/5.jpg')
    assert.deepEqual([res.status, res.headers.get('content-type'), (await res.arrayBuffer()).byteLength, requests], [200, 'image/jpeg', 4, 1])
    const missing = await appWith().request('/covers/7.jpg')
    assert.deepEqual([missing.status, missing.headers.get('location')], [302, 'https://covers.openlibrary.org/b/id/7-M.jpg'])
    for (const path of ['/covers/..%2Fshortlist.db', '/covers/abc.jpg', '/covers/1234567890.jpg']) assert.equal((await appWith().request(path)).status, 404)
    assert.deepEqual(readdirSync(dir), ['5.jpg'])
  })

  test('plans: saved once, seen in the profile, gone after scoring', async () => {
    const { id } = (await api<MyItem>('anya', 'POST', '/items', manual('Дюна'))).data
    const other = (await api<MyItem>('anya', 'POST', '/items', manual('Начало'))).data.id
    for (const item of [id, id, other]) assert.equal((await api('anya', 'PUT', `/wants/${item}`)).status, 204)
    assert.equal((await api<ItemPage>('anya', 'GET', `/items/${id}`)).data.item.myWant, true)
    assert.equal((await api<ItemPage>('boris', 'GET', `/items/${id}`)).data.item.myWant, false)
    const wants = async () => (await api<Profile>('boris', 'GET', `/users/${await idOf('anya')}`)).data.wants
    assert.equal((await wants()).total, 2)
    await rate('anya', id, 8)
    assert.deepEqual((await wants()).items.map((i) => i.title), ['Начало'])
    await api('anya', 'PUT', `/wants/${id}`)
    assert.equal((await wants()).total, 1)
    await api('anya', 'DELETE', `/wants/${other}`)
    assert.equal((await api<MyItem[]>('boris', 'GET', `/users/${await idOf('anya')}/wants`)).data.length, 0)
    assert.equal((await api('anya', 'PUT', '/wants/nope')).status, 404)
  })

  test('comments: under visible reviews only, removed by their author or the owner of the review', async () => {
    const { id } = (await api<MyItem>('anya', 'POST', '/items', manual('Дюна'))).data
    await rate('anya', id, 8, 'песок')
    const path = `/reviews/${await idOf('anya')}/${id}`
    const say = (who: string, text: string) => api(who, 'POST', `${path}/comments`, { text })
    const talk = async (who: string) => (await api<Review>(who, 'GET', path)).data
    for (const [who, text] of [['boris', 'раз'], ['vera', 'два'], ['anya', 'три']]) assert.equal((await say(who, text)).status, 204)
    assert.equal((await say('boris', '  ')).status, 400)
    assert.deepEqual((await talk('boris')).comments.map((c) => [c.text, c.canDelete]), [['три', false], ['два', false], ['раз', true]])
    assert.ok((await talk('anya')).comments.every((c) => c.canDelete))
    const event = (await api<FeedEvent[]>('gena', 'GET', '/feed')).data[0]
    assert.equal(event.type === 'rating' && event.comments, 3)
    assert.equal((await api<ItemPage>('anya', 'GET', `/items/${id}`)).data.myComments, 3)
    assert.equal((await api<ItemPage>('vera', 'GET', `/items/${id}`)).data.ratings[0].comments, 3)

    const [three, two, one] = (await talk('anya')).comments
    assert.equal((await api('boris', 'DELETE', `/comments/${two.id}`)).status, 404)
    assert.equal((await api('boris', 'DELETE', `/comments/${one.id}`)).status, 204)
    assert.equal((await api('anya', 'DELETE', `/comments/${two.id}`)).status, 204)
    assert.deepEqual((await talk('vera')).comments.map((c) => c.id), [three.id])

    // Editing keeps the talk, hiding the rating hides it, and removing the rating removes it.
    await rate('anya', id, 9, 'много песка')
    assert.equal((await talk('vera')).count, 1)
    await api('anya', 'PUT', `/ratings/${id}`, { score: 9, note: '', isPrivate: true })
    assert.equal((await api('vera', 'GET', path)).status, 404)
    assert.equal((await say('vera', 'ау')).status, 404)
    await api('anya', 'DELETE', `/ratings/${id}`)
    await rate('anya', id, 9)
    assert.equal((await talk('vera')).count, 0)
  })

  test('the feed can be limited to people one follows', async () => {
    const { id } = (await api<MyItem>('anya', 'POST', '/items', manual('Дюна'))).data
    for (const who of ['anya', 'boris', 'vera']) await rate(who, id, 7)
    const list = await newList('vera')
    await api('vera', 'POST', `/lists/${list}/items`, { id })
    const feed = async () => (await api<FeedEvent[]>('anya', 'GET', '/feed?scope=following')).data.map((e) => `${e.user.name} ${e.type}`).sort()
    assert.deepEqual(await feed(), [])
    await api('anya', 'PUT', `/users/${await idOf('vera')}/follow`)
    assert.deepEqual(await feed(), ['Vera list', 'Vera rating'])
    assert.equal((await api('anya', 'GET', '/feed?scope=nope')).status, 400)
  })

  test('a page tells about the work and hides private ratings', async () => {
    reply({ 'openlibrary.org/search': { docs: [{ key: '/works/OL1W', title: 'Дюна', cover_i: 5 }] } })
    const [hit] = (await api<SearchHit[]>('anya', 'GET', '/search?kind=book&q=дюна')).data
    const { id } = (await api<MyItem>('anya', 'POST', '/items', { token: hit.token })).data
    for (const [who, score] of [['anya', 9], ['boris', 6], ['vera', 8]] as const) await rate(who, id, score, `от ${who}`)
    await api('gena', 'PUT', `/ratings/${id}`, { score: 1, note: 'секрет', isPrivate: true })
    const hidden = await newList('dina', { visibility: 'private' })
    await api('dina', 'POST', `/lists/${hidden}/items`, { id })
    await rate('dina', id, 2, 'тоже секрет')
    await api('anya', 'PUT', `/users/${await idOf('boris')}/follow`)

    const { data } = await api<ItemPage>('anya', 'GET', `/items/${id}`)
    assert.deepEqual([data.item.title, data.item.myScore, data.count], ['Дюна', 9, 3])
    assert.equal(data.average!.toFixed(2), '7.67')
    // The one she follows is first although others are newer; her own is not repeated.
    assert.deepEqual(data.ratings.map((r) => r.note), ['от boris', 'от vera'])
    const own = (await api<ItemPage>('gena', 'GET', `/items/${id}`)).data
    assert.deepEqual([own.item.myScore, own.item.myPrivate, own.count], [1, true, 3])
    assert.equal((await api('anya', 'GET', '/items/nope')).status, 404)
    assert.equal((await api('anya', 'GET', '/items/nope/details')).status, 404)
  })

  test('details come from the catalogue of the work and hand-typed works have none', async (t) => {
    t.mock.method(console, 'error', () => {})
    reply({
      'openlibrary.org/search': { docs: [{ key: '/works/OL1W', title: 'Дюна' }] },
      'openlibrary.org/works/OL1W.json': { title: 'Dune', description: { value: '# О книге\r\n**Пески** и [черви](https://x). ([source][1])\r\n\r\n---\r\nSee also' } },
      '/search/multi': { results: [{ id: 7, media_type: 'movie', title: 'Начало' }, { id: 8, media_type: 'tv', name: 'Медведь' }] },
      '/movie/7': { overview: 'Сны', runtime: 148, genres: [{ name: 'фантастика' }], credits: { cast: [{ name: 'А' }, { name: 'Б' }], crew: [{ job: 'Director', name: 'Нолан' }, { job: 'Writer', name: 'В' }] } },
      '/tv/8': { overview: 'Кухня', first_air_date: '2022-06-23', in_production: true, number_of_seasons: 4 },
    })
    const details = async (ref: object) => {
      const { id } = (await api<MyItem>('anya', 'POST', '/items', ref)).data
      return (await api<ItemDetails>('anya', 'GET', `/items/${id}/details`))
    }
    const facts = (d: ItemDetails) => Object.fromEntries(d.facts.map((f) => [f.label, f.value]))
    const [book] = (await api<SearchHit[]>('anya', 'GET', '/search?kind=book&q=дюна')).data
    const [film, show] = (await api<SearchHit[]>('anya', 'GET', '/search?kind=screen&q=кино')).data
    const { data: ofBook } = await details({ token: book.token })
    assert.deepEqual([ofBook.text, facts(ofBook)], ['Пески и черви.', { Оригинал: 'Dune' }])
    const { data: ofFilm } = await details({ token: film.token })
    assert.deepEqual([ofFilm.text, facts(ofFilm)], ['Сны', { Жанр: 'фантастика', Режиссёр: 'Нолан', 'В ролях': 'А, Б', Длительность: '2 ч 28 мин' }])
    assert.deepEqual(facts((await details({ token: show.token })).data), { Годы: 'с 2022', Сезонов: '4' })
    assert.deepEqual((await details(manual('Своё'))).data, { text: '', facts: [], tracks: [] })
    reply({})
    assert.equal((await details({ token: film.token })).status, 502)
  })

  test('details are kept, and old ones outlive a catalogue that does not answer', async (t) => {
    t.mock.method(console, 'error', () => {})
    let at = Date.now()
    const kept = new Map<string, ItemDetails>()
    const load = (ref: string) => (kept.has(ref) ? { at, details: kept.get(ref)! } : null)
    const catalog = createCatalog({ secret: 's', details: { load, save: (ref, d) => void kept.set(ref, d) } })
    reply({ '/works/OL1W.json': { title: 'Dune', description: 'Раз' } })
    assert.equal((await catalog.details('ol:/works/OL1W')).text, 'Раз')
    reply({ '/works/OL1W.json': { title: 'Dune', description: 'Два' } })
    assert.equal((await catalog.details('ol:/works/OL1W')).text, 'Раз')
    at = 0
    reply({})
    assert.equal((await catalog.details('ol:/works/OL1W')).text, 'Раз')
    reply({ '/works/OL1W.json': { title: 'Dune', description: 'Два' } })
    assert.equal((await catalog.details('ol:/works/OL1W')).text, 'Два')
    store.saveDetails('x', kept.get('ol:/works/OL1W')!)
    assert.equal(store.details('x')!.details.text, 'Два')
  })

  test('a long discography arrives in portions, without singles that repeat a track', async () => {
    const artist = { name: 'Баста' }
    const track = (id: number) => ({ id, title: `Трек ${id}`, artist, album: null })
    reply({
      'search/album': { data: [
        { id: 1, title: 'Баста 3', artist, record_type: 'album' },
        { id: 2, title: 'Трек 5 (feat. Гуф)', artist, record_type: 'single' },
        { id: 3, title: 'Редкое', artist, record_type: 'single' },
      ] },
      'index=0': { data: Array.from({ length: 100 }, (_, i) => track(i)) },
      'index=100': { data: Array.from({ length: 80 }, (_, i) => track(i + 100)) },
    })
    const get = async (limit: number) => (await api<SearchHit[]>('alice', 'GET', `/search?kind=music&q=баста&limit=${limit}`)).data
    const first = await get(30)
    assert.deepEqual(first.slice(0, 4).map((h) => `${h.title}, ${h.subtitle}`), ['Баста 3, Баста · альбом', 'Трек 0, Баста · трек', 'Редкое, Баста · сингл', 'Трек 1, Баста · трек'])
    assert.equal(first.length, 30)
    const all = await get(300)
    assert.equal(all.length, 182)
    assert.deepEqual(all.slice(0, 30).map((h) => h.token), first.map((h) => h.token))
  })

  test('films past the first page are found, and its failure alone fails the search', async (t) => {
    t.mock.method(console, 'error', () => {})
    const film = (id: number) => ({ id, title: `Дюна ${id}`, media_type: 'movie' })
    reply({ 'page=1': { results: [film(1), film(2)] }, 'page=2': { results: [film(2), film(3)] } })
    assert.deepEqual((await search('screen')).data.map((h) => h.title), ['Дюна 1', 'Дюна 2', 'Дюна 3'])
    reply({ 'page=2': { results: [film(3)] } })
    assert.equal((await search('screen', 'другое')).status, 502)
  })

  test('games are no longer searched, but those already scored stay in the top', async () => {
    const list = await newList('alice')
    await rate('alice', await add('alice', list, 'Portal', 'game'), 9)
    assert.equal((await api<Me>('alice', 'GET', '/me')).data.searchable.includes('game'), false)
    assert.deepEqual((await search('game')).data, [])
    assert.deepEqual(titles((await api('alice', 'GET', `/users/${await idOf('alice')}/top/game`)).data), ['Portal'])
  })

  test('a forged hit is refused', async () => {
    reply({ 'openlibrary.org': { docs: [{ key: '/works/1', title: 'Dune' }] } })
    const [hit] = (await search('book')).data
    const fake = Buffer.from(JSON.stringify({ ref: 'ol:/works/1', kind: 'book', title: 'Взлом', subtitle: '', cover: null })).toString('base64url')
    const list = await newList('alice')
    const token = `${fake}.${hit.token.split('.')[1]}`
    assert.equal((await api('alice', 'POST', `/lists/${list}/items`, { token })).status, 400)
  })

  test('a failing catalogue gives a readable error', async (t) => {
    t.mock.method(console, 'error', () => {})
    reply({})
    assert.equal((await search('book')).status, 502)
  })
})
