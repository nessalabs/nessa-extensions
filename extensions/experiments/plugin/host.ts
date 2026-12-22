/**
 * The page's side of Nessa's plugin bridge. A page has no network and no
 * credential: it posts `nessa/call` and Nessa makes the call as the plugin,
 * within what the person allowed. An answer is a result or a refusal's code.
 */

export type HostPort = Pick<Window, "postMessage">

/** Why Nessa refused a call: its code, such as `forbidden` or `app_record_conflict`. */
export class Refusal extends Error {
  readonly code: string
  constructor(code: string) {
    super(code)
    this.name = "Refusal"
    this.code = code
  }
}

export interface Host {
  call(method: string, params: unknown): Promise<unknown>
  /** Shows one of the plugin's own chats in the person's window. */
  openChat(conversationId: string): Promise<unknown>
  /** The plugin's own project, once Nessa has said which. */
  project(): string | undefined
  onProject(listener: () => void): () => void
}

function isObject(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

/**
 * Connects `self` to the window that holds it. Only messages from `parent`
 * are read: a page Nessa mounts is framed by Nessa alone.
 */
export function connect(self: Window, parent: Window): Host {
  let asked = 0
  let project: string | undefined
  const listeners = new Set<() => void>()
  const waiting = new Map<
    number,
    { resolve: (result: unknown) => void; reject: (cause: Refusal) => void }
  >()
  self.addEventListener("message", (event: MessageEvent<unknown>) => {
    const message = event.data
    if (event.source !== parent || !isObject(message) || message.jsonrpc !== "2.0") return
    if (message.method === "nessa/app-context") {
      if (!isObject(message.params) || typeof message.params.projectId !== "string")
        return
      project = message.params.projectId
      for (const listener of listeners) listener()
      return
    }
    if (typeof message.id !== "number") return
    const call = waiting.get(message.id)
    if (call === undefined) return
    waiting.delete(message.id)
    if (Object.hasOwn(message, "result")) call.resolve(message.result)
    else
      call.reject(
        new Refusal(
          isObject(message.error) && typeof message.error.message === "string"
            ? message.error.message
            : "unavailable",
        ),
      )
  })
  // The frame's own origin is opaque, and so is what holds it: "*" is the
  // only target there is, and nothing secret is ever sent.
  parent.postMessage({ jsonrpc: "2.0", method: "nessa/ready" }, "*")
  const ask = (method: string, params: unknown) =>
    new Promise<unknown>((resolve, reject) => {
      asked += 1
      waiting.set(asked, { resolve, reject })
      parent.postMessage({ jsonrpc: "2.0", id: asked, method, params }, "*")
    })
  return {
    call: (method, params) => ask("nessa/call", { method, params }),
    openChat: (conversationId) => ask("nessa/open", { kind: "chat", conversationId }),
    project: () => project,
    onProject: (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
  }
}

const said: Readonly<Record<string, string>> = {
  forbidden: "Nessa doesn't allow this. Check what Experiments may do in Settings.",
  app_unavailable: "Experiments isn't set up yet.",
  app_session_closed: "Nessa closed the connection. Try again.",
  unavailable: "Nessa isn't ready. Try again.",
  too_many_requests: "Nessa is busy. Try again.",
  app_records_full: "There is no room for more. Delete an experiment you no longer need.",
  app_record_conflict: "This was changed in another window. Go back and open it again.",
  app_limit_reached: "Too many experiments are running. Try again when one ends.",
  agent_not_configured: "That agent isn't set up in Nessa. Choose another in Settings.",
}

/** A refusal in words a person can act on. */
export function refusalText(cause: unknown): string {
  if (!(cause instanceof Refusal)) return "Something went wrong. Try again."
  return Object.hasOwn(said, cause.code)
    ? (said[cause.code] ?? cause.code)
    : `Nessa refused this (${cause.code}).`
}
