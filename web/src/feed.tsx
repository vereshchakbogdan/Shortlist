import { useState, type ReactNode } from 'react'
import { FEED_SCOPES, type FeedEvent, type FeedScope, type ListSummary, type MyItem, type RankedItem, type Review, type User } from '../../shared/types.ts'
import { api, refresh, useGet } from './api.ts'
import { BookmarkIcon, CommentIcon, SearchIcon } from './icons.tsx'
import { Cell, RegularButton, SectionList, Tabs, Text, TextField } from './kit'
import { ActionCell, itemScreen, ListCell, type ScreenProps } from './screens.tsx'
import { confirmAction } from './telegram.ts'
import { ago, COMMENTS, handleOf, LISTS, plural, RATINGS, WANT, WANTED } from './text.ts'
import { Avatar, Clamped, Cover, Empty, Pending, Score, useAction } from './ui.tsx'

/** Puts a work into the viewer's plans, or takes it out. */
export function useWant() {
  const { busy, run } = useAction()
  const toggle = (item: MyItem) =>
    run(async () => {
      await api(item.myWant ? 'DELETE' : 'PUT', `/wants/${item.id}`)
      refresh()
    })
  return { busy, toggle }
}

function Person({ user, details, open }: { user: User; details: string; open: ScreenProps['open'] }) {
  return (
    <Cell as="button" type="button" start={<Avatar user={user} />} end={<Cell.Part type="Chevron" />} onClick={() => open({ name: 'user', id: user.id })}>
      <Cell.Text title={handleOf(user)} description={details} bold />
    </Cell>
  )
}

/** A scored work with what its author wrote and what the viewer can do about it. */
function RatingCard({ item, mine, open, note, children }: {
  item: RankedItem
  mine: boolean
  open: ScreenProps['open']
  note?: ReactNode
  /** More actions, after the plans. */
  children?: ReactNode
}) {
  const { busy, toggle } = useWant()
  const canWant = !mine && item.myScore === null
  return (
    <>
      <button type="button" className="feed-card" onClick={() => open(itemScreen(item))}>
        <Cover item={item} />
        <span className="feed-text">
          <Text as="span" variant="body" weight="medium">{item.title}</Text>
          <Text as="span" className="hint" variant="subheadline2" weight="regular">
            {[item.kind === 'tv' && 'Сериал', item.subtitle].filter(Boolean).join(' · ')}
          </Text>
        </span>
        <span className="feed-score">
          <Score value={item.score} />
          {!mine && item.myScore !== null && <Text as="span" className="hint" variant="caption2" weight="regular">у вас {item.myScore}</Text>}
        </span>
      </button>
      {note && <div className="post-note">{note}</div>}
      {(canWant || children) && (
        <div className="post-actions">
          {canWant && (
            <button type="button" className="chip" aria-pressed={item.myWant} disabled={busy} onClick={() => toggle(item)}>
              <BookmarkIcon filled={item.myWant} /> {item.myWant ? WANTED : WANT[item.kind]}
            </button>
          )}
          {children}
        </div>
      )}
    </>
  )
}

/** A row of covers to leaf through. */
export function Posters<T extends MyItem>({ items, score, onOpen }: { items: T[]; score?: (item: T) => number | null; onOpen: (item: T) => void }) {
  return (
    <div className="posters">
      {items.map((item) => (
        <button key={item.id} type="button" onClick={() => onOpen(item)}>
          <span className="poster">
            <Cover item={item} />
            {score && <span className="poster-score"><Score value={score(item)} /></span>}
          </span>
          <Text as="span" className="poster-title" variant="caption2" weight="regular">{item.title}</Text>
        </button>
      ))}
    </div>
  )
}

type Post = { user: User; at: number } & (
  | { type: 'review'; item: RankedItem; comments: number }
  | { type: 'scores'; items: RankedItem[] }
  | { type: 'lists'; lists: ListSummary[] }
)

