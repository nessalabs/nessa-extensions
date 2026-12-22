/**
 * One experiment. With a plan it is the same full view the MCP App shows,
 * drawn from the records as they arrive; before that it says what is being
 * waited for. Records that could not be shown are named, with a way to ask
 * the agent for them again.
 */
import { useState } from "react"

import { ExperimentSurface } from "../app/surface.tsx"
import type { OpenFile, Schedule } from "../app/use-open-file.ts"
import { heldReads } from "./held-reads.ts"
import type { Entry, RecordProblem } from "./notebook.ts"
import { standing } from "./standing.ts"
import { failureText } from "./store.ts"

const openFile: OpenFile = () =>
  Promise.resolve({
    kind: "refused",
    reason: "Files open in the experiment's chat.",
  })

interface Action {
  readonly pending: boolean
  readonly trouble: string | undefined
  readonly done: boolean
  readonly run: () => Promise<void>
}

function useAction(action: () => Promise<void>): Action {
  const [pending, setPending] = useState(false)
  const [trouble, setTrouble] = useState<string | undefined>()
  const [done, setDone] = useState(false)
  const run = async () => {
    if (pending) return
    setPending(true)
    setTrouble(undefined)
    try {
      await action()
      setDone(true)
    } catch (cause) {
      setTrouble(failureText(cause))
    } finally {
      setPending(false)
    }
  }
  return { pending, trouble, done, run }
}

function Problems({
  problems,
  onTell,
}: {
  readonly problems: readonly RecordProblem[]
  readonly onTell: () => Promise<void>
}) {
  const tell = useAction(onTell)
  return (
    <details className="plugin-problems">
      <summary>
        {problems.length === 1
          ? "1 record can't be shown"
          : `${problems.length} records can't be shown`}
      </summary>
      <ul>
        {problems.slice(0, 20).map((problem) => (
          <li key={problem.key}>
            <code>{problem.key.split("/").slice(2).join("/")}</code> {problem.message}
          </li>
        ))}
      </ul>
      {tell.trouble === undefined ? null : <p role="alert">{tell.trouble}</p>}
      {tell.done ? (
        <p role="status">The agent was asked to write them again.</p>
      ) : (
        <button
          type="button"
          className="plugin-button"
          disabled={tell.pending}
          onClick={() => void tell.run()}
        >
          Ask the agent to fix them
        </button>
      )}
    </details>
  )
}

function OpenChat({ onOpen }: { readonly onOpen: () => Promise<void> }) {
  const open = useAction(onOpen)
  return (
    <>
      <button
        type="button"
        className="plugin-button"
        disabled={open.pending}
        onClick={() => void open.run()}
      >
        Open chat
      </button>
      {open.trouble === undefined ? null : <p role="alert">{open.trouble}</p>}
    </>
  )
}

function Remove({ onRemove }: { readonly onRemove: () => Promise<void> }) {
  const [asking, setAsking] = useState(false)
  const remove = useAction(onRemove)
  if (!asking)
    return (
      <button type="button" className="plugin-button" onClick={() => setAsking(true)}>
        Delete experiment
      </button>
    )
  return (
    <div className="plugin-confirm" role="group" aria-label="Delete this experiment?">
      <p>
        This deletes its results. Its chat stays in the Experiments project; open it first
        to stop the agent if it is still working.
      </p>
      {remove.trouble === undefined ? null : <p role="alert">{remove.trouble}</p>}
      <div className="plugin-actions">
        <button
          type="button"
          className="plugin-button"
          data-danger=""
          disabled={remove.pending}
          onClick={() => void remove.run()}
        >
          Delete
        </button>
        <button
          type="button"
          className="plugin-button"
          disabled={remove.pending}
          onClick={() => setAsking(false)}
        >
          Keep
        </button>
      </div>
    </div>
  )
}

/** What there is to say before there is a plan to draw. */
function Unplanned({
  entry,
  trouble,
  start,
  onBack,
}: {
  readonly entry: Entry
  readonly trouble: string | undefined
  readonly start: Action
  readonly onBack: () => void
}) {
  const { about, broken, started, problems } = entry
  return (
    <section className="plugin-page" aria-label={about.title}>
      <header className="plugin-header">
        <div>
          <h1 className="plugin-title">{about.title}</h1>
          <p className="plugin-muted plugin-goal">{about.goal}</p>
        </div>
        <button
          type="button"
          className="plugin-button"
          aria-label="Back to all experiments"
          onClick={onBack}
        >
          Back
        </button>
      </header>
      {broken ? null : started ? (
        <p className="plugin-muted" role="status">
          {problems.length > 0
            ? "The plan can't be shown yet."
            : "The agent is planning the experiment and measuring where it starts. This fills in as it works."}
        </p>
      ) : (
        <div className="plugin-empty">
          <p className="plugin-empty-title">This experiment hasn't started</p>
          {trouble === undefined ? null : (
            <p className="plugin-trouble" role="alert">
              {trouble}
            </p>
          )}
          <button
            type="button"
            className="plugin-button"
            data-primary=""
            disabled={start.pending}
            onClick={() => void start.run()}
          >
            {start.pending ? "Starting…" : "Start it"}
          </button>
        </div>
      )}
    </section>
  )
}

export function ExperimentPage({
  entry,
  startTrouble,
  schedule,
  onStart,
  onTell,
  onOpenChat,
  onRemove,
  onBack,
}: {
  readonly entry: Entry
  /** Why it did not start when it was made. */
  readonly startTrouble: string | undefined
  readonly schedule: Schedule
  readonly onStart: () => Promise<void>
  readonly onTell: () => Promise<void>
  readonly onOpenChat: () => Promise<void>
  readonly onRemove: () => Promise<void>
  readonly onBack: () => void
}) {
  const start = useAction(onStart)
  const { experiment, problems } = entry
  const trouble = start.trouble ?? (start.done ? undefined : startTrouble)
  return (
    <div className={experiment === undefined ? undefined : "experiment"}>
      {experiment === undefined ? (
        <Unplanned entry={entry} trouble={trouble} start={start} onBack={onBack} />
      ) : (
        <ExperimentSurface
          experiment={experiment}
          snapshotToken={0}
          runsOpenable
          active
          open={openFile}
          schedule={schedule}
          reads={heldReads}
          onBack={onBack}
          backLabel="Back to all experiments"
          notice={standing(entry)}
        />
      )}
      <footer className="plugin-foot">
        {problems.length === 0 ? null : (
          <Problems key={entry.problemsRevision} problems={problems} onTell={onTell} />
        )}
        {entry.started && !entry.broken ? <OpenChat onOpen={onOpenChat} /> : null}
        <Remove onRemove={onRemove} />
      </footer>
    </div>
  )
}
