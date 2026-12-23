import { fits, maxPrompt, modelInput, record, validInput, resolveAnswer } from '../src/grounding.ts'

const model = '@cf/openai/gpt-oss-20b'
export type Env = {
  AI?: { run: (model: string, input: ReturnType<typeof modelInput>) => Promise<unknown> }
}

const response = (data: unknown, status = 200, retry?: number) => Response.json(data, {
  status,
  headers: { 'Cache-Control': 'no-store', ...(retry ? { 'Retry-After': String(retry) } : {}) }
})

// Local, per-isolate protection. A shared limiter is needed before public deployment.
const clients = new Map<string, number[]>()
function limit(client: string, now: number) {
  const times = (clients.get(client) ?? []).filter(t => t > now - 60000)
  if (times.length >= 5) return Math.ceil((times[0] + 60000 - now) / 1000)
  if (clients.size >= 1000) {
    for (const [key, entries] of clients) if (entries.at(-1)! <= now - 60000) clients.delete(key)
    if (clients.size >= 1000 && !clients.has(client)) return 60
  }
  clients.set(client, [...times, now])
  return 0
}

async function readBody(request: Request) {
  const reader = request.body?.getReader()
  if (!reader) return null
  const decoder = new TextDecoder('utf-8', { fatal: true })
  let total = 0, body = ''
  while (true) {
    const { value, done } = await reader.read()
    if (done) return JSON.parse(body + decoder.decode())
    total += value.byteLength
    if (total > maxPrompt) {
      void reader.cancel()
      throw new RangeError()
    }
    body += decoder.decode(value, { stream: true })
  }
}

function providerFailure(error: unknown) {
  const message = error instanceof Error ? error.message : ''
  const code = record(error) ? Number(error.code) : 0
  if (code === 3036 || /\b3036\b|daily free allocation/i.test(message)) {
    const now = Date.now()
    return response({ error: 'daily' }, 429, Math.ceil((86400000 - now % 86400000) / 1000))
  }
  if ((record(error) && error.status === 429) || /\b429\b|rate limit/i.test(message)) {
    return response({ error: 'busy' }, 429, 60)
  }
  return response({ error: 'provider' }, 502)
}

async function handle(request: Request, env: Env) {
  const url = new URL(request.url)
  if (url.pathname !== '/api/answer') return response({ error: 'not_found' }, 404)
  if (request.method === 'GET') return response({ provider: 'Cloudflare Workers AI', ready: !!env.AI })
  if (request.method !== 'POST') return response({ error: 'method' }, 405)
  const origin = request.headers.get('Origin')
  if ((origin && origin !== url.origin) || request.headers.get('X-ResearchLens-Consent') !== 'yes')
    return response({ error: 'consent' }, 403)
  if (request.headers.get('Content-Type')?.split(';')[0].trim() !== 'application/json')
    return response({ error: 'format' }, 415)
  if (Number(request.headers.get('Content-Length')) > maxPrompt) return response({ error: 'size' }, 413)
  if (!env.AI) return response({ error: 'unconfigured' }, 503)

  let input: unknown
  try {
    input = await readBody(request)
  } catch (error) {
    return error instanceof RangeError ? response({ error: 'size' }, 413) : response({ error: 'format' }, 400)
  }
  if (!validInput(input)) return response({ error: 'format' }, 400)
  if (!fits(input)) return response({ error: 'size' }, 413)
  const wait = limit(request.headers.get('CF-Connecting-IP') ?? 'local', Date.now())
  if (wait) return response({ error: 'busy' }, 429, wait)

  let output: unknown
  try {
    output = await env.AI.run(model, modelInput(input))
  } catch (error) {
    return providerFailure(error)
  }
  try {
    if (!record(output)) throw Error('Missing model response')
    // The chat completion envelope carries the final answer in message.content.
    // Never use reasoning, tool calls or a truncated completion as an answer.
    let result = output.response
    if (Array.isArray(output.choices)) {
      const choice = output.choices[0]
      if (!record(choice) || choice.finish_reason !== 'stop' || !record(choice.message))
        throw Error('Incomplete model response')
      result = choice.message.content
    }
    const parsed = typeof result === 'string' ? JSON.parse(result) : result
    const answer = resolveAnswer(parsed, input)
    const usage = output.usage
    if (record(usage) && Number.isInteger(usage.prompt_tokens) &&
        Number.isInteger(usage.completion_tokens) && Number.isFinite(usage.neurons)) {
      return response({ ...answer, usage: {
        input: usage.prompt_tokens, output: usage.completion_tokens, neurons: usage.neurons
      } })
    }
    return response(answer)
  } catch {
    return response({ error: 'unverified' }, 502)
  }
}

export default { fetch: handle }
