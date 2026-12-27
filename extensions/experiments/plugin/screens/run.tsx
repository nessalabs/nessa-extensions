/** One run, and runs side by side. */
import {
  ago,
  better,
  breaks,
  counted,
  dollars,
  duration,
  lineage,
  measured,
  signed,
  sized,
  written,
  type Experiment,
  type Run,
} from "../view.ts"
import { Curves, GuardMeter, Moves } from "./charts.tsx"
import { Back, Dot, Face, Icon, Pill, Progress, VerdictMark } from "./parts.tsx"
import { Pieces } from "./piece.tsx"
import type { Go } from "./place.ts"
import { justUp, whyOf } from "./runs.tsx"
import { useState } from "react"

import { Tall } from "./tall.ts"
import { Whole, Widen } from "./whole.tsx"

function Change({ run }: { readonly run: Run }) {
  const { files, diff } = run.written
  if (files === undefined && diff === undefined)
    return <p className="sub">The agent did not write down which files it changed.</p>
  return (
    <>
      {(files ?? []).slice(0, 12).map((file) => (
        <p key={file.path} className="sub mono pair">
          <span className="clip">{file.path}</span>
          <span className="num">
            <span className="good">+{file.added}</span>{" "}
            <span className="bad">−{file.removed}</span>
          </span>
        </p>
      ))}
      {(files?.length ?? 0) > 12 ? (
        <p className="sub">and {(files?.length ?? 0) - 12} more</p>
      ) : null}
      {diff === undefined ? null : (
        <div className="diff" tabIndex={0} aria-label="The change">
          {diff
            .split("\n")
            .slice(0, 200)
            .map((line, index) => (
              <div
                key={index}
                className={line.startsWith("+") ? "p" : line.startsWith("-") ? "d" : ""}
              >
                {line.startsWith("+") || line.startsWith("-") ? line.slice(1) : line}
              </div>
            ))}
        </div>
      )}
    </>
  )
}

function Moved({ run }: { readonly run: Run }) {
  const moved = run.written.moved ?? []
  const broken = moved.filter((each) => each.move === "broken")
  const fixed = moved.filter((each) => each.move === "fixed")
  const [show, setShow] = useState<"broken" | "fixed">(
    broken.length > 0 ? "broken" : "fixed",
  )
  const [all, setAll] = useState(false)
  if (moved.length === 0) return null
  const list = show === "broken" ? broken : fixed
  return (
    <section className="card">
      <div className="cardhead">
        <h2>What changed sides</h2>
        <Pill
          small
          label="Cases"
          value={show}
          options={[
            { id: "broken", name: "Broke", count: broken.length },
            { id: "fixed", name: "Fixed", count: fixed.length },
          ]}
          onChange={setShow}
        />
      </div>
      <ul className="flip">
        {list.slice(0, all ? 100 : 6).map((each, index) => (
          <li key={index}>
            <p className="t">{each.title}</p>
            {each.before === undefined && each.after === undefined ? null : (
              <div className="a">
                <span>Before</span>
                <span>{each.before ?? "nothing"}</span>
                <span>Now</span>
                <span className={show === "broken" ? "bad" : "good"}>
                  {each.after ?? "nothing"}
                </span>
              </div>
            )}
          </li>
        ))}
      </ul>
      {list.length === 0 ? <p className="sub">None.</p> : null}
      {!all && list.length > 6 ? (
        <button type="button" className="quiet" onClick={() => setAll(true)}>
          Show {Math.min(100, list.length) - 6} more
        </button>
      ) : null}
    </section>
  )
}

