/** The plugin's own settings, saved together. */
import { useId, useState } from "react"

import { bytesOf } from "../brief.ts"
import { agents, maxInstructionBytes, type Settings } from "../settings.ts"
import { Back, Trouble, useAction } from "./parts.tsx"
import { Choose } from "./menu.tsx"

export function SettingsScreen({
  settings,
  revision,
  onSave,
  onBack,
}: {
  readonly settings: Settings
  /** The revision `settings` were read at, 0 when none were saved. */
  readonly revision: number
  readonly onSave: (settings: Settings, revision: number) => Promise<number>
  readonly onBack: () => void
}) {
  const id = useId()
  const [agent, setAgent] = useState(settings.agent ?? "")
  const [runs, setRuns] = useState(String(settings.runs))
  const [instructions, setInstructions] = useState(settings.instructions)
  // What the fields started from, not the newest: a save made elsewhere since is
  // refused rather than overwritten unseen.
  const [from, setFrom] = useState(revision)
  const [saved, setSaved] = useState(false)
  const limit = Number(runs)
  const tooLong = bytesOf(instructions) > maxInstructionBytes
  const ready = Number.isInteger(limit) && limit >= 1 && limit <= 1_000 && !tooLong
  const save = useAction(async () => {
    setFrom(
      await onSave(
        {
          runs: limit,
          instructions,
          ...(agent === "" ? {} : { agent }),
          ...(settings.layout === undefined ? {} : { layout: settings.layout }),
        },
        from,
      ),
    )
    setSaved(true)
  })
  const edit =
    <Value,>(set: (value: Value) => void) =>
    (value: Value) => {
      set(value)
      setSaved(false)
    }
  return (
    <section className="view new" aria-label="Experiment settings">
      <Back to="Experiments" onBack={onBack} />
      <h1>Settings</h1>
      <p className="sub">
        What a new experiment starts from. Those under way stay as they are.
      </p>
      <div className="form" style={{ marginTop: 20 }}>
        <div>
          <label htmlFor={`${id}-agent`}>Led by</label>
          <Choose
            id={`${id}-agent`}
            value={agent}
            options={[
              { id: "", name: "Nessa's default" },
              ...agents.map((each) => ({ id: each.id as string, name: each.name })),
            ]}
            onChange={edit(setAgent)}
          />
        </div>
        <div>
          <label htmlFor={`${id}-runs`}>
            Number of runs<small>The limit it is offered</small>
          </label>
          <input
            id={`${id}-runs`}
            type="text"
            inputMode="numeric"
            className="number"
            value={runs}
            onChange={(event) => edit(setRuns)(event.target.value)}
          />
        </div>
      </div>
      <label className="l above" htmlFor={`${id}-instructions`}>
        Told to every new experiment
      </label>
      <textarea
        id={`${id}-instructions`}
        className="big-ask small-ask"
        value={instructions}
        placeholder="Never push to main. Ask before using a paid service."
        onChange={(event) => edit(setInstructions)(event.target.value)}
      />
      {tooLong ? (
        <p className="trouble" role="alert">
          This is too long. Keep it under {maxInstructionBytes.toLocaleString("en-US")}{" "}
          characters.
        </p>
      ) : null}
      <Trouble of={save.trouble} />
      <div className="end">
        <button
          type="button"
          className="btn main"
          disabled={!ready || save.pending || saved}
          onClick={() => void save.run()}
        >
          {saved ? "Saved" : "Save"}
        </button>
      </div>
    </section>
  )
}
