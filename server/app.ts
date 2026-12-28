import { Hono, type Context } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { HTTPException } from 'hono/http-exception'
import { z } from 'zod'
import { FEED_SCOPES, KINDS, SORTS, VISIBILITIES, type Me, type PopularHit } from '../shared/types.ts'
import { devUser, verifyInitData } from './auth.ts'
import { MAX_HITS, type Catalog } from './catalog.ts'
import { openLibraryCover, type Covers } from './covers.ts'
import { MAX_LISTS, MAX_LIST_ITEMS, type Store } from './store.ts'

export interface AppOptions {
  store: Store
  catalog: Catalog
  covers?: Covers
  botToken?: string
  devAuth?: boolean
  appLink: () => string | null
}

type Env = { Variables: { userId: string } }

const fail = (status: 400 | 401 | 403 | 404 | 409 | 429 | 502, message: string): never => {
  throw new HTTPException(status, { message })
}

const text = (max: number) => z.string().trim().max(max)

const kindSchema = z.enum(KINDS)
const searchKindSchema = z.enum([...KINDS, 'screen'])
const listSchema = z.object({
  title: text(80).min(1),
  description: text(500),
  kind: kindSchema.nullable(),
  visibility: z.enum(VISIBILITIES),
  sort: z.enum(SORTS),
})
const refSchema = z.union([
  z.object({ id: z.string() }),
  z.object({ token: z.string().max(4000) }),
  z.object({ manual: z.object({ kind: kindSchema, title: text(200).min(1), subtitle: text(200) }) }),
])
const ratingSchema = z.object({ score: z.number().int().min(1).max(10), note: text(500), isPrivate: z.boolean().default(false) })
const orderSchema = z.object({ itemIds: z.array(z.string()).max(MAX_LIST_ITEMS) })
const commentSchema = z.object({ text: text(500).min(1) })
const bioSchema = z.object({ bio: text(160) })

async function body<T extends z.ZodType>(c: Context, schema: T): Promise<z.infer<T>> {
  const parsed = schema.safeParse(await c.req.json().catch(() => null))
  if (!parsed.success) return fail(400, 'Проверьте заполненные поля')
  return parsed.data
}

/** Allows `limit` calls per user per minute. */
function rateLimiter(limit: number) {
  let windowStart = 0
  const counts = new Map<string, number>()
  return (userId: string) => {
    if (Date.now() - windowStart > 60_000) {
      windowStart = Date.now()
      counts.clear()
    }
    const n = (counts.get(userId) ?? 0) + 1
    counts.set(userId, n)
    return n <= limit
  }
}

/** The `limit` of a growing list: 50 at first, `max` at most. */
const limitOf = (c: Context<Env>, max: number) => Math.min(max, Math.max(1, Math.trunc(Number(c.req.query('limit'))) || 50))

