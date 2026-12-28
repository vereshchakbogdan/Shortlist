import { useEffect, useRef, useState, type ReactNode } from 'react'
import {
  type FeedEvent, type Item, type ItemRef, type Kind, type ListDetail, type ListSummary, type Me, type PopularHit, type Profile, type RankedItem, type SearchHit, type SearchKind,
  type MyItem, type UserCard,
} from '../../shared/types.ts'
import { api, refresh, useGet } from './api.ts'
import type { Screen } from './App.tsx'
import { FollowedIcon, PencilIcon, SettingsIcon } from './icons.tsx'
import { Cell, MultilineButton, PlusIcon, RegularButton, SectionList, ShareIcon, Spinner, Tabs, Text, TextField, useSnackbar } from './kit'
import { Ranking } from './ranking.tsx'
import { BioSheet, ListSheet, RateSheet, type RateTarget } from './sheets.tsx'
import { share } from './telegram.ts'
import { ago, ENTRIES, FOLLOWERS, handleOf, KIND_LABEL, LISTS, plural, POPULAR_LABEL, RATINGS, SEARCH_HINT, SEARCH_LABEL, SUBTITLE_HINT } from './text.ts'
import tmdbLogo from './tmdb.svg'
import { Avatar, Cover, Empty, Pending, Score, useAction } from './ui.tsx'

export interface ScreenProps {
  me: Me
  /** `back` replaces the current screen in the history, to return to it as it was left. */
  open: (screen: Screen, back?: Screen) => void
}

export const deepLink = (me: Me, param: string) => me.appLink && `${me.appLink}?startapp=${param}`

/** Keeps only what the page paints before its own data arrives. */
const itemScreen = ({ id, kind, title, subtitle, cover }: Item): Extract<Screen, { name: 'item' }> =>
  ({ name: 'item', id, preview: { id, kind, title, subtitle, cover } })

function useDebounced<T>(value: T, ms: number) {
  const [settled, setSettled] = useState(value)
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), ms)
    return () => clearTimeout(timer)
  }, [value, ms])
  return settled
}

/** The centred name, details and round actions on top of a profile or a list. */
export function Hero({ picture, title, details, text, corner, children }: {
  picture?: ReactNode
  title: string
  details: string
  text?: ReactNode
  /** A minor action in the top right corner. */
  corner?: ReactNode
  children?: ReactNode
}) {
  return (
    <header className="hero">
      {corner}
      {picture}
      <Text as="h1" apple={{ variant: 'title1', weight: 'bold' }} material={{ variant: 'title1', weight: 'medium' }}>{title}</Text>
      <Text as="p" className="hint" variant="subheadline1" weight="regular">{details}</Text>
      {text && <Text as="p" className="hero-text" variant="body" weight="regular">{text}</Text>}
      {children && <div className="actions">{children}</div>}
    </header>
  )
}

/** A row that reads as a link: more items, a new list. */
export function ActionCell({ title, disabled, onClick }: { title: string; disabled?: boolean; onClick: () => void }) {
  return (
    <Cell as="button" type="button" disabled={disabled} onClick={onClick}>
      <Cell.Text type="Accent" title={title} />
    </Cell>
  )
}

function ListCell({ list, onOpen }: { list: ListSummary; onOpen: () => void }) {
  const about = [
    `${list.count} ${plural(list.count, ENTRIES)}`,
    list.kind && KIND_LABEL[list.kind].toLowerCase(),
    list.visibility === 'private' && 'приватный',
  ]
  const covers = list.covers.length ? list.covers : [{ kind: 'other' as const, title: list.title, cover: null }]
  return (
    <Cell
      as="button"
      type="button"
      onClick={onOpen}
      start={<span className="fan">{covers.map((c, i) => <Cover key={i} item={c} />)}</span>}
      end={<Cell.Part type="Chevron" />}
    >
      <Cell.Text title={list.title} description={about.filter(Boolean).join(' · ')} bold />
    </Cell>
  )
}

