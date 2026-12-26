/** One menu in the page's own look, to choose one thing from or several. */
import { useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react"

import { Icon } from "./parts.tsx"

export interface MenuOption<Id extends string> {
  readonly id: Id
  readonly name: string
  /** What it means, under its name. */
  readonly note?: string
  /** What it costs or counts, across from its name. */
  readonly end?: string
}

interface Common<Id extends string> {
  readonly label?: string
  readonly options: readonly MenuOption<Id>[]
  readonly id?: string
}

function Menu<Id extends string>({
  label,
  options,
  id,
  chosen,
  many,
  shown,
  end,
  onPick,
}: Common<Id> & {
  readonly chosen: readonly Id[]
  readonly many: boolean
  /** What the closed menu says, and whether that is a choice already. */
  readonly shown: { readonly text: string; readonly empty: boolean }
  readonly end?: string | undefined
  readonly onPick: (id: Id) => void
}) {
  const own = useId()
  const [at, setAt] = useState<number | undefined>()
  const [up, setUp] = useState(false)
  const button = useRef<HTMLButtonElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const typed = useRef({ text: "", when: 0 })
  const open = at !== undefined

  useLayoutEffect(() => {
    if (!open || button.current === null || list.current === null) return
    const { top, bottom } = button.current.getBoundingClientRect()
    const below = window.innerHeight - bottom
    setUp(below < list.current.offsetHeight + 12 && top > below)
  }, [open])
  useLayoutEffect(() => {
    if (at !== undefined)
      list.current?.children[at]?.scrollIntoView?.({ block: "nearest" })
  }, [at])

  const show = () => {
    // Safari does not focus a button that is pressed, and the menu closes on blur.
    button.current?.focus()
    setAt(
      Math.max(
        0,
        options.findIndex((each) => chosen.includes(each.id)),
      ),
    )
  }
  const pick = (index: number) => {
    const option = options[index]
    if (option !== undefined) onPick(option.id)
    if (!many) setAt(undefined)
  }
  const find = (key: string, when: number) => {
    const text = when - typed.current.when < 700 ? typed.current.text + key : key
    typed.current = { text, when }
    const found = options.findIndex((each) =>
      each.name.toLowerCase().startsWith(text.toLowerCase()),
    )
    if (found >= 0) setAt(found)
  }
  const onKeyDown = (event: KeyboardEvent) => {
    const { key } = event
    if (event.ctrlKey || event.metaKey || event.altKey) return
    if (at === undefined) {
      if (!["ArrowDown", "ArrowUp", "Enter", " "].includes(key)) return
      event.preventDefault()
      show()
      return
    }
    const last = options.length - 1
    if (key === "Tab") setAt(undefined)
    else if (key === "Escape") setAt(undefined)
    else if (key === "ArrowDown") setAt(Math.min(last, at + 1))
    else if (key === "ArrowUp") setAt(Math.max(0, at - 1))
    else if (key === "Home") setAt(0)
    else if (key === "End") setAt(last)
    else if (key === "Enter" || key === " ") pick(at)
    else if (key.length === 1) find(key, event.timeStamp)
    else return
    if (key !== "Tab") event.preventDefault()
  }
  return (
    <span className="choose">
      <button
        ref={button}
        type="button"
        role="combobox"
        {...(id === undefined ? {} : { id })}
        {...(label === undefined ? {} : { "aria-label": label })}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={`${own}-list`}
        {...(open ? { "aria-activedescendant": `${own}-${at}` } : {})}
        // Safari takes the focus away here, which would close the menu for the click to open again.
        onMouseDown={(event) => {
          if (open) event.preventDefault()
        }}
        onClick={() => (open ? setAt(undefined) : show())}
        onKeyDown={onKeyDown}
        onBlur={() => setAt(undefined)}
      >
        <span className={shown.empty ? "name unset" : "name"}>{shown.text}</span>
        {end === undefined ? null : <span className="to">{end}</span>}
        <Icon name="next" />
      </button>
      {open ? (
        <div
          ref={list}
          id={`${own}-list`}
          className={up ? "menu up" : "menu"}
          role="listbox"
          {...(label === undefined ? {} : { "aria-label": label })}
          {...(many ? { "aria-multiselectable": true } : {})}
          // The button keeps the focus while something here is pressed.
          onMouseDown={(event) => event.preventDefault()}
        >
          {options.map((each, index) => (
            <div
              key={each.id}
              id={`${own}-${index}`}
              role="option"
              aria-selected={chosen.includes(each.id)}
              className={index === at ? "at" : ""}
              onMouseMove={() => setAt(index)}
              onClick={() => pick(index)}
            >
              <span className="tick">
                <Icon name="check" />
              </span>
              <span className="name">
                {each.name}
                {each.note === undefined ? null : <small>{each.note}</small>}
              </span>
              {each.end === undefined ? null : <span className="to">{each.end}</span>}
            </div>
          ))}
        </div>
      ) : null}
    </span>
  )
}

/** Chooses one. */
export function Choose<Id extends string>({
  value,
  empty = "Choose",
  onChange,
  ...common
}: Common<Id> & {
  readonly value: Id | undefined
  /** What it says while nothing is chosen. */
  readonly empty?: string
  readonly onChange: (id: Id) => void
}) {
  const held = common.options.find((each) => each.id === value)
  return (
    <Menu
      {...common}
      many={false}
      chosen={held === undefined ? [] : [held.id]}
      shown={{ text: held?.name ?? empty, empty: held === undefined }}
      end={held?.end}
      onPick={onChange}
    />
  )
}

/** Chooses any number, and stays open meanwhile. */
export function ChooseMany<Id extends string>({
  values,
  empty,
  onChange,
  ...common
}: Common<Id> & {
  readonly values: readonly Id[]
  /** What it means when nothing is chosen. */
  readonly empty: string
  readonly onChange: (id: Id, on: boolean) => void
}) {
  const names = common.options
    .filter((each) => values.includes(each.id))
    .map((each, index) => (index === 0 ? each.name : each.name.toLowerCase()))
  return (
    <Menu
      {...common}
      many
      chosen={values}
      shown={{ text: names.join(", ") || empty, empty: false }}
      onPick={(id) => onChange(id, !values.includes(id))}
    />
  )
}
