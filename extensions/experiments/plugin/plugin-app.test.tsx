// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import { connect } from "./host.ts"
import { examples } from "./brief.ts"
import { followTheme } from "./theme.ts"
import { root, type About } from "./notebook.ts"
import { PluginApp } from "./plugin-app.tsx"
import { Failed, type Shown, type Store } from "./store.ts"

afterEach(cleanup)

const now = Date.parse("2026-01-05T11:30:00Z")
const about: About = {
  title: "Raise the pass rate",
  goal: "More cases pass.",
  createdAt: Date.parse("2026-01-05T09:00:00Z"),
  chat: "chat-1",
  requests: { send: "r2", execution: "r3" },
  started: true,
  clock: { spent: 0, since: Date.parse("2026-01-05T09:30:00Z") },
}
const plan = { ...examples.plan, baseline: examples.baseline }
const worse = { ...examples.run, outcome: "rejected", score: 60, summary: "Longer rules" }

function storeOf(parts: Readonly<Record<string, unknown>>, trouble?: string) {
  const shown: Shown = {
    records: new Map(
      Object.entries(parts).map(([part, value], index) => {
        const key = `${root}x1/${part}`
        return [key, { key, value, revision: index + 1 }]
      }),
    ),
    chats: new Map([["chat-1", { running: true, waiting: false }]]),
    trouble,
  }
  const nothing = async () => undefined
  return {
    shown: () => shown,
    subscribe: () => () => undefined,
    watch: () => () => undefined,
    create: vi.fn<Store["create"]>(async () => ({ id: "x1", trouble: undefined })),
    start: vi.fn<Store["start"]>(nothing),
    choose: vi.fn<Store["choose"]>(nothing),
    back: vi.fn<Store["back"]>(nothing),
    plan: vi.fn<Store["plan"]>(nothing),
    answer: vi.fn<Store["answer"]>(nothing),
    changePlan: vi.fn<Store["changePlan"]>(nothing),
    approve: vi.fn<Store["approve"]>(nothing),
    tell: vi.fn<Store["tell"]>(nothing),
    suggest: vi.fn<Store["suggest"]>(nothing),
    repair: vi.fn<Store["repair"]>(nothing),
    limit: vi.fn<Store["limit"]>(nothing),
    pause: vi.fn<Store["pause"]>(nothing),
    end: vi.fn<Store["end"]>(nothing),
    resume: vi.fn<Store["resume"]>(nothing),
    openChat: vi.fn<Store["openChat"]>(nothing),
    remove: vi.fn<Store["remove"]>(nothing),
    save: vi.fn<Store["save"]>(async () => 1),
  } satisfies Store
}
const clock = { now: () => now, after: () => () => undefined }
const show = (store: Store) => render(<PluginApp store={store} clock={clock} />)
const press = (name: string | RegExp) =>
  fireEvent.click(screen.getByRole("button", { name }))
const open = () => press(/Raise the pass rate/)
const pressed = async (name: string | RegExp) => {
  press(name)
  await act(async () => undefined)
}

