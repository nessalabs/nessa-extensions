/** The small things every screen is made of. */
import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type ReactNode,
} from "react"

import { failureText } from "../store.ts"
import type { Member, Run, Verdict } from "../view.ts"

const paths = {
  back: "M10 3 5 8l5 5",
  next: "m6 3 5 5-5 5",
  plus: "M8 3v10M3 8h10",
  pause: "M5.5 3.5v9M10.5 3.5v9",
  play: "M5 3.5v9l7.5-4.5z",
  document: "M4.5 2.5h4.8l3.2 3.2v7.8h-8zM9 2.7V6h3.3",
  check: "m3.5 8.5 3 3 6-7",
  down: "M8 3v10m-4-4 4 4 4-4",
  flat: "M3 8h10",
  stop: "M8 2.5a5.5 5.5 0 1 0 0 11 5.5 5.5 0 0 0 0-11zM4.2 4.2l7.6 7.6",
  spin: "M8 2.5a5.5 5.5 0 1 1-5.5 5.5",
  send: "M8 13V3m-4 4 4-4 4 4",
  close: "m4 4 8 8m0-8-8 8",
  find: "M7 2.8a4.2 4.2 0 1 0 0 8.4 4.2 4.2 0 0 0 0-8.4zm3.1 7.3 3.1 3.1",
  ask: "M2.8 3.2h10.4v7.3H8l-3 2.6v-2.6H2.8z",
  grid: "M3 3h4v4H3zM9 3h4v4H9zM3 9h4v4H3zM9 9h4v4H9z",
  widen: "M9.5 2.8h3.7v3.7M6.5 13.2H2.8V9.5M13 3 9.2 6.8M3 13l3.8-3.8",
  more: "M3.6 8h.01M8 8h.01M12.4 8h.01",
  folder:
    "M2.5 4.8c0-.7.5-1.3 1.2-1.3h2.6l1.5 1.6h4.5c.7 0 1.2.6 1.2 1.3v5c0 .7-.5 1.3-1.2 1.3H3.7c-.7 0-1.2-.6-1.2-1.3z",
  guard: "M8 2.4 12.8 4v3.8c0 2.8-2 4.9-4.8 5.9-2.8-1-4.8-3.1-4.8-5.9V4z",
  people:
    "M6 7.6a2.3 2.3 0 1 0 0-4.6 2.3 2.3 0 0 0 0 4.6zM2 13c.3-2.2 1.8-3.4 4-3.4s3.7 1.2 4 3.4M10.6 3.3a2.2 2.2 0 0 1 0 4.1M11.8 9.9c1.3.5 2.1 1.5 2.3 3.1",
  computer: "M3.5 3.5h9v6.2h-9zM2 12.5h12",
  cloud: "M4.6 12.4a2.9 2.9 0 0 1-.3-5.8 3.9 3.9 0 0 1 7.5.8 2.5 2.5 0 0 1-.3 5z",
  timer: "M8 4.2a4.8 4.8 0 1 0 0 9.6 4.8 4.8 0 0 0 0-9.6zM8 6.6v2.6l1.7 1M6.6 2.2h2.8",
  list: "M3 4h10M3 8h10M3 12h10",
  settings:
    "M8 5.8a2.2 2.2 0 1 0 0 4.4 2.2 2.2 0 0 0 0-4.4zM8 1.8v1.8m0 8.8v1.8M1.8 8h1.8m8.8 0h1.8M3.6 3.6l1.3 1.3m6.2 6.2 1.3 1.3m0-8.8-1.3 1.3m-6.2 6.2-1.3 1.3",
} as const
export type IconName = keyof typeof paths

export function Icon({ name }: { readonly name: IconName }) {
  return (
    <svg className="i" viewBox="0 0 16 16" aria-hidden="true">
      <path d={paths[name]} />
    </svg>
  )
}

