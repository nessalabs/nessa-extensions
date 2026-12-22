/**
 * node extensions/experiments/verification/plugin.mjs [--browser chromium|webkit]
 *
 * Node 24, after pnpm build. Drives the built plugin page through its own
 * bridge, in a frame sandboxed as Nessa's is: settings, making an experiment,
 * its chat opened, records arriving while it is open, a record repaired, and deleting it. The
 * host here answers `nessa/call` from memory and plays the agent; it stands
 * for the bridge's messages, not for Nessa's rules. Both engines run unless
 * one is named, and a missing one fails the run.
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

/** Runs in the host window: Nessa's side of the bridge, and the agent. */
function host({ html, examples }) {
  const held = new Map()
  let revision = 0
  let deletions = 0
  const write = (key, value, conversationId) => {
    revision += 1
    held.set(key, { key, json: JSON.stringify(value), revision, conversationId })
    return { revision }
  }
  const agent = (chat, text) => {
    const [about] = [...held.values()].filter((each) => each.key.endsWith("/about"))
    const at = about.key.slice(0, -"about".length)
    if (text.startsWith("Some records you wrote")) {
      write(`${at}runs/2`, { ...examples.run, outcome: "rejected" }, chat)
      return
    }
    setTimeout(() => write(`${at}plan`, examples.plan, chat), 500)
    setTimeout(() => {
      write(`${at}agents/a1`, examples.agent, chat)
      write(`${at}runs/1`, examples.run, chat)
      write(`${at}runs/2`, { outcome: "won", summary: "A" }, chat)
      write(`${at}notes/1`, examples.note, chat)
    }, 2_500)
  }
  const answers = {
    "record.list": ({ after }) => {
      const restarted = after !== undefined && after.deletions !== deletions
      const from = after === undefined || restarted ? 0 : after.revision
      return {
        records: [...held.values()].filter((each) => each.revision > from),
        cursor: { revision, deletions },
        more: false,
        restarted,
      }
    },
    "record.write": ({ key, json, ifRevision }) => {
      if (ifRevision !== undefined && ifRevision !== (held.get(key)?.revision ?? 0))
        throw new Error("app_record_conflict")
      return write(key, JSON.parse(json))
    },
    "record.read": ({ key }) => ({ record: held.get(key) }),
    "record.delete": ({ key }) => {
      const deleted = held.delete(key)
      if (deleted) deletions += 1
      return { deleted }
    },
    "conversation.create": () => ({}),
    "conversation.send": ({ conversationId, text }) => {
      agent(conversationId, text)
      return {}
    },
  }
  window.held = held
  const frame = document.createElement("iframe")
  frame.setAttribute("sandbox", "allow-scripts")
  frame.style.cssText = "width:100%;height:860px;border:0"
  const say = (message) =>
    frame.contentWindow.postMessage({ jsonrpc: "2.0", ...message }, "*")
  window.addEventListener("message", ({ source, data }) => {
    if (source !== frame.contentWindow) return
    if (data.method === "nessa/ready")
      say({ method: "nessa/app-context", params: { projectId: "ch_verify" } })
    if (data.method === "nessa/open") {
      window.opened = data.params
      say({ id: data.id, result: {} })
    }
    if (data.method !== "nessa/call") return
    try {
      say({ id: data.id, result: answers[data.params.method](data.params.params) })
    } catch (cause) {
      say({ id: data.id, error: { code: -32000, message: cause.message } })
    }
  })
  frame.srcdoc =
    '<style id="nessa-host-tokens">:root{color-scheme:dark;--background:rgb(1, 2, 3)}</style>' +
    html
  document.body.append(frame)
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
      if (message.type() === "error") errors.push(message.text())
    })
    // Before the examples' own times: nothing in an experiment predates it.
    await window.clock.install({ time: "2026-01-05T09:00:00Z" })
    await window.goto(`http://127.0.0.1:${server.address().port}`)
    await window.evaluate(host, { html: page, examples })
    const app = window.frameLocator("iframe")
    const press = (label) => app.getByRole("button", { name: label, exact: true }).click()

    await app.getByText("No experiments yet").waitFor()
    const look = await app.locator(".plugin").evaluate((plugin) => ({
      mode: document.body.dataset.nessaMode,
      background: getComputedStyle(plugin).backgroundColor,
    }))
    if (look.mode !== "dark" || look.background !== "rgb(1, 2, 3)")
      throw new Error(`Nessa's look is not the page's: ${JSON.stringify(look)}`)
    await press("Settings")
    await app.getByLabel(/Instructions for every/).fill("Never push to main.")
    await press("Save")
    await app.getByText("Saved").waitFor()
    await press("Back")

    await press("New experiment")
    await app.getByLabel(/What to improve/).fill("More cases pass.")
    await app.getByLabel("Name").fill("Raise the pass rate")
    await app.getByLabel("Name").press("Enter")
    await app.getByText(/The agent is planning/).waitFor()

    await press("Open chat")
    await window.waitForFunction(
      () =>
        globalThis.opened?.kind === "chat" &&
        typeof globalThis.opened.conversationId === "string" &&
        globalThis.opened.conversationId !== "" &&
        [...globalThis.held.values()].some(
          ({ json }) => JSON.parse(json).chat === globalThis.opened.conversationId,
        ),
    )
    await press("Delete experiment")
    await app.getByRole("tab", { name: "Overview" }).waitFor()
    await press("Keep")
    await app.getByText(examples.note.text).waitFor()
    await app.getByText("1 record can't be shown").click()
    await press("Ask the agent to fix them")
    await app.getByText("1 record can't be shown").waitFor({ state: "detached" })
    await app.getByRole("tab", { name: "Runs" }).click()
    await app.getByRole("button", { name: /^Run 2\b/ }).waitFor()

    await press("Back to all experiments")
    await app.getByRole("button", { name: /Raise the pass rate.*2 runs/ }).click()
    await press("Delete experiment")
    await press("Delete")
    await app.getByText("No experiments yet").waitFor()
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
