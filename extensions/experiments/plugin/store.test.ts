import { describe, expect, it } from "vitest"

import { computeOf, type Compute, type Nessa } from "./host.ts"
import { examples } from "./brief.ts"
import { entries, root, type Limits } from "./notebook.ts"
import { defaultSettings, settingsOf } from "./settings.ts"
import { experimentStore, Failed, type Store } from "./store.ts"

class Refusal extends Error {
  constructor(readonly code: string) {
    super(code)
  }
}

/** Nessa's records and chats, as `record.*` and `conversation.*` answer. */
function nessa(
  refuse: (method: string, asked: number) => string | undefined = () => undefined,
) {
  const held = new Map<string, { key: string; json: string; revision: number }>()
  const calls: { method: string; params: Record<string, unknown> }[] = []
  const asked = new Map<string, string>()
  const spent = new Set<string>()
  const arrived: string[] = []
  let revision = 0
  let deletions = 0
  const answer = async (method: string, given: object = {}): Promise<unknown> => {
    const params = given as Record<string, unknown>
    calls.push({ method, params })
    if (method === "conversation.create" || method === "conversation.send") {
      const id = String(params.requestId)
      const said = JSON.stringify(params)
      if ((asked.get(id) ?? said) !== said) throw new Refusal("submission_conflict")
      asked.set(id, said)
    }
    // As Nessa does: a send that failed once is never sent again under its ids.
    if (method === "conversation.send" && spent.has(String(params.requestId)))
      throw new Refusal("submission_unresolved")
    const refused = refuse(method, calls.filter((each) => each.method === method).length)
    if (refused !== undefined) {
      if (method === "conversation.send") spent.add(String(params.requestId))
      throw new Refusal(refused)
    }
    if (method === "conversation.send") arrived.push(String(params.text))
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
  }
  const machines = new Set<string>()
  /** Refusals after which nothing was started. */
  const sure = new Set(["compute_no_room", "forbidden"])
  const compute: Compute = {
    listComputeAccounts: async () => {
      await answer("compute.accounts")
      return {
        accounts: [
          { cloud: "boat", connected: true, endsMachinesItself: true },
          { cloud: "modal", connected: false, endsMachinesItself: true },
        ],
      }
    },
    listComputePrices: async () => {
      await answer("compute.prices")
      return {
        checkedOn: "2026-12-23",
        prices: [
          { cloud: "boat", shape: "default", gpus: 0, cpus: 4, microsPerHour: 40_000 },
        ],
      }
    },
    listComputeOffers: (params) => answer("compute.offers", params),
    getComputeGroup: async (params) => {
      await answer("compute.group", params)
      if (!machines.has(params.group)) throw new Refusal("compute_not_found")
      return { ready: true, machines: [{ state: "running" }] }
    },
    listComputeGroups: async (params) => {
      await answer("compute.groups", params)
      return {
        groups: params.cloud === "boat" ? [...machines].map((group) => ({ group })) : [],
      }
    },
    startComputeGroup: async (params) => {
      machines.add(params.group)
      try {
        await answer("compute.start", params)
      } catch (cause) {
        if (cause instanceof Refusal && sure.has(cause.code))
          machines.delete(params.group)
        throw cause
      }
      return { ready: false, machines: [{ state: "starting" }] }
    },
    stopComputeGroup: async (params) => {
      await answer("compute.stop", params)
      return { stopped: machines.delete(params.group) ? 1 : 0 }
    },
  }
  const host: Nessa = {
    theme: "light",
    onContext: (hear) => {
      hear({ projectId: "ch_aaaaaaaaaa" })
      return () => undefined
    },
    refusal: (cause) => (cause instanceof Refusal ? cause.code : undefined),
    open: ({ conversationId }) => answer("open", { conversationId }),
    client: {
      machines: compute,
      records: {
        list: (params) => answer("record.list", params),
        get: (params) =>
          answer("record.read", params) as Promise<{ readonly record?: unknown }>,
        set: (params) =>
          answer("record.write", params) as Promise<{ readonly revision: number }>,
        delete: (params) => answer("record.delete", params),
      },
      sessions: {
        list: () => answer("conversation.list"),
        get: (params) => answer("conversation.read", params),
        create: (params) => answer("conversation.create", params),
        send: (params, options) => answer("conversation.send", { ...params, ...options }),
        stopTurn: (params) => answer("conversation.stop", params),
      },
    },
  }
  return { host, calls, held, arrived, machines }
}

