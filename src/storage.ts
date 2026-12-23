import type { State } from './types'

const automationKey = 'automation-workspace'
const simulationKey = 'synthetic-workspace-v1'
let connection: Promise<IDBDatabase> | undefined
function database() {
  connection ??= new Promise((resolve, reject) => {
    const request = indexedDB.open('voyager-collections', 1)
    request.onupgradeneeded = () => request.result.createObjectStore('workspace')
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
  return connection
}

export async function loadState(simulation = false): Promise<State | undefined> {
  const db = await database()
  return new Promise((resolve, reject) => {
    const store = db.transaction('workspace').objectStore('workspace')
    const request = store.get(simulation ? simulationKey : automationKey)
    request.onsuccess = () => {
      if (request.result?.version === 1) { resolve(request.result); return }
      if (simulation) { resolve(undefined); return }
      const legacy = store.get('current')
      legacy.onsuccess = () => resolve(legacy.result?.version === 1 ? legacy.result : undefined)
      legacy.onerror = () => reject(legacy.error)
    }
    request.onerror = () => reject(request.error)
  })
}

export async function saveState(state: State, simulation = false): Promise<void> {
  const db = await database()
  return new Promise((resolve, reject) => {
    const transaction = db.transaction('workspace', 'readwrite')
    transaction.objectStore('workspace').put(state, simulation ? simulationKey : automationKey)
    transaction.oncomplete = () => resolve()
    transaction.onabort = () => reject(transaction.error)
    transaction.onerror = () => reject(transaction.error)
  })
}