export function ProfileScreen({ me, open, userId }: ScreenProps & { userId: string }) {
  const { data: profile, error, reload } = useGet<Profile>(`/users/${userId}`)
  const [picked, setPicked] = useState<Kind | null>(null)
  const [sheet, setSheet] = useState<'list' | 'bio' | null>(null)
  const { busy, run } = useAction()
  if (!profile) return <Pending error={error} onRetry={reload} />

  const { user, mine, following, stats, tops, lists } = profile
  const top = tops.find((t) => t.kind === picked) ?? tops[0]
  const link = deepLink(me, `u_${user.id}`)
  const details = [
    `${stats.ratings} ${plural(stats.ratings, RATINGS)}`,
    `${stats.followers} ${plural(stats.followers, FOLLOWERS)}`,
  ]

  const toggleFollow = () =>
    run(async () => {
      await api(following ? 'DELETE' : 'PUT', `/users/${user.id}/follow`)
      refresh()
    })

  return (
    <>
      <Hero
        picture={<Avatar user={user} size={96} />}
        title={handleOf(user)}
        details={details.join(' · ')}
        text={!mine ? user.bio : (
          <button type="button" className={user.bio ? 'bio' : 'bio bio-empty'} onClick={() => setSheet('bio')}>
            {user.bio || 'Добавить о себе'} <PencilIcon />
          </button>
        )}
        corner={mine && link && (
          <button type="button" className="corner" aria-label="Поделиться профилем" onClick={() => share(link, 'Мои топы в Shortlist')}>
            <ShareIcon />
          </button>
        )}
      >
        {!mine && (
          <>
            <MultilineButton
              variant="plain"
              icon={following ? <FollowedIcon /> : <PlusIcon />}
              label={following ? 'Вы подписаны' : 'Подписаться'}
              aria-pressed={following}
              disabled={busy}
              onClick={toggleFollow}
            />
            {link && <MultilineButton variant="plain" icon={<ShareIcon />} label="Поделиться" onClick={() => share(link, `${handleOf(user)}: топы в Shortlist`)} />}
          </>
        )}
      </Hero>

      {top ? (
        <SectionList>
          <SectionList.Item header={mine ? 'Мой топ' : 'Топ'}>
            {tops.length > 1 && (
              <Tabs
                aria-label="Категория"
                scrollable
                tabs={tops.map((t) => KIND_LABEL[t.kind])}
                activeTabIndex={tops.indexOf(top)}
                onChange={(i) => setPicked(tops[i].kind)}
              />
            )}
            <Ranking items={top.items} mine={mine} onOpen={(item) => open(itemScreen(item))} />
            {top.total > top.items.length && (
              <ActionCell
                title={`Весь топ: ${top.total} ${plural(top.total, ENTRIES)}`}
                onClick={() => open({ name: 'top', userId: user.id, userName: handleOf(user), kind: top.kind })}
              />
            )}
          </SectionList.Item>
        </SectionList>
      ) : mine ? (
        <Empty title="Здесь будет ваш топ" description="Он сам соберётся из оценок: отдельно по фильмам, сериалам, музыке и книгам.">
          <RegularButton variant="filled" label="Поставить первую оценку" isFill isShine onClick={() => open({ name: 'add' })} />
        </Empty>
      ) : (
        <Empty title="Оценок пока нет" />
      )}

      {(mine || lists.length > 0) && (
        <SectionList>
          <SectionList.Item
            header={lists.length ? `${stats.lists} ${plural(stats.lists, LISTS)}` : 'Списки'}
            description={lists.length ? undefined : 'На любую тему: лучшее за год, что посмотреть с друзьями, альбомы в дорогу.'}
          >
            {lists.map((l) => <ListCell key={l.id} list={l} onOpen={() => open({ name: 'list', id: l.id })} />)}
            {mine && <ActionCell title={lists.length ? 'Новый список' : 'Собрать первый список'} onClick={() => setSheet('list')} />}
          </SectionList.Item>
        </SectionList>
      )}

      <BioSheet isOpen={sheet === 'bio'} user={user} onClose={() => setSheet(null)} />
      <ListSheet
        isOpen={sheet === 'list'}
        onClose={() => setSheet(null)}
        onDone={({ created }) => created && open({ name: 'list', id: created })}
      />
    </>
  )
}

/** Runs of events by one person become one block, so an evening of ratings does not repeat the name. */
function groupByPerson(events: FeedEvent[]) {
  const groups: FeedEvent[][] = []
  for (const e of events) {
    const last = groups.at(-1)
    if (last?.[0].user.id === e.user.id) last.push(e)
    else groups.push([e])
  }
  return groups
}

