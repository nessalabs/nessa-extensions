/** A button that opens a small panel beside it. Pressing it again closes it. */
import { useLayoutEffect, useRef, useState, type ReactNode } from "react"

import { Icon, type IconName } from "./parts.tsx"

const edge = 12

export function Pop({
  label,
  text,
  icon,
  width = 340,
  onClose,
  children,
}: {
  /** What the button is for, where its text is only the choice. */
  readonly label: string
  readonly text: string
  readonly icon?: IconName
  readonly width?: number
  readonly onClose?: () => void
  readonly children: (close: () => void) => ReactNode
}) {
  const [open, setOpen] = useState(false)
  const [at, setAt] = useState({ left: 0, top: 0 })
  const whole = useRef<HTMLSpanElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  const box = useRef<HTMLDivElement>(null)
  const closing = useRef(onClose)
  useLayoutEffect(() => {
    closing.current = onClose
  })
  const wide = Math.min(width, window.innerWidth - 2 * edge)
  const close = () => {
    setOpen(false)
    closing.current?.()
  }
  useLayoutEffect(() => {
    const panel = box.current
    if (!open || panel === null) return undefined
    const place = () => {
      const from = button.current?.getBoundingClientRect()
      if (from === undefined) return
      const tall = panel.offsetHeight
      const below = from.bottom + 6
      const above = from.top - 6 - tall
      setAt({
        left: Math.max(edge, Math.min(from.left, window.innerWidth - wide - edge)),
        top:
          below + tall < window.innerHeight - edge
            ? below
            : above > edge
              ? above
              : Math.max(edge, window.innerHeight - tall - edge),
      })
    }
    place()
    // What is in it may take the focus itself.
    if (!panel.contains(document.activeElement)) panel.focus({ preventScroll: true })
    // A pressed button can go with what it removed: the focus stays in the panel then.
    const kept = new MutationObserver(() => {
      if (document.activeElement === document.body) panel.focus({ preventScroll: true })
    })
    kept.observe(panel, { childList: true, subtree: true })
    const out = (event: Event) => {
      if (event.target instanceof Node && !whole.current?.contains(event.target)) close()
    }
    const sized = new ResizeObserver(place)
    sized.observe(panel)
    window.addEventListener("scroll", place, true)
    window.addEventListener("resize", place)
    document.addEventListener("pointerdown", out, true)
    return () => {
      sized.disconnect()
      kept.disconnect()
      window.removeEventListener("scroll", place, true)
      window.removeEventListener("resize", place)
      document.removeEventListener("pointerdown", out, true)
    }
  }, [open, wide])
  return (
    <span
      ref={whole}
      className="popper"
      onKeyDown={(event) => {
        if (!open || event.key !== "Escape" || event.defaultPrevented) return
        close()
        button.current?.focus()
      }}
    >
      <button
        ref={button}
        type="button"
        className="chip"
        aria-label={`${label}: ${text}`}
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => (open ? close() : setOpen(true))}
      >
        {icon === undefined ? null : <Icon name={icon} />}
        <span>{text}</span>
      </button>
      {open ? (
        <div
          ref={box}
          role="dialog"
          aria-label={label}
          tabIndex={-1}
          className="popped"
          style={{ ...at, width: wide }}
        >
          {children(() => {
            close()
            button.current?.focus()
          })}
        </div>
      ) : null}
    </span>
  )
}
