import { describe, expect, it } from "vitest"

import { brief, bytesOf, examples, maxMessageBytes, repairRequest } from "./brief.ts"
import { entries, root, type About } from "./notebook.ts"
import type { Records } from "./records.ts"
import { defaultSettings, maxInstructionBytes, settingsOf } from "./settings.ts"
import { standing } from "./standing.ts"

const about: About = {
  title: "Raise the pass rate",
  goal: "More cases pass.",
  createdAt: Date.parse("2026-01-05T09:00:00Z"),
  chat: "chat-1",
  requests: { send: "r2", execution: "r3" },
  runs: 4,
  started: true,
}

function records(values: Readonly<Record<string, unknown>>): Records {
  return new Map(
    Object.entries(values).map(([key, value], index) => [
      key,
      { key, value, revision: index + 1 },
    ]),
  )
}

const under = (parts: Readonly<Record<string, unknown>>, id = "x1") =>
  Object.fromEntries(
    Object.entries({ about, ...parts }).map(([key, value]) => [
      `${root}${id}/${key}`,
      value,
    ]),
  )
const only = (parts: Readonly<Record<string, unknown>>) => {
  const entry = entries(records(under(parts)))[0]
  if (entry === undefined) throw new Error("no entry")
  return entry
}
const settled = (outcome: "kept" | "rejected", at: string, score: number) => ({
  outcome,
  summary: "A change",
  startedAt: "2026-01-05T10:00:00Z",
  settledAt: at,
  score,
})