/** Larger signs of two tones: a soft shape, and what is drawn on it. */
const signs = {
  ask: [
    "M7 4h10a4 4 0 0 1 4 4v5a4 4 0 0 1-4 4h-4.6L8 20.6V17H7a4 4 0 0 1-4-4V8a4 4 0 0 1 4-4z",
    "M8 10.6h.01M12 10.6h.01M16 10.6h.01",
  ],
  document: [
    "M8 2.5h6.2L19.5 8v10.5a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3v-13a3 3 0 0 1 3-3z",
    "M8.8 12h6.4M8.8 16h4",
  ],
  play: ["M12 2.5a9.5 9.5 0 1 1 0 19 9.5 9.5 0 0 1 0-19z", "M10.2 8.6v6.8l5.4-3.4z"],
  pencil: [
    "M7 3h10a4 4 0 0 1 4 4v10a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V7a4 4 0 0 1 4-4z",
    "m8 16 .7-3 6-6 2.3 2.3-6 6z",
  ],
  flask: [
    "M9.5 3h5v6l5 8.6A2.3 2.3 0 0 1 17.5 21h-11a2.3 2.3 0 0 1-2-3.4l5-8.6z",
    "M8.5 3h7M7.5 15.5h9",
  ],
} as const
export type SignName = keyof typeof signs

export function Sign({
  name,
  calls,
}: {
  readonly name: SignName
  /** Whether it is the person's turn. */
  readonly calls: boolean
}) {
  const [shape, drawing] = signs[name]
  return (
    <svg className={calls ? "sign calls" : "sign"} viewBox="0 0 24 24" aria-hidden="true">
      <path className="shape" d={shape} />
      <path d={drawing} />
    </svg>
  )
}

export function ChatIcon() {
  return (
    <svg
      className="chat"
      width="18"
      height="18"
      viewBox="-0.75 -0.75 19.5 19.5"
      aria-hidden="true"
    >
      <path
        d="M9.00002 1C4.58181 1 1.00002 4.58179 1.00002 9C1.00002 10.4506 1.39246 11.8068 2.06488 12.977C2.09295 13.0343 2.13116 13.1672 2.13177 13.3972C2.13238 13.6268 2.09518 13.9039 2.01741 14.1997C1.85824 14.8052 1.55932 15.3797 1.2194 15.72C1.01031 15.9293 0.943812 16.242 1.04964 16.5183C1.15547 16.7946 1.41385 16.9828 1.70928 16.9989C2.44913 17.0391 3.26319 16.8932 3.96902 16.6876C4.4872 16.5366 4.98601 16.3421 5.39182 16.1345C5.91986 16.4026 6.63844 16.6947 7.52247 16.8619C8.00127 16.9526 8.49599 17 9.00002 17C13.4182 17 17 13.4182 17 9C17 4.58179 13.4182 1 9.00002 1Z"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
      />
    </svg>
  )
}

/** The faces in `faces.webp`, left to right. The first is whoever leads. */
const drawn = [
  "",
  "Wren",
  "Tamsin",
  "Juno",
  "Orla",
  "Pike",
  "Sable",
  "Moss",
  "Fenn",
  "Nia",
  "Iris",
  "Cole",
  "Bram",
  "Lena",
  "Rhea",
  "Taj",
  "Vera",
  "Milo",
  "Suki",
  "Enzo",
  "Nell",
  "Hugo",
  "Ines",
  "Otto",
]
/** Names a helper can be given: each has a face of its own. */
export const helperNames: readonly string[] = drawn.slice(1)

function faceOf(name: string, leads: boolean): number {
  if (leads) return 0
  const own = drawn.findIndex((each) => each.toLowerCase() === name.toLowerCase())
  if (own > 0) return own
  let sum = 0
  for (const character of name) sum = (sum * 31 + (character.codePointAt(0) ?? 0)) % 9_973
  return 1 + (sum % (drawn.length - 1))
}

export function Face({
  name = "",
  leads = false,
  size = 28,
  busy = false,
}: {
  readonly name?: string
  readonly leads?: boolean
  readonly size?: number
  readonly busy?: boolean
}) {
  return (
    <span
      className={busy ? "face busy" : "face"}
      style={{ "--s": `${size}px`, "--i": faceOf(name, leads) } as CSSProperties}
      aria-hidden="true"
    />
  )
}

