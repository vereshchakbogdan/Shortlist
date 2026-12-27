import { useEffect, useState } from 'react'
import type { Kind, ListDetail, ListSummary, Me, Profile, RankedItem, UserCard } from '../../shared/types.ts'
import { api, refresh, useGet } from './api.ts'
import type { Screen } from './App.tsx'
import { Ranking } from './ranking.tsx'
import { AddSheet, BioSheet, ListSheet, RateSheet } from './sheets.tsx'
import { goBack, haptic, share } from './telegram.ts'
import { ENTRIES, FOLLOWERS, KIND_LABEL, LISTS, plural, RATINGS, VISIBILITY_LABEL } from './text.ts'
import { Avatar, Chips, Cover, Empty, Icon, Pending, toast, useAction } from './ui.tsx'

interface ScreenProps {
  me: Me
  open: (screen: Screen) => void
}

const deepLink = (me: Me, param: string) => me.appLink && `${me.appLink}?startapp=${param}`

function ListCard({ list, onOpen }: { list: ListSummary; onOpen: () => void }) {
  const about = [
    `${list.count} ${plural(list.count, ENTRIES)}`,
    list.kind && KIND_LABEL[list.kind].toLowerCase(),
    list.visibility !== 'public' && VISIBILITY_LABEL[list.visibility].toLowerCase(),
  ]
  return (
    <button type="button" className="list-card" onClick={onOpen}>
      <span className="fan" data-count={list.covers.length}>
        {list.covers.map((c, i) => <Cover key={i} item={c} />)}
      </span>
      <span className="row-text">
        <span className="list-title">{list.title}</span>
        <span className="muted">{about.filter(Boolean).join(' · ')}</span>
      </span>
    </button>
  )
}