export function RunScreen({
  experiment,
  run,
  now,
  go,
  onBack,
}: {
  readonly experiment: Experiment
  readonly run: Run
  readonly now: number
  readonly go: Go
  readonly onBack: () => void
}) {
  const { metric, runs, guards, best, noise, score, up, entry } = experiment
  const [whole, setWhole] = useState(false)
  const along = (
    <Curves
      experiment={experiment}
      runs={[run]}
      faint={runs.filter((each) => each !== run).slice(-20)}
    />
  )
  const at = runs.indexOf(run)
  const before = runs[at - 1]
  const after = runs[at + 1]
  const chain = lineage(run).slice(0, -1)
  const was =
    run.parent === undefined ? entry.plan?.baseline?.parts : run.parent.written.parts
  const { parts } = run.written
  const split =
    parts !== undefined &&
    was !== undefined &&
    Object.keys(parts).some((name) => Object.hasOwn(was, name))
  const tone = !run.clear ? "sub" : better(up, run.change ?? 0, 0) ? "good" : "bad"
  const change =
    run.written.files === undefined && run.written.diff === undefined ? null : (
      <section className="card">
        <div className="cardhead">
          <h2>What changed</h2>
        </div>
        <Change run={run} />
      </section>
    )
  return (
    <section className="view" aria-label={`Run ${run.n}`}>
      <div className="crumb">
        <Back to={entry.about.title} onBack={onBack} />
        <span className="acts">
          <button
            type="button"
            className="quiet"
            aria-label="Previous run"
            disabled={before === undefined}
            onClick={() =>
              before === undefined ? undefined : go({ at: "run", run: before.n })
            }
          >
            <Icon name="back" />
          </button>
          <span className="sub num">Run {run.n}</span>
          <button
            type="button"
            className="quiet"
            aria-label="Next run"
            disabled={after === undefined}
            onClick={() =>
              after === undefined ? undefined : go({ at: "run", run: after.n })
            }
          >
            <Icon name="next" />
          </button>
        </span>
      </div>
      <header className="head">
        <div>
          <h1>{run.title}</h1>
          <div className="meta">
            <VerdictMark verdict={run.verdict} />
            {run.approach === undefined ? null : (
              <span>
                <Dot hue={run.approach.hue} />
                {run.approach.name}
              </span>
            )}
            {run.agent === undefined ? null : (
              <button
                type="button"
                className="in"
                onClick={() => go({ at: "agent", agent: run.agent?.id ?? "" })}
              >
                <Face name={run.agent.name} leads={run.agent.leads} size={20} />
                {run.agent.name}
              </button>
            )}
            <span className="num">{duration(run.minutes)}</span>
            {run.money === undefined ? null : (
              <span className="num">{dollars(run.money)}</span>
            )}
            <span>{ago(run.startedAt, now)}</span>
          </div>
        </div>
        {run.open || best === undefined || best === run ? null : (
          <button
            type="button"
            className="btn"
            onClick={() =>
              go({ at: "compare", runs: [run.n, best.n].sort((a, b) => a - b) })
            }
          >
            Compare with the best
          </button>
        )}
      </header>
      {run.open || run.why === "" || justUp(run.why) ? null : (
        <p className="why">{whyOf(run)}</p>
      )}
      <div className="stack gap">
        {run.open ? (
          <>
            <section className="card">
              <div className="cardhead">
                <h2>
                  {run.verdict === "running"
                    ? "Being measured"
                    : "Stopped before it finished"}
                </h2>
                <span className="sub num">
                  {run.progress === undefined ? "" : `${Math.round(run.progress * 100)}%`}
                </span>
              </div>
              <p className="sub">
                {run.verdict === "stopped"
                  ? "It has no score, so it changed nothing. What it cost still counts."
                  : metric === undefined || score === undefined
                    ? "Its score comes when it is done."
                    : `It is kept if it ${up ? "beats" : "gets below"} ${written(metric, score)}${noise > 0 ? ` by more than ${sized(metric, noise)}` : ""}${guards.length > 0 ? " and stays within the limits" : ""}.`}
              </p>
              <Progress run={run} />
            </section>
            {change}
          </>
        ) : (
          <>
            <div className="two">
              <section className="card">
                <p className="sub">{metric?.name}</p>
                <div className="bigrow">
                  <span className="big">
                    {metric === undefined || run.score === undefined
                      ? ""
                      : written(metric, run.score)}
                  </span>
                  {run.change === undefined || metric === undefined ? null : (
                    <span className={`num delta ${tone}`}>
                      {signed(metric, run.change)}
                    </span>
                  )}
                </div>
                {metric === undefined || run.from === undefined ? null : (
                  <p className="sub num">
                    {written(metric, run.from)} before.{" "}
                    {noise === 0 && run.interval === undefined
                      ? "Nobody has measured how far luck alone moves it."
                      : run.clear
                        ? ""
                        : `Luck alone moves it by ±${sized(metric, Math.max(noise, run.interval ?? 0))}.`}
                  </p>
                )}
                {guards.map((guard) => (
                  <GuardMeter key={guard.id} guard={guard} value={measured(run, guard)} />
                ))}
              </section>
              {split ? (
                <section className="card">
                  <div className="cardhead">
                    <h2>
                      {entry.plan?.partsBy === undefined
                        ? "What the score is made of"
                        : `By ${entry.plan.partsBy}`}
                    </h2>
                  </div>
                  <Moves experiment={experiment} before={was} after={parts} />
                </section>
              ) : (
                change
              )}
            </div>
            <Pieces experiment={experiment} runs={[run.parent, run]} />
            <div className="duo">
              <Moved run={run} />
              {split ? change : null}
            </div>
          </>
        )}
        {(run.written.curve?.length ?? 0) < 2 ? null : (
          <section className="card">
            <div className="cardhead">
              <h2>Along the way</h2>
              <Widen onClick={() => setWhole(true)} />
            </div>
            <Tall.Provider value={190}>{along}</Tall.Provider>
            {whole ? (
              <Whole title="Along the way" onClose={() => setWhole(false)}>
                {along}
              </Whole>
            ) : null}
          </section>
        )}
        {chain.length === 0 ? null : (
          <section className="card">
            <details className="plainer">
              <summary>
                {chain.length === 0
                  ? "Built on the start, with nothing kept before it"
                  : `Everything it is built on, ${counted(chain.length, "change")}`}
              </summary>
              {chain.length === 0 ? null : (
                <ol className="steps">
                  {chain.map((each) => (
                    <li key={each.n}>
                      <button
                        type="button"
                        className="wide"
                        onClick={() => go({ at: "run", run: each.n })}
                      >
                        <Face
                          name={each.agent?.name ?? ""}
                          leads={each.agent?.leads ?? true}
                          size={20}
                        />
                        <span className="clip">{each.title}</span>
                        <span className="num good">
                          {metric === undefined || each.change === undefined
                            ? ""
                            : signed(metric, each.change)}
                        </span>
                      </button>
                    </li>
                  ))}
                </ol>
              )}
            </details>
          </section>
        )}
      </div>
    </section>
  )
}

