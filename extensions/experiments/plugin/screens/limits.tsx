/** When an experiment stops by itself: any of four ways, or none. */
import { useState } from "react"

import type { Limits } from "../notebook.ts"
import { counted, dollars, duration, type Experiment } from "../view.ts"
import { Trouble, useAction } from "./parts.tsx"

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

/** What it stops at, for a sentence that starts with "Stops at". */
export function stopsAt(limits: Limits): readonly string[] {
  return [
    ...(limits.goal === true ? ["the goal"] : []),
    ...(limits.runs === undefined ? [] : [counted(limits.runs, "run")]),
    ...(limits.money === undefined ? [] : [dollars(limits.money)]),
    ...(limits.minutes === undefined ? [] : [duration(limits.minutes)]),
  ]
}

/** One amount: a step less, a step more, typed, or no limit. */
function Amount({
  name,
  note,
  value,
  first,
  step,
  most,
  whole = false,
  before = "",
  after = "",
  onChange,
}: {
  readonly name: string
  readonly note?: string
  readonly value: number | undefined
  /** What it starts from when a person wants a limit. */
  readonly first: number
  readonly step: number
  readonly most: number
  readonly whole?: boolean
  readonly before?: string
  readonly after?: string
  readonly onChange: (value: number | undefined) => void
}) {
  const [typed, setTyped] = useState<string | undefined>()
  const said = typed ?? String(value ?? "")
  return (
    <div className="amount1">
      <span>
        {name}
        {note === undefined ? null : <small>{note}</small>}
      </span>
      {value === undefined ? (
        <button
          type="button"
          className="chip"
          aria-label={`${name}: no limit`}
          onClick={() => onChange(first)}
        >
          <span>No limit</span>
        </button>
      ) : (
        <span className="stepper">
          <button
            type="button"
            aria-label={`Less: ${name}`}
            onClick={() => onChange(value > step ? value - step : undefined)}
          >
            −
          </button>
          <label>
            {before}
            <input
              inputMode={whole ? "numeric" : "decimal"}
              aria-label={name}
              value={said}
              style={{ width: `${Math.max(1, said.length) + 0.4}ch` }}
              onFocus={(event) => event.target.select()}
              onChange={(event) => {
                const next = event.target.value.replaceAll(",", "")
                if (!(whole ? /^\d{0,7}$/ : /^\d{0,7}(\.\d{0,2})?$/).test(next)) return
                setTyped(next)
                if (Number(next) > 0) onChange(Math.min(most, Number(next)))
              }}
              onBlur={() => setTyped(undefined)}
            />
            {after}
          </label>
          <button
            type="button"
            aria-label={`More: ${name}`}
            disabled={value >= most}
            onClick={() => onChange(Math.min(most, value + step))}
          >
            +
          </button>
        </span>
      )}
    </div>
  )
}

/** Which limits hold, and the number of each. */
export function StopsForm({
  value,
  onChange,
}: {
  readonly value: Limits
  readonly onChange: (value: Limits) => void
}) {
  const { goal, runs, money, minutes } = value
  const set = (name: "runs" | "money" | "minutes") => (next: number | undefined) => {
    const { [name]: _old, ...rest } = value
    onChange(next === undefined ? rest : { ...rest, [name]: next })
  }
  const time = set("minutes")
  return (
    <div className="stopform">
      <p className="sub">Whatever comes first.</p>
      <div className="amount1">
        <span>When the goal is reached</span>
        <button
          type="button"
          className="chip"
          aria-pressed={goal === true}
          aria-label="Stop when the goal is reached"
          onClick={() => {
            const { goal: _old, ...rest } = value
            onChange(goal === true ? rest : { ...rest, goal: true })
          }}
        >
          <span>{goal === true ? "Yes" : "No"}</span>
        </button>
      </div>
      <Amount
        name="Runs"
        note="One change, tried and measured"
        value={runs}
        first={20}
        step={5}
        most={10_000}
        whole
        onChange={set("runs")}
      />
      <Amount
        name="Money"
        note="Not your subscription"
        value={money}
        first={10}
        step={5}
        most={1_000_000}
        before="$"
        onChange={set("money")}
      />
      <Amount
        name="Time"
        note="Pauses are not counted"
        value={minutes === undefined ? undefined : Number((minutes / 60).toFixed(2))}
        first={4}
        step={1}
        most={8_784}
        after=" h"
        onChange={(hours) => time(hours === undefined ? undefined : hours * 60)}
      />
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
  const [limits, setLimits] = useState(experiment.limits)
  const used = past(experiment, limits)
  const save = useAction(() => onSave(limits))
  const going = experiment.state === "running" || experiment.state === "still"
  return (
    <div>
      <StopsForm value={limits} onChange={setLimits} />
      <p className={used === undefined ? "sub small" : "warn small"} role="status">
        {used !== undefined
          ? `${used}. Saving ${going ? "stops it now" : "leaves it no room to go on"}.`
          : limitWords(limits).length === 0
            ? "No limit. It goes on until you stop it."
            : ""}
      </p>
      <Trouble of={save.trouble} />
      <div className="end">
        <button
          type="button"
          className="btn main"
          disabled={save.pending}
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
