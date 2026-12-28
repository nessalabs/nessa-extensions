/**
 * node extensions/experiments/verification/plugin.mjs [--browser chromium|webkit]
 *
 * Node 24, after pnpm build. Drives the built plugin page in a frame sandboxed as Nessa's is: a goal on the
 * empty page, the folder its lead asks for, its plan as a document, choices whose panels close when pressed
 * again, Boat signed in to and then chosen, its machine rented and given back, a run it kept, a record repaired, a piece drawn in its own frame,
 * stopping, the settings, and deleting it from the list. Each place opens in a tab of its own, which the host
 * here plays with a new frame. It answers from memory and plays the agent, and the page is given a stand-in
 * for Nessa's client; neither is Nessa's rules. Both engines run unless one is named, and a missing one fails
 * the run.
 */
import { createServer } from "node:http"
import { readdir, readFile } from "node:fs/promises"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"

import { examples } from "../plugin/brief.ts"

const here = dirname(fileURLToPath(import.meta.url))
const page = await readFile(join(here, "../dist/plugin/index.html"), "utf8")
const named = process.argv.indexOf("--browser")
const engines = named === -1 ? ["chromium", "webkit"] : [process.argv[named + 1]]

/** Runs in the page, before it: what of Nessa's client the page uses, over `nessa/call`. */
function client() {
  let asked = 0
  const waiting = new Map()
  const heard = []
  window.addEventListener("message", ({ source, data }) => {
    if (source !== parent) return
    if (data.method === "nessa/app-context") for (const hear of heard) hear(data.params)
    const { resolve, reject } = waiting.get(data.id) ?? {}
    if (data.error) reject(Object.assign(new Error(), { code: data.error.message }))
    else resolve?.(data.result)
  })
  const post = (message) => parent.postMessage({ jsonrpc: "2.0", ...message }, "*")
  const ask = (method, params) =>
    new Promise((resolve, reject) => {
      asked += 1
      waiting.set(asked, { resolve, reject })
      post({ id: asked, method, params })
    })
  const call = (method) => (params) => ask("nessa/call", { method, params })
  window.nessa = {
    theme: "dark",
    refusal: (cause) => cause.code,
    onContext: (handler) => {
      heard.push(handler)
      if (heard.length === 1) post({ method: "nessa/ready" })
    },
    open: (what) => ask("nessa/open", what),
    pick: (what) => ask("nessa/pick", what),
    client: {
      window: { openTab: (tab) => ask("nessa/tab", tab) },
      machines: {
        listComputeAccounts: () => call("compute.accounts")({}),
        listComputePrices: () => call("compute.prices")({}),
        listComputeOffers: call("compute.offers"),
        getComputeGroup: call("compute.group"),
        listComputeGroups: call("compute.groups"),
        startComputeGroup: call("compute.start"),
        stopComputeGroup: call("compute.stop"),
      },
      records: {
        list: call("records.list"),
        get: call("record.read"),
        set: call("record.write"),
        delete: call("record.delete"),
      },
      sessions: {
        list: call("sessions.list"),
        get: call("sessions.get"),
        create: call("sessions.create"),
        send: (params, options) => call("sessions.send")({ ...params, ...options }),
        stopTurn: call("turns.stop"),
      },
    },
  }
}

