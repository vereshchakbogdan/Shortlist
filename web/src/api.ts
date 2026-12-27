import { useCallback, useEffect, useState } from 'react'
import { authorization } from './telegram.ts'

export async function api<T = void>(method: string, path: string, body?: unknown, signal?: AbortSignal): Promise<T> {
  let res: Response
  try {
    res = await fetch(`/api${path}`, {
      method,
      signal,
      headers: { authorization: authorization ?? '', ...(body !== undefined && { 'content-type': 'application/json' }) },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  } catch (e) {
    if (signal?.aborted) throw e
    throw new Error('Нет связи с сервером. Проверьте интернет')
  }
  if (res.status === 204) return undefined as T
  const data = await res.json().catch(() => null)
  if (!res.ok) throw new Error(data?.error ?? 'Сервер не отвечает. Попробуйте позже')
  return data
}

const cache = new Map<string, unknown>()
const listeners = new Set<() => void>()

/** Call after any change: every mounted screen re-reads its data. */
export function refresh() {
  for (const fn of listeners) fn()
}

/**
 * GET with a cache: a revisited screen paints at once and then updates.
 * While the path changes (typing a query, loading more) the previous data stays up.
 */
export function useGet<T>(path: string) {
  const [state, setState] = useState<{ path: string; data?: T; error?: string }>({ path, data: cache.get(path) as T })
  const [version, setVersion] = useState(0)
  const reload = useCallback(() => setVersion((v) => v + 1), [])

  useEffect(() => {
    listeners.add(reload)
    return () => void listeners.delete(reload)
  }, [reload])

  useEffect(() => {
    const abort = new AbortController()
    if (cache.has(path)) setState({ path, data: cache.get(path) as T })
    api<T>('GET', path, undefined, abort.signal).then(
      (data) => {
        if (abort.signal.aborted) return
        cache.set(path, data)
        setState({ path, data })
      },
      (e: Error) => {
        if (!abort.signal.aborted) setState((s) => ({ path, data: s.path === path ? s.data : undefined, error: e.message }))
      },
    )
    return () => abort.abort()
  }, [path, version])

  /** Shows a change before the server confirms it. */
  const setData = useCallback((data: T) => {
    cache.set(path, data)
    setState({ path, data })
  }, [path])

  return { data: state.data, error: state.error, pending: state.path !== path, reload, setData }
}
