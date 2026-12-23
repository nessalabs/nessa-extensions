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
 * | A person's step is saved, then its message can't be sent | `about` owes it; it goes out later under the same ids, so the agent hears it once |
 * | The message was sent while another window paused or ended it | What it woke is stopped again |
 * | A limit is used up while the page is open | Its chats are stopped and `about` says why; a run under way has no score |
 * | An automatic stop is refused | It says so, and tries again |
 * | An agent wrote over `about` | It can only be deleted, which stops every chat known to be its own |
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
  relimited,
  repairRequest,
  suggesting,
} from "./brief.ts"
import { chatsListed, hasTurn, openTurns, same, unclaimed } from "./chats.ts"
import { refusalText, type Nessa } from "./host.ts"
import {
  aboutRead,
  entries,
  limitsOf,
  orphans,
  reachOf,
  root,
  type About,
  type Entry,
  type Helper,
  type Limits,
  type Owed,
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
  /** What the page could not do by itself, by experiment, until it can. */
  readonly stuck: ReadonlyMap<string, string>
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
    : refusalText(undefined)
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
const over = new Set([
  "not_found",
  "conversation_not_found",
  "conversation_deleted",
  "stale_execution",
  "execution_not_active",
])

/** What asking for a chat answers when it was deleted, or never made. */
const gone = new Set(["not_found", "conversation_not_found", "conversation_deleted"])

const refusedWith = (cause: unknown, codes: ReadonlySet<string>) =>
  cause instanceof Failed && codes.has(cause.code ?? "")

/** How long a chat takes at most to be known here as another experiment's. */
const claimedWithin = 5_000

/** A name for an experiment: the first sentence of its goal. */
export function titleOf(goal: string): string {
  const [first = ""] = goal.trim().split(/[.!?](?=\s|$)|\n/)
  const title = first.trim() || goal.trim()
  return title.length > 70 ? `${title.slice(0, 67).trim()}…` : title
}

const tooLong = "This is too long to send. Say it in fewer words."

export function experimentStore(nessa: Nessa, timing: Timing): Store {
  const { appRecords: records } = nessa.client
  let project: string | undefined
  nessa.onContext((context) => {
    project = context.projectId
  })
  let mirror: Mirror = emptyMirror
  let shown: Shown = {
    records: undefined,
    chats: undefined,
    trouble: undefined,
    stuck: new Map(),
  }
  let wait = soon
  let watching = 0
  let reading = false
  let again = false
  let swept: Records | undefined
  let cancel: (() => void) | undefined
  let looked = 0
  /** When each chat was last told something, by this page. */
  const told = new Map<string, number>()
  /** When each experiment's owed message was last tried. */
  const tried = new Map<string, number>()
  const busy = new Set<string>()
  const listeners = new Set<() => void>()

  const show = (change: Partial<Shown>) => {
    const next = { ...shown, ...change }
    if (
      next.records === shown.records &&
      next.chats === shown.chats &&
      next.trouble === shown.trouble &&
      next.stuck === shown.stuck
    )
      return
    shown = next
    for (const listener of listeners) listener()
  }

  const stick = (id: string, why: string | undefined) => {
    if (shown.stuck.get(id) === why) return
    const stuck = new Map(shown.stuck)
    if (why === undefined) stuck.delete(id)
    else stuck.set(id, why)
    show({ stuck })
  }

  /** Deletes what a deleted experiment's agent wrote since. */
  const sweep = async () => {
    if (mirror.shown === undefined || mirror.shown === swept) return
    swept = mirror.shown
    try {
      for (const key of orphans(swept)) await records.delete({ key })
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
        const answer = await records.list(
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
      let missed: { readonly cause: unknown } | undefined
      try {
        await look()
      } catch (cause) {
        missed = { cause }
      }
      // A limit holds also when nothing says who is at work.
      await keep()
      if (missed !== undefined) throw missed.cause
    } catch (cause) {
      show({ records: mirror.shown, trouble: refusalText(nessa.refusal(cause)) })
      wait = Math.min(wait * 2, latest)
    } finally {
      reading = false
      if (watching > 0) cancel = timing.after(wait, () => void read())
    }
  }

  const inWords = async <Value>(asked: Promise<Value>): Promise<Value> => {
    try {
      return await asked
    } catch (cause) {
      const code = nessa.refusal(cause)
      throw new Failed(refusalText(code), code)
    }
  }

  const write = async (key: string, value: unknown, ifRevision?: number) => {
    const { revision } = await inWords(
      records.write({
        key,
        json: JSON.stringify(value),
        ...(ifRevision === undefined ? {} : { ifRevision }),
      }),
    )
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
    await inWords(nessa.client.sendMessage(chat, text, { requestId, executionId }))
    told.set(chat, timing.now())
    // It is at work from here on; Nessa's list says so a moment later.
    looked = timing.now()
    if (shown.chats !== undefined)
      show({
        chats: new Map(shown.chats).set(chat, { running: true, waiting: false }),
      })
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

  /** `about` as it is kept, and the revision it is kept at. */
  interface Kept {
    readonly id: string
    readonly about: About
    readonly revision: number
  }

  /** Stops what a message woke when the experiment was paused or ended meanwhile. */
  const hushed = async (id: string, chat: string) => {
    const read = await inWords(records.read({ key: `${root}${id}/about` }))
    if (read.record === undefined) return stopChat(chat)
    const now = aboutRead(read.record)
    if (now === undefined) return
    if (
      now.ended !== undefined ||
      (now.clock !== undefined && now.clock.since === undefined)
    )
      await stopChat(chat)
  }

  /**
   * Sends under `ids`. Nessa never sends again under the ids of a send that
   * failed, and can't say whether it arrived: the chat can. When it did not,
   * the message gets new ids, which `renew` keeps before they are used.
   */
  const sendOnce = async (
    chat: string,
    text: string,
    ids: { readonly send: string; readonly execution: string },
    renew: (ids: { readonly send: string; readonly execution: string }) => Promise<void>,
  ) => {
    try {
      await send(chat, text, ids.send, ids.execution)
    } catch (cause) {
      if (!refusedWith(cause, new Set(["submission_unresolved"]))) throw cause
      if (hasTurn(await inWords(nessa.client.conversation.read(chat)), ids.execution))
        return
      const fresh = { send: timing.newId(), execution: timing.newId() }
      await renew(fresh)
      await send(chat, text, fresh.send, fresh.execution)
    }
  }

  /**
   * Sends what `kept` owes, writes down what goes with it, and owes it no
   * longer. All of it can be done again when it stops part way. A message for a
   * chat that is gone is dropped, and `gone` says so.
   */
  const deliver = async (kept: Kept): Promise<Kept & { readonly gone?: Failed }> => {
    const { id, about } = kept
    let { revision } = kept
    let { owed } = about
    if (owed === undefined) return kept
    const { owed: _owed, ...rest } = about
    const key = `${root}${id}/about`
    const { chat, text, begins, records: notes } = owed
    tried.set(id, timing.now())
    try {
      await sendOnce(chat, text, owed, async (ids) => {
        owed = { chat, text, begins, records: notes, ...ids }
        revision = await write(key, { ...rest, owed }, revision)
      })
    } catch (cause) {
      if (!(cause instanceof Failed && refusedWith(cause, gone))) throw cause
      const { clock } = rest
      // Nobody is there to work on it.
      const made: About = begins
        ? {
            ...rest,
            clock: { spent: clock?.spent ?? 0 },
            ended: { at: timing.now(), why: "Its agent's chat was deleted." },
          }
        : rest
      return {
        id,
        about: made,
        revision: await write(key, made, revision),
        gone: cause,
      }
    }
    for (const note of notes) await write(`${root}${id}/${note.key}`, note.value)
    stick(id, undefined)
    const { clock } = rest
    const made: About =
      begins && clock !== undefined
        ? { ...rest, clock: { spent: clock.spent, since: timing.now() } }
        : rest
    try {
      return { id, about: made, revision: await write(key, made, revision) }
    } catch (cause) {
      // It was heard. Still owed, it goes out again under the same ids.
      if (refusedWith(cause, new Set(["app_record_conflict"]))) await hushed(id, chat)
      return { id, about: made, revision }
    }
  }

  /**
   * One step on an experiment: keeps what `change` makes of `about` together
   * with what an agent is to be told of it, then tells it. Once kept, the step
   * is taken: a message that can't be sent now is sent later.
   */
  const step = async (
    entry: Entry,
    to: {
      readonly chat?: string
      readonly text: string
      readonly begins?: boolean
      readonly records?: Owed["records"]
    },
    change: (about: About) => About = (about) => about,
  ) => {
    if (bytesOf(to.text) > maxMessageBytes) throw new Failed(tooLong)
    const chat = to.chat ?? entry.about.chat
    let kept: Kept = { id: entry.id, about: entry.about, revision: entry.aboutRevision }
    const before = kept.about.owed
    // The same thing asked again before it was sent goes out once.
    const same = before?.chat === chat && before.text === to.text
    if (!same) kept = await deliver(kept)
    const owed: Owed = {
      send: same ? before.send : timing.newId(),
      execution: same ? before.execution : timing.newId(),
      chat,
      text: to.text,
      begins: to.begins ?? false,
      records: to.records ?? [],
    }
    const made: About = { ...change(kept.about), owed }
    const revision = await write(`${root}${entry.id}/about`, made, kept.revision)
    let sent: { readonly gone?: Failed }
    try {
      sent = await deliver({ id: entry.id, about: made, revision })
    } catch (cause) {
      stick(entry.id, `The agents have not been told yet. ${failureText(cause)}`)
      return
    }
    if (sent.gone !== undefined) throw sent.gone
  }

  const start = async (
    id: string,
    about: About,
    revision: number,
    settings: Settings,
  ) => {
    const channelId = project
    if (channelId === undefined) throw new Failed("Experiments isn't set up yet.")
    const text = opening(id, about, settings.instructions)
    if (bytesOf(text) > maxMessageBytes) throw new Failed(tooLong)
    await inWords(
      nessa.client.createThread({
        conversationId: about.chat,
        channelId,
        approvalMode: "auto",
        ...(about.agent === undefined ? {} : { agent: about.agent }),
        ...(about.model === undefined ? {} : { model: about.model }),
      }),
    )
    const read = await inWords(records.read({ key: `${root}${id}/about` }))
    if (read.record === undefined) throw new Failed("This experiment was deleted.")
    let made = about
    let at = revision
    try {
      await sendOnce(about.chat, text, about.requests, async (requests) => {
        made = { ...about, requests }
        at = await write(`${root}${id}/about`, made, at)
      })
    } catch (cause) {
      // The same ids with other words: the first message did arrive, and only
      // its answer was lost before the settings changed.
      if (!(cause instanceof Failed && cause.code === "submission_conflict")) throw cause
    }
    try {
      await write(`${root}${id}/about`, { ...made, started: true }, at)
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
    const chats = chatsListed(await nessa.client.conversation.list(), shown.chats)
    if (chats !== undefined && !same(chats, shown.chats)) show({ chats })
  }

  /** Stops every turn that runs or waits in `chat`. */
  const stopChat = async (chat: string) => {
    for (const executionId of openTurns(
      await inWords(nessa.client.conversation.read(chat)),
    ))
      try {
        await inWords(nessa.client.stopThread(chat, { executionId }))
      } catch (cause) {
        // It ended by itself in between.
        if (!refusedWith(cause, over)) throw cause
      }
  }

  /** Whether agents may be at work on it now. */
  const underWay = (entry: Entry) =>
    !entry.broken &&
    entry.started &&
    entry.about.ended === undefined &&
    entry.about.clock?.since !== undefined

  /**
   * Stops its agents: the main one first, so that it hands out nothing more,
   * and at last the helpers that have written nothing yet. Those can only be
   * told from another experiment's while no other is under way.
   */
  const halt = async (entry: Entry) => {
    let refused: { readonly cause: unknown } | undefined
    const stop = async (chat: string) => {
      try {
        await stopChat(chat)
      } catch (cause) {
        // A helper's chat that was deleted, or that was never made, runs
        // nothing. Any other refusal still leaves the rest to be stopped.
        if (!refusedWith(cause, gone)) refused ??= { cause }
      }
    }
    for (const chat of chatsOf(entry)) await stop(chat)
    let unsure = false
    /** Stops the helpers nothing names; answers whether one is too new to tell whose it is. */
    const rest = async () => {
      const answer = await inWords(nessa.client.conversation.list())
      const all = entries(mirror.shown ?? new Map())
      const known = new Set([entry, ...all].flatMap(chatsOf))
      const others = unclaimed(answer, known, Infinity)
      const old = unclaimed(answer, known, timing.now() - claimedWithin)
      const alone = !all.some((each) => each.id !== entry.id && underWay(each))
      if (alone) for (const chat of old) await stop(chat)
      unsure = others.length > 0 && !alone
      return alone && others.length > old.length
    }
    if (await rest()) {
      await new Promise<void>((resolve) => void timing.after(claimedWithin, resolve))
      if (await rest()) unsure = true
    }
    looked = 0
    if (refused !== undefined) throw refused.cause
    stick(
      entry.id,
      unsure
        ? "A helper that has not said which experiment it is on may still be at work."
        : undefined,
    )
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
      const { about, id } = entry
      const paused = about.clock !== undefined && about.clock.since === undefined
      if (entry.broken || !entry.started || about.ended !== undefined) continue
      if (paused || busy.has(id)) continue
      const automatic = async (failed: string, act: () => Promise<void>) => {
        try {
          await alone(entry, act)
        } catch (cause) {
          // Another window did it: the next read shows what it did.
          if (cause instanceof Failed && cause.code === "app_record_conflict") return
          stick(id, `${failed} ${failureText(cause)}`)
        }
      }
      const working = about.step === undefined && about.clock?.since !== undefined
      if (working && about.owed?.begins !== true) {
        const why =
          limitHit(experimentOf(entry, shown.chats, timing.now())) ?? entry.finish?.text
        if (why !== undefined) {
          await automatic("It should have stopped, but its agents could not be.", () =>
            end(entry, why),
          )
          continue
        }
      }
      if (about.owed !== undefined) {
        if (timing.now() - (tried.get(id) ?? 0) > restingFor)
          await automatic("The agents have not been told yet.", async () => {
            await deliver({ id, about, revision: entry.aboutRevision })
          })
        continue
      }
      const { state } = experimentOf(entry, shown.chats, timing.now())
      const reach = reachOf(entry)
      if (
        working &&
        state === "still" &&
        looked - Math.max(told.get(about.chat) ?? 0, about.clock?.since ?? 0) >
          restingFor &&
        reach > (about.nudged ?? 0)
      )
        await automatic("The agents came to rest.", () =>
          step(entry, { text: nudging(id, limitsOf(about)) }, (kept) => ({
            ...kept,
            nudged: reach,
          })),
        )
    }
  }

  /** What the person said, to be kept once it is heard. */
  const saying = (entry: Entry, to: string, text: string): Owed["records"] => {
    const base = `${root}${entry.id}/said/`
    const last = Math.max(
      0,
      ...entry.keys.flatMap((key) =>
        key.startsWith(base) ? [Number(key.slice(base.length)) || 0] : [],
      ),
    )
    return [{ key: `said/${last + 1}`, value: { text, at: timing.now(), to } }]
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
      alone(entry, () =>
        step(
          entry,
          { text: planning(entry.id, { ...entry.about, limits }, limits) },
          (about) => ({ ...about, limits, step: "plan" }),
        ),
      ),
    answer: (entry, answers) =>
      alone(entry, async () => {
        const [first] = answers
        if (first === undefined) return
        const { chat = entry.about.chat } = first.question
        await step(entry, {
          chat,
          text: answering(answers),
          records: answers.map(({ question, text }) => ({
            key: `answers/${question.number}`,
            value: { text, at: timing.now(), asked: question.revision },
          })),
        })
      }),
    changePlan: (entry, part, text) =>
      alone(entry, () =>
        step(entry, {
          text: changing(entry.id, part, text),
          records: saying(entry, entry.about.chat, text),
        }),
      ),
    approve: (entry) =>
      alone(entry, () => {
        const { about } = entry
        return step(
          entry,
          { text: approval(entry.id, about, limitsOf(about)), begins: true },
          ({ step: _done, ...kept }) => ({
            ...kept,
            approvedAt: timing.now(),
            clock: { spent: 0, since: timing.now() },
          }),
        )
      }),
    tell: (entry, chat, text) =>
      alone(entry, () => step(entry, { chat, text, records: saying(entry, chat, text) })),
    suggest: (entry, text) =>
      alone(entry, () =>
        step(entry, {
          text: suggesting(text),
          records: saying(entry, entry.about.chat, text),
        }),
      ),
    repair: (entry) =>
      alone(entry, () => step(entry, { text: repairRequest(entry.problems) })),
    limit: (entry, limits) =>
      alone(entry, async () => {
        const change = ({ runs: _old, ...about }: About): About => ({ ...about, limits })
        if (underWay(entry)) await step(entry, { text: relimited(limits) }, change)
        else await keepAbout(entry, change(entry.about))
      }),
    pause: (entry) =>
      alone(entry, async () => {
        await halt(entry)
        await keepAbout(entry, { ...entry.about, clock: { spent: spent(entry) } })
      }),
    end: (entry, why) => alone(entry, () => end(entry, why)),
    resume: (entry) =>
      alone(entry, async () => {
        if (entry.finish !== undefined)
          await inWords(records.delete({ key: `${root}${entry.id}/finish` }))
        const worked = spent(entry)
        await step(
          entry,
          { text: continuing(limitsOf(entry.about)), begins: true },
          ({ ended: _over, ...about }) => ({
            ...about,
            clock: { spent: worked, since: timing.now() },
          }),
        )
      }),
    openChat: async (chat) => {
      try {
        await inWords(nessa.open({ kind: "chat", conversationId: chat }))
      } catch (cause) {
        throw refusedWith(cause, gone)
          ? new Failed(
              "Nessa doesn't list this chat. If it was just started, try again; otherwise it was deleted.",
            )
          : cause
      }
    },
    remove: async (entry) => {
      await alone(entry, async () => {
        // Said to be over first, so that no window asks its agents to go on.
        if (underWay(entry))
          await keepAbout(entry, {
            ...entry.about,
            clock: { spent: spent(entry) },
            ended: { at: timing.now(), why: "It is being deleted." },
          })
        await halt(entry)
        for (const key of entry.keys) await inWords(records.delete({ key }))
      })
      void read()
    },
    save: (settings, revision) => write(settingsKey, settings, revision),
  }
}
