// The kit's window onto Telegram, backed by the app's own telegram.ts so that
// version checks, the back stack and swipe locking live in one place.
import { useIsPresent } from "motion/react"
import { haptic, platform, setHeaderColor, themeParams, useBack } from "../../../telegram.ts"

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

export const BackButton = ({ onClick }) => {
    useBack(onClick, useIsPresent())
    return null
}

// Vertical swipes are off for the whole app.
export const lockVerticalSwipes = () => () => {}
