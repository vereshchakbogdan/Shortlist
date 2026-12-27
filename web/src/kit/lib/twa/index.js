// The kit's window onto Telegram, backed by the app's own telegram.ts so that
// version checks and swipe locking live in one place.
import { haptic, platform, setHeaderColor, themeParams } from "../../../telegram.ts"

const WebApp = {
    platform,
    themeParams,
    setHeaderColor,
    HapticFeedback: {
        selectionChanged: haptic.tick,
        notificationOccurred: haptic.notify,
    },
}

export default WebApp

// Vertical swipes are off for the whole app.
export const lockVerticalSwipes = () => () => {}
