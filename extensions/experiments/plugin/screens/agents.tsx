/** Who works on an experiment, together and one by one. */
import { useState } from "react"

import {
  ago,
  better,
  counted,
  dollars,
  duration,
  signed,
  written,
  type Experiment,
  type Member,
  type Run,
} from "../view.ts"
import { ticks } from "./charts.tsx"
import {
  Back,
  ChatIcon,
  Dot,
  Face,
  Progress,
  Say,
  Trouble,
  useAction,
  VerdictMark,
  verdictWords,
} from "./parts.tsx"
import type { Go } from "./place.ts"
import { whyOf } from "./runs.tsx"

export function Status({ member }: { readonly member: Member }) {
  return <span className={`st ${member.status.tone}`}>{member.status.word}</span>
}

/** What an agent's runs came to. */
function tally(experiment: Experiment, member: Member) {
  const runs = experiment.runs.filter((run) => run.agent?.id === member.id)
  const settled = runs.filter((run) => !run.open)
  const kept = settled.filter((run) => run.verdict === "kept")
  const paid = runs.flatMap((run) => (run.money === undefined ? [] : [run.money]))
  return {
    runs,
    settled,
    kept,
    gained: kept.reduce((sum, run) => sum + (run.change ?? 0), 0),
    minutes: runs.reduce((sum, run) => sum + run.minutes, 0),
    money: paid.length === 0 ? undefined : paid.reduce((sum, each) => sum + each, 0),
  }
}

function Mate({
  experiment,
  member,
  go,
}: {
  readonly experiment: Experiment
  readonly member: Member
  readonly go: Go
}) {
  const { metric, up } = experiment
  const { kept, settled, gained, minutes, money } = tally(experiment, member)
  const run = experiment.runs.find((each) => each.n === member.run)
  return (
    <button
      type="button"
      className="card mate"
      onClick={() => go({ at: "agent", agent: member.id })}
    >
      <span className="who">
        <Face name={member.name} size={40} busy={member.status.tone === "on"} />
        <span>
          <span className="t">
            <b>{member.name}</b>
            <Status member={member} />
          </span>
          <span className="sub apname">
            {member.approach === undefined ? null : <Dot hue={member.approach.hue} />}
            <span className="clip">
              {member.approach?.name ?? member.model ?? "Helper"}
            </span>
          </span>
        </span>
      </span>
      <span className="line">{member.status.line}</span>
      <Progress run={run} />
      <span className="tail3">
        <span>
          <b className={kept.length > 0 && better(up, gained, 0) ? "num good" : "num"}>
            {kept.length === 0 || metric === undefined ? "0" : signed(metric, gained)}
          </b>
          {kept.length} of {settled.length} kept
        </span>
        <span>
          <b className="num">{duration(minutes)}</b>
          measuring
        </span>
        {money === undefined ? null : (
          <span>
            <b className="num">{dollars(money)}</b>
            spent
          </span>
        )}
      </span>
    </button>
  )
}

