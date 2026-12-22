/** The plugin's own settings, saved together. */
import { useId, useState } from "react"

import { bytesOf } from "./brief.ts"
import { PageForm } from "./form.tsx"
import { maxInstructionBytes, type Settings } from "./settings.ts"
import { failureText } from "./store.ts"

/** The agents Nessa can run. One that is not set up is refused when an experiment starts. */
const agents = [
  { id: "claude", name: "Claude" },
  { id: "codex", name: "Codex" },
  { id: "kiro", name: "Kiro" },
] as const

type Saving =
  | { readonly status: "idle" }
  /** `edited`: the fields moved on from what is being saved. */
  | { readonly status: "saving"; readonly edited: boolean }
  | { readonly status: "saved" }
  | { readonly status: "failed"; readonly message: string }

export function SettingsPage({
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
  const [saving, setSaving] = useState<Saving>({ status: "idle" })
  const spend = Number(runs)
  const tooLong = bytesOf(instructions) > maxInstructionBytes
  const ready = Number.isInteger(spend) && spend >= 1 && spend <= 1_000 && !tooLong
  const edited = () =>
    setSaving((now) =>
      now.status === "saving" ? { status: "saving", edited: true } : { status: "idle" },
    )

  const submit = async () => {
    if (!ready || saving.status === "saving") return
    setSaving({ status: "saving", edited: false })
    try {
      const next = { runs: spend, instructions, ...(agent === "" ? {} : { agent }) }
      setFrom(await onSave(next, from))
      setSaving((now) =>
        now.status === "saving" && now.edited ? { status: "idle" } : { status: "saved" },
      )
    } catch (cause) {
      setSaving({ status: "failed", message: failureText(cause) })
    }
  }

  return (
    <section className="plugin-page" aria-label="Experiment settings">
      <header className="plugin-header">
        <h1 className="plugin-title">Settings</h1>
        <button type="button" className="plugin-button" onClick={onBack}>
          Back
        </button>
      </header>
      <PageForm label="Settings" onSubmit={() => void submit()}>
        <label htmlFor={`${id}-agent`}>Agent that runs new experiments</label>
        <select
          id={`${id}-agent`}
          value={agent}
          onChange={(event) => {
            setAgent(event.target.value)
            edited()
          }}
        >
          <option value="">Nessa's default</option>
          {agents.map((each) => (
            <option key={each.id} value={each.id}>
              {each.name}
            </option>
          ))}
        </select>
        <label htmlFor={`${id}-runs`}>Most runs a new experiment may take</label>
        <input
          id={`${id}-runs`}
          className="plugin-number"
          type="number"
          min={1}
          max={1_000}
          value={runs}
          onChange={(event) => {
            setRuns(event.target.value)
            edited()
          }}
        />
        <label htmlFor={`${id}-instructions`}>
          Instructions for every new experiment (optional)
        </label>
        <textarea
          id={`${id}-instructions`}
          value={instructions}
          rows={5}
          placeholder="Never push to main. Use at most two subagents."
          onChange={(event) => {
            setInstructions(event.target.value)
            edited()
          }}
        />
        {tooLong ? (
          <p className="plugin-trouble" role="alert">
            Shorten the instructions.
          </p>
        ) : null}
        {saving.status === "failed" ? (
          <p className="plugin-trouble" role="alert">
            {saving.message}
          </p>
        ) : null}
        <div className="plugin-actions">
          <button
            type="button"
            className="plugin-button"
            data-primary=""
            disabled={!ready || saving.status === "saving"}
            onClick={() => void submit()}
          >
            Save
          </button>
          {saving.status === "saved" ? (
            <span className="plugin-muted" role="status">
              Saved
            </span>
          ) : null}
        </div>
      </PageForm>
    </section>
  )
}