export function ProfileScreen({ me, open, userId, onAdd }: ScreenProps & { userId: string; onAdd: () => void }) {
  const { data: profile, error, reload } = useGet<Profile>(`/users/${userId}`)
  const [picked, setPicked] = useState<Kind | null>(null)
  const [rating, setRating] = useState<RankedItem | null>(null)
  const [sheet, setSheet] = useState<'list' | 'bio' | null>(null)
  const { busy, run } = useAction()
  if (!profile) return <Pending error={error} onRetry={reload} />

  const { user, mine, following, stats, tops, lists } = profile
  const top = tops.find((t) => t.kind === picked) ?? tops[0]
  const link = deepLink(me, `u_${user.id}`)

  const toggleFollow = () =>
    run(async () => {
      await api(following ? 'DELETE' : 'PUT', `/users/${user.id}/follow`)
      haptic.success()
      refresh()
    })

  return (
    <>
      <header className="profile">
        <Avatar user={user} large />
        <div className="profile-name">
          <h1>{user.name}</h1>
          {user.username && <p className="muted">@{user.username}</p>}
        </div>
        {(user.bio || mine) && (
          <p className="bio">
            {user.bio}{' '}
            {mine && (
              <button type="button" className="link" onClick={() => setSheet('bio')}>
                {user.bio ? 'Изменить' : 'Рассказать о своих вкусах'}
              </button>
            )}
          </p>
        )}
        <p className="stats">
          <span><b>{stats.ratings}</b> {plural(stats.ratings, RATINGS)}</span>
          <span><b>{stats.lists}</b> {plural(stats.lists, LISTS)}</span>
          <span><b>{stats.followers}</b> {plural(stats.followers, FOLLOWERS)}</span>
        </p>
        {(!mine || link) && (
          <div className="actions">
            {!mine && (
              <button type="button" className={`button ${following ? '' : 'button-main'}`} disabled={busy} onClick={toggleFollow}>
                {following ? 'Вы подписаны' : 'Подписаться'}
              </button>
            )}
            {link && (
              <button type="button" className="button" onClick={() => share(link, mine ? 'Мои топы в Shortlist' : `${user.name}: топы в Shortlist`)}>
                <Icon name="share" /> Поделиться
              </button>
            )}
          </div>
        )}
      </header>

      <section>
        <h2>Топ</h2>
        {top ? (
          <>
            {tops.length > 1 && (
              <Chips label="Категория" options={tops.map((t) => ({ value: t.kind, label: KIND_LABEL[t.kind] }))} value={top.kind} onChange={setPicked} />
            )}
            <Ranking items={top.items} mine={mine} onOpen={setRating} />
            {top.total > top.items.length && (
              <button type="button" className="button button-wide" onClick={() => open({ name: 'top', userId: user.id, userName: user.name, kind: top.kind })}>
                Весь топ, {top.total} {plural(top.total, ENTRIES)}
              </button>
            )}
          </>
        ) : mine ? (
          <Empty title="Здесь будет ваш топ">
            <p>Он сам соберётся из оценок: отдельно по фильмам, музыке, книгам и играм.</p>
            <button type="button" className="button button-main" onClick={onAdd}>Поставить первую оценку</button>
          </Empty>
        ) : (
          <Empty title="Оценок пока нет" />
        )}
      </section>

      <section>
        <div className="section-head">
          <h2>Списки</h2>
          {mine && (
            <button type="button" className="button button-small" onClick={() => setSheet('list')}>
              <Icon name="plus" /> Новый
            </button>
          )}
        </div>
        {lists.length ? (
          <ul className="rows">
            {lists.map((l) => (
              <li key={l.id}><ListCard list={l} onOpen={() => open({ name: 'list', id: l.id })} /></li>
            ))}
          </ul>
        ) : (
          <Empty title={mine ? 'Соберите первый список' : 'Открытых списков нет'}>
            {mine && <p>На любую тему: лучшее за год, что посмотреть с друзьями, альбомы в дорогу.</p>}
          </Empty>
        )}
      </section>

      {rating && <RateSheet item={rating} onClose={() => setRating(null)} />}
      {sheet === 'bio' && <BioSheet user={user} onClose={() => setSheet(null)} />}
      {sheet === 'list' && (
        <ListSheet onClose={() => setSheet(null)} onDone={({ created }) => created && open({ name: 'list', id: created })} />
      )}
    </>
  )
}

export function TopScreen({ userId, userName, kind, isMe }: { userId: string; userName: string; kind: Kind; isMe: boolean }) {
  const [limit, setLimit] = useState(50)
  const { data: items, error, pending, reload } = useGet<RankedItem[]>(`/users/${userId}/top/${kind}?limit=${limit}`)
  const [rating, setRating] = useState<RankedItem | null>(null)
  if (!items) return <Pending error={error} onRetry={reload} />
  return (
    <>
      <header className="list-head">
        <p className="muted">{isMe ? 'Мой топ' : userName}</p>
        <h1>{KIND_LABEL[kind]}</h1>
      </header>
      <Ranking items={items} mine={isMe} onOpen={setRating} />
      {(pending || items.length === limit) && limit < 1000 && (
        <button type="button" className="button button-wide" disabled={pending} onClick={() => setLimit(limit + 50)}>Показать ещё</button>
      )}
      {rating && <RateSheet item={rating} onClose={() => setRating(null)} />}
    </>
  )
}