/** When each agent measured something: one lane each, over the same time. */
function Lanes({
  experiment,
  now,
  go,
}: {
  readonly experiment: Experiment
  readonly now: number
  readonly go: Go
}) {
  const { runs, members, settled } = experiment
  const first = Math.min(...runs.map((run) => run.startedAt))
  const last = Math.max(
    ...runs.map((run) => run.startedAt + run.minutes * 60_000),
    first + 60_000,
  )
  const span = (last - first) / 60_000
  const unit = span > 4_320 ? 1_440 : span > 90 ? 60 : 1
  const x = (at: number) => ((at - first) / (last - first)) * 100
  const marks = ticks(0, span / unit, 4).filter((each) => each * unit < span * 0.94)
  const named = unit === 1_440 ? "d" : unit === 60 ? "h" : "min"
  const lanes = members.filter((member) =>
    runs.some((run) => run.agent?.id === member.id),
  )
  if (lanes.length === 0) return null
  return (
    <section className="card">
      <div className="cardhead">
        <h2>Everything they did</h2>
        <span className="sub">since {ago(first, now)}</span>
      </div>
      <div className="lanes">
        <div className="hours">
          {marks.map((each) => (
            <span key={each} style={{ left: `${((each * unit) / span) * 100}%` }}>
              {each === 0 ? "" : `${each} ${named}`}
            </span>
          ))}
        </div>
        {lanes.map((member) => (
          <div key={member.id} className="lanerow">
            <button
              type="button"
              className="name"
              aria-label={member.name}
              onClick={() => go({ at: "agent", agent: member.id })}
            >
              <Face name={member.name} leads={member.leads} size={24} />
              <span className="clip">{member.name}</span>
            </button>
            <div className="lane">
              {marks.map((each) => (
                <u key={each} style={{ left: `${((each * unit) / span) * 100}%` }} />
              ))}
              {runs
                .filter((run) => run.agent?.id === member.id)
                .slice(-200)
                .map((run) => (
                  <button
                    key={run.n}
                    type="button"
                    className={`blk ${run.verdict}`}
                    title={`Run ${run.n}: ${run.title}. ${verdictWords[run.verdict][0]}, ${duration(run.minutes)}`}
                    aria-label={`Run ${run.n}: ${run.title}, ${verdictWords[run.verdict][0]}`}
                    style={{
                      left: `${x(run.startedAt)}%`,
                      width: `max(5px, calc(${x(run.startedAt + run.minutes * 60_000) - x(run.startedAt)}% - 2px))`,
                    }}
                    onClick={() => go({ at: "run", run: run.n })}
                  />
                ))}
            </div>
          </div>
        ))}
      </div>
      <p className="key">
        <span>
          <i className="dot bar-dot" style={{ background: "var(--good)" }} />
          Kept
        </span>
        {settled.some((run) => run.verdict !== "kept") ? (
          <span>
            <i
              className="dot bar-dot"
              style={{ background: "var(--fg)", opacity: 0.26 }}
            />
            Not kept
          </span>
        ) : null}
        <span>The space between is planning</span>
      </p>
    </section>
  )
}

export function AgentsTab({
  experiment,
  now,
  go,
}: {
  readonly experiment: Experiment
  readonly now: number
  readonly go: Go
}) {
  const { members, entry, runs } = experiment
  const [lead, ...helpers] = members
  const said = entry.notes.at(-1)
  if (lead === undefined) return null
  return (
    <div className="stack">
      <button
        type="button"
        className="card lead"
        onClick={() => go({ at: "agent", agent: lead.id })}
      >
        <Face leads size={44} busy={lead.status.tone === "on"} />
        <span>
          <span className="t">
            <b>{lead.name}</b>
            <Status member={lead} />
            <span className="sub">
              leads: picks who tries what, and decides what is kept
            </span>
          </span>
          <span className="line">{said?.text ?? lead.status.line}</span>
          {said === undefined ? null : (
            <span className="sub small">{ago(said.at, now)}</span>
          )}
        </span>
      </button>
      {helpers.length === 0 ? null : (
        <div className="crew">
          {helpers.map((member) => (
            <Mate key={member.id} experiment={experiment} member={member} go={go} />
          ))}
        </div>
      )}
      {runs.length === 0 ? null : <Lanes experiment={experiment} now={now} go={go} />}
    </div>
  )
}

function Tried({
  experiment,
  run,
  go,
}: {
  readonly experiment: Experiment
  readonly run: Run
  readonly go: Go
}) {
  const { metric } = experiment
  return (
    <li>
      <button type="button" onClick={() => go({ at: "run", run: run.n })}>
        <span className="t">{run.title}</span>
        <span className="res">
          <VerdictMark verdict={run.verdict} />
          <b className="num">
            {run.score === undefined || metric === undefined
              ? ""
              : written(metric, run.score)}
          </b>
        </span>
        <span className="sub">{whyOf(run)}</span>
        <Progress run={run} />
      </button>
    </li>
  )
}

