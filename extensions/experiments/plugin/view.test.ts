import { describe, expect, it } from "vitest"

import { examples } from "./brief.ts"
import { entries, root, type About } from "./notebook.ts"
import { experimentOf, limitHit, signed, written, type Chats } from "./view.ts"

const minute = 60_000
const start = Date.parse("2026-01-05T09:00:00Z")
const about: About = {
  title: "T",
  goal: "G",
  createdAt: start,
  chat: "lead",
  requests: { send: "s", execution: "e" },
  started: true,
  clock: { spent: 0, since: start },
}
const plan = { ...examples.plan, baseline: examples.baseline }
const at = (minutes: number) => new Date(start + minutes * minute).toISOString()
const run = (score: number, more: Readonly<Record<string, unknown>> = {}) => ({
  outcome: "kept",
  summary: "A",
  startedAt: at(1),
  settledAt: at(2),
  score,
  ...more,
})
const working: Chats = new Map([["lead", { running: true, waiting: false }]])

function seen(
  parts: Readonly<Record<string, unknown>>,
  chats: Chats | undefined = working,
  minutes = 10,
) {
  const [entry] = entries(
    new Map(
      Object.entries({ about, plan, ...parts }).map(([part, value], index) => {
        const key = `${root}x1/${part}`
        return [key, { key, value, revision: index + 1 }]
      }),
    ),
  )
  if (entry === undefined) throw new Error("no entry")
  return experimentOf(entry, chats, start + minutes * minute)
}

describe("where an experiment stands", () => {
  it("is the best run that was kept, from where it started", () => {
    const read = seen({ "runs/1": run(66), "runs/2": run(70, { parent: 1 }) })
    expect(read.start).toBe(62.5)
    expect(read.best?.n).toBe(2)
    expect(read.score).toBe(70)
    expect(read.runs[1]?.change).toBe(4)
  })

  it("tells a gain from luck by the plan's noise, or the run's own when that is wider", () => {
    const [small, wide, clear] = seen({
      "runs/1": run(62.9, { outcome: "rejected" }),
      "runs/2": run(64, { outcome: "rejected", score: { mean: 64, interval: 3 } }),
      "runs/3": run(60, { outcome: "rejected" }),
    }).runs
    expect([small?.verdict, wide?.verdict, clear?.verdict]).toEqual([
      "noise",
      "noise",
      "worse",
    ])
  })

  it("says when a run went over what must not get worse", () => {
    const read = seen({
      "runs/1": run(70, { outcome: "rejected", measures: { cost: 1.2 } }),
    })
    expect(read.runs[0]?.verdict).toBe("limit")
  })

  it("gives a run that was cut off no score", () => {
    const parts = { "runs/1": { outcome: "running", summary: "A", startedAt: at(1) } }
    expect(seen(parts).runs[0]?.verdict).toBe("running")
    const ended = seen({
      ...parts,
      about: { ...about, clock: { spent: 5 * minute }, ended: { at: 1, why: "W" } },
    })
    expect(ended.state).toBe("done")
    expect(ended.runs[0]).toMatchObject({ verdict: "stopped", score: undefined })
  })

  it("is still once none of its chats works", () => {
    expect(seen({}).state).toBe("running")
    expect(seen({}, new Map([["lead", { running: false, waiting: false }]])).state).toBe(
      "still",
    )
    expect(seen({}, undefined).state).toBe("running")
  })
})

describe("the limits", () => {
  const limited = (limits: About["limits"], parts = {}, minutes = 10) =>
    limitHit(
      seen(
        { about: { ...about, ...(limits === undefined ? {} : { limits }) }, ...parts },
        working,
        minutes,
      ),
    )

  it("end nothing when there are none", () => {
    expect(limited({}, { "runs/1": run(99) }, 100_000)).toBeUndefined()
  })

  it("end it at the goal, the money, the time or the runs", () => {
    const runs = { "runs/1": run(81, { money: 3 }) }
    expect(limited({ goal: true }, runs)).toBeDefined()
    expect(limited({ money: 3 }, runs)).toBeDefined()
    expect(limited({ minutes: 10 }, runs)).toBeDefined()
    expect(limited({ runs: 1 }, runs)).toBeDefined()
    expect(limited({ goal: true }, { "runs/1": run(79) })).toBeUndefined()
    expect(limited({ money: 4, minutes: 11, runs: 2 }, runs)).toBeUndefined()
  })

  it("count a run that was cut off in money, not in runs", () => {
    const cut = { "runs/1": { ...run(70, { money: 9 }), outcome: "stopped" } }
    expect(limited({ runs: 1 }, cut)).toBeUndefined()
    expect(limited({ money: 9 }, cut)).toBeDefined()
  })
})

describe("a value as written", () => {
  const metric = { id: "m", name: "M", better: "down", decimals: 1, position: "after" }
  const as = (unit: string) => ({ ...metric, unit }) as Parameters<typeof written>[0]

  it("stands apart from a unit that is a word, and not from a sign", () => {
    expect(written(as("min"), 19.6)).toBe("19.6 min")
    expect(signed(as("min"), -2.3)).toBe("−2.3 min")
    expect(written(as("%"), 76.2)).toBe("76.2%")
    expect(written(as("ms"), 1200)).toBe("1,200.0 ms")
    expect(written(as(" kgCO2eq"), 1)).toBe("1.0 kgCO2eq")
  })
})
