import { useState, type ReactNode } from 'react'
import {
  KINDS, SORTS, type Kind, type ListDetail, type MyItem, type User,
} from '../../shared/types.ts'
import { api, refresh } from './api.ts'
import { Cell, DropdownMenu, ModalView, PanelHeader, RegularButton, SegmentedControl, TextField, Wheel } from './kit'
import { confirmAction } from './telegram.ts'
import { KIND_LABEL, SCORE_WORD } from './text.ts'
import { Cover, useAction } from './ui.tsx'

function Sheet({ title, isOpen, onClose, children }: { title: string; isOpen: boolean; onClose: () => void; children: ReactNode }) {
  return (
    <ModalView isOpen={isOpen} onClose={onClose} aria-label={title}>
      <PanelHeader left={<PanelHeader.CloseIcon />} onLeft={onClose}>{title}</PanelHeader>
      <div className="sheet">{children}</div>
    </ModalView>
  )
}

/** Keeps the last value while the sheet that shows it slides away. */
function useLast<T>(value: T | null) {
  const [last, setLast] = useState(value)
  if (value !== null && value !== last) setLast(value)
  return value ?? last
}

export interface RateTarget {
  item: MyItem
  /** The list being filled: saving puts the item there. */
  addTo?: string
  /** The viewer's own list the item was opened from, to offer taking it out. */
  removeFrom?: string
}

/** Score and note of one item. Nothing is saved until a button is pressed. */
interface RateEvents {
  onClose: () => void
  onSaved?: (item: MyItem) => void
  /** The item was taken out of the list it was opened from. */
  onRemoved?: () => void
  /** Offers the item's own page. */
  onDetails?: (item: MyItem) => void
}

export function RateSheet({ target, ...events }: RateEvents & { target: RateTarget | null }) {
  const shown = useLast(target)
  return (
    <Sheet title="Ваша оценка" isOpen={!!target} onClose={events.onClose}>
      {shown && <RateForm key={shown.item.id} {...shown} {...events} />}
    </Sheet>
  )
}

function RateForm({ item, addTo, removeFrom, onClose, onSaved, onRemoved, onDetails }: RateTarget & RateEvents) {
  const [score, setScore] = useState(item.myScore ?? 7)
  const [note, setNote] = useState(item.myNote)
  const [isPrivate, setPrivate] = useState(item.myPrivate)
  const { busy, run } = useAction()

  const rated = item.myScore !== null

  const finish = (changes: () => Promise<unknown>, then: ((item: MyItem) => void) | undefined = onSaved) =>
    run(changes).then((ok) => {
      refresh()
      if (!ok) return
      onClose()
      then?.(item)
    })
  const save = (rating: 'set' | 'keep' | 'remove') =>
    finish(async () => {
      if (rating === 'set') await api('PUT', `/ratings/${item.id}`, { score, note, isPrivate })
      if (rating === 'remove') await api('DELETE', `/ratings/${item.id}`)
      if (addTo) await api('POST', `/lists/${addTo}/items`, { id: item.id })
    })

  return (
    <>
      <div>
        {onDetails ? (
          <Cell as="button" type="button" start={<Cover item={item} />} end={<Cell.Part type="Chevron" />} onClick={() => onDetails(item)}>
            <Cell.Text title={item.title} description={item.subtitle} caption="Подробнее" bold />
          </Cell>
        ) : (
          <Cell start={<Cover item={item} />}>
            <Cell.Text title={item.title} description={item.subtitle} bold />
          </Cell>
        )}
      </div>
      <div className="wheel">
        <Wheel value={score} onChange={setScore} max={10} suffix="" label="Оценка" valueText={`${score}, ${SCORE_WORD[score]}`} />
        <p className="wheel-word hint" aria-hidden="true">{SCORE_WORD[score]}</p>
      </div>
      <div className="pad">
        <TextField label="Заметка: почему именно столько" value={note} onChange={setNote} multiline maxLength={500} />
      </div>
      <div>
        <Cell.Switch value={isPrivate} onChange={() => setPrivate((on) => !on)}>
          <Cell.Text title="Сделать приватной" description="Её увидите только вы" />
        </Cell.Switch>
      </div>
      <div className="pad buttons">
        <RegularButton variant="filled" label={rated ? `Сохранить ${score}` : `Поставить ${score}`} isFill isLoading={busy} onClick={() => save('set')} />
        {rated ? (
          <RegularButton variant="gray" label="Убрать оценку" isFill disabled={busy} onClick={() => save('remove')} />
        ) : (
          addTo && <RegularButton variant="tinted" label="Добавить без оценки" isFill disabled={busy} onClick={() => save('keep')} />
        )}
        {removeFrom && (
          <RegularButton
            variant="gray"
            label="Убрать из списка"
            isFill
            disabled={busy}
            onClick={() => finish(() => api('DELETE', `/lists/${removeFrom}/items/${item.id}`), onRemoved)}
          />
        )}
      </div>
    </>
  )
}

