import type { StagedFile } from './staging'

/**
 * The hand-in staging area on this device (`courses-ux/05` §5.3, "Kept on this device"): the files
 * a student collected for an assignment, the handed-in files they took out and the text being
 * written, in IndexedDB, so a reload or a closed tab finds them again. For one account at a time:
 * another account's are removed first, and sign-out removes them all (`forgetStagedStore`).
 * Nothing here leaves the device. When IndexedDB is unavailable (blocked), the staging area lives as
 * long as the page, as before. In a private window Safari stores no `File`: there it is kept as bytes.
 */

const DB = 'campuspulse-staging'
const STORE = 'stages'
/** Staged work nobody came back to for this long is dropped. */
const MAX_AGE = 30 * 86_400_000

export interface StoredStage {
  cmid: number
  owner: string
  files: StagedFile[]
  text: string | null
  /** Not in what an older version stored. */
  textBase?: string | null
  textAside?: string | null
  removed: string[]
  savedAt: number
}

/** A file as bytes, for a browser that doesn't store a `File`. */
interface StoredBytes {
  id: string
  name: string
  type: string
  lastModified: number
  bytes: ArrayBuffer
  from: StoredBytes[] | null
}
type Kept = Omit<StoredStage, 'files'> & { files: (StagedFile | StoredBytes)[] }

async function toBytes({ id, file, from }: StagedFile): Promise<StoredBytes> {
  const { name, type, lastModified } = file
  const bytes = await file.arrayBuffer()
  return {
    id,
    name,
    type,
    lastModified,
    bytes,
    from: from && (await Promise.all(from.map(toBytes))),
  }
}

function toFile(stored: StagedFile | StoredBytes): StagedFile {
  if ('file' in stored) return stored
  const { id, name, type, lastModified, bytes, from } = stored
  return {
    id,
    file: new File([bytes], name, { type, lastModified }),
    from: from && from.map(toFile),
  }
}

let owner: string | null = null
let db: Promise<IDBDatabase | null> | null = null
/** Until the browser has refused one. */
let takesFiles = true
/** One write after the other: files are read first, and an older state must not land on a newer one. */
let writing: Promise<unknown> = Promise.resolve()

function open(): Promise<IDBDatabase | null> {
  if (db) return db
  db = new Promise((resolve) => {
    try {
      const request = indexedDB.open(DB, 1)
      request.onupgradeneeded = () => request.result.createObjectStore(STORE, { keyPath: 'cmid' })
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => resolve(null)
      request.onblocked = () => resolve(null)
    } catch {
      resolve(null)
    }
  })
  return db
}

/** Changes the store. False: the browser didn't take it (its quota, a blocked store, a `File`). */
async function change(what: (store: IDBObjectStore) => void): Promise<boolean> {
  const database = await open()
  if (!database) return false
  return new Promise((resolve) => {
    try {
      const transaction = database.transaction(STORE, 'readwrite')
      transaction.oncomplete = () => resolve(true)
      transaction.onerror = transaction.onabort = () => resolve(false)
      what(transaction.objectStore(STORE))
    } catch {
      resolve(false)
    }
  })
}

/** Everything stored here. */
export async function storedStages(): Promise<StoredStage[]> {
  const database = await open()
  if (!database) return []
  return new Promise<StoredStage[]>((resolve) => {
    try {
      const request = database.transaction(STORE).objectStore(STORE).getAll()
      request.onsuccess = () =>
        resolve(
          (request.result as Kept[]).map((stage) => ({ ...stage, files: stage.files.map(toFile) })),
        )
      request.onerror = () => resolve([])
    } catch {
      resolve([])
    }
  })
}

/**
 * The account signed in: its stored stages, if any (older ones dropped); another account's are
 * removed. Resolves to what to restore.
 */
export async function stagedFor(userId: string): Promise<StoredStage[]> {
  owner = userId
  const all = await storedStages()
  const now = Date.now()
  const keep = all.filter((stage) => stage.owner === userId && now - stage.savedAt < MAX_AGE)
  // What can't be removed now is left for the next time.
  if (keep.length < all.length)
    await change((store) => {
      for (const stage of all) if (!keep.includes(stage)) store.delete(stage.cmid)
    })
  return keep
}

/** Keeps (or, when empty, removes) one assignment's staging area for the account signed in. If the
 * browser takes none of it, the staging area still lives for the page. */
export function storeStage(stage: Omit<StoredStage, 'owner' | 'savedAt'>): Promise<unknown> {
  const mine = owner
  if (mine) writing = writing.then(() => store(stage, mine))
  return writing
}

async function store(stage: Omit<StoredStage, 'owner' | 'savedAt'>, mine: string) {
  const empty =
    stage.files.length === 0 &&
    stage.text === null &&
    !stage.textAside &&
    stage.removed.length === 0
  /** Unless the student signed out meanwhile. */
  const mineOnly = (what: (stages: IDBObjectStore) => void) =>
    change((stages) => {
      if (owner === mine) what(stages)
    })
  const put = (files: Kept['files']) =>
    mineOnly((stages) =>
      stages.put({ ...stage, files, owner: mine, savedAt: Date.now() } satisfies Kept),
    )
  if (empty) await mineOnly((stages) => stages.delete(stage.cmid))
  else if (!takesFiles || !(await put(stage.files))) {
    if (stage.files.length === 0) return
    takesFiles = false
    // A file that can't be read any more (moved, deleted) is no reason to fail.
    const files = await Promise.all(stage.files.map(toBytes)).catch(() => null)
    if (files) await put(files)
  }
}

/** Removes every stored staging area (sign-out). */
export async function forgetStagedStore() {
  owner = null
  await change((stages) => stages.clear())
}