/** Runs in the host window: Nessa's side of the bridge, and the agent. */
function host({ html, examples, client }) {
  const held = new Map()
  let revision = 0
  let deletions = 0
  const write = (key, value, sessionId) => {
    revision += 1
    held.set(key, { key, json: JSON.stringify(value), revision, sessionId })
    return { revision }
  }
  const turns = new Map()
  const agent = (chat, text) => {
    const [about] = [...held.values()].filter((each) => each.key.endsWith("/about"))
    const at = about.key.slice(0, -"about".length)
    const says = (part, value) => write(`${at}${part}`, value, chat)
    turns.set(chat, true)
    if (text.startsWith("You lead an experiment")) {
      says("questions/1", examples.folder)
    }
    if (text.startsWith("You asked:")) {
      if (!text.includes("/code/app")) throw new Error("The lead was told no folder.")
      says("place", examples.place)
      says("plan", examples.plan)
      says("document", examples.document)
    }
    if (text.startsWith("The person approved")) {
      const [machine] = machines
      if (machine === undefined || !text.includes(`group "${machine}"`))
        throw new Error("The lead was not told of its machine.")
      const saw = { answer: "It is on its way." }
      says("plan", { ...examples.plan, baseline: { ...examples.baseline, saw } })
      says("agents/wren", examples.agent)
      says("runs/1", examples.run)
      says("runs/2", { outcome: "won", summary: "A" })
      says("pieces/1", examples.piece)
      says("notes/1", examples.note)
      return
    }
    if (text.startsWith("Some records you wrote")) {
      says("runs/2", { ...examples.run, outcome: "rejected" })
      return
    }
    turns.set(chat, false)
  }
  /** The machines that run, by the name of their group. */
  const machines = new Set()
  window.machines = machines
  const running = { ready: true, machines: [{ state: "running" }] }
  let signedIn = false
  const answers = {
    "compute.accounts": () => ({
      items: [{ cloud: "boat", connected: signedIn, endsMachinesItself: true }],
    }),
    "compute.prices": () => ({
      checkedOn: "2026-01-05",
      items: [
        { cloud: "boat", shape: "default", gpus: 0, cpus: 4, microsPerHour: 50_000 },
      ],
    }),
    "compute.offers": () => ({
      items: [{ shape: "default", gpus: 0, centsPerHour: 5 }],
    }),
    "compute.group": ({ group }) => {
      if (!machines.has(group)) throw new Error("compute_not_found")
      return running
    },
    "compute.start": ({ group }) => {
      machines.add(group)
      return running
    },
    "compute.stop": ({ group }) => {
      if (!machines.delete(group)) throw new Error("compute_not_found")
      return {}
    },
    "records.list": ({ after }) => {
      const restarted = after !== undefined && after.deletions !== deletions
      const from = after === undefined || restarted ? 0 : after.revision
      return {
        items: [...held.values()].filter((each) => each.revision > from),
        place: { revision, deletions },
        more: false,
        restarted,
      }
    },
    "record.write": ({ key, json, ifRevision }) => {
      if (ifRevision !== undefined && ifRevision !== (held.get(key)?.revision ?? 0))
        throw new Error("revision_moved")
      return write(key, JSON.parse(json))
    },
    "record.read": ({ key }) => ({ record: held.get(key) }),
    "record.delete": ({ key }) => {
      const deleted = held.delete(key)
      if (deleted) deletions += 1
      return { deleted }
    },
    "sessions.create": () => ({}),
    "sessions.list": () => ({
      items: [...turns].map(([sessionId, running]) => ({
        sessionId,
        running,
      })),
    }),
    "sessions.get": ({ sessionId }) => ({
      messages: turns.get(sessionId) ? [{ turnId: "now", status: "running" }] : [],
    }),
    "turns.stop": ({ sessionId }) => {
      turns.set(sessionId, false)
      return {}
    },
    "sessions.send": ({ sessionId, text }) => {
      agent(sessionId, text)
      return {}
    },
  }
  window.held = held
  window.turns = turns
  let frame
  const picked = {
    account: { service: "boat" },
    folder: { machine: "m", machineName: "This Mac", path: "/code/app" },
    model: {
      provider: "p",
      modelId: "big",
      name: "Big 5",
      agent: "codex",
      level: "high",
    },
  }
  /** Shows the page at a place, in a new frame, as a new tab of Nessa's does. */
  const show = (at) => {
    frame?.remove()
    frame = document.createElement("iframe")
    frame.setAttribute("sandbox", "allow-scripts")
    frame.style.cssText = "width:100%;height:860px;border:0"
    frame.dataset.at = at ?? ""
    frame.srcdoc =
      '<style id="nessa-host-tokens">:root{color-scheme:dark;--background:rgb(1, 2, 3)}</style>' +
      `<script>(${client})()</script>` +
      html
    document.body.append(frame)
  }
  window.show = show
  window.addEventListener("message", ({ source, data }) => {
    if (source !== frame.contentWindow) return
    const say = (message) => source.postMessage({ jsonrpc: "2.0", ...message }, "*")
    if (data.method === "nessa/ready") {
      const { at } = frame.dataset
      say({
        method: "nessa/app-context",
        params: { projectId: "ch_verify", ...(at === "" ? {} : { at }) },
      })
    }
    if (data.method === "nessa/open") {
      window.opened = data.params
      say({ id: data.id, result: {} })
    }
    if (data.method === "nessa/pick") {
      if (data.params.kind === "account") signedIn = true
      say({ id: data.id, result: picked[data.params.kind] })
    }
    if (data.method === "nessa/tab") {
      say({ id: data.id, result: {} })
      if (data.params.kind === "view") show(data.params.at)
      else window.opened = data.params
    }
    if (data.method !== "nessa/call") return
    try {
      say({ id: data.id, result: answers[data.params.method](data.params.params) })
    } catch (cause) {
      say({ id: data.id, error: { code: -32000, message: cause.message } })
    }
  })
  show()
}

