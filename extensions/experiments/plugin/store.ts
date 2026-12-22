/**
 * The page's one copy of its records, and what it asks Nessa to do with
 * them. `watch` reads what changed since the last read, again and again,
 * while the page is on screen. A write is held once Nessa has answered it, at
 * the revision Nessa gave it, so what is done next never uses what it replaced.
 *
 * | Event | Result |
 * | --- | --- |
 * | A read fails | What is held stays shown, with why; the next read is tried later, up to 30 s |
 * | A write lands | It is shown, and a read starts at once |
 * | Settings were saved elsewhere since they were opened | The save is refused, and the other one stays |
 * | The page is hidden | Reads stop; showing it reads at once |
 * | Creating stops part way | `about` is there and not started; starting again names the same chat and the same message, so nothing is made twice. Making the chat is asked anew each time: Nessa keeps a refused ask, and would answer it the same way |
 * | A delete stops part way | `about` goes last, so the experiment is still listed and can be deleted again |
 * | An experiment is deleted while it starts | It stays deleted: its agent is not told of it when `about` is gone by then, and `about` is only written over the one that was read |
 * | An agent writes on after its experiment is deleted | What has no `about` is deleted too, whenever a read finds some |
 */
import { bytesOf, brief, maxMessageBytes, repairRequest } from "./brief.ts"
import { Refusal, refusalText, type Host } from "./host.ts"
import { orphans, root, type About, type Entry } from "./notebook.ts"
import {
  emptyMirror,
  received,
  recordPage,
  written,
  type Mirror,
  type Records,
} from "./records.ts"
import { settingsKey, type Settings } from "./settings.ts"

export interface Shown {
  readonly records: Records | undefined
  /** Why the last read failed, until one succeeds. */
  readonly trouble: string | undefined
}

export interface Timing {
  now(): number
  after(ms: number, run: () => void): () => void
  newId(): string
}

export interface NewExperiment {
  readonly title: string
  readonly goal: string
  readonly folder?: string
  readonly runs: number
}

export interface Created {
  readonly id: string
  readonly trouble: string | undefined
}

/** What a person asked for could not be done, in words for them. */
export class Failed extends Error {
  /** Nessa's code, when it was Nessa that refused. */
  readonly code: string | undefined
  constructor(said?: string, code?: string) {
    super(said)
    this.name = "Failed"
    this.code = code
  }
}

/** What to say about `cause`: its own words when it has some for a person. */
export function failureText(cause: unknown): string {
  return cause instanceof Failed && cause.message !== ""
    ? cause.message
    : refusalText(cause)
}

export interface Store {
  shown(): Shown
  subscribe(listener: () => void): () => void
  watch(): () => void
  /** Makes an experiment and starts its agent. `trouble` says why it did not start. */
  create(made: NewExperiment, settings: Settings): Promise<Created>
  start(entry: Entry, settings: Settings): Promise<void>
  tell(entry: Entry): Promise<void>
  openChat(entry: Entry): Promise<void>
  remove(entry: Entry): Promise<void>
  /** Saves over the settings at `revision`, 0 for none; answers the new revision. */
  save(settings: Settings, revision: number): Promise<number>
}

const soon = 1_500
const latest = 30_000

/** The first message for `about`, or nothing when it is too long to send. */
export function firstMessage(
  id: string,
  about: About,
  settings: Settings,
): string | undefined {
  const message = brief({
    id,
    title: about.title,
    goal: about.goal,
    runs: about.runs ?? settings.runs,
    instructions: settings.instructions,
    ...(about.folder === undefined ? {} : { folder: about.folder }),
  })
  return bytesOf(message) <= maxMessageBytes ? message : undefined
}

