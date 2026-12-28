import { randomBytes } from 'node:crypto'
import { DatabaseSync, type SQLInputValue } from 'node:sqlite'
import type {
  Comment, FeedEvent, FeedScope, Item, ItemDetails, ItemPage, ItemRating, Kind, ListDetail, ListSummary, MyItem, Profile, RankedItem, Review, Sort, Top, User, UserCard, Visibility,
} from '../shared/types.ts'
import { KINDS } from '../shared/types.ts'
import type { TgUser } from './auth.ts'
import type { CatalogItem } from './catalog.ts'

const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  tg_id INTEGER NOT NULL UNIQUE,
  name TEXT NOT NULL,
  username TEXT,
  photo TEXT,
  bio TEXT NOT NULL DEFAULT '',
  search TEXT NOT NULL
) STRICT;

CREATE TABLE IF NOT EXISTS items (
  id TEXT PRIMARY KEY,
  ref TEXT NOT NULL UNIQUE,
  kind TEXT NOT NULL,
  title TEXT NOT NULL,
  subtitle TEXT NOT NULL,
  cover TEXT
) STRICT;

CREATE TABLE IF NOT EXISTS details (
  ref TEXT PRIMARY KEY,
  body TEXT NOT NULL,
  updated_at INTEGER NOT NULL
) STRICT;

CREATE TABLE IF NOT EXISTS ratings (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  item_id TEXT NOT NULL REFERENCES items(id),
  score INTEGER NOT NULL CHECK (score BETWEEN 1 AND 10),
  note TEXT NOT NULL DEFAULT '',
  updated_at INTEGER NOT NULL,
  private INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, item_id)
) STRICT;
CREATE INDEX IF NOT EXISTS ratings_by_time ON ratings(updated_at);
CREATE INDEX IF NOT EXISTS ratings_by_item ON ratings(item_id);

CREATE TABLE IF NOT EXISTS comments (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  item_id TEXT NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  text TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  FOREIGN KEY (owner_id, item_id) REFERENCES ratings(user_id, item_id) ON DELETE CASCADE
) STRICT;
CREATE INDEX IF NOT EXISTS comments_by_rating ON comments(owner_id, item_id, created_at);
CREATE INDEX IF NOT EXISTS comments_by_user ON comments(user_id);

CREATE TABLE IF NOT EXISTS wants (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  item_id TEXT NOT NULL REFERENCES items(id),
  created_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, item_id)
) STRICT;

CREATE TABLE IF NOT EXISTS lists (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  kind TEXT,
  visibility TEXT NOT NULL,
  sort TEXT NOT NULL,
  updated_at INTEGER NOT NULL
) STRICT;
CREATE INDEX IF NOT EXISTS lists_by_user ON lists(user_id, updated_at);
CREATE INDEX IF NOT EXISTS lists_by_time ON lists(updated_at);

CREATE TABLE IF NOT EXISTS list_items (
  list_id TEXT NOT NULL REFERENCES lists(id) ON DELETE CASCADE,
  item_id TEXT NOT NULL REFERENCES items(id),
  position INTEGER NOT NULL,
  PRIMARY KEY (list_id, item_id)
) STRICT;
CREATE INDEX IF NOT EXISTS list_items_by_item ON list_items(item_id);

