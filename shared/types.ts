/** Games are no longer offered; the kind stays for those already scored. */
export const KINDS = ['movie', 'tv', 'music', 'book', 'game', 'other'] as const
export type Kind = (typeof KINDS)[number]

/** What a search covers: one kind, or films and series together. */
export type SearchKind = Kind | 'screen'

export const VISIBILITIES = ['public', 'private'] as const
export type Visibility = (typeof VISIBILITIES)[number]

/** How a list is ranked: by the owner's scores, or by hand. */
export const SORTS = ['score', 'manual'] as const
export type Sort = (typeof SORTS)[number]

export interface User {
  id: string
  name: string
  username: string | null
  photo: string | null
  bio: string
}

export interface Item {
  id: string
  kind: Kind
  title: string
  subtitle: string
  cover: string | null
}

/** An item with the viewer's own score. */
export interface MyItem extends Item {
  myScore: number | null
  myNote: string
  /** Only they can see their score and note. */
  myPrivate: boolean
  /** Saved to watch, hear or read later. */
  myWant: boolean
}

/** An item as ranked by some person, who may or may not be the viewer. */
export interface RankedItem extends MyItem {
  score: number | null
  note: string
}

/** A catalogue hit. `token` is a signed copy of the item that the client sends back to add it. */
export interface SearchHit {
  token: string
  kind: Kind
  title: string
  subtitle: string
  cover: string | null
}

/** A popular work, with the viewer's own score if there is one. */
export interface PopularHit extends SearchHit {
  myScore: number | null
}

export interface ListSummary {
  id: string
  title: string
  kind: Kind | null
  visibility: Visibility
  count: number
  covers: Pick<Item, 'kind' | 'title' | 'cover'>[]
}

export interface ListDetail {
  id: string
  title: string
  description: string
  kind: Kind | null
  visibility: Visibility
  sort: Sort
  owner: User
  mine: boolean
  items: RankedItem[]
}

export interface Top {
  kind: Kind
  total: number
  items: RankedItem[]
}

export interface Profile {
  user: User
  mine: boolean
  following: boolean
  stats: { ratings: number; lists: number; followers: number }
  tops: Top[]
  lists: ListSummary[]
  /** Saved for later, newest first; only the beginning. */
  wants: { total: number; items: MyItem[] }
}

export interface Me {
  user: User
  /** Base for deep links, e.g. https://t.me/my_bot; null until a bot is configured. */
  appLink: string | null
  /** Kinds that have a working catalogue search on this server. */
  searchable: Kind[]
}

/** Whose events the feed shows. */
export const FEED_SCOPES = ['all', 'following'] as const
export type FeedScope = (typeof FEED_SCOPES)[number]

/** Something a person did in the open: scored an item, or changed a public list. */
export type FeedEvent = { at: number; user: User } & (
  | { type: 'rating'; item: RankedItem; comments: number }
  | { type: 'list'; list: ListSummary }
)

export interface UserCard extends User {
  ratings: number
  following: boolean
}

/** What a catalogue knows about a work. Any part can be empty. */
export interface ItemDetails {
  text: string
  facts: { label: string; value: string }[]
  tracks: { title: string; length: string }[]
}

export interface ItemRating {
  at: number
  user: User
  score: number
  note: string
  comments: number
}

export interface Comment {
  id: string
  at: number
  user: User
  text: string
  /** The viewer wrote it, or it is under their review. */
  canDelete: boolean
}

/** One person's rating with the talk under it. */
export interface Review {
  at: number
  user: User
  item: RankedItem
  count: number
  /** Newest first. */
  comments: Comment[]
}

/** A work and what people here think of it. Counts only the ratings that everyone can see. */
export interface ItemPage {
  item: MyItem
  average: number | null
  count: number
  /** Under the viewer's own rating. */
  myComments: number
  /** Other people's, those the viewer follows first. */
  ratings: ItemRating[]
}

export type ItemRef =
  | { id: string }
  | { token: string }
  | { manual: { kind: Kind; title: string; subtitle: string } }