export function Faces({
  members,
  size,
}: {
  readonly members: readonly Member[]
  readonly size: number
}) {
  return (
    <span className="faces" role="img" aria-label={`${members.length} agents`}>
      {members.slice(0, 3).map((each) => (
        <Face key={each.id} name={each.name} leads={each.leads} size={size} />
      ))}
      {members.length > 3 ? (
        <b className="num">{members.length.toLocaleString("en-US")}</b>
      ) : null}
    </span>
  )
}

export const verdictWords: Readonly<Record<Verdict, readonly [string, IconName]>> = {
  kept: ["Kept", "check"],
  noise: ["No clear gain", "flat"],
  rejected: ["Not kept", "flat"],
  worse: ["Worse", "down"],
  limit: ["Over the limit", "stop"],
  running: ["Running", "spin"],
  stopped: ["Stopped", "stop"],
}

export function VerdictMark({
  verdict,
  progress,
}: {
  readonly verdict: Verdict
  /** How far it is, from 0 to 1, for one that runs. */
  readonly progress?: number | undefined
}) {
  const [word, icon] = verdictWords[verdict]
  return (
    <span className={`verd ${verdict}`}>
      <Icon name={icon} />
      <span className="lbl">
        {verdict === "running" && progress !== undefined
          ? `${Math.round(progress * 100)}% done`
          : word}
      </span>
    </span>
  )
}

export function Dot({ hue }: { readonly hue: number | undefined }) {
  return (
    <i
      className="dot"
      style={{ background: hue === undefined ? "var(--ink3)" : `var(--c${hue})` }}
    />
  )
}

export function Progress({ run }: { readonly run: Run | undefined }) {
  if (run?.verdict !== "running" || run.progress === undefined) return null
  return (
    <span
      className="prog"
      role="progressbar"
      aria-label={`Run ${run.n}`}
      aria-valuenow={Math.round(run.progress * 100)}
    >
      <i style={{ transform: `scaleX(${run.progress})` }} />
    </span>
  )
}

/** One word of a few, under a lens that slides to it. */
export function Pill<Id extends string>({
  label,
  options,
  value,
  onChange,
  small = false,
  tabs = false,
}: {
  readonly label: string
  readonly options: readonly {
    readonly id: Id
    readonly name: string
    readonly count?: number
  }[]
  readonly value: Id
  readonly onChange: (id: Id) => void
  readonly small?: boolean
  readonly tabs?: boolean
}) {
  const box = useRef<HTMLDivElement>(null)
  const lens = useRef<HTMLElement>(null)
  useLayoutEffect(() => {
    const place = () => {
      const on = box.current?.querySelector<HTMLElement>("[data-on]")
      if (on == null || lens.current === null) return
      lens.current.style.width = `${on.offsetWidth}px`
      lens.current.style.transform = `translateX(${on.offsetLeft}px)`
    }
    place()
    if (box.current === null || typeof ResizeObserver === "undefined") return undefined
    const sized = new ResizeObserver(place)
    sized.observe(box.current)
    return () => sized.disconnect()
  }, [value, options])
  const onKeyDown = (event: KeyboardEvent) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key]
    if (step === undefined || !tabs) return
    event.preventDefault()
    const at = options.findIndex((each) => each.id === value)
    const next = options[(at + step + options.length) % options.length]
    if (next === undefined) return
    onChange(next.id)
    requestAnimationFrame(() => {
      document.querySelector<HTMLElement>(`[data-pill="${label}"] [data-on]`)?.focus()
    })
  }
  return (
    <div
      ref={box}
      className={small ? "pill sm" : "pill"}
      data-pill={label}
      role={tabs ? "tablist" : "group"}
      aria-label={label}
      onKeyDown={onKeyDown}
    >
      <i ref={lens} />
      {options.map((each) => {
        const on = each.id === value
        return (
          <button
            key={each.id}
            type="button"
            {...(on ? { "data-on": "" } : {})}
            {...(tabs
              ? { role: "tab", "aria-selected": on, tabIndex: on ? 0 : -1 }
              : { "aria-pressed": on })}
            onClick={() => onChange(each.id)}
          >
            {each.name}
            {each.count === undefined ? null : <b className="num">{many(each.count)}</b>}
          </button>
        )
      })}
    </div>
  )
}

export interface Action {
  readonly pending: boolean
  readonly trouble: string | undefined
  readonly run: () => Promise<boolean>
}

