import { useLayoutEffect, useRef, useState } from 'react'
import type { Kind, ListDetail, Me } from '../../shared/types.ts'
import { useGet } from './api.ts'
import { PanelHeader, SegmentedControl } from './kit'
import { AddScreen, FeedScreen, ListScreen, PeopleScreen, ProfileScreen, TopScreen } from './screens.tsx'
import { goBack, startParam, useBack } from './telegram.ts'
import { KIND_LABEL } from './text.ts'
import { Pending } from './ui.tsx'

export type Screen =
  | { name: 'me' }
  | { name: 'feed' }
  | { name: 'add'; list?: Pick<ListDetail, 'id' | 'title' | 'kind'> }
  | { name: 'people' }
  | { name: 'user'; id: string }
  | { name: 'list'; id: string }
  | { name: 'top'; userId: string; userName: string; kind: Kind }

/** The two screens everything else opens from. */
const ROOTS = [{ name: 'me' }, { name: 'feed' }] satisfies Screen[]

/** The name next to the back arrow; profiles and lists carry their own big one instead. */
function barTitle(screen: Screen) {
  if (screen.name === 'add') return screen.list ? 'Добавить' : 'Оценить'
  if (screen.name === 'people') return 'Люди'
  if (screen.name === 'top') return KIND_LABEL[screen.kind]
}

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
  const openRoot = (next: Screen) => {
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
  const title = barTitle(screen)
  return (
    <>
      {/* Telegram's own back button stays on too: without it Android's back gesture would close the app. */}
      {depth > 1 && (
        <PanelHeader pin="sticky" left={<PanelHeader.BackIcon />} onLeft={goBack}>
          {title && <span role="heading" aria-level={1}>{title}</span>}
        </PanelHeader>
      )}
      <main className={depth > 1 ? 'under-bar' : undefined}>
        {depth === 1 && (
          <nav className="roots">
            <SegmentedControl
              aria-label="Раздел"
              segments={['Профиль', 'Лента']}
              defaultIndex={ROOTS.findIndex((r) => r.name === screen.name)}
              onChange={(i) => openRoot(ROOTS[i])}
            />
          </nav>
        )}
        {screen.name === 'me' && <ProfileScreen key={key} {...props} userId={me.user.id} />}
        {screen.name === 'feed' && <FeedScreen key={key} {...props} />}
        {screen.name === 'user' && <ProfileScreen key={key} {...props} userId={screen.id} />}
        {screen.name === 'add' && <AddScreen key={key} me={me} list={screen.list} />}
        {screen.name === 'people' && <PeopleScreen key={key} {...props} />}
        {screen.name === 'list' && <ListScreen key={key} {...props} id={screen.id} onDeleted={leave} />}
        {screen.name === 'top' && <TopScreen key={key} {...screen} isMe={screen.userId === me.user.id} />}
      </main>
    </>
  )
}