/** A note is a post of its own; bare scores and lists that one person made in a row share one. */
function postsOf(events: FeedEvent[]): Post[] {
  const posts: Post[] = []
  let scores: Extract<Post, { type: 'scores' }> | null = null
  let lists: Extract<Post, { type: 'lists' }> | null = null
  let author: string | undefined
  for (const e of events) {
    const { user, at } = e
    if (user.id !== author) scores = lists = null
    author = user.id
    if (e.type === 'list') {
      if (lists) lists.lists.push(e.list)
      else posts.push((lists = { type: 'lists', user, at, lists: [e.list] }))
    } else if (e.item.note || e.comments) {
      posts.push({ type: 'review', user, at, item: e.item, comments: e.comments })
    } else if (scores) scores.items.push(e.item)
    else posts.push((scores = { type: 'scores', user, at, items: [e.item] }))
  }
  // A lone score has room to be shown in full.
  return posts.map((p) => (p.type === 'scores' && p.items.length === 1 ? { type: 'review', user: p.user, at: p.at, item: p.items[0], comments: 0 } : p))
}

function PostView({ post, me, open }: ScreenProps & { post: Post }) {
  const { user, at } = post
  if (post.type === 'review') {
    const { item, comments } = post
    return (
      <>
        <Person user={user} details={ago(at)} open={open} />
        <RatingCard item={item} mine={user.id === me.user.id} open={open} note={item.note && <Clamped text={item.note} />}>
          <button
            type="button"
            className="chip"
            aria-label={comments ? `${comments} ${plural(comments, COMMENTS)}` : 'Комментировать'}
            onClick={() => open({ name: 'review', userId: user.id, itemId: item.id })}
          >
            <CommentIcon /> {comments > 0 && comments}
          </button>
        </RatingCard>
      </>
    )
  }
  if (post.type === 'scores') {
    return (
      <>
        <Person user={user} details={`${post.items.length} ${plural(post.items.length, RATINGS)} · ${ago(at)}`} open={open} />
        <Posters items={post.items} score={(i) => i.score} onOpen={(item) => open(itemScreen(item))} />
      </>
    )
  }
  return (
    <>
      <Person user={user} details={`${post.lists.length} ${plural(post.lists.length, LISTS)} · ${ago(at)}`} open={open} />
      {post.lists.map((list) => <ListCell key={list.id} list={list} onOpen={() => open({ name: 'list', id: list.id })} />)}
    </>
  )
}

const SCOPE_LABEL: Record<FeedScope, string> = { all: 'Все', following: 'Подписки' }
/** Survives a visit to another screen, so that coming back finds the same feed. */
const kept = { scope: 'all' as FeedScope, limit: 50 }

export function FeedScreen({ me, open }: ScreenProps) {
  const [{ scope, limit }, setView] = useState({ ...kept })
  const show = (next: typeof kept) => {
    Object.assign(kept, next)
    setView(next)
  }
  const { data: events, error, pending, reload } = useGet<FeedEvent[]>(`/feed?scope=${scope}&limit=${limit}`)
  return (
    <>
      <header className="feed-head">
        <Text as="h1" apple={{ variant: 'title1', weight: 'bold' }} material={{ variant: 'title1', weight: 'medium' }}>Лента</Text>
        <button type="button" className="icon-button" aria-label="Найти людей" onClick={() => open({ name: 'people' })}><SearchIcon /></button>
      </header>
      <Tabs
        aria-label="Чьи записи показывать"
        scrollable
        tabs={FEED_SCOPES.map((s) => SCOPE_LABEL[s])}
        activeTabIndex={FEED_SCOPES.indexOf(scope)}
        onChange={(i) => show({ scope: FEED_SCOPES[i], limit: 50 })}
      />
      {!events ? (
        <Pending error={error} onRetry={reload} />
      ) : events.length ? (
        <SectionList>
          {postsOf(events).map((post) => (
            <SectionList.Item key={`${post.type} ${post.user.id} ${post.type === 'review' ? post.item.id : post.at}`}>
              <PostView post={post} me={me} open={open} />
            </SectionList.Item>
          ))}
          {(pending || events.length === limit) && limit < 500 && (
            <SectionList.Item>
              <ActionCell title="Показать ещё" disabled={pending} onClick={() => show({ scope, limit: limit + 50 })} />
            </SectionList.Item>
          )}
        </SectionList>
      ) : scope === 'following' ? (
        <Empty title="Здесь будут ваши подписки" description="Подпишитесь на людей, чей вкус вам близок, и их оценки соберутся в этой ленте.">
          <RegularButton variant="filled" label="Найти людей" isFill onClick={() => open({ name: 'people' })} />
        </Empty>
      ) : (
        <Empty title="В ленте пока пусто" description="Здесь видно, что оценивают и собирают в списки все в Shortlist. Начните первым.">
          <RegularButton variant="filled" label="Поставить оценку" isFill onClick={() => open({ name: 'add' })} />
        </Empty>
      )}
    </>
  )
}

