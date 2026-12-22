// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import { connect } from "./host.ts"
import { examples } from "./brief.ts"
import { ExperimentPage } from "./experiment-page.tsx"
import { followTheme } from "./theme.ts"
import { entries, root, type About } from "./notebook.ts"
import { PluginApp } from "./plugin-app.tsx"
import { Failed, type Shown, type Store } from "./store.ts"

afterEach(cleanup)

const about: About = {
  title: "Raise the pass rate",
  goal: "More cases pass.",
  createdAt: Date.parse("2026-01-05T09:00:00Z"),
  chat: "chat-1",
  requests: { send: "r2", execution: "r3" },
  started: true,
}

function storeOf(values: Readonly<Record<string, unknown>>, trouble?: string) {
  const shown: Shown = {
    records: new Map(
      Object.entries(values).map(([key, value], index) => [
        key,
        { key, value, revision: index + 1 },
      ]),
    ),
    trouble,
  }
  return {
    shown: () => shown,
    subscribe: () => () => undefined,
    watch: () => () => undefined,
    create: vi.fn<Store["create"]>(async () => ({ id: "x1", trouble: undefined })),
    start: vi.fn<Store["start"]>(async () => undefined),
    tell: vi.fn<Store["tell"]>(async () => undefined),
    openChat: vi.fn<Store["openChat"]>(async () => undefined),
    remove: vi.fn<Store["remove"]>(async () => undefined),
    save: vi.fn<Store["save"]>(async () => 1),
  } satisfies Store
}
const schedule = { after: () => () => undefined }
const show = (store: Store) => render(<PluginApp store={store} schedule={schedule} />)

