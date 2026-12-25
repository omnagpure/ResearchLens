const origin = (import.meta.env.VITE_API_URL ?? '').trim().replace(/\/+$/, '')

if (origin) {
  const target = new URL(origin)
  if (target.origin !== origin || (target.protocol !== 'https:' &&
    !['localhost', '127.0.0.1'].includes(target.hostname)))
    throw Error('The API address must be an HTTPS origin.')
}

// The server allows 45 seconds for Gemini. Allow additional time for service startup and transport.
export const generationSignal = (signal: AbortSignal) =>
  AbortSignal.any([signal, AbortSignal.timeout(120_000)])

export class ApiError extends Error {
  constructor(readonly status: number, message: string) { super(message) }
}

export async function api(path: string, options: RequestInit) {
  const response = await fetch(origin + '/api/' + path, {
    ...options, cache: 'no-store', redirect: 'error', credentials: 'omit'
  })
  if (!response.ok) {
    const body = await response.json().catch(() => null)
    throw new ApiError(response.status, typeof body?.detail === 'string' ? body.detail : 'Service unavailable. Try again later.')
  }
  return response
}
