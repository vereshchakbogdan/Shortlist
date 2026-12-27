import './kit/index.css'
import './style.css'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App.tsx'
import { DeviceProvider, MotionProvider, SnackbarProvider } from './kit'
import { authorization, initTelegram } from './telegram.ts'
import { Empty } from './ui.tsx'

initTelegram()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <MotionProvider>
      <DeviceProvider>
        <SnackbarProvider>
          {authorization ? (
            <App />
          ) : (
            <main>
              <Empty title="Откройте Shortlist в Telegram" description="Приложение узнаёт вас по аккаунту Telegram, поэтому в обычном браузере не работает." />
            </main>
          )}
        </SnackbarProvider>
      </DeviceProvider>
    </MotionProvider>
  </StrictMode>,
)
