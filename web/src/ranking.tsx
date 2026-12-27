import { closestCenter, DndContext, KeyboardSensor, PointerSensor, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core'
import { arrayMove, SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import type { RankedItem } from '../../shared/types.ts'
import { GripIcon } from './icons.tsx'
import { Cell } from './kit'
import { haptic } from './telegram.ts'
import { Cover, Score } from './ui.tsx'

interface RowProps {
  item: RankedItem
  /** Its place in a chart; left out where the order means nothing. */
  rank?: number
  mine: boolean
  onOpen: (item: RankedItem) => void
}

export function Row({ item, rank, mine, onOpen }: RowProps) {
  const lines = [item.subtitle, item.note].filter(Boolean)
  return (
    <Cell
      as="button"
      type="button"
      onClick={() => onOpen(item)}
      start={<>{rank && <span className="rank">{rank}</span>}<Cover item={item} /></>}
      end={<Cell.End label={<Score value={item.score} />} caption={!mine && item.myScore !== null ? `у вас ${item.myScore}` : undefined} />}
    >
      <Cell.Text title={item.title} description={lines[0]} caption={lines[1]} bold />
    </Cell>
  )
}

function SortableRow(props: RowProps) {
  const s = useSortable({ id: props.item.id })
  return (
    <li
      ref={s.setNodeRef}
      className={s.isDragging ? 'sortable dragging' : 'sortable'}
      style={{ transform: CSS.Translate.toString(s.transform), transition: s.transition }}
    >
      {/* Before the row, because the kit draws no separator under a row that ends its container. */}
      <button type="button" className="grip" ref={s.setActivatorNodeRef} {...s.attributes} {...s.listeners} aria-label={`Переместить «${props.item.title}»`}>
        <GripIcon />
      </button>
      <Row {...props} />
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
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      // Its hidden announcements would otherwise count as rows after the last one.
      accessibility={{ container: document.body }}
      onDragStart={haptic.tick}
      onDragEnd={onDragEnd}
    >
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
