import { useState } from 'react'
import type { Item, ItemDetails, ItemPage } from '../../shared/types.ts'
import { useGet } from './api.ts'
import { Cell, RegularButton, SectionList, ShareIcon, Text } from './kit'
import { ActionCell, deepLink, Hero, TmdbCredit, type ScreenProps } from './screens.tsx'
import { RateSheet } from './sheets.tsx'
import { share } from './telegram.ts'
import { ago, handleOf, plural, RATINGS } from './text.ts'
import { Avatar, Cover, Pending, Score } from './ui.tsx'

const LONG_TEXT = 260
const FIRST_TRACKS = 5

const average = new Intl.NumberFormat('ru', { maximumFractionDigits: 1 })

/** What the catalogue tells: it can take seconds, so the rest of the page does not wait for it. */
function About({ item }: { item: Item }) {
  const { data, error, reload } = useGet<ItemDetails>(`/items/${item.id}/details`)
  const [open, setOpen] = useState(false)
  const [allTracks, setAllTracks] = useState(false)

  if (!data) {
    return (
      <SectionList.Item>
        {error ? (
          <ActionCell title="Описание не загрузилось. Повторить" onClick={reload} />
        ) : (
          <div className="about" role="status" aria-label="Загрузка описания">
            {[0, 1, 2, 3].map((i) => <span key={i} className="skeleton skeleton-line" />)}
          </div>
        )}
      </SectionList.Item>
    )
  }

  const { text, tracks } = data
  const facts = data.facts.filter((f) => f.value !== item.title)
  const long = text.length > LONG_TEXT
  const hidden = tracks.length - FIRST_TRACKS
  // One hidden track would take the place of the button that shows it.
  const shown = allTracks || hidden < 2 ? tracks : tracks.slice(0, FIRST_TRACKS)
  return (
    <>
      {(text || facts.length > 0) && (
        <SectionList.Item header={text ? 'Описание' : 'Подробности'}>
          <div className="about">
            {text && <Text as="p" className={long && !open ? 'about-text about-short' : 'about-text'} variant="body" weight="regular">{text}</Text>}
            {long && (
              <button type="button" className="more" aria-expanded={open} onClick={() => setOpen(!open)}>
                {open ? 'Свернуть' : 'Читать дальше'}
              </button>
            )}
            {facts.length > 0 && (
              <dl className="facts">
                {facts.map((f) => (
                  <div key={f.label}>
                    <dt className="hint">{f.label}</dt>
                    <dd>{f.value}</dd>
                  </div>
                ))}
              </dl>
            )}
          </div>
        </SectionList.Item>
      )}
      {tracks.length > 0 && (
        <SectionList.Item header="Треки">
          <ol className="tracks">
            {shown.map((t, i) => (
              <li key={i}>
                <span className="hint">{i + 1}</span>
                <span>{t.title}</span>
                <span className="hint">{t.length}</span>
              </li>
            ))}
          </ol>
          {shown.length < tracks.length && <ActionCell title={`Все треки: ${tracks.length}`} onClick={() => setAllTracks(true)} />}
        </SectionList.Item>
      )}
    </>
  )
}

/** One work: what it is, the viewer's score, and what others think. */
export function ItemScreen({ me, open, id, preview, addTo, removeFrom, onRemoved }: ScreenProps & {
  id: string
  /** What the previous screen already knew, to paint at once. */
  preview?: Item
  /** The list being filled, or the viewer's own list this was opened from. */
  addTo?: string
  removeFrom?: string
  onRemoved: () => void
}) {
  const [limit, setLimit] = useState(20)
  const { data: page, error, pending, reload } = useGet<ItemPage>(`/items/${id}?limit=${limit}`)
  const [rating, setRating] = useState(false)
  const item = page?.item ?? preview
  if (!item || (error && !page)) return <Pending error={error} onRetry={reload} />

  const mine = page?.item
  const link = deepLink(me, `i_${id}`)
  const details = [item.kind === 'tv' && 'Сериал', item.subtitle].filter(Boolean).join(' · ')
  return (
    <>
      <Hero
        picture={<span className="big-cover"><Cover item={item} /></span>}
        title={item.title}
        details={details}
        corner={link && (
          <button type="button" className="corner" aria-label="Поделиться" onClick={() => share(link, `«${item.title}» в Shortlist`)}>
            <ShareIcon />
          </button>
        )}
      >
        {mine?.myScore === null && <RegularButton variant="filled" label="Оценить" isFill onClick={() => setRating(true)} />}
      </Hero>
      <SectionList>
        {mine && mine.myScore !== null && (
          <SectionList.Item>
            <button type="button" className="feed-card opinion" onClick={() => setRating(true)}>
              <span className="feed-text">
                <Text as="span" variant="body" weight="medium">Ваша оценка</Text>
                {mine.myPrivate && <Text as="span" className="hint" variant="subheadline2" weight="regular">Приватная</Text>}
                {mine.myNote && <Text as="span" className="feed-note" variant="subheadline1" weight="regular">{mine.myNote}</Text>}
                <Text as="span" className="accent" variant="subheadline2" weight="regular">Изменить</Text>
              </span>
              <Score value={mine.myScore} />
            </button>
          </SectionList.Item>
        )}
        <About item={item} />
        {page && page.ratings.length > 0 && (
          <SectionList.Item header={`В Shortlist: ${average.format(page.average!)} из 10 · ${page.count} ${plural(page.count, RATINGS)}`}>
            {page.ratings.map(({ user, at, score, note }) => (
              <button key={user.id} type="button" className="feed-card opinion" onClick={() => open({ name: 'user', id: user.id })}>
                <Avatar user={user} size={40} />
                <span className="feed-text">
                  <Text as="span" variant="body" weight="medium">{handleOf(user)}</Text>
                  <Text as="span" className="hint" variant="subheadline2" weight="regular">{ago(at)}</Text>
                  {note && <Text as="span" className="feed-note" variant="subheadline1" weight="regular">{note}</Text>}
                </span>
                <Score value={score} />
              </button>
            ))}
            {(pending || page.ratings.length === limit) && limit < 1000 && (
              <ActionCell title="Показать ещё" disabled={pending} onClick={() => setLimit(limit + 50)} />
            )}
          </SectionList.Item>
        )}
        {page && !page.ratings.length && (
          <SectionList.Item>
            <Cell>
              <Cell.Text title="Других оценок пока нет" description={link ? 'Поделитесь страницей и сравните мнения.' : undefined} />
            </Cell>
          </SectionList.Item>
        )}
      </SectionList>
      {(item.kind === 'movie' || item.kind === 'tv') && me.searchable.includes('movie') && <TmdbCredit />}
      <RateSheet
        target={rating && mine ? { item: mine, addTo, removeFrom } : null}
        onClose={() => setRating(false)}
        onRemoved={onRemoved}
      />
    </>
  )
}
