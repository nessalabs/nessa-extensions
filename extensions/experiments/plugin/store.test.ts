import { describe, expect, it } from "vitest"

import { Refusal, type Host } from "./host.ts"
import { entries, root } from "./notebook.ts"
import { defaultSettings, settingsOf } from "./settings.ts"
import { experimentStore, Failed, type Store } from "./store.ts"

/** Nessa's records and chats, as `record.*` and `conversation.*` answer. */
function nessa(
  refuse: (method: string, asked: number) => string | undefined = () => undefined,
) {
  const held = new Map<string, { key: string; json: string; revision: number }>()
  const calls: { method: string; params: Record<string, unknown> }[] = []
  const asked = new Map<string, string>()
  let revision = 0
  let deletions = 0
  const host: Host = {
    project: () => "ch_aaaaaaaaaa",
    onProject: () => () => undefined,
    openChat: async (conversationId) => {
      calls.push({ method: "open", params: { conversationId } })
      const refused = refuse("open", 1)
      if (refused !== undefined) throw new Refusal(refused)
      return {}
    },
    call: async (method, given) => {
      const params = given as Record<string, unknown>
      calls.push({ method, params })
      if (method === "conversation.create" || method === "conversation.send") {
        const id = String(params.requestId)
        const said = JSON.stringify(params)
        if ((asked.get(id) ?? said) !== said) throw new Refusal("submission_conflict")
        asked.set(id, said)
      }
      const refused = refuse(
        method,
        calls.filter((each) => each.method === method).length,
      )
      if (refused !== undefined) throw new Refusal(refused)
      const key = String(params.key)
      if (method === "record.write") {
        if (
          params.ifRevision !== undefined &&
          params.ifRevision !== (held.get(key)?.revision ?? 0)
        )
          throw new Refusal("app_record_conflict")
        revision += 1
        held.set(key, { key, json: String(params.json), revision })
        return { revision }
      }
      if (method === "record.read") return { record: held.get(key) }
      if (method === "record.delete") {
        if (held.delete(key)) deletions += 1
        return { deleted: true }
      }
      if (method !== "record.list") return {}
      const after = params.after as { revision: number; deletions: number } | undefined
      const restarted = after !== undefined && after.deletions !== deletions
      const from = after === undefined || restarted ? 0 : after.revision
      return {
        records: [...held.values()]
          .filter((record) => record.revision > from)
          .sort((one, other) => one.revision - other.revision),
        cursor: { revision, deletions },
        more: false,
        restarted,
      }
    },
  }
  return { host, calls, held }
}

function opened(host: Host) {
  const later: { ms: number; run: () => void }[] = []
  let ids = 0
  const store = experimentStore(host, {
    now: () => 1_000_000,
    after: (ms, run) => {
      const one = { ms, run }
      later.push(one)
      return () => void later.splice(later.indexOf(one), 1)
    },
    newId: () => `${String((ids += 1)).padStart(8, "0")}-id`,
  })
  return { store, later }
}

const quiet = () => new Promise((resolve) => setTimeout(resolve, 0))
const listed = (store: Store) => entries(store.shown().records ?? new Map())
const made = { title: "T", goal: "G", runs: 3 }