const ANY_KIND = 'Всё подряд'

type ListResult = { created?: string; deleted?: boolean }

/** Creates a list, or edits the given one. */
export function ListSheet({ isOpen, list, onClose, onDone }: {
  isOpen: boolean
  list?: ListDetail
  onClose: () => void
  onDone?: (result: ListResult) => void
}) {
  return (
    <Sheet title={list ? 'Настройки списка' : 'Новый список'} isOpen={isOpen} onClose={onClose}>
      <ListForm
        list={list}
        onDone={(result) => {
          onClose()
          refresh()
          onDone?.(result)
        }}
      />
    </Sheet>
  )
}

function ListForm({ list, onDone }: { list?: ListDetail; onDone: (result: ListResult) => void }) {
  const [title, setTitle] = useState(list?.title ?? '')
  const [description, setDescription] = useState(list?.description ?? '')
  const [kind, setKind] = useState<Kind | null>(list?.kind ?? null)
  const [isPrivate, setPrivate] = useState(list?.visibility === 'private')
  const [sort, setSort] = useState(list?.sort ?? 'score')
  const { busy, run } = useAction()
  // Games are no longer offered, but a list that is already about them can stay so.
  const kinds = KINDS.filter((k) => k !== 'game' || list?.kind === 'game')
  const kindLabel = kind ? KIND_LABEL[kind] : ANY_KIND
  const ready = !!title.trim() && !busy

  const save = () =>
    run(async () => {
      const input = { title, description, kind, visibility: isPrivate ? 'private' : 'public', sort }
      if (list) {
        await api('PATCH', `/lists/${list.id}`, input)
        onDone({})
      } else {
        onDone({ created: (await api<{ id: string }>('POST', '/lists', input)).id })
      }
    })

  const remove = async () => {
    if (!(await confirmAction(`Удалить список «${list!.title}»? Оценки останутся.`))) return
    await run(async () => {
      await api('DELETE', `/lists/${list!.id}`)
      onDone({ deleted: true })
    })
  }

  return (
    <form
      className="sheet-form"
      onSubmit={(e) => {
        e.preventDefault()
        if (ready) save()
      }}
    >
      <div className="pad buttons">
        <TextField label="Название списка" value={title} onChange={setTitle} maxLength={80} autoComplete="off" />
        <TextField label="Описание" value={description} onChange={setDescription} multiline maxLength={500} />
      </div>
      <div>
        <Cell
          end={
            <DropdownMenu
              items={[ANY_KIND, ...kinds.map((k) => KIND_LABEL[k])]}
              value={kindLabel}
              trigger={<Cell.Part type="Dropdown">{kindLabel}</Cell.Part>}
              onChange={(item) => setKind(kinds.find((k) => KIND_LABEL[k] === item) ?? null)}
            />
          }
        >
          <Cell.Text title="Что в списке" />
        </Cell>
      </div>
      <div className="pad choice">
        <span className="hint">Порядок</span>
        <SegmentedControl aria-label="Порядок" segments={['По оценкам', 'Свой']} defaultIndex={SORTS.indexOf(sort)} onChange={(i) => setSort(SORTS[i])} />
      </div>
      <div>
        <Cell.Switch value={isPrivate} onChange={() => setPrivate((on) => !on)}>
          <Cell.Text
            title="Сделать приватным"
            description={isPrivate ? 'Его и оценки из него видите только вы' : 'Сейчас список виден всем'}
          />
        </Cell.Switch>
      </div>
      <div className="pad buttons">
        <RegularButton variant="filled" label={list ? 'Сохранить' : 'Создать список'} isFill isLoading={busy} disabled={!ready} onClick={() => ready && save()} />
        {list && (
          <span className="danger">
            <RegularButton variant="gray" label="Удалить список" isFill disabled={busy} onClick={remove} />
          </span>
        )}
      </div>
    </form>
  )
}

export function BioSheet({ isOpen, user, onClose }: { isOpen: boolean; user: User; onClose: () => void }) {
  return (
    <Sheet title="О себе" isOpen={isOpen} onClose={onClose}>
      <BioForm user={user} onClose={onClose} />
    </Sheet>
  )
}

function BioForm({ user, onClose }: { user: User; onClose: () => void }) {
  const [bio, setBio] = useState(user.bio)
  const { busy, run } = useAction()
  const save = () =>
    run(async () => {
      await api('PATCH', '/me', { bio })
      refresh()
      onClose()
    })
  return (
    <div className="pad buttons">
      <TextField label="Пара слов о вкусах" value={bio} onChange={setBio} multiline maxLength={160} />
      <RegularButton variant="filled" label="Сохранить" isFill isLoading={busy} onClick={save} />
    </div>
  )
}