/** Ratings with a note get a card each; two or more bare ones share a row of posters. */
function FeedRatings({ items, mine, onOpen }: { items: RankedItem[]; mine: boolean; onOpen: (item: RankedItem) => void }) {
  const bare = items.filter((i) => !i.note)
  const posters = bare.length > 1 ? bare : []
  const cards = posters.length ? items.filter((i) => i.note) : items
  return (
    <>
      {cards.map((item) => (
        <button key={item.id} type="button" className="feed-card" onClick={() => onOpen(item)}>
          <Cover item={item} />
          <span className="feed-text">
            <Text as="span" variant="body" weight="medium">{item.title}</Text>
            <Text as="span" className="hint" variant="subheadline2" weight="regular">{item.subtitle}</Text>
            {item.note && <Text as="span" className="feed-note" variant="subheadline1" weight="regular">{item.note}</Text>}
          </span>
          <span className="feed-score">
            <Score value={item.score} />
            {!mine && item.myScore !== null && <Text as="span" className="hint" variant="caption2" weight="regular">у вас {item.myScore}</Text>}
          </span>
        </button>
      ))}
      {posters.length > 0 && (
        <div className="posters">
          {posters.map((item) => (
            <button key={item.id} type="button" onClick={() => onOpen(item)}>
              <span className="poster">
                <Cover item={item} />
                <span className="poster-score"><Score value={item.score} /></span>
              </span>
              <Text as="span" className="poster-title" variant="caption2" weight="regular">{item.title}</Text>
            </button>
          ))}
        </div>
      )}
    </>
  )
}

export function FeedScreen({ me, open }: ScreenProps) {
  const [limit, setLimit] = useState(50)
  const { data: events, error, pending, reload } = useGet<FeedEvent[]>(`/feed?limit=${limit}`)
  if (!events) return <Pending error={error} onRetry={reload} />
  if (!events.length) {
    return (
      <Empty title="В ленте пока пусто" description="Здесь видно, что оценивают и собирают в списки все в Shortlist. Начните первым.">
        <RegularButton variant="filled" label="Поставить оценку" isFill onClick={() => open({ name: 'add' })} />
      </Empty>
    )
  }
  return (
    <>
      <SectionList>
        <SectionList.Item>
          <Cell as="button" type="button" end={<Cell.Part type="Chevron" />} onClick={() => open({ name: 'people' })}>
            <Cell.Text title="Найти людей" />
          </Cell>
        </SectionList.Item>
        {groupByPerson(events).map((group) => {
          const { user, at } = group[0]
          const ratings = group.flatMap((e) => (e.type === 'rating' ? [e.item] : []))
          const lists = group.flatMap((e) => (e.type === 'list' ? [e.list] : []))
          const done = [
            ratings.length && `${ratings.length} ${plural(ratings.length, RATINGS)}`,
            lists.length && `${lists.length} ${plural(lists.length, LISTS)}`,
          ].filter(Boolean).join(', ')
          return (
            <SectionList.Item key={`${user.id} ${at}`}>
              <Cell as="button" type="button" start={<Avatar user={user} />} end={<Cell.Part type="Chevron" />} onClick={() => open({ name: 'user', id: user.id })}>
                <Cell.Text title={handleOf(user)} description={`${done} · ${ago(at)}`} bold />
              </Cell>
              <FeedRatings items={ratings} mine={user.id === me.user.id} onOpen={(item) => open(itemScreen(item))} />
              {lists.map((list) => (
                <ListCell key={list.id} list={list} onOpen={() => open({ name: 'list', id: list.id })} />
              ))}
            </SectionList.Item>
          )
        })}
        {(pending || events.length === limit) && limit < 500 && (
          <SectionList.Item>
            <ActionCell title="Показать ещё" disabled={pending} onClick={() => setLimit(limit + 50)} />
          </SectionList.Item>
        )}
      </SectionList>
    </>
  )
}

export function TopScreen({ open, userId, userName, kind, isMe }: ScreenProps & { userId: string; userName: string; kind: Kind; isMe: boolean }) {
  const [limit, setLimit] = useState(50)
  const { data: items, error, pending, reload } = useGet<RankedItem[]>(`/users/${userId}/top/${kind}?limit=${limit}`)
  if (!items) return <Pending error={error} onRetry={reload} />
  return (
    <>
      <SectionList>
        <SectionList.Item header={isMe ? 'Мой топ' : `Топ: ${userName}`}>
          <Ranking items={items} mine={isMe} onOpen={(item) => open(itemScreen(item))} />
          {(pending || items.length === limit) && limit < 1000 && (
            <ActionCell title="Показать ещё" disabled={pending} onClick={() => setLimit(limit + 50)} />
          )}
        </SectionList.Item>
      </SectionList>
    </>
  )
}

