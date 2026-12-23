/**
 * The page's side of Nessa. Nessa puts its own client into the page as
 * `window.nessa` before anything here runs, so a call this page makes is the
 * call Nessa's own apps make, as the plugin and within what the person allowed.
 */

/** A page of the plugin's records, after `cursor` when one is given. */
export interface RecordCursor {
  readonly revision: number
  readonly deletions: number
}

export interface NewChat {
  readonly conversationId: string
  readonly channelId: string
  readonly approvalMode: "auto"
  readonly agent?: string
  readonly model?: string
}

/** The part of `NessaPage` (`@nessa/client` in nessalabs/nessa-agent) used here. */
export interface Nessa {
  readonly client: {
    readonly appRecords: {
      list(params?: { readonly after?: RecordCursor }): Promise<unknown>
      read(params: { readonly key: string }): Promise<{ readonly record?: unknown }>
      write(params: {
        readonly key: string
        readonly json: string
        readonly ifRevision?: number
      }): Promise<{ readonly revision: number }>
      delete(params: { readonly key: string }): Promise<unknown>
    }
    readonly conversation: {
      list(): Promise<unknown>
      read(conversationId: string): Promise<unknown>
    }
    stopThread(
      conversationId: string,
      turn: { readonly executionId: string },
    ): Promise<unknown>
    createThread(chat: NewChat): Promise<unknown>
    sendMessage(
      conversationId: string,
      text: string,
      ids: { readonly requestId: string; readonly executionId: string },
    ): Promise<unknown>
  }
  /** The code a call was refused with, whichever error it rejected with. */
  refusal(cause: unknown): string | undefined
  readonly theme: "light" | "dark"
  /** The page's own project, once Nessa has read it, then each change. */
  onContext(handler: (context: { readonly projectId?: string }) => void): () => void
  open(what: { readonly kind: "chat"; readonly conversationId: string }): Promise<unknown>
}

declare global {
  interface Window {
    /** Absent in a Nessa from before pages were given its client. */
    readonly nessa?: Nessa
  }
}

const said: Readonly<Record<string, string>> = {
  forbidden: "Nessa doesn't allow this. Check what Experiments may do in Settings.",
  app_unavailable: "Experiments isn't set up yet.",
  app_session_closed: "Nessa closed the connection. Try again.",
  unavailable: "Nessa isn't ready. Try again.",
  too_many_requests: "Nessa is busy. Try again.",
  not_found: "The agent's chat was deleted.",
  conversation_not_found: "The agent's chat was deleted.",
  conversation_deleted: "The agent's chat was deleted.",
  app_records_full: "There is no room for more. Delete an experiment you no longer need.",
  app_record_conflict: "This was changed in another window. Go back and open it again.",
  app_limit_reached: "Too many experiments are running. Try again when one ends.",
  agent_not_configured:
    "That agent isn't set up in Nessa. Set it up there, or make a new experiment with another.",
}

/** A refusal in words a person can act on. */
export function refusalText(code: string | undefined): string {
  if (code === undefined) return "Something went wrong. Try again."
  return Object.hasOwn(said, code)
    ? (said[code] ?? code)
    : `Nessa refused this (${code}).`
}
