/** Where an experiment stands, and everything one can do about it. */
import { useState } from "react"

import { about as estimate, cloudNames, hourly } from "../machines.ts"
import type { Limits } from "../notebook.ts"
import {
  ago,
  better,
  dollars,
  duration,
  listOf,
  measured,
  short,
  signed,
  written,
  type Experiment,
  type Run,
} from "../view.ts"
import type { MachineState } from "../store.ts"
import { active, doing, groupAt, showAll } from "./agents.tsx"
import { Chart, chartsFor, Key, LaneMap, type ChartId } from "./charts.tsx"
import { Learned } from "./learned.tsx"
import { LimitsEditor } from "./limits.tsx"
import { Confirm, Dot, Face, Icon, many, Pill, Say, VerdictMark } from "./parts.tsx"
import { Pieces } from "./piece.tsx"
import type { Go } from "./place.ts"
import { Tall } from "./tall.ts"
import { Whole, Widen } from "./whole.tsx"

function Standing({ experiment, go }: { experiment: Experiment; go: Go }) {
  const {
    metric,
    score,
    start,
    best,
    up,
    kept,
    settled,
    guards,
    money,
    minutes,
    target,
  } = experiment
  const charts = chartsFor(experiment)
  const [picked, setPicked] = useState<ChartId | undefined>()
  const [whole, setWhole] = useState(false)
  const chart = charts.find((each) => each.id === picked) ?? charts[0]
  if (metric === undefined || score === undefined) return null
  const gain =
    best?.score === undefined || start === undefined ? undefined : best.score - start
  const guard = guards[0]
  const held =
    guard === undefined
      ? undefined
      : best === undefined
        ? guard.start
        : measured(best, guard)
  if (settled.length === 0 || start === undefined || chart === undefined)
    return (
      <section className="card first" aria-label="Where it stands">
        <span className="sub">{metric.name}</span>
        <b className="num">{written(metric, score)}</b>
        {target === undefined ? null : (
          <span className="sub num">Goal {written(metric, target)}</span>
        )}
      </section>
    )
  const pick =
    charts.length < 2 ? null : (
      <Pill small label="Chart" options={charts} value={chart.id} onChange={setPicked} />
    )
  const open = (run: { n: number }) => {
    setWhole(false)
    go({ at: "run", run: run.n })
  }
  return (
    <section className="card stand" aria-label="Where it stands">
      <header>
        <div>
          <p className="sub">{metric.name}</p>
          <p className="score num">
            {written(metric, score)}
            {gain === undefined ? null : (
              <span className={better(up, gain, 0) ? "good" : "sub"}>
                {signed(metric, gain)}
              </span>
            )}
          </p>
        </div>
        <div className="top-right">
          {pick}
          <Widen onClick={() => setWhole(true)} />
        </div>
      </header>
      <Tall.Provider value={190}>
        <Chart id={chart.id} experiment={experiment} onOpen={open} />
      </Tall.Provider>
      <dl className="facts">
        <div>
          <dt>Start</dt>
          <dd>{written(metric, start)}</dd>
        </div>
        <div>
          <dt>Kept</dt>
          <dd>
            {many(kept.length)} of {many(settled.length)}
          </dd>
        </div>
        {guard === undefined || held === undefined ? null : (
          <div>
            <dt>{guard.name}</dt>
            <dd>
              {guard.format(held)}
              {guard.bound === undefined ? null : (
                <small> of {guard.format(guard.bound)}</small>
              )}
            </dd>
          </div>
        )}
        {money === undefined ? null : (
          <div>
            <dt>Spent</dt>
            <dd>{dollars(money)}</dd>
          </div>
        )}
        <div>
          <dt>Time</dt>
          <dd>{duration(minutes)}</dd>
        </div>
      </dl>
      {whole ? (
        <Whole title={metric.name} onClose={() => setWhole(false)}>
          <div className="top-right">
            {pick}
            <Key id={chart.id} experiment={experiment} />
          </div>
          <Chart id={chart.id} experiment={experiment} onOpen={open} />
        </Whole>
      ) : null}
    </section>
  )
}

