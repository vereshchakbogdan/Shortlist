import { useEffect, useRef } from 'react'

/** The part of window.Telegram.WebApp this app uses. */
interface WebApp {
  initData: string
  initDataUnsafe: { start_param?: string }
  colorScheme: 'light' | 'dark'
  platform: string
  themeParams: { secondary_bg_color?: string }
  isVersionAtLeast(v: string): boolean
  ready(): void
  expand(): void
  disableVerticalSwipes(): void
  setHeaderColor(color: string): void
  setBackgroundColor(color: string): void
  setBottomBarColor(color: string): void
  onEvent(event: string, fn: () => void): void
  openTelegramLink(url: string): void
  showConfirm(message: string, cb: (ok: boolean) => void): void
  BackButton: { show(): void; hide(): void; onClick(fn: () => void): void }
  HapticFeedback: {
    selectionChanged(): void
    notificationOccurred(type: 'success' | 'error' | 'warning'): void
  }
}

const webApp: WebApp | undefined = (window as any).Telegram?.WebApp
/** Null in a plain browser, where telegram-web-app.js loads but has no launch data. */
const tg = webApp?.initData ? webApp : null
const supports = (v: string) => !!tg?.isVersionAtLeast(v)

const query = new URLSearchParams(location.search)

export const startParam = tg?.initDataUnsafe.start_param ?? query.get('startapp')

/** Outside Telegram, `?dev=alice` signs in as a test user if the server runs with DEV_AUTH=1. */
const devName = query.get('dev')
export const authorization = tg ? `tma ${tg.initData}` : devName ? `dev ${devName}` : null

export const hasNativeBack = supports('6.1')

/** Which look the UI kit takes: iOS and macOS get Apple's, everyone else Material. */
export const platform = tg?.platform ?? query.get('platform') ?? 'ios'
export const themeParams = tg?.themeParams ?? {}

export function setHeaderColor(color: string) {
  if (supports('6.9')) tg!.setHeaderColor(color)
}

export function initTelegram() {
  const applyTheme = () => {
    const scheme = tg?.colorScheme ?? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')
    document.documentElement.dataset.colorScheme = scheme
  }
  applyTheme()
  // Named theme colours, so Telegram keeps them current when the theme changes.
  setHeaderColor('secondary_bg_color')
  if (supports('6.1')) tg!.setBackgroundColor('secondary_bg_color')
  if (supports('7.10')) tg!.setBottomBarColor('secondary_bg_color')
  tg?.onEvent('themeChanged', applyTheme)
  tg?.expand()
  // Otherwise dragging a row down would drag the whole app away.
  if (supports('7.7')) tg!.disableVerticalSwipes()
  if (hasNativeBack) tg!.BackButton.onClick(goBack)
  tg?.ready()
}

export const haptic = {
  tick: () => supports('6.1') && tg!.HapticFeedback.selectionChanged(),
  notify: (type: 'success' | 'error' | 'warning') => supports('6.1') && tg!.HapticFeedback.notificationOccurred(type),
}

export function confirmAction(message: string): Promise<boolean> {
  if (!supports('6.2')) return Promise.resolve(window.confirm(message))
  return new Promise((resolve) => tg!.showConfirm(message, resolve))
}

export function share(url: string, text: string) {
  const link = `https://t.me/share/url?${new URLSearchParams({ url, text })}`
  if (tg) tg.openTelegramLink(link)
  else window.open(link, '_blank', 'noopener')
}

// Anything that "back" should dismiss (a screen, a sheet) stacks a handler here; the top one wins.
const backHandlers: { current: () => void }[] = []

export function goBack() {
  backHandlers.at(-1)?.current()
}

function syncBackButton() {
  if (!hasNativeBack) return
  if (backHandlers.length) tg!.BackButton.show()
  else tg!.BackButton.hide()
}

export function useBack(handler: () => void, active = true) {
  const ref = useRef(handler)
  useEffect(() => {
    ref.current = handler
  })
  useEffect(() => {
    if (!active) return
    backHandlers.push(ref)
    syncBackButton()
    return () => {
      backHandlers.splice(backHandlers.indexOf(ref), 1)
      syncBackButton()
    }
  }, [active])
}
