/** What a new experiment starts from. Every change is kept as it is made. */
import { useEffect, useRef, useState } from "react"

import { bytesOf } from "../brief.ts"
import type { Helper, Limits, Runner } from "../notebook.ts"
import { leadOf, maxInstructionBytes, startsWith, type Settings } from "../settings.ts"
import { failureText } from "../store.ts"
import { Helpers, Model, Stops, type PickModel } from "./choices.tsx"
import { Back, Trouble } from "./parts.tsx"
import { Term } from "./setup.tsx"

const told = "Told to every new experiment"

export function SettingsScreen({
  settings,
  after,
  onModel,
  onChange,
  onBack,
}: {
  readonly settings: Settings
  readonly after: (ms: number, run: () => void) => () => void
  readonly onModel: PickModel
  readonly onChange: (change: Partial<Settings>) => Promise<void>
  /** To the list, where this has no tab of its own. */
  readonly onBack?: (() => void) | undefined
}) {
  const begins = startsWith(settings)
  const [lead, setLead] = useState<Runner>(() => leadOf(settings))
  const [helpers, setHelpers] = useState<readonly Helper[]>(begins.helpers)
  const [limits, setLimits] = useState<Limits>(begins.limits)
  const [words, setWords] = useState(settings.instructions)
  const [state, setState] = useState<"saved" | "saving" | undefined>()
  const [trouble, setTrouble] = useState<string | undefined>()
  const waiting = useRef<{
    readonly change: Partial<Settings>
    readonly stop: () => void
  }>(undefined)
  const long = bytesOf(words) > maxInstructionBytes
  const save = async (change: Partial<Settings>) => {
    waiting.current?.stop()
    waiting.current = undefined
    try {
      await onChange(change)
      setTrouble(undefined)
      setState("saved")
    } catch (cause) {
      setState(undefined)
      setTrouble(failureText(cause))
    }
  }
  /** Kept once nothing was changed for a moment, or when the page is left. */
  const soon = (change: Partial<Settings>) => {
    waiting.current?.stop()
    const all = { ...waiting.current?.change, ...change }
    setState("saving")
    waiting.current = { change: all, stop: after(500, () => void save(all)) }
  }
  const now = () => {
    if (waiting.current !== undefined) void save(waiting.current.change)
  }
  const leave = useRef(now)
  leave.current = now
  useEffect(() => {
    const hidden = () => leave.current()
    window.addEventListener("pagehide", hidden)
    document.addEventListener("visibilitychange", hidden)
    return () => {
      window.removeEventListener("pagehide", hidden)
      document.removeEventListener("visibilitychange", hidden)
      leave.current()
    }
  }, [])
  return (
    <section className="planning" aria-label="Experiment settings">
      {onBack === undefined ? null : <Back to="Experiments" onBack={onBack} />}
      <div className="titled">
        <h1>New experiments start with</h1>
        <span className="sub" role="status">
          {state === "saved" ? "Saved" : ""}
        </span>
      </div>
      <dl className="terms">
        <Term name="Led by">
          <Model
            label="Led by"
            value={lead}
            onPick={onModel}
            onChange={(next) => {
              setLead(next)
              soon(leadOf({ instructions: "", ...next }))
            }}
          />
        </Term>
        <Term name="Helpers">
          <Helpers
            value={helpers}
            onPick={onModel}
            onChange={(next) => {
              setHelpers(next)
              soon({ helpers: [...next] })
            }}
            onClose={now}
          />
        </Term>
        <Term name="Stops">
          <Stops
            value={limits}
            onChange={(next) => {
              setLimits(next)
              soon({ limits: next })
            }}
            onClose={now}
          />
        </Term>
      </dl>
      <h2 className="told">{told}</h2>
      <textarea
        className="words1"
        rows={3}
        aria-label={told}
        placeholder="Never push to main. Ask before using a paid service."
        value={words}
        onChange={(event) => {
          setWords(event.target.value)
          if (bytesOf(event.target.value) <= maxInstructionBytes)
            soon({ instructions: event.target.value })
        }}
        onBlur={now}
      />
      <Trouble
        of={
          long
            ? `This is too long to keep. Stay under ${maxInstructionBytes.toLocaleString("en-US")} characters.`
            : trouble
        }
      />
    </section>
  )
}
