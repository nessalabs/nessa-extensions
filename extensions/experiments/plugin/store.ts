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
 * | A step's message arrived and its answer was lost | Asked again, it goes out under the same ids, so the agent hears it once |
 * | A limit is used up while the page is open | Its chats are stopped and `about` says why; a run under way has no score |
 * | Its agents come to rest with work left | The main one is asked to go on, once for each step of progress |
 * | An experiment is deleted while it starts | It stays deleted: its agent is not told of it when `about` is gone by then, and `about` is only written over the one that was read |
 * | An agent writes on after its experiment is deleted | What has no `about` is deleted too, whenever a read finds some |
 */
import {
  answering,
  approval,
  bytesOf,
  changing,
  continuing,
  maxMessageBytes,
  nudging,
  opening,
  planning,
  repairRequest,
  suggesting,
} from "./brief.ts"
import { chatsListed, openTurns, same } from "./chats.ts"
import { Refusal, refusalText, type Host } from "./host.ts"
import {
  entries,
  limitsOf,
  orphans,
  reachOf,
  root,
  type About,
  type Entry,
  type Helper,
  type Limits,
  type Question,
  type SetupStep,
} from "./notebook.ts"
import {
  emptyMirror,
  received,
  recordPage,
  written,
  type Mirror,
  type Records,
} from "./records.ts"
import { settingsKey, type Settings } from "./settings.ts"
import { chatsOf, experimentOf, limitHit, minutesOf, type Chats } from "./view.ts"

export interface Shown {
  readonly records: Records | undefined
  /** Which of the plugin's chats are at work, once Nessa has said. */
  readonly chats: Chats | undefined
  /** Why the last read failed, until one succeeds. */
  readonly trouble: string | undefined
}

export interface Timing {
  now(): number
  after(ms: number, run: () => void): () => void
  newId(): string
}

export interface NewExperiment {
  readonly goal: string
  readonly folder?: string
  /** What must not get worse. */
  readonly keep?: string
  readonly agent?: string
  readonly model?: string
}

export interface Created {
  readonly id: string
  readonly trouble: string | undefined
}

/** A question, and what the person says to it. */
export interface Answer {
  readonly question: Question
  readonly text: string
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
  /** Makes an experiment and gives its goal to the agent that leads it. */
  create(made: NewExperiment, settings: Settings): Promise<Created>
  start(entry: Entry, settings: Settings): Promise<void>
  /** Keeps who works on it, and goes on to the limits. */
  choose(entry: Entry, helpers: readonly Helper[]): Promise<void>
  /** Goes back to a step of making it. */
  back(entry: Entry, step: SetupStep): Promise<void>
  /** Keeps the limits and asks for the plan. */
  plan(entry: Entry, limits: Limits): Promise<void>
  answer(entry: Entry, answers: readonly Answer[]): Promise<void>
  changePlan(entry: Entry, part: string | undefined, text: string): Promise<void>
  approve(entry: Entry): Promise<void>
  /** Tells one of its agents something, in its own chat. */
  tell(entry: Entry, chat: string, text: string): Promise<void>
  suggest(entry: Entry, text: string): Promise<void>
  repair(entry: Entry): Promise<void>
  /** Changes the limits of one that is under way. */
  limit(entry: Entry, limits: Limits): Promise<void>
  /** Stops its agents, to go on later. */
  pause(entry: Entry): Promise<void>
  /** Stops its agents, and says it is over. */
  end(entry: Entry, why: string): Promise<void>
  /** Goes on after a pause, an end, or when its agents came to rest. */
  resume(entry: Entry): Promise<void>
  openChat(chat: string): Promise<void>
  remove(entry: Entry): Promise<void>
  /** Saves over the settings at `revision`, 0 for none; answers the new revision. */
  save(settings: Settings, revision: number): Promise<number>
}

const soon = 1_500
const latest = 30_000
/** How often the page asks which chats are at work. */
const chatsEvery = 4_000
/** How long agents may be at rest, after the last word to them, before they are asked to go on. */
const restingFor = 20_000

/** What stopping a turn answers when the turn had ended. */
const over = new Set(["not_found", "stale_execution", "execution_not_active"])

/** A name for an experiment: the first sentence of its goal. */
export function titleOf(goal: string): string {
  const [first = ""] = goal.trim().split(/[.!?](?=\s|$)|\n/)
  const title = first.trim() || goal.trim()
  return title.length > 70 ? `${title.slice(0, 67).trim()}…` : title
}

const tooLong = "This is too long to send. Say it in fewer words."

