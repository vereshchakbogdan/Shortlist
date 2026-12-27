import { useLayoutEffect, useRef, useState } from 'react'
import type { Kind, ListDetail, Me } from '../../shared/types.ts'
import { useGet } from './api.ts'
import { PeopleTabIcon, ProfileTabIcon, RateTabIcon } from './icons.tsx'
import { PanelHeader, TabBar } from './kit'
import { AddScreen, ListScreen, PeopleScreen, ProfileScreen, TopScreen } from './screens.tsx'
import { goBack, hasNativeBack, startParam, useBack } from './telegram.ts'
import { Pending } from './ui.tsx'

export type Screen =
  | { name: 'me' }
  | { name: 'add'; list?: Pick<ListDetail, 'id' | 'title' | 'kind'> }
  | { name: 'people' }
  | { name: 'user'; id: string }
  | { name: 'list'; id: string }
  | { name: 'top'; userId: string; userName: string; kind: Kind }

const TABS = [
  { screen: { name: 'me' }, label: 'Профиль', icon: <ProfileTabIcon /> },
  { screen: { name: 'add' }, label: 'Оценить', icon: <RateTabIcon /> },
  { screen: { name: 'people' }, label: 'Люди', icon: <PeopleTabIcon /> },
] satisfies { screen: Screen; label: string; icon: unknown }[]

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
  const leave = () => setStack((s) => s.slice(0, -1))
  useBack(leave, depth > 1)

  // Going back lands where the person left off.
  useLayoutEffect(() => {
    window.scrollTo({ top: scrolls.current[depth - 1] ?? 0, behavior: 'instant' })
  }, [screen, depth])

  const props = { me, open }
  const key = JSON.stringify(screen)
  const onAdd = () => openTab({ name: 'add' })
  return (
    <>
      {depth > 1 && !hasNativeBack && <PanelHeader pin="sticky" left={<PanelHeader.BackIcon />} onLeft={goBack} />}
      <main>
        {screen.name === 'me' && <ProfileScreen key={key} {...props} userId={me.user.id} onAdd={onAdd} />}
        {screen.name === 'user' && <ProfileScreen key={key} {...props} userId={screen.id} onAdd={onAdd} />}
        {screen.name === 'add' && <AddScreen key={key} me={me} list={screen.list} />}
        {screen.name === 'people' && <PeopleScreen key={key} {...props} />}
        {screen.name === 'list' && <ListScreen key={key} {...props} id={screen.id} onDeleted={leave} />}
        {screen.name === 'top' && <TopScreen key={key} {...screen} isMe={screen.userId === me.user.id} />}
      </main>
      <nav className="tabs">
        <TabBar tabs={TABS.map(({ label, icon }) => ({ label, icon }))} defaultIndex={TABS.findIndex((t) => t.screen.name === stack[0].name)} onChange={(i) => openTab(TABS[i].screen)} />
      </nav>
    </>
  )
}
