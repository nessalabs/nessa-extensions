import { describe, expect, it } from "vitest"

import { emptyMirror, received, recordPage, written, type RecordPage } from "./records.ts"

const page = (
  keys: readonly (readonly [string, number])[],
  rest: Partial<RecordPage> = {},
): RecordPage => ({
  records: keys.map(([key, revision]) => ({ key, value: revision, revision })),
  cursor: { revision: keys.at(-1)?.[1] ?? 0, deletions: 0 },
  more: false,
  restarted: false,
  ...rest,
})
const shown = (mirror: { shown: ReadonlyMap<string, unknown> | undefined }) =>
  mirror.shown === undefined ? undefined : [...mirror.shown.keys()].sort()

describe("the records the page holds", () => {
  it("shows nothing until the whole first copy arrived", () => {
    const first = received(emptyMirror, page([["a", 1]], { more: true }))
    expect(shown(first)).toBeUndefined()
    expect(shown(received(first, page([["b", 2]])))).toEqual(["a", "b"])
  })

  it("replaces what changed and keeps the rest", () => {
    const held = received(
      emptyMirror,
      page([
        ["a", 1],
        ["b", 2],
      ]),
    )
    const next = received(held, page([["a", 3]]))
    expect(shown(next)).toEqual(["a", "b"])
    expect(next.shown?.get("a")?.revision).toBe(3)
  })

  it("holds what this page wrote, and an older page does not undo it", () => {
    const held = received(emptyMirror, page([["a", 1]]))
    const next = written(held, { key: "a", value: "mine", revision: 4 })
    expect(next.shown?.get("a")?.value).toBe("mine")
    expect(received(next, page([["a", 3]])).shown?.get("a")?.value).toBe("mine")
    expect(received(next, page([["a", 5]])).shown?.get("a")?.value).toBe(5)
    expect(
      written(emptyMirror, { key: "a", value: 1, revision: 1 }).shown,
    ).toBeUndefined()
  })

  it("keeps what the pages brought when they went past a write before its answer came", () => {
    const held = received(emptyMirror, page([["a", 3]]))
    expect(written(held, { key: "a", value: "mine", revision: 2 })).toBe(held)
    expect(written(held, { key: "deleted", value: "mine", revision: 1 })).toBe(held)
  })

  it("keeps the same copy when nothing changed, so nothing is drawn again", () => {
    const held = received(emptyMirror, page([["a", 1]]))
    expect(received(held, page([])).shown).toBe(held.shown)
  })

  it("swaps in a restarted copy whole, without what was deleted", () => {
    const held = received(
      emptyMirror,
      page([
        ["a", 1],
        ["b", 2],
      ]),
    )
    const half = received(held, page([["b", 2]], { restarted: true, more: true }))
    expect(shown(half)).toEqual(["a", "b"])
    expect(shown(received(half, page([["c", 4]])))).toEqual(["b", "c"])
  })

  it("empties when the last record was deleted", () => {
    const held = received(emptyMirror, page([["a", 1]]))
    expect(shown(received(held, page([], { restarted: true })))).toEqual([])
  })

  it("reads an answer only when it is a page of JSON values", () => {
    const cursor = { revision: 1, deletions: 0 }
    const record = { key: "a", json: '{"x":1}', revision: 1, conversationId: "c" }
    expect(
      recordPage({ records: [record], cursor, more: false, restarted: false })?.records,
    ).toEqual([{ key: "a", value: { x: 1 }, revision: 1, chat: "c" }])
    expect(recordPage({ records: [{ ...record, json: "{" }], cursor })).toBeUndefined()
    expect(recordPage({ records: [record] })).toBeUndefined()
    expect(recordPage(null)).toBeUndefined()
  })
})
