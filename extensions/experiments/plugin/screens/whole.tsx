/** What is drawn over the page: a chart to look at closely, and a question before a loss. */
import { useLayoutEffect, useRef, useState, type ReactNode } from "react"

import { Icon } from "./parts.tsx"
import { Tall } from "./tall.ts"

const tallest = () => Math.max(260, window.innerHeight - 190)

/** The same drawing over the whole page. */
export function Whole({
  title,
  children,
  onClose,
}: {
  readonly title: string
  readonly children: ReactNode
  readonly onClose: () => void
}) {
  const box = useRef<HTMLDialogElement>(null)
  const [tall, setTall] = useState(tallest)
  useLayoutEffect(() => {
    const from = document.activeElement
    const own = box.current
    if (own !== null && !own.open) {
      own.showModal()
      own.focus()
    }
    const sized = () => setTall(tallest())
    window.addEventListener("resize", sized)
    return () => {
      window.removeEventListener("resize", sized)
      own?.close()
      if (from instanceof HTMLElement) from.focus()
    }
  }, [])
  return (
    <dialog
      ref={box}
      className="whole"
      tabIndex={-1}
      aria-label={title}
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
    >
      <header>
        <h2>{title}</h2>
        <button type="button" className="ic" aria-label="Close" onClick={onClose}>
          <Icon name="close" />
        </button>
      </header>
      <Tall.Provider value={tall}>{children}</Tall.Provider>
    </dialog>
  )
}

export function Widen({ onClick }: { readonly onClick: () => void }) {
  return (
    <button
      type="button"
      className="ic"
      aria-label="Show full screen"
      title="Full screen"
      onClick={onClick}
    >
      <Icon name="widen" />
    </button>
  )
}

/** A question over the page, for what can't be taken back. */
export function Whether({
  title,
  children,
  onClose,
}: {
  readonly title: string
  readonly children: ReactNode
  readonly onClose: () => void
}) {
  const box = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const from = document.activeElement
    const own = box.current
    if (own?.open === false) own.showModal()
    return () => {
      own?.close()
      if (from instanceof HTMLElement) from.focus()
    }
  }, [])
  return (
    <dialog
      ref={box}
      className="whether"
      aria-label={title}
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
      onPointerDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      {children}
    </dialog>
  )
}
