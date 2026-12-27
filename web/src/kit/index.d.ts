// Types for the parts of the kit this app uses; the kit itself is plain JSX.
import type { ButtonHTMLAttributes, ElementType, FC, HTMLAttributes, ReactNode, Ref, SVGProps } from 'react'

type Variant = 'largeTitle' | 'title1' | 'title2' | 'title3' | 'body' | 'callout' | 'subheadline1' | 'subheadline2' | 'footnote' | 'caption2'
type Weight = 'regular' | 'medium' | 'semibold' | 'bold'
interface TextStyle { variant?: Variant; weight?: Weight; rounded?: boolean; caps?: boolean; chevron?: boolean }

interface TextProps extends TextStyle, HTMLAttributes<HTMLElement> {
  as?: ElementType
  apple?: TextStyle
  material?: TextStyle
}
export const Text: FC<TextProps>
export const Badge: FC<Omit<TextProps, 'as' | 'variant'> & { variant?: 'filled' | 'tinted' | 'gray'; circled?: boolean }>

type ButtonProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'>
export const RegularButton: FC<ButtonProps & {
  variant: 'filled' | 'tinted' | 'plain' | 'gray'
  label: string
  isFill?: boolean
  isShine?: boolean
  isLoading?: boolean
}>
export const MultilineButton: FC<ButtonProps & { variant: 'filled' | 'tinted' | 'plain' | 'gray'; icon: ReactNode; label: string }>

export const Cell: FC<Omit<HTMLAttributes<HTMLElement>, 'title'> & {
  as?: ElementType
  type?: 'button'
  disabled?: boolean
  start?: ReactNode
  end?: ReactNode
  align?: 'center' | 'top'
}> & {
  Text: FC<{ type?: 'Accent'; title: ReactNode; description?: ReactNode; caption?: ReactNode; bold?: boolean }>
  End: FC<{ label: ReactNode; caption?: string }>
  Part: FC<{ type: 'Dropdown' | 'Chevron'; children?: ReactNode }>
  Switch: FC<{ value: boolean; onChange: (value: boolean) => void; children: ReactNode }>
}

export const SectionList: FC<HTMLAttributes<HTMLElement>> & {
  Item: FC<{ header?: string; description?: string; children: ReactNode }>
}

export const DropdownMenu: FC<{ items: string[]; value?: string; trigger?: ReactNode; onChange?: (item: string) => void }>
export const SegmentedControl: FC<{ segments: ReactNode[]; defaultIndex?: number; onChange?: (index: number) => void; 'aria-label'?: string }>
export const TabBar: FC<{ tabs: { label: string; icon: ReactNode }[]; defaultIndex?: number; onChange?: (index: number) => void }>
export const Tabs: FC<{ tabs: ReactNode[]; activeTabIndex?: number; onChange?: (index: number) => void; scrollable?: boolean; variant?: 'compact' | 'glass'; 'aria-label'?: string }>

export const ImageAvatar: FC<{ size?: number; src?: string | null; fallback?: ReactNode }>
export const InitialsAvatar: FC<{ size?: number; userId: number; name: string }>

export const ModalView: FC<{ isOpen: boolean; onClose: () => void; children?: ReactNode; 'aria-label'?: string }>
export const PanelHeader: FC<{ left?: ReactNode; onLeft?: () => void; right?: ReactNode; onRight?: () => void; pin?: 'sticky' | 'fixed'; children?: ReactNode }> & {
  BackIcon: FC
  CloseIcon: FC
}

export const TextField: FC<{
  ref?: Ref<HTMLInputElement>
  label: string
  value: string
  onChange: (value: string) => void
  onClear?: () => void
  type?: 'text' | 'search'
  multiline?: boolean
  backgroundColor?: 'section' | 'tertiaryFill'
  maxLength?: number
  autoFocus?: boolean
  autoComplete?: string
  enterKeyHint?: 'search' | 'done'
}>
export const Wheel: FC<{ value: number; onChange: (value: number) => void; max?: number; prefix?: string; suffix?: string; label: string; valueText?: string }>

export const Skeleton: FC<{ active?: boolean; children: ReactNode }>
export const SkeletonBlock: FC<{ className?: string }>
export const Spinner: FC<{ centered?: boolean; size?: number; isLinear?: boolean }>
export const StartView: FC<{ title: string; description?: string }>

export const SnackbarProvider: FC<{ children: ReactNode }>
export function useSnackbar(): {
  show: (options: { title: string; description?: string; type?: 'success' | 'error' | 'warning'; icon?: ReactNode; position?: 'top' | 'bottom' }) => number
  dismiss: (id: number) => void
}

export const DeviceProvider: FC<{ children: ReactNode }>
export const MotionProvider: FC<{ children: ReactNode }>

type Icon = FC<SVGProps<SVGSVGElement>>
export const PlusIcon: Icon
export const ShareIcon: Icon
export const WarningIcon: Icon
