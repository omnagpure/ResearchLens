export const api = (path: string) => (import.meta.env.VITE_API_URL ?? '') + '/api/' + path

export async function checked(response: Response) {
  if (!response.ok) {
    const body = await response.json().catch(() => null)
    throw Error(typeof body?.detail === 'string' ? body.detail : 'Service unavailable. Try again later.')
  }
  return response
}
