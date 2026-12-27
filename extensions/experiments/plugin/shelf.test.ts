import { describe, expect, it } from "vitest"

import { examples } from "./brief.ts"
import { entries, root } from "./notebook.ts"
import { firstShelf, groupOf, shelfOf } from "./shelf.ts"
import { experimentOf } from "./view.ts"

const start = Date.parse("2026-01-05T09:00:00Z")
const hour = 3_600_000
const about = (title: string, hours: number, more: object = {}) => ({
  title,
  goal: `The goal of ${title}`,
  createdAt: start + hours * hour,
  chat: `chat-${title}`,
  requests: { send: "s", execution: "e" },
  started: true,
  clock: { spent: 0, since: start },
  ...more,
})
const kept = entries(
  new Map(
    Object.entries({
      "a/about": about("Alpha", 1),
      "b/about": about("Beta", 2, { clock: { spent: 5 } }),
      "c/about": about("Gamma", 3, { ended: { at: start + 9 * hour, why: "Over" } }),
      "d/about": about("Delta", 0, { step: "team" }),
      "e/about": about("Epsilon", 4, { ended: { at: start + 5 * hour, why: "Over" } }),
      "e/questions/1": examples.question,
      "f/about": { damaged: true },
    }).map(([key, value], index) => [
      root + key,
      { key: root + key, value, revision: index + 1 },
    ]),
  ),
)
const atRest = new Map([
  ["chat-Alpha", { running: true, waiting: false }],
  ["chat-Delta", { running: false, waiting: false }],
])
const experiments = kept.map((entry) => experimentOf(entry, atRest, start + 10 * hour))
const shelf = (change: Partial<typeof firstShelf> = {}) => {
  const { counts, underWay, finished } = shelfOf(experiments, {
    ...firstShelf,
    ...change,
  })
  const ids = (of: typeof underWay) => of.map((each) => each.entry.id).join("")
  return { counts, underWay: ids(underWay), finished: ids(finished) }
}

describe("the first screen's shelf", () => {
  it("puts every experiment in one group", () => {
    const by = Object.fromEntries(
      experiments.map((each) => [each.entry.id, groupOf(each)]),
    )
    expect(by).toEqual({
      a: "running",
      b: "paused",
      c: "finished",
      d: "you",
      e: "finished",
      f: "finished",
    })
    expect(shelf().counts).toEqual({
      all: 6,
      you: 1,
      running: 1,
      paused: 1,
      finished: 3,
    })
  })

  it("counts one whose lead writes its plan as running", () => {
    const [delta] = kept.filter((each) => each.id === "d")
    if (delta === undefined) throw new Error("not there")
    for (const chats of [
      undefined,
      new Map([["chat-Delta", { running: true, waiting: false }]]),
    ])
      expect(groupOf(experimentOf(delta, chats, start))).toBe("running")
  })

  it("shows what needs the person first, then what moved last", () => {
    expect(shelf().underWay).toBe("dba")
    expect(shelf().finished.slice(0, 2)).toBe("ce")
    expect(shelf({ sort: "oldest" }).underWay).toBe("dab")
    expect(shelf({ sort: "name" }).underWay).toBe("abd")
  })

  it("finds by any words of the title, goal or agents, and counts what it found", () => {
    expect(shelf({ find: " GOAL  alpha " }).underWay).toBe("a")
    expect(shelf({ find: "gamma" })).toMatchObject({ underWay: "", finished: "c" })
    expect(shelf({ find: "gamma", show: "running" }).counts.finished).toBe(1)
    expect(shelf({ find: "nowhere" }).counts.all).toBe(0)
  })

  it("shows one group alone", () => {
    expect(shelf({ show: "paused" })).toMatchObject({ underWay: "b", finished: "" })
    expect(shelf({ show: "finished" }).underWay).toBe("")
  })
})
