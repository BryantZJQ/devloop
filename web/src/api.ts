import { useEffect, useState } from 'react'
import type { ImportText } from './types'

export function message(err: unknown) {
  return err instanceof Error ? err.message : '操作未完成，请重试。'
}
export async function api<T>(
  path: string,
  payload?: unknown,
  method?: string,
  signal?: AbortSignal,
): Promise<T> {
  const token =
    document.querySelector<HTMLMetaElement>('meta[name="devloop-session"]')?.content || ''
  let response: Response
  try {
    response = await fetch('/api/v1' + path, {
      method: method || (payload === undefined ? 'GET' : 'POST'),
      signal,
      headers: {
        'X-DevLoop-Session': token,
        ...(payload === undefined
          ? {}
          : { 'Content-Type': 'application/json', 'Idempotency-Key': crypto.randomUUID() }),
      },
      body: payload === undefined ? undefined : JSON.stringify(payload),
    })
  } catch {
    throw new Error('无法连接本地服务，请重新启动 DevLoop。')
  }
  const result = await response.json().catch(() => null)
  if (!response.ok || result?.code !== 0)
    throw new Error(result?.message || '本机服务没有返回有效数据。')
  return result.data as T
}

export function useResource<T>(path: string | null, tick = 0) {
  const [state, set] = useState<{ path: string; tick: number; data?: T; error?: string }>()
  useEffect(() => {
    if (!path) return
    const controller = new AbortController()
    api<T>(path, undefined, undefined, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) set({ path, tick, data })
      })
      .catch((e) => {
        if (!controller.signal.aborted) set({ path, tick, error: message(e) })
      })
    return () => controller.abort()
  }, [path, tick])
  const current = state?.path === path ? state : undefined
  return { data: current?.data, error: current?.error, loading: !!path && current?.tick !== tick }
}

export function useDebounce(value: string, delay = 200) {
  const [v, set] = useState(value)
  useEffect(() => {
    const timer = setTimeout(() => set(value), delay)
    return () => clearTimeout(timer)
  }, [value, delay])
  return v
}
export async function importFile(file: File) {
  if (file.size > 8 * 1024 * 1024) throw new Error('文件过大，请选择 8 MB 以内的文件。')
  const content = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(new Error('无法打开文件。'))
    reader.onload = () => resolve(String(reader.result).split(',')[1])
    reader.readAsDataURL(file)
  })
  return api<ImportText>('/imports', { name: file.name, content })
}