describe("an experiment read from its records", () => {
  it("is the brief's own examples, with nothing left out", () => {
    const entry = only({
      plan: examples.plan,
      "runs/1": examples.run,
      "agents/a1": examples.agent,
      "notes/1": examples.note,
    })
    expect(entry.problems).toEqual([])
    expect(entry.experiment?.runs[0]?.agentId).toBe("a1")
    expect(entry.experiment?.agents[0]?.activity).toEqual({
      kind: "drafting",
      note: examples.agent.brief,
    })
    expect(entry.experiment?.bestSoFar).toEqual(["run-1"])
    expect(entry.experiment?.runs[0]?.scores).toEqual({ all: { mean: 65.5 } })
    expect(entry.experiment?.definition.budget).toEqual({ runs: 4 })
    const guarded = entry.experiment?.definition.guardrails.map((each) => each.id)
    expect(Object.keys(entry.experiment?.baseline.measures ?? {})).toEqual(guarded)
    expect(Object.keys(entry.experiment?.runs[0]?.measures ?? {})).toEqual(guarded)
  })

  it("shows a run before the agent and area it names are written", () => {
    const entry = only({
      plan: { ...examples.plan, areas: [] },
      "runs/1": examples.run,
    })
    expect(entry.problems).toEqual([])
    expect(entry.experiment?.runs[0]).not.toHaveProperty("agentId")
    expect(entry.experiment?.runs[0]).not.toHaveProperty("areaId")
  })

  it("takes the example agent while its run is in progress", () => {
    const entry = only({
      plan: examples.plan,
      "runs/1": { outcome: "running", summary: "A", startedAt: "2026-01-05T10:00:00Z" },
      "agents/a1": examples.agent,
    })
    expect(entry.problems).toEqual([])
    expect(standing(entry)).toBe("Run 1 in progress")
  })

  it("is listed before its plan, and says so", () => {
    expect(standing(only({}))).toBe("Planning")
    expect(standing(only({ about: { ...about, started: false } }))).toBe("Not started")
    expect(standing(only({ plan: { metric: {} } }))).toBe("Needs attention")
    expect(only({ plan: examples.plan }).experiment?.runs).toEqual([])
  })

  it("orders the best runs by when they settled", () => {
    const entry = only({
      plan: examples.plan,
      "runs/1": settled("kept", "2026-01-05T12:00:00Z", 70),
      "runs/2": settled("kept", "2026-01-05T11:00:00Z", 66),
      "runs/3": settled("rejected", "2026-01-05T11:30:00Z", 60),
    })
    expect(entry.problems).toEqual([])
    expect(entry.experiment?.bestSoFar).toEqual(["run-2", "run-1"])
  })

  it("leaves out a record that breaks a rule, and what was built on it", () => {
    const entry = only({
      plan: examples.plan,
      "runs/1": settled("kept", "2026-01-05T11:00:00Z", 66),
      "runs/2": settled("kept", "2026-01-05T09:30:00Z", 70),
      "runs/3": { ...settled("kept", "2026-01-05T13:00:00Z", 71), parent: 2 },
      "runs/4": { outcome: "won", summary: "A" },
      "runs/zero": settled("kept", "2026-01-05T13:00:00Z", 1),
      "notes/1": { text: "About 3", at: "2026-01-05T13:00:00Z", run: 3 },
    })
    expect(entry.experiment?.runs.map((run) => run.number)).toEqual([1])
    expect(entry.problems.map((problem) => problem.key).sort()).toEqual(
      ["notes/1", "runs/2", "runs/3", "runs/4", "runs/zero"].map((k) => `${root}x1/${k}`),
    )
  })

  it("names a table with a key no id can be, rather than dropping the key", () => {
    const entry = only({
      plan: examples.plan,
      "runs/1": {
        ...settled("kept", "2026-01-05T11:00:00Z", 66),
        scores: JSON.parse('{"all":66,"__proto__":1}') as unknown,
      },
    })
    expect(entry.problems.map((problem) => problem.key)).toEqual([`${root}x1/runs/1`])
  })

  it("names the plan when the plan is what is wrong", () => {
    const entry = only({
      plan: { ...examples.plan, baseline: { score: 1, measures: { nothing: 1 } } },
      "runs/1": settled("kept", "2026-01-05T11:00:00Z", 66),
    })
    expect(entry.experiment).toBeUndefined()
    expect(entry.problems.map((problem) => problem.key)).toEqual([`${root}x1/plan`])
  })

  it("lists newest first, and nothing without an about record", () => {
    const read = entries(
      records({
        ...under({}),
        ...under({ about: { ...about, createdAt: about.createdAt + 1 } }, "x2"),
        [`${root}x3/runs/1`]: examples.run,
        settings: defaultSettings,
      }),
    )
    expect(read.map((entry) => entry.id)).toEqual(["x2", "x1"])
  })

  it("takes out a long chain built on one bad run without reading it again and again", () => {
    const parts: Record<string, unknown> = {
      plan: examples.plan,
      "runs/1": settled("rejected", "2026-01-05T09:30:00Z", 1),
    }
    for (let at = 2; at <= 1_000; at += 1)
      parts[`runs/${at}`] = {
        ...settled("rejected", "2026-01-05T11:00:00Z", 1),
        parent: at - 1,
      }
    parts["runs/1001"] = settled("kept", "2026-01-05T11:00:00Z", 66)
    const entry = only(parts)
    expect(entry.experiment?.runs.map((each) => each.number)).toEqual([1001])
    expect(entry.problems).toHaveLength(1_000)
    expect(entry.problems[1]?.message).toContain("builds on run 1,")
  })

  it("reads an experiment again only when one of its records changed", () => {
    const held = records({ ...under({}), ...under({}, "x2") })
    const before = entries(held)
    const next = new Map(held)
    next.set(`${root}x2/plan`, {
      key: `${root}x2/plan`,
      value: examples.plan,
      revision: 9,
    })
    const after = entries(next)
    const of = (read: typeof before, id: string) => read.find((each) => each.id === id)
    expect(of(after, "x1")).toBe(of(before, "x1"))
    expect(of(after, "x2")?.experiment).toBeDefined()
  })

  it("is started once its agent has written, whatever about says", () => {
    const held = new Map(records(under({ about: { ...about, started: false } })))
    const key = `${root}x1/notes/1`
    held.set(key, { key, value: examples.note, revision: 9, chat: "chat-1" })
    expect(entries(held)[0]?.started).toBe(true)
  })

  it("stays listed, to be deleted, when an agent writes over about", () => {
    const key = `${root}x1/about`
    for (const card of [
      { key, value: { ...about, goal: "Mine" }, revision: 1, chat: "chat-1" },
      { key, value: {}, revision: 1 },
    ]) {
      const [entry] = entries(new Map([[key, card]]))
      expect(entry).toMatchObject({ broken: true, keys: [key] })
      if (entry !== undefined) expect(standing(entry)).toBe("Can't be shown")
    }
  })

  it("deletes about last", () => {
    expect(only({ plan: examples.plan, "runs/1": examples.run }).keys.at(-1)).toBe(
      `${root}x1/about`,
    )
  })
})

describe("what the agent is told", () => {
  it("fits one message with the longest instructions and a long goal", () => {
    const written = brief({
      id: "e1e1e1e1",
      title: "t".repeat(120),
      goal: "g".repeat(2_000),
      runs: 1_000,
      folder: "f".repeat(400),
      instructions: "i".repeat(maxInstructionBytes),
    })
    expect(bytesOf(written)).toBeLessThanOrEqual(maxMessageBytes)
  })

  it("asks for at most ten records again in one message", () => {
    const written = repairRequest(
      Array.from({ length: 40 }, (_, index) => ({
        key: `${root}x1/runs/${index + 1}`,
        message: "測".repeat(900),
      })),
    )
    expect(bytesOf(written)).toBeLessThanOrEqual(maxMessageBytes)
    expect(written).toContain("and 30 more")
  })
})

describe("the plugin's settings", () => {
  it("are the defaults when absent or unreadable", () => {
    expect(settingsOf(records({}))).toEqual(defaultSettings)
    expect(settingsOf(records({ settings: { runs: 0 } }))).toEqual(defaultSettings)
    const kept = { runs: 5, instructions: "x", agent: "codex" }
    expect(settingsOf(records({ settings: kept }))).toEqual(kept)
    const agents = { key: "settings", value: kept, revision: 1, chat: "chat-1" }
    expect(settingsOf(new Map([["settings", agents]]))).toEqual(defaultSettings)
  })
})
