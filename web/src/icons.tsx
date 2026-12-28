import { useId } from 'react'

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

/** The right half of a laurel wreath; the left one is this mirrored. Its two colours come from CSS. */
export function LaurelIcon() {
  const id = useId()
  return (
    <svg viewBox="0 0 14 24" aria-hidden="true">
      <linearGradient id={id} x2="0" y2="1">
        <stop stopColor="var(--wreath-light)" />
        <stop offset="1" stopColor="var(--wreath-dark)" />
      </linearGradient>
      <path fill={`url(#${id})`} d="M6.20303 0C4.41041 2.84738 5.38577 5.75224 7.83334 6.89571C8.71294 10.072 8.41554 13.462 7.36753 16.0919C6.77429 17.5657 5.50495 18.9331 4.38964 20.1335C2.9645 21.6674 0.529135 22.4058 0.529135 22.4058L1.82724 23.2679C1.82724 23.2679 3.76042 22.4745 5.19611 20.8937C5.22578 20.862 5.25455 20.8293 5.28417 20.7974C5.20619 20.9246 5.13147 21.0551 5.06401 21.1909C7.30645 23.0925 10.5342 22.5465 12.5632 18.9693C10.1319 17.9934 7.86356 18.3315 6.3525 19.5694C6.95721 18.8221 7.50578 18.0309 7.91908 17.1946C10.7014 17.7931 13.334 15.9897 14 12.1595C11.6438 12.2957 9.87979 13.0779 8.80086 14.388C8.92814 13.7078 9.01081 13.0022 9.04651 12.2837C11.585 11.7323 12.7498 8.93702 12.1148 5.08618C10.4618 5.77455 9.33006 6.92297 8.7661 8.28043C8.65353 7.69212 8.51247 7.11085 8.33506 6.54518C9.89944 4.99611 9.09676 2.11113 6.20303 0Z" />
    </svg>
  )
}

const Line = ({ d, fill = 'none' }: { d: string; fill?: string }) => (
  <svg viewBox="0 0 24 24" width="20" height="20" fill={fill} stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={d} />
  </svg>
)
export const BookmarkIcon = ({ filled }: { filled: boolean }) => <Line fill={filled ? 'currentColor' : 'none'} d="M6.5 4.5h11a1 1 0 0 1 1 1v14.2l-6.5-4.4l-6.5 4.4V5.500a1 1 0 0 1 1-1z" />
export const CommentIcon = () => <Line d="M12 4.500c-4.700 0-8.500 3.100-8.500 7c0 2.200 1.200 4.100 3.100 5.400l-.6 3.100l3.600-1.700c.8.150 1.600.2 2.400.2c4.700 0 8.500-3.100 8.500-7s-3.800-7-8.500-7z" />
export const SearchIcon = () => <Line d="M10.500 4a6.500 6.500 0 1 0 0 13a6.500 6.500 0 0 0 0-13zM15.300 15.300L20 20" />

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
