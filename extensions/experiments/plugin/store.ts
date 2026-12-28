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
 * | Settings were saved elsewhere since they were opened | What changed here is kept over them, and the rest stays |
 * | The page is hidden | Reads stop; showing it reads at once |
 * | Creating stops part way | `about` is there and not started; starting again names the same chat and the same message, so nothing is made twice. Making the chat is asked anew each time: Nessa keeps a refused ask, and would answer it the same way |
 * | A delete stops part way | `about` goes last, so the experiment is still listed and can be deleted again |
 * | A person's step is saved, then its message can't be sent | `about` owes it; it goes out later under the same ids, so the agent hears it once |
 * | The message was sent while another window paused or ended it | What it woke is stopped again |
 * | A limit is used up while the page is open | Its chats are stopped and `about` says why; a run under way has no score |
 * | An automatic stop is refused | `about` says that it is over and still `open`; it says so on the screen, and tries again |
 * | An agent wrote over `about` | It can only be deleted, which stops every chat known to be its own |
 * | Its agents come to rest with work left | The main one is asked to go on, once for each step of progress |
 * | The plan is approved and it needs a machine | `about` names the machine before it is asked for, so it can always be found and given back; the agents are told once it is there |
 * | The machine can't be rented | What may have started is given back, nobody is told to start, and it says why |
 * | It ends, however | The machine is given back; when that fails it is tried again while the page is open, and the machine stops by itself at its time |
 * | The machine stops, or its time is up | The experiment ends, also when its start was never heard; going on rents another, and only once a person said yes to that |
 * | The start of a machine was never answered | It may still appear, so that there is none counts only two minutes later |
 * | A machine is given back | `about` says first that it is `dropped`, so no other window sets agents to work on it, and a new page still knows |
 * | The money is used up while it is paused, or while nobody heard the start | The machine is given back all the same |
 * | A machine's time is up | It counts as given back only once Nessa says that it stopped, and is asked to stop until then |
 * | Two windows start one at once | Only the one that gets to write `about` stops the machine before it; what the other rented is stopped |
 * | It is deleted | Its machines are stopped first, also when an agent wrote over `about` |
 * | An experiment is deleted while it starts | It stays deleted: its agent is not told of it when `about` is gone by then, and `about` is only written over the one that was read |
 * | An agent writes on after its experiment is deleted | What has no `about` is deleted too, whenever a read finds some |
 */
import { z } from "zod/v4"

import {
  answering,
  approval,
  bytesOf,
  changing,
  moving,
  continuing,
  maxMessageBytes,
  nudging,
  opening,
  planning,
  relimited,
  remachined,
  repairRequest,
  suggesting,
} from "./brief.ts"
import { chatsListed, hasTurn, openTurns, same, unclaimed } from "./chats.ts"
import { computeOf, refusalText, type Nessa } from "./host.ts"
import {
  clouds,
  costSoFar,
  groupOf,
  groupsOf,
  isLive,
  isOwed,
  noRentals,
  cloudNames,
  rentalsOf,
  type Cloud,
  type Machine,
  type Place,
  type Rentals,
} from "./machines.ts"
import {
  aboutRead,
  entries,
  limitsOf,
  machineOf,
  orphans,
  reachOf,
  root,
  unanswered,
  type About,
  type Entry,
  type Helper,
  type Limits,
  type Owed,
  type Question,
  type Runner,
} from "./notebook.ts"
import {
  emptyMirror,
  received,
  recordPage,
  written,
  type Mirror,
  type Records,
} from "./records.ts"
import { settingsKey, settingsOf, type Settings } from "./settings.ts"
import {
  chatsOf,
  experimentOf,
  limitHit,
  moneyHit,
  minutesOf,
  type Chats,
} from "./view.ts"

export type MachineState = "starting" | "ready" | "broken" | "gone"

export interface Shown {
  readonly records: Records | undefined
  /** Which of the plugin's chats are at work, once Nessa has said. */
  readonly chats: Chats | undefined
  /** Why the last read failed, until one succeeds. */
  readonly trouble: string | undefined
  /** How each experiment's machine is, as its provider last said. */
  readonly machines: ReadonlyMap<string, MachineState>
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
  readonly lead: Runner
  readonly helpers: readonly Helper[]
  readonly limits: Limits
  readonly place?: Place
}

/** What of an experiment can change until its plan is approved. */
export type Choices = Partial<Pick<NewExperiment, "folder" | "helpers" | "limits">> & {
  /** Null for this computer. */
  readonly place?: Place | null
}

/** The choices a plan is approved with, and the plan itself, as the person saw them. */
export interface Agreed {
  readonly helpers: readonly Helper[]
  readonly limits: Limits
  readonly place: Place | undefined
  readonly folder: string | undefined
  /** At which revisions its two records were read: the document, and its numbers. */
  readonly plan: { readonly document: number; readonly numbers: number }
}

