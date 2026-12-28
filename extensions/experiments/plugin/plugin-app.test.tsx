// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import { examples } from "./brief.ts"
import { followTheme } from "./theme.ts"
import { noRentals, type Cloud, type Rentals } from "./machines.ts"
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

function storeOf(
  parts: Readonly<Record<string, unknown>>,
  trouble?: string,
  said: Partial<Shown> = {},
) {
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
    ...said,
  }
  const nothing = async () => undefined
  return {
    shown: () => shown,
    subscribe: () => () => undefined,
    watch: () => () => undefined,
    create: vi.fn<Store["create"]>(async () => ({ id: "x1", trouble: undefined })),
    start: vi.fn<Store["start"]>(nothing),
    choose: vi.fn<Store["choose"]>(nothing),
    pickFolder: vi.fn<Store["pickFolder"]>(nothing),
    pickModel: vi.fn<Store["pickModel"]>(nothing),
    /** As in a Nessa without tabs, unless a test says otherwise. */
    openTab: vi.fn<Store["openTab"]>(async () => false),
    moveTo: vi.fn<Store["moveTo"]>(nothing),
    rentals: vi.fn<Store["rentals"]>(async () => noRentals),
    connect: vi.fn<Store["connect"]>(async () => true),
    giveBack: vi.fn<Store["giveBack"]>(nothing),
    plan: vi.fn<Store["plan"]>(nothing),
    answer: vi.fn<Store["answer"]>(nothing),
    openPlan: vi.fn<Store["openPlan"]>(nothing),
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
    prefer: vi.fn<Store["prefer"]>(nothing),
  } satisfies Store
}
const clock = { now: () => now, after: () => () => undefined }
const show = (store: Store, at?: string) =>
  render(<PluginApp store={store} clock={clock} newId={() => "new-1"} at={at} />)
const press = (name: string | RegExp) =>
  fireEvent.click(screen.getByRole("button", { name }))
const pressed = async (name: string | RegExp) => {
  press(name)
  await act(async () => undefined)
}
const open = () => pressed(/^Raise the pass rate/)
const type = (name: string | RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(name), { target: { value } })
const choose = (menu: string | RegExp, option: string | RegExp) => {
  fireEvent.click(screen.getByRole("combobox", { name: menu }))
  fireEvent.click(screen.getByRole("option", { name: option }))
}
const isOff = (name: string | RegExp) =>
  screen.getByRole<HTMLButtonElement>("button", { name }).disabled
const { clock: _clock, ...before } = about
/** One whose plan waits for the person. */
const planned = {
  about: { ...before, step: "plan", limits: { runs: 5 } },
  plan: examples.plan,
  document: examples.document,
}
const resting = { chats: new Map([["chat-1", { running: false, waiting: false }]]) }
const boat = { cloud: "boat", shape: "default", what: "4 CPUs", hours: 10, rate: 0.05 }

