const origin = (import.meta.env.VITE_API_URL ?? '').trim().replace(/\/+$/, '')
export const privatePreview = Boolean(origin)
let accessCode = ''

export async function unlock(code: string) {
  const target = new URL(origin)
  if (target.origin !== origin || (target.protocol !== 'https:' &&
    !['localhost', '127.0.0.1'].includes(target.hostname)))
    throw Error('The preview API address must be an HTTPS origin.')
  if (!/^[!-~]{24,128}$/.test(code)) throw Error('Enter a valid preview access code.')
  const response = await api('health', { signal: AbortSignal.timeout(120_000) }, code)
  if ((await response.json()).status !== 'ok') throw Error('The preview API is unavailable.')
  accessCode = code
}

// The server allows 105 seconds including retries. Leave time for transport.
export const generationSignal = (signal: AbortSignal) =>
  AbortSignal.any([signal, AbortSignal.timeout(120_000)])

export async function api(path: string, options: RequestInit, code = accessCode) {
  const headers = new Headers(options.headers)
  if (code) headers.set('Authorization', 'Bearer ' + code)
  const response = await fetch(origin + '/api/' + path, {
    ...options, headers, cache: 'no-store', redirect: 'error', credentials: 'omit'
  })
  if (!response.ok) {
    if (response.status === 401 && accessCode)
      throw Error('Access code expired. Reload to unlock ResearchLens again.')
    const body = await response.json().catch(() => null)
    throw Error(typeof body?.detail === 'string' ? body.detail : 'Service unavailable. Try again later.')
  }
  return response
}
