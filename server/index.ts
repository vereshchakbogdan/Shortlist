import { createHash, randomBytes } from 'node:crypto'
import { existsSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { serve } from '@hono/node-server'
import { serveStatic } from '@hono/node-server/serve-static'
import { createApp } from './app.ts'
import { startBot } from './bot.ts'
import { createCatalog } from './catalog.ts'
import { createCovers } from './covers.ts'
import { createStore } from './store.ts'

if (existsSync('.env')) process.loadEnvFile('.env')

const { BOT_TOKEN, APP_NAME, TMDB_KEY, NODE_ENV } = process.env
// Railway tells the app its domain and where its disk is, so neither has to be typed in there.
const { RAILWAY_PUBLIC_DOMAIN, RAILWAY_VOLUME_MOUNT_PATH, RAILWAY_ENVIRONMENT_NAME } = process.env
const publicUrl = process.env.PUBLIC_URL || (RAILWAY_PUBLIC_DOMAIN && `https://${RAILWAY_PUBLIC_DOMAIN}`)
const devAuth = process.env.DEV_AUTH === '1'
const port = Number(process.env.PORT) || 3000
const dataDir = RAILWAY_VOLUME_MOUNT_PATH || process.env.DATA_DIR || 'data'

if (devAuth && NODE_ENV === 'production') throw new Error('DEV_AUTH lets anyone sign in as anyone; do not use it in production')
if (!BOT_TOKEN && !devAuth) throw new Error('Set BOT_TOKEN (from @BotFather), or DEV_AUTH=1 for local development')
if (!TMDB_KEY) console.warn('TMDB_KEY is not set: movies and TV shows can only be added by hand')
if (!publicUrl && !devAuth) console.warn('PUBLIC_URL is not set: the bot has no button to open the app')
if (RAILWAY_ENVIRONMENT_NAME && !RAILWAY_VOLUME_MOUNT_PATH) console.warn('No volume is attached: all data will be lost on the next deploy')

mkdirSync(dataDir, { recursive: true })
const store = createStore(join(dataDir, 'shortlist.db'))
// Derived from the bot token so that it survives restarts without another setting to manage.
const secret = BOT_TOKEN ? createHash('sha256').update(`catalog:${BOT_TOKEN}`).digest('hex') : randomBytes(32).toString('hex')
const covers = createCovers(join(dataDir, 'covers'))
const catalog = createCatalog({
  tmdbKey: TMDB_KEY,
  secret,
  popularFile: join(dataDir, 'popular.json'),
  details: { load: store.details, save: store.saveDetails },
  onPopular: (items) => void covers.prefetch(items.map((i) => i.cover)),
})
catalog.warm()
const bot = BOT_TOKEN ? startBot(BOT_TOKEN, publicUrl) : null

const appLink = () => {
  const username = bot?.username()
  return username ? `https://t.me/${username}${APP_NAME ? `/${APP_NAME}` : ''}` : null
}

const app = createApp({ store, catalog, covers, botToken: BOT_TOKEN, devAuth, appLink })
app.use('/assets/*', async (c, next) => {
  await next()
  if (c.res.ok) c.res.headers.set('cache-control', 'public, max-age=31536000, immutable')
})
app.use('*', serveStatic({ root: './dist' }))

const server = serve({ fetch: app.fetch, port }, () => console.log(`Listening on http://localhost:${port}`))

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    server.close()
    store.close()
    process.exit(0)
  })
}