/** One agent: what it was asked, what it tried, how each one ended. */
export function AgentScreen({
  experiment,
  member,
  go,
  onBack,
  onTell,
  onOpenChat,
}: {
  readonly experiment: Experiment
  readonly member: Member
  readonly go: Go
  readonly onBack: () => void
  readonly onTell: (chat: string, text: string) => Promise<void>
  readonly onOpenChat: (chat: string) => Promise<void>
}) {
  const { metric, up, members, entry, state } = experiment
  const { kept, settled, gained, minutes, money, runs } = tally(experiment, member)
  const [all, setAll] = useState(false)
  const { chat } = member
  const open = useAction(async () => {
    if (chat !== undefined) await onOpenChat(chat)
  })
  const live = runs.filter((run) => run.verdict === "running")
  const past = runs.filter((run) => run.verdict !== "running").reverse()
  const shown = past.slice(0, all ? 100 : 8)
  return (
    <section className="view slim" aria-label={member.name}>
      <div className="crumb">
        <Back to={entry.about.title} onBack={onBack} />
        <span className="acts">
          {members.slice(0, 8).map((each) => (
            <button
              key={each.id}
              type="button"
              className="swap"
              aria-label={each.name}
              {...(each.id === member.id ? { "aria-current": "true" as const } : {})}
              onClick={() => go({ at: "agent", agent: each.id })}
            >
              <Face name={each.name} leads={each.leads} size={26} />
            </button>
          ))}
        </span>
      </div>
      <header className="head">
        <div className="who id">
          <Face
            name={member.name}
            leads={member.leads}
            size={56}
            busy={member.status.tone === "on"}
          />
          <div>
            <h1>{member.name}</h1>
            <div className="meta">
              <Status member={member} />
              {member.approach === undefined ? null : (
                <span>
                  <Dot hue={member.approach.hue} />
                  {member.approach.name}
                </span>
              )}
              {member.model === undefined ? null : <span>{member.model}</span>}
            </div>
          </div>
        </div>
        {chat === undefined ? null : (
          <div className="acts">
            <button type="button" className="quiet" onClick={() => void open.run()}>
              <ChatIcon />
              Chat
            </button>
          </div>
        )}
      </header>
      <Trouble of={open.trouble} />
      {runs.length === 0 ? null : (
        <div className="hero trio">
          <dl className="fact">
            <dt>Gained</dt>
            <dd className={kept.length > 0 && better(up, gained, 0) ? "good" : ""}>
              {kept.length === 0 || metric === undefined
                ? "Nothing yet"
                : signed(metric, gained)}
            </dd>
          </dl>
          <dl className="fact">
            <dt>Kept</dt>
            <dd>
              {kept.length} of {settled.length}
            </dd>
          </dl>
          <dl className="fact">
            <dt>{money === undefined ? "Measuring" : "Spent"}</dt>
            <dd>{money === undefined ? duration(minutes) : dollars(money)}</dd>
          </dl>
        </div>
      )}
      <div className="brief">
        <Face leads size={26} />
        <p>{member.brief}</p>
      </div>
      {live.length > 0 ? (
        <>
          <h2 className="part1">Now</h2>
          <ul className="tried">
            {live.map((run) => (
              <Tried key={run.n} experiment={experiment} run={run} go={go} />
            ))}
          </ul>
        </>
      ) : state === "done" || member.status.line === member.brief ? null : (
        <p className="sub part1">{member.status.line}</p>
      )}
      {past.length === 0 ? null : (
        <>
          <h2 className="part1">Tried</h2>
          <ul className="tried">
            {shown.map((run) => (
              <Tried key={run.n} experiment={experiment} run={run} go={go} />
            ))}
          </ul>
          {past.length > shown.length ? (
            <button type="button" className="quiet" onClick={() => setAll(true)}>
              Show {counted(Math.min(100, past.length) - shown.length, "earlier run")}
            </button>
          ) : null}
        </>
      )}
      {state === "done" || state === "paused" || chat === undefined ? null : (
        <div className="tell">
          <Say
            label={`Tell ${member.name} something`}
            sent={`${member.name} has it, and reads it next.`}
            onSay={(text) => onTell(chat, text)}
          />
        </div>
      )}
    </section>
  )
}