export function ListScreen({ me, open, id, onDeleted }: ScreenProps & { id: string; onDeleted: () => void }) {
  const { data: list, error, reload, setData } = useGet<ListDetail>(`/lists/${id}`)
  const [editing, setEditing] = useState(false)
  const { run } = useAction()
  if (!list) return <Pending error={error} onRetry={reload} />

  const { mine, items, owner } = list
  const link = list.visibility !== 'private' && deepLink(me, `l_${id}`)
  const details = [
    `${items.length} ${plural(items.length, ENTRIES)}`,
    mine && (list.visibility === 'private' ? 'приватный' : 'виден всем'),
  ]
  const add = () => open({ name: 'add', list: { id, title: list.title, kind: list.kind } })

  const reorder = async (next: RankedItem[]) => {
    setData({ ...list, items: next })
    if (!(await run(() => api('PUT', `/lists/${id}/order`, { itemIds: next.map((i) => i.id) })))) reload()
  }

  return (
    <>
      <Hero title={list.title} details={details.filter(Boolean).join(' · ')} text={list.description}>
        {(mine || link) && (
          <>
            {mine && <MultilineButton variant="plain" icon={<PlusIcon />} label="Добавить" onClick={add} />}
            {link && <MultilineButton variant="plain" icon={<ShareIcon />} label="Поделиться" onClick={() => share(link, `Список «${list.title}»`)} />}
            {mine && <MultilineButton variant="plain" icon={<SettingsIcon />} label="Настроить" onClick={() => setEditing(true)} />}
          </>
        )}
      </Hero>
      {(!mine || items.length > 0) && (
        <SectionList>
          {!mine && (
            <SectionList.Item>
              <Cell as="button" type="button" start={<Avatar user={owner} />} end={<Cell.Part type="Chevron" />} onClick={() => open({ name: 'user', id: owner.id })}>
                <Cell.Text title={handleOf(owner)} description="Автор списка" bold />
              </Cell>
            </SectionList.Item>
          )}
          {items.length > 0 && (
            <SectionList.Item description={mine && list.sort === 'manual' && items.length > 1 ? 'Порядок меняется перетаскиванием за полоски справа.' : undefined}>
              <Ranking
                items={items}
                mine={mine}
                onOpen={(item) => open({ ...itemScreen(item), removeFrom: mine ? id : undefined })}
                onReorder={mine && list.sort === 'manual' ? reorder : undefined}
              />
            </SectionList.Item>
          )}
        </SectionList>
      )}
      {!items.length && (
        <Empty title="В списке пусто" description={mine ? 'Добавьте первую запись, и список начнёт собираться.' : undefined}>
          {mine && <RegularButton variant="filled" label="Добавить запись" isFill onClick={add} />}
        </Empty>
      )}
      <ListSheet isOpen={editing} list={list} onClose={() => setEditing(false)} onDone={({ deleted }) => deleted && onDeleted()} />
    </>
  )
}

/** TMDB's terms ask for its unaltered logo and for this exact sentence wherever its data is used. */
export function TmdbCredit() {
  return (
    <footer className="credit">
      <Text as="p" className="hint" variant="subheadline2" weight="regular">Данные о фильмах и сериалах</Text>
      <img src={tmdbLogo} alt="TMDB" width={123} height={16} />
      <Text as="p" className="hint" variant="subheadline2" weight="regular">
        <span lang="en">This application uses TMDB and the TMDB APIs but is not endorsed, certified, or otherwise approved by TMDB.</span>
      </Text>
    </footer>
  )
}

const seriesLabel = (category: SearchKind, hit: SearchHit) =>
  category === 'screen' && hit.kind === 'tv' ? ['Сериал', hit.subtitle].filter(Boolean).join(' · ') : hit.subtitle

