'use client'

import { useCallback, useSyncExternalStore } from 'react'

// A choice about the view that stays on this device (local storage). Other devices of the same user keep their own.
const PREFIX = 'kennerspiel.view.v1.'

const listeners = new Set<() => void>()

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  window.addEventListener('storage', listener)
  return () => {
    listeners.delete(listener)
    window.removeEventListener('storage', listener)
  }
}

const read = (key: string): string | null => {
  try {
    return window.localStorage.getItem(PREFIX + key)
  } catch {
    return null
  }
}

const write = (key: string, value: string) => {
  try {
    window.localStorage.setItem(PREFIX + key, value)
  } catch {
    // storage can be off (private mode). The choice then stays for this page only.
  }
  listeners.forEach((listener) => listener())
}

export const useDevicePreference = <T extends string>(key: string, fallback: T): [T, (next: T) => void] => {
  const value = useSyncExternalStore(
    subscribe,
    () => (read(key) ?? fallback) as T,
    () => fallback
  )
  const set = useCallback((next: T) => write(key, next), [key])
  return [value, set]
}
