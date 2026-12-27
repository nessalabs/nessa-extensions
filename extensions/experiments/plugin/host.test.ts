import { describe, expect, it } from "vitest"

import { isCurrent } from "./host.ts"

describe("the Nessa a page opens in", () => {
  it("is current when its client has the calls by topic and it has pickers", () => {
    const nessa = { client: { records: {}, sessions: {} }, pick: async () => null }
    expect(isCurrent(nessa)).toBe(true)
  })

  it("is too old when it has no pickers", () => {
    expect(isCurrent({ client: { records: {}, sessions: {} } })).toBe(false)
  })

  it("is too old when its client is the one from before", () => {
    expect(isCurrent({ client: { records: {}, appRecords: {}, conversation: {} } })).toBe(
      false,
    )
  })
})