describe("the Experiments plugin", () => {
  it("opens an experiment, a run in it, and goes back the way it came", () => {
    show(storeOf({ about, plan, "runs/1": examples.run }))
    open()
    fireEvent.click(screen.getByRole("tab", { name: /Runs/ }))
    expect(screen.getByRole("table")).toBeTruthy()
    press("Show run 1")
    press("Open run 1")
    expect(screen.getByRole("heading", { name: examples.run.summary })).toBeTruthy()
    press(about.title)
    expect(screen.getByRole("tab", { name: /Runs/ }).getAttribute("aria-selected")).toBe(
      "true",
    )
    press("Experiments")
    expect(screen.getByRole("heading", { name: "Experiments" })).toBeTruthy()
  })

  it("compares the runs a person picks", () => {
    show(storeOf({ about, plan, "runs/1": examples.run, "runs/2": worse }))
    open()
    fireEvent.click(screen.getByRole("tab", { name: /Runs/ }))
    fireEvent.click(screen.getByRole("checkbox", { name: "Compare run 1" }))
    expect(screen.queryByRole("button", { name: "Compare" })).toBeNull()
    fireEvent.click(screen.getByRole("checkbox", { name: "Compare run 2" }))
    press("Compare")
    expect(screen.getByRole("heading", { name: "Run 1 and Run 2" })).toBeTruthy()
    expect(screen.getByText(/Run 1 is better than run 2/)).toBeTruthy()
  })

  it("makes one from a goal", async () => {
    const store = storeOf({ about: { ...about, step: "team" } })
    show(store)
    press("New experiment")
    const goal = screen.getByRole("textbox", { name: /goal|find out|better/i })
    fireEvent.change(goal, { target: { value: " Searches answer faster " } })
    await pressed("Continue")
    expect(store.create.mock.calls[0]?.[0].goal).toBe("Searches answer faster")
    expect(screen.getByRole("heading", { name: "Who works on it?" })).toBeTruthy()
  })

  it("stays where a person went while an experiment was being made", async () => {
    const store = storeOf({ about })
    let finish: (() => void) | undefined
    store.create.mockImplementation(
      () =>
        new Promise((resolve) => {
          finish = () => resolve({ id: "x1", trouble: undefined })
        }),
    )
    show(store)
    press("New experiment")
    fireEvent.change(screen.getByRole("textbox", { name: /goal|find out|better/i }), {
      target: { value: "B" },
    })
    press("Continue")
    press("Experiments")
    await act(async () => finish?.())
    expect(screen.getByRole("heading", { name: "Experiments" })).toBeTruthy()
  })

  it("asks what the agents ask one at a time, and answers together", async () => {
    const store = storeOf({
      about: { ...about, step: "team" },
      "questions/1": examples.question,
      "questions/2": { text: "Which phone?" },
    })
    show(store)
    open()
    fireEvent.click(screen.getByRole("radio", { name: "Both" }))
    await pressed("Answer")
    expect(store.answer).not.toHaveBeenCalled()
    fireEvent.change(screen.getByLabelText("Your own answer"), {
      target: { value: "An old one" },
    })
    await pressed("Answer")
    expect(store.answer.mock.calls[0]?.[1].map((each) => each.text)).toEqual([
      "Both",
      "An old one",
    ])
  })

  it("starts nothing before the plan is approved", async () => {
    const store = storeOf({
      about: { ...about, step: "plan", limits: { runs: 5 } },
      plan: examples.plan,
      document: examples.document,
    })
    show(store)
    open()
    expect(screen.getByText("Nothing runs until you approve.")).toBeTruthy()
    await pressed("Approve and start")
    expect(store.approve).toHaveBeenCalledTimes(1)
  })

  it("asks before it stops, and before it deletes", async () => {
    const store = storeOf({ about, plan })
    show(store)
    open()
    press("Stop")
    expect(store.end).not.toHaveBeenCalled()
    await pressed("Stop it")
    expect(store.end).toHaveBeenCalledTimes(1)
    press("Delete experiment")
    expect(store.remove).not.toHaveBeenCalled()
    await pressed("Delete")
    expect(store.remove).toHaveBeenCalledTimes(1)
    expect(screen.getByRole("heading", { name: "Experiments" })).toBeTruthy()
  })

  it("opens its chat, and says why it could not", async () => {
    const store = storeOf({ about, plan })
    store.openChat.mockRejectedValueOnce(new Failed("It is gone."))
    show(store)
    open()
    await pressed("Chat")
    expect(screen.getByText("It is gone.")).toBeTruthy()
    await pressed("Chat")
    expect(screen.queryByText("It is gone.")).toBeNull()
    expect(store.openChat.mock.lastCall).toEqual(["chat-1"])
  })

  it("offers only to delete what can no longer be read", () => {
    show(storeOf({ about: { damaged: true } }))
    press(/Can't be shown/)
    expect(screen.getByRole("button", { name: "Delete experiment" })).toBeTruthy()
    expect(screen.queryByRole("button", { name: "Chat" })).toBeNull()
  })

  it("asks the lead to fix what can't be shown", async () => {
    const store = storeOf({ about, plan, "runs/2": { outcome: "won" } })
    show(store)
    open()
    await pressed("Ask the lead to fix them")
    expect(store.repair).toHaveBeenCalledTimes(1)
    expect(screen.getByText("The lead was asked to write them again.")).toBeTruthy()
  })

  it("says when what is shown may be old", () => {
    show(storeOf({}, "Nessa is busy. Try again."))
    expect(screen.getByRole("status").textContent).toContain("may be out of date")
  })
})

describe("the bridge to Nessa", () => {
  const message = (data: unknown, source: unknown) =>
    window.dispatchEvent(
      Object.assign(new Event("message"), { data, source }) as unknown as Event,
    )

  it("answers its own calls, and hears only the window that holds it", async () => {
    const posted: unknown[] = []
    const parent = {
      postMessage: (data: unknown) => posted.push(data),
    } as unknown as Window
    const host = connect(window, parent)
    expect(posted).toEqual([{ jsonrpc: "2.0", method: "nessa/ready" }])
    const context = {
      jsonrpc: "2.0",
      method: "nessa/app-context",
      params: { projectId: "ch_a" },
    }
    message(context, window)
    expect(host.project()).toBeUndefined()
    message(context, parent)
    expect(host.project()).toBe("ch_a")
    const read = host.call("record.list", {})
    const refused = host.call("record.write", {})
    message({ jsonrpc: "2.0", id: 1, result: { ok: true } }, parent)
    message({ jsonrpc: "2.0", id: 2, error: { message: "forbidden" } }, parent)
    await expect(read).resolves.toEqual({ ok: true })
    await expect(refused).rejects.toMatchObject({ code: "forbidden" })
    void host.openChat("chat-1")
    expect(posted.at(-1)).toEqual({
      jsonrpc: "2.0",
      id: 3,
      method: "nessa/open",
      params: { kind: "chat", conversationId: "chat-1" },
    })
  })
})

describe("Nessa's theme", () => {
  it("is followed from the window that holds the page, and from nowhere else", () => {
    const parent = {} as Window
    followTheme(window, parent)
    const say = (theme: string, source: unknown) =>
      window.dispatchEvent(
        Object.assign(new Event("message"), {
          data: {
            jsonrpc: "2.0",
            method: "nessa/host-context",
            params: { theme, tokens: { "--background": "black", "--other": "red" } },
          },
          source,
        }),
      )
    say("dark", window)
    expect(document.body.dataset.nessaMode).not.toBe("dark")
    say("dark", parent)
    expect(document.body.dataset.nessaMode).toBe("dark")
    expect(document.body.style.getPropertyValue("--background")).toBe("black")
    expect(document.body.style.getPropertyValue("--other")).toBe("")
  })
})