CREATE TABLE IF NOT EXISTS follows (
  follower_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  followee_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (follower_id, followee_id)
) STRICT;
CREATE INDEX IF NOT EXISTS follows_by_followee ON follows(followee_id);
`

export interface ListInput {
  title: string
  description: string
  kind: Kind | null
  visibility: Visibility
  sort: Sort
}

export const MAX_LIST_ITEMS = 500
export const MAX_LISTS = 200

/** 96 random bits, so that nobody can guess an id. */
const newId = () => randomBytes(12).toString('base64url')

const USER_COLS = 'u.id, u.name, u.username, u.photo, u.bio'
const ITEM_COLS = 'i.id, i.kind, i.title, i.subtitle, i.cover'
const LIST_COLS = `l.id, l.title, l.kind, l.visibility, l.sort,
  (SELECT COUNT(*) FROM list_items li WHERE li.list_id = l.id) AS count`

/** What the viewer thinks of an item. Expects aliases i and m (their ratings), and :viewer. */
const MY_COLS = `m.score AS myScore, COALESCE(m.note, '') AS myNote, COALESCE(m.private, 0) AS myPrivate,
  EXISTS (SELECT 1 FROM wants w WHERE w.item_id = i.id AND w.user_id = :viewer) AS myWant`

/** Expects alias r (ratings). */
const COMMENT_COUNT = '(SELECT COUNT(*) FROM comments c WHERE c.owner_id = r.user_id AND c.item_id = r.item_id) AS comments'

/**
 * A rating is public unless its owner made it private or keeps the item only in private lists:
 * otherwise scoring something in a private list would leak it. Expects alias r (ratings).
 */
const RATING_PUBLIC = `r.private = 0 AND (
  EXISTS (SELECT 1 FROM list_items li JOIN lists l ON l.id = li.list_id
             WHERE li.item_id = r.item_id AND l.user_id = r.user_id AND l.visibility = 'public')
  OR NOT EXISTS (SELECT 1 FROM list_items li JOIN lists l ON l.id = li.list_id
                 WHERE li.item_id = r.item_id AND l.user_id = r.user_id)
)`
/** The same, except that people see all of their own. Expects also :viewer. */
const RATING_VISIBLE = `(r.user_id = :viewer OR (${RATING_PUBLIC}))`

/** SQLite has no booleans. */
const withFlags = <T extends MyItem>(row: T): T => ({ ...row, myPrivate: !!row.myPrivate, myWant: !!row.myWant })

export function createStore(path: string) {
  const db = new DatabaseSync(path)
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;')
  db.exec(SCHEMA)
  // Databases from before ratings could be private.
  if (!db.prepare("SELECT 1 FROM pragma_table_info('ratings') WHERE name = 'private'").get()) {
    db.exec('ALTER TABLE ratings ADD COLUMN private INTEGER NOT NULL DEFAULT 0')
  }
  // Lists used to have a third setting, open by link only. Closing them is the safe reading of it.
  db.exec("UPDATE lists SET visibility = 'private' WHERE visibility = 'link'")

  const all = <T>(sql: string, params: Record<string, SQLInputValue> = {}) =>
    db.prepare(sql).all(params) as unknown as T[]
  const get = <T>(sql: string, params: Record<string, SQLInputValue> = {}) =>
    db.prepare(sql).get(params) as unknown as T | undefined
  const run = (sql: string, params: Record<string, SQLInputValue> = {}) => Number(db.prepare(sql).run(params).changes)

  function tx<T>(fn: () => T): T {
    db.exec('BEGIN IMMEDIATE')
    try {
      const result = fn()
      db.exec('COMMIT')
      return result
    } catch (e) {
      db.exec('ROLLBACK')
      throw e
    }
  }

  const touch = (listId: string) => run('UPDATE lists SET updated_at = :now WHERE id = :listId', { listId, now: Date.now() })

  const getUser = (id: string) => get<User>(`SELECT ${USER_COLS} FROM users u WHERE u.id = :id`, { id })

  function listSummaries(owner: string, viewer: string): ListSummary[] {
    const lists = all<Omit<ListSummary, 'covers'> & { sort: Sort }>(
      `SELECT ${LIST_COLS} FROM lists l WHERE l.user_id = :owner ${owner === viewer ? '' : "AND l.visibility = 'public'"}
       ORDER BY l.updated_at DESC`,
      { owner },
    )
    return lists.map(({ sort, ...l }) => ({ ...l, covers: rankedListItems(l.id, sort, owner, viewer, 3) }))
  }

  function rankedListItems(listId: string, sort: Sort, owner: string, viewer: string, limit = -1) {
    return all<RankedItem>(
      `SELECT ${ITEM_COLS}, r.score, COALESCE(r.note, '') AS note, ${MY_COLS}
       FROM list_items li
       JOIN items i ON i.id = li.item_id
       LEFT JOIN ratings r ON r.item_id = i.id AND r.user_id = :owner AND (r.private = 0 OR :owner = :viewer)
       LEFT JOIN ratings m ON m.item_id = i.id AND m.user_id = :viewer
       WHERE li.list_id = :listId
       ORDER BY ${sort === 'score' ? 'r.score DESC NULLS LAST,' : ''} li.position
       LIMIT :limit`,
      { listId, owner, viewer, limit },
    ).map(withFlags)
  }

  function topItems(owner: string, viewer: string, kind: Kind, limit: number) {
    return all<RankedItem>(
      `SELECT ${ITEM_COLS}, r.score, r.note, ${MY_COLS}
       FROM ratings r
       JOIN items i ON i.id = r.item_id
       LEFT JOIN ratings m ON m.item_id = i.id AND m.user_id = :viewer
       WHERE r.user_id = :owner AND i.kind = :kind AND ${RATING_VISIBLE}
       ORDER BY r.score DESC, r.updated_at DESC, i.id
       LIMIT :limit`,
      { owner, viewer, kind, limit },
    ).map(withFlags)
  }

  const myItem = (viewer: string, itemId: string) =>
    withFlags(get<MyItem>(
      `SELECT ${ITEM_COLS}, ${MY_COLS}
       FROM items i LEFT JOIN ratings m ON m.item_id = i.id AND m.user_id = :viewer WHERE i.id = :itemId`,
      { viewer, itemId },
    )!)

  /** What a person saved for later. */
  const wants = (owner: string, viewer: string, limit: number) =>
    all<MyItem>(
      `SELECT ${ITEM_COLS}, ${MY_COLS}
       FROM wants s
       JOIN items i ON i.id = s.item_id
       LEFT JOIN ratings m ON m.item_id = i.id AND m.user_id = :viewer
       WHERE s.user_id = :owner ORDER BY s.created_at DESC LIMIT :limit`,
      { owner, viewer, limit },
    ).map(withFlags)

  return {
    close: () => db.close(),

    /** Creates the user on first launch and picks up name/photo changes on later ones. */
    signIn(tg: TgUser): User {
      const { id } = get<{ id: string }>(
        `INSERT INTO users (id, tg_id, name, username, photo, search)
         VALUES (:id, :tgId, :name, :username, :photo, :search)
         ON CONFLICT (tg_id) DO UPDATE SET
           name = excluded.name, username = excluded.username, photo = excluded.photo, search = excluded.search
         RETURNING id`,
        // SQLite's own lower() only handles ASCII, so the search key is prepared here.
        { ...tg, id: newId(), search: `${tg.name} ${tg.username ?? ''}`.toLowerCase() },
      )!
      return getUser(id)!
    },

    idByTg: (tgId: number) => get<{ id: string }>('SELECT id FROM users WHERE tg_id = :tgId', { tgId })?.id,

    getUser,

    setBio: (id: string, bio: string) => run('UPDATE users SET bio = :bio WHERE id = :id', { id, bio }),

    /** With a query: people matching it. Without: people the viewer follows. */
    people(viewer: string, query: string): UserCard[] {
      const q = query.trim().toLowerCase().replace(/^@/, '')
      const rows = all<Omit<UserCard, 'following'> & { following: number }>(
        `SELECT ${USER_COLS}, f.follower_id IS NOT NULL AS following,
                (SELECT COUNT(*) FROM ratings r WHERE r.user_id = u.id AND ${RATING_VISIBLE}) AS ratings
         FROM users u
         LEFT JOIN follows f ON f.followee_id = u.id AND f.follower_id = :viewer
         WHERE ${q ? "u.id <> :viewer AND instr(u.search, :q) > 0" : "f.follower_id IS NOT NULL AND :q = ''"}
         ORDER BY following DESC, ratings DESC, u.name LIMIT 100`,
        { viewer, q },
      )
      return rows.map((r) => ({ ...r, following: !!r.following }))
    },

    /** What everyone did lately, newest first. Private things stay out even for their owner, so the feed shows what others see. */
    feed(viewer: string, limit: number, scope: FeedScope = 'all'): FeedEvent[] {
      const followed = (author: string) =>
        scope === 'all' ? '1' : `${author} IN (SELECT followee_id FROM follows WHERE follower_id = :viewer)`
      const ratings = all<RankedItem & { at: number; userId: string; comments: number }>(
        `SELECT r.updated_at AS at, r.user_id AS userId, ${ITEM_COLS}, r.score, r.note, ${MY_COLS}, ${COMMENT_COUNT}
         FROM ratings r
         JOIN items i ON i.id = r.item_id
         LEFT JOIN ratings m ON m.item_id = i.id AND m.user_id = :viewer
         WHERE ${RATING_PUBLIC} AND ${followed('r.user_id')}
         ORDER BY r.updated_at DESC LIMIT :limit`,
        { viewer, limit },
      )
      const lists = all<Omit<ListSummary, 'covers'> & { sort: Sort; at: number; userId: string }>(
        `SELECT l.updated_at AS at, l.user_id AS userId, ${LIST_COLS}
         FROM lists l
         WHERE l.visibility = 'public' AND ${followed('l.user_id')}
           AND EXISTS (SELECT 1 FROM list_items li WHERE li.list_id = l.id)
         ORDER BY l.updated_at DESC LIMIT :limit`,
        scope === 'all' ? { limit } : { viewer, limit },
      )
      const users = new Map([...ratings, ...lists].map(({ userId }) => [userId, getUser(userId)!]))
      return [
        ...ratings.map(({ at, userId, comments, ...item }) => ({
          type: 'rating' as const, at, user: users.get(userId)!, item: withFlags(item), comments,
        })),
        ...lists.map(({ at, userId, sort, ...l }) => ({
          type: 'list' as const, at, user: users.get(userId)!,
          list: { ...l, covers: rankedListItems(l.id, sort, userId, viewer, 3) },
        })),
      ].sort((a, b) => b.at - a.at).slice(0, limit)
    },

    follow: (follower: string, followee: string) =>
      run('INSERT OR IGNORE INTO follows VALUES (:follower, :followee, :now)', { follower, followee, now: Date.now() }),

    unfollow: (follower: string, followee: string) =>
      run('DELETE FROM follows WHERE follower_id = :follower AND followee_id = :followee', { follower, followee }),

    profile(owner: string, viewer: string): Profile | null {
      const user = getUser(owner)
      if (!user) return null
      const mine = owner === viewer
      const totals = all<{ kind: Kind; total: number }>(
        `SELECT i.kind, COUNT(*) AS total FROM ratings r JOIN items i ON i.id = r.item_id
         WHERE r.user_id = :owner AND ${RATING_VISIBLE} GROUP BY i.kind`,
        { owner, viewer },
      )
      const tops: Top[] = KINDS.flatMap((kind) => {
        const total = totals.find((t) => t.kind === kind)?.total
        return total ? [{ kind, total, items: topItems(owner, viewer, kind, 5) }] : []
      })
      const lists = listSummaries(owner, viewer)
      const { followers } = get<{ followers: number }>(
        'SELECT COUNT(*) AS followers FROM follows WHERE followee_id = :owner', { owner })!
      return {
        user,
        mine,
        following: !!get('SELECT 1 FROM follows WHERE follower_id = :viewer AND followee_id = :owner', { viewer, owner }),
        stats: { ratings: totals.reduce((n, t) => n + t.total, 0), lists: lists.length, followers },
        tops,
        lists,
        wants: {
          total: get<{ n: number }>('SELECT COUNT(*) AS n FROM wants WHERE user_id = :owner', { owner })!.n,
          items: wants(owner, viewer, 10),
        },
      }
    },

    topItems,

    /** Stores a catalogue item, or returns the one already stored; metadata follows the catalogue. */
    putItem(item: CatalogItem): string {
      return get<{ id: string }>(
        `INSERT INTO items (id, ref, kind, title, subtitle, cover)
         VALUES (:id, :ref, :kind, :title, :subtitle, :cover)
         ON CONFLICT (ref) DO UPDATE SET title = excluded.title, subtitle = excluded.subtitle, cover = excluded.cover
         RETURNING id`,
        { id: newId(), ref: item.ref, kind: item.kind, title: item.title, subtitle: item.subtitle, cover: item.cover },
      )!.id
    },

    myItem,

    itemPage(itemId: string, viewer: string, limit: number): ItemPage {
      const { average, count } = get<{ average: number | null; count: number }>(
        `SELECT AVG(r.score) AS average, COUNT(*) AS count FROM ratings r WHERE r.item_id = :itemId AND ${RATING_PUBLIC}`,
        { itemId },
      )!
      const ratings = all<Omit<ItemRating, 'user'> & { userId: string }>(
        `SELECT r.updated_at AS at, r.user_id AS userId, r.score, r.note, ${COMMENT_COUNT}
         FROM ratings r
         LEFT JOIN follows f ON f.followee_id = r.user_id AND f.follower_id = :viewer
         WHERE r.item_id = :itemId AND r.user_id <> :viewer AND ${RATING_PUBLIC}
         ORDER BY f.follower_id IS NULL, r.updated_at DESC LIMIT :limit`,
        { itemId, viewer, limit },
      )
      return {
        item: myItem(viewer, itemId),
        average,
        count,
        myComments: get<{ n: number }>(
          'SELECT COUNT(*) AS n FROM comments WHERE owner_id = :viewer AND item_id = :itemId', { viewer, itemId })!.n,
        ratings: ratings.map(({ userId, ...r }) => ({ ...r, user: getUser(userId)! })),
      }
    },

    wants,

    /** Nobody plans what they have already scored. */
    want: (userId: string, itemId: string) =>
      run(
        `INSERT OR IGNORE INTO wants SELECT :userId, :itemId, :now
         WHERE NOT EXISTS (SELECT 1 FROM ratings WHERE user_id = :userId AND item_id = :itemId)`,
        { userId, itemId, now: Date.now() },
      ),

    unwant: (userId: string, itemId: string) =>
      run('DELETE FROM wants WHERE user_id = :userId AND item_id = :itemId', { userId, itemId }),

    /** A rating the viewer may see, with its comments; null if there is none. */
    review(owner: string, itemId: string, viewer: string, limit: number): Review | null {
      const row = get<RankedItem & { at: number; comments: number }>(
        `SELECT r.updated_at AS at, ${ITEM_COLS}, r.score, r.note, ${MY_COLS}, ${COMMENT_COUNT}
         FROM ratings r
         JOIN items i ON i.id = r.item_id
         LEFT JOIN ratings m ON m.item_id = i.id AND m.user_id = :viewer
         WHERE r.user_id = :owner AND r.item_id = :itemId AND ${RATING_VISIBLE}`,
        { owner, itemId, viewer },
      )
      if (!row) return null
      const { at, comments: count, ...item } = row
      const comments = all<Omit<Comment, 'user' | 'canDelete'> & { userId: string }>(
        `SELECT id, created_at AS at, user_id AS userId, text FROM comments
         WHERE owner_id = :owner AND item_id = :itemId ORDER BY created_at DESC, rowid DESC LIMIT :limit`,
        { owner, itemId, limit },
      )
      return {
        at,
        user: getUser(owner)!,
        item: withFlags(item),
        count,
        comments: comments.map(({ userId, ...c }) => ({ ...c, user: getUser(userId)!, canDelete: viewer === userId || viewer === owner })),
      }
    },

    comment: (owner: string, itemId: string, userId: string, text: string) =>
      run('INSERT INTO comments VALUES (:id, :owner, :itemId, :userId, :text, :now)', { id: newId(), owner, itemId, userId, text, now: Date.now() }),

    /** Its author and the owner of the review can do it. */
    uncomment: (id: string, userId: string) =>
      run('DELETE FROM comments WHERE id = :id AND (user_id = :userId OR owner_id = :userId)', { id, userId }) > 0,

    refOf: (itemId: string) => get<{ ref: string }>('SELECT ref FROM items WHERE id = :itemId', { itemId })?.ref,

    details(ref: string) {
      const row = get<{ body: string; at: number }>('SELECT body, updated_at AS at FROM details WHERE ref = :ref', { ref })
      return row ? { at: row.at, details: JSON.parse(row.body) as ItemDetails } : null
    },

    saveDetails: (ref: string, details: ItemDetails) =>
      void run('INSERT OR REPLACE INTO details VALUES (:ref, :body, :now)', { ref, body: JSON.stringify(details), now: Date.now() }),

    /** The user's scores of works known only by their catalogue reference. */
    scoresByRef: (userId: string, refs: string[]) =>
      new Map(
        all<{ ref: string; score: number }>(
          `SELECT i.ref, r.score FROM items i JOIN ratings r ON r.item_id = i.id AND r.user_id = :userId
           WHERE i.ref IN (SELECT value FROM json_each(:refs))`,
          { userId, refs: JSON.stringify(refs) },
        ).map((row) => [row.ref, row.score]),
      ),

    getItem: (id: string) => get<Item>(`SELECT ${ITEM_COLS} FROM items i WHERE i.id = :id`, { id }),

    rate: (userId: string, itemId: string, score: number, note: string, isPrivate = false) =>
      tx(() => {
        run(
          `INSERT INTO ratings (user_id, item_id, score, note, updated_at, private)
           VALUES (:userId, :itemId, :score, :note, :now, :isPrivate)
           ON CONFLICT DO UPDATE SET score = excluded.score, note = excluded.note,
             updated_at = excluded.updated_at, private = excluded.private`,
          { userId, itemId, score, note, now: Date.now(), isPrivate: Number(isPrivate) },
        )
        run('DELETE FROM wants WHERE user_id = :userId AND item_id = :itemId', { userId, itemId })
      }),

    unrate: (userId: string, itemId: string) =>
      run('DELETE FROM ratings WHERE user_id = :userId AND item_id = :itemId', { userId, itemId }),

    countLists: (userId: string) =>
      get<{ n: number }>('SELECT COUNT(*) AS n FROM lists WHERE user_id = :userId', { userId })!.n,

    createList(userId: string, input: ListInput): string {
      const id = newId()
      run(
        `INSERT INTO lists (id, user_id, title, description, kind, visibility, sort, updated_at)
         VALUES (:id, :userId, :title, :description, :kind, :visibility, :sort, :now)`,
        { ...input, id, userId, now: Date.now() },
      )
      return id
    },

    updateList(id: string, input: ListInput) {
      tx(() => {
        const before = get<{ sort: Sort; user_id: string }>('SELECT sort, user_id FROM lists WHERE id = :id', { id })!
        // Going manual starts from the order the owner was just looking at.
        if (before.sort === 'score' && input.sort === 'manual') {
          const items = rankedListItems(id, 'score', before.user_id, before.user_id)
          writeOrder(id, items.map((i) => i.id))
        }
        run(
          `UPDATE lists SET title = :title, description = :description, kind = :kind,
             visibility = :visibility, sort = :sort, updated_at = :now WHERE id = :id`,
          { ...input, id, now: Date.now() },
        )
      })
    },

    deleteList: (id: string) => run('DELETE FROM lists WHERE id = :id', { id }),

    listMeta: (id: string) =>
      get<{ id: string; owner: string; kind: Kind | null; count: number; sort: Sort }>(
        `SELECT id, user_id AS owner, kind, sort,
           (SELECT COUNT(*) FROM list_items WHERE list_id = lists.id) AS count FROM lists WHERE id = :id`, { id }),

    /** True when every item in the list is of this kind (so the list can be narrowed to it). */
    listFitsKind: (id: string, kind: Kind) =>
      !get('SELECT 1 FROM list_items li JOIN items i ON i.id = li.item_id WHERE li.list_id = :id AND i.kind <> :kind', { id, kind }),

    /** Null when the list does not exist or the viewer may not see it. */
    list(id: string, viewer: string): ListDetail | null {
      const l = get<Omit<ListDetail, 'owner' | 'mine' | 'items'> & { userId: string }>(
        'SELECT id, user_id AS userId, title, description, kind, visibility, sort FROM lists WHERE id = :id', { id })
      if (!l || (l.visibility === 'private' && l.userId !== viewer)) return null
      const { userId, ...rest } = l
      return {
        ...rest,
        owner: getUser(userId)!,
        mine: userId === viewer,
        items: rankedListItems(id, l.sort, userId, viewer),
      }
    },

    addToList(listId: string, itemId: string) {
      const added = run(
        `INSERT OR IGNORE INTO list_items
         SELECT :listId, :itemId, COALESCE(MAX(position), -1) + 1 FROM list_items WHERE list_id = :listId`,
        { listId, itemId },
      )
      if (added) touch(listId)
      return added > 0
    },

    removeFromList(listId: string, itemId: string) {
      if (run('DELETE FROM list_items WHERE list_id = :listId AND item_id = :itemId', { listId, itemId })) touch(listId)
    },

    reorder(listId: string, itemIds: string[]) {
      tx(() => {
        writeOrder(listId, itemIds)
        touch(listId)
      })
    },
  }

  function writeOrder(listId: string, itemIds: string[]) {
    const stmt = db.prepare('UPDATE list_items SET position = :position WHERE list_id = :listId AND item_id = :itemId')
    itemIds.forEach((itemId, position) => stmt.run({ listId, itemId, position }))
  }
}

export type Store = ReturnType<typeof createStore>