export function createApp({ store, catalog, covers, botToken, devAuth, appLink }: AppOptions) {
  const app = new Hono<Env>()
  const allowSearch = rateLimiter(60)
  const allowDetails = rateLimiter(60)
  const allowComments = rateLimiter(10)

  const authenticate = (header: string | undefined) => {
    const [scheme, value] = [header?.slice(0, 4), header?.slice(4) ?? '']
    if (scheme === 'tma ' && botToken) return verifyInitData(value, botToken)
    if (scheme === 'dev ' && devAuth) return devUser(value)
    return null
  }

  app.onError((err, c) => {
    if (err instanceof HTTPException) return c.json({ error: err.message }, err.status)
    console.error(err)
    return c.json({ error: 'Что-то сломалось на сервере. Попробуйте ещё раз' }, 500)
  })

  app.get('/api/health', (c) => c.json({ ok: true }))

  // Pictures are requested without the Telegram signature, so this lives outside /api.
  app.get('/covers/:file{[0-9]+\\.jpg}', async (c) => {
    const id = c.req.param('file').slice(0, -4)
    if (id.length > 9) return c.notFound()
    const image = await covers?.get(id)
    // The phone may still get through where the server did not.
    if (!image) return c.redirect(openLibraryCover(id))
    return c.body(new Uint8Array(image), 200, { 'content-type': 'image/jpeg', 'cache-control': 'public, max-age=31536000, immutable' })
  })

  app.use('/api/*', bodyLimit({ maxSize: 64 * 1024 }))
  app.use('/api/*', async (c, next) => {
    const tg = authenticate(c.req.header('authorization'))
    if (!tg) return fail(401, 'Сессия устарела. Закройте приложение и откройте его снова')
    c.set('userId', store.idByTg(tg.tgId) ?? store.signIn(tg).id)
    // The first request of every launch refreshes the name and photo from Telegram.
    if (c.req.path === '/api/me') store.signIn(tg)
    await next()
  })

  // ---- me & people

  app.get('/api/me', (c) => {
    const me: Me = { user: store.getUser(c.var.userId)!, appLink: appLink(), searchable: catalog.searchable }
    return c.json(me)
  })

  app.patch('/api/me', async (c) => {
    store.setBio(c.var.userId, (await body(c, bioSchema)).bio)
    return c.body(null, 204)
  })

  app.get('/api/feed', (c) => {
    const scope = z.enum(FEED_SCOPES).safeParse(c.req.query('scope') ?? 'all')
    if (!scope.success) return fail(400, 'Нет такой ленты')
    return c.json(store.feed(c.var.userId, limitOf(c, 500), scope.data))
  })

  app.get('/api/users', (c) => c.json(store.people(c.var.userId, (c.req.query('q') ?? '').slice(0, 64))))

  app.get('/api/users/:id', (c) =>
    c.json(store.profile(c.req.param('id'), c.var.userId) ?? fail(404, 'Профиль не найден')))

  app.get('/api/users/:id/top/:kind', (c) => {
    const kind = kindSchema.safeParse(c.req.param('kind'))
    if (!kind.success) return fail(404, 'Нет такого раздела')
    return c.json(store.topItems(c.req.param('id'), c.var.userId, kind.data, limitOf(c, 1000)))
  })

  app.get('/api/users/:id/wants', (c) => c.json(store.wants(c.req.param('id'), c.var.userId, limitOf(c, 1000))))

  app.put('/api/users/:id/follow', (c) => {
    const id = c.req.param('id')
    if (id === c.var.userId) return fail(400, 'На себя подписаться нельзя')
    if (!store.getUser(id)) return fail(404, 'Профиль не найден')
    store.follow(c.var.userId, id)
    return c.body(null, 204)
  })

  app.delete('/api/users/:id/follow', (c) => {
    store.unfollow(c.var.userId, c.req.param('id'))
    return c.body(null, 204)
  })

  // ---- catalogue & ratings

  app.get('/api/search', async (c) => {
    const kind = searchKindSchema.safeParse(c.req.query('kind'))
    if (!kind.success) return fail(400, 'Не выбрана категория')
    if (!allowSearch(c.var.userId)) return fail(429, 'Слишком много запросов. Подождите минуту')
    try {
      return c.json(await catalog.search(kind.data, (c.req.query('q') ?? '').slice(0, 100), limitOf(c, MAX_HITS)))
    } catch (e) {
      console.error('search failed:', e)
      return fail(502, 'Каталог не отвечает. Попробуйте позже или добавьте вручную')
    }
  })

  app.get('/api/popular', async (c) => {
    const kind = searchKindSchema.safeParse(c.req.query('kind'))
    if (!kind.success) return fail(400, 'Не выбрана категория')
    const popular = await catalog.popular(kind.data)
    const scores = store.scoresByRef(c.var.userId, popular.map((p) => p.ref))
    return c.json(popular.map(({ ref, hit }): PopularHit => ({ ...hit, myScore: scores.get(ref) ?? null })))
  })

  const resolveItem = (userId: string, ref: z.infer<typeof refSchema>) => {
    if ('id' in ref) return store.getItem(ref.id) ?? fail(404, 'Запись не найдена')
    if ('token' in ref) {
      const item = catalog.open(ref.token) ?? fail(400, 'Результат поиска устарел. Повторите поиск')
      return store.getItem(store.putItem(item))!
    }
    const { kind, title, subtitle } = ref.manual
    // Hand-typed entries are shared only within one user's own lists.
    const key = [title, subtitle].map((s) => s.toLowerCase()).join('\n')
    return store.getItem(store.putItem({ ref: `user:${userId}:${kind}:${key}`, kind, title, subtitle, cover: null }))!
  }

  /** Turns a search hit or a hand-typed entry into a stored item that can be scored and put into lists. */
  app.post('/api/items', async (c) => {
    const item = resolveItem(c.var.userId, await body(c, refSchema))
    return c.json(store.myItem(c.var.userId, item.id))
  })

  app.get('/api/items/:id', (c) => {
    const id = c.req.param('id')
    if (!store.getItem(id)) return fail(404, 'Запись не найдена')
    return c.json(store.itemPage(id, c.var.userId, limitOf(c, 1000)))
  })

  // Apart from the page itself, because the catalogue can take seconds.
  app.get('/api/items/:id/details', async (c) => {
    const ref = store.refOf(c.req.param('id')) ?? fail(404, 'Запись не найдена')
    if (!allowDetails(c.var.userId)) return fail(429, 'Слишком много запросов. Подождите минуту')
    try {
      return c.json(await catalog.details(ref))
    } catch (e) {
      console.error(`details of ${ref} failed:`, e)
      return fail(502, 'Каталог не отвечает. Попробуйте позже')
    }
  })

  app.put('/api/ratings/:itemId', async (c) => {
    const { score, note, isPrivate } = await body(c, ratingSchema)
    if (!store.getItem(c.req.param('itemId'))) return fail(404, 'Запись не найдена')
    store.rate(c.var.userId, c.req.param('itemId'), score, note, isPrivate)
    return c.body(null, 204)
  })

  app.delete('/api/ratings/:itemId', (c) => {
    store.unrate(c.var.userId, c.req.param('itemId'))
    return c.body(null, 204)
  })

  app.put('/api/wants/:itemId', (c) => {
    if (!store.getItem(c.req.param('itemId'))) return fail(404, 'Запись не найдена')
    store.want(c.var.userId, c.req.param('itemId'))
    return c.body(null, 204)
  })

  app.delete('/api/wants/:itemId', (c) => {
    store.unwant(c.var.userId, c.req.param('itemId'))
    return c.body(null, 204)
  })

  // ---- reviews & comments

  app.get('/api/reviews/:owner/:itemId', (c) =>
    c.json(store.review(c.req.param('owner'), c.req.param('itemId'), c.var.userId, limitOf(c, 1000)) ?? fail(404, 'Отзыв удалён или скрыт автором')))

  app.post('/api/reviews/:owner/:itemId/comments', async (c) => {
    const { owner, itemId } = c.req.param()
    const { text } = await body(c, commentSchema)
    if (!store.review(owner, itemId, c.var.userId, 1)) return fail(404, 'Отзыв удалён или скрыт автором')
    if (!allowComments(c.var.userId)) return fail(429, 'Слишком много комментариев. Подождите минуту')
    store.comment(owner, itemId, c.var.userId, text)
    return c.body(null, 204)
  })

  app.delete('/api/comments/:id', (c) => {
    if (!store.uncomment(c.req.param('id'), c.var.userId)) return fail(404, 'Комментарий не найден')
    return c.body(null, 204)
  })

  // ---- lists

  const ownList = (c: Context<Env>) => {
    const list = store.listMeta(c.req.param('id')!)
    if (!list || list.owner !== c.var.userId) return fail(404, 'Список не найден')
    return list
  }

  app.post('/api/lists', async (c) => {
    const input = await body(c, listSchema)
    if (store.countLists(c.var.userId) >= MAX_LISTS) return fail(409, `Можно создать не больше ${MAX_LISTS} списков`)
    return c.json({ id: store.createList(c.var.userId, input) }, 201)
  })

  app.get('/api/lists/:id', (c) =>
    c.json(store.list(c.req.param('id'), c.var.userId) ?? fail(404, 'Список удалён или скрыт автором')))

  app.patch('/api/lists/:id', async (c) => {
    const { id } = ownList(c)
    const input = await body(c, listSchema)
    if (input.kind && !store.listFitsKind(id, input.kind)) {
      return fail(409, 'В списке уже есть записи из других категорий')
    }
    store.updateList(id, input)
    return c.body(null, 204)
  })

  app.delete('/api/lists/:id', (c) => {
    store.deleteList(ownList(c).id)
    return c.body(null, 204)
  })

  app.post('/api/lists/:id/items', async (c) => {
    const list = ownList(c)
    const ref = await body(c, refSchema)
    if (list.count >= MAX_LIST_ITEMS) return fail(409, `В списке может быть не больше ${MAX_LIST_ITEMS} записей`)
    const item = resolveItem(c.var.userId, ref)
    if (list.kind && list.kind !== item.kind) return fail(409, 'Этот список для другой категории')
    const added = store.addToList(list.id, item.id)
    return c.json({ item, added }, added ? 201 : 200)
  })

  app.delete('/api/lists/:id/items/:itemId', (c) => {
    store.removeFromList(ownList(c).id, c.req.param('itemId'))
    return c.body(null, 204)
  })

  app.put('/api/lists/:id/order', async (c) => {
    const list = ownList(c)
    if (list.sort !== 'manual') return fail(409, 'Список сортируется по оценкам')
    store.reorder(list.id, (await body(c, orderSchema)).itemIds)
    return c.body(null, 204)
  })

  app.all('/api/*', () => fail(404, 'Нет такого адреса'))

  return app
}
