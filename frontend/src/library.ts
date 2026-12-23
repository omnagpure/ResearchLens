import { openDB, type DBSchema } from 'idb'
import type { Extraction } from './passages'

export type Saved = { id: string; file: File; extraction: Extraction; added: number }
interface Library extends DBSchema {
  papers: { key: string; value: Saved }
}

async function database() {
  return openDB<Library>('researchlens', 1, {
    upgrade(db) { db.createObjectStore('papers', { keyPath: 'id' }) }
  })
}

export async function savedFiles() {
  const db = await database()
  try { return (await db.getAll('papers')).sort((a, b) => a.added - b.added) }
  finally { db.close() }
}

export async function save(entry: Saved) {
  const db = await database()
  try { await db.put('papers', entry) }
  finally { db.close() }
}

export async function forget(id?: string) {
  const db = await database()
  try {
    if (id) await db.delete('papers', id)
    else await db.clear('papers')
  } finally { db.close() }
}