const nameOf = (run: Run | undefined) =>
  run === undefined ? "The start" : `Run ${run.n}`

/** Which of these is best, and whether that is more than luck. */
export function verdictOn(
  experiment: Experiment,
  runs: readonly (Run | undefined)[],
): {
  readonly best: Run | undefined | null
  readonly sure: boolean
  readonly said: string
} {
  const { metric, up, start, guards, noise } = experiment
  const scored = runs.flatMap((run) => {
    const score = run === undefined ? start : run.score
    return score === undefined ? [] : [{ run, score }]
  })
  const fair = scored
    .filter(
      ({ run }) =>
        run === undefined || !guards.some((guard) => breaks(guard, measured(run, guard))),
    )
    .sort((one, other) => (up ? -1 : 1) * (one.score - other.score))
  const [first, second] = fair
  if (metric === undefined || first === undefined)
    return { best: null, sure: false, said: "All of these are over the limit." }
  if (second === undefined)
    return {
      best: first.run,
      sure: true,
      said: `Only ${nameOf(first.run).toLowerCase()} stays within the limit.`,
    }
  const gap = Math.abs(first.score - second.score)
  const luck = Math.max(noise, first.run?.interval ?? 0, second.run?.interval ?? 0)
  const sure = gap > luck
  const [one, other] = [nameOf(first.run), nameOf(second.run).toLowerCase()]
  return {
    best: first.run,
    sure,
    said: sure
      ? `${one} is better than ${other} by ${sized(metric, gap)}.${luck > 0 ? ` That is more than luck (±${sized(metric, luck)}).` : ""}`
      : `${one} and ${other} are too close to call.${luck > 0 ? ` Luck alone moves the score by ±${sized(metric, luck)}.` : ""}`,
  }
}

