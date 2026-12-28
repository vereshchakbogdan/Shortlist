// Icons the UI kit does not have, drawn to its 36 grid for buttons.
const Round = ({ cut }: { cut: string }) => (
  <svg viewBox="0 0 36 36" width="36" height="36" aria-hidden="true">
    <path fillRule="evenodd" d={`M3.86 18a14.14 14.14 0 1 1 28.28 0a14.14 14.14 0 1 1-28.28 0Z${cut}`} />
  </svg>
)

export const FollowedIcon = () => <Round cut="M10.86 19.04L16.14 24.32L25.38 14.10A1.05 1.05 0 0 0 23.82 12.70L16.06 21.28L12.34 17.56A1.05 1.05 0 0 0 10.86 19.04Z" />
export const SettingsIcon = () => <Round cut="M10.2 18a1.8 1.8 0 1 0 3.6 0a1.8 1.8 0 1 0-3.6 0ZM16.2 18a1.8 1.8 0 1 0 3.6 0a1.8 1.8 0 1 0-3.6 0ZM22.2 18a1.8 1.8 0 1 0 3.6 0a1.8 1.8 0 1 0-3.6 0Z" />

const Tab = ({ d }: { d: string }) => (
  <svg viewBox="0 0 40 32" width="40" height="32" aria-hidden="true">
    <path d={d} />
  </svg>
)

export const ProfileTabIcon = () => <Tab d="M20 15.5a6 6 0 1 0 0-12a6 6 0 0 0 0 12ZM20 17.8c-6.2 0-11 3.2-11 7.4c0 2.1 1.5 3.3 3.6 3.3h14.8c2.1 0 3.6-1.2 3.6-3.3c0-4.2-4.8-7.4-11-7.4Z" />
export const FeedTabIcon = () => <Tab d="M12.5 4.5h15a3 3 0 0 1 3 3v3.5a3 3 0 0 1-3 3h-15a3 3 0 0 1-3-3V7.5a3 3 0 0 1 3-3ZM12.5 17h15a3 3 0 0 1 3 3v3.5a3 3 0 0 1-3 3h-15a3 3 0 0 1-3-3V20a3 3 0 0 1 3-3Z" />

/** Half of a laurel wreath; the right half is this one mirrored. */
export const LaurelIcon = () => (
  <svg viewBox="0 1.5 16 32" aria-hidden="true">
    <path fill="currentColor" d="M13.9 30.5Q10.7 33.7 5.8 31.8Q9.8 28.4 13.9 30.5ZM12.7 30.2Q8.9 29.5 8.5 25.1Q12.8 26.3 12.7 30.2ZM9.0 27.9Q4.7 29.7 1.3 25.6Q6.4 24.1 9.0 27.9ZM8.1 27.1Q4.8 25.0 6.5 20.9Q10.0 23.7 8.1 27.1ZM5.7 23.5Q1.2 23.4 -0.2 18.6Q4.8 19.2 5.7 23.5ZM5.1 22.4Q3.1 19.3 6.2 16.4Q8.1 20.2 5.1 22.4ZM4.2 18.0Q0.4 16.5 0.9 11.9Q5.0 14.0 4.2 18.0ZM4.1 16.8Q3.4 13.4 7.0 12.0Q7.5 15.9 4.1 16.8ZM4.8 12.1Q2.0 9.6 3.8 5.8Q6.7 8.9 4.8 12.1ZM5.1 10.9Q5.5 7.8 9.1 7.7Q8.3 11.2 5.1 10.9ZM7.8 5.8Q7.5 2.7 10.8 1.4Q10.8 5.0 7.8 5.8Z" />
  </svg>
)

export const PencilIcon = () => (
  <svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" aria-hidden="true">
    <path d="M3 13l.6-2.9 7.2-7.2a1.3 1.3 0 0 1 1.84 0l.46.46a1.3 1.3 0 0 1 0 1.84L5.9 12.4z" />
  </svg>
)

export const GripIcon = () => (
  <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true">
    <path d="M4 8h16M4 12h16M4 16h16" />
  </svg>
)