/** One rating in full, and the talk under it. */
export function ReviewScreen({ me, open, userId, itemId }: ScreenProps & { userId: string; itemId: string }) {
  const [limit, setLimit] = useState(50)
  const [text, setText] = useState('')
  const path = `/reviews/${userId}/${itemId}`
  const { data: review, error, pending, reload } = useGet<Review>(`${path}?limit=${limit}`)
  const { busy, run } = useAction()
  if (!review) return <Pending error={error} onRetry={reload} />

  const { user, item, comments, count } = review
  const send = () =>
    run(async () => {
      await api('POST', `${path}/comments`, { text: text.trim() })
      setText('')
      refresh()
    })
  const remove = async (id: string) => {
    if (!(await confirmAction('Удалить комментарий?'))) return
    await run(() => api('DELETE', `/comments/${id}`))
    refresh()
  }
  return (
    <SectionList>
      <SectionList.Item>
        <Person user={user} details={ago(review.at)} open={open} />
        <RatingCard item={item} mine={user.id === me.user.id} open={open} note={item.note && <Text as="p" variant="body" weight="regular">{item.note}</Text>} />
      </SectionList.Item>
      <SectionList.Item header={count ? `${count} ${plural(count, COMMENTS)}` : 'Комментариев пока нет'}>
        <div className="pad buttons composer">
          <TextField label="Ваш комментарий" value={text} onChange={setText} multiline maxLength={500} />
          {text.trim() && <RegularButton variant="filled" label="Отправить" isFill isLoading={busy} onClick={send} />}
        </div>
        {comments.map((c) => (
          <article key={c.id} className="comment">
            <button type="button" className="comment-author" onClick={() => open({ name: 'user', id: c.user.id })}>
              <Avatar user={c.user} size={32} />
              <Text as="span" variant="subheadline1" weight="medium">{handleOf(c.user)}</Text>
              <Text as="span" className="hint" variant="subheadline2" weight="regular">{ago(c.at)}</Text>
            </button>
            <Text as="p" className="comment-text" variant="subheadline1" weight="regular">{c.text}</Text>
            {c.canDelete && <button type="button" className="more comment-delete" disabled={busy} onClick={() => remove(c.id)}>Удалить</button>}
          </article>
        ))}
        {(pending || comments.length === limit) && limit < 1000 && (
          <ActionCell title="Показать ещё" disabled={pending} onClick={() => setLimit(limit + 50)} />
        )}
      </SectionList.Item>
    </SectionList>
  )
}

const WANT_GROUPS = [
  { label: 'Кино', kinds: ['movie', 'tv'] },
  { label: 'Музыка', kinds: ['music'] },
  { label: 'Книги', kinds: ['book'] },
  { label: 'Другое', kinds: ['game', 'other'] },
]

/** Everything a person saved for later. */
export function WantsScreen({ open, userId }: ScreenProps & { userId: string }) {
  const { data: items, error, reload } = useGet<MyItem[]>(`/users/${userId}/wants?limit=1000`)
  const [picked, setPicked] = useState<string | null>(null)
  if (!items) return <Pending error={error} onRetry={reload} />
  if (!items.length) return <Empty title="Планов пока нет" />
  const groups = WANT_GROUPS.map((g) => ({ ...g, items: items.filter((i) => g.kinds.includes(i.kind)) })).filter((g) => g.items.length)
  const group = groups.find((g) => g.label === picked) ?? groups[0]
  return (
    <>
      {groups.length > 1 && (
        <Tabs aria-label="Категория" scrollable tabs={groups.map((g) => g.label)} activeTabIndex={groups.indexOf(group)} onChange={(i) => setPicked(groups[i].label)} />
      )}
      <SectionList>
        <SectionList.Item>
          {group.items.map((item) => (
            <Cell key={item.id} as="button" type="button" start={<Cover item={item} />} end={<Cell.Part type="Chevron" />} onClick={() => open(itemScreen(item))}>
              <Cell.Text title={item.title} description={[item.kind === 'tv' && 'Сериал', item.subtitle].filter(Boolean).join(' · ')} bold />
            </Cell>
          ))}
        </SectionList.Item>
      </SectionList>
    </>
  )
}
