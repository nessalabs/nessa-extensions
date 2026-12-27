/** What is done rarely, out of the way until it is asked for. */
import { useLayoutEffect, useRef, useState, type KeyboardEvent } from "react"

import { Icon } from "./parts.tsx"

export interface Deed {
  readonly name: string
  readonly bad?: boolean
  readonly run: () => void
}

export function More({
  label,
  items,
}: {
  readonly label: string
  readonly items: readonly Deed[]
}) {
  const [open, setOpen] = useState(false)
  const [up, setUp] = useState(false)
  const box = useRef<HTMLSpanElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  const deeds = () => [
    ...(box.current?.querySelectorAll<HTMLElement>("[role=menuitem]") ?? []),
  ]
  useLayoutEffect(() => {
    if (!open) return
    const menu = box.current?.querySelector("[role=menu]")?.getBoundingClientRect()
    const from = button.current?.getBoundingClientRect()
    if (menu !== undefined && from !== undefined)
      setUp(from.bottom + menu.height + 12 > window.innerHeight && from.top > menu.height)
    deeds()[0]?.focus()
    const out = (event: Event) => {
      if (event.target instanceof Node && !box.current?.contains(event.target))
        setOpen(false)
    }
    document.addEventListener("pointerdown", out, true)
    return () => document.removeEventListener("pointerdown", out, true)
  }, [open])
  const onKeyDown = (event: KeyboardEvent) => {
    if (!open) return
    const { key } = event
    if (key === "Tab") setOpen(false)
    if (key === "Escape") {
      event.stopPropagation()
      setOpen(false)
      button.current?.focus()
    }
    if (key !== "ArrowDown" && key !== "ArrowUp") return
    event.preventDefault()
    const all = deeds()
    const at = all.findIndex((each) => each === document.activeElement)
    all[(at + (key === "ArrowUp" ? all.length - 1 : 1)) % all.length]?.focus()
  }
  return (
    <span ref={box} className="more-of" onKeyDown={onKeyDown}>
      <button
        ref={button}
        type="button"
        className="ic"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <Icon name="more" />
      </button>
      {open ? (
        <span className={up ? "deeds up" : "deeds"} role="menu" aria-label={label}>
          {items.map((each) => (
            <button
              key={each.name}
              type="button"
              role="menuitem"
              className={each.bad === true ? "bad" : ""}
              onClick={() => {
                setOpen(false)
                button.current?.focus()
                each.run()
              }}
            >
              {each.name}
            </button>
          ))}
        </span>
      ) : null}
    </span>
  )
}
