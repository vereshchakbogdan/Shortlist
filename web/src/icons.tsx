// Icons the UI kit does not have, drawn to its grids: 36 for buttons, 40×32 for the tab bar.
const Round = ({ cut }: { cut: string }) => (
  <svg viewBox="0 0 36 36" width="36" height="36" aria-hidden="true">
    <path fillRule="evenodd" d={`M3.86 18a14.14 14.14 0 1 1 28.28 0a14.14 14.14 0 1 1-28.28 0Z${cut}`} />
  </svg>
)

const Tab = ({ d }: { d: string }) => (
  <svg viewBox="0 0 40 32" width="40" height="32" aria-hidden="true">
    <path d={d} />
  </svg>
)

export const FollowedIcon = () => <Round cut="M10.86 19.04L16.14 24.32L25.38 14.10A1.05 1.05 0 0 0 23.82 12.70L16.06 21.28L12.34 17.56A1.05 1.05 0 0 0 10.86 19.04Z" />
export const SettingsIcon = () => <Round cut="M10.2 18a1.8 1.8 0 1 0 3.6 0a1.8 1.8 0 1 0-3.6 0ZM16.2 18a1.8 1.8 0 1 0 3.6 0a1.8 1.8 0 1 0-3.6 0ZM22.2 18a1.8 1.8 0 1 0 3.6 0a1.8 1.8 0 1 0-3.6 0Z" />

export const GripIcon = () => (
  <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true">
    <path d="M4 8h16M4 12h16M4 16h16" />
  </svg>
)

export const ProfileTabIcon = () => <Tab d="M20 15.5a6 6 0 1 0 0-12a6 6 0 0 0 0 12ZM20 17.8c-6.2 0-11 3.2-11 7.4c0 2.1 1.5 3.3 3.6 3.3h14.8c2.1 0 3.6-1.2 3.6-3.3c0-4.2-4.8-7.4-11-7.4Z" />
export const RateTabIcon = () => <Tab d="M18.3 4.6c.7-1.5 2.7-1.5 3.4 0l2.9 6.1l6.7.9c1.6.2 2.2 2.2 1 3.3l-4.9 4.6l1.2 6.7c.3 1.6-1.4 2.8-2.8 2l-5.8-3.2l-5.9 3.2c-1.4.8-3-.4-2.7-2l1.2-6.7l-4.9-4.6c-1.2-1.1-.6-3.1 1-3.3l6.7-.9Z" />
export const PeopleTabIcon = () => <Tab d="M15.5 15.5a5.3 5.3 0 1 0 0-10.6a5.3 5.3 0 0 0 0 10.6ZM15.5 17.6c-5.5 0-9.8 2.9-9.8 6.6c0 1.9 1.3 3 3.2 3h13.2c1.9 0 3.2-1.1 3.2-3c0-3.7-4.3-6.6-9.8-6.6ZM26.5 15.7a4.3 4.3 0 1 0 0-8.6a4.3 4.3 0 0 0 0 8.6ZM25.3 17.7c1.7 1.6 2.6 3.8 2.6 6.3c0 1.2-.3 2.3-.8 3.2h5c1.7 0 2.8-1 2.8-2.7c0-3.7-3.7-6.9-8.4-6.9c-.4 0-.8 0-1.2.1Z" />
