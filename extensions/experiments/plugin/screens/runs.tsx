/**
 * Every run in one table. Rows stay one line high; what a width leaves out is
 * in the row's own details, which open under it.
 */
import { Fragment, useMemo, useRef, type ReactNode } from "react"

import {
  ago,
  dollars,
  duration,
  measured,
  signed,
  written,
  type Experiment,
  type Run,
} from "../view.ts"
import { useWidth } from "./charts.tsx"
import { Choose, Dot, Face, Icon, Pill, Progress, VerdictMark } from "./parts.tsx"
import type { Go } from "./place.ts"

type Show = "all" | "kept" | "others" | "open"
type ColumnId =
  "n" | "title" | "score" | "change" | "verdict" | "agent" | "guard" | "took"

/** How a person left the table, kept while the experiment is open. */
export interface TableState {
  readonly show: Show
  readonly area: string
  readonly find: string
  readonly sort: ColumnId
  readonly up: boolean
  readonly open: number | undefined
  readonly picked: readonly number[]
  readonly page: number
}
export const firstTable: TableState = {
  show: "all",
  area: "",
  find: "",
  sort: "n",
  up: false,
  open: undefined,
  picked: [],
  page: 0,
}

const pageSize = 25
/** The most runs side by side that can still be read. */
export const mostCompared = 4

interface Column {
  readonly id: ColumnId
  readonly name: string
  readonly right?: boolean
  readonly by: (run: Run) => number | string
  readonly cell: (run: Run) => ReactNode
}

function columnsOf(
  experiment: Experiment,
  now: number,
): Readonly<Record<ColumnId, Column>> {
  const { metric } = experiment
  const [guard] = experiment.guards
  return {
    n: { id: "n", name: "Run", by: (run) => run.n, cell: (run) => run.n },
    title: {
      id: "title",
      name: "What changed",
      by: (run) => run.title.toLowerCase(),
      cell: (run) => <span className="t">{run.title}</span>,
    },
    score: {
      id: "score",
      name: metric?.name ?? "Score",
      right: true,
      by: (run) => run.score ?? -Infinity,
      cell: (run) =>
        run.score === undefined || metric === undefined
          ? run.progress === undefined
            ? ""
            : `${Math.round(run.progress * 100)}%`
          : written(metric, run.score),
    },
    change: {
      id: "change",
      name: "Change",
      right: true,
      by: (run) => run.change ?? -Infinity,
      cell: (run) =>
        run.change === undefined || metric === undefined ? (
          ""
        ) : (
          <span className={run.verdict === "kept" ? "good" : "sub"}>
            {signed(metric, run.change)}
          </span>
        ),
    },
    verdict: {
      id: "verdict",
      name: "Result",
      by: (run) => run.verdict,
      cell: (run) => <VerdictMark verdict={run.verdict} />,
    },
    agent: {
      id: "agent",
      name: "By",
      by: (run) => run.agent?.name ?? "",
      cell: (run) =>
        run.agent === undefined ? (
          ""
        ) : (
          <span className="by">
            <Face name={run.agent.name} leads={run.agent.leads} size={20} />
            {run.agent.name}
          </span>
        ),
    },
    guard: {
      id: "guard",
      name: guard?.name ?? "",
      right: true,
      by: (run) => (guard === undefined ? 0 : (measured(run, guard) ?? -Infinity)),
      cell: (run) => {
        const value = guard === undefined ? undefined : measured(run, guard)
        return guard === undefined || value === undefined ? "" : guard.format(value)
      },
    },
    took: {
      id: "took",
      name: "Took",
      right: true,
      by: (run) => run.minutes,
      cell: (run) => (
        <span className="sub" title={ago(run.startedAt, now)}>
          {duration(run.minutes)}
        </span>
      ),
    },
  }
}

/** The columns that fit, most telling first, in the order they are read. */
function fitting(width: number, guarded: boolean): readonly ColumnId[] {
  if (width < 560) return ["verdict", "title", "score"]
  if (width < 720) return ["n", "title", "score", "verdict"]
  if (width < 880) return ["n", "title", "score", "change", "verdict"]
  return [
    "n",
    "title",
    "score",
    "change",
    "verdict",
    ...(guarded ? (["guard"] as const) : []),
    "agent",
    ...(width < 980 && guarded ? [] : (["took"] as const)),
  ]
}

const widths: Readonly<Partial<Record<ColumnId, number>>> = {
  n: 64,
  score: 118,
  change: 118,
  verdict: 138,
  agent: 108,
  guard: 104,
  took: 104,
}

