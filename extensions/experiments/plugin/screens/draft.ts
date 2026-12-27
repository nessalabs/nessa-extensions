/**
 * What a person changed and Nessa has not kept yet, shown over what is kept. It
 * is kept a moment later, or at once when a panel closes or the page is left,
 * and is let go of only once that worked: what is shown is never lost unsaid.
 */
import { useEffect, useRef, useState } from "react"

import { failureText } from "../store.ts"

export interface Draft<Change> {
  readonly held: Change | undefined
  readonly state: "saved" | "saving" | undefined
  /** Why it could not be kept. It is tried again with the next change, or when it is flushed. */
  readonly trouble: string | undefined
  readonly change: (part: Change) => void
  /** Keeps all of it now; whether nothing is left to keep. */
  readonly flush: () => Promise<boolean>
  /** Goes once all is kept. What can't be is said first, and is given up when they go anyway. */
  readonly leave: (go: (() => void) | undefined) => Promise<void>
}

const moment = 500

export function useDraft<Change extends object>(
  keep: (change: Change) => Promise<void>,
  after: (ms: number, run: () => void) => () => void,
): Draft<Change> {
  const [held, setHeld] = useState<Change | undefined>()
  const [state, setState] = useState<"saved" | "saving" | undefined>()
  const [trouble, setTrouble] = useState<string | undefined>()
  const latest = useRef<Change>(undefined)
  const waiting = useRef<() => void>(undefined)
  const queue = useRef<Promise<boolean>>(Promise.resolve(true))
  const keeping = useRef(keep)
  useEffect(() => {
    keeping.current = keep
  })
  const [{ flush, stop }] = useState(() => {
    const stop = () => {
      waiting.current?.()
      waiting.current = undefined
    }
    const all = async () => {
      while (latest.current !== undefined) {
        const made = latest.current
        try {
          await keeping.current(made)
        } catch (cause) {
          setState(undefined)
          setTrouble(failureText(cause))
          return false
        }
        setTrouble(undefined)
        if (latest.current !== made) continue
        latest.current = undefined
        setHeld(undefined)
        setState("saved")
      }
      return true
    }
    const flush = () => {
      stop()
      queue.current = queue.current.then(all)
      return queue.current
    }
    return { flush, stop }
  })
  const change = (part: Change) => {
    latest.current = { ...latest.current, ...part }
    setHeld(latest.current)
    setState("saving")
    stop()
    waiting.current = after(moment, () => void flush())
  }
  useEffect(() => {
    const leave = () => void flush()
    window.addEventListener("pagehide", leave)
    document.addEventListener("visibilitychange", leave)
    return () => {
      window.removeEventListener("pagehide", leave)
      document.removeEventListener("visibilitychange", leave)
      leave()
    }
  }, [flush])
  const leave = async (go: (() => void) | undefined) => {
    if (trouble !== undefined || (await flush())) go?.()
  }
  return { held, state, trouble, change, flush, leave }
}
