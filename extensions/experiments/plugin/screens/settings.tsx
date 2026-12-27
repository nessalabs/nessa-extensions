/** What a new experiment starts from. Every change is kept as it is made. */
import { useState } from "react"

import { bytesOf } from "../brief.ts"
import { leadOf, maxInstructionBytes, startsWith, type Settings } from "../settings.ts"
import { Helpers, Model, Stops, type PickModel } from "./choices.tsx"
import { useDraft } from "./draft.ts"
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
  const draft = useDraft<Partial<Settings>>(onChange, after)
  const { change, state } = draft
  const now = () => void draft.flush()
  const shown = { ...settings, ...draft.held }
  const { helpers, limits } = startsWith(shown)
  /** What was typed and is too long to keep. */
  const [over, setOver] = useState<string | undefined>()
  const words = over ?? shown.instructions
  return (
    <section className="planning" aria-label="Experiment settings">
      {onBack === undefined ? null : (
        <Back to="Experiments" onBack={() => void draft.leave(onBack)} />
      )}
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
            value={leadOf(shown)}
            onPick={onModel}
            onChange={(next) => change(leadOf(next))}
          />
        </Term>
        <Term name="Helpers">
          <Helpers
            value={helpers}
            onPick={onModel}
            onChange={(next) => change({ helpers: [...next] })}
            onClose={now}
          />
        </Term>
        <Term name="Stops">
          <Stops
            value={limits}
            onChange={(next) => change({ limits: next })}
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
          const { value } = event.target
          const long = bytesOf(value) > maxInstructionBytes
          setOver(long ? value : undefined)
          if (!long) change({ instructions: value })
        }}
        onBlur={now}
      />
      <Trouble
        of={
          over !== undefined
            ? `This is too long to keep. Stay under ${maxInstructionBytes.toLocaleString("en-US")} characters.`
            : draft.trouble
        }
      />
    </section>
  )
}
