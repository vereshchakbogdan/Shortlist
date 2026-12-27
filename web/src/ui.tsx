import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { Item, User } from '../../shared/types.ts'
import { haptic, useBack } from './telegram.ts'

const ICONS = {
  plus: 'M12 5v14M5 12h14',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  share: 'M12 15V4M8 7.5L12 3.5l4 4M5 12v6.5A1.5 1.5 0 006.5 20h11a1.5 1.5 0 001.5-1.5V12',
  edit: 'M4 20l1-4.5L16 4.5a1.8 1.8 0 012.5 0l1 1a1.8 1.8 0 010 2.5L8.5 19 4 20z',
  grip: 'M5 9h14M5 15h14',
  back: 'M14.5 5.5L8 12l6.5 6.5',
  close: 'M6 6l12 12M18 6L6 18',
  search: 'M10.5 17a6.5 6.5 0 100-13 6.5 6.5 0 000 13zM15.5 15.5L20 20',
  person: 'M12 12a4 4 0 100-8 4 4 0 000 8zM4.5 20c.6-3.6 3.6-5.5 7.5-5.5s6.9 1.9 7.5 5.5',
  people: 'M9 11.5a3.5 3.5 0 100-7 3.5 3.5 0 000 7zM2.5 19.5c.5-3.2 3-5 6.5-5s6 1.8 6.5 5M16 4.8a3.5 3.5 0 010 6.4M18 14.8c2 .7 3.2 2.3 3.5 4.7',
}

export function Icon({ name }: { name: keyof typeof ICONS }) {
  return (
    <svg className="icon" viewBox="0 0 24 24" aria-hidden="true">
      <path d={ICONS[name]} />
    </svg>
  )
}

export function Cover({ item, large }: { item: Pick<Item, 'kind' | 'title' | 'cover'>; large?: boolean }) {
  const [broken, setBroken] = useState<string | null>(null)
  const square = item.kind === 'music' || item.kind === 'game' || item.kind === 'other'
  return (
    <span className={`cover ${square ? 'cover-square' : ''} ${large ? 'cover-large' : ''}`} aria-hidden="true">
      {item.cover && broken !== item.cover ? (
        <img src={item.cover} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setBroken(item.cover)} />
      ) : (
        <span className="cover-letter">{[...item.title][0]?.toUpperCase()}</span>
      )}
    </span>
  )
}

export function Avatar({ user, large }: { user: User; large?: boolean }) {
  const [broken, setBroken] = useState(false)
  return (
    <span className={`avatar ${large ? 'avatar-large' : ''}`} aria-hidden="true">
      {user.photo && !broken ? <img src={user.photo} alt="" onError={() => setBroken(true)} /> : [...user.name][0]?.toUpperCase()}
    </span>
  )
}

export function Score({ value, label = 'Оценка' }: { value: number | null; label?: string }) {
  const tone = value === null ? 'none' : value >= 9 ? 'top' : value >= 7 ? 'good' : 'low'
  return (
    <span className={`score score-${tone}`} aria-label={value === null ? 'Без оценки' : `${label}: ${value}`}>
      {value ?? '–'}
    </span>
  )
}

export function Chips<T extends string | null>(props: {
  label: string
  options: { value: T; label: string }[]
  value: T
  onChange: (value: T) => void
}) {
  return (
    <div className="chips" role="radiogroup" aria-label={props.label}>
      {props.options.map((o) => (
        <button
          key={String(o.value)}
          type="button"
          role="radio"
          aria-checked={o.value === props.value}
          className="chip"
          onClick={() => {
            haptic.tick()
            props.onChange(o.value)
          }}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

/** A modal bottom sheet. Closes on back, Esc, the backdrop and the close button. */
export function Sheet({ title, onClose, tall, children }: {
  title: string
  onClose: () => void
  tall?: boolean
  children: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useBack(onClose)
  useEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    document.documentElement.classList.add('locked')
    return () => {
      dialog.close()
      if (!document.querySelector('dialog[open]')) document.documentElement.classList.remove('locked')
    }
  }, [])
  return (
    <dialog
      ref={ref}
      className={`sheet ${tall ? 'sheet-tall' : ''}`}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
      onClick={(e) => e.target === ref.current && onClose()}
    >
      <div className="sheet-body">
        <header className="sheet-head">
          <h2>{title}</h2>
          <button type="button" className="icon-button" aria-label="Закрыть" onClick={onClose}>
            <Icon name="close" />
          </button>
        </header>
        {children}
      </div>
    </dialog>
  )
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="empty">
      <p className="empty-title">{title}</p>
      {children}
    </div>
  )
}

/** Stands in for a screen until its data arrives, or explains why it did not. */
export function Pending({ error, onRetry }: { error?: string; onRetry: () => void }) {
  if (!error) return <div className="spinner" role="status" aria-label="Загрузка" />
  return (
    <Empty title={error}>
      <button type="button" className="button" onClick={onRetry}>Повторить</button>
    </Empty>
  )
}

let hideTimer: ReturnType<typeof setTimeout>

/** A short message above everything, open sheets included (hence the popover). */
export function toast(message: string) {
  let el = document.getElementById('toast')
  if (!el) {
    el = document.createElement('div')
    el.id = 'toast'
    el.popover = 'manual'
    el.setAttribute('role', 'status')
  }
  // Inside an open modal the rest of the page is inert, so the toast has to live in it.
  const host = [...document.querySelectorAll('dialog[open]')].at(-1) ?? document.body
  host.append(el)
  el.textContent = message
  el.showPopover()
  clearTimeout(hideTimer)
  hideTimer = setTimeout(() => el.isConnected && el.hidePopover(), 3500)
}

/** Runs a change, reporting failure to the person. Resolves to whether it worked. */
export function useAction() {
  const [busy, setBusy] = useState(false)
  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true)
    try {
      await fn()
      return true
    } catch (e) {
      haptic.error()
      toast((e as Error).message)
      return false
    } finally {
      setBusy(false)
    }
  }
  return { busy, run }
}
