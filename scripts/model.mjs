// Install only data files from a pinned Apache-2.0 MiniLM distribution.
// No package scripts or model code are executed.
import { createHash } from 'node:crypto'
import { mkdir, readFile, copyFile, writeFile } from 'node:fs/promises'
import { execFileSync } from 'node:child_process'

const archive = 'tmp/minilm.tgz'
const target = 'public/minilm'
const url = 'https://registry.npmjs.org/@ryanstark24/sfgraph-models/-/sfgraph-models-1.10.0.tgz'
const expected = '81a1b7306ded1750e31325f02349c249fca34e4a65024164dc3c07ca7fd8550b'
const dir = 'package/data/Xenova/all-MiniLM-L6-v2/'
const assets = {
  'model.onnx': dir + 'onnx/model_quantized.onnx',
  'tokenizer.json': dir + 'tokenizer.json',
  'tokenizer_config.json': dir + 'tokenizer_config.json',
  'LICENSE': 'package/THIRD_PARTY_LICENSES/all-MiniLM-L6-v2/LICENSE',
  'NOTICE': 'package/NOTICE'
}
await mkdir('tmp', { recursive: true })
const digest = b => createHash('sha256').update(b).digest('hex')
let bytes = await readFile(archive).catch(error => {
  if (error.code !== 'ENOENT') throw error
})
if (!bytes || digest(bytes) !== expected) {
  const response = await fetch(url)
  if (!response.ok) throw Error('Model download failed, HTTP ' + response.status)
  bytes = Buffer.from(await response.arrayBuffer())
  if (digest(bytes) !== expected) throw Error('Model archive checksum mismatch')
  await writeFile(archive, bytes)
}
await mkdir('tmp/weights', { recursive: true })
execFileSync('tar', ['-xzf', archive, '-C', 'tmp/weights', ...Object.values(assets)], { stdio: 'inherit' })
await mkdir(target, { recursive: true })
for (const [file, path] of Object.entries(assets)) await copyFile('tmp/weights/' + path, target + '/' + file)
console.log('Verified MiniLM assets installed in ' + target)
