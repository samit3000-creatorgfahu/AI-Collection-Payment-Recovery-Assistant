import { createContext, useContext, useLayoutEffect, useState } from 'react'

// One ephemeral set of view controls per navigation entry. No ledger snapshots or credentials.
export const ViewControls = createContext<Map<string, unknown> | null>(null)

export function useViewState<T>(key: string, initial: T) {
  const controls = useContext(ViewControls)
  const [value, setValue] = useState<T>(() => controls?.has(key) ? controls.get(key) as T : initial)
  useLayoutEffect(() => { controls?.set(key, value) }, [controls, key, value])
  return [value, setValue] as const
}
