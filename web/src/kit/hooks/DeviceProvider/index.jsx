import {
    createContext,
    useCallback,
    useContext,
    useEffect,
    useMemo,
    useState,
} from "react"
import PropTypes from "prop-types"
import WebApp from "../../lib/twa"

const PLATFORM_MAP = {
    ios: "apple",
    macos: "apple",
    android: "material",
    android_x: "material",
    tdesktop: "material",
    webk: "material",
    webz: "material",
    unigram: "material",
}

const SKIN_STORAGE_KEY = "skin-override"

const readOverride = () => {
    try {
        const v = window.localStorage.getItem(SKIN_STORAGE_KEY)
        return v === "apple" || v === "material" ? v : null
    } catch {
        return null
    }
}

const detectSkin = () => {
    const override = readOverride()
    if (override) return override
    return PLATFORM_MAP[WebApp.platform] || "apple"
}

const ensureRobotoFlex = () => {
    // Android already has Roboto; elsewhere the font is served with the app.
    if (WebApp.platform?.startsWith("android")) return
    import("@fontsource-variable/roboto-flex")
}

const SkinContext = createContext(null)

const FALLBACK_VALUE = (() => {
    const skin = detectSkin()
    return {
        skin,
        isApple: skin === "apple",
        isMaterial: skin === "material",
        setSkin: () => {},
    }
})()

export const useSkin = () => {
    const value = useContext(SkinContext)
    return value || FALLBACK_VALUE
}

export default function DeviceProvider({ children }) {
    const [skin, setSkinState] = useState(detectSkin)

    useEffect(() => {
        const other = skin === "apple" ? "material" : "apple"
        document.body.classList.remove(other)
        document.body.classList.add(skin)
    }, [skin])

    useEffect(() => {
        if (skin === "material") ensureRobotoFlex()
    }, [skin])

    const setSkin = useCallback((next) => {
        if (next !== "apple" && next !== "material") return
        try {
            window.localStorage.setItem(SKIN_STORAGE_KEY, next)
        } catch {
            // ignore storage failures (private mode, quota)
        }
        setSkinState(next)
    }, [])

    const value = useMemo(
        () => ({
            skin,
            isApple: skin === "apple",
            isMaterial: skin === "material",
            setSkin,
        }),
        [skin, setSkin]
    )

    return <SkinContext.Provider value={value}>{children}</SkinContext.Provider>
}

DeviceProvider.propTypes = {
    children: PropTypes.node,
}
