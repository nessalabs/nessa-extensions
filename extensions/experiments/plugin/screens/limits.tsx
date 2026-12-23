/** When an experiment stops by itself: any of four ways, or none. */
import { useState, type ReactNode } from "react"

import type { Limits } from "../notebook.ts"
import { dollars, duration, type Experiment } from "../view.ts"
import { Choose, Switch, Trouble, useAction } from "./parts.tsx"

type Unit = "hours" | "days"
const units = [
  { id: "hours", name: "hours" },
  { id: "days", name: "days" },
] as const
const inMinutes = { hours: 60, days: 1_440 } as const

export interface Draft {
  readonly on: Readonly<Record<keyof Limits, boolean>>
  readonly money: string
  readonly time: string
  readonly unit: Unit
  readonly runs: string
}

export function draftOf(limits: Limits, runs: number): Draft {
  const { minutes } = limits
  const unit = minutes !== undefined && minutes >= 2_880 ? "days" : "hours"
  return {
    on: {
      goal: limits.goal === true,
      money: limits.money !== undefined,
      minutes: minutes !== undefined,
      runs: limits.runs !== undefined,
    },
    money: String(limits.money ?? 20),
    time: String(
      minutes === undefined ? 8 : Number((minutes / inMinutes[unit]).toFixed(2)),
    ),
    unit,
    runs: String(limits.runs ?? runs),
  }
}

/** The limits a draft says, or nothing while one of them is not a number yet. */
export function limitsIn(draft: Draft): Limits | undefined {
  const { on } = draft
  const money = Number(draft.money)
  const minutes = Number(draft.time) * inMinutes[draft.unit]
  const runs = Number(draft.runs)
  if (on.money && !(money > 0 && money <= 1_000_000)) return undefined
  if (on.minutes && !(minutes > 0 && minutes <= 527_040)) return undefined
  if (on.runs && !(Number.isInteger(runs) && runs >= 1 && runs <= 10_000))
    return undefined
  return {
    ...(on.goal ? { goal: true } : {}),
    ...(on.money ? { money } : {}),
    ...(on.minutes ? { minutes } : {}),
    ...(on.runs ? { runs } : {}),
  }
}

/** The limits in words, for a sentence that starts with "It stops when". */
export function limitWords(limits: Limits): readonly string[] {
  return [
    ...(limits.goal === true ? ["the goal is reached"] : []),
    ...(limits.money === undefined ? [] : [`${dollars(limits.money)} is spent`]),
    ...(limits.minutes === undefined ? [] : [`${duration(limits.minutes)} have passed`]),
    ...(limits.runs === undefined
      ? []
      : [`${limits.runs} ${limits.runs === 1 ? "run is" : "runs are"} done`]),
  ]
}

function Rule({
  name,
  note,
  on,
  onChange,
  children,
}: {
  readonly name: string
  readonly note: string
  readonly on: boolean
  readonly onChange: (on: boolean) => void
  readonly children?: ReactNode
}) {
  return (
    <div className={on ? "rule" : "rule off"}>
      <Switch label={name} on={on} onChange={onChange} />
      <span className="l">
        {name}
        <small>{on ? note : ""}</small>
      </span>
      <span className="v">{on ? children : null}</span>
    </div>
  )
}

function Amount({
  label,
  value,
  onChange,
  before,
  after,
}: {
  readonly label: string
  readonly value: string
  readonly onChange: (value: string) => void
  readonly before?: string
  readonly after?: string
}) {
  return (
    <span className="amount">
      {before}
      <input
        inputMode="decimal"
        aria-label={label}
        value={value}
        style={{ width: `${Math.max(2, value.length) + 0.5}ch` }}
        onChange={(event) => {
          const next = event.target.value.replaceAll(",", "")
          if (/^\d*\.?\d*$/.test(next)) onChange(next)
        }}
      />
      {after}
    </span>
  )
}

export function LimitRules({
  draft,
  onChange,
}: {
  readonly draft: Draft
  readonly onChange: (draft: Draft) => void
}) {
  const turn = (which: keyof Limits) => (on: boolean) =>
    onChange({ ...draft, on: { ...draft.on, [which]: on } })
  return (
    <div className="rules">
      <Rule
        name="The goal is reached"
        note="The plan names the number"
        on={draft.on.goal}
        onChange={turn("goal")}
      />
      <Rule
        name="Money"
        note="What the agents report and what the machine costs, not your subscription"
        on={draft.on.money}
        onChange={turn("money")}
      >
        <Amount
          label="Dollars"
          before="$"
          value={draft.money}
          onChange={(money) => onChange({ ...draft, money })}
        />
      </Rule>
      <Rule
        name="Time"
        note="Pauses are not counted"
        on={draft.on.minutes}
        onChange={turn("minutes")}
      >
        <Amount
          label={draft.unit}
          value={draft.time}
          onChange={(time) => onChange({ ...draft, time })}
        />
        <Choose
          label="Counted in"
          value={draft.unit}
          options={units}
          onChange={(unit) => onChange({ ...draft, unit })}
        />
      </Rule>
      <Rule
        name="Number of runs"
        note="A run is one change, tried and measured"
        on={draft.on.runs}
        onChange={turn("runs")}
      >
        <Amount
          label="Runs"
          value={draft.runs}
          onChange={(runs) => onChange({ ...draft, runs })}
        />
      </Rule>
    </div>
  )
}

/** Which of `limits` is used up already. */
function past(experiment: Experiment, limits: Limits): string | undefined {
  const { money = 0, minutes, settled, reached } = experiment
  if (limits.goal === true && reached) return "It has reached its goal"
  if (limits.money !== undefined && money >= limits.money)
    return `It has already spent ${dollars(money)}`
  if (limits.minutes !== undefined && minutes >= limits.minutes)
    return `It has already worked for ${duration(minutes)}`
  if (limits.runs !== undefined && settled.length >= limits.runs)
    return `It has already done ${settled.length} runs`
  return undefined
}

/** Changes the limits of an experiment that is under way. */
export function LimitsEditor({
  experiment,
  onSave,
  onClose,
}: {
  readonly experiment: Experiment
  readonly onSave: (limits: Limits) => Promise<void>
  readonly onClose: () => void
}) {
  const [draft, setDraft] = useState(() =>
    draftOf(experiment.limits, experiment.settled.length + 20),
  )
  const limits = limitsIn(draft)
  const used = limits === undefined ? undefined : past(experiment, limits)
  const save = useAction(async () => {
    if (limits !== undefined) await onSave(limits)
  })
  const going = experiment.state === "running" || experiment.state === "still"
  return (
    <div>
      <LimitRules draft={draft} onChange={setDraft} />
      <p className={used === undefined ? "sub small" : "warn small"} role="status">
        {used !== undefined
          ? `${used}. Saving ${going ? "stops it now" : "leaves it no room to go on"}.`
          : limits !== undefined && limitWords(limits).length === 0
            ? "No limit. It goes on until you stop it."
            : ""}
      </p>
      <Trouble of={save.trouble} />
      <div className="end">
        <button
          type="button"
          className="btn main"
          disabled={limits === undefined || save.pending}
          onClick={() => void save.run().then((saved) => (saved ? onClose() : undefined))}
        >
          {used !== undefined && going ? "Save and stop" : "Save"}
        </button>
        <button type="button" className="quiet" onClick={onClose}>
          Cancel
        </button>
      </div>
    </div>
  )
}