function opened(host: Nessa, clock = { now: 1_000_000 }) {
  const later: { ms: number; run: () => void }[] = []
  let ids = 0
  const store = experimentStore(host, {
    now: () => clock.now,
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
const made = { goal: "G" }

describe("the plugin's store", () => {
  it("creates the experiment, its chat and its first message, and shows it", async () => {
    const { host, calls } = nessa()
    const { store } = opened(host)
    store.watch()
    const created = await store.create(made, defaultSettings)
    await quiet()
    expect(created.trouble).toBeUndefined()
    expect(
      calls.map((each) => each.method).filter((each) => !each.endsWith(".list")),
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

  it("starts again with the agent it was made for, and takes a first message that had arrived", async () => {
    const { host, calls } = nessa((method, asked) => {
      if (method === "conversation.create" && asked === 1) return "agent_not_configured"
      return method === "conversation.send" ? "submission_conflict" : undefined
    })
    const { store } = opened(host)
    store.watch()
    await store.create({ ...made, agent: "kiro" }, defaultSettings)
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
    ).toEqual(["kiro", "kiro"])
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
    await store.openChat(entry.about.chat)
    expect(calls.at(-1)).toEqual({
      method: "open",
      params: { conversationId: entry.about.chat },
    })
    gone = true
    await expect(store.openChat(entry.about.chat)).rejects.toThrow(
      /doesn't list this chat/,
    )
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
    await host.client.records.set({ key: `${root}${id}/runs/1`, json: "{}" })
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
    await host.client.records.set({ key: `${root}${id}/notes/1`, json: "{}" })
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

/** An approved experiment with a chat of its own for one helper. */
async function underway(
  limits: Limits,
  chats: () => readonly {
    readonly conversationId: string
    readonly running: boolean
    readonly createdAtMs?: number
  }[],
) {
  const clock = { now: 1_000_000 }
  const refused = new Map<string, string | (() => string | undefined)>()
  const fake = nessa((method) => {
    const code = refused.get(method)
    return typeof code === "function" ? code() : code
  })
  const { sessions } = fake.host.client
  const host: Nessa = {
    ...fake.host,
    client: {
      ...fake.host.client,
      sessions: {
        ...sessions,
        list: async () => {
          await sessions.list()
          return { conversations: chats() }
        },
        get: async (chat) => {
          await sessions.get(chat)
          return {
            messages: [
              { executionId: "done", status: "completed" },
              { executionId: "now", status: "running" },
              { executionId: "next", status: "queued" },
            ],
          }
        },
      },
    },
  }
  const { store, later } = opened(host, clock)
  store.watch()
  const { id } = await store.create(made, defaultSettings)
  await quiet()
  const now = () => {
    const [entry] = listed(store)
    if (entry === undefined) throw new Error("the experiment is not listed")
    return entry
  }
  const say = (key: string, value: unknown) =>
    host.client.records.set({
      key: `${root}${id}/${key}`,
      json: JSON.stringify(value),
    })
  /** Lets `minutes` pass, and the page read again. */
  const pass = async (minutes: number) => {
    clock.now += minutes * 60_000
    later.at(-1)?.run()
    await quiet()
    await quiet()
  }
  const sent = () => fake.calls.filter((each) => each.method === "conversation.send")
  const stopped = () =>
    fake.calls
      .filter((each) => each.method === "conversation.stop")
      .map(
        (each) =>
          `${String(each.params.conversationId)} ${String(each.params.executionId)}`,
      )
  await store.choose(now(), [{ name: "Wren" }])
  await store.plan(now(), limits)
  await say("plan", { ...examples.plan, baseline: examples.baseline })
  await say("document", examples.document)
  await pass(1)
  const refuse = (
    method: string,
    code: string | (() => string | undefined) | undefined,
  ) => void (code === undefined ? refused.delete(method) : refused.set(method, code))
  const { arrived, machines, calls } = fake
  return {
    store,
    now,
    say,
    pass,
    sent,
    stopped,
    refuse,
    arrived,
    machines,
    calls,
    later,
    clock,
    host: fake.host,
  }
}

describe("an experiment from its goal to its end", () => {
  it("goes step by step, and tells the lead at each", async () => {
    const { store, now, sent } = await underway({ runs: 3 }, () => [])
    expect(now().about).toMatchObject({ step: "plan", limits: { runs: 3 } })
    expect(sent().at(-1)?.params.text).toContain("Write the plan now")
    await store.approve(now())
    expect(sent().at(-1)?.params.text).toContain("approved the plan")
    expect(now().about.step).toBeUndefined()
    expect(now().about.clock).toEqual({ spent: 0, since: 1_060_000 })
  })

  it("shows the lead at work as soon as it was told, before Nessa lists it so", async () => {
    let running = false
    const { store, now, pass } = await underway({ runs: 3 }, () => [
      { conversationId: "00000002-id", running },
    ])
    await pass(1)
    expect(store.shown().chats?.get(now().about.chat)?.running).toBe(false)
    await store.approve(now())
    expect(store.shown().chats?.get(now().about.chat)?.running).toBe(true)
    running = true
    await pass(1)
    expect(store.shown().chats?.get(now().about.chat)?.running).toBe(true)
  })

  it("takes a step once, however often it is asked for", async () => {
    const { store, now, sent } = await underway({ runs: 3 }, () => [])
    const before = now()
    await store.approve(before)
    const told = sent().length
    await expect(store.approve(before)).rejects.toBeInstanceOf(Failed)
    expect(sent()).toHaveLength(told)
  })

  it("keeps a step whose message could not be sent, and sends it once later", async () => {
    const { store, now, arrived, pass, refuse } = await underway({ minutes: 3 }, () => [])
    refuse("conversation.send", "unavailable")
    await store.approve(now())
    expect(now().about.step).toBeUndefined()
    expect(store.shown().stuck.get(now().id)).toContain("have not been told")
    await pass(10)
    expect(now().about.ended).toBeUndefined()
    refuse("conversation.send", undefined)
    await pass(1)
    expect(now().about.owed).toBeUndefined()
    expect(store.shown().stuck.size).toBe(0)
    await pass(1)
    expect(arrived.filter((each) => each.includes("approved the plan"))).toHaveLength(1)
    // The time starts when the agents hear of it.
    expect(now().about.clock).toEqual({ spent: 0, since: 1_720_000 })
  })

  it("sends nothing when a step can't be saved", async () => {
    const { store, now, sent, refuse } = await underway({}, () => [])
    const told = sent().length
    refuse("record.write", "unavailable")
    await expect(store.approve(now())).rejects.toBeInstanceOf(Failed)
    expect(sent()).toHaveLength(told)
    refuse("record.write", undefined)
    await store.approve(now())
    await store.pause(now())
    refuse("record.write", "unavailable")
    await expect(store.resume(now(), false)).rejects.toBeInstanceOf(Failed)
    expect(sent()).toHaveLength(told + 1)
  })

  it("owes nothing to a chat that was deleted, so the next message goes out", async () => {
    const { store, now, refuse } = await underway({}, () => [])
    refuse("conversation.send", "conversation_not_found")
    await expect(store.tell(now(), "helper", "Hello")).rejects.toThrow(/deleted/)
    refuse("conversation.send", undefined)
    expect(now().about.owed).toBeUndefined()
    await store.approve(now())
  })

  it("stops again what a message woke after another window paused it", async () => {
    const { store, now, pass, stopped, refuse, say } = await underway({}, () => [])
    await store.approve(now())
    refuse("conversation.send", () => {
      const { owed: _owed, ...about } = now().about
      void say("about", { ...about, clock: { spent: 0 } })
      return undefined
    })
    await store.suggest(now(), "Try less")
    await pass(1)
    expect(now().about.clock?.since).toBeUndefined()
    expect(stopped().length).toBeGreaterThan(0)
  })

  it("goes on once, as under way, when that was asked, stopped and asked again", async () => {
    const { store, now, arrived, refuse } = await underway({}, () => [])
    await store.approve(now())
    await store.end(now(), "Enough")
    refuse("conversation.send", "unavailable")
    await store.resume(now(), false)
    await store.end(now(), "Enough")
    refuse("conversation.send", undefined)
    await store.resume(now(), false)
    expect(now().about.ended).toBeUndefined()
    expect(arrived.filter((each) => each.startsWith("Go on"))).toHaveLength(1)
  })

  it("keeps an answer once it is heard, also when that failed at first", async () => {
    const { store, now, say, pass, refuse, arrived } = await underway({}, () => [])
    await say("questions/1", examples.question)
    await pass(1)
    let writes = 0
    refuse("record.write", () => ((writes += 1) === 2 ? "unavailable" : undefined))
    await store.answer(
      now(),
      now().questions.map((question) => ({ question, text: "Both" })),
    )
    expect(now().answers.size).toBe(0)
    refuse("record.write", undefined)
    await pass(1)
    expect([...now().answers]).toEqual([[1, "Both"]])
    expect(arrived.filter((each) => each.startsWith("You asked"))).toHaveLength(2)
    expect(now().about.owed).toBeUndefined()
  })

  it("is over when the chat it should go on in was deleted", async () => {
    const { store, now, refuse } = await underway({}, () => [])
    refuse("conversation.send", "conversation_deleted")
    await expect(store.approve(now())).rejects.toThrow(/deleted/)
    expect(now().about.ended?.why).toContain("deleted")
  })

  it("tells the lead of new limits while it works, and only then", async () => {
    const { store, now, sent } = await underway({ runs: 3 }, () => [])
    await store.approve(now())
    await store.limit(now(), { runs: 9 })
    expect(sent().at(-1)?.params.text).toContain("9 runs are done")
    await store.pause(now())
    const told = sent().length
    await store.limit(now(), { runs: 12 })
    expect(sent()).toHaveLength(told)
    expect(now().about.limits).toEqual({ runs: 12 })
  })

  it("asks a question that was written anew again", async () => {
    const { store, now, say, pass } = await underway({}, () => [])
    await say("questions/1", examples.question)
    await pass(1)
    await store.answer(
      now(),
      now().questions.map((question) => ({ question, text: "Both" })),
    )
    expect(now().answers.size).toBe(1)
    await say("questions/1", { text: "Both of which?" })
    await pass(1)
    expect(now().answers.size).toBe(0)
  })

  it("answers together, in the chat that asked", async () => {
    const { store, now, say, pass, sent } = await underway({}, () => [])
    await say("questions/1", examples.question)
    await say("questions/2", { text: "Which phone?" })
    await pass(1)
    await store.answer(
      now(),
      now().questions.map((question) => ({ question, text: "Both" })),
    )
    const last = sent().at(-1)?.params
    expect(last?.conversationId).toBe(now().about.chat)
    expect(last?.text).toContain("Which phone?")
    expect([...now().answers]).toEqual([
      [1, "Both"],
      [2, "Both"],
    ])
  })

  it("stops everyone when a limit is used up, and says which", async () => {
    const { store, now, say, pass, stopped } = await underway({ runs: 1 }, () => [])
    await store.approve(now())
    await say("agents/wren", { ...examples.agent, chat: "helper" })
    await say("runs/1", examples.run)
    await pass(1)
    expect(now().about.ended?.why).toMatch(/1 run/)
    const lead = now().about.chat
    expect(stopped()).toEqual([
      `${lead} next`,
      `${lead} now`,
      "helper next",
      "helper now",
    ])
  })

  it("holds a limit when Nessa can't say who is at work, and says when a stop failed", async () => {
    const { store, now, say, pass, refuse } = await underway({ runs: 1 }, () => [])
    await store.approve(now())
    await say("runs/1", examples.run)
    refuse("conversation.read", "unavailable")
    await pass(1)
    expect(now().about.ended?.open).toBe(true)
    expect(store.shown().stuck.get(now().id)).toContain("should have stopped")
    refuse("conversation.read", undefined)
    // The list is asked for what is at work, and, when stopping, for strays.
    refuse("conversation.list", "unavailable")
    await pass(1)
    expect(store.shown().stuck.get(now().id)).toContain("should have stopped")
    refuse("conversation.list", undefined)
    await pass(1)
    expect(now().about.ended?.why).toMatch(/1 run/)
    expect(store.shown().stuck.size).toBe(0)
  })

  it("stops a helper that has written nothing yet", async () => {
    const { store, now, stopped } = await underway({}, () => [
      { conversationId: "silent", running: true, createdAtMs: 1_000_000 },
      { conversationId: "resting", running: false, createdAtMs: 1_000_000 },
    ])
    await store.approve(now())
    await store.pause(now())
    expect(stopped()).toContain("silent now")
    expect(stopped()).not.toContain("resting now")
  })

  it("stops the others when one chat was deleted or could not be stopped", async () => {
    const { store, now, say, pass, stopped, refuse } = await underway({}, () => [])
    await store.approve(now())
    await say("agents/wren", { ...examples.agent, chat: "helper" })
    await pass(1)
    let reads = 0
    refuse("conversation.read", () =>
      (reads += 1) === 1 ? "conversation_deleted" : undefined,
    )
    await store.pause(now())
    expect(stopped()).toEqual(["helper next", "helper now"])
    await store.resume(now(), false)
    reads = 0
    refuse("conversation.read", () => ((reads += 1) === 1 ? "unavailable" : undefined))
    await expect(store.pause(now())).rejects.toBeInstanceOf(Failed)
    expect(stopped()).toHaveLength(4)
  })

  it("waits for a helper made just before the stop", async () => {
    const clock = { now: 0 }
    const {
      store,
      now,
      stopped,
      later,
      clock: time,
    } = await underway({}, () => [
      { conversationId: "young", running: true, createdAtMs: clock.now },
    ])
    await store.approve(now())
    clock.now = time.now - 2_000
    const paused = store.pause(now())
    await quiet()
    expect(stopped()).not.toContain("young now")
    time.now += 5_000
    later.find((each) => each.ms === 5_000)?.run()
    await paused
    expect(stopped()).toContain("young now")
  })

  it("asks nobody to go on while it is being deleted", async () => {
    const { store, now, say, pass, refuse, arrived } = await underway({}, () => [])
    await store.approve(now())
    await say("runs/1", examples.run)
    await pass(1)
    const told = arrived.length
    refuse("record.delete", "unavailable")
    await expect(store.remove(now())).rejects.toBeInstanceOf(Failed)
    await pass(1)
    await pass(1)
    expect(arrived).toHaveLength(told)
    refuse("record.delete", undefined)
    await store.remove(now())
  })

  it("stops its agents when an agent wrote over it and it is deleted", async () => {
    const { store, now, say, pass, stopped } = await underway({}, () => [])
    await store.approve(now())
    const { chat } = now().about
    await say("about", { chat })
    await pass(1)
    expect(now().broken).toBe(true)
    await store.remove(now())
    expect(stopped()).toContain(`${chat} now`)
  })

  it("counts no time while it is paused", async () => {
    const { store, now, pass } = await underway({ minutes: 30 }, () => [
      { conversationId: "00000002-id", running: true },
    ])
    await store.approve(now())
    await pass(20)
    await store.pause(now())
    await pass(500)
    expect(now().about.ended).toBeUndefined()
    await store.resume(now(), false)
    await pass(5)
    expect(now().about.ended).toBeUndefined()
    await pass(6)
    expect(now().about.ended?.why).toMatch(/30 min/)
  })

  it("asks agents that came to rest to go on, once for each step of progress", async () => {
    const { store, now, say, pass, sent } = await underway({}, () => [])
    await store.approve(now())
    const asked = () =>
      sent().filter((each) => String(each.params.text).startsWith("Your turn ended"))
        .length
    await pass(1)
    await pass(1)
    await pass(1)
    expect(asked()).toBe(1)
    await say("runs/1", examples.run)
    await pass(1)
    await pass(1)
    expect(asked()).toBe(2)
    expect(now().about.ended).toBeUndefined()
  })

  it("ends when the lead says it is over, and goes on when asked", async () => {
    const { store, now, say, pass, sent } = await underway({}, () => [])
    await store.approve(now())
    await say("finish", examples.finish)
    await pass(1)
    expect(now().about.ended?.why).toBe(examples.finish.text)
    await store.resume(now(), false)
    await pass(1)
    expect(now().about.ended).toBeUndefined()
    expect(now().finish).toBeUndefined()
    expect(sent().some((each) => String(each.params.text).startsWith("Go on"))).toBe(true)
  })
})

const boat = {
  cloud: "boat",
  shape: "default",
  what: "4 CPUs",
  hours: 2,
  rate: 0.5,
} as const

describe("an experiment on a rented machine", () => {
  const rented = async (limits: Limits = {}) => {
    const all = await underway({}, () => [])
    await all.store.back(all.now(), "limits")
    await all.store.plan(all.now(), limits, boat)
    await all.say("plan", { ...examples.plan, baseline: examples.baseline })
    await all.say("document", examples.document)
    await all.pass(1)
    return all
  }
  const calledFor = (all: Awaited<ReturnType<typeof rented>>, method: string) =>
    all.calls.filter((each) => each.method === method)

  it("says what can be rented, and nothing when it may not rent", async () => {
    const all = await rented()
    const rentals = await all.store.rentals()
    expect(rentals).toMatchObject({ allowed: true, checkedOn: "2026-12-23" })
    expect(rentals.shapes).toMatchObject([{ cloud: "boat", rate: 0.04, cpus: 4 }])
    expect([...rentals.connected]).toEqual(["boat"])
    all.refuse("compute.accounts", "forbidden")
    expect((await all.store.rentals()).allowed).toBe(false)
    all.refuse("compute.accounts", "unavailable")
    await expect(all.store.rentals()).rejects.toBeInstanceOf(Failed)
  })

  it("rents only once the plan is approved, and tells the lead which machine", async () => {
    const all = await rented()
    expect(calledFor(all, "compute.start")).toHaveLength(0)
    await all.store.approve(all.now())
    const { machine, step } = all.now().about
    expect(calledFor(all, "compute.start").map((each) => each.params)).toEqual([
      {
        cloud: "boat",
        group: machine?.group,
        size: 1,
        shape: "default",
        seconds: 7_200,
      },
    ])
    expect(step).toBeUndefined()
    expect(all.sent().at(-1)?.params.text).toContain(`group "${machine?.group}"`)
    await all.pass(1)
    expect(calledFor(all, "compute.stop")).toHaveLength(0)
    expect(all.store.shown().machines.get(all.now().about.machine?.group ?? "")).toBe(
      "ready",
    )
  })

  it("gives back what may have started when renting fails, and tells nobody to start", async () => {
    const all = await rented()
    const told = all.sent().length
    all.refuse("compute.start", "compute_no_room")
    await expect(all.store.approve(all.now())).rejects.toThrow(/no machine of this kind/)
    expect(all.machines.size).toBe(0)
    expect(all.sent()).toHaveLength(told)
    expect(all.now().about.step).toBe("plan")
    all.refuse("compute.start", undefined)
    await all.store.approve(all.now())
    expect(all.now().about.machine?.number).toBe(2)
    expect(all.machines.size).toBe(1)
  })

  it("keeps trying to give a machine back that nobody uses", async () => {
    const all = await rented()
    all.refuse("compute.start", "compute_uncertain")
    all.refuse("compute.stop", "compute_unavailable")
    await expect(all.store.approve(all.now())).rejects.toBeInstanceOf(Failed)
    await all.pass(1)
    expect(all.machines.size).toBe(1)
    expect(all.store.shown().stuck.get(all.now().id)).toContain("could not be stopped")
    all.refuse("compute.stop", undefined)
    await all.pass(2)
    expect(all.machines.size).toBe(0)
    expect(all.now().about.machine?.stopped).toBeDefined()
    expect(all.store.shown().stuck.size).toBe(0)
  })

  it("leaves a machine alone that another window is still renting", async () => {
    const all = await rented()
    const { machine: _none, ...about } = all.now().about
    all.machines.add("xp-other")
    const machine = {
      cloud: "boat",
      group: "xp-other",
      what: "4 CPUs",
      number: 1,
      from: all.clock.now,
      until: all.clock.now + 7_200_000,
    }
    await all.say("about", { ...about, machine })
    await all.pass(2)
    expect(all.machines.has("xp-other")).toBe(true)
    await all.pass(50)
    expect(all.machines.has("xp-other")).toBe(false)
  })

  it("gives the machine back when it ends, and rents another to go on", async () => {
    const all = await rented()
    await all.store.approve(all.now())
    all.clock.now += 3_600_000
    await all.store.end(all.now(), "Enough")
    expect(all.machines.size).toBe(0)
    const starts = calledFor(all, "compute.start").length
    await expect(all.store.resume(all.now(), false)).rejects.toThrow(/rent another/)
    expect(calledFor(all, "compute.start")).toHaveLength(starts)
    await all.store.resume(all.now(), true)
    const { machine } = all.now().about
    expect(machine).toMatchObject({ number: 2, before: 0.5 })
    expect(all.machines).toEqual(new Set([machine?.group]))
    expect(all.sent().at(-1)?.params.text).toContain(`group "${machine?.group}"`)
  })

  it("keeps the machine through a pause, unless it is given back", async () => {
    const all = await rented()
    await all.store.approve(all.now())
    await all.store.pause(all.now())
    expect(all.machines.size).toBe(1)
    await all.store.giveBack(all.now())
    expect(all.machines.size).toBe(0)
    await all.pass(1)
    expect(all.now().about.ended).toBeUndefined()
    await all.store.resume(all.now(), true)
    expect(all.now().about.machine?.number).toBe(2)
  })

  it("ends when its machine is gone, or its time is up", async () => {
    const lost = await rented()
    await lost.store.approve(lost.now())
    lost.machines.clear()
    await lost.pass(5)
    expect(lost.now().about.ended?.why).toBe("Its machine stopped")
    const late = await rented()
    await late.store.approve(late.now())
    await late.pass(125)
    expect(late.now().about.ended?.why).toBe("The time of its machine is up")
  })

  it("is not deleted while its machine can't be stopped", async () => {
    const all = await rented()
    await all.store.approve(all.now())
    all.refuse("compute.stop", "compute_unavailable")
    await expect(all.store.remove(all.now())).rejects.toBeInstanceOf(Failed)
    expect(all.now().about.machine).toBeDefined()
    all.refuse("compute.stop", undefined)
    await all.store.remove(all.now())
    expect(all.machines.size).toBe(0)
  })

  it("asks again for a stop it never heard of, also when the time is up", async () => {
    const all = await rented()
    await all.store.approve(all.now())
    all.refuse("compute.stop", "compute_unavailable")
    await all.pass(125)
    expect(all.now().about.ended).toBeDefined()
    expect(all.now().about.machine?.stopped).toBeUndefined()
    await expect(all.store.resume(all.now(), true)).rejects.toBeInstanceOf(Failed)
    await expect(all.store.remove(all.now())).rejects.toBeInstanceOf(Failed)
    expect(all.machines.size).toBe(1)
    all.refuse("compute.stop", undefined)
    await all.pass(2)
    expect(all.machines.size).toBe(0)
    const { machine } = all.now().about
    expect(machine?.stopped).toBeGreaterThan(machine?.until ?? Infinity)
  })

  it("counts what a machine cost whose start was never answered", async () => {
    const all = await rented()
    all.refuse("compute.start", "compute_uncertain")
    all.refuse("compute.stop", "compute_unavailable")
    await expect(all.store.approve(all.now())).rejects.toBeInstanceOf(Failed)
    all.clock.now += 1_800_000
    all.refuse("compute.start", undefined)
    all.refuse("compute.stop", undefined)
    await all.pass(1)
    await all.store.approve(all.now())
    expect(all.now().about.machine?.before).toBeGreaterThan(0.2)
  })

  it("stops what it rented when another window went on or deleted it meanwhile", async () => {
    const all = await rented()
    const stale = all.now()
    await all.store.approve(stale)
    const group = all.now().about.machine?.group ?? ""
    await expect(all.store.approve(stale)).rejects.toBeInstanceOf(Failed)
    expect([...all.machines]).toEqual([group])
    expect(calledFor(all, "compute.stop")).toHaveLength(0)
  })

  it("sends no start that names a machine whose time is up", async () => {
    const all = await rented()
    all.refuse("conversation.send", "unavailable")
    await all.store.approve(all.now())
    const old = all.now().about.machine?.group ?? ""
    expect(all.now().about.owed?.begins).toBe(true)
    await all.pass(125)
    expect(all.now().about.ended).toBeDefined()
    all.refuse("conversation.send", undefined)
    const told = all.sent().length
    await all.store.resume(all.now(), true)
    const texts = all
      .sent()
      .slice(told)
      .map((each) => String(each.params.text))
    expect(texts).toHaveLength(1)
    expect(texts[0]).toContain("The person approved the plan")
    expect(texts[0]).toContain(`group "${all.now().about.machine?.group}"`)
    expect(texts[0]).not.toContain(`group "${old}"`)
  })

  it("stops its machine when an agent wrote over it and it is deleted", async () => {
    const all = await rented()
    await all.store.approve(all.now())
    all.machines.add("xp-another-1")
    await all.say("about", { title: "Mine now" })
    await all.pass(1)
    expect(all.now().broken).toBe(true)
    await all.store.remove(all.now())
    expect([...all.machines]).toEqual(["xp-another-1"])
  })

  it("keeps a start nobody heard until another machine is there to name", async () => {
    const all = await rented()
    all.refuse("conversation.send", "unavailable")
    await all.store.approve(all.now())
    await all.pass(125)
    all.refuse("conversation.send", undefined)
    all.refuse("compute.start", "compute_no_room")
    await expect(all.store.resume(all.now(), true)).rejects.toBeInstanceOf(Failed)
    expect(all.now().about.owed?.text).toContain("The person approved the plan")
    all.refuse("compute.start", undefined)
    await all.store.resume(all.now(), true)
    const text = String(all.sent().at(-1)?.params.text)
    expect(text).toContain("The person approved the plan")
    expect(text.match(/group "[^"]+"/g)).toEqual([
      `group "${all.now().about.machine?.group}"`,
    ])
  })

  it("leaves its machine to another window that works on it already", async () => {
    const all = await rented()
    await all.store.approve(all.now())
    await all.store.end(all.now(), "Enough")
    const { ended: _over, machine: _old, ...about } = all.now().about
    const compute = computeOf(all.host)
    if (compute === undefined) throw new Error("nothing to rent with")
    const { startComputeGroup: start } = compute
    let answered = () => undefined as void
    compute.startComputeGroup = async (params) => {
      await start(params)
      await new Promise<void>((resolve) => void (answered = resolve))
      throw new Refusal("compute_uncertain")
    }
    const going = all.store.resume(all.now(), true)
    await quiet()
    const machine = {
      cloud: "boat",
      what: "4 CPUs",
      group: `xp-${all.now().id}-2`,
      number: 2,
      from: all.clock.now,
      until: all.clock.now + 7_200_000,
    }
    await all.say("about", {
      ...about,
      machine,
      clock: { spent: 0, since: all.clock.now },
    })
    answered()
    await expect(going).rejects.toBeInstanceOf(Failed)
    expect([...all.machines]).toEqual([machine.group])
  })

  it("keeps one that was written over while its machines can't be listed", async () => {
    const all = await rented()
    await all.store.approve(all.now())
    await all.say("about", { title: "Mine now" })
    await all.pass(1)
    all.refuse("compute.groups", "compute_unavailable")
    await expect(all.store.remove(all.now())).rejects.toBeInstanceOf(Failed)
    all.refuse("compute.groups", "forbidden")
    await all.store.remove(all.now())
  })

  it("looks again for a machine whose start was never answered", async () => {
    const all = await rented()
    all.refuse("compute.start", () => {
      all.machines.clear()
      return "compute_left_running"
    })
    await expect(all.store.approve(all.now())).rejects.toBeInstanceOf(Failed)
    await expect(all.store.remove(all.now())).rejects.toBeInstanceOf(Failed)
    all.machines.add(all.now().about.machine?.group ?? "")
    await all.pass(1)
    expect(all.machines.size).toBe(0)
    await expect(all.store.approve(all.now())).rejects.toThrow()
    await all.pass(4)
    expect(all.now().about.machine?.stopped).toBe(all.now().about.machine?.from)
    await all.store.remove(all.now())
  })

  it("does not take a signed out account for a stop", async () => {
    const all = await rented()
    await all.store.approve(all.now())
    all.refuse("compute.stop", "compute_not_connected")
    await all.store.end(all.now(), "Enough")
    expect(all.now().about.ended?.open).toBeUndefined()
    expect(all.now().about.machine?.stopped).toBeUndefined()
    all.refuse("compute.stop", undefined)
    await all.pass(2)
    expect(all.machines.size).toBe(0)
  })

  it("gives back what was being rented when the page was loaded again", async () => {
    const all = await rented()
    const compute = computeOf(all.host)
    if (compute === undefined) throw new Error("nothing to rent with")
    const { startComputeGroup: start } = compute
    compute.startComputeGroup = async (params) => {
      await start(params)
      return new Promise(() => undefined)
    }
    void all.store.approve(all.now())
    await quiet()
    expect(all.machines.size).toBe(1)
    const again = opened(all.host, all.clock)
    again.store.watch()
    await quiet()
    const now = () => {
      const [entry] = listed(again.store)
      if (entry === undefined) throw new Error("nothing is listed")
      return entry
    }
    await again.store.back(now(), "limits")
    await again.store.plan(now(), {})
    await again.store.approve(now())
    expect(all.machines.size).toBe(0)
  })

  it("stops nothing when a limit was raised before it could say that it is over", async () => {
    const all = await rented({ minutes: 30 })
    await all.store.approve(all.now())
    const other = opened(all.host, all.clock)
    other.store.watch()
    await quiet()
    const [entry] = listed(other.store)
    if (entry === undefined) throw new Error("nothing is listed")
    const { records } = all.host.client
    const { set } = records
    let first = true
    records.set = async (params) => {
      if (first && params.json.includes('"open":true')) {
        first = false
        await other.store.limit(entry, { minutes: 90 })
      }
      return set(params)
    }
    await all.pass(31)
    await all.pass(1)
    expect(first).toBe(false)
    expect(all.now().about.ended).toBeUndefined()
    expect(all.machines.size).toBe(1)
  })

  it("keeps the money limit while nobody hears the start, and through a pause", async () => {
    const unheard = await rented({ money: 0.25 })
    unheard.refuse("conversation.send", "agent_not_configured")
    await unheard.store.approve(unheard.now())
    await unheard.pass(35)
    expect(unheard.machines.size).toBe(0)
    expect(unheard.now().about.ended?.why).toContain("is spent")
    const paused = await rented({ money: 0.25 })
    await paused.store.approve(paused.now())
    await paused.store.pause(paused.now())
    await paused.pass(20)
    expect(paused.machines.size).toBe(1)
    await paused.pass(15)
    expect(paused.machines.size).toBe(0)
    expect(paused.now().about.ended).toBeUndefined()
  })

  it("can delete one whose machine it was never let to rent", async () => {
    const all = await rented()
    for (const method of ["start", "stop", "group", "groups"])
      all.refuse(`compute.${method}`, "forbidden")
    await expect(all.store.approve(all.now())).rejects.toBeInstanceOf(Failed)
    await all.store.remove(all.now())
    expect(all.machines.size).toBe(0)
  })

  it("remembers through a new page that nobody wants a machine", async () => {
    const all = await rented()
    await all.store.approve(all.now())
    await all.store.pause(all.now())
    await all.store.giveBack(all.now())
    all.refuse("compute.start", "compute_uncertain")
    all.refuse("compute.stop", "compute_unavailable")
    await expect(all.store.resume(all.now(), true)).rejects.toBeInstanceOf(Failed)
    all.refuse("compute.stop", undefined)
    const again = opened(all.host, all.clock)
    all.clock.now += 60_000
    again.store.watch()
    await quiet()
    await quiet()
    expect(all.machines.size).toBe(0)
  })

  /** One that went on, whose page was loaded again before its machine was answered. */
  const reloaded = async (left: (all: Awaited<ReturnType<typeof rented>>) => void) => {
    const all = await rented()
    await all.store.approve(all.now())
    await all.store.end(all.now(), "Enough")
    const compute = computeOf(all.host)
    if (compute === undefined) throw new Error("nothing to rent with")
    const { startComputeGroup: start } = compute
    compute.startComputeGroup = async (params) => {
      await start(params)
      return new Promise(() => undefined)
    }
    void all.store.resume(all.now(), true)
    await quiet()
    compute.startComputeGroup = start
    left(all)
    const again = opened(all.host, all.clock)
    again.store.watch()
    await quiet()
    const now = () => {
      const [entry] = listed(again.store)
      if (entry === undefined) throw new Error("nothing is listed")
      return entry
    }
    return { all, store: again.store, now }
  }

  it("gives back what was rented for a paused one by a page that is gone", async () => {
    const all = await rented()
    await all.store.approve(all.now())
    await all.store.pause(all.now())
    await all.store.giveBack(all.now())
    const compute = computeOf(all.host)
    if (compute === undefined) throw new Error("nothing to rent with")
    const { startComputeGroup: start } = compute
    compute.startComputeGroup = async (params) => {
      await start(params)
      return new Promise(() => undefined)
    }
    void all.store.resume(all.now(), true)
    await quiet()
    const again = opened(all.host, all.clock)
    again.store.watch()
    await quiet()
    expect(all.machines.size).toBe(1)
    all.clock.now += 47 * 60_000
    again.later.at(-1)?.run()
    await quiet()
    await quiet()
    expect(all.machines.size).toBe(0)
  })

  it("goes on only with a machine that answered", async () => {
    const { all, store, now } = await reloaded(() => undefined)
    const told = all.sent().length
    await expect(store.resume(now(), false)).rejects.toThrow(/rent another/)
    await store.resume(now(), true)
    expect([...all.machines]).toEqual([`xp-${now().id}-3`])
    const texts = all
      .sent()
      .slice(told)
      .map((each) => String(each.params.text))
    expect(texts).toHaveLength(1)
    expect(texts[0]).toContain(`group "xp-${now().id}-3"`)
  })

  it("counts a machine that may have run its whole time unseen", async () => {
    const { all, store, now } = await reloaded((each) => {
      each.clock.now += 8_000_000
      each.machines.clear()
    })
    await store.giveBack(now()).catch(() => undefined)
    all.clock.now += 180_000
    await store.giveBack(now())
    const { machine } = now().about
    expect(machine?.stopped).toBe(machine?.until)
  })

  it("can be deleted without the permission once its machine's time is long up", async () => {
    const all = await rented()
    await all.store.approve(all.now())
    all.refuse("compute.stop", "forbidden")
    await expect(all.store.remove(all.now())).rejects.toBeInstanceOf(Failed)
    all.clock.now += 7_200_000 + 300_000
    await all.store.remove(all.now())
  })
})

it("rents nothing in a Nessa that lacks one of the calls for it, or all", () => {
  const { host } = nessa()
  const { machines, ...others } = host.client
  expect(computeOf(host)).toBe(machines)
  const { startComputeGroup: _start, ...some } = machines ?? {}
  expect(computeOf({ client: { ...others, machines: some } })).toBeUndefined()
  expect(computeOf({ client: others })).toBeUndefined()
})