const server = createServer((_request, response) => {
  response.writeHead(200, { "content-type": "text/html" })
  response.end('<!doctype html><link rel="icon" href="data:,"><body></body>')
})
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve))
const store = join(here, "../../../node_modules/.pnpm")
const entry = (await readdir(store)).find((name) => name.startsWith("playwright@"))
if (entry === undefined) throw new Error("Playwright is not installed.")
const { default: playwright } = await import(
  join(store, entry, "node_modules/playwright/index.js")
)

let browser
try {
  for (const name of engines) {
    browser = await playwright[name].launch({
      ...(name === "chromium" && process.env.EXPERIMENTS_CHROMIUM_EXECUTABLE
        ? { executablePath: process.env.EXPERIMENTS_CHROMIUM_EXECUTABLE }
        : {}),
    })
    const window = await browser.newPage({ viewport: { width: 1100, height: 900 } })
    window.setDefaultTimeout(10_000)
    const errors = []
    window.on("pageerror", (error) => errors.push(error.message))
    window.on("console", (message) => {
      // Chromium's word on a field that takes the focus in a frame nobody pressed yet.
      const unpressed = message.text().includes("focus-without-user-activation")
      if (message.type() === "error" && !unpressed) errors.push(message.text())
    })
    // Before the examples' own times: nothing in an experiment predates it.
    await window.clock.install({ time: "2026-01-05T09:00:00Z" })
    await window.goto(`http://127.0.0.1:${server.address().port}`)
    await window.evaluate(host, {
      html: page,
      examples,
      client: String(client),
    })
    const app = window.frameLocator("iframe")
    const press = (label) => app.getByRole("button", { name: label, exact: true }).click()

    /** Presses what opens a panel, and presses it again to close it. */
    const twice = async (label, panel) => {
      for (const there of [true, false, true, false]) {
        await app.getByRole("button", { name: label }).click()
        const is = await app.getByRole("dialog", { name: panel }).isVisible()
        if (is !== there) throw new Error(`${panel} is open: ${is}, not ${there}.`)
      }
    }
    const goal = app.getByRole("heading", { name: "What should get better?" })

    await goal.waitFor()
    const look = await app.locator("body").evaluate((body) => ({
      mode: body.dataset.nessaMode,
      background: getComputedStyle(body).backgroundColor,
    }))
    if (look.mode !== "dark" || look.background !== "rgb(1, 2, 3)")
      throw new Error(`Nessa's look is not the page's: ${JSON.stringify(look)}`)
    await app
      .getByRole("textbox", { name: "The goal" })
      .fill("Answer more questions correctly.")
    await app.getByRole("button", { name: /^Led by/ }).click()
    await app.getByRole("button", { name: "Led by: Big 5" }).waitFor()
    await press("Start")
    await app
      .getByRole("region", { name: examples.folder.text })
      .getByRole("button", { name: "Choose a folder" })
      .click()
    await app.getByRole("button", { name: /^Plan: / }).click()
    await window.waitForFunction(
      (artifact) => globalThis.opened?.artifactId === artifact,
      examples.document.artifact,
    )
    await app.getByRole("button", { name: "Folder: /code/app" }).waitFor()
    await twice(/^Helpers: /, "Helpers")
    await twice(/^When it stops: /, "When it stops")
    await app.getByRole("button", { name: /: On this computer$/ }).click()
    await app
      .getByRole("radio", { name: /computer in the cloud|rented computer|Boat/ })
      .click()
    await app.getByRole("combobox", { name: "Size" }).waitFor()
    for (const width of [340, 1100]) {
      await window.setViewportSize({ width, height: 900 })
      const values = await app.locator(".rent .line > :last-child").evaluateAll((all) =>
        all.map((each) => {
          const { left, width } = each.getBoundingClientRect()
          return `${Math.round(left)}+${Math.round(width)}`
        }),
      )
      if (values.length !== 3 || new Set(values).size !== 1)
        throw new Error(`The values are not in one column: ${values.join(", ")}`)
    }
    await press("Use Boat")
    await app.getByRole("button", { name: /: On a rented computer$/ }).waitFor()
    if (await window.evaluate(() => globalThis.machines.size))
      throw new Error("A machine was rented before the plan was approved.")
    await press("Rent and start")

    await app.getByText(examples.note.text).waitFor()
    const piece = app.frameLocator("iframe").last()
    await piece.getByText(examples.run.saw.answer).waitFor()
    await press("Chat")
    await window.waitForFunction(
      () =>
        globalThis.opened?.kind === "session" &&
        [...globalThis.held.values()].some(
          ({ json }) => JSON.parse(json).chat === globalThis.opened.sessionId,
        ),
    )
    await app.getByText("1 thing an agent wrote can't be shown").click()
    await press("Ask the lead to fix them")
    await app.getByText(/can't be shown/).waitFor({ state: "detached" })
    await app.getByRole("tab", { name: /Runs/ }).click()
    await press("Show run 2")
    await press("Open run 2")
    await app.getByRole("heading", { name: examples.run.summary }).waitFor()
    await press("Answer more questions correctly")

    await press("Stop")
    await press("Stop it")
    await app.getByText(/^Finished/).waitFor()
    if (await window.evaluate(() => [...globalThis.turns.values()].some(Boolean)))
      throw new Error("An agent still works after the stop.")
    if (await window.evaluate(() => globalThis.machines.size))
      throw new Error("Its machine still runs after the stop.")
    if (await app.getByRole("button", { name: /Delete/ }).count())
      throw new Error("An experiment's page has a delete button.")

    await window.evaluate(() => globalThis.show("settings"))
    await app.getByLabel("Told to every new experiment").fill("Never push to main.")
    await window.clock.runFor(600)
    await app.getByText("Saved").waitFor()
    await window.evaluate(() => globalThis.show())
    const order = app.getByRole("combobox", { name: "Order" })
    for (const open of ["true", "false", "true", "false"]) {
      await order.click()
      const is = await order.getAttribute("aria-expanded")
      if (is !== open) throw new Error(`The menu's open state is ${is}, not ${open}.`)
    }
    await app.getByRole("button", { name: /^More: / }).click()
    await app.getByRole("menuitem", { name: "Delete" }).click()
    await press("Delete")
    await goal.waitFor()
    const left = await window.evaluate(() => [...globalThis.held.keys()])
    if (left.join() !== "settings") throw new Error(`Left behind: ${left.join()}`)
    if (errors.length > 0) throw new Error(errors.join("\n"))
    await browser.close()
    browser = undefined
    console.log(`${name}: passed`)
  }
} finally {
  await browser?.close()
  server.close()
}
