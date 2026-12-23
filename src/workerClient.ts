export function startEncoder() {
  const worker = new Worker(new URL('./encoder.worker.ts', import.meta.url), { type: 'module' })
  const requests = new Map<number, {
    resolve: (vectors: Float32Array[]) => void
    reject: (error: Error) => void
  }>()
  let next = 0
  function stop() {
    worker.terminate()
    for (const request of requests.values()) request.reject(Error('Encoder unavailable'))
    requests.clear()
  }
  worker.onerror = stop
  worker.onmessageerror = stop
  worker.onmessage = ({ data: { id, vectors, error } }) => {
    const request = requests.get(id)
    requests.delete(id)
    if (error) request?.reject(Error('Embedding failed'))
    else request?.resolve(vectors)
  }
  return {
    stop,
    encode: (texts: string[]) => new Promise<Float32Array[]>((resolve, reject) => {
      const id = next++
      requests.set(id, { resolve, reject })
      worker.postMessage({ id, texts })
    })
  }
}