describe("the Experiments plugin", () => {
  it("opens an experiment's full view, and Back lists them all again", () => {
    show(
      storeOf({
        [`${root}x1/about`]: about,
        [`${root}x1/plan`]: examples.plan,
        [`${root}x1/runs/1`]: examples.run,
      }),
    )
    fireEvent.click(screen.getByRole("button", { name: /Raise the pass rate/ }))
    expect(screen.getByRole("tab", { name: "Overview" })).toBeTruthy()
    fireEvent.click(screen.getByRole("tab", { name: "Runs" }))
    fireEvent.click(screen.getByRole("button", { name: /^Run 1/ }))
    expect(screen.getByRole("navigation", { name: "Opened run" })).toBeTruthy()
    fireEvent.click(screen.getByRole("button", { name: "Back to all experiments" }))
    expect(screen.getByRole("heading", { name: "Experiments" })).toBeTruthy()
  })

  it("creates on Enter in a one-line field, once it has a name and a goal", async () => {
    const store = storeOf({ [`${root}x1/about`]: about })
    show(store)
    fireEvent.click(screen.getByRole("button", { name: "New experiment" }))
    const name = screen.getByLabelText("Name")
    fireEvent.change(name, { target: { value: " Faster search " } })
    fireEvent.keyDown(name, { key: "Enter" })
    expect(store.create).not.toHaveBeenCalled()
    fireEvent.change(screen.getByLabelText(/What to improve/), {
      target: { value: "p95 falls" },
    })
    fireEvent.keyDown(name, { key: "Enter" })
    await screen.findByText(/The agent is planning/)
    expect(store.create.mock.calls[0]?.[0]).toEqual({
      title: "Faster search",
      goal: "p95 falls",
      runs: 20,
    })
  })

  it("stays where a person went while an experiment was being made", async () => {
    const store = storeOf({ [`${root}x1/about`]: about })
    let finish: (() => void) | undefined
    store.create.mockImplementation(
      () =>
        new Promise((resolve) => {
          finish = () => resolve({ id: "x1", trouble: undefined })
        }),
    )
    show(store)
    fireEvent.click(screen.getByRole("button", { name: "New experiment" }))
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "A" } })
    fireEvent.change(screen.getByLabelText(/What to improve/), { target: { value: "B" } })
    fireEvent.click(screen.getByRole("button", { name: "Start experiment" }))
    fireEvent.click(screen.getByRole("button", { name: "Back" }))
    await act(async () => finish?.())
    expect(screen.getByRole("heading", { name: "Experiments" })).toBeTruthy()
  })

  it("keeps the question about deleting open when the plan arrives", () => {
    const values = { [`${root}x1/about`]: about }
    const page = (held: Readonly<Record<string, unknown>>) => {
      const [entry] = entries(storeOf(held).shown().records ?? new Map())
      if (entry === undefined) throw new Error("no entry")
      const nothing = async () => undefined
      return (
        <ExperimentPage
          entry={entry}
          startTrouble={undefined}
          schedule={schedule}
          onStart={nothing}
          onTell={nothing}
          onOpenChat={nothing}
          onRemove={nothing}
          onBack={() => undefined}
        />
      )
    }
    const { rerender } = render(page(values))
    fireEvent.click(screen.getByRole("button", { name: "Delete experiment" }))
    rerender(page({ ...values, [`${root}x1/plan`]: examples.plan }))
    expect(screen.getByRole("tab", { name: "Overview" })).toBeTruthy()
    expect(screen.getByRole("group", { name: "Delete this experiment?" })).toBeTruthy()
  })

  it("opens the chat of a started experiment, and says why it could not", async () => {
    const store = storeOf({ [`${root}x1/about`]: about })
    store.openChat.mockRejectedValueOnce(new Failed("It is gone."))
    show(store)
    fireEvent.click(screen.getByRole("button", { name: /Raise the pass rate/ }))
    fireEvent.click(screen.getByRole("button", { name: "Open chat" }))
    await screen.findByText("It is gone.")
    fireEvent.click(screen.getByRole("button", { name: "Open chat" }))
    await waitFor(() => expect(screen.queryByText("It is gone.")).toBeNull())
    expect(store.openChat.mock.lastCall?.[0].about.chat).toBe("chat-1")
  })

  it("offers no chat before there is one", () => {
    show(storeOf({ [`${root}x1/about`]: { ...about, started: false } }))
    fireEvent.click(screen.getByRole("button", { name: /Raise the pass rate/ }))
    expect(screen.queryByRole("button", { name: "Open chat" })).toBeNull()
  })

  it("offers no chat for an experiment that can no longer be read", () => {
    show(storeOf({ [`${root}x1/about`]: { damaged: true } }))
    fireEvent.click(screen.getByRole("button", { name: /Experiment x1/ }))
    expect(screen.getByRole("button", { name: "Delete experiment" })).toBeTruthy()
    expect(screen.queryByRole("button", { name: "Open chat" })).toBeNull()
  })

  it("asks before deleting", async () => {
    const store = storeOf({ [`${root}x1/about`]: about })
    show(store)
    fireEvent.click(screen.getByRole("button", { name: /Raise the pass rate/ }))
    fireEvent.click(screen.getByRole("button", { name: "Delete experiment" }))
    expect(store.remove).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole("button", { name: "Delete" }))
    await screen.findByRole("heading", { name: "Experiments" })
    expect(store.remove).toHaveBeenCalledTimes(1)
  })

  it("stays where a person went while an experiment was being deleted", async () => {
    const store = storeOf({ [`${root}x1/about`]: about })
    let finish: (() => void) | undefined
    store.remove.mockImplementation(
      () => new Promise((resolve) => (finish = () => resolve(undefined))),
    )
    show(store)
    fireEvent.click(screen.getByRole("button", { name: /Raise the pass rate/ }))
    fireEvent.click(screen.getByRole("button", { name: "Delete experiment" }))
    fireEvent.click(screen.getByRole("button", { name: "Delete" }))
    fireEvent.click(screen.getByRole("button", { name: "Back to all experiments" }))
    fireEvent.click(screen.getByRole("button", { name: "New experiment" }))
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Kept" } })
    await act(async () => finish?.())
    expect(screen.getByLabelText<HTMLInputElement>("Name").value).toBe("Kept")
  })

  it("says Saved only for what the fields still hold", async () => {
    const store = storeOf({})
    const finish: (() => void)[] = []
    store.save.mockImplementation(
      () => new Promise((resolve) => finish.push(() => resolve(finish.length))),
    )
    show(store)
    fireEvent.click(screen.getByRole("button", { name: "Settings" }))
    const runs = screen.getByLabelText(/Most runs/)
    fireEvent.change(runs, { target: { value: "5" } })
    fireEvent.click(screen.getByRole("button", { name: "Save" }))
    fireEvent.change(runs, { target: { value: "6" } })
    await act(async () => finish[0]?.())
    expect(screen.queryByText("Saved")).toBeNull()
    fireEvent.click(screen.getByRole("button", { name: "Save" }))
    await act(async () => finish[1]?.())
    expect(screen.getByText("Saved")).toBeTruthy()
    expect(store.save.mock.calls.map(([saved]) => saved.runs)).toEqual([5, 6])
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
