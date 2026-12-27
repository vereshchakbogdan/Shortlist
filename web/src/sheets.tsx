import { useEffect, useRef, useState, type PointerEvent } from 'react'
import {
  KINDS, type ItemRef, type Kind, type ListChoice, type ListDetail, type MyItem, type SearchHit, type Sort, type User,
  type Visibility,
} from '../../shared/types.ts'
import { api, refresh, useGet } from './api.ts'
import { confirmAction, haptic } from './telegram.ts'
import { KIND_LABEL, SCORE_WORD, SEARCH_HINT, SUBTITLE_HINT, VISIBILITY_LABEL } from './text.ts'
import { Chips, Cover, Icon, Sheet, useAction } from './ui.tsx'

const KIND_OPTIONS = KINDS.map((k) => ({ value: k, label: KIND_LABEL[k] }))

function ScorePicker({ value, onChange }: { value: number | null; onChange: (v: number) => void }) {
  const set = (v: number) => {
    const next = Math.min(10, Math.max(1, v))
    if (next === value) return
    haptic.tick()
    onChange(next)
  }
  const fromPointer = (e: PointerEvent<HTMLDivElement>) => {
    const box = e.currentTarget.getBoundingClientRect()
    set(Math.ceil(((e.clientX - box.left) / box.width) * 10))
  }
  return (
    <div className="picker">
      <p className="picker-value">
        <span className="picker-number">{value ?? '–'}</span>
        <span>{SCORE_WORD[value ?? 0]}</span>
      </p>
      <div
        className="picker-bars"
        role="slider"
        tabIndex={0}
        aria-label="Оценка"
        aria-valuemin={1}
        aria-valuemax={10}
        aria-valuenow={value ?? undefined}
        aria-valuetext={value ? `${value}, ${SCORE_WORD[value]}` : SCORE_WORD[0]}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId)
          fromPointer(e)
        }}
        onPointerMove={(e) => e.currentTarget.hasPointerCapture(e.pointerId) && fromPointer(e)}
        onKeyDown={(e) => {
          const step = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key]
          if (!step) return
          e.preventDefault()
          set((value ?? 0) + step)
        }}
      >
        {Array.from({ length: 10 }, (_, i) => (
          <span key={i} className="picker-bar" data-on={value !== null && i < value} data-top={i >= 8}>
            <i style={{ height: `${28 + i * 8}%` }} />
          </span>
        ))}
      </div>
    </div>
  )
}

/** Score, note and list membership of one item. Nothing is saved until the button is pressed. */
export function RateSheet({ item, addTo, onClose, onSaved }: {
  item: MyItem
  /** A list to tick in advance, when the item is being added from that list. */
  addTo?: string
  onClose: () => void
  onSaved?: () => void
}) {
  const [score, setScore] = useState(item.myScore)
  const [note, setNote] = useState(item.myNote)
  const [toggled, setToggled] = useState<string[]>([])
  const { data: lists } = useGet<ListChoice[]>(`/items/${item.id}/lists`)
  const { busy, run } = useAction()

  const isIn = (l: ListChoice) => (l.has || l.id === addTo) !== toggled.includes(l.id)
  const changedLists = lists?.filter((l) => isIn(l) !== l.has) ?? []
  const ratingChanged = score !== item.myScore || (score !== null && note.trim() !== item.myNote)

  const save = () =>
    run(async () => {
      if (ratingChanged) {
        if (score === null) await api('DELETE', `/ratings/${item.id}`)
        else await api('PUT', `/ratings/${item.id}`, { score, note })
      }
      for (const l of changedLists) {
        if (l.has) await api('DELETE', `/lists/${l.id}/items/${item.id}`)
        else await api('POST', `/lists/${l.id}/items`, { id: item.id })
      }
    }).then((ok) => {
      refresh()
      if (!ok) return
      haptic.success()
      onClose()
      onSaved?.()
    })

  return (
    <Sheet title="Ваша оценка" onClose={onClose}>
      <div className="sheet-item">
        <Cover item={item} />
        <div>
          <p className="row-title">{item.title}</p>
          <p className="muted">{item.subtitle}</p>
        </div>
      </div>
      <ScorePicker value={score} onChange={setScore} />
      {score !== null && (
        <>
          <label className="field">
            <span>Заметка</span>
            <textarea rows={2} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Почему именно столько" />
          </label>
          <button type="button" className="link" onClick={() => setScore(null)}>Убрать оценку</button>
        </>
      )}
      {!!lists?.length && (
        <fieldset className="field">
          <legend>В списках</legend>
          <div className="chips chips-wrap">
            {lists.map((l) => (
              <button
                key={l.id}
                type="button"
                className="chip"
                aria-pressed={isIn(l)}
                onClick={() => setToggled((t) => (t.includes(l.id) ? t.filter((id) => id !== l.id) : [...t, l.id]))}
              >
                {isIn(l) && <Icon name="check" />}
                {l.title}
              </button>
            ))}
          </div>
        </fieldset>
      )}
      <button type="button" className="button button-main" disabled={busy || (!ratingChanged && !changedLists.length)} onClick={save}>
        Сохранить
      </button>
    </Sheet>
  )
}