/** Works to score without typing, shown until a search starts. */
function PopularGrid({ category, disabled, onChoose }: { category: SearchKind; disabled: boolean; onChoose: (hit: PopularHit) => void }) {
  const { data, error, pending } = useGet<PopularHit[]>(`/popular?kind=${category}`)
  const hits = pending ? undefined : data
  if (error || hits?.length === 0) {
    return <Empty title="Что оцениваем?" description="Найдите запись по названию и поставьте от 1 до 10." />
  }
  return (
    <SectionList>
      <SectionList.Item header={POPULAR_LABEL[category]}>
        <div className="tiles" aria-busy={!hits}>
          {hits
            ? hits.map((hit) => (
                <button key={hit.token} type="button" disabled={disabled} onClick={() => onChoose(hit)}>
                  <span className="poster">
                    <Cover item={hit} />
                    {hit.myScore !== null && <span className="poster-score"><Score value={hit.myScore} /></span>}
                  </span>
                  <Text as="span" className="tile-title" variant="footnote" weight="medium">{hit.title}</Text>
                  <Text as="span" className="hint tile-text" variant="caption2" weight="regular">
                    {/* The year, the artist or the author; there is no room for the rest. */}
                    {seriesLabel(category, { ...hit, subtitle: hit.subtitle.split(' · ')[0] })}
                  </Text>
                </button>
              ))
            : Array.from({ length: 9 }, (_, i) => (
                <span key={i}>
                  <span className={`cover skeleton${category === 'music' ? ' cover-square' : ''}`} />
                  <span className="skeleton skeleton-line" />
                  <span className="skeleton skeleton-line" />
                </span>
              ))}
        </div>
      </SectionList.Item>
    </SectionList>
  )
}

const CATEGORIES = Object.keys(SEARCH_LABEL) as (keyof typeof SEARCH_LABEL)[]
const FIRST_HITS = 30
/** No search turns up more than this. */
const MAX_HITS = 300
const SCREEN_KINDS = ['movie', 'tv'] as const

/** Find something in a catalogue (or type it in) and score it. */
export function AddScreen({ me, open, list, draft }: ScreenProps & Omit<Extract<Screen, { name: 'add' }>, 'name'>) {
  const [category, setCategory] = useState<SearchKind>(draft?.category ?? list?.kind ?? (me.searchable.includes('movie') ? 'screen' : 'music'))
  const [screenKind, setScreenKind] = useState<(typeof SCREEN_KINDS)[number]>('movie')
  /** What a hand-typed entry becomes. */
  const kind: Kind = category === 'screen' ? screenKind : category
  const [text, setText] = useState(draft?.text ?? '')
  const [limit, setLimit] = useState(draft?.limit ?? FIRST_HITS)
  const [subtitle, setSubtitle] = useState('')
  const [chosen, setChosen] = useState<RateTarget | null>(null)
  const input = useRef<HTMLInputElement>(null)
  const { busy, run } = useAction()
  const snackbar = useSnackbar()

  const typed = text.trim()
  const query = useDebounced(typed, 350)
  const canSearch = me.searchable.includes(kind)
  const results = useGet<SearchHit[]>(`/search?${new URLSearchParams({ kind: category, q: canSearch ? query : '', limit: String(limit) })}`)
  /** More of the same is on its way, and what is already there stays. */
  const growing = results.pending && query === typed && limit > FIRST_HITS && !!results.data?.length
  const waiting = canSearch && typed.length > 1 && !growing && (results.pending || query !== typed)
  // Hits kept from the previous query are fine while typing, but not under another category.
  const hits = canSearch && typed.length > 1 ? (results.data ?? []).filter((h) => (category === 'screen' ? h.kind === 'movie' || h.kind === 'tv' : h.kind === category)) : []

  const choose = (ref: ItemRef) => run(async () => setChosen({ item: await api<MyItem>('POST', '/items', ref), addTo: list?.id }))
  const clear = () => {
    setText('')
    setSubtitle('')
  }

  return (
    <>
      {list && <Text as="p" className="hint subtitle" variant="subheadline1" weight="regular">В список «{list.title}»</Text>}
      {!list?.kind && (
        <Tabs aria-label="Категория" scrollable tabs={CATEGORIES.map((k) => SEARCH_LABEL[k])} activeTabIndex={CATEGORIES.indexOf(category as keyof typeof SEARCH_LABEL)} onChange={(i) => {
          setCategory(CATEGORIES[i])
          setLimit(FIRST_HITS)
        }} />
      )}
      <div className="search">
        <TextField
          ref={input}
          type="search"
          label={SEARCH_HINT[category]}
          value={text}
          onChange={(next) => {
            setText(next)
            setLimit(FIRST_HITS)
          }}
          onClear={() => {
            clear()
            input.current?.focus()
          }}
          backgroundColor="section"
          enterKeyHint="search"
          autoComplete="off"
          autoFocus={!!list && !draft}
          maxLength={200}
        />
      </div>
      <div aria-busy={waiting}>
        {!typed && canSearch && <PopularGrid category={category} disabled={busy} onChoose={(hit) => choose({ token: hit.token })} />}
        {!typed && !canSearch && <Empty title="Впишите название" description="Поиска по этой категории нет, но добавить можно что угодно." />}
        {results.error && canSearch && !waiting && typed && <Empty title="Поиск не ответил" description={results.error} />}
        {hits.length > 0 && (
          <SectionList>
            <SectionList.Item>
              {hits.map((hit) => (
                <Cell
                  key={hit.token}
                  as="button"
                  type="button"
                  disabled={busy}
                  onClick={() => choose({ token: hit.token })}
                  start={<Cover item={hit} />}
                  end={<Cell.Part type="Chevron" />}
                >
                  <Cell.Text title={hit.title} description={seriesLabel(category, hit)} bold />
                </Cell>
              ))}
              {(growing || hits.length === limit) && limit < MAX_HITS && (
                <ActionCell title="Показать ещё" disabled={growing} onClick={() => setLimit(Math.min(MAX_HITS, limit + 50))} />
              )}
            </SectionList.Item>
          </SectionList>
        )}
        {waiting && !hits.length && <div className="loading" role="status" aria-label="Ищем"><Spinner size={28} /></div>}
        {typed && !waiting && (
          <form
            onSubmit={(e) => {
              e.preventDefault()
              choose({ manual: { kind, title: typed, subtitle: subtitle.trim() } })
            }}
          >
            <SectionList>
              <SectionList.Item header={hits.length ? 'Нет в результатах?' : canSearch ? 'Ничего не нашлось' : 'Новая запись'}>
                <Cell start={<Cover item={{ kind, title: typed, cover: null }} />}>
                  <Cell.Text title={typed} description={KIND_LABEL[kind]} bold />
                </Cell>
                {category === 'screen' && (
                  <Tabs aria-label="Что это" tabs={['Фильм', 'Сериал']} activeTabIndex={SCREEN_KINDS.indexOf(screenKind)} onChange={(i) => setScreenKind(SCREEN_KINDS[i])} />
                )}
                <div className="pad buttons manual">
                  <TextField label={`${SUBTITLE_HINT[kind]} (необязательно)`} value={subtitle} onChange={setSubtitle} maxLength={200} autoComplete="off" />
                  <RegularButton
                    variant="tinted"
                    label="Добавить вручную"
                    isFill
                    disabled={busy}
                    onClick={() => choose({ manual: { kind, title: typed, subtitle: subtitle.trim() } })}
                  />
                </div>
              </SectionList.Item>
            </SectionList>
          </form>
        )}
      </div>
      {canSearch && (kind === 'movie' || kind === 'tv') && <TmdbCredit />}
      <RateSheet
        target={chosen}
        onClose={() => setChosen(null)}
        onDetails={(item) => open({ ...itemScreen(item), addTo: list?.id }, { name: 'add', list, draft: { category, text, limit } })}
        onSaved={(item) => {
          snackbar.show({ title: `«${item.title}» сохранено` })
          clear()
        }}
      />
    </>
  )
}