export interface Created {
  readonly id: string
  readonly trouble: string | undefined
}

/** A question, and what the person says to it. */
export interface Answer {
  readonly question: Question
  readonly text: string
  /** The folder it names, when that is what was asked. */
  readonly folder?: string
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
  create(made: NewExperiment, settings: Settings, id?: string): Promise<Created>
  start(entry: Entry, settings: Settings): Promise<void>
  /** Has the person pick a folder of this computer; nothing when they closed the window. */
  pickFolder(asks: string): Promise<string | undefined>
  /** Has the person pick a model in Nessa's own list, from the one that is held. */
  pickModel(held: Runner): Promise<Runner | undefined>
  /** Opens a place of this page in a tab of its own; whether Nessa could. */
  openTab(at: string, title: string): Promise<boolean>
  /** Tells the lead to work in another folder. */
  moveTo(entry: Entry, folder: string): Promise<void>
  /** Keeps what the person chose for it before they approve its plan. */
  choose(entry: Entry, choices: Choices): Promise<void>
  /** What can be rented, and for how much. */
  rentals(): Promise<Rentals>
  /** Has Nessa sign the person in to a provider; whether that is connected now. */
  connect(by: Cloud): Promise<boolean>
  /** Asks once more for a plan that was not written. */
  plan(entry: Entry): Promise<void>
  /** Gives the machine back before its time. */
  giveBack(entry: Entry): Promise<void>
  answer(entry: Entry, answers: readonly Answer[]): Promise<void>
  changePlan(entry: Entry, text: string): Promise<void>
  /** Shows the plan, a document of its chat, in a tab of its own. */
  openPlan(entry: Entry): Promise<void>
  /** Approves its plan, unless its choices are others than the person saw. */
  approve(entry: Entry, agreed: Agreed): Promise<void>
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
  /** Goes on. When that takes a new machine, only `renting` one was said yes to. */
  resume(entry: Entry, renting: boolean): Promise<void>
  openChat(chat: string): Promise<void>
  remove(entry: Entry): Promise<void>
  /** Keeps what changed in the settings, over whatever else was changed meanwhile. */
  prefer(change: Partial<Settings>): Promise<void>
}

const machineGroup = z.object({
  ready: z.boolean(),
  machines: z.array(z.object({ state: z.string() })),
})

const machineStop = z.object({ stopped: z.number() })

const soon = 1_500
const latest = 30_000
/** How often the page asks which chats are at work. */
const chatsEvery = 4_000
/** How often it asks how the machines are. */
const machinesEvery = 15_000
/** How long renting may take: until then another window may still be at it. */
const rentsWithin = 46 * 60_000
/** How long after its time Nessa or the provider has ended a machine at the latest. */
const endsWithin = 300_000
/** How long a provider may take to list a machine it just started. */
const listedWithin = 120_000
/** How long agents may be at rest, after the last word to them, before they are asked to go on. */
const restingFor = 20_000

/** What stopping a turn answers when the turn had ended. */
const over = new Set([
  "not_found",
  "session_not_found",
  "session_deleted",
  "stale_execution",
  "execution_not_active",
])

/** What a send answers that may have arrived the time before. */
const unclear = new Set(["submission_unresolved", "request_reused"])

/** What asking for a chat answers when it was deleted, or never made. */
const gone = new Set(["not_found", "session_not_found", "session_deleted"])

const refusedWith = (cause: unknown, codes: ReadonlySet<string>) =>
  cause instanceof Failed && codes.has(cause.code ?? "")

const unstopped = "Its machine could not be stopped yet."

/** What a write answers when another window wrote first. */
const changed = new Set(["revision_moved"])

/** Why no machine can be running for this page: nothing to rent with, or never let to. */
const noMachines = new Set([
  "compute_not_configured",
  "compute_not_connected",
  "not_allowed",
])

/** What says that nothing was started: anything that may have been left is told by another code. */
const neverStarted = new Set([
  ...noMachines,
  "compute_account_refused",
  "compute_key_refused",
  "compute_no_room",
  "compute_quota",
  "compute_shape_not_offered",
  "vault_locked",
])

const revisionOf = (record: unknown) =>
  z.object({ revision: z.number() }).safeParse(record).data?.revision

/** How long a chat takes at most to be known here as another experiment's. */
const claimedWithin = 5_000

/** A name for an experiment: the first sentence of its goal. */
export function titleOf(goal: string): string {
  const [first = ""] = goal.trim().split(/[.!?](?=\s|$)|\n/)
  const title = first.trim() || goal.trim()
  return title.length > 70 ? `${title.slice(0, 67).trim()}…` : title
}

/** The longest line Nessa shows over its folders. */
const longestAsk = 200

const cutTo = (text: string, most: number) =>
  text.length > most ? `${text.slice(0, most - 1).trim()}…` : text

