/** Making an experiment: what to improve, where, and how many runs it may take. */
import { useId, useState } from "react"

import { PageForm } from "./form.tsx"
import type { NewExperiment } from "./store.ts"
import { failureText } from "./store.ts"
import type { Settings } from "./settings.ts"

export function NewPage({
  settings,
  onCreate,
  onBack,
}: {
  readonly settings: Settings
  readonly onCreate: (made: NewExperiment) => Promise<void>
  readonly onBack: () => void
}) {
  const id = useId()
  const [title, setTitle] = useState("")
  const [goal, setGoal] = useState("")
  const [folder, setFolder] = useState("")
  const [runs, setRuns] = useState(String(settings.runs))
  const [pending, setPending] = useState(false)
  const [trouble, setTrouble] = useState<string | undefined>()
  const spend = Number(runs)
  const ready =
    title.trim() !== "" &&
    goal.trim() !== "" &&
    Number.isInteger(spend) &&
    spend >= 1 &&
    spend <= 1_000

  const submit = async () => {
    if (!ready || pending) return
    setPending(true)
    setTrouble(undefined)
    try {
      await onCreate({
        title: title.trim(),
        goal: goal.trim(),
        runs: spend,
        ...(folder.trim() === "" ? {} : { folder: folder.trim() }),
      })
    } catch (cause) {
      setTrouble(failureText(cause))
      setPending(false)
    }
  }

  return (
    <section className="plugin-page" aria-label="New experiment">
      <header className="plugin-header">
        <h1 className="plugin-title">New experiment</h1>
        <button type="button" className="plugin-button" onClick={onBack}>
          Back
        </button>
      </header>
      <PageForm label="New experiment" onSubmit={() => void submit()}>
        <label htmlFor={`${id}-title`}>Name</label>
        <input
          id={`${id}-title`}
          value={title}
          maxLength={120}
          autoComplete="off"
          placeholder="Raise the support bot's pass rate"
          onChange={(event) => setTitle(event.target.value)}
        />
        <label htmlFor={`${id}-goal`}>What to improve, and how it is measured</label>
        <textarea
          id={`${id}-goal`}
          value={goal}
          rows={6}
          maxLength={2_000}
          placeholder="More of the cases in evals/support should pass. Run pnpm eval and read the pass rate. Cost per case must not rise by more than 10%."
          onChange={(event) => setGoal(event.target.value)}
        />
        <label htmlFor={`${id}-folder`}>Folder or repository (optional)</label>
        <input
          id={`${id}-folder`}
          value={folder}
          maxLength={400}
          autoComplete="off"
          onChange={(event) => setFolder(event.target.value)}
        />
        <label htmlFor={`${id}-runs`}>Most runs it may take</label>
        <input
          id={`${id}-runs`}
          className="plugin-number"
          type="number"
          min={1}
          max={1_000}
          value={runs}
          onChange={(event) => setRuns(event.target.value)}
        />
        {trouble === undefined ? null : (
          <p className="plugin-trouble" role="alert">
            {trouble}
          </p>
        )}
        <button
          type="button"
          className="plugin-button"
          data-primary=""
          disabled={!ready || pending}
          onClick={() => void submit()}
        >
          {pending ? "Starting…" : "Start experiment"}
        </button>
      </PageForm>
    </section>
  )
}