export function experimentStore(host: Host, timing: Timing): Store {
  let mirror: Mirror = emptyMirror
  let shown: Shown = { records: undefined, chats: undefined, trouble: undefined }
  let wait = soon
  let watching = 0
  let reading = false
  let again = false
  let swept: Records | undefined
  let cancel: (() => void) | undefined
  let looked = 0
  /** When each chat was last told something, by this page. */
  const told = new Map<string, number>()
  const busy = new Set<string>()
  const listeners = new Set<() => void>()

  const show = (change: Partial<Shown>) => {
    const next = { ...shown, ...change }
    if (
      next.records === shown.records &&
      next.chats === shown.chats &&
      next.trouble === shown.trouble
    )
      return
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
      await look()
      await keep()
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
    show({ records: mirror.shown })
    void read()
    return revision
  }

  const send = async (
    chat: string,
    text: string,
    requestId = timing.newId(),
    executionId = timing.newId(),
  ) => {
    if (bytesOf(text) > maxMessageBytes) throw new Failed(tooLong)
    await ask("conversation.send", {
      conversationId: chat,
      requestId,
      executionId,
      text,
      attachments: [],
      files: [],
    })
    told.set(chat, timing.now())
  }

  /**
   * Sends what a step says, under ids the step has for good: asked again after
   * its answer was lost, the message arrives once.
   */
  const once = async (made: About, step: string, text: string) => {
    try {
      await send(
        made.chat,
        text,
        `${made.requests.send}.${step}`,
        `${made.requests.execution}.${step}`,
      )
    } catch (cause) {
      if (!(cause instanceof Failed && cause.code === "submission_conflict")) throw cause
    }
  }

  /** Writes `about` over the one `entry` was read with. */
  const keepAbout = (entry: Entry, made: About) =>
    write(`${root}${entry.id}/about`, made, entry.aboutRevision)

  /** Runs one thing at a time on an experiment, so the page never acts on what it is changing. */
  const alone = async <Value>(
    entry: Entry,
    act: () => Promise<Value>,
  ): Promise<Value> => {
    if (busy.has(entry.id)) throw new Failed("One moment, then try again.")
    busy.add(entry.id)
    try {
      return await act()
    } finally {
      busy.delete(entry.id)
    }
  }

  const start = async (
    id: string,
    about: About,
    revision: number,
    settings: Settings,
  ) => {
    const channelId = host.project()
    if (channelId === undefined) throw new Failed("Experiments isn't set up yet.")
    const text = opening(id, about, settings.instructions)
    if (bytesOf(text) > maxMessageBytes) throw new Failed(tooLong)
    await ask("conversation.create", {
      conversationId: about.chat,
      requestId: timing.newId(),
      channelId,
      approvalMode: "auto",
      ...(about.agent === undefined ? {} : { agent: about.agent }),
      ...(about.model === undefined ? {} : { model: about.model }),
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

  /** Reads which chats are at work, while an experiment is under way. */
  const look = async () => {
    const under = entries(mirror.shown ?? new Map()).some(
      (entry) => entry.started && !entry.broken && entry.about.ended === undefined,
    )
    if (!under || watching === 0 || timing.now() - looked < chatsEvery) return
    looked = timing.now()
    const chats = chatsListed(await host.call("conversation.list", {}))
    if (chats !== undefined && !same(chats, shown.chats)) show({ chats })
  }

  /** Stops every turn that runs or waits in `chat`. */
  const stopChat = async (chat: string) => {
    for (const executionId of openTurns(
      await ask("conversation.read", { conversationId: chat }),
    ))
      try {
        await ask("conversation.stop", {
          conversationId: chat,
          requestId: timing.newId(),
          executionId,
        })
      } catch (cause) {
        // It ended by itself in between.
        if (!(cause instanceof Failed && over.has(cause.code ?? ""))) throw cause
      }
  }

  /** Stops its agents: the main one first, so that it hands out nothing more. */
  const halt = async (entry: Entry) => {
    for (const chat of chatsOf(entry))
      try {
        await stopChat(chat)
      } catch (cause) {
        // A helper's chat that was deleted, or that was never made, runs nothing.
        if (!(cause instanceof Failed && cause.code === "not_found")) throw cause
      }
    looked = 0
  }

  const spent = (entry: Entry) => minutesOf(entry, timing.now()) * 60_000

  const end = async (entry: Entry, why: string) => {
    await halt(entry)
    await keepAbout(entry, {
      ...entry.about,
      clock: { spent: spent(entry) },
      ended: { at: timing.now(), why },
    })
  }

  /**
   * What the page does by itself for an experiment that is under way: ends it
   * when a limit is used up or its main agent says so, and asks that agent to
   * go on when everyone came to rest with work left. It asks once for each
   * step of progress, so agents that get nowhere are left at rest. `about` is
   * written first and only over the one that was read, so of two windows one acts.
   */
  const keep = async () => {
    if (watching === 0) return
    for (const entry of entries(mirror.shown ?? new Map())) {
      const { about } = entry
      if (entry.broken || about.step !== undefined || about.ended !== undefined) continue
      if (about.clock?.since === undefined || busy.has(entry.id)) continue
      const experiment = experimentOf(entry, shown.chats, timing.now())
      const why = limitHit(experiment)
      const said = entry.finish?.text
      const reach = reachOf(entry)
      const quiet =
        experiment.state === "still" &&
        looked - Math.max(told.get(about.chat) ?? 0, about.clock.since) > restingFor
      try {
        if (why !== undefined) await alone(entry, () => end(entry, why))
        else if (said !== undefined) await alone(entry, () => end(entry, said))
        else if (quiet && reach > (about.nudged ?? 0))
          await alone(entry, async () => {
            await keepAbout(entry, { ...about, nudged: reach })
            await send(about.chat, nudging(entry.id, limitsOf(about)))
          })
      } catch {
        // Another window did it, or Nessa was busy: the next read looks again.
      }
    }
  }

  const under = async (part: string, entry: Entry, value: unknown) => {
    const base = `${root}${entry.id}/${part}/`
    const last = Math.max(
      0,
      ...entry.keys.flatMap((key) =>
        key.startsWith(base) ? [Number(key.slice(base.length)) || 0] : [],
      ),
    )
    await write(`${base}${last + 1}`, value, 0)
  }

  const heard = (entry: Entry, to: string, text: string) =>
    under("said", entry, { text, at: timing.now(), to })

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
      const { goal, ...rest } = made
      const about: About = {
        ...rest,
        title: titleOf(goal),
        goal,
        createdAt: timing.now(),
        chat: timing.newId(),
        requests: { send: timing.newId(), execution: timing.newId() },
        started: false,
        step: "team",
      }
      if (bytesOf(opening(id, about, settings.instructions)) > maxMessageBytes)
        throw new Failed(tooLong)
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
    choose: async (entry, helpers) => {
      await keepAbout(entry, { ...entry.about, helpers: [...helpers], step: "limits" })
    },
    back: async (entry, step) => {
      await keepAbout(entry, { ...entry.about, step })
    },
    plan: (entry, limits) =>
      alone(entry, async () => {
        const made: About = { ...entry.about, limits, step: "plan" }
        await once(made, `plan.${entry.aboutRevision}`, planning(entry.id, made, limits))
        await keepAbout(entry, made)
      }),
    answer: (entry, answers) =>
      alone(entry, async () => {
        const [first] = answers
        if (first === undefined) return
        const { chat = entry.about.chat } = first.question
        const step = answers.map((each) => each.question.number).join("-")
        await send(
          chat,
          answering(answers),
          `${entry.about.requests.send}.answers.${step}`,
          `${entry.about.requests.execution}.answers.${step}`,
        )
        for (const { question, text } of answers)
          await write(`${root}${entry.id}/answers/${question.number}`, {
            text,
            at: timing.now(),
          })
      }),
    changePlan: async (entry, part, text) => {
      await send(entry.about.chat, changing(entry.id, part, text))
      await heard(entry, entry.about.chat, text)
    },
    approve: (entry) =>
      alone(entry, async () => {
        const { step: _done, ...about } = entry.about
        const limits = limitsOf(about)
        await once(
          about,
          `approve.${entry.documentRevision}`,
          approval(entry.id, about, limits),
        )
        const now = timing.now()
        await keepAbout(entry, {
          ...about,
          approvedAt: now,
          clock: { spent: 0, since: now },
        })
      }),
    tell: async (entry, chat, text) => {
      await send(chat, text)
      await heard(entry, chat, text)
    },
    suggest: async (entry, text) => {
      await send(entry.about.chat, suggesting(text))
      await heard(entry, entry.about.chat, text)
    },
    repair: (entry) => send(entry.about.chat, repairRequest(entry.problems)),
    limit: (entry, limits) =>
      alone(entry, async () => {
        const { runs: _old, ...about } = entry.about
        await keepAbout(entry, { ...about, limits })
      }),
    pause: (entry) =>
      alone(entry, async () => {
        await halt(entry)
        await keepAbout(entry, { ...entry.about, clock: { spent: spent(entry) } })
      }),
    end: (entry, why) => alone(entry, () => end(entry, why)),
    resume: (entry) =>
      alone(entry, async () => {
        const { ended: _over, ...about } = entry.about
        if (entry.finish !== undefined)
          await ask("record.delete", { key: `${root}${entry.id}/finish` })
        await send(about.chat, continuing(limitsOf(about)))
        await keepAbout(entry, {
          ...about,
          clock: { spent: spent(entry), since: timing.now() },
        })
        looked = 0
      }),
    openChat: async (chat) => {
      try {
        await inWords(host.openChat(chat))
      } catch (cause) {
        throw cause instanceof Failed && cause.code === "not_found"
          ? new Failed(
              "Nessa doesn't list this chat. If it was just started, try again; otherwise it was deleted.",
            )
          : cause
      }
    },
    remove: async (entry) => {
      if (entry.started && !entry.broken && entry.about.ended === undefined)
        await alone(entry, () => halt(entry))
      for (const key of entry.keys) await ask("record.delete", { key })
      void read()
    },
    save: (settings, revision) => write(settingsKey, settings, revision),
  }
}
