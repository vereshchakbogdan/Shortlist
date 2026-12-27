import { useState, type ReactNode } from 'react'
import {
  KINDS, SORTS, type Kind, type ListChoice, type ListDetail, type MyItem, type User,
} from '../../shared/types.ts'
import { api, refresh, useGet } from './api.ts'
import { Cell, DropdownMenu, ModalView, PanelHeader, RegularButton, SectionList, SegmentedControl, TextField, Wheel } from './kit'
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
  /** A list to tick in advance, when the item is being added from that list. */
  addTo?: string
}

/** Score, note and list membership of one item. Nothing is saved until a button is pressed. */
export function RateSheet({ target, onClose, onSaved }: {
  target: RateTarget | null
  onClose: () => void
  onSaved?: (item: MyItem) => void
}) {
  const shown = useLast(target)
  return (
    <Sheet title="Ваша оценка" isOpen={!!target} onClose={onClose}>
      {shown && <RateForm key={shown.item.id} {...shown} onClose={onClose} onSaved={onSaved} />}
    </Sheet>
  )
}

function RateForm({ item, addTo, onClose, onSaved }: RateTarget & { onClose: () => void; onSaved?: (item: MyItem) => void }) {
  const [score, setScore] = useState(item.myScore ?? 7)
  const [note, setNote] = useState(item.myNote)
  const [toggled, setToggled] = useState<string[]>([])
  const { data: lists } = useGet<ListChoice[]>(`/items/${item.id}/lists`)
  const { busy, run } = useAction()

  const rated = item.myScore !== null
  const isIn = (l: ListChoice) => (l.has || l.id === addTo) !== toggled.includes(l.id)
  const changedLists = lists?.filter((l) => isIn(l) !== l.has) ?? []

  const save = (rating: 'set' | 'keep' | 'remove') =>
    run(async () => {
      if (rating === 'set') await api('PUT', `/ratings/${item.id}`, { score, note })
      if (rating === 'remove') await api('DELETE', `/ratings/${item.id}`)
      for (const l of changedLists) {
        if (l.has) await api('DELETE', `/lists/${l.id}/items/${item.id}`)
        else await api('POST', `/lists/${l.id}/items`, { id: item.id })
      }
    }).then((ok) => {
      refresh()
      if (!ok) return
      onClose()
      onSaved?.(item)
    })

  return (
    <>
      <div>
        <Cell start={<Cover item={item} />}>
          <Cell.Text title={item.title} description={item.subtitle} bold />
        </Cell>
      </div>
      <div className="wheel">
        <Wheel value={score} onChange={setScore} max={10} suffix="" label="Оценка" valueText={`${score}, ${SCORE_WORD[score]}`} />
        <p className="wheel-word hint" aria-hidden="true">{SCORE_WORD[score]}</p>
      </div>
      <div className="pad">
        <TextField label="Заметка: почему именно столько" value={note} onChange={setNote} multiline maxLength={500} />
      </div>
      {!!lists?.length && (
        <div>
          {lists.map((l) => (
            <Cell.Switch
              key={l.id}
              value={isIn(l)}
              onChange={() => setToggled((t) => (t.includes(l.id) ? t.filter((id) => id !== l.id) : [...t, l.id]))}
            >
              <Cell.Text title={l.title} />
            </Cell.Switch>
          ))}
        </div>
      )}
      <div className="pad buttons">
        <RegularButton variant="filled" label={rated ? `Сохранить ${score}` : `Поставить ${score}`} isFill isLoading={busy} onClick={() => save('set')} />
        {rated ? (
          <RegularButton variant="gray" label="Убрать оценку" isFill disabled={busy} onClick={() => save('remove')} />
        ) : (
          changedLists.length > 0 && (
            <RegularButton variant="tinted" label="Сохранить без оценки" isFill disabled={busy} onClick={() => save('keep')} />
          )
        )}
      </div>
    </>
  )
}

const ANY_KIND = 'Всё подряд'
const KIND_ITEMS = [ANY_KIND, ...KINDS.map((k) => KIND_LABEL[k])]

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
              items={KIND_ITEMS}
              value={kindLabel}
              trigger={<Cell.Part type="Dropdown">{kindLabel}</Cell.Part>}
              onChange={(item) => setKind(KINDS.find((k) => KIND_LABEL[k] === item) ?? null)}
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
    <SectionList>
      <div className="buttons">
        <TextField label="Пара слов о вкусах" value={bio} onChange={setBio} multiline maxLength={160} backgroundColor="section" />
        <RegularButton variant="filled" label="Сохранить" isFill isLoading={busy} onClick={save} />
      </div>
    </SectionList>
  )
}
