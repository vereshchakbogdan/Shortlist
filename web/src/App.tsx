import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import type { Kind, ListDetail, Me, MyItem, SearchKind } from '../../shared/types.ts'
import { useGet } from './api.ts'
import { FeedScreen, ReviewScreen, WantsScreen } from './feed.tsx'
import { FeedTabIcon, ProfileTabIcon } from './icons.tsx'
import { PanelHeader, TabBar } from './kit'
import { ItemScreen } from './item.tsx'
import { AddScreen, ListScreen, PeopleScreen, ProfileScreen, TopScreen } from './screens.tsx'
import { startParam } from './telegram.ts'
import { KIND_LABEL, WANTED } from './text.ts'
import { Pending } from './ui.tsx'

export type Screen =
  | { name: 'me' }
  | { name: 'feed' }
  | { name: 'add'; list?: Pick<ListDetail, 'id' | 'title' | 'kind'>; draft?: { category: SearchKind; text: string; limit: number } }
  | { name: 'item'; id: string; preview?: MyItem; addTo?: string; removeFrom?: string }
  | { name: 'people' }
  | { name: 'user'; id: string }
  | { name: 'list'; id: string }
  | { name: 'review'; userId: string; itemId: string }
  | { name: 'wants'; userId: string }
  | { name: 'top'; userId: string; userName: string; kind: Kind }

/** What the bar at the bottom opens: the two root screens, and scoring something in between. */
const TABS = [
  { label: 'Лента', icon: <FeedTabIcon />, screen: { name: 'feed' } },
  { label: 'Оценить', icon: <span className="plus" />, className: 'tab-create', screen: { name: 'add' } },
  { label: 'Профиль', icon: <ProfileTabIcon />, screen: { name: 'me' } },
] satisfies { label: string; icon: ReactNode; className?: string; screen: Screen }[]
const TAB_ITEMS = TABS.map(({ screen, ...tab }) => tab)

/** The name next to the back arrow; profiles and lists carry their own big one instead. */
function barTitle(screen: Screen) {
  if (screen.name === 'add') return screen.list ? 'Добавить' : 'Оценить'
  if (screen.name === 'people') return 'Люди'
  if (screen.name === 'review') return 'Отзыв'
  if (screen.name === 'wants') return WANTED
  if (screen.name === 'top') return KIND_LABEL[screen.kind]
}

/** Deep links look like `u_<user id>`, `l_<list id>` and `i_<item id>`. */
function initialStack(): Screen[] {
  const id = startParam?.slice(2)
  if (id && startParam?.startsWith('u_')) return [{ name: 'feed' }, { name: 'user', id }]
  if (id && startParam?.startsWith('l_')) return [{ name: 'feed' }, { name: 'list', id }]
  if (id && startParam?.startsWith('i_')) return [{ name: 'feed' }, { name: 'item', id }]
  return [{ name: 'feed' }]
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

  const open = (next: Screen, back = screen) => {
    scrolls.current[depth - 1] = window.scrollY
    scrolls.current[depth] = 0
    setStack([...stack.slice(0, -1), back, next.name === 'user' && next.id === me.user.id ? { name: 'me' } : next])
  }
  const openTab = (next: Screen) => {
    if (next.name === 'add') return open(next)
    scrolls.current = []
    setStack([next])
  }
  const leave = () => setStack((s) => s.slice(0, -1))

  // Going back lands where the person left off; tapping the open tab again goes to its top.
  useLayoutEffect(() => {
    window.scrollTo({ top: scrolls.current[depth - 1] ?? 0, behavior: 'instant' })
  }, [stack, depth])

  const props = { me, open }
  const key = JSON.stringify(screen)
  const title = barTitle(screen)
  return (
    <>
      {depth > 1 && (
        <PanelHeader pin="sticky" left={<PanelHeader.BackIcon />} onLeft={leave}>
          {title && <span role="heading" aria-level={1}>{title}</span>}
        </PanelHeader>
      )}
      <main className={depth > 1 ? 'under-bar' : 'over-tabs'}>
        {screen.name === 'me' && <ProfileScreen key={key} {...props} userId={me.user.id} />}
        {screen.name === 'feed' && <FeedScreen key={key} {...props} />}
        {screen.name === 'user' && <ProfileScreen key={key} {...props} userId={screen.id} />}
        {screen.name === 'add' && <AddScreen key={key} {...props} list={screen.list} draft={screen.draft} />}
        {screen.name === 'people' && <PeopleScreen key={key} {...props} />}
        {screen.name === 'list' && <ListScreen key={key} {...props} id={screen.id} onDeleted={leave} />}
        {screen.name === 'item' && <ItemScreen key={key} {...props} {...screen} onRemoved={leave} />}
        {screen.name === 'review' && <ReviewScreen key={key} {...props} {...screen} />}
        {screen.name === 'wants' && <WantsScreen key={key} {...props} {...screen} />}
        {screen.name === 'top' && <TopScreen key={key} {...props} {...screen} isMe={screen.userId === me.user.id} />}
      </main>
      {depth === 1 && (
        <nav className="tabs">
          <TabBar tabs={TAB_ITEMS} defaultIndex={TABS.findIndex((t) => t.screen.name === screen.name)} onChange={(i) => openTab(TABS[i].screen)} />
        </nav>
      )}
    </>
  )
}