describe("the Experiments plugin", () => {
  it("opens an experiment in a tab of its own, and the list stays", async () => {
    const store = storeOf({ about, plan })
    store.openTab.mockResolvedValue(true)
    show(store)
    await open()
    expect(store.openTab.mock.calls).toEqual([["x1", about.title]])
    expect(screen.getByRole("heading", { name: "Experiments" })).toBeTruthy()
    await pressed("New experiment")
    await pressed("Settings")
    expect(store.openTab.mock.calls.slice(1)).toEqual([
      ["new-1", "New experiment"],
      ["settings", "Settings"],
    ])
  })

  it("has no way back to the list in a tab of its own", () => {
    show(storeOf({ about, plan }), "x1")
    expect(screen.getByRole("heading", { name: about.title })).toBeTruthy()
    expect(screen.queryByRole("button", { name: "Experiments" })).toBeNull()
  })

  it("opens within the page where Nessa has no tabs, and goes back the way it came", async () => {
    show(storeOf({ about, plan, "runs/1": examples.run }))
    await open()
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

  it("finds and filters experiments, and keeps that while one is open", async () => {
    show(storeOf({ about }))
    const find = () => screen.getByRole<HTMLInputElement>("searchbox")
    fireEvent.change(find(), { target: { value: "pass" } })
    await open()
    press("Experiments")
    expect(find().value).toBe("pass")
    fireEvent.change(find(), { target: { value: "nothing like it" } })
    expect(screen.queryByRole("button", { name: /^Raise the pass rate/ })).toBeNull()
    press("Show all")
    expect(screen.getByRole("button", { name: /^Raise the pass rate/ })).toBeTruthy()
  })

  it("closes a menu that is pressed again, also where a press takes the focus away", () => {
    show(storeOf({ about }))
    const menu = screen.getByRole("combobox", { name: "Order" })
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

  it("closes a panel that is pressed again", () => {
    show(storeOf({ about }), "settings")
    press(/2 helpers/)
    expect(screen.getByRole("textbox", { name: "How many" })).toBeTruthy()
    press(/2 helpers/)
    expect(screen.queryByRole("textbox", { name: "How many" })).toBeNull()
  })

  it("shows cards or a list, and keeps the choice", async () => {
    const store = storeOf({ about })
    store.prefer.mockRejectedValueOnce(new Failed("Nessa is busy."))
    show(store)
    await pressed("List")
    expect(
      screen.getByRole("button", { name: "List" }).getAttribute("aria-pressed"),
    ).toBe("true")
    await pressed("Grid")
    expect(store.prefer.mock.calls).toEqual([[{ layout: "list" }], [{ layout: "grid" }]])
  })

  it("keeps the settings as they are changed, together", async () => {
    const later: (() => void)[] = []
    const store = storeOf({ about })
    store.pickModel.mockResolvedValue({ agent: "codex", model: "big", modelName: "Big" })
    render(
      <PluginApp
        store={store}
        clock={{
          now: () => now,
          after: (ms, run) => {
            if (ms === 500) later.push(run)
            return () => void (ms === 500 && later.splice(later.indexOf(run), 1))
          },
        }}
        newId={() => "new-1"}
        at="settings"
      />,
    )
    await pressed("Led by: Nessa's default")
    type("Told to every new experiment", "Never push to main.")
    expect(store.prefer).not.toHaveBeenCalled()
    expect(later).toHaveLength(1)
    await act(async () => later[0]?.())
    expect(store.prefer.mock.calls).toEqual([
      [
        {
          agent: "codex",
          model: "big",
          modelName: "Big",
          instructions: "Never push to main.",
        },
      ],
    ])
    expect(screen.getByRole("status").textContent).toBe("Saved")
    type("Told to every new experiment", "x")
    cleanup()
    await act(async () => undefined)
    expect(store.prefer.mock.lastCall).toEqual([{ instructions: "x" }])
  })

  it("compares the runs a person picks", () => {
    show(storeOf({ about, plan, "runs/1": examples.run, "runs/2": worse }), "x1")
    fireEvent.click(screen.getByRole("tab", { name: /Runs/ }))
    fireEvent.click(screen.getByRole("checkbox", { name: "Compare run 1" }))
    expect(screen.queryByRole("button", { name: "Compare" })).toBeNull()
    fireEvent.click(screen.getByRole("checkbox", { name: "Compare run 2" }))
    press("Compare")
    expect(screen.getByRole("heading", { name: "Run 1 and Run 2" })).toBeTruthy()
    expect(screen.getByText(/Run 1 is better than run 2/)).toBeTruthy()
  })

  const machines = (...connected: Cloud[]): Rentals => ({
    allowed: true,
    connected: new Set(connected),
    endsItself: new Set<Cloud>(["boat", "modal"]),
    checkedOn: "2026-12-23",
    shapes: [
      { ...shape, cloud: "boat", shape: "default", cpus: 4, rate: 0.05 },
      { ...shape, cloud: "modal", shape: "A10x1", gpu: "A10", gpus: 1, rate: 1.1 },
      { ...shape, cloud: "lambda", shape: "a10", gpu: "A10", gpus: 1, rate: 0.9 },
      { ...shape, cloud: "lambda", shape: "h100", gpu: "H100", gpus: 1, rate: 3 },
    ],
  })
  const goTo = async (name: RegExp) => {
    fireEvent.click(screen.getByRole("radio", { name }))
    await act(async () => undefined)
  }

  it("offers to rent what the lead suggests, and rents nothing unasked", async () => {
    const place = { where: "boat", size: "default", hours: 10, why: "It is long." }
    const store = storeOf({ ...planned, place })
    store.rentals.mockResolvedValue(machines("boat"))
    show(store, "x1")
    expect(screen.getByText(/The lead suggests a rented computer/)).toBeTruthy()
    await pressed(/On this computer/)
    const here = screen.getByRole("radio", { name: /This computer/ })
    expect(here.getAttribute("aria-checked")).toBe("true")
    await goTo(/^Boat/)
    expect(screen.queryByRole("radio")).toBeNull()
    expect(screen.getByRole("dialog", { name: "Run on Boat" })).toBeTruthy()
    expect(store.connect).not.toHaveBeenCalled()
    expect(store.choose).not.toHaveBeenCalled()
    await pressed("Use Boat")
    expect(screen.queryByRole("dialog")).toBeNull()
    expect(store.choose.mock.lastCall?.[1].place).toMatchObject({
      cloud: "boat",
      shape: "default",
      hours: 10,
    })
    expect(store.approve).not.toHaveBeenCalled()
  })

  it("signs in to Boat before it shows what Boat has", async () => {
    const store = storeOf(planned)
    store.rentals.mockResolvedValue(machines())
    let signedIn: (connected: boolean) => void = () => undefined
    store.connect.mockImplementation(() => new Promise((resolve) => (signedIn = resolve)))
    show(store, "x1")
    await pressed(/On this computer/)
    await goTo(/^Boat/)
    expect(store.connect.mock.calls).toEqual([["boat"]])
    expect(screen.queryByRole("dialog")).toBeNull()
    await act(async () => signedIn(false))
    expect(screen.queryByRole("dialog")).toBeNull()
    expect(store.choose).not.toHaveBeenCalled()

    await pressed(/On this computer/)
    await goTo(/^Boat/)
    store.rentals.mockResolvedValue(machines("boat"))
    await act(async () => signedIn(true))
    expect(screen.getByRole("combobox", { name: "Size" })).toBeTruthy()
    await pressed("Cancel")
    expect(store.choose).not.toHaveBeenCalled()
  })

  it("keeps Boat signed in when what it has can't be looked up, or is nothing", async () => {
    const store = storeOf(planned)
    store.connect.mockResolvedValue(true)
    store.rentals.mockResolvedValueOnce(machines()).mockRejectedValueOnce(new Error("no"))
    show(store, "x1")
    await pressed(/On this computer/)
    await goTo(/^Boat/)
    expect(screen.getByRole("alert")).toBeTruthy()
    expect(screen.getByRole("combobox", { name: "Size" })).toBeTruthy()
    await pressed("Cancel")

    store.rentals
      .mockResolvedValueOnce(machines())
      .mockResolvedValueOnce({ ...machines("boat"), shapes: [] })
    await pressed(/On this computer/)
    await goTo(/^Boat/)
    expect(screen.getByText("Boat has nothing to rent right now.")).toBeTruthy()
    expect(screen.queryByText(/Sign in/)).toBeNull()
  })

  it("asks who to rent a GPU from, and connects only the one that is picked", async () => {
    const store = storeOf(planned)
    store.rentals.mockResolvedValue(machines())
    show(store, "x1")
    await pressed(/On this computer/)
    await goTo(/^A GPU/)
    expect(store.connect).not.toHaveBeenCalled()
    expect(screen.queryByRole("combobox")).toBeNull()
    store.connect.mockRejectedValueOnce(new Error("no"))
    await pressed(/^Lambda/)
    expect(screen.getByRole("alert")).toBeTruthy()
    store.rentals.mockResolvedValue(machines("lambda"))
    await pressed(/^Lambda/)
    expect(store.connect.mock.lastCall).toEqual(["lambda"])
    choose("GPU", /^H100/)
    type("Hours to rent it for", "2")
    fireEvent.keyDown(screen.getByLabelText("Hours to rent it for"), { key: "Enter" })
    // Closing what it is told keeps the GPU, which was chosen before.
    fireEvent(
      screen.getByRole("dialog", { name: "Keep Nessa open" }),
      new Event("cancel", { cancelable: true }),
    )
    await vi.waitFor(() => expect(store.choose).toHaveBeenCalled())
    expect(screen.queryByRole("dialog", { name: "Keep Nessa open" })).toBeNull()
    expect(store.choose.mock.lastCall?.[1].place).toMatchObject({
      cloud: "lambda",
      shape: "h100",
      hours: 2,
    })
  })

  it("keeps the GPU when another provider is connected for it", async () => {
    const store = storeOf(planned)
    store.rentals.mockResolvedValue(machines("lambda"))
    show(store, "x1")
    await pressed(/On this computer/)
    await goTo(/^A GPU/)
    store.connect.mockResolvedValueOnce(false)
    choose("Rented from", /^Modal/)
    await act(async () => undefined)
    expect(screen.getByRole("combobox", { name: "Rented from" }).textContent).toContain(
      "Lambda",
    )
    store.rentals.mockResolvedValue(machines("lambda", "modal"))
    choose("Rented from", /^Modal/)
    await act(async () => undefined)
    expect(screen.getByRole("combobox", { name: "GPU" }).textContent).toContain("A10")
    await pressed("Use this GPU")
    expect(store.choose.mock.lastCall?.[1].place).toMatchObject({
      cloud: "modal",
      shape: "A10x1",
    })
  })

  it("is finished only once its agents were stopped", () => {
    const ended = { at: now, why: "Enough", open: true }
    show(storeOf({ about: { ...about, clock: { spent: 0 }, ended }, plan }), "x1")
    expect(screen.getByText(/^Stopping/)).toBeTruthy()
    expect(screen.queryByText(/^Finished/)).toBeNull()
    expect(isOff("Go on")).toBe(true)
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
    show(store, "x1")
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
    show(store, "x1")
    await pressed("Go on")
    expect(store.resume).not.toHaveBeenCalled()
    expect(screen.getByText(/About \$2(\.00)?\*/)).toBeTruthy()
    await pressed("Rent it and go on")
    expect(vi.mocked(store.resume).mock.calls.map(([, renting]) => renting)).toEqual([
      true,
    ])
  })

  it("begins with the goal while there is no experiment, and with one of the examples", async () => {
    const store = storeOf({})
    show(store)
    expect(screen.getByRole("heading", { name: "What should get better?" })).toBeTruthy()
    expect(isOff("Start")).toBe(true)
    await pressed(/Make it faster/)
    await pressed("Start")
    expect(store.create.mock.calls[0]?.[0]).toMatchObject({
      goal: expect.stringContaining("Open the app faster"),
      keep: "The size of the download",
      lead: {},
      helpers: [{ count: 2 }],
      limits: { goal: true, runs: 20 },
    })
    expect(store.create.mock.calls[0]?.[2]).toBe("new-1")
  })

  it("makes one from a goal and what was chosen with it, where its tab is", async () => {
    const store = storeOf({ about })
    store.pickFolder.mockResolvedValue("/code/app")
    store.pickModel.mockResolvedValue({ agent: "codex", model: "big", modelName: "Big" })
    show(store, "e5")
    type("The goal", " Searches answer faster ")
    await pressed("Folder")
    await pressed("Led by: Nessa's default")
    await pressed(/2 helpers/)
    type("How many", "300")
    await pressed(/300 helpers/)
    await pressed("Start")
    expect(store.create.mock.calls[0]?.[0]).toEqual({
      goal: "Searches answer faster",
      folder: "/code/app",
      lead: { agent: "codex", model: "big", modelName: "Big" },
      helpers: [{ count: 300 }],
      limits: { goal: true, runs: 20 },
    })
    expect(store.create.mock.calls[0]?.[2]).toBe("e5")
  })

  it("opens a new one in its tab, unless its agent could not be told", async () => {
    const store = storeOf({})
    store.openTab.mockResolvedValue(true)
    show(store)
    await pressed(/Make it faster/)
    await pressed("Start")
    expect(store.openTab).toHaveBeenCalledWith("new-1", expect.any(String))
    cleanup()
    const failed = storeOf({})
    failed.openTab.mockResolvedValue(true)
    failed.create.mockResolvedValue({ id: "new-1", trouble: "No agent is set up." })
    show(failed)
    await pressed(/Make it faster/)
    await pressed("Start")
    expect(failed.openTab).not.toHaveBeenCalled()
  })

  it("stays where a person went while a new one was being made", async () => {
    const store = storeOf({})
    let made = () => {}
    store.create.mockImplementationOnce(
      () =>
        new Promise((land) => (made = () => land({ id: "new-1", trouble: undefined }))),
    )
    show(store)
    await pressed(/Make it faster/)
    await pressed("Start")
    await pressed("Settings")
    await act(async () => made())
    expect(
      screen.getByRole("heading", { name: "New experiments start with" }),
    ).toBeTruthy()
  })

  it("says that an experiment is gone when it is deleted elsewhere", async () => {
    const store = storeOf({ about, plan })
    const { rerender } = show(store, "x1")
    const without = { ...store, shown: storeOf({}).shown }
    rerender(<PluginApp store={without} clock={clock} newId={() => "new-1"} at="x1" />)
    expect(screen.getByText("This experiment was deleted.")).toBeTruthy()
  })

  it("asks for the one folder it needs, picked in Nessa's window or as a link", async () => {
    const asks = { about: { ...before, step: "plan" }, "questions/1": examples.folder }
    const store = storeOf(asks)
    show(store, "x1")
    const { text } = examples.folder
    const card = within(screen.getByRole("region", { name: text }))
    fireEvent.click(card.getByRole("button", { name: "Choose a folder" }))
    await act(async () => undefined)
    expect(store.answer).not.toHaveBeenCalled()
    store.pickFolder.mockResolvedValue("/code/app")
    fireEvent.click(card.getByRole("button", { name: "Choose a folder" }))
    await act(async () => undefined)
    expect(store.pickFolder.mock.lastCall).toEqual([text])
    await pressed("Paste a link")
    type("Link to a repository", "github.com/you/app")
    await pressed("Answer")
    await pressed("Back")
    await pressed("You decide")
    expect(
      store.answer.mock.calls.map(([, [first]]) => [first?.text, first?.folder]),
    ).toEqual([
      ["/code/app", "/code/app"],
      ["github.com/you/app", undefined],
      ["You decide.", undefined],
    ])
  })

  it("asks what the agents ask, and answers together", async () => {
    const store = storeOf({
      about: { ...before, step: "plan" },
      "questions/1": examples.question,
      "questions/2": { text: "Which phone?" },
    })
    show(store, "x1")
    expect(isOff("Answer")).toBe(true)
    choose(/^Answer:/, "Both")
    type("Your own answer: Which phone?", "An old one")
    await pressed("Answer")
    expect(store.answer.mock.calls[0]?.[1].map((each) => each.text)).toEqual([
      "Both",
      "An old one",
    ])
  })

  it("leaves what is not answered to the lead, and takes a person's own words", async () => {
    const store = storeOf({
      about: { ...before, step: "plan" },
      "questions/1": examples.question,
      "questions/2": { text: "Which phone?" },
    })
    show(store, "x1")
    choose(/^Answer:/, "Something else")
    type(`Your own answer: ${examples.question.text}`, "The third")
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

  it("keeps what is chosen in a panel once that is closed", async () => {
    const store = storeOf(planned)
    show(store, "x1")
    await pressed(/At 5 runs/)
    type("Runs", "7")
    press("Money: no limit")
    type("Money", "5")
    expect(store.choose).not.toHaveBeenCalled()
    await pressed(/At 7 runs or \$5/)
    expect(store.choose.mock.calls.map(([, choices]) => choices)).toEqual([
      { limits: { runs: 7, money: 5 } },
    ])
  })

  it("starts with exactly what is shown, and not while that can't be kept", async () => {
    const store = storeOf(planned, undefined, resting)
    store.choose.mockRejectedValue(new Failed("Nessa is busy."))
    show(store, "x1")
    await pressed(/At 5 runs/)
    type("Runs", "7")
    await pressed(/At 7 runs/)
    expect(screen.getByRole("alert").textContent).toBe("Nessa is busy.")
    await pressed("Start experiment")
    expect(store.approve).not.toHaveBeenCalled()
    expect(screen.getByRole("button", { name: /At 7 runs/ })).toBeTruthy()
    store.choose.mockResolvedValue(undefined)
    await pressed("Start experiment")
    expect(store.choose.mock.lastCall?.[1]).toEqual({ limits: { runs: 7 } })
    expect(store.approve.mock.calls.map(([, agreed]) => agreed)).toEqual([
      {
        helpers: [],
        limits: { runs: 7 },
        place: undefined,
        folder: undefined,
        plan: { document: 3, numbers: 2 },
      },
    ])
  })

  it("keeps a second change made while the first is on its way", async () => {
    const store = storeOf(planned)
    let land = () => {}
    store.choose.mockImplementationOnce(() => new Promise((resolve) => (land = resolve)))
    show(store, "x1")
    await pressed(/At 5 runs/)
    type("Runs", "7")
    await pressed(/At 7 runs/)
    await pressed(/^Helpers/)
    await pressed("Add helpers")
    await pressed(/^Helpers/)
    expect(store.choose).toHaveBeenCalledOnce()
    await act(async () => land())
    expect(store.choose.mock.lastCall?.[1]).toEqual({
      limits: { runs: 7 },
      helpers: [{ count: 1 }],
    })
  })

  it("keeps what was changed when its tab is closed with a panel open", async () => {
    const store = storeOf(planned)
    show(store, "x1")
    await pressed(/At 5 runs/)
    type("Runs", "7")
    window.dispatchEvent(new Event("pagehide"))
    await act(async () => undefined)
    expect(store.choose.mock.lastCall?.[1]).toEqual({ limits: { runs: 7 } })
  })

  it("closes a panel with Escape or a press beside it, and keeps the focus in it", async () => {
    show(storeOf(planned), "x1")
    const button = screen.getByRole("button", { name: /^Helpers/ })
    const panel = () => screen.queryByRole("dialog", { name: "Helpers" })
    fireEvent.click(button)
    expect(panel()?.contains(document.activeElement)).toBe(true)
    press("Add helpers")
    screen.getByRole("button", { name: "Remove" }).focus()
    await pressed("Remove")
    expect(panel()?.contains(document.activeElement)).toBe(true)
    fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" })
    expect(panel()).toBeNull()
    expect(document.activeElement).toBe(button)
    fireEvent.click(button)
    fireEvent.pointerDown(document.body)
    expect(panel()).toBeNull()
  })

  it("moves the keyboard through a card's menu and back", () => {
    show(storeOf({ about, plan }))
    const button = screen.getByRole("button", { name: `More: ${about.title}` })
    fireEvent.click(button)
    expect(document.activeElement?.textContent).toBe("Open")
    fireEvent.keyDown(document.activeElement ?? button, { key: "ArrowDown" })
    expect(document.activeElement?.textContent).toBe("Delete")
    fireEvent.keyDown(document.activeElement ?? button, { key: "Escape" })
    expect(screen.queryByRole("menu")).toBeNull()
    expect(document.activeElement).toBe(button)
  })

  it("shows a chart over the whole page, and closes it", () => {
    show(storeOf({ about, plan, "runs/1": examples.run }), "x1")
    press("Show full screen")
    const [whole] = screen.getAllByRole("dialog")
    if (whole === undefined) throw new Error("nothing opened")
    fireEvent.click(within(whole).getByRole("button", { name: "Close" }))
    expect(screen.queryByRole("dialog")).toBeNull()
  })

  it("says that the lead is being told, and only what failed as a failure", async () => {
    const store = storeOf({ about: { ...before, started: false, step: "plan" } })
    let land = () => {}
    store.start.mockImplementationOnce(() => new Promise((resolve) => (land = resolve)))
    show(store, "x1")
    expect(screen.getByRole("alert").textContent).toContain("not been told")
    await pressed("Try again")
    expect(screen.queryByRole("alert")).toBeNull()
    expect(screen.getByText("The lead is getting the goal")).toBeTruthy()
    await act(async () => land())
  })

  it("tells the lead of another folder", async () => {
    const store = storeOf(planned, undefined, resting)
    store.pickFolder.mockResolvedValue("/code/web")
    show(store, "x1")
    await pressed("Choose a folder")
    expect(store.moveTo.mock.lastCall?.[1]).toBe("/code/web")
  })

  it("shows the plan as a document, and starts nothing before it is approved", async () => {
    const store = storeOf(planned, undefined, resting)
    show(store, "x1")
    await pressed(/^Plan: /)
    expect(store.openPlan).toHaveBeenCalledOnce()
    expect(store.approve).not.toHaveBeenCalled()
    await pressed("Start experiment")
    expect(store.approve).toHaveBeenCalledOnce()
  })

  it("says that the plan was changed since it was opened", async () => {
    const store = storeOf(planned, undefined, resting)
    const { rerender } = show(store, "x1")
    await pressed(/^Plan: /)
    expect(screen.queryByText(/Changed/)).toBeNull()
    const again = { ...storeOf({ ...planned, note: 1 }, undefined, resting) }
    const key = `${root}x1/document`
    const records = new Map(again.shown().records)
    records.set(key, { key, value: examples.document, revision: 40 })
    const next = { ...again.shown(), records }
    rerender(
      <PluginApp
        store={{ ...again, shown: () => next }}
        clock={clock}
        newId={() => "new-1"}
        at="x1"
      />,
    )
    expect(screen.getByText("Changed")).toBeTruthy()
  })

  it("says what could not be kept, also while the lead changes the plan", async () => {
    const store = storeOf(planned)
    store.choose.mockRejectedValue(new Failed("Nessa can't be reached."))
    show(store, "x1")
    press(/^Helpers: /)
    press(/Add helpers|Another model/)
    await pressed(/^Helpers: /)
    expect(screen.getByText("The lead is changing the plan")).toBeTruthy()
    expect(screen.getByRole("alert").textContent).toContain("can't be reached")
  })

  it("stays once at settings that could not be kept, and says why", async () => {
    const store = storeOf({ about })
    store.prefer.mockRejectedValue(new Failed("Nessa can't be reached."))
    show(store)
    await pressed("Settings")
    type("Told to every new experiment", "Ask first.")
    await pressed("Experiments")
    expect(screen.getByRole("alert").textContent).toContain("can't be reached")
    await pressed("Experiments")
    expect(screen.getByRole("heading", { name: "Experiments" })).toBeTruthy()
  })

  it("goes back to this computer when renting is no longer allowed", async () => {
    const { plan: numbers, document } = planned
    const rented = { ...planned.about, place: boat }
    const store = storeOf({ about: rented, plan: numbers, document }, undefined, resting)
    show(store, "x1")
    await pressed("Where it runs: On a rented computer")
    expect(screen.queryByText(/It runs on this computer/)).toBeNull()
    press("Use this computer")
    await pressed("Start experiment")
    expect(store.choose.mock.lastCall?.[1]).toEqual({ place: null })
    expect(store.approve.mock.lastCall?.[1].place).toBeUndefined()
  })

  it("says that starting rents a machine", () => {
    const { plan: numbers, document } = planned
    const rented = { ...planned.about, place: boat }
    show(storeOf({ about: rented, plan: numbers, document }, undefined, resting), "x1")
    expect(screen.getByRole("button", { name: "Rent and start" })).toBeTruthy()
  })

  it("can't be started while the lead still writes, and is asked again when it stopped", async () => {
    const { about: made } = planned
    show(storeOf({ about: made }), "x1")
    expect(screen.getByText("The lead is writing the plan")).toBeTruthy()
    expect(screen.queryByRole("button", { name: "Start experiment" })).toBeNull()
    cleanup()
    const store = storeOf({ about: made }, undefined, resting)
    const due: (() => void)[] = []
    const waits = {
      now: () => now,
      after: (_ms: number, run: () => void) => {
        due.push(run)
        return () => undefined
      },
    }
    render(<PluginApp store={store} clock={waits} newId={() => "new-1"} at="x1" />)
    // It has only just been asked, so its silence says nothing yet.
    expect(screen.getByText("The lead is writing the plan")).toBeTruthy()
    expect(screen.queryByRole("button", { name: "Ask again" })).toBeNull()
    act(() => due.forEach((run) => run()))
    await pressed("Ask again")
    expect(store.plan).toHaveBeenCalledOnce()
  })

  it("asks before it stops, and has no delete on its page", async () => {
    const store = storeOf({ about, plan })
    show(store, "x1")
    expect(screen.queryByRole("button", { name: /Delete/ })).toBeNull()
    press("Stop")
    expect(store.end).not.toHaveBeenCalled()
    await pressed("Stop it")
    expect(store.end).toHaveBeenCalledTimes(1)
  })

  it("is deleted from its card's menu, once that is said again", async () => {
    const store = storeOf({ about, plan })
    show(store)
    press(`More: ${about.title}`)
    fireEvent.click(screen.getByRole("menuitem", { name: "Delete" }))
    expect(store.remove).not.toHaveBeenCalled()
    await pressed("Delete")
    expect(store.remove).toHaveBeenCalledTimes(1)
  })

  it("shows who works now, and hundreds a page at a time when asked", () => {
    const { run: _run, ...resting } = examples.agent
    const helper = (index: number) => ({
      ...resting,
      name: `Helper ${index}`,
      chat: `c${index}`,
      ...(index < 3 ? { run: 1 } : { doing: "resting" }),
    })
    const all = Object.fromEntries(
      Array.from({ length: 300 }, (_, index) => [`agents/h${index}`, helper(index)]),
    )
    const chats = Array.from(
      { length: 300 },
      (_, index) => [`c${index}`, { running: index < 3, waiting: false }] as const,
    )
    show(storeOf({ about, plan, ...all }, undefined, { chats: new Map(chats) }), "x1")
    fireEvent.click(screen.getByRole("tab", { name: /Agents/ }))
    const listed = () => screen.queryAllByRole("button", { name: /Helper \d+$/ }).length
    expect(listed()).toBe(3)
    press(/Show all/)
    expect(listed()).toBeGreaterThan(3)
    expect(listed()).toBeLessThan(100)
    type("Find an agent", "Helper 299")
    expect(listed()).toBe(1)
  })

  it("opens its chat, and says why it could not", async () => {
    const store = storeOf({ about, plan })
    store.openChat.mockRejectedValueOnce(new Failed("It is gone."))
    show(store, "x1")
    await pressed("Chat")
    expect(screen.getByText("It is gone.")).toBeTruthy()
    await pressed("Chat")
    expect(screen.queryByText("It is gone.")).toBeNull()
    expect(store.openChat.mock.lastCall).toEqual(["chat-1"])
  })

  it("can still delete what can no longer be read", () => {
    show(storeOf({ about: { damaged: true } }), "x1")
    expect(screen.getByText(/can't be read any more/)).toBeTruthy()
    cleanup()
    show(storeOf({ about: { damaged: true } }))
    press(/^More: /)
    expect(screen.getByRole("menuitem", { name: "Delete" })).toBeTruthy()
  })

  it("asks the lead to fix what can't be shown", async () => {
    const store = storeOf({ about, plan, "runs/2": { outcome: "won" } })
    show(store, "x1")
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