function Now({
  experiment,
  go,
  onSuggest,
}: {
  experiment: Experiment
  go: Go
  onSuggest: (text: string) => Promise<void>
}) {
  const { members, runs, state } = experiment
  const progress = new Map(
    runs.filter((run) => run.open).map((run) => [run.n, run.progress ?? 0]),
  )
  const busy = members.filter(active)
  const first = [...busy]
    .sort(
      (one, other) =>
        groupAt(one) - groupAt(other) ||
        (progress.get(other.run ?? 0) ?? 0) - (progress.get(one.run ?? 0) ?? 0),
    )
    .slice(0, 5)
  return (
    <section className="card">
      <div className="cardhead">
        <h2>
          Working now
          {busy.length > first.length ? (
            <span className="sub num">{many(busy.length)}</span>
          ) : null}
        </h2>
        {members.length > first.length ? (
          <button
            type="button"
            className="quiet edge"
            onClick={() => {
              showAll(experiment.entry.id)
              go({ at: "agents" })
            }}
          >
            Show all {many(members.length)}
          </button>
        ) : null}
      </div>
      {first.length === 0 ? null : (
        <ul className="now5">
          {first.map((member) => {
            const at = progress.get(member.run ?? 0)
            return (
              <li key={member.id}>
                <button
                  type="button"
                  onClick={() => go({ at: "agent", agent: member.id })}
                >
                  <Face
                    name={member.name}
                    leads={member.leads}
                    size={22}
                    busy={member.status.tone === "on"}
                  />
                  <b>{member.name}</b>
                  <span className="sub clip" title={doing(member)}>
                    {doing(member) || member.status.word}
                  </span>
                  <span className="sub num">
                    {at === undefined ? "" : `${Math.round(at * 100)}%`}
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      )}
      {state === "paused" ? null : (
        <Say
          label="Suggest something to try"
          sent="The lead has it. It gets a run, unless it was tried already."
          onSay={onSuggest}
        />
      )}
    </section>
  )
}

function Step({
  run,
  go,
  children,
  wide = false,
}: {
  readonly run: Run
  readonly go: Go
  readonly children: React.ReactNode
  readonly wide?: boolean
}) {
  return (
    <li>
      <button
        type="button"
        className={wide ? "wide" : ""}
        onClick={() => go({ at: "run", run: run.n })}
      >
        <Face name={run.agent?.name ?? ""} leads={run.agent?.leads ?? true} size={18} />
        <span className="clip">{run.title}</span>
        {children}
      </button>
    </li>
  )
}

function Worked({
  experiment,
  go,
}: {
  readonly experiment: Experiment
  readonly go: Go
}) {
  const { metric, kept, settled } = experiment
  const best = [...kept].sort(
    (one, other) => Math.abs(other.change ?? 0) - Math.abs(one.change ?? 0),
  )
  return (
    <section className="card fill">
      <div className="cardhead">
        <h2>{best.length > 0 ? "What worked" : "What was tried"}</h2>
        {best.length > 6 ? (
          <button type="button" className="quiet edge" onClick={() => go({ at: "runs" })}>
            All {best.length}
            <Icon name="next" />
          </button>
        ) : null}
      </div>
      <ol className="steps">
        {best.length > 0 && metric !== undefined
          ? best.slice(0, 6).map((run) => (
              <Step key={run.n} run={run} go={go}>
                <span className="gain good">
                  {run.change === undefined ? "" : signed(metric, run.change)}
                </span>
              </Step>
            ))
          : [...settled]
              .reverse()
              .slice(0, 6)
              .map((run) => (
                <Step key={run.n} run={run} go={go} wide>
                  <VerdictMark verdict={run.verdict} />
                </Step>
              ))}
        {settled.length === 0 ? <li className="sub">Nothing has finished yet.</li> : null}
      </ol>
    </section>
  )
}

function Failed({
  experiment,
  go,
}: {
  readonly experiment: Experiment
  readonly go: Go
}) {
  const lost = experiment.settled.filter((run) => run.verdict !== "kept").reverse()
  return (
    <section className="card fill">
      <div className="cardhead">
        <h2>What did not</h2>
      </div>
      <ol className="steps">
        {lost.slice(0, 6).map((run) => (
          <Step key={run.n} run={run} go={go} wide>
            <VerdictMark verdict={run.verdict} />
          </Step>
        ))}
        {lost.length === 0 ? (
          <li className="sub">
            {experiment.settled.length === 0
              ? "Nothing was finished."
              : "Everything that was tried helped."}
          </li>
        ) : null}
      </ol>
    </section>
  )
}

function Stopping({
  experiment,
  onLimit,
}: {
  readonly experiment: Experiment
  readonly onLimit: (limits: Limits) => Promise<void>
}) {
  const { stops, state, ended, minutes, money } = experiment
  const [editing, setEditing] = useState(false)
  const over = state === "done"
  const spent = [...(money === undefined ? [] : [dollars(money)]), duration(minutes)]
  return (
    <section className="card fill">
      <div className="cardhead">
        <h2>{over ? "Why it stopped" : "When it stops"}</h2>
        {editing ? null : (
          <button type="button" className="quiet edge" onClick={() => setEditing(true)}>
            Change
          </button>
        )}
      </div>
      {editing ? (
        <LimitsEditor
          experiment={experiment}
          onSave={onLimit}
          onClose={() => setEditing(false)}
        />
      ) : (
        <>
          {over ? (
            <p className="over">
              {ended === undefined
                ? "It ended."
                : /[.!?]$/.test(ended)
                  ? ended
                  : `${ended}.`}{" "}
              {short(experiment) === undefined ? null : (
                <span className="warn">It is {short(experiment)}.</span>
              )}
            </p>
          ) : null}
          {stops.length > 0 ? (
            <ul className="stops">
              {stops.map((stop) => (
                <li key={stop.id}>
                  <span>{stop.name}</span>
                  <span className="num">
                    {stop.now === "not measured" ? (
                      <b>{stop.max}</b>
                    ) : (
                      <>
                        <b>{stop.now}</b> of {stop.max}
                      </>
                    )}
                  </span>
                  <span className="track">
                    <i
                      style={{
                        width: `${Math.max(0, Math.min(100, stop.share * 100))}%`,
                        ...(stop.id === "goal"
                          ? { background: "var(--good)" }
                          : stop.share > 0.85
                            ? { background: "var(--warn)" }
                            : {}),
                      }}
                    />
                  </span>
                </li>
              ))}
            </ul>
          ) : over ? null : (
            <>
              <p className="nolimit">No limit</p>
              <p className="sub">It goes on until you stop it. So far {listOf(spent)}.</p>
            </>
          )}
          {over || stops.length === 0 ? null : (
            <p className="sub small above">
              {stops.length > 1 ? "Whichever comes first. " : ""}
              Kept while this page or another Nessa window has Experiments open; the lead
              knows the limits too.
            </p>
          )}
        </>
      )}
    </section>
  )
}

const machineWords = {
  starting: "Getting ready",
  ready: "Running",
  broken: "Something is wrong with it",
  gone: "It has stopped",
} as const

/** The rented machine: what it is, how long it has left, and giving it back. */
function MachineCard({
  experiment,
  now,
  machineState,
  onGiveBack,
}: {
  readonly experiment: Experiment
  readonly now: number
  readonly machineState: MachineState | undefined
  readonly onGiveBack: () => Promise<void>
}) {
  const [asking, setAsking] = useState(false)
  const { machine, state } = experiment
  if (machine === undefined) return null
  const { held, live, owed, cost } = machine
  const left = Math.max(1, Math.ceil((held.until - now) / 60_000))
  // While agents work on it, stopping the experiment is what gives it back.
  const idle = owed && (state === "paused" || state === "done")
  return (
    <section className="card" aria-label="Its machine">
      <div className="cardhead">
        <h2>
          {cloudNames[held.cloud]}, {held.what}
        </h2>
        {idle && !asking ? (
          <button type="button" className="quiet edge" onClick={() => setAsking(true)}>
            Stop the machine
          </button>
        ) : null}
      </div>
      <dl className="machine">
        <div>
          <dt>Machine</dt>
          <dd>
            {live
              ? machineState === undefined
                ? "Rented"
                : machineWords[machineState]
              : owed
                ? held.unanswered === true && held.dropped === undefined
                  ? "Starting"
                  : "Waiting to hear that it stopped"
                : "Given back"}
          </dd>
        </div>
        {live ? (
          <div>
            <dt>Time left</dt>
            <dd>{duration(left)}</dd>
          </div>
        ) : null}
        <div>
          <dt>{live ? "Cost so far" : "Cost"}</dt>
          <dd>{cost === undefined ? "Not known" : estimate(cost)}</dd>
        </div>
        <div>
          <dt>Price</dt>
          <dd>{hourly(held.rate)}</dd>
        </div>
      </dl>
      {idle ? (
        <p className="warn small">
          {live
            ? `Nobody works on it now, and it still costs ${hourly(held.rate)}.`
            : `Until it has stopped, it may still cost ${hourly(held.rate)}.`}
        </p>
      ) : null}
      {asking && idle ? (
        <Confirm
          title="Stop the machine?"
          yes="Stop it"
          no="Keep it"
          onYes={async () => {
            await onGiveBack()
            setAsking(false)
          }}
          onNo={() => setAsking(false)}
        >
          Everything on it is erased. Going on later rents a new one.
        </Confirm>
      ) : null}
      <p className="sub small">* An estimate from public prices, before taxes.</p>
    </section>
  )
}

/** The last thing the person said, until its agents have written since. */
function Heard({
  experiment,
  now,
}: {
  readonly experiment: Experiment
  readonly now: number
}) {
  const said = experiment.entry.said.at(-1)
  if (said === undefined || now - said.at > 30 * 60_000) return null
  const to = experiment.members.find((each) => each.chat === said.to)
  return (
    <section className="card heard">
      <Face name={to?.name ?? ""} leads={to?.leads ?? true} size={32} />
      <div>
        <p>
          You said: <b>{said.text}</b>
        </p>
        <p className="sub small">
          To {to?.name ?? "the lead"}, {ago(said.at, now)}
        </p>
      </div>
    </section>
  )
}

export function OverviewTab({
  experiment,
  now,
  go,
  onSuggest,
  onLimit,
  machineState,
  onGiveBack,
}: {
  experiment: Experiment
  now: number
  go: Go
  machineState: MachineState | undefined
  onGiveBack: () => Promise<void>
  onSuggest: (text: string) => Promise<void>
  onLimit: (limits: Limits) => Promise<void>
}) {
  const { best, state, settled } = experiment
  const lost = settled.some((run) => run.verdict !== "kept")
  return (
    <div className="stack">
      <Heard experiment={experiment} now={now} />
      <div className="main2">
        <div>
          <Standing experiment={experiment} go={go} />
          {state === "running" || state === "still" ? (
            <Now experiment={experiment} go={go} onSuggest={onSuggest} />
          ) : null}
          {settled.length === 0 ? null : <Worked experiment={experiment} go={go} />}
          {state === "done" && lost ? <Failed experiment={experiment} go={go} /> : null}
        </div>
        <div>
          <Stopping experiment={experiment} onLimit={onLimit} />
          {experiment.entry.notes.length === 0 ? null : (
            <Learned experiment={experiment} go={go} />
          )}
          <MachineCard
            experiment={experiment}
            now={now}
            machineState={machineState}
            onGiveBack={onGiveBack}
          />
        </div>
      </div>
      {best === undefined ? null : (
        <Pieces
          experiment={experiment}
          runs={[undefined, best]}
          more={
            <button
              type="button"
              className="quiet edge"
              onClick={() => go({ at: "compare", runs: [0, best.n] })}
            >
              Compare in full
              <Icon name="next" />
            </button>
          }
        />
      )}
    </div>
  )
}

export function ApproachesTab({
  experiment,
  go,
  onArea,
}: {
  readonly experiment: Experiment
  readonly go: Go
  /** Shows an approach's runs. */
  readonly onArea: (id: string) => void
}) {
  const { approaches, runs, metric, up } = experiment
  const [whole, setWhole] = useState(false)
  if (approaches.length === 0)
    return (
      <section className="card">
        <p className="sub">The plan names no approaches, so every run stands alone.</p>
      </section>
    )
  return (
    <div className="stack">
      {runs.some((run) => run.approach !== undefined) ? (
        <section className="card">
          <div className="cardhead">
            <h2>Where it has looked</h2>
            <Widen onClick={() => setWhole(true)} />
          </div>
          <LaneMap
            experiment={experiment}
            onOpen={(run) => go({ at: "run", run: run.n })}
          />
          {whole ? (
            <Whole title="Where it has looked" onClose={() => setWhole(false)}>
              <LaneMap
                experiment={experiment}
                onOpen={(run) => {
                  setWhole(false)
                  go({ at: "run", run: run.n })
                }}
              />
            </Whole>
          ) : null}
        </section>
      ) : null}
      <div className="apps">
        {approaches.map((each) => {
          const own = runs.filter((run) => run.approach?.id === each.id)
          const settled = own.filter((run) => !run.open)
          const kept = settled.filter((run) => run.verdict === "kept")
          const gained = kept.reduce((sum, run) => sum + (run.change ?? 0), 0)
          return (
            <button
              key={each.id}
              type="button"
              className="card app"
              onClick={() => onArea(each.id)}
            >
              <span className="h">
                <Dot hue={each.hue} />
                {each.name}
              </span>
              <span className="idea">{each.idea}</span>
              {settled.length === 0 ? null : (
                <span className="nums">
                  <span>
                    <b className={kept.length > 0 && better(up, gained, 0) ? "good" : ""}>
                      {kept.length === 0 || metric === undefined
                        ? "0"
                        : signed(metric, gained)}
                    </b>
                  </span>
                  <span>
                    <b>
                      {kept.length} of {settled.length}
                    </b>
                    kept
                  </span>
                </span>
              )}
              {own.length > 12 ? null : (
                <span className="marks" style={{ color: `var(--c${each.hue})` }}>
                  {own.slice(-24).map((run) => (
                    <i key={run.n} className={run.verdict} />
                  ))}
                </span>
              )}
            </button>
          )
        })}
      </div>
    </div>
  )
}
