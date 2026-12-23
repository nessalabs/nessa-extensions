/** Where an experiment stands, and everything one can do about it. */
import { useState } from "react"

import { about as estimate, cloudNames, hourly } from "../machines.ts"
import type { Limits } from "../notebook.ts"
import {
  ago,
  better,
  counted,
  dollars,
  duration,
  listOf,
  measured,
  short,
  signed,
  summary,
  written,
  type Experiment,
  type Run,
} from "../view.ts"
import type { MachineState } from "../store.ts"
import { Status } from "./agents.tsx"
import { Chart, chartsFor, Key, LaneMap, type ChartId } from "./charts.tsx"
import { LimitsEditor } from "./limits.tsx"
import { Confirm, Dot, Face, Icon, Pill, Progress, Say, VerdictMark } from "./parts.tsx"
import { Pieces } from "./piece.tsx"
import type { Go } from "./place.ts"

function Standing({
  experiment,
  go,
}: {
  readonly experiment: Experiment
  readonly go: Go
}) {
  const { metric, score, start, best, up, kept, settled, guards, money, minutes, state } =
    experiment
  const charts = chartsFor(experiment)
  const [picked, setPicked] = useState<ChartId | undefined>()
  const chart = charts.find((each) => each.id === picked) ?? charts[0]
  const gain =
    best?.score === undefined || start === undefined ? undefined : best.score - start
  return (
    <section className="card" aria-label="Where it stands">
      <div className="hero">
        <div>
          <p className="sub">{metric?.name ?? "The score"}</p>
          <div className="bigrow">
            <span className={score === undefined ? "big mid" : "big"}>
              {metric === undefined || score === undefined
                ? "Not measured yet"
                : written(metric, score)}
            </span>
            {gain === undefined || metric === undefined ? null : (
              <span className={better(up, gain, 0) ? "num delta good" : "num delta sub"}>
                {signed(metric, gain)}
              </span>
            )}
          </div>
          <p className="sub num small">
            {metric === undefined || start === undefined
              ? ""
              : best === undefined
                ? "as it was at the start"
                : `from ${written(metric, start)} at the start`}
          </p>
        </div>
        <dl className="fact">
          <dt>Kept</dt>
          <dd>
            {kept.length} of {settled.length}
          </dd>
        </dl>
        {guards.slice(0, 1).map((guard) => {
          const value = best === undefined ? guard.start : measured(best, guard)
          return value === undefined ? null : (
            <dl key={guard.id} className="fact">
              <dt>{guard.name}</dt>
              <dd>{guard.format(value)}</dd>
              {guard.bound === undefined ? null : (
                <dd className="sub">limit {guard.format(guard.bound)}</dd>
              )}
            </dl>
          )
        })}
        <dl className="fact">
          <dt>{money === undefined ? "Time" : "Spent"}</dt>
          <dd>
            {money === undefined
              ? duration(minutes)
              : experiment.machine?.cost === undefined
                ? dollars(money)
                : estimate(money)}
          </dd>
          <dd className="sub">
            {money === undefined ? "" : `${duration(minutes)}, `}on{" "}
            {experiment.machine === undefined
              ? "this computer"
              : cloudNames[experiment.machine.held.cloud]}
          </dd>
        </dl>
      </div>
      <p className="sumup">{summary(experiment)}</p>
      {settled.length === 0 || start === undefined || chart === undefined ? (
        <p className="nochart sub">
          {state === "done"
            ? "No run was finished, so there is nothing to draw."
            : "The chart starts with the first result."}
        </p>
      ) : (
        <>
          {charts.length < 2 ? null : (
            <div className="charts">
              <Pill
                small
                label="Chart"
                options={charts}
                value={chart.id}
                onChange={setPicked}
              />
            </div>
          )}
          <Chart
            id={chart.id}
            experiment={experiment}
            onOpen={(run) => go({ at: "run", run: run.n })}
          />
          <Key id={chart.id} experiment={experiment} />
        </>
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
        <Face name={run.agent?.name ?? ""} leads={run.agent?.leads ?? true} size={20} />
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
  const most = Math.abs(best[0]?.change ?? 0) || 1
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
                <span className="fall">
                  <i style={{ width: `${(Math.abs(run.change ?? 0) / most) * 100}%` }} />
                </span>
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

function Now({
  experiment,
  go,
  onSuggest,
}: {
  readonly experiment: Experiment
  readonly go: Go
  readonly onSuggest: (text: string) => Promise<void>
}) {
  const { members, runs, state } = experiment
  return (
    <section className="card fill">
      <div className="cardhead">
        <h2>Right now</h2>
        <button type="button" className="quiet edge" onClick={() => go({ at: "agents" })}>
          All agents
          <Icon name="next" />
        </button>
      </div>
      <ul className="now">
        {[...members]
          .sort(
            (one, other) =>
              Number(other.run !== undefined) - Number(one.run !== undefined),
          )
          .slice(0, 5)
          .map((member) => {
            const run = runs.find((each) => each.n === member.run)
            return (
              <li key={member.id}>
                <button
                  type="button"
                  onClick={() => go({ at: "agent", agent: member.id })}
                >
                  <Face
                    name={member.name}
                    leads={member.leads}
                    size={32}
                    busy={member.status.tone === "on"}
                  />
                  <span>
                    <span className="t">
                      <b>{member.name}</b>
                      <Status member={member} />
                      <span className="sub num end1">
                        {run?.progress === undefined
                          ? ""
                          : `${Math.round(run.progress * 100)}%`}
                      </span>
                    </span>
                    <span className="sub clip">{member.status.line}</span>
                    <Progress run={run} />
                  </span>
                </button>
              </li>
            )
          })}
      </ul>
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
                    <b>{stop.now}</b> of {stop.max}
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

function Learned({
  experiment,
  go,
}: {
  readonly experiment: Experiment
  readonly go: Go
}) {
  const notes = [...experiment.entry.notes].reverse().slice(0, 6)
  return (
    <section className="card">
      <div className="cardhead">
        <h2>Worth knowing</h2>
      </div>
      {notes.length === 0 ? (
        <p className="sub">The lead writes here what it learns.</p>
      ) : (
        <div className="know">
          {notes.map((note, index) => {
            const run = experiment.runs.find((each) => each.n === note.run)
            return (
              <div key={index}>
                {note.title === undefined ? null : <b>{note.title}</b>}
                <p>
                  {note.text}{" "}
                  {run === undefined ? null : (
                    <button
                      type="button"
                      className="link"
                      onClick={() => go({ at: "run", run: run.n })}
                    >
                      Run {run.n}
                    </button>
                  )}
                </p>
              </div>
            )
          })}
        </div>
      )}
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
  readonly experiment: Experiment
  readonly now: number
  readonly go: Go
  readonly machineState: MachineState | undefined
  readonly onGiveBack: () => Promise<void>
  readonly onSuggest: (text: string) => Promise<void>
  readonly onLimit: (limits: Limits) => Promise<void>
}) {
  const { best, state } = experiment
  return (
    <div className="stack">
      <Heard experiment={experiment} now={now} />
      <Standing experiment={experiment} go={go} />
      <MachineCard
        experiment={experiment}
        now={now}
        machineState={machineState}
        onGiveBack={onGiveBack}
      />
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
      <div className="two">
        <Worked experiment={experiment} go={go} />
        {state === "done" ? (
          <Failed experiment={experiment} go={go} />
        ) : (
          <Now experiment={experiment} go={go} onSuggest={onSuggest} />
        )}
      </div>
      <div className="two">
        <Stopping experiment={experiment} onLimit={onLimit} />
        <Learned experiment={experiment} go={go} />
      </div>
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
  const { approaches, runs, metric, up, state } = experiment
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
            <span className="sub">The line joins what was kept</span>
          </div>
          <LaneMap
            experiment={experiment}
            onOpen={(run) => go({ at: "run", run: run.n })}
          />
        </section>
      ) : null}
      <div className="apps">
        {approaches.map((each) => {
          const own = runs.filter((run) => run.approach?.id === each.id)
          const settled = own.filter((run) => !run.open)
          const kept = settled.filter((run) => run.verdict === "kept")
          const gained = kept.reduce((sum, run) => sum + (run.change ?? 0), 0)
          const last = settled.slice(-2)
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
              <span className="nums">
                <span>
                  <b className={kept.length > 0 && better(up, gained, 0) ? "good" : ""}>
                    {kept.length === 0 || metric === undefined
                      ? "0"
                      : signed(metric, gained)}
                  </b>
                  gained
                </span>
                <span>
                  <b>
                    {kept.length} of {settled.length}
                  </b>
                  kept
                </span>
              </span>
              <span className="marks" style={{ color: `var(--c${each.hue})` }}>
                {own.slice(-24).map((run) => (
                  <i key={run.n} className={run.verdict} />
                ))}
              </span>
              <span className="sub small">
                {settled.length === 0
                  ? "Not tried yet"
                  : state === "done"
                    ? counted(settled.length, "run")
                    : kept.length === 0
                      ? "Nothing found yet"
                      : last.length === 2 && last.every((run) => run.verdict !== "kept")
                        ? "Slowing down"
                        : "Still paying off"}
              </span>
            </button>
          )
        })}
      </div>
    </div>
  )
}
