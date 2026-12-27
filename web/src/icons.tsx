// Icons the UI kit does not have, drawn to its 36 grid for buttons.
const Round = ({ cut }: { cut: string }) => (
  <svg viewBox="0 0 36 36" width="36" height="36" aria-hidden="true">
    <path fillRule="evenodd" d={`M3.86 18a14.14 14.14 0 1 1 28.28 0a14.14 14.14 0 1 1-28.28 0Z${cut}`} />
  </svg>
)

export const RateIcon = () => <Round cut="M18.00 10.00L20.29 15.44L26.18 15.94L21.71 19.81L23.05 25.56L18.00 22.50L12.95 25.56L14.29 19.81L9.82 15.94L15.71 15.44Z" />
export const FollowedIcon = () => <Round cut="M10.86 19.04L16.14 24.32L25.38 14.10A1.05 1.05 0 0 0 23.82 12.70L16.06 21.28L12.34 17.56A1.05 1.05 0 0 0 10.86 19.04Z" />
export const SettingsIcon = () => <Round cut="M10.2 18a1.8 1.8 0 1 0 3.6 0a1.8 1.8 0 1 0-3.6 0ZM16.2 18a1.8 1.8 0 1 0 3.6 0a1.8 1.8 0 1 0-3.6 0ZM22.2 18a1.8 1.8 0 1 0 3.6 0a1.8 1.8 0 1 0-3.6 0Z" />

export const GripIcon = () => (
  <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true">
    <path d="M4 8h16M4 12h16M4 16h16" />
  </svg>
)
