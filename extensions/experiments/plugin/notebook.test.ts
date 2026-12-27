import { describe, expect, it } from "vitest"

import {
  approval,
  bytesOf,
  continuing,
  examples,
  helpersOf,
  maxMessageBytes,
  moving,
  opening,
  planning,
  repairRequest,
} from "./brief.ts"
import { entries, limitsOf, reachOf, root, unanswered, type About } from "./notebook.ts"
import type { Records } from "./records.ts"
import {
  defaultSettings,
  maxInstructionBytes,
  settingsOf,
  startsWith,
} from "./settings.ts"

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
describe("an experiment read from its records", () => {
  it("is the messages' own examples, with nothing left out", () => {
    const { baseline } = examples
    const entry = only({
      plan: { ...examples.plan, baseline },
      document: examples.document,
      place: examples.place,
      "questions/1": examples.question,
      "runs/1": examples.run,
      "agents/wren": examples.agent,
      "pieces/1": examples.piece,
      "notes/1": examples.note,
      finish: examples.finish,
    })
    expect(entry.problems).toEqual([])
    expect(entry.document).toEqual(examples.document)
    expect(entry.plan?.baseline?.score).toEqual({ mean: 62.5 })
    expect(entry.runs.get(1)?.saw).toEqual(examples.run.saw)
    expect(entry.agents.get("wren")?.run).toBe(1)
    expect(entry.pieces[0]?.html).toBe(examples.piece.html)
    expect(entry.finish?.text).toBe(examples.finish.text)
    expect(reachOf(entry)).toBe(2)
  })

  it("counts its helpers, and reads one from before they were counted as one", () => {
    const of = (helpers: readonly unknown[]) =>
      only({ about: { ...about, helpers } }).about
    expect(helpersOf(of([{ count: 300 }, { name: "Wren", agent: "codex" }]))).toBe(301)
    expect(helpersOf(of([]))).toBe(0)
  })

  it("takes one that was being made in steps for one whose plan is still to come", () => {
    for (const step of ["team", "limits", "plan"])
      expect(only({ about: { ...about, step } }).about.step).toBe("plan")
  })

  it("leaves out a plan from before it was a document, and calls it no mistake", () => {
    const old = only({ document: { parts: [{ title: "What", text: "More pass." }] } })
    expect([old.document, old.problems]).toEqual([undefined, []])
    expect(only({ document: { about: "No artifact." } }).problems).toHaveLength(1)
  })

  it("asks a question until it is answered", () => {
    const parts = {
      "questions/1": examples.question,
      "questions/2": { text: "Which phone?" },
    }
    expect(unanswered(only(parts)).map((each) => each.number)).toEqual([1, 2])
    const answered = only({ ...parts, "answers/1": { text: "Both", at: 1, asked: 2 } })
    expect(unanswered(answered).map((each) => each.number)).toEqual([2])
  })

  it("leaves out only the record that is wrong, and names it", () => {
    const entry = only({
      plan: examples.plan,
      "runs/1": examples.run,
      "runs/2": { outcome: "won", summary: "A" },
      "runs/3": { ...examples.run, score: undefined },
      "runs/zero": examples.run,
      "notes/1": { text: "" },
    })
    expect([...entry.runs.keys()]).toEqual([1])
    expect(entry.problems.map((problem) => problem.key).sort()).toEqual(
      ["notes/1", "runs/2", "runs/3", "runs/zero"].map((key) => `${root}x1/${key}`),
    )
  })

  it("refuses a key no name can be, rather than dropping it", () => {
    const entry = only({
      "runs/1": {
        ...examples.run,
        parts: JSON.parse('{"Refunds":66,"__proto__":1}') as unknown,
      },
    })
    expect(entry.problems.map((problem) => problem.key)).toEqual([`${root}x1/runs/1`])
  })

  it("keeps the limit of an experiment made before there were others", () => {
    expect(limitsOf(about)).toEqual({ runs: 4 })
    expect(limitsOf({ ...about, limits: { money: 5 } })).toEqual({ money: 5 })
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
    expect(of(after, "x2")?.plan).toBeDefined()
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
    }
  })

  it("deletes about last", () => {
    expect(only({ plan: examples.plan, "runs/1": examples.run }).keys.at(-1)).toBe(
      `${root}x1/about`,
    )
  })
})

describe("what the agent is told", () => {
  it("fits one message with the longest instructions, a long goal and every helper", () => {
    const made: About = {
      ...about,
      goal: "g".repeat(2_000),
      keep: "k".repeat(400),
      folder: "f".repeat(400),
      helpers: Array.from({ length: 8 }, () => ({
        count: 5_000,
        agent: "claude",
        model: "m".repeat(40),
        effort: "medium",
      })),
    }
    const limits = { goal: true, money: 1_000, minutes: 10_000, runs: 1_000 }
    const place = {
      cloud: "lambda",
      shape: "s".repeat(64),
      what: "w".repeat(200),
      hours: 720,
      rate: 23.92,
    } as const
    const machine = {
      cloud: "lambda",
      group: "xp-e1e1e1e1-1000",
      what: place.what,
      number: 1_000,
      from: 0,
      until: 1,
    } as const
    const all = [
      opening("e1e1e1e1", { ...made, limits, place }, "i".repeat(maxInstructionBytes)),
      planning("e1e1e1e1"),
      planning(
        "e1e1e1e1",
        Array.from({ length: 40 }, () => ({
          key: "k".repeat(40),
          message: "測".repeat(900),
        })),
      ),
      moving("e1e1e1e1", "f".repeat(400)),
      approval("e1e1e1e1", made, limits),
      approval("e1e1e1e1", { ...made, place }, limits, machine),
      continuing(limits, machine),
    ]
    for (const written of all)
      expect(bytesOf(written), written.slice(0, 40)).toBeLessThanOrEqual(maxMessageBytes)
  })

  it("says who works on it, on what, and how many of each", () => {
    const helpers = [{ count: 3, model: "big", effort: "high" }, { count: 1 }]
    expect(opening("x1", { ...about, helpers }, "")).toContain("You lead 4 helpers. ")
    expect(approval("x1", { ...about, helpers }, {})).toContain(
      "You lead 4 helpers: 3 (model big, effort high), 1.",
    )
    expect(opening("x1", about, "")).toContain("You work alone.")
  })

  it("says every limit, or that there is none", () => {
    expect(continuing({})).toContain("no limit")
    const said = continuing({ goal: true, money: 5, minutes: 60, runs: 9 })
    for (const each of ["target", "$5", "60 minutes", "9 runs", "whichever comes first"])
      expect(said).toContain(each)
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
    expect(startsWith(defaultSettings)).toEqual({
      helpers: [{ count: 2 }],
      limits: { goal: true, runs: 20 },
    })
    expect(startsWith(kept).limits).toEqual({ goal: true, runs: 5 })
  })
})
