import type { State } from './types'

// Deno 2.1 can clone Blob into a plain object. Keep immutable attachment bytes
// by reference while deep-copying the surrounding ledger and metadata.
export function cloneLedger(state: State) {
  const draft = structuredClone(state)
  for (const doc of Object.values(state.workflow?.documents ?? {})) {
    if (doc.file) draft.workflow!.documents[doc.id].file!.blob = doc.file.blob
  }
  return draft
}
