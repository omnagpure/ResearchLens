import { Tokenizer } from '@huggingface/tokenizers'
import * as ort from 'onnxruntime-web/wasm'

// Use the same runtime and pooling in the browser worker and the offline demo.
export async function createEncoder(model: Uint8Array, tokenizerJSON: string, config: string, wasm?: string) {
  ort.env.wasm.numThreads = 1
  if (wasm) ort.env.wasm.wasmPaths = { wasm }
  const tokenizer = new Tokenizer(JSON.parse(tokenizerJSON), JSON.parse(config))
  const session = await ort.InferenceSession.create(model, { executionProviders: ['wasm'] })

  return async function encode(texts: string[]) {
    // Keep every word piece, including tails of long scientific passages.
    const windows = texts.flatMap((text, index) => {
      const ids = tokenizer.encode(text).ids
      const parts = []
      for (let start = 1; start < ids.length - 1; start += 254) {
        parts.push({ index, ids: [ids[0], ...ids.slice(start, Math.min(start + 254, ids.length - 1)), ids.at(-1)!] })
      }
      return parts
    })
    const vectors = texts.map(() => new Float32Array(384))
    windows.sort((a, b) => a.ids.length - b.ids.length)
    for (let start = 0; start < windows.length; start += 4) {
      const batch = windows.slice(start, start + 4)
      const width = batch.at(-1)!.ids.length
      const shape = [batch.length, width]
      const ids = new BigInt64Array(batch.length * width)
      const mask = new BigInt64Array(ids.length)
      batch.forEach((part, row) => {
        ids.set(part.ids.map(BigInt), row * width)
        mask.fill(1n, row * width, row * width + part.ids.length)
      })
      const result = await session.run({
        input_ids: new ort.Tensor('int64', ids, shape),
        attention_mask: new ort.Tensor('int64', mask, shape),
        token_type_ids: new ort.Tensor('int64', new BigInt64Array(ids.length), shape)
      })
      const hidden = result.last_hidden_state.data as Float32Array
      // Mean pooling followed by normalization cancels the token count divisor.
      batch.forEach((part, row) => {
        const vector = vectors[part.index]
        for (let token = 0; token < part.ids.length; token++) {
          const offset = (row * width + token) * vector.length
          for (let i = 0; i < vector.length; i++) vector[i] += hidden[offset + i]
        }
      })
      result.last_hidden_state.dispose()
    }
    for (const vector of vectors) {
      const norm = Math.hypot(...vector)
      if (norm) for (let i = 0; i < vector.length; i++) vector[i] /= norm
    }
    return vectors
  }
}
