import '@fontsource-variable/sofia-sans-extra-condensed/wght.css'
import './style.css'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App.tsx'
import { authorization, initTelegram } from './telegram.ts'
import { Empty } from './ui.tsx'

initTelegram()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {authorization ? (
      <App />
    ) : (
      <main>
        <Empty title="Откройте Shortlist в Telegram">
          <p>Приложение узнаёт вас по аккаунту Telegram, поэтому в обычном браузере не работает.</p>
        </Empty>
      </main>
    )}
  </StrictMode>,
)