describe("the plugin's store", () => {
  it("creates the experiment, its chat and its first message, and shows it", async () => {
    const { host, calls } = nessa()
    const { store } = opened(host)
    store.watch()
    const created = await store.create(made, defaultSettings)
    await quiet()
    expect(created.trouble).toBeUndefined()
    expect(
      calls.map((each) => each.method).filter((each) => each !== "record.list"),
    ).toEqual([
      "record.write",
      "conversation.create",
      "record.read",
      "conversation.send",
      "record.write",
    ])
    expect(
      calls.find((each) => each.method === "conversation.create")?.params,
    ).toMatchObject({
      channelId: "ch_aaaaaaaaaa",
      approvalMode: "auto",
    })
    expect(listed(store)[0]?.about.started).toBe(true)
  })

  it("keeps an experiment that could not start, and starts it with the same message", async () => {
    const { host, calls } = nessa((method, asked) =>
      method === "conversation.send" && asked === 1 ? "agent_not_configured" : undefined,
    )
    const { store } = opened(host)
    store.watch()
    const created = await store.create(made, defaultSettings)
    await quiet()
    expect(created.trouble).toContain("isn't set up")
    const [entry] = listed(store)
    if (entry === undefined) throw new Error("the experiment is not listed")
    expect(entry.about.started).toBe(false)
    await store.start(entry, defaultSettings)
    await quiet()
    expect(listed(store)[0]?.about.started).toBe(true)
    const sent = calls.filter((each) => each.method === "conversation.send")
    expect(sent[0]?.params).toEqual(sent[1]?.params)
  })

  it("starts with the agent chosen since, and takes a first message that had arrived", async () => {
    const { host, calls } = nessa((method, asked) => {
      if (method === "conversation.create" && asked === 1) return "agent_not_configured"
      return method === "conversation.send" ? "submission_conflict" : undefined
    })
    const { store } = opened(host)
    store.watch()
    await store.create(made, { ...defaultSettings, agent: "kiro" })
    await quiet()
    const [entry] = listed(store)
    if (entry === undefined) throw new Error("the experiment is not listed")
    await store.start(entry, { ...defaultSettings, agent: "codex" })
    await quiet()
    expect(listed(store)[0]?.about.started).toBe(true)
    expect(
      calls
        .filter((each) => each.method === "conversation.create")
        .map((each) => each.params.agent),
    ).toEqual(["kiro", "codex"])
  })

  it("refuses what is too long before anything is made", async () => {
    const { host, calls } = nessa()
    const { store } = opened(host)
    await expect(
      store.create({ ...made, goal: "é".repeat(4_000) }, defaultSettings),
    ).rejects.toBeInstanceOf(Failed)
    expect(calls).toEqual([])
  })

  it("keeps what it shows when a read fails, and tries later and later", async () => {
    let down = false
    const { host } = nessa((method) =>
      down && method === "record.list" ? "too_many_requests" : undefined,
    )
    const { store, later } = opened(host)
    store.watch()
    await store.create(made, defaultSettings)
    await quiet()
    down = true
    const waits: number[] = []
    for (let turn = 0; turn < 6; turn += 1) {
      later.at(-1)?.run()
      await quiet()
      waits.push(later.at(-1)?.ms ?? 0)
    }
    expect(waits).toEqual([3_000, 6_000, 12_000, 24_000, 30_000, 30_000])
    expect(listed(store)).toHaveLength(1)
    expect(store.shown().trouble).toContain("busy")
    down = false
    later.at(-1)?.run()
    await quiet()
    expect(store.shown().trouble).toBeUndefined()
    expect(later.at(-1)?.ms).toBe(1_500)
  })

  it("asks for nothing once nobody watches", async () => {
    const { host, calls } = nessa()
    const { store, later } = opened(host)
    const end = store.watch()
    await quiet()
    end()
    end()
    expect(later).toEqual([])
    const asked = calls.length
    await quiet()
    expect(calls).toHaveLength(asked)
  })

  it("asks for the experiment's own chat, and says when Nessa doesn't have it", async () => {
    let gone = false
    const { host, calls } = nessa((method) =>
      gone && method === "open" ? "not_found" : undefined,
    )
    const { store } = opened(host)
    store.watch()
    await store.create(made, defaultSettings)
    await quiet()
    const [entry] = listed(store)
    if (entry === undefined) throw new Error("nothing was made")
    await store.openChat(entry)
    expect(calls.at(-1)).toEqual({
      method: "open",
      params: { conversationId: entry.about.chat },
    })
    gone = true
    await expect(store.openChat(entry)).rejects.toThrow(/doesn't list this chat/)
  })

  it("leaves an experiment deleted that was deleted while it started", async () => {
    const { host, held } = nessa((method) => {
      if (method === "conversation.send") held.clear()
      return undefined
    })
    const { store } = opened(host)
    store.watch()
    expect((await store.create(made, defaultSettings)).trouble).toBeUndefined()
    expect([...held.keys()]).toEqual([])
  })

  it("tells no agent of an experiment that was deleted before its chat was made", async () => {
    const { host, calls, held } = nessa((method) => {
      if (method === "conversation.create") held.clear()
      return undefined
    })
    const { store } = opened(host)
    store.watch()
    expect((await store.create(made, defaultSettings)).trouble).toContain("deleted")
    expect(calls.some((each) => each.method === "conversation.send")).toBe(false)
  })

  it("uses saved settings at once, and refuses a save over someone else's", async () => {
    let down = false
    const { host } = nessa((method) =>
      down && method === "record.list" ? "too_many_requests" : undefined,
    )
    const { store } = opened(host)
    store.watch()
    await quiet()
    down = true
    const saved = await store.save({ runs: 5, instructions: "new" }, 0)
    expect(settingsOf(store.shown().records ?? new Map()).instructions).toBe("new")
    await expect(store.save(defaultSettings, 0)).rejects.toMatchObject({
      code: "app_record_conflict",
    })
    await store.save(defaultSettings, saved)
  })

  it("deletes what an agent writes after its experiment is gone", async () => {
    // The first try to clean up is refused; the read after it tries again.
    const { host, held } = nessa((method, asked) =>
      method === "record.delete" && asked === 2 ? "too_many_requests" : undefined,
    )
    const { store, later } = opened(host)
    store.watch()
    const { id } = await store.create(made, defaultSettings)
    await quiet()
    const [entry] = listed(store)
    if (entry === undefined) throw new Error("the experiment is not listed")
    await store.remove(entry)
    await host.call("record.write", { key: `${root}${id}/runs/1`, json: "{}" })
    for (let turn = 0; turn < 4; turn += 1) {
      await quiet()
      later.at(-1)?.run()
    }
    await quiet()
    expect([...held.keys()]).toEqual([])
  })

  it("can delete again after a delete that stopped part way", async () => {
    const { host, held } = nessa((method, asked) =>
      method === "record.delete" && asked === 2 ? "unavailable" : undefined,
    )
    const { store } = opened(host)
    store.watch()
    const { id } = await store.create(made, defaultSettings)
    await host.call("record.write", { key: `${root}${id}/notes/1`, json: "{}" })
    await store.save(defaultSettings, 0)
    await quiet()
    const [entry] = listed(store)
    if (entry === undefined) throw new Error("the experiment is not listed")
    await expect(store.remove(entry)).rejects.toBeInstanceOf(Failed)
    expect(held.has(`${root}${id}/about`)).toBe(true)
    await store.remove(entry)
    await quiet()
    expect(listed(store)).toEqual([])
    expect([...held.keys()]).toEqual(["settings"])
  })
})