export function ListScreen({ me, open, id }: ScreenProps & { id: string }) {
  const { data: list, error, reload, setData } = useGet<ListDetail>(`/lists/${id}`)
  const [rating, setRating] = useState<RankedItem | null>(null)
  const [sheet, setSheet] = useState<'add' | 'edit' | null>(null)
  if (!list) return <Pending error={error} onRetry={reload} />

  const { mine, items, owner } = list
  const link = list.visibility !== 'private' && deepLink(me, `l_${id}`)

  const reorder = (next: RankedItem[]) => {
    setData({ ...list, items: next })
    api('PUT', `/lists/${id}/order`, { itemIds: next.map((i) => i.id) }).catch((e: Error) => {
      toast(e.message)
      reload()
    })
  }

  return (
    <>
      <header className="list-head">
        <h1>{list.title}</h1>
        {list.description && <p>{list.description}</p>}
        <div className="byline">
          {mine ? (
            <span className="muted">{list.visibility === 'public' ? 'Виден всем' : VISIBILITY_LABEL[list.visibility]}</span>
          ) : (
            <button type="button" className="author" onClick={() => open({ name: 'user', id: owner.id })}>
              <Avatar user={owner} /> {owner.name}
            </button>
          )}
          <span className="muted">{items.length} {plural(items.length, ENTRIES)}</span>
        </div>
        {(mine || link) && (
          <div className="actions">
            {mine && (
              <button type="button" className="button button-main" onClick={() => setSheet('add')}>
                <Icon name="plus" /> Добавить
              </button>
            )}
            {link && (
              <button type="button" className="button" onClick={() => share(link, `Список «${list.title}»`)}>
                <Icon name="share" /> Поделиться
              </button>
            )}
            {mine && (
              <button type="button" className="button button-square" aria-label="Настройки списка" onClick={() => setSheet('edit')}>
                <Icon name="edit" />
              </button>
            )}
          </div>
        )}
      </header>
      {items.length ? (
        <Ranking items={items} mine={mine} onOpen={setRating} onReorder={mine && list.sort === 'manual' ? reorder : undefined} />
      ) : (
        <Empty title="В списке пусто">{mine && <p>Добавьте первую запись, и список начнёт собираться.</p>}</Empty>
      )}
      {rating && <RateSheet item={rating} onClose={() => setRating(null)} />}
      {sheet === 'add' && <AddSheet list={list} searchable={me.searchable} onClose={() => setSheet(null)} />}
      {sheet === 'edit' && (
        <ListSheet list={list} onClose={() => setSheet(null)} onDone={({ deleted }) => deleted && goBack()} />
      )}
    </>
  )
}

export function PeopleScreen({ me, open }: ScreenProps) {
  const [text, setText] = useState('')
  const [query, setQuery] = useState('')
  useEffect(() => {
    const timer = setTimeout(() => setQuery(text.trim()), 300)
    return () => clearTimeout(timer)
  }, [text])
  const { data: people, error, reload } = useGet<UserCard[]>(`/users?${new URLSearchParams({ q: query })}`)
  const invite = deepLink(me, `u_${me.user.id}`)

  return (
    <>
      <h1>Люди</h1>
      <label className="search">
        <Icon name="search" />
        <input type="search" autoComplete="off" maxLength={64} aria-label="Имя или @username" placeholder="Имя или @username" value={text} onChange={(e) => setText(e.target.value)} />
      </label>
      {!people ? (
        <Pending error={error} onRetry={reload} />
      ) : (
        <section>
          {!query && people.length > 0 && <h2>Подписки</h2>}
          <ul className="rows">
            {people.map((p) => (
              <li key={p.id}>
                <button type="button" className="row" onClick={() => open({ name: 'user', id: p.id })}>
                  <Avatar user={p} />
                  <span className="row-text">
                    <span className="row-title">{p.name}</span>
                    <span className="muted">
                      {[p.username && `@${p.username}`, `${p.ratings} ${plural(p.ratings, RATINGS)}`].filter(Boolean).join(' · ')}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
          {!people.length && (
            <Empty title={query ? 'Никого не нашли' : 'Подписок пока нет'}>
              <p>{query ? 'Возможно, человек ещё не открывал Shortlist.' : 'Найдите друзей по имени или позовите их сюда.'}</p>
              {invite && (
                <button type="button" className="button button-main" onClick={() => share(invite, 'Смотри мои топы и собирай свои в Shortlist')}>
                  Позвать друзей
                </button>
              )}
            </Empty>
          )}
        </section>
      )}
    </>
  )
}
