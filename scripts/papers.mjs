// Download only the three public revisions in the evaluation set.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
const { documents } = JSON.parse(await readFile('evaluation/questions.json', 'utf8'));
await mkdir('tmp/papers', { recursive: true });
for (const { file } of Object.values(documents)) {
  if (!/^\d{4}\.\d{5}v\d+\.pdf$/.test(file)) throw Error('Invalid arXiv revision');
  const path = 'tmp/papers/' + file;
  try {
    const existing = await readFile(path).catch(error => {
      if (error.code !== 'ENOENT') throw error;
    });
    let data = existing;
    if (!data) {
      const response = await fetch('https://arxiv.org/pdf/' + file.slice(0, -4), {
        signal: AbortSignal.timeout(45000)
      });
      if (!response.ok) throw Error('HTTP ' + response.status);
      data = Buffer.from(await response.arrayBuffer());
    }
    if (data.toString('ascii', 0, 5) !== '%PDF-') throw Error('Expected a PDF');
    if (!existing) await writeFile(path, data, { flag: 'wx' });
    console.log(path, data.length, 'bytes');
  } catch (error) {
    console.error(file, error.cause?.message ?? error.message);
    process.exitCode = 1;
  }
  await new Promise(resolve => setTimeout(resolve, 3000));
}