function useDebounced<T>(value: T, ms: number) {
  const [settled, setSettled] = useState(value)
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), ms)
    return () => clearTimeout(timer)
  }, [value, ms])
  return settled
}

/** Find something in a catalogue (or type it in) and score it. */
export function AddSheet({ list, searchable, onClose }: {
  list?: Pick<ListDetail, 'id' | 'kind'>
  searchable: Kind[]
  onClose: () => void
}) {
  const [kind, setKind] = useState<Kind>(list?.kind ?? (searchable.includes('movie') ? 'movie' : 'music'))
  const [text, setText] = useState('')
  const [subtitle, setSubtitle] = useState('')
  const [chosen, setChosen] = useState<MyItem | null>(null)
  const [saved, setSaved] = useState<string | null>(null)
  const input = useRef<HTMLInputElement>(null)
  const { busy, run } = useAction()

  const query = useDebounced(text.trim(), 350)
  const canSearch = searchable.includes(kind)
  const results = useGet<SearchHit[]>(`/search?${new URLSearchParams({ kind, q: canSearch ? query : '' })}`)
  const waiting = canSearch && text.trim().length > 1 && (results.pending || query !== text.trim())
  // Hits kept from the previous query are fine while typing, but not under another category.
  const hits = canSearch && text.trim().length > 1 ? (results.data ?? []).filter((h) => h.kind === kind) : []

  const choose = (ref: ItemRef) => run(async () => setChosen(await api<MyItem>('POST', '/items', ref)))

  return (
    <Sheet title={list ? 'Добавить в список' : 'Оценить'} onClose={onClose} tall>
      {!list?.kind && <Chips label="Категория" options={KIND_OPTIONS} value={kind} onChange={setKind} />}
      <label className="search">
        <Icon name="search" />
        <input
          ref={input}
          autoFocus
          type="search"
          enterKeyHint="search"
          autoComplete="off"
          maxLength={200}
          aria-label={SEARCH_HINT[kind]}
          placeholder={SEARCH_HINT[kind]}
          value={text}
          onChange={(e) => {
            setText(e.target.value)
            setSaved(null)
          }}
        />
      </label>
      <div className="results" aria-busy={waiting}>
        {saved && !text && <p className="muted" role="status">«{saved}» сохранено. Можно искать дальше.</p>}
        {results.error && canSearch && !waiting && <p className="muted" role="alert">{results.error}</p>}
        <ul className="rows">
          {hits.map((hit) => (
            <li key={hit.token}>
              <button type="button" className="row" disabled={busy} onClick={() => choose({ token: hit.token })}>
                <Cover item={hit} />
                <span className="row-text">
                  <span className="row-title">{hit.title}</span>
                  <span className="muted">{hit.subtitle}</span>
                </span>
                <Icon name="plus" />
              </button>
            </li>
          ))}
        </ul>
        {waiting && !hits.length && <div className="spinner" role="status" aria-label="Ищем" />}
        {text.trim() && !waiting && (
          <form
            className="manual"
            onSubmit={(e) => {
              e.preventDefault()
              choose({ manual: { kind, title: text.trim(), subtitle: subtitle.trim() } })
            }}
          >
            <p>{hits.length ? 'Нет в результатах?' : canSearch ? 'Ничего не нашлось.' : 'Для этой категории поиска нет.'} Добавьте вручную:</p>
            <p className="row-title">{text.trim()}</p>
            <input
              className="input"
              maxLength={200}
              value={subtitle}
              onChange={(e) => setSubtitle(e.target.value)}
              aria-label={SUBTITLE_HINT[kind]}
              placeholder={`${SUBTITLE_HINT[kind]} (необязательно)`}
            />
            <button className="button" disabled={busy}>Добавить вручную</button>
          </form>
        )}
      </div>
      {chosen && (
        <RateSheet
          item={chosen}
          addTo={list?.id}
          onClose={() => setChosen(null)}
          onSaved={() => {
            setSaved(chosen.title)
            setText('')
            setSubtitle('')
            input.current?.focus()
          }}
        />
      )}
    </Sheet>
  )
}

