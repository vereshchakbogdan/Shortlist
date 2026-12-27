import { useState, type ReactNode } from 'react'
import type { Item, User } from '../../shared/types.ts'
import {
  Badge, Cell, ImageAvatar, InitialsAvatar, RegularButton, SectionList, Skeleton, SkeletonBlock, StartView, useSnackbar, WarningIcon,
} from './kit'
import { haptic } from './telegram.ts'

export function Cover({ item }: { item: Pick<Item, 'kind' | 'title' | 'cover'> }) {
  const [broken, setBroken] = useState<string | null>(null)
  const square = item.kind === 'music' || item.kind === 'game' || item.kind === 'other'
  return (
    <span className={square ? 'cover cover-square' : 'cover'} aria-hidden="true">
      {item.cover && broken !== item.cover ? (
        <img src={item.cover} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setBroken(item.cover)} />
      ) : (
        [...item.title][0]?.toUpperCase()
      )}
    </span>
  )
}

export function Avatar({ user, size }: { user: User; size?: number }) {
  // The kit picks the colour by number, so the same person always gets the same one.
  const colour = [...user.id].reduce((sum, ch) => sum + ch.charCodeAt(0), 0)
  return (
    <span aria-hidden="true">
      <ImageAvatar src={user.photo} size={size} fallback={<InitialsAvatar name={user.name} userId={colour} size={size} />} />
    </span>
  )
}

export function Score({ value }: { value: number | null }) {
  if (value === null) return <span className="hint" aria-label="Без оценки">–</span>
  return (
    <Badge
      variant={value >= 9 ? 'filled' : value >= 7 ? 'tinted' : 'gray'}
      apple={{ variant: 'body', weight: 'semibold', rounded: true }}
      material={{ variant: 'body', weight: 'medium' }}
      className="score"
      // An inline colour: the kit's type styles would reset one set by the badge itself.
      style={value >= 9 ? { color: 'var(--tg-theme-button-text-color)' } : value >= 7 ? { color: 'var(--tg-theme-accent-text-color)' } : {}}
      aria-label={`Оценка: ${value}`}
    >
      {value}
    </Badge>
  )
}

export function Empty({ title, description, children }: { title: string; description?: string; children?: ReactNode }) {
  return (
    <div className="empty">
      <StartView title={title} description={description} />
      {children && <div className="empty-actions">{children}</div>}
    </div>
  )
}

/** Stands in for a screen until its data arrives, or explains why it did not. */
export function Pending({ error, onRetry }: { error?: string; onRetry: () => void }) {
  if (error) {
    return (
      <Empty title="Не получилось загрузить" description={error}>
        <RegularButton variant="filled" label="Повторить" onClick={onRetry} isFill />
      </Empty>
    )
  }
  return (
    <div role="status" aria-label="Загрузка">
      <Skeleton>
        <SectionList>
          <SectionList.Item>
            {[14, 10, 17, 12, 15].map((width) => (
              <Cell key={width} start={<SkeletonBlock className="cover" />}>
                <Cell.Text title={width} description={8} />
              </Cell>
            ))}
          </SectionList.Item>
        </SectionList>
      </Skeleton>
    </div>
  )
}

/** Runs a change, reporting failure to the person. Resolves to whether it worked. */
export function useAction() {
  const [busy, setBusy] = useState(false)
  const snackbar = useSnackbar()
  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true)
    try {
      await fn()
      haptic.notify('success')
      return true
    } catch (e) {
      snackbar.show({ type: 'error', position: 'top', icon: <WarningIcon />, title: (e as Error).message })
      return false
    } finally {
      setBusy(false)
    }
  }
  return { busy, run }
}
