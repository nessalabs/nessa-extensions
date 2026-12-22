/** Every experiment, newest first, and the way to make one. Props in. */
import { useMemo } from "react"

import { countLabel } from "../app/count.ts"
import { Delta } from "../app/kit-stand-in/index.ts"
import { headline } from "../app/page-reading.ts"
import { sparkline } from "../app/sparkline.ts"
import { Sparkline } from "../app/sparkline.tsx"
import { climb } from "../model/index.ts"
import type { Entry } from "./notebook.ts"
import { standing } from "./standing.ts"

const line = { width: 120, height: 32 }

function Row({
  entry,
  onOpen,
}: {
  readonly entry: Entry
  readonly onOpen: (id: string) => void
}) {
  const { experiment } = entry
  const read = useMemo(
    () =>
      experiment === undefined
        ? undefined
        : {
            head: headline(experiment),
            line: sparkline(
              climb(experiment).best.map((step) => ({ at: step.at, value: step.value })),
              line.width,
              line.height,
            ),
          },
    [experiment],
  )
  const change = read?.head.change
  return (
    <li>
      <button type="button" className="experiment-row" onClick={() => onOpen(entry.id)}>
        <span className="experiment-row-text">
          <span className="experiment-row-title">{entry.about.title}</span>
          <span className="experiment-row-detail">
            {standing(entry)}
            {experiment === undefined
              ? null
              : ` · ${countLabel(experiment.runs.length, { one: "run", other: "runs" })}`}
          </span>
        </span>
        {read === undefined ? null : <Sparkline {...read.line} />}
        <span className="experiment-row-value">
          {read?.head.value ?? null}
          {change === undefined ? null : (
            <Delta value={change.value} tone={change.tone} format={() => change.size} />
          )}
        </span>
      </button>
    </li>
  )
}

export function ListPage({
  entries,
  onOpen,
  onNew,
  onSettings,
}: {
  readonly entries: readonly Entry[]
  readonly onOpen: (id: string) => void
  readonly onNew: () => void
  readonly onSettings: () => void
}) {
  return (
    <section className="plugin-page" aria-label="Experiments">
      <header className="plugin-header">
        <h1 className="plugin-title">Experiments</h1>
        <div className="plugin-actions">
          <button type="button" className="plugin-button" onClick={onSettings}>
            Settings
          </button>
          <button type="button" className="plugin-button" data-primary="" onClick={onNew}>
            New experiment
          </button>
        </div>
      </header>
      {entries.length === 0 ? (
        <div className="plugin-empty">
          <p className="plugin-empty-title">No experiments yet</p>
          <p className="plugin-muted">
            Say what to improve and how to measure it. An agent tries changes one at a
            time and keeps what helps.
          </p>
        </div>
      ) : (
        <ul className="experiment-rows">
          {entries.map((entry) => (
            <Row key={entry.id} entry={entry} onOpen={onOpen} />
          ))}
        </ul>
      )}
    </section>
  )
}