const VISIBILITY_NOTE: Record<Visibility, string> = {
  public: 'Список виден в вашем профиле.',
  link: 'В профиле списка нет, открыть его можно только по ссылке.',
  private: 'Список видите только вы. Оценки из него тоже скрыты.',
}

const SORT_OPTIONS: { value: Sort; label: string }[] = [
  { value: 'score', label: 'По оценкам' },
  { value: 'manual', label: 'Свой порядок' },
]

export function ListSheet({ list, onClose, onDone }: {
  /** The list to edit; omit to create one. */
  list?: ListDetail
  onClose: () => void
  onDone: (result: { created?: string; deleted?: boolean }) => void
}) {
  const [title, setTitle] = useState(list?.title ?? '')
  const [description, setDescription] = useState(list?.description ?? '')
  const [kind, setKind] = useState<Kind | null>(list?.kind ?? null)
  const [visibility, setVisibility] = useState<Visibility>(list?.visibility ?? 'public')
  const [sort, setSort] = useState<Sort>(list?.sort ?? 'score')
  const { busy, run } = useAction()

  const finish = (result: { created?: string; deleted?: boolean }) => {
    haptic.success()
    refresh()
    onClose()
    onDone(result)
  }

  const save = () =>
    run(async () => {
      const input = { title, description, kind, visibility, sort }
      if (list) {
        await api('PATCH', `/lists/${list.id}`, input)
        finish({})
      } else {
        finish({ created: (await api<{ id: string }>('POST', '/lists', input)).id })
      }
    })

  const remove = async () => {
    if (!(await confirmAction(`Удалить список «${list!.title}»? Оценки останутся.`))) return
    await run(async () => {
      await api('DELETE', `/lists/${list!.id}`)
      finish({ deleted: true })
    })
  }

  return (
    <Sheet title={list ? 'Настройки списка' : 'Новый список'} onClose={onClose}>
      <form
        className="form"
        onSubmit={(e) => {
          e.preventDefault()
          save()
        }}
      >
        <label className="field">
          <span>Название</span>
          <input className="input" required autoFocus={!list} maxLength={80} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Фильмы для дождливого вечера" />
        </label>
        <label className="field">
          <span>Описание</span>
          <textarea rows={2} maxLength={500} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Необязательно" />
        </label>
        <div className="field">
          <span>Что в списке</span>
          <Chips label="Что в списке" options={[{ value: null, label: 'Всё подряд' }, ...KIND_OPTIONS]} value={kind} onChange={setKind} />
        </div>
        <div className="field">
          <span>Порядок</span>
          <Chips label="Порядок" options={SORT_OPTIONS} value={sort} onChange={setSort} />
        </div>
        <div className="field">
          <span>Кому видно</span>
          <Chips
            label="Кому видно"
            options={(['public', 'link', 'private'] as const).map((v) => ({ value: v, label: VISIBILITY_LABEL[v] }))}
            value={visibility}
            onChange={setVisibility}
          />
          <p className="muted">{VISIBILITY_NOTE[visibility]}</p>
        </div>
        <button className="button button-main" disabled={busy || !title.trim()}>{list ? 'Сохранить' : 'Создать список'}</button>
        {list && <button type="button" className="link link-danger" disabled={busy} onClick={remove}>Удалить список</button>}
      </form>
    </Sheet>
  )
}

export function BioSheet({ user, onClose }: { user: User; onClose: () => void }) {
  const [bio, setBio] = useState(user.bio)
  const { busy, run } = useAction()
  return (
    <Sheet title="О себе" onClose={onClose}>
      <form
        className="form"
        onSubmit={(e) => {
          e.preventDefault()
          run(async () => {
            await api('PATCH', '/me', { bio })
            refresh()
            onClose()
          })
        }}
      >
        <label className="field">
          <span>Пара слов о вкусах</span>
          <textarea autoFocus rows={3} maxLength={160} value={bio} onChange={(e) => setBio(e.target.value)} />
        </label>
        <button className="button button-main" disabled={busy}>Сохранить</button>
      </form>
    </Sheet>
  )
}
