import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import type { Item, User } from '../../shared/types.ts'
import {
  Cell, ImageAvatar, InitialsAvatar, RegularButton, SectionList, Skeleton, SkeletonBlock, StartView, Text, useSnackbar, WarningIcon,
} from './kit'
import { LaurelIcon } from './icons.tsx'
import { haptic } from './telegram.ts'

/** These are slow to serve, so our server keeps copies. */
const OPEN_LIBRARY = /^https:\/\/covers\.openlibrary\.org\/b\/id\/(\d+)-M(?=\.jpg$)/

export function Cover({ item }: { item: Pick<Item, 'kind' | 'title' | 'cover'> }) {
  const [broken, setBroken] = useState<string | null>(null)
  const [shown, setShown] = useState<string | null>(null)
  const square = item.kind === 'music' || item.kind === 'game' || item.kind === 'other'
  const cover = item.cover !== broken && item.cover
  const waiting = cover && cover !== shown
  return (
    <span className={`cover${square ? ' cover-square' : ''}${waiting ? ' skeleton' : ''}`} aria-hidden="true">
      {cover ? (
        <img
          // A picture from the browser's cache can be ready before the load event has a listener.
          ref={(img) => void (img?.complete && img.naturalWidth && setShown(cover))}
          src={cover.replace(OPEN_LIBRARY, '/covers/$1')}
          alt=""
          loading="lazy"
          referrerPolicy="no-referrer"
          onLoad={() => setShown(cover)}
          onError={() => setBroken(cover)}
        />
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

const MEDALS: Record<number, string> = { 10: 'gold', 9: 'silver', 8: 'bronze' }

/** A score framed by a laurel wreath, coloured for the top three marks. */
export function Score({ value }: { value: number | null }) {
  if (value === null) return <span className="hint" aria-label="Без оценки">–</span>
  return (
    <span className="score" data-medal={MEDALS[value]} role="img" aria-label={`Оценка: ${value}`}>
      <LaurelIcon />
      <b>{value}</b>
      <LaurelIcon />
    </span>
  )
}

/** Long text cut to five lines, with a button for the rest. */
export function Clamped({ text }: { text: string }) {
  const ref = useRef<HTMLDivElement>(null)
  const [long, setLong] = useState(false)
  const [open, setOpen] = useState(false)
  useLayoutEffect(() => {
    // Unfolded, it always fits.
    if (!open) setLong(ref.current!.scrollHeight > ref.current!.clientHeight + 1)
  }, [text, open])
  return (
    <>
      <div ref={ref} className={open ? 'clamped' : 'clamped clamped-short'}>
        <Text as="span" variant="body" weight="regular">{text}</Text>
      </div>
      {long && (
        <button type="button" className="more" aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? 'Свернуть' : 'Читать дальше'}
        </button>
      )}
    </>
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
