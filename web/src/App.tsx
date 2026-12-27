import { useLayoutEffect, useRef, useState } from 'react'
import type { Kind, Me } from '../../shared/types.ts'
import { useGet } from './api.ts'
import { ListScreen, PeopleScreen, ProfileScreen, TopScreen } from './screens.tsx'
import { AddSheet } from './sheets.tsx'
import { goBack, hasNativeBack, startParam, useBack } from './telegram.ts'
import { Icon, Pending } from './ui.tsx'

export type Screen =
  | { name: 'me' }
  | { name: 'people' }
  | { name: 'user'; id: string }
  | { name: 'list'; id: string }
  | { name: 'top'; userId: string; userName: string; kind: Kind }

/** Deep links look like `u_<user id>` and `l_<list id>`. */
function initialStack(): Screen[] {
  const id = startParam?.slice(2)
  if (id && startParam?.startsWith('u_')) return [{ name: 'me' }, { name: 'user', id }]
  if (id && startParam?.startsWith('l_')) return [{ name: 'me' }, { name: 'list', id }]
  return [{ name: 'me' }]
}

export function App() {
  const { data: me, error, reload } = useGet<Me>('/me')
  if (!me) return <main><Pending error={error} onRetry={reload} /></main>
  return <Shell me={me} />
}

function Shell({ me }: { me: Me }) {
  const [stack, setStack] = useState(initialStack)
  const [adding, setAdding] = useState(false)
  const scrolls = useRef<number[]>([])
  const depth = stack.length
  const screen = stack[depth - 1]

  const open = (next: Screen) => {
    scrolls.current[depth - 1] = window.scrollY
    scrolls.current[depth] = 0
    setStack([...stack, next.name === 'user' && next.id === me.user.id ? { name: 'me' } : next])
  }
  const openTab = (next: Screen) => {
    scrolls.current = []
    setStack([next])
  }
  useBack(() => setStack((s) => s.slice(0, -1)), depth > 1)

  // Going back lands where the person left off.
  useLayoutEffect(() => {
    window.scrollTo(0, scrolls.current[depth - 1] ?? 0)
  }, [screen, depth])

  const props = { me, open }
  const key = JSON.stringify(screen)
  return (
    <>
      <main>
        {depth > 1 && !hasNativeBack && (
          <button type="button" className="icon-button back" aria-label="Назад" onClick={goBack}><Icon name="back" /></button>
        )}
        {screen.name === 'me' && <ProfileScreen key={key} {...props} userId={me.user.id} onAdd={() => setAdding(true)} />}
        {screen.name === 'user' && <ProfileScreen key={key} {...props} userId={screen.id} onAdd={() => setAdding(true)} />}
        {screen.name === 'people' && <PeopleScreen key={key} {...props} />}
        {screen.name === 'list' && <ListScreen key={key} {...props} id={screen.id} />}
        {screen.name === 'top' && <TopScreen key={key} {...screen} isMe={screen.userId === me.user.id} />}
      </main>
      <nav className="tabs">
        <button type="button" aria-current={stack[0].name === 'me' ? 'page' : undefined} onClick={() => openTab({ name: 'me' })}>
          <Icon name="person" /> Профиль
        </button>
        <button type="button" className="tab-add" onClick={() => setAdding(true)}>
          <Icon name="plus" /> Оценить
        </button>
        <button type="button" aria-current={stack[0].name === 'people' ? 'page' : undefined} onClick={() => openTab({ name: 'people' })}>
          <Icon name="people" /> Люди
        </button>
      </nav>
      {adding && <AddSheet searchable={me.searchable} onClose={() => setAdding(false)} />}
    </>
  )
}