export function experimentStore(host: Host, timing: Timing): Store {
  let mirror: Mirror = emptyMirror
  let shown: Shown = { records: undefined, trouble: undefined }
  let wait = soon
  let watching = 0
  let reading = false
  let again = false
  let swept: Records | undefined
  let cancel: (() => void) | undefined
  const listeners = new Set<() => void>()

  const show = (next: Shown) => {
    if (next.records === shown.records && next.trouble === shown.trouble) return
    shown = next
    for (const listener of listeners) listener()
  }

  /** Deletes what a deleted experiment's agent wrote since. */
  const sweep = async () => {
    if (mirror.shown === undefined || mirror.shown === swept) return
    swept = mirror.shown
    try {
      for (const key of orphans(swept)) await host.call("record.delete", { key })
    } catch {
      // Nobody asked for this and nothing shows it: the next read tries again.
      swept = undefined
    }
  }

  const read = async () => {
    if (reading) {
      again = true
      return
    }
    cancel?.()
    cancel = undefined
    reading = true
    try {
      let more = true
      while (more && watching > 0) {
        again = false
        const answer = await host.call(
          "record.list",
          mirror.cursor === undefined ? {} : { after: mirror.cursor },
        )
        const page = recordPage(answer)
        if (page === undefined) throw new Failed()
        mirror = received(mirror, page)
        show({ records: mirror.shown, trouble: undefined })
        more = page.more || again
      }
      wait = soon
      await sweep()
    } catch (cause) {
      show({ records: mirror.shown, trouble: refusalText(cause) })
      wait = Math.min(wait * 2, latest)
    } finally {
      reading = false
      if (watching > 0) cancel = timing.after(wait, () => void read())
    }
  }

  const inWords = async (asked: Promise<unknown>) => {
    try {
      return await asked
    } catch (cause) {
      throw new Failed(
        refusalText(cause),
        cause instanceof Refusal ? cause.code : undefined,
      )
    }
  }

  const ask = (method: string, params: unknown) => inWords(host.call(method, params))

  const write = async (key: string, value: unknown, ifRevision?: number) => {
    const answer = (await ask("record.write", {
      key,
      json: JSON.stringify(value),
      ...(ifRevision === undefined ? {} : { ifRevision }),
    })) as { readonly revision?: unknown } | null
    const revision = answer?.revision
    if (typeof revision !== "number") throw new Failed()
    mirror = written(mirror, { key, value, revision })
    show({ records: mirror.shown, trouble: shown.trouble })
    void read()
    return revision
  }

  const send = (chat: string, text: string, requestId: string, executionId: string) =>
    ask("conversation.send", {
      conversationId: chat,
      requestId,
      executionId,
      text,
      attachments: [],
      files: [],
    })

  const start = async (
    id: string,
    about: About,
    revision: number,
    settings: Settings,
  ) => {
    const channelId = host.project()
    if (channelId === undefined) throw new Failed("Experiments isn't set up yet.")
    const text = firstMessage(id, about, settings)
    if (text === undefined)
      throw new Failed("This is too long to send. Shorten the goal or the instructions.")
    await ask("conversation.create", {
      conversationId: about.chat,
      requestId: timing.newId(),
      channelId,
      approvalMode: "auto",
      ...(settings.agent === undefined ? {} : { agent: settings.agent }),
    })
    const read = (await ask("record.read", { key: `${root}${id}/about` })) as {
      readonly record?: unknown
    } | null
    if (read?.record === undefined || read.record === null)
      throw new Failed("This experiment was deleted.")
    try {
      await send(about.chat, text, about.requests.send, about.requests.execution)
    } catch (cause) {
      // The same ids with other words: the first message did arrive, and only
      // its answer was lost before the settings changed.
      if (!(cause instanceof Failed && cause.code === "submission_conflict")) throw cause
    }
    try {
      await write(`${root}${id}/about`, { ...about, started: true }, revision)
    } catch (cause) {
      // Deleted, or started from another window, since it was read.
      if (!(cause instanceof Failed && cause.code === "app_record_conflict")) throw cause
    }
  }

  return {
    shown: () => shown,
    subscribe: (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    watch: () => {
      watching += 1
      void read()
      let ended = false
      return () => {
        if (ended) return
        ended = true
        watching -= 1
        if (watching > 0) return
        cancel?.()
        cancel = undefined
      }
    },
    create: async (made, settings) => {
      const id = timing.newId().slice(0, 8)
      const about: About = {
        title: made.title,
        goal: made.goal,
        createdAt: timing.now(),
        chat: timing.newId(),
        requests: {
          send: timing.newId(),
          execution: timing.newId(),
        },
        runs: made.runs,
        started: false,
        ...(made.folder === undefined ? {} : { folder: made.folder }),
      }
      if (firstMessage(id, about, settings) === undefined)
        throw new Failed(
          "This is too long to send. Shorten the goal or the instructions.",
        )
      const revision = await write(`${root}${id}/about`, about, 0)
      try {
        await start(id, about, revision, settings)
      } catch (cause) {
        return { id, trouble: failureText(cause) }
      }
      return { id, trouble: undefined }
    },
    start: (entry, settings) =>
      start(entry.id, entry.about, entry.aboutRevision, settings),
    tell: async (entry) => {
      await send(
        entry.about.chat,
        repairRequest(entry.problems),
        timing.newId(),
        timing.newId(),
      )
    },
    openChat: async (entry) => {
      try {
        await inWords(host.openChat(entry.about.chat))
      } catch (cause) {
        throw cause instanceof Failed && cause.code === "not_found"
          ? new Failed(
              "Nessa doesn't list this chat. If it was just started, try again; otherwise it was deleted.",
            )
          : cause
      }
    },
    remove: async (entry) => {
      for (const key of entry.keys) await ask("record.delete", { key })
      void read()
    },
    save: (settings, revision) => write(settingsKey, settings, revision),
  }
}
