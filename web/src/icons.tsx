// Icons the UI kit does not have, drawn to its 36 grid for buttons.
const Round = ({ cut }: { cut: string }) => (
  <svg viewBox="0 0 36 36" width="36" height="36" aria-hidden="true">
    <path fillRule="evenodd" d={`M3.86 18a14.14 14.14 0 1 1 28.28 0a14.14 14.14 0 1 1-28.28 0Z${cut}`} />
  </svg>
)

export const RateIcon = () => <Round cut="M18.00 10.00L20.29 15.44L26.18 15.94L21.71 19.81L23.05 25.56L18.00 22.50L12.95 25.56L14.29 19.81L9.82 15.94L15.71 15.44Z" />
export const FollowedIcon = () => <Round cut="M10.86 19.04L16.14 24.32L25.38 14.10A1.05 1.05 0 0 0 23.82 12.70L16.06 21.28L12.34 17.56A1.05 1.05 0 0 0 10.86 19.04Z" />
export const SettingsIcon = () => <Round cut="M10.2 18a1.8 1.8 0 1 0 3.6 0a1.8 1.8 0 1 0-3.6 0ZM16.2 18a1.8 1.8 0 1 0 3.6 0a1.8 1.8 0 1 0-3.6 0ZM22.2 18a1.8 1.8 0 1 0 3.6 0a1.8 1.8 0 1 0-3.6 0Z" />

const Tab = ({ d }: { d: string }) => (
  <svg viewBox="0 0 40 32" width="40" height="32" aria-hidden="true">
    <path d={d} />
  </svg>
)

export const ProfileTabIcon = () => <Tab d="M20 15.5a6 6 0 1 0 0-12a6 6 0 0 0 0 12ZM20 17.8c-6.2 0-11 3.2-11 7.4c0 2.1 1.5 3.3 3.6 3.3h14.8c2.1 0 3.6-1.2 3.6-3.3c0-4.2-4.8-7.4-11-7.4Z" />
export const FeedTabIcon = () => <Tab d="M12.5 4.5h15a3 3 0 0 1 3 3v3.5a3 3 0 0 1-3 3h-15a3 3 0 0 1-3-3V7.5a3 3 0 0 1 3-3ZM12.5 17h15a3 3 0 0 1 3 3v3.5a3 3 0 0 1-3 3h-15a3 3 0 0 1-3-3V20a3 3 0 0 1 3-3Z" />

export const GripIcon = () => (
  <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true">
    <path d="M4 8h16M4 12h16M4 16h16" />
  </svg>
)