export function PeopleScreen({ me, open }: ScreenProps) {
  const [text, setText] = useState('')
  const query = useDebounced(text.trim(), 300)
  const { data: people, error, reload } = useGet<UserCard[]>(`/users?${new URLSearchParams({ q: query })}`)
  const invite = deepLink(me, `u_${me.user.id}`)

  return (
    <>
      <div className="search">
        <TextField
          type="search"
          label="Имя или @username"
          value={text}
          onChange={setText}
          onClear={() => setText('')}
          backgroundColor="section"
          autoComplete="off"
          maxLength={64}
        />
      </div>
      {!people ? (
        <Pending error={error} onRetry={reload} />
      ) : people.length ? (
        <SectionList>
          <SectionList.Item header={query ? undefined : 'Подписки'}>
            {people.map((p) => (
              <Cell key={p.id} as="button" type="button" start={<Avatar user={p} />} end={<Cell.Part type="Chevron" />} onClick={() => open({ name: 'user', id: p.id })}>
                <Cell.Text
                  title={handleOf(p)}
                  description={`${p.ratings} ${plural(p.ratings, RATINGS)}`}
                  bold
                />
              </Cell>
            ))}
          </SectionList.Item>
        </SectionList>
      ) : (
        <Empty
          title={query ? 'Никого не нашли' : 'Кого ищете?'}
          description={query ? 'Возможно, человек ещё не открывал Shortlist.' : 'Введите имя или @username. Те, на кого вы подпишетесь, останутся здесь.'}
        >
          {query && invite && (
            <RegularButton variant="filled" label="Позвать в Shortlist" isFill onClick={() => share(invite, 'Смотри мои топы и собирай свои в Shortlist')} />
          )}
        </Empty>
      )}
    </>
  )
}