/** Something asked of Nessa: once at a time, and with why it could not be done. */
export function useAction(action: () => Promise<void>): Action {
  const [pending, setPending] = useState(false)
  const [trouble, setTrouble] = useState<string | undefined>()
  const run = async () => {
    if (pending) return false
    setPending(true)
    setTrouble(undefined)
    try {
      await action()
      return true
    } catch (cause) {
      setTrouble(failureText(cause))
      return false
    } finally {
      setPending(false)
    }
  }
  return { pending, trouble, run }
}

export function Trouble({ of }: { readonly of: string | undefined }) {
  return of === undefined ? null : (
    <p className="trouble" role="alert">
      {of}
    </p>
  )
}

export const many = (n: number) => n.toLocaleString("en-US")

/** One line to say something in. What was typed stays until it is sent. */
export function Say({
  label,
  onSay,
  sent,
}: {
  readonly label: string
  readonly onSay: (text: string) => Promise<void>
  /** What to answer once it is on its way. */
  readonly sent: string
}) {
  const [text, setText] = useState("")
  const [done, setDone] = useState(false)
  const say = useAction(async () => {
    await onSay(text.trim())
  })
  const submit = async () => {
    if (text.trim() === "" || say.pending) return
    if (await say.run()) {
      setText("")
      setDone(true)
    }
  }
  return (
    <div className="saying">
      <div className="ask">
        <input
          aria-label={label}
          placeholder={label}
          value={text}
          maxLength={2_000}
          autoComplete="off"
          onChange={(event) => {
            setText(event.target.value)
            setDone(false)
          }}
          onKeyDown={(event) => {
            if (event.key !== "Enter" || event.nativeEvent.isComposing) return
            event.preventDefault()
            void submit()
          }}
        />
        <button
          type="button"
          className="btn main round"
          aria-label="Send"
          disabled={text.trim() === "" || say.pending}
          onClick={() => void submit()}
        >
          <Icon name="send" />
        </button>
      </div>
      <Trouble of={say.trouble} />
      <p className="said" role="status">
        {done ? sent : ""}
      </p>
    </div>
  )
}

/** Says what is about to be lost or paid, and asks. */
export function Confirm({
  title,
  children,
  yes,
  no,
  loses = true,
  onYes,
  onNo,
}: {
  readonly title: string
  readonly children: ReactNode
  /** Whether something is lost by it, which its button shows. */
  readonly loses?: boolean
  readonly yes: string
  readonly no: string
  readonly onYes: () => Promise<void>
  readonly onNo: () => void
}) {
  const act = useAction(onYes)
  const id = useId()
  const box = useRef<HTMLElement>(null)
  useEffect(() => box.current?.focus(), [])
  return (
    <section
      ref={box}
      className="card confirm"
      role="group"
      aria-labelledby={id}
      tabIndex={-1}
    >
      <h2 id={id}>{title}</h2>
      <p className="sub">{children}</p>
      <Trouble of={act.trouble} />
      <div className="end">
        <button
          type="button"
          className={loses ? "btn danger" : "btn main"}
          disabled={act.pending}
          onClick={() => void act.run()}
        >
          {yes}
        </button>
        <button type="button" className="quiet" disabled={act.pending} onClick={onNo}>
          {no}
        </button>
      </div>
    </section>
  )
}

export function Back({
  to,
  onBack,
}: {
  readonly to: string
  readonly onBack: () => void
}) {
  return (
    <button type="button" className="quiet back" onClick={onBack}>
      <Icon name="back" />
      <span className="clip">{to}</span>
    </button>
  )
}

/**
 * Fields that Enter hands in. Nessa's frame has no `allow-forms`, so a browser
 * drops a real form's submit without a word, and its button does nothing.
 */
export function Fields({
  className,
  onEnter,
  children,
}: {
  readonly className: string
  readonly onEnter: () => void
  readonly children: ReactNode
}) {
  return (
    <div
      className={className}
      onKeyDown={(event) => {
        if (
          event.key !== "Enter" ||
          event.nativeEvent.isComposing ||
          !(event.target instanceof HTMLInputElement)
        )
          return
        event.preventDefault()
        onEnter()
      }}
    >
      {children}
    </div>
  )
}
