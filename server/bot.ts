/**
 * The bot only opens the app: it answers /start with a button and keeps the menu button pointed at PUBLIC_URL.
 * Uses long polling, so no webhook has to be set up; run a single instance.
 */
export function startBot(token: string, publicUrl: string | undefined) {
  let username: string | null = null

  async function call(method: string, params: object = {}, timeoutMs = 15_000): Promise<any> {
    const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(params),
      signal: AbortSignal.timeout(timeoutMs),
    })
    const data: any = await res.json()
    if (!data.ok) throw new Error(`Telegram ${method}: ${data.description}`)
    return data.result
  }

  const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

  async function onMessage(message: any) {
    const match = /^\/start(?:@\w+)?(?:\s+([\w-]+))?/.exec(message.text ?? '')
    if (!match || message.chat.type !== 'private' || !publicUrl) return
    const url = new URL(publicUrl)
    if (match[1]) url.searchParams.set('startapp', match[1])
    await call('sendMessage', {
      chat_id: message.chat.id,
      text: 'Оценивайте фильмы, сериалы, музыку и книги, собирайте из них списки и смотрите топы друзей.',
      reply_markup: { inline_keyboard: [[{ text: 'Открыть Shortlist', web_app: { url: url.href } }]] },
    })
  }

  async function loop() {
    let offset = 0
    let ready = false
    for (;;) {
      try {
        if (!ready) {
          username = (await call('getMe')).username
          if (publicUrl) {
            await call('setChatMenuButton', {
              menu_button: { type: 'web_app', text: 'Открыть', web_app: { url: publicUrl } },
            })
          }
          ready = true
          console.log(`Bot @${username} is running`)
        }
        const updates = await call('getUpdates', { offset, timeout: 50, allowed_updates: ['message'] }, 60_000)
        for (const update of updates) {
          offset = update.update_id + 1
          if (update.message) await onMessage(update.message).catch((e) => console.error(String(e)))
        }
      } catch (e) {
        // Never log the request itself: its URL contains the bot token.
        console.error('Bot:', e instanceof Error ? e.message : 'unknown error')
        await sleep(5000)
      }
    }
  }

  loop()
  return { username: () => username }
}
