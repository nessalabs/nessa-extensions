// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import { examples } from "./brief.ts"
import { followTheme } from "./theme.ts"
import { noRentals } from "./machines.ts"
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
const shape = {
  gpu: undefined,
  gpus: 0,
  cpus: undefined,
  memoryGib: undefined,
  room: true,
} as const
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
    machines: new Map(),
    stuck: new Map<string, string>(),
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
    rentals: vi.fn<Store["rentals"]>(async () => noRentals),
    giveBack: vi.fn<Store["giveBack"]>(nothing),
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

const choose = (menu: string | RegExp, option: string) => {
  fireEvent.click(screen.getByRole("combobox", { name: menu }))
  fireEvent.click(screen.getByRole("option", { name: option }))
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

  it("finds and filters experiments, and keeps that while one is open", () => {
    show(storeOf({ about }))
    const find = () => screen.getByRole<HTMLInputElement>("searchbox")
    fireEvent.change(find(), { target: { value: "pass" } })
    open()
    press("Experiments")
    expect(find().value).toBe("pass")
    fireEvent.change(find(), { target: { value: "nothing like it" } })
    expect(screen.queryByRole("button", { name: /Raise the pass rate/ })).toBeNull()
    press("Show all")
    expect(screen.getByRole("button", { name: /Raise the pass rate/ })).toBeTruthy()
  })

  it("closes a menu that is pressed again, also where a press takes the focus away", () => {
    show(storeOf({ about }))
    press("Settings")
    const menu = screen.getByRole("combobox", { name: "Led by" })
    const pressAsSafari = () => {
      if (fireEvent.mouseDown(menu)) act(() => menu.blur())
      fireEvent.click(menu)
    }
    pressAsSafari()
    expect(screen.getByRole("listbox")).toBeTruthy()
    pressAsSafari()
    expect(screen.queryByRole("listbox")).toBeNull()
    pressAsSafari()
    expect(screen.getByRole("listbox")).toBeTruthy()
  })

  it("shows cards or a list, and keeps the choice with the settings", async () => {
    const store = storeOf({ about })
    store.save.mockRejectedValueOnce(new Failed("Nessa is busy."))
    show(store)
    await pressed("List")
    expect(
      screen.getByRole("button", { name: "List" }).getAttribute("aria-pressed"),
    ).toBe("true")
    await pressed("Grid")
    expect(store.save.mock.calls.map(([settings]) => settings.layout)).toEqual([
      "list",
      "grid",
    ])
    expect(store.save.mock.lastCall?.[0]).toMatchObject({ runs: 20, instructions: "" })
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

  it("takes the place the lead suggests, or another one, with its cost", async () => {
    const place = { where: "boat", size: "default", hours: 10, why: "It is long." }
    const store = storeOf({ about: { ...about, step: "limits" }, place })
    store.rentals.mockResolvedValue({
      allowed: true,
      connected: new Set(["boat"]),
      endsItself: new Set(["boat", "modal"]),
      checkedOn: "2026-12-23",
      shapes: [
        { ...shape, cloud: "boat", shape: "default", cpus: 4, rate: 0.05 },
        { ...shape, cloud: "modal", shape: "A10x1", gpu: "A10", gpus: 1, rate: 1.1 },
      ],
    })
    show(store)
    await pressed(/Raise the pass rate/)
    const boat = screen.getByRole("radio", { name: /Boat/ })
    expect(boat.getAttribute("aria-checked")).toBe("true")
    expect(boat.textContent).toContain("Suggested")
    const details = screen.getByText(/checked December 23, 2026/)
    expect(details.hidden).toBe(true)
    await pressed("$0.50*")
    expect(details.hidden).toBe(false)
    const write = () =>
      screen.getByRole<HTMLButtonElement>("button", { name: "Write the plan" })
    fireEvent.click(screen.getByRole("radio", { name: /A GPU/ }))
    expect(screen.getByText(/Connect Modal first/)).toBeTruthy()
    expect(write().disabled).toBe(true)
    fireEvent.click(boat)
    fireEvent.change(screen.getByRole("textbox", { name: /Hours/ }), {
      target: { value: "3" },
    })
    await pressed("Write the plan")
    expect(store.plan.mock.calls[0]?.[2]).toMatchObject({ cloud: "boat", hours: 3 })
    fireEvent.click(screen.getByRole("radio", { name: /This computer/ }))
    await pressed("Write the plan")
    expect(store.plan.mock.calls[1]?.[2]).toBeUndefined()
  })

  it("runs on this computer, and says how to allow more, when it may not rent", async () => {
    const store = storeOf({ about: { ...about, step: "limits" } })
    show(store)
    await pressed(/Raise the pass rate/)
    expect(screen.getByText(/Rent machines with your money/)).toBeTruthy()
    await pressed("Write the plan")
    expect(store.plan).toHaveBeenCalledOnce()
  })

  it("is finished only once its agents were stopped", () => {
    const ended = { at: now, why: "Enough", open: true }
    show(storeOf({ about: { ...about, clock: { spent: 0 }, ended }, plan }))
    open()
    expect(screen.getByText(/^Stopping/)).toBeTruthy()
    expect(screen.queryByText(/^Finished/)).toBeNull()
    expect(screen.getByRole("button", { name: "Go on" })).toHaveProperty("disabled", true)
  })

  it("shows its machine, and stops one that nobody works on when asked", async () => {
    const machine = {
      cloud: "boat",
      group: "g",
      what: "4 CPUs",
      rate: 0.5,
      number: 1,
      from: now - 3_600_000,
      until: now + 3_600_000,
    }
    const store = storeOf({ about: { ...about, clock: { spent: 0 }, machine }, plan })
    show(store)
    open()
    expect(screen.getByText("Boat, 4 CPUs")).toBeTruthy()
    expect(screen.getAllByText("$0.50*").length).toBeGreaterThan(0)
    press("Stop the machine")
    await pressed("Stop it")
    expect(store.giveBack).toHaveBeenCalledOnce()
  })

  it("asks before it rents another machine to go on", async () => {
    const place = { cloud: "boat", shape: "default", what: "4 CPUs", hours: 4, rate: 0.5 }
    const ended = { at: now, why: "Enough" }
    const store = storeOf({
      about: { ...about, clock: { spent: 0 }, ended, place },
      plan,
    })
    show(store)
    open()
    await pressed("Go on")
    expect(store.resume).not.toHaveBeenCalled()
    expect(screen.getByText(/About \$2(\.00)?\*/)).toBeTruthy()
    await pressed("Rent it and go on")
    expect(vi.mocked(store.resume).mock.calls.map(([, renting]) => renting)).toEqual([
      true,
    ])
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

  it("asks what the agents ask, and answers together", async () => {
    const store = storeOf({
      about: { ...about, step: "team" },
      "questions/1": examples.question,
      "questions/2": { text: "Which phone?" },
    })
    show(store)
    open()
    const send = () => screen.getByRole<HTMLButtonElement>("button", { name: "Answer" })
    expect(send().disabled).toBe(true)
    choose(/^Answer:/, "Both")
    fireEvent.change(screen.getByLabelText("Your own answer: Which phone?"), {
      target: { value: "An old one" },
    })
    await pressed("Answer")
    expect(store.answer.mock.calls[0]?.[1].map((each) => each.text)).toEqual([
      "Both",
      "An old one",
    ])
  })

  it("leaves what is not answered to the lead, and takes a person's own words", async () => {
    const store = storeOf({
      about: { ...about, step: "team" },
      "questions/1": examples.question,
      "questions/2": { text: "Which phone?" },
    })
    show(store)
    open()
    choose(/^Answer:/, "Something else")
    fireEvent.change(
      screen.getByLabelText(`Your own answer: ${examples.question.text}`),
      { target: { value: "The third" } },
    )
    expect(screen.getByText(/decides what you leave empty/)).toBeTruthy()
    await pressed("Answer")
    await pressed("You decide")
    expect(
      store.answer.mock.calls.map(([, all]) => all.map((each) => each.text)),
    ).toEqual([
      ["The third", "You decide."],
      ["You decide.", "You decide."],
    ])
  })

  it("holds the limits chosen in one menu, with a number for each", async () => {
    const store = storeOf({ about: { ...about, step: "limits" } })
    show(store)
    await pressed(/Raise the pass rate/)
    const menu = screen.getByRole("combobox", { name: "Stops when" })
    expect(menu.textContent).toBe("Goal reached, runs done")
    fireEvent.keyDown(menu, { key: "ArrowDown" })
    fireEvent.keyDown(menu, { key: "Enter" })
    fireEvent.keyDown(menu, { key: "ArrowDown" })
    fireEvent.keyDown(menu, { key: " " })
    expect(screen.getAllByRole("option", { selected: true })).toHaveLength(2)
    fireEvent.keyDown(menu, { key: "Escape" })
    expect(screen.queryByRole("listbox")).toBeNull()
    expect(menu.textContent).toBe("Money spent, runs done")
    fireEvent.change(screen.getByLabelText("Dollars"), { target: { value: "5" } })
    fireEvent.change(screen.getByLabelText("Runs"), { target: { value: "7" } })
    await pressed("Write the plan")
    expect(store.plan.mock.calls[0]?.[1]).toEqual({ money: 5, runs: 7 })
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

describe("Nessa's theme", () => {
  it("is worn, and followed when Nessa writes another", async () => {
    const nessa: { theme: "light" | "dark" } = { theme: "light" }
    const tokens = document.head.appendChild(document.createElement("style"))
    followTheme(nessa, document)
    expect(document.body.dataset.nessaMode).toBe("light")
    nessa.theme = "dark"
    tokens.textContent = ":root{--background:black;--other:red}"
    await vi.waitFor(() => expect(document.body.dataset.nessaMode).toBe("dark"))
    expect(document.body.style.getPropertyValue("--background")).toBe("black")
    expect(document.body.style.getPropertyValue("--other")).toBe("")
  })
})