export function CompareScreen({
  experiment,
  runs,
  go,
  onBack,
}: {
  readonly experiment: Experiment
  /** Nothing stands for the start. */
  readonly runs: readonly (Run | undefined)[]
  readonly go: Go
  readonly onBack: () => void
}) {
  const { metric, start, guards, entry } = experiment
  const { best, sure, said } = verdictOn(experiment, runs)
  const scoreOf = (run: Run | undefined) => (run === undefined ? start : run.score)
  const scores = runs.map(scoreOf)
  const known = scores.filter((each) => each !== undefined)
  const low = Math.min(0, ...known)
  const high = Math.max(...known)
  const chains = runs.map((run) => new Set(run === undefined ? [] : lineage(run)))
  const every = experiment.runs.filter((run) => chains.some((chain) => chain.has(run)))
  const differ = every.filter((run) => !chains.every((chain) => chain.has(run)))
  const shared = every.length - differ.length
  const partsOf = (run: Run | undefined) =>
    (run === undefined ? entry.plan?.baseline?.parts : run.written.parts) ?? {}
  const parts = Object.keys(partsOf(runs[0])).filter((name) =>
    runs.every((run) => Object.hasOwn(partsOf(run), name)),
  )
  const columns = { "--n": runs.length } as React.CSSProperties
  const keyOf = (run: Run | undefined) => run?.n ?? 0
  return (
    <section className="view" aria-label="Compare">
      <Back to={entry.about.title} onBack={onBack} />
      <h1>{runs.map(nameOf).join(runs.length > 2 ? ", " : " and ")}</h1>
      <p className="why">{said}</p>
      <div className="stack gap">
        <section className="card">
          <div className="cols" style={columns}>
            <span className="k first" />
            {runs.map((run) => (
              <div key={keyOf(run)} className="first">
                {run === undefined ? (
                  <>
                    <b className="coltitle">Where it started</b>
                    <span className="sub">Nothing changed yet</span>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      className="coltitle"
                      onClick={() => go({ at: "run", run: run.n })}
                    >
                      {run.title}
                    </button>
                    <VerdictMark verdict={run.verdict} />
                  </>
                )}
              </div>
            ))}
            <span className="k">{metric?.name}</span>
            {runs.map((run) => {
              const score = scoreOf(run)
              return (
                <div key={keyOf(run)}>
                  <span className="big mid">
                    {metric === undefined || score === undefined
                      ? "–"
                      : written(metric, score)}
                  </span>
                  {sure && run === best ? <span className="good tag">Best</span> : null}
                  <div className="meter">
                    <i
                      style={{
                        width: `${Math.max(3, (((score ?? low) - low) / (high - low || 1)) * 100)}%`,
                        background: run === best ? "var(--good)" : "var(--ink3)",
                      }}
                    />
                  </div>
                </div>
              )
            })}
            {guards.map((guard) => [
              <span key={guard.id} className="k">
                {guard.name}
              </span>,
              ...runs.map((run) => {
                const value = run === undefined ? guard.start : measured(run, guard)
                const over = breaks(guard, value)
                return (
                  <div key={`${guard.id}-${keyOf(run)}`}>
                    <span
                      className={over ? "num warn" : "num"}
                      style={{ fontWeight: 500 }}
                    >
                      {value === undefined ? "–" : guard.format(value)}
                    </span>
                    {over ? <span className="warn tag">over the limit</span> : null}
                  </div>
                )
              }),
            ])}
            <span className="k">Why</span>
            {runs.map((run) => (
              <p key={keyOf(run)}>
                {run === undefined
                  ? "Everything else is measured against this."
                  : whyOf(run)}
              </p>
            ))}
            <span className="k">Took</span>
            {runs.map((run) => (
              <span key={keyOf(run)} className="num sub">
                {run === undefined
                  ? "–"
                  : [
                      duration(run.minutes),
                      ...(run.money === undefined ? [] : [dollars(run.money)]),
                    ].join(", ")}
              </span>
            ))}
          </div>
        </section>
        <Pieces experiment={experiment} runs={runs} />
        {runs.filter((run) => (run?.written.curve?.length ?? 0) > 1).length ===
        0 ? null : (
          <section className="card">
            <div className="cardhead">
              <h2>Along the way</h2>
            </div>
            <Curves
              experiment={experiment}
              runs={runs.filter((run) => run !== undefined)}
            />
          </section>
        )}
        {differ.length + parts.length === 0 ? null : (
          <section className="card">
            <div className="cardhead">
              <h2>What differs</h2>
              {shared === 0 ? null : (
                <span className="sub">{counted(shared, "change")} in common</span>
              )}
            </div>
            <div className="cols tight" style={columns}>
              <span className="k first" />
              {runs.map((run) => (
                <b key={keyOf(run)} className="first">
                  {nameOf(run)}
                </b>
              ))}
              {differ.slice(0, 12).map((each) => [
                <span key={each.n} className="k" title={each.title}>
                  {each.title}
                </span>,
                ...chains.map((chain, index) => (
                  <span
                    key={`${each.n}-${index}`}
                    className={chain.has(each) ? "good" : "sub"}
                    aria-label={chain.has(each) ? "Has it" : "Without it"}
                  >
                    {chain.has(each) ? <Icon name="check" /> : "–"}
                  </span>
                )),
              ])}
              {parts.map((name) => [
                <span key={name} className="k">
                  {name}
                </span>,
                ...runs.map((run) => (
                  <span key={`${name}-${keyOf(run)}`} className="num">
                    {metric === undefined
                      ? partsOf(run)[name]
                      : written(metric, partsOf(run)[name] ?? 0)}
                  </span>
                )),
              ])}
            </div>
            {differ.length > 12 ? (
              <p className="sub">and {differ.length - 12} more</p>
            ) : null}
          </section>
        )}
      </div>
    </section>
  )
}