/** Whether two values say the same, in whatever order they name it. O(size). */
function alike(one: unknown, other: unknown): boolean {
  if (typeof one !== "object" || typeof other !== "object" || !one || !other)
    return one === other
  const [a, b] = [new Map(Object.entries(one)), new Map(Object.entries(other))]
  return [...new Set([...a.keys(), ...b.keys()])].every((key) =>
    alike(a.get(key), b.get(key)),
  )
}

const tooLong = "This is too long to send. Say it in fewer words."

export function experimentStore(nessa: Nessa, timing: Timing): Store {
  const { records, sessions } = nessa.client
  let project: string | undefined
  nessa.onContext((context) => {
    project = context.projectId
  })
  let mirror: Mirror = emptyMirror
  let shown: Shown = {
    records: undefined,
    chats: undefined,
    trouble: undefined,
    machines: new Map(),
    stuck: new Map(),
  }
  let wait = soon
  let watching = 0
  /** The settings are kept one change after the other. */
  let preferring: Promise<unknown> = Promise.resolve()
  let reading = false
  let again = false
  let swept: Records | undefined
  let cancel: (() => void) | undefined
  let looked = 0
  let lookedAtMachines = 0
  /** Machines this window rented and has no use for, by their name. */
  const unused = new Map<string, Machine>()
  /** When each chat was last told something, by this page. */
  const told = new Map<string, number>()
  /** When each experiment's owed message was last tried. */
  const tried = new Map<string, number>()
  /** What is under way on an experiment, by its id, settled when that is over. */
  const busy = new Map<string, Promise<void>>()
  const listeners = new Set<() => void>()

  const show = (change: Partial<Shown>) => {
    const next = { ...shown, ...change }
    if (
      next.records === shown.records &&
      next.chats === shown.chats &&
      next.trouble === shown.trouble &&
      next.machines === shown.machines &&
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
      await lookAtMachines()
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
      records.set({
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
    turnId = timing.newId(),
  ) => {
    if (bytesOf(text) > maxMessageBytes) throw new Failed(tooLong)
    await inWords(
      sessions.send(
        { sessionId: chat, turnId, text, attachments: [], files: [] },
        { requestId },
      ),
    )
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
    { id }: Pick<Entry, "id">,
    act: () => Promise<Value>,
  ): Promise<Value> => {
    if (busy.has(id)) throw new Failed("One moment, then try again.")
    let over = () => {}
    busy.set(id, new Promise((resolve) => (over = resolve)))
    try {
      return await act()
    } finally {
      busy.delete(id)
      over()
    }
  }

  /** Does `act` once nothing else is under way, on the experiment as it is kept then. */
  const inTurn = async (entry: Entry, act: (now: Entry) => Promise<void>) => {
    while (busy.has(entry.id)) await busy.get(entry.id)
    const all = entries(mirror.shown ?? new Map())
    const now = all.find((each) => each.id === entry.id) ?? entry
    await alone(now, () => act(now))
  }

  /**
   * Refuses what only holds before the plan is approved. The form it was asked
   * in can be gone by now, so the experiment says it too.
   */
  const unapproved = ({ id, about }: Entry, so: string) => {
    if (about.step !== undefined) return
    const why = `Its plan was approved already, so ${so}`
    stick(id, why)
    throw new Failed(why)
  }

  /** `about` as it is kept, and the revision it is kept at. */
  interface Kept {
    readonly id: string
    readonly about: About
    readonly revision: number
  }

  /** Stops what a message woke when the experiment was paused or ended meanwhile. */
  const hushed = async (id: string, chat: string) => {
    const read = await inWords(records.get({ key: `${root}${id}/about` }))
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
   * failed, nor other words under the ids of one, and can't say whether it
   * arrived: the chat can. When it did not,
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
      if (!refusedWith(cause, unclear)) throw cause
      if (hasTurn(await inWords(sessions.get({ sessionId: chat })), ids.execution)) return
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
      if (refusedWith(cause, changed)) await hushed(id, chat)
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
    const projectId = project
    if (projectId === undefined) throw new Failed("Experiments isn't set up yet.")
    const text = opening(id, about, settings.instructions)
    if (bytesOf(text) > maxMessageBytes) throw new Failed(tooLong)
    await inWords(
      sessions.create({
        sessionId: about.chat,
        projectId,
        approvalMode: "auto",
        ...(about.agent === undefined ? {} : { agent: about.agent }),
        ...(about.model === undefined ? {} : { model: about.model }),
      }),
    )
    const read = await inWords(records.get({ key: `${root}${id}/about` }))
    if (read.record === undefined) throw new Failed("This experiment was deleted.")
    let made = about
    let at = revision
    await sendOnce(about.chat, text, about.requests, async (requests) => {
      made = { ...about, requests }
      at = await write(`${root}${id}/about`, made, at)
    })
    for (;;)
      try {
        await write(`${root}${id}/about`, { ...made, started: true }, at)
        return
      } catch (cause) {
        if (!refusedWith(cause, changed)) throw cause
        // Deleted, started or changed from another window since it was read.
        const { record } = await inWords(records.get({ key: `${root}${id}/about` }))
        const now = aboutRead(record)
        if (now === undefined || now.started) return
        made = now
        at = revisionOf(record) ?? at
      }
  }

  /** Reads which chats are at work, while an experiment is under way. */
  const look = async () => {
    const under = entries(mirror.shown ?? new Map()).some(
      (entry) => entry.started && !entry.broken && entry.about.ended === undefined,
    )
    if (!under || watching === 0 || timing.now() - looked < chatsEvery) return
    looked = timing.now()
    const chats = chatsListed(await sessions.list(), shown.chats)
    if (chats !== undefined && !same(chats, shown.chats)) show({ chats })
  }

  const compute = () => {
    const held = computeOf(nessa)
    if (held === undefined) throw new Failed("This Nessa can't rent machines.")
    return held
  }

  const stateOf = (group: unknown): MachineState => {
    const read = machineGroup.safeParse(group).data
    if (read === undefined) return "starting"
    if (read.machines.some((each) => each.state === "broken")) return "broken"
    return read.ready ? "ready" : "starting"
  }

  /** Reads how the machines of experiments under way are. A failed look changes nothing. */
  const lookAtMachines = async () => {
    const now = timing.now()
    if (watching === 0 || now - lookedAtMachines < machinesEvery) return
    lookedAtMachines = now
    const next = new Map<string, MachineState>()
    for (const { about, broken } of entries(mirror.shown ?? new Map())) {
      const { machine } = about
      if (broken || !isLive(machine, now)) continue
      const before = shown.machines.get(machine.group)
      try {
        next.set(machine.group, stateOf(await compute().getComputeGroup(machine)))
      } catch (cause) {
        const missing = nessa.refusal(cause) === "compute_not_found"
        const state = missing && now - machine.from > listedWithin ? "gone" : before
        if (state !== undefined) next.set(machine.group, state)
      }
    }
    const same =
      next.size === shown.machines.size &&
      [...next].every(([group, state]) => shown.machines.get(group) === state)
    if (!same) show({ machines: next })
  }

  const setMachine = (group: string, state: MachineState | undefined) => {
    const machines = new Map(shown.machines)
    if (state === undefined) machines.delete(group)
    else machines.set(group, state)
    show({ machines })
  }

  /**
   * Gives a machine back, and answers when it stopped, as far as can be told.
   * One whose start was never answered may still appear, so that there is none
   * says nothing until it would have.
   */
  const stopMachine = async (
    held: Pick<Machine, "cloud" | "group" | "from" | "until" | "unanswered" | "dropped">,
  ) => {
    let none: boolean
    try {
      const answer = await inWords(
        compute().stopComputeGroup({ cloud: held.cloud, group: held.group }),
      )
      none = machineStop.safeParse(answer).data?.stopped === 0
    } catch (cause) {
      // An account can be signed out, or the permission taken back, while a
      // machine runs. It is out of reach then, and ends at its time.
      const reach = refusedWith(cause, noMachines)
      if (
        !refusedWith(cause, new Set(["compute_not_found"])) &&
        !(reach && timing.now() >= held.until + endsWithin)
      )
        throw cause
      none = true
    }
    const now = timing.now()
    const since = held.dropped ?? held.from + rentsWithin
    if (none && held.unanswered === true && now - since <= listedWithin)
      throw new Failed(
        "Its start was never answered, so Nessa looks again for two minutes whether it is there.",
      )
    setMachine(held.group, undefined)
    unused.delete(held.group)
    if (!none) return now
    // One that had all its time may well have run unseen, and is counted.
    return held.unanswered === true && now < held.until
      ? held.from
      : Math.min(now, held.until)
  }

  const droppedNow = (machine: Machine): Machine => ({
    ...machine,
    dropped: machine.dropped ?? timing.now(),
  })

  /**
   * Gives back the machine `kept` names. That it is dropped is written first,
   * so of two windows only one goes on, and none sets agents to work on it.
   */
  const drop = async (kept: Kept): Promise<Kept> => {
    const { id, about } = kept
    if (!isOwed(about.machine)) return kept
    const key = `${root}${id}/about`
    const machine = droppedNow(about.machine)
    const revision = await write(key, { ...about, machine }, kept.revision)
    const made: About = {
      ...about,
      machine: { ...machine, stopped: await stopMachine(machine) },
    }
    return { id, about: made, revision: await write(key, made, revision) }
  }

  /** Rents the machine `asked` asks for. `about` names it before it is asked for. */
  const rent = async (asked: Kept): Promise<Kept> => {
    const { id, about: before, revision } = await drop(asked)
    const { place, machine: last } = before
    if (place === undefined) return { id, about: before, revision }
    const key = `${root}${id}/about`
    const from = timing.now()
    const number = (last?.number ?? 0) + 1
    const seconds = Math.max(60, Math.round(place.hours * 3_600))
    const cost = last === undefined ? undefined : costSoFar(last, from)
    const machine: Machine = {
      cloud: place.cloud,
      group: groupOf(id, number),
      what: place.what,
      number,
      from,
      until: from + seconds * 1_000,
      ...(place.rate === undefined ? {} : { rate: place.rate }),
      ...(cost === undefined ? {} : { before: cost }),
    }
    const about: About = { ...before, machine: { ...machine, unanswered: true } }
    const rented = { id, about, revision: await write(key, about, revision) }
    return using(rented, async () => {
      let group: unknown
      try {
        group = await inWords(
          compute().startComputeGroup({
            cloud: machine.cloud,
            group: machine.group,
            size: 1,
            shape: place.shape,
            seconds,
          }),
        )
      } catch (cause) {
        if (refusedWith(cause, neverStarted))
          await write(
            key,
            { ...about, machine: { ...machine, stopped: from } },
            rented.revision,
          )
        throw cause
      }
      setMachine(machine.group, stateOf(group))
      return { ...rented, about: { ...about, machine } }
    })
  }

  /** The records as Nessa has them now, also what this page has not read yet. */
  const latestRecords = async (): Promise<Records> => {
    let now = mirror
    for (;;) {
      const page = recordPage(
        await inWords(
          records.list(now.cursor === undefined ? {} : { after: now.cursor }),
        ),
      )
      if (page === undefined) throw new Failed()
      now = received(now, page)
      if (!page.more) return now.shown ?? new Map()
    }
  }

  /**
   * Refuses when the plan is no longer the one that was seen. What the page holds
   * can be older than what the lead does and wrote. Who is at work is asked first:
   * a turn that ended before that left its records.
   */
  const stillAgreed = async ({ id, about }: Entry, seen: Agreed["plan"]) => {
    const answer = await inWords(sessions.list())
    if (chatsListed(answer, shown.chats)?.get(about.chat)?.running === true)
      throw new Failed("The lead is changing the plan. Look at it, then start it.")
    const now = entries(await latestRecords()).find((each) => each.id === id)
    if (now === undefined) throw new Failed("This experiment was deleted.")
    if (unanswered(now).length > 0)
      throw new Failed("The lead asked something just now. Answer it first.")
    if (now.documentRevision !== seen.document || now.planRevision !== seen.numbers)
      throw new Failed("The plan was changed just now. Look at it, then start it.")
  }

  /** Whether agents were set to work on this machine, as far as can be read. */
  const worksOn = async (id: string, { group }: Machine) => {
    const read = await records.get({ key: `${root}${id}/about` }).catch(() => undefined)
    const now = aboutRead(read?.record)
    if (now?.machine?.group !== group) return false
    return (
      !isOwed(now.machine) ||
      (now.machine.dropped === undefined &&
        now.step === undefined &&
        now.ended === undefined &&
        now.clock?.since !== undefined)
    )
  }

  /**
   * Does what a rented machine is for. When that fails the machine is stopped,
   * and never paid for unseen: `keep` tries again for as long as it takes. Only
   * when it is settled already, or another window set agents to work on it
   * meanwhile, it is left alone.
   */
  const using = async <Value>(
    { id, about, revision }: Kept,
    begin: () => Promise<Value>,
  ): Promise<Value> => {
    try {
      return await begin()
    } catch (cause) {
      const { machine } = about
      if (!isOwed(machine) || (await worksOn(id, machine))) throw cause
      const left = droppedNow(machine)
      unused.set(machine.group, left)
      try {
        await drop({ id, about: { ...about, machine: left }, revision })
      } catch (after) {
        if (refusedWith(after, changed)) {
          // It changed since: what it is now decides, not what it was.
          if (await worksOn(id, machine)) unused.delete(machine.group)
          else await stopMachine(left).catch(() => undefined)
        }
        if (unused.has(machine.group)) stick(id, `${unstopped} ${failureText(after)}`)
      }
      throw cause
    }
  }

  const keptOf = (entry: Entry): Kept => ({
    id: entry.id,
    about: entry.about,
    revision: entry.aboutRevision,
  })
  const at = (entry: Entry, kept: Kept): Entry => ({
    ...entry,
    about: kept.about,
    aboutRevision: kept.revision,
  })

  /** Stops every turn that runs or waits in `chat`. */
  const stopChat = async (chat: string) => {
    for (const turnId of openTurns(await inWords(sessions.get({ sessionId: chat }))))
      try {
        await inWords(sessions.stopTurn({ sessionId: chat, turnId }))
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
      const answer = await inWords(sessions.list())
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

  /** Says that it is over, over the `about` that was read, before anything is stopped. */
  const close = async (entry: Entry, why: string): Promise<Entry> => {
    const { machine } = entry.about
    const about: About = {
      ...entry.about,
      ...(isOwed(machine) ? { machine: droppedNow(machine) } : {}),
      clock: { spent: spent(entry) },
      ended: { at: timing.now(), why, open: true },
    }
    return at(entry, { id: entry.id, about, revision: await keepAbout(entry, about) })
  }

  /** Stops the agents of an experiment that is over, then its machine. */
  const settle = async (entry: Entry) => {
    const { ended } = entry.about
    if (ended === undefined) return
    await halt(entry)
    const about: About = { ...entry.about, ended: { at: ended.at, why: ended.why } }
    const revision = await keepAbout(entry, about)
    try {
      await drop({ id: entry.id, about, revision })
    } catch (cause) {
      if (!refusedWith(cause, changed))
        stick(entry.id, `${unstopped} ${failureText(cause)}`)
    }
  }

  const end = async (entry: Entry, why: string) => settle(await close(entry, why))

  /**
   * Whether a machine is to be given back: that was decided, or nobody works on
   * its experiment and its time or the money is up, or it is left over from one
   * that ended, never began, or runs on this computer now.
   */
  const nobodyUses = (entry: Entry, machine: Machine) => {
    const { ended, step, place } = entry.about
    if (machine.dropped !== undefined) return true
    if (underWay(entry)) return place === undefined
    // Whoever rented it is gone, and nobody can go on with it.
    if (machine.unanswered === true && timing.now() - machine.from > rentsWithin)
      return true
    if (unused.has(machine.group) || timing.now() >= machine.until) return true
    if (moneyHit(experimentOf(entry, shown.chats, timing.now())) !== undefined)
      return true
    return (
      (ended !== undefined || step !== undefined) &&
      ((ended !== undefined && machine.from <= ended.at) ||
        timing.now() - machine.from > rentsWithin)
    )
  }

  const giveBack = async (entry: Entry) => {
    await drop(keptOf(entry))
  }

  /** Stops what this window rented for an experiment that was deleted or went on without it. */
  const stopLeftOver = async (all: readonly Entry[]) => {
    const named = new Set(all.map((entry) => entry.about.machine?.group))
    for (const [group, machine] of unused) {
      if (named.has(group)) continue
      if (timing.now() - (tried.get(group) ?? 0) <= restingFor) continue
      tried.set(group, timing.now())
      await stopMachine(machine).catch(() => undefined)
    }
  }

  /** Stops every machine an experiment may still have, also when its record can't be read. */
  const stopMachinesOf = async (entry: Entry) => {
    const { record } = await inWords(records.get({ key: `${root}${entry.id}/about` }))
    const about = aboutRead(record)
    const revision = revisionOf(record)
    const machine = machineOf(entry.id, record) ?? entry.about.machine
    if (!entry.broken && about !== undefined && revision !== undefined)
      await drop({ id: entry.id, about, revision })
    else if (isOwed(machine)) await stopMachine(machine)
    const held = computeOf(nessa)
    if (!entry.broken || held === undefined) return
    for (const cloud of clouds) {
      let listed: unknown
      try {
        listed = await inWords(held.listComputeGroups({ cloud }))
      } catch (cause) {
        if (refusedWith(cause, noMachines)) continue
        throw cause
      }
      for (const group of groupsOf(entry.id, listed))
        await stopMachine({ cloud, group, from: timing.now(), until: timing.now() })
    }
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
    const all = entries(mirror.shown ?? new Map())
    await stopLeftOver(all)
    for (const entry of all) {
      const { about, id } = entry
      const paused = about.clock !== undefined && about.clock.since === undefined
      const { machine } = about
      // Another window may have stopped it since.
      if (!isOwed(machine) && shown.stuck.get(id)?.startsWith(unstopped) === true)
        stick(id, undefined)
      if (
        !entry.broken &&
        !busy.has(id) &&
        isOwed(machine) &&
        timing.now() - (machine.dropped ?? 0) > restingFor &&
        nobodyUses(entry, machine) &&
        timing.now() - (tried.get(machine.group) ?? 0) > restingFor
      ) {
        tried.set(machine.group, timing.now())
        try {
          await alone(entry, () => giveBack(entry))
          stick(id, undefined)
        } catch (cause) {
          if (!refusedWith(cause, changed))
            stick(id, `${unstopped} ${failureText(cause)}`)
        }
        continue
      }
      if (entry.broken || !entry.started || busy.has(id)) continue
      const automatic = async (failed: string, act: () => Promise<void>) => {
        try {
          await alone(entry, act)
        } catch (cause) {
          // Another window did it: the next read shows what it did.
          if (cause instanceof Failed && cause.code === "revision_moved") return
          stick(id, `${failed} ${failureText(cause)}`)
        }
      }
      if (
        about.ended?.open === true &&
        timing.now() - about.ended.at > restingFor &&
        timing.now() - (tried.get(id) ?? 0) > restingFor
      ) {
        tried.set(id, timing.now())
        await automatic(
          "It should have stopped, but its agents could not be.",
          async () => {
            await settle(entry)
          },
        )
        continue
      }
      if (paused || about.ended !== undefined) continue
      const working = about.step === undefined && about.clock?.since !== undefined
      const lost =
        about.place !== undefined &&
        machine !== undefined &&
        !isLive(machine, timing.now())
      if (working) {
        const experiment = experimentOf(entry, shown.chats, timing.now())
        // Of a start that nobody heard, only its machine costs anything.
        const unheard = about.owed?.begins === true && !lost
        const why = unheard
          ? moneyHit(experiment)
          : (limitHit(experiment) ??
            entry.finish?.text ??
            (lost ||
            (machine !== undefined && shown.machines.get(machine.group) === "gone")
              ? "Its machine stopped"
              : undefined))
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
    create: async (made, settings, id = timing.newId().slice(0, 8)) => {
      const { goal, lead, helpers, ...rest } = made
      const about: About = {
        ...rest,
        ...lead,
        helpers: [...helpers],
        title: titleOf(goal),
        goal,
        createdAt: timing.now(),
        chat: timing.newId(),
        requests: { send: timing.newId(), execution: timing.newId() },
        started: false,
        step: "plan",
      }
      if (bytesOf(opening(id, about, settings.instructions)) > maxMessageBytes)
        throw new Failed(tooLong)
      const revision = await write(`${root}${id}/about`, about, 0)
      try {
        await alone({ id }, () => start(id, about, revision, settings))
      } catch (cause) {
        return { id, trouble: failureText(cause) }
      }
      return { id, trouble: undefined }
    },
    start: (entry, settings) =>
      alone(entry, () => start(entry.id, entry.about, entry.aboutRevision, settings)),
    choose: (entry, { place, helpers, ...choices }) =>
      inTurn(entry, async (now) => {
        const { place: held, ...about } = now.about
        unapproved(now, "your last change was not kept.")
        const at = place === undefined ? held : (place ?? undefined)
        await keepAbout(now, {
          ...about,
          ...choices,
          ...(helpers === undefined ? {} : { helpers: [...helpers] }),
          ...(at === undefined ? {} : { place: at }),
        })
      }),
    rentals: async () => {
      const held = computeOf(nessa)
      if (held === undefined) return noRentals
      let account: unknown
      try {
        account = await inWords(held.listComputeAccounts())
      } catch (cause) {
        if (refusedWith(cause, new Set(["not_allowed"]))) return noRentals
        throw cause
      }
      // Without the list nothing has a price, and all else works.
      const list = await held.listComputePrices().catch(() => undefined)
      const offered = new Map<Cloud, unknown>()
      for (const by of rentalsOf(account, undefined, offered).connected)
        try {
          offered.set(by, await held.listComputeOffers({ cloud: by }))
        } catch {
          // The public list says what there is instead.
        }
      return rentalsOf(account, list, offered)
    },
    moveTo: (entry, folder) =>
      inTurn(entry, async (now) => {
        unapproved(now, "it stays in its folder.")
        // One whose lead was told nothing yet hears of it with the goal.
        if (!now.started) await keepAbout(now, { ...now.about, folder })
        else
          await step(now, { text: moving(now.id, folder) }, (about) => ({
            ...about,
            folder,
          }))
      }),
    plan: (entry) =>
      inTurn(entry, async (now) => {
        unapproved(now, "it needs no other plan.")
        await step(now, { text: planning(now.id, now.problems) })
      }),
    giveBack: (entry) => alone(entry, () => giveBack(entry)),
    answer: (entry, answers) =>
      alone(entry, async () => {
        const [first] = answers
        if (first === undefined) return
        const open = new Map(
          unanswered(entry).map((each) => [each.number, each.revision]),
        )
        if (
          answers.some(
            ({ question: { number, revision } }) => open.get(number) !== revision,
          )
        )
          throw new Failed("This was answered already, or is asked in another way now.")
        const { chat = entry.about.chat } = first.question
        const folder = answers.find((each) => each.folder !== undefined)?.folder
        await step(
          entry,
          {
            chat,
            text: answering(answers),
            records: answers.map(({ question, text }) => ({
              key: `answers/${question.number}`,
              value: { text, at: timing.now(), asked: question.revision },
            })),
          },
          (kept) => (folder === undefined ? kept : { ...kept, folder }),
        )
      }),
    changePlan: (entry, text) =>
      inTurn(entry, async (now) => {
        unapproved(now, "what you asked for was not sent. Tell the lead in its chat.")
        await step(now, {
          text: changing(now.id, text),
          records: saying(now, now.about.chat, text),
        })
      }),
    approve: (entry, agreed) =>
      alone(entry, async () => {
        const { helpers = [], place, folder, owed } = entry.about
        const { plan: seen, ...choices } = agreed
        if (!alike({ helpers, limits: limitsOf(entry.about), place, folder }, choices))
          throw new Failed(
            "Its choices were changed in another tab. Look at them, then start it.",
          )
        if (owed !== undefined)
          throw new Failed("The lead has not heard your last words yet. Try again soon.")
        await stillAgreed(entry, seen)
        const kept = await rent(keptOf(entry))
        const { about } = kept
        const { machine } = about
        await using(kept, async () => {
          // Renting takes a while, and the lead can write meanwhile.
          if (about.place !== undefined) await stillAgreed(entry, seen)
          await step(
            at(entry, kept),
            {
              text: approval(
                entry.id,
                about,
                limitsOf(about),
                about.place === undefined ? undefined : machine,
              ),
              begins: true,
            },
            ({ step: _done, ...rest }) => ({
              ...rest,
              approvedAt: timing.now(),
              clock: { spent: 0, since: timing.now() },
            }),
          )
        })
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
    resume: (entry, renting) =>
      alone(entry, async () => {
        const { place, machine: last, owed } = entry.about
        const renews = place !== undefined && !isLive(last, timing.now())
        if (renews && !renting)
          throw new Failed(
            "The time of its machine is up. Try again to rent another one for it.",
          )
        if (entry.finish !== undefined)
          await inWords(records.delete({ key: `${root}${entry.id}/finish` }))
        const worked = spent(entry)
        const asked = keptOf(entry)
        // A start nobody heard names a machine that is gone: it is said anew.
        const start = renews && owed?.begins === true ? owed : undefined
        const unheard =
          start !== undefined &&
          !hasTurn(
            await inWords(sessions.get({ sessionId: start.chat })),
            start.execution,
          )
        const kept = renews ? await rent(asked) : asked
        const { machine } = kept.about
        const limits = limitsOf(kept.about)
        const text =
          unheard && machine !== undefined
            ? `${remachined(start.text, machine)}\n\n${relimited(limits)}`
            : continuing(limits, renews ? machine : undefined)
        const { owed: _start, ...without } = kept.about
        const from = start === undefined ? kept : { ...kept, about: without }
        const go = () =>
          step(at(entry, from), { text, begins: true }, ({ ended: _over, ...about }) => ({
            ...about,
            clock: { spent: worked, since: timing.now() },
          }))
        await (renews ? using(kept, go) : go())
      }),
    openPlan: async ({ about, document }) => {
      if (document === undefined) return
      const { window: tabs } = nessa.client
      if (tabs === undefined) throw new Failed("This Nessa can't show it. Open its chat.")
      await inWords(
        tabs.openTab({
          kind: "artifact",
          sessionId: about.chat,
          artifactId: document.artifact,
        }),
      )
    },
    openChat: async (chat) => {
      try {
        await inWords(nessa.open({ kind: "session", sessionId: chat }))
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
        if (underWay(entry)) await close(entry, "It is being deleted.")
        await halt(entry)
        try {
          await stopMachinesOf(entry)
        } catch (cause) {
          // Another window may be giving the machine back just then.
          if (!refusedWith(cause, changed)) throw cause
          await stopMachinesOf(entry)
        }
        for (const key of entry.keys) await inWords(records.delete({ key }))
      })
      void read()
    },
    prefer: (change) => {
      const kept = preferring.then(async () => {
        const held = shown.records
        if (held === undefined) throw new Failed("One moment, then try again.")
        await write(
          settingsKey,
          { ...settingsOf(held), ...change },
          held.get(settingsKey)?.revision ?? 0,
        )
      })
      preferring = kept.catch(() => undefined)
      return kept
    },
    pickFolder: async (asks) =>
      (
        await inWords(
          nessa.pick({ kind: "folder", asks: cutTo(asks, longestAsk), here: true }),
        )
      )?.path,
    pickModel: async ({ provider, model, effort }) => {
      const picked = await inWords(
        nessa.pick({
          kind: "model",
          ...(provider === undefined || model === undefined
            ? {}
            : {
                value: {
                  provider,
                  modelId: model,
                  ...(effort === undefined ? {} : { level: effort }),
                },
              }),
        }),
      )
      if (picked === null) return undefined
      return {
        agent: picked.agent,
        provider: picked.provider,
        model: picked.modelId,
        modelName: picked.name,
        ...(picked.level === undefined ? {} : { effort: picked.level }),
      }
    },
    connect: async (by) => {
      try {
        return (await inWords(nessa.pick({ kind: "account", service: by }))) !== null
      } catch (cause) {
        // A Nessa from before it could do this here.
        if (refusedWith(cause, new Set(["invalid_request"])))
          throw new Failed(
            `Connect ${cloudNames[by]} in Nessa's Settings, under Accounts, then try again.`,
          )
        throw cause
      }
    },
    openTab: async (at, title) => {
      if (nessa.client.window === undefined) return false
      try {
        await nessa.client.window.openTab({ kind: "view", at, title })
        return true
      } catch {
        return false
      }
    },
  }
}
