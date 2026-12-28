/**
 * The page's side of Nessa. Nessa puts its own client into the page as
 * `window.nessa` before anything here runs, so a call this page makes is the
 * call Nessa's own apps make, as the plugin and within what the person allowed.
 */

/** A page of the plugin's records, after a place when one is given. */
export interface RecordCursor {
  readonly revision: number
  readonly deletions: number
}

export interface NewChat {
  readonly sessionId: string
  readonly projectId: string
  readonly approvalMode: "auto"
  readonly agent?: string
  readonly model?: string
}

/** A tab beside the page: the page once more, at a place it names, or a document. */
export type Tab =
  | { readonly kind: "view"; readonly at: string; readonly title: string }
  | {
      readonly kind: "artifact"
      readonly sessionId: string
      readonly artifactId: string
    }

/** A model as the person picked it in Nessa's own list. */
export interface PickedModel {
  readonly provider: string
  readonly modelId: string
  readonly level?: string
  readonly name: string
  readonly agent: string
}

export interface PickedFolder {
  readonly machine: string
  readonly machineName: string
  readonly path: string
}

export interface MachineGroup {
  readonly cloud: string
  readonly group: string
}

/** Renting machines. A Nessa from before it rented any has none or not all of these. */
export interface Compute {
  listComputeAccounts(): Promise<unknown>
  listComputePrices(): Promise<unknown>
  listComputeOffers(params: { readonly cloud: string }): Promise<unknown>
  getComputeGroup(params: MachineGroup): Promise<unknown>
  listComputeGroups(params: { readonly cloud: string }): Promise<unknown>
  startComputeGroup(
    params: MachineGroup & {
      readonly size: number
      readonly shape: string
      readonly seconds: number
    },
  ): Promise<unknown>
  stopComputeGroup(params: MachineGroup): Promise<unknown>
}

const computeCalls = [
  "listComputeAccounts",
  "listComputePrices",
  "listComputeOffers",
  "getComputeGroup",
  "listComputeGroups",
  "startComputeGroup",
  "stopComputeGroup",
] as const satisfies readonly (keyof Compute)[]

/** The calls that rent machines, when this Nessa has every one of them. */
export function computeOf({ client }: Pick<Nessa, "client">): Compute | undefined {
  const { machines } = client
  return computeCalls.every((call) => machines?.[call] !== undefined)
    ? (machines as Compute)
    : undefined
}

/** Whether this Nessa has all the page needs. An older one lacks its pickers. */
export const isCurrent = (nessa: { readonly client: object }): boolean =>
  "sessions" in nessa.client && "pick" in nessa

/** The part of `NessaPage` (`@nessa/client` in nessalabs/nessa-agent) used here. */
export interface Nessa {
  readonly client: {
    readonly records: {
      list(params?: { readonly after?: RecordCursor }): Promise<unknown>
      get(params: { readonly key: string }): Promise<{ readonly record?: unknown }>
      set(params: {
        readonly key: string
        readonly json: string
        readonly ifRevision?: number
      }): Promise<{ readonly revision: number }>
      delete(params: { readonly key: string }): Promise<unknown>
    }
    readonly sessions: {
      list(): Promise<unknown>
      get(params: { readonly sessionId: string }): Promise<unknown>
      create(chat: NewChat): Promise<unknown>
      send(
        message: {
          readonly sessionId: string
          readonly turnId: string
          readonly text: string
          readonly attachments: []
          readonly files: []
        },
        options: { readonly requestId: string },
      ): Promise<unknown>
      stopTurn(turn: {
        readonly sessionId: string
        readonly turnId: string
      }): Promise<unknown>
    }
    readonly window?: { openTab(tab: Tab): Promise<unknown> }
    readonly machines?: Partial<Compute>
  }
  /** The code a call was refused with, whichever error it rejected with. */
  refusal(cause: unknown): string | undefined
  readonly theme: "light" | "dark"
  /** The page's own project, once Nessa has read it, then each change; and what its tab shows. */
  onContext(
    handler: (context: { readonly projectId?: string; readonly at?: string }) => void,
  ): () => void
  /** Asks the person with Nessa's own window, after a press. Null when they closed it. */
  pick(what: {
    readonly kind: "folder"
    readonly asks?: string
    readonly here: true
  }): Promise<PickedFolder | null>
  pick(what: {
    readonly kind: "model"
    readonly value?: Pick<PickedModel, "provider" | "modelId" | "level">
  }): Promise<PickedModel | null>
  /** Signs in to a provider or takes its key, in Nessa's own dialog: the page never sees it. */
  pick(what: {
    readonly kind: "account"
    readonly service: "boat" | "modal" | "lambda"
  }): Promise<{ readonly service: string } | null>
  open(what: { readonly kind: "session"; readonly sessionId: string }): Promise<unknown>
}

declare global {
  interface Window {
    /** Absent in a Nessa from before pages were given its client. */
    readonly nessa?: Nessa
  }
}

const said: Readonly<Record<string, string>> = {
  not_allowed: "Nessa doesn't allow this. Check what Experiments may do in Settings.",
  app_unavailable: "Experiments isn't set up yet.",
  app_session_closed: "Nessa closed the connection. Try again.",
  unavailable: "Nessa isn't ready. Try again.",
  too_many_requests: "Nessa is busy. Try again.",
  not_found: "The agent's chat was deleted.",
  session_not_found: "The agent's chat was deleted.",
  session_deleted: "The agent's chat was deleted.",
  record_limit_reached:
    "There is no room for more. Delete an experiment you no longer need.",
  revision_moved: "This was changed in another window. Try again.",
  plugin_limit_reached: "Too many experiments are running. Try again when one ends.",
  vault_locked: "Nessa is locked. Unlock it in its Settings, then try again.",
  compute_not_configured: "This Nessa can't rent machines.",
  compute_not_connected:
    "That account isn't connected any more. Connect it in Nessa's Settings, under Accounts.",
  compute_key_refused:
    "The provider refused the saved key. Connect the account again in Nessa's Settings.",
  compute_account_refused:
    "The provider refused your account. It may need a payment method, or a larger plan for this size.",
  compute_quota: "Your account may not run more machines right now.",
  compute_no_room:
    "There is no machine of this kind free right now. Try another, or wait.",
  compute_shape_not_offered:
    "The provider doesn't offer this machine any more. Pick another.",
  compute_unavailable: "The provider can't be reached. Try again.",
  compute_uncertain:
    "The provider did not say whether the machine started. Look in Nessa's Settings, under Accounts.",
  compute_left_running:
    "A machine may still be running. Look in Nessa's Settings, under Accounts.",
  app_tab_needs_press: "Press it once more.",
  app_pick_needs_press: "Press it once more.",
  app_pick_open: "Nessa's window is open already.",
  app_tabs_not_drawn: "Nessa can't show it here. Open its chat.",
  plugin_tabs_off:
    "Experiments may not open tabs. Turn that on in Nessa's Settings, under Plugins.",
  plugin_tab_not_its_own: "Nessa can't find it any more.",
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
