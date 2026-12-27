import { closestCenter, DndContext, KeyboardSensor, PointerSensor, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core'
import { arrayMove, SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import type { ReactNode } from 'react'
import type { RankedItem } from '../../shared/types.ts'
import { haptic } from './telegram.ts'
import { Cover, Icon, Score } from './ui.tsx'

interface RowProps {
  item: RankedItem
  rank: number
  mine: boolean
  onOpen: (item: RankedItem) => void
  handle?: ReactNode
}

function Row({ item, rank, mine, onOpen, handle }: RowProps) {
  const first = rank === 1
  return (
    <div className={`rank-row ${first ? 'rank-first' : ''}`}>
      <button type="button" className="row" onClick={() => onOpen(item)}>
        <span className="rank">{rank}</span>
        <Cover item={item} large={first} />
        <span className="row-text">
          <span className="row-title">{first ? <mark>{item.title}</mark> : item.title}</span>
          {item.subtitle && <span className="muted">{item.subtitle}</span>}
          {item.note && <span className="note">{item.note}</span>}
        </span>
        <span className="row-scores">
          <Score value={item.score} />
          {!mine && item.myScore !== null && <span className="my-score">у вас {item.myScore}</span>}
        </span>
      </button>
      {handle}
    </div>
  )
}

function SortableRow(props: RowProps) {
  const s = useSortable({ id: props.item.id })
  return (
    <li
      ref={s.setNodeRef}
      className={s.isDragging ? 'dragging' : undefined}
      style={{ transform: CSS.Translate.toString(s.transform), transition: s.transition }}
    >
      <Row
        {...props}
        handle={
          <button type="button" className="icon-button grip" ref={s.setActivatorNodeRef} {...s.attributes} {...s.listeners} aria-label={`Переместить «${props.item.title}»`}>
            <Icon name="grip" />
          </button>
        }
      />
    </li>
  )
}

/** A numbered chart. With `onReorder` its rows can be dragged by the handle. */
export function Ranking({ items, mine, onOpen, onReorder }: {
  items: RankedItem[]
  mine: boolean
  onOpen: (item: RankedItem) => void
  onReorder?: (items: RankedItem[]) => void
}) {
  const sensors = useSensors(
    useSensor(PointerSensor),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )
  if (!onReorder) {
    return (
      <ol className="rows">
        {items.map((item, i) => (
          <li key={item.id}><Row item={item} rank={i + 1} mine={mine} onOpen={onOpen} /></li>
        ))}
      </ol>
    )
  }

  const onDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return
    const index = (id: unknown) => items.findIndex((i) => i.id === id)
    haptic.tick()
    onReorder(arrayMove(items, index(active.id), index(over.id)))
  }
  return (
    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragStart={haptic.tick} onDragEnd={onDragEnd}>
      <SortableContext items={items} strategy={verticalListSortingStrategy}>
        <ol className="rows">
          {items.map((item, i) => (
            <SortableRow key={item.id} item={item} rank={i + 1} mine={mine} onOpen={onOpen} />
          ))}
        </ol>
      </SortableContext>
    </DndContext>
  )
}