export function RunsTable({
  experiment,
  now,
  state,
  onState,
  go,
}: {
  readonly experiment: Experiment
  readonly now: number
  readonly state: TableState
  readonly onState: (state: TableState) => void
  readonly go: Go
}) {
  const [ref, width] = useWidth()
  const top = useRef<HTMLDivElement>(null)
  const { runs, approaches } = experiment
  const all = columnsOf(experiment, now)
  const shown = fitting(width, experiment.guards.length > 0)
  const slim = width < 560
  const set = (change: Partial<TableState>) => onState({ ...state, ...change })
  const list = useMemo(() => {
    const words = state.find.toLowerCase().split(/\s+/).filter(Boolean)
    const column = all[state.sort]
    return runs
      .filter((run) =>
        state.show === "kept"
          ? run.verdict === "kept"
          : state.show === "open"
            ? run.open
            : state.show === "others"
              ? !run.open && run.verdict !== "kept"
              : true,
      )
      .filter((run) => state.area === "" || run.approach?.id === state.area)
      .filter((run) => {
        const text = `run ${run.n} ${run.title} ${run.why} ${run.agent?.name ?? ""}`
        return words.every((word) => text.toLowerCase().includes(word))
      })
      .sort((one, other) => {
        const [a, b] = [column.by(one), column.by(other)]
        const order = a < b ? -1 : a > b ? 1 : one.n - other.n
        return state.up ? order : -order
      })
    // The columns read the experiment, which is what `runs` changes with.
  }, [runs, state])
  const pages = Math.max(1, Math.ceil(list.length / pageSize))
  const page = Math.min(state.page, pages - 1)
  const rows = list.slice(page * pageSize, (page + 1) * pageSize)
  const pick = (n: number) =>
    set({
      picked: state.picked.includes(n)
        ? state.picked.filter((each) => each !== n)
        : [...state.picked, n].slice(-mostCompared),
    })
  const span = shown.length + (slim ? 1 : 2)
  if (runs.length === 0)
    return (
      <section className="card">
        <p className="sub">
          No run has started yet. Each change that is tried shows here.
        </p>
      </section>
    )
  return (
    <div ref={ref} className={slim ? "runs slim" : "runs"}>
      <div ref={top} className="tools">
        {slim ? (
          <Choose
            label="Show"
            value={state.show}
            options={[
              { id: "all", name: "All" },
              { id: "kept", name: "Kept" },
              { id: "others", name: "Not kept" },
              { id: "open", name: "Unfinished" },
            ]}
            onChange={(show) => set({ show, page: 0 })}
          />
        ) : (
          <Pill
            small
            label="Show"
            value={state.show}
            options={[
              { id: "all", name: "All" },
              { id: "kept", name: "Kept" },
              { id: "others", name: "Not kept" },
              { id: "open", name: "Unfinished" },
            ]}
            onChange={(show) => set({ show, page: 0 })}
          />
        )}
        {approaches.length === 0 ? null : (
          <Choose
            label="Approach"
            value={state.area}
            options={[
              { id: "", name: "Every approach" },
              ...approaches.map((each) => ({ id: each.id, name: each.name })),
            ]}
            onChange={(area) => set({ area, page: 0 })}
          />
        )}
        <label className="find">
          <Icon name="find" />
          <input
            aria-label="Find a run"
            placeholder="Find a run"
            value={state.find}
            onChange={(event) => set({ find: event.target.value, page: 0 })}
          />
        </label>
      </div>
      {width === 0 ? null : (
        <div className="sheet-table">
          <table>
            <colgroup>
              {slim ? null : <col style={{ width: 44 }} />}
              {shown.map((id) => (
                <col
                  key={id}
                  style={{
                    width: slim ? { verdict: 34, score: 92 }[id as string] : widths[id],
                  }}
                />
              ))}
              <col style={{ width: 40 }} />
            </colgroup>
            <thead>
              <tr>
                {slim ? null : (
                  <th>
                    <span className="sr">Compare</span>
                  </th>
                )}
                {shown.map((id) => {
                  const column = all[id]
                  const on = state.sort === id
                  return (
                    <th
                      key={id}
                      className={column.right === true ? "r" : ""}
                      aria-sort={on ? (state.up ? "ascending" : "descending") : "none"}
                    >
                      <button
                        type="button"
                        title={column.name}
                        data-on={on ? "" : undefined}
                        data-up={on && state.up ? "" : undefined}
                        onClick={() =>
                          set({
                            sort: id,
                            up: on ? !state.up : id === "title" || id === "agent",
                          })
                        }
                      >
                        <span className={slim && id === "verdict" ? "sr" : "clip"}>
                          {id === "score" && column.name.length > 12
                            ? "Score"
                            : column.name}
                        </span>
                        <Icon name="down" />
                      </button>
                    </th>
                  )
                })}
                <th>
                  <span className="sr">Details</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((run) => {
                const open = state.open === run.n
                const picked = state.picked.includes(run.n)
                return (
                  <Fragment key={run.n}>
                    <tr
                      className={picked ? "picked" : ""}
                      onClick={(event) => {
                        if (
                          (event.target as Element).closest("[data-stop]") !== null ||
                          document.getSelection()?.toString()
                        )
                          return
                        set({ open: open ? undefined : run.n })
                      }}
                    >
                      {slim ? null : (
                        <td data-stop="">
                          {run.open ? null : (
                            <input
                              type="checkbox"
                              checked={picked}
                              aria-label={`Compare run ${run.n}`}
                              onChange={() => pick(run.n)}
                            />
                          )}
                        </td>
                      )}
                      {shown.map((id) => (
                        <td
                          key={id}
                          className={
                            all[id].right === true ? "r num" : id === "n" ? "num" : ""
                          }
                        >
                          {all[id].cell(run)}
                        </td>
                      ))}
                      <td>
                        <button
                          type="button"
                          className={open ? "unfold open" : "unfold"}
                          data-stop=""
                          aria-expanded={open}
                          aria-label={`${open ? "Close" : "Show"} run ${run.n}`}
                          onClick={() => set({ open: open ? undefined : run.n })}
                        >
                          <Icon name="next" />
                        </button>
                      </td>
                    </tr>
                    {open ? (
                      <tr className="details">
                        <td colSpan={span}>
                          <div className="opened">
                            <p>{whyOf(run)}</p>
                            <Progress run={run} />
                            <dl>
                              {(Object.keys(all) as ColumnId[])
                                .filter(
                                  (id) =>
                                    !shown.includes(id) &&
                                    (id !== "guard" || experiment.guards.length > 0),
                                )
                                .map((id) => [id, all[id].cell(run)] as const)
                                .filter(([, cell]) => cell !== "")
                                .map(([id, cell]) => (
                                  <div key={id}>
                                    <dt>{all[id].name}</dt>
                                    <dd>{cell}</dd>
                                  </div>
                                ))}
                              {run.approach === undefined ? null : (
                                <div>
                                  <dt>Approach</dt>
                                  <dd className="by">
                                    <Dot hue={run.approach.hue} />
                                    {run.approach.name}
                                  </dd>
                                </div>
                              )}
                              {run.money === undefined ? null : (
                                <div>
                                  <dt>Cost</dt>
                                  <dd>{dollars(run.money)}</dd>
                                </div>
                              )}
                            </dl>
                            <div className="end">
                              <button
                                type="button"
                                className="btn"
                                onClick={() => go({ at: "run", run: run.n })}
                              >
                                Open run {run.n}
                              </button>
                              {run.open ? null : (
                                <button
                                  type="button"
                                  className="quiet"
                                  onClick={() => pick(run.n)}
                                >
                                  {picked ? "Picked to compare" : "Pick to compare"}
                                </button>
                              )}
                            </div>
                          </div>
                        </td>
                      </tr>
                    ) : null}
                  </Fragment>
                )
              })}
              {rows.length > 0 ? null : (
                <tr className="details">
                  <td colSpan={span}>
                    <p className="none">
                      No runs match.{" "}
                      <button
                        type="button"
                        className="link"
                        onClick={() => set({ show: "all", area: "", find: "", page: 0 })}
                      >
                        Show all
                      </button>
                    </p>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
          {pages < 2 ? null : (
            <div className="pages">
              <span className="sub num">
                {page * pageSize + 1} to {Math.min(list.length, (page + 1) * pageSize)} of{" "}
                {list.length}
              </span>
              <button
                type="button"
                className="quiet"
                aria-label="Earlier page"
                disabled={page === 0}
                onClick={() => {
                  set({ page: page - 1 })
                  top.current?.scrollIntoView({ block: "start" })
                }}
              >
                <Icon name="back" />
              </button>
              <button
                type="button"
                className="quiet"
                aria-label="Next page"
                disabled={page === pages - 1}
                onClick={() => {
                  set({ page: page + 1 })
                  top.current?.scrollIntoView({ block: "start" })
                }}
              >
                <Icon name="next" />
              </button>
            </div>
          )}
        </div>
      )}
      {state.picked.length === 0 ? null : (
        <div className="dock" role="region" aria-label="Compare">
          <span>
            {state.picked.length === 1
              ? `Run ${state.picked[0]} picked. Pick one more.`
              : `Runs ${[...state.picked].sort((a, b) => a - b).join(", ")}`}
          </span>
          {state.picked.length < 2 ? null : (
            <button
              type="button"
              className="btn"
              onClick={() =>
                go({ at: "compare", runs: [...state.picked].sort((a, b) => a - b) })
              }
            >
              Compare
            </button>
          )}
          <button type="button" className="quiet" onClick={() => set({ picked: [] })}>
            Clear
          </button>
        </div>
      )}
    </div>
  )
}

/** The reason a run ended as it did, or what it is waiting for. */
export function whyOf(run: Run): string {
  if (run.verdict === "running") return "Being measured now."
  if (run.verdict === "stopped")
    return "Stopped before it finished, so it has no score. What it cost still counts."
  return run.why === "" ? "The agent gave no reason." : run.why
}
