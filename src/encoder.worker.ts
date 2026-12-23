import { createEncoder } from './embeddings.ts'
import wasm from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url'

async function asset(file: string) {
  const response = await fetch(import.meta.env.BASE_URL + 'minilm/' + file)
  if (!response.ok || response.headers.get('content-type')?.includes('text/html')) {
    throw Error('MiniLM files unavailable')
  }
  return response
}

async function load() {
  const [model, tokenizer, config] = await Promise.all([
    asset('model.onnx').then(r => r.arrayBuffer()),
    asset('tokenizer.json').then(r => r.text()),
    asset('tokenizer_config.json').then(r => r.text())
  ])
  return createEncoder(new Uint8Array(model), tokenizer, config, new URL(wasm, self.location.href).href)
}

const encoder = load()
let queue = Promise.resolve()
self.onmessage = ({ data: { id, texts } }) => {
  queue = queue.then(async () => {
    try {
      const vectors = await (await encoder)(texts)
      self.postMessage({ id, vectors })
    } catch {
      self.postMessage({ id, error: true })
    }
  })
}
