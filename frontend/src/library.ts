import { api, checked } from './api'
import { openDB, type DBSchema } from 'idb'
import type { Extraction } from './passages'

export type Saved = { id: string; file: File; extraction: Extraction; added: number; indexed?: boolean }
interface Library extends DBSchema {
  pending: { key: string; value: string }
  papers: { key: string; value: Saved }
}

async function database() {
  return openDB<Library>('researchlens', 2, {
    upgrade(db, version) {
      if (version < 1) db.createObjectStore('papers', { keyPath: 'id' })
      db.createObjectStore('pending')
    }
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

// Persist only random IDs for cleanup. A cancelled cloud request may already
// have indexed some passages, so register them before making the request.
const indexed = new Set<string>()

export async function markIndexed(ids: string[]) {
  const db = await database()
  try {
    const tx = db.transaction('papers', 'readwrite')
    for (const id of ids) {
      indexed.add(id)
      const row = await tx.store.get(id)
      if (row) await tx.store.put({ ...row, indexed: true })
    }
    await tx.done
  } finally { db.close() }
}

export async function dropDocuments(ids: string[], id?: string) {
  const db = await database()
  try {
    const tx = db.transaction(['papers', 'pending'], 'readwrite')
    const papers = tx.objectStore('papers')
    const pending = tx.objectStore('pending')
    for (const key of ids) {
      if (indexed.has(key) || (await papers.get(key))?.indexed) await pending.put(key, key)
    }
    if (id) await papers.delete(id)
    else await papers.clear()
    await tx.done
    ids.forEach(key => indexed.delete(key))
  } finally { db.close() }
}

export async function cleanupCloud() {
  const db = await database()
  try {
    const remaining = await db.getAll('pending')
    while (remaining.length) {
      const documents = remaining.splice(0, 5)
      await checked(await fetch(api('forget'), {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ documents }), redirect: 'error', signal: AbortSignal.timeout(30000)
      }))
      await Promise.all(documents.map(key => db.delete('pending', key)))
    }
  } finally { db.close() }
}
