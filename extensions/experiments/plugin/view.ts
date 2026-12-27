/**
 * An experiment as the screens read it: its records, the time, and which of
 * its chats are at work, put together once so that every screen says the same.
 * Pure. Numbers are written by the model's one formatter.
 *
 * One rule decides what is more than luck: a change counts when it is larger
 * than the plan's `noise`, or than the run's own interval when that is wider.
 */
import { formatSize, formatValue, type Metric } from "../model/index.ts"
import { costSoFar, isLive, isOwed, type Machine } from "./machines.ts"
import {
  limitsOf,
  unanswered,
  type Entry,
  type Limits,
  type Question,
  type WrittenAgent,
  type WrittenRun,
} from "./notebook.ts"
import { dollars, duration } from "./words.ts"

export { dollars, duration }

/** A chat of an experiment's, as Nessa lists it. */
export interface Chat {
  readonly running: boolean
  /** It waits for the person: a question or a review of its own. */
  readonly waiting: boolean
}
export type Chats = ReadonlyMap<string, Chat>

export type Verdict =
  "running" | "stopped" | "kept" | "noise" | "worse" | "limit" | "rejected"

export interface Guard {
  readonly id: string
  readonly name: string
  readonly start: number | undefined
  /** The most, or the least, it may be. */
  readonly bound: number | undefined
  readonly atMost: boolean
  readonly format: (value: number) => string
}

export interface Run {
  readonly n: number
  readonly title: string
  readonly verdict: Verdict
  /** Under way, or stopped before it had a score. */
  readonly open: boolean
  readonly score: number | undefined
  readonly interval: number | undefined
  /** The run it was built on, or nothing for the start. */
  readonly parent: Run | undefined
  /** The score it was built on. */
  readonly from: number | undefined
  readonly change: number | undefined
  readonly clear: boolean
  readonly why: string
  readonly startedAt: number
  readonly minutes: number
  readonly money: number | undefined
  /** How far it is, 0 to 1, when the agent says. */
  readonly progress: number | undefined
  readonly approach: Approach | undefined
  readonly agent: Member | undefined
  readonly written: WrittenRun
}

export interface Approach {
  readonly id: string
  readonly name: string
  readonly idea: string | undefined
  readonly hue: number
}

export type Tone = "on" | "plan" | "rest" | "wait"

export interface Member {
  readonly id: string
  readonly name: string
  readonly leads: boolean
  readonly brief: string
  readonly model: string | undefined
  readonly chat: string | undefined
  readonly approach: Approach | undefined
  readonly status: { readonly word: string; readonly tone: Tone; readonly line: string }
  readonly run: number | undefined
  /** Whether its chat is at work, as Nessa says. */
  readonly atWork: boolean | undefined
}

export type State =
  "broken" | "unstarted" | "setup" | "review" | "running" | "still" | "paused" | "done"

/** One of the ways it ends by itself, and how much of it is used. */
export interface Stop {
  readonly id: "goal" | "money" | "minutes" | "runs"
  readonly name: string
  readonly now: string
  readonly max: string
  readonly share: number
  /** Why it ended, once this is used up. */
  readonly why: string
}

/** A rented machine as it stands. */
export interface Rented {
  readonly held: Machine
  /** It may still run, and cost money. */
  readonly live: boolean
  /** Its time was up before it was given back. */
  readonly over: boolean
  /** Nobody heard yet that it stopped. */
  readonly owed: boolean
  /** An estimate, in dollars. */
  readonly cost: number | undefined
}

export interface Experiment {
  readonly entry: Entry
  readonly state: State
  readonly questions: readonly Question[]
  readonly metric: Metric | undefined
  readonly up: boolean
  readonly noise: number
  readonly start: number | undefined
  readonly target: number | undefined
  readonly guards: readonly Guard[]
  readonly approaches: readonly Approach[]
  readonly runs: readonly Run[]
  readonly settled: readonly Run[]
  readonly kept: readonly Run[]
  readonly live: readonly Run[]
  readonly best: Run | undefined
  /** Where it stands: the best run's score, or the start's. */
  readonly score: number | undefined
  readonly members: readonly Member[]
  /** The machine it rented, the newest one. */
  readonly machine: Rented | undefined
  /** Money the agents reported and what the machine cost, or nothing when neither is known. */
  readonly money: number | undefined
  readonly minutes: number
  readonly limits: Limits
  readonly stops: readonly Stop[]
  readonly reached: boolean
  /** Why it ended, in words. */
  readonly ended: string | undefined
}

const minute = 60_000

export function ago(at: number, now: number): string {
  const minutes = (now - at) / minute
  if (minutes < 1) return "just now"
  if (minutes < 60) return `${Math.floor(minutes)} min ago`
  if (minutes < 1_440) return `${Math.floor(minutes / 60)} h ago`
  return minutes < 2_880 ? "yesterday" : `${Math.floor(minutes / 1_440)} days ago`
}

export const counted = (n: number, one: string, other = `${one}s`) =>
  `${n.toLocaleString("en-US")} ${n === 1 ? one : other}`

export const listOf = (words: readonly string[], last = "and") =>
  words.length < 2
    ? words.join("")
    : `${words.slice(0, -1).join(", ")} ${last} ${words.at(-1) ?? ""}`

/** The time it has worked, in minutes: paused time is not counted. */
export function minutesOf(entry: Entry, now: number): number {
  const { clock, createdAt, started, step } = entry.about
  // Making the plan is not counted: the limits are for the work.
  if (clock === undefined)
    return started && step === undefined ? Math.max(0, now - createdAt) / minute : 0
  const since = clock.since === undefined ? 0 : Math.max(0, now - clock.since)
  return (clock.spent + since) / minute
}

function metricOf(
  written: NonNullable<Entry["plan"]>["metric"],
  fallback: string,
): Metric {
  return {
    ...written,
    id: written.id ?? fallback,
    unit: written.unit ?? "",
    decimals: written.decimals ?? 1,
  }
}

/** A value of `metric` with its thousands set apart. */
export function written(metric: Metric, value: number): string {
  return grouped(formatValue(metric, value))
}

/** Thousands set apart, and a unit that is a word set off from its number. */
function grouped(formatted: string): string {
  return formatted
    .replace(/\d{4,}/, (digits) => Number(digits).toLocaleString("en-US"))
    .replace(/^(\D*\d[\d.,]*)(?=\p{L}{2})/u, "$1 ")
}

/** A change with its sign, and in points when the metric is a share. */
export function signed(metric: Metric, change: number): string {
  const size = grouped(
    formatSize(
      metric.unit === "%" && metric.deltaUnit === undefined
        ? { ...metric, deltaUnit: " points" }
        : metric,
      Math.abs(change),
    ),
  )
  return change === 0 ? size : `${change > 0 ? "+" : "−"}${size}`
}

export function sized(metric: Metric, size: number): string {
  return signed(metric, Math.abs(size)).replace("+", "")
}

/** Whether `one` is better than `other` in this experiment. */
export function better(up: boolean, one: number, other: number): boolean {
  return up ? one > other : one < other
}

function guardsOf(entry: Entry): readonly Guard[] {
  return (entry.plan?.guardrails ?? []).map((guard) => {
    const metric = metricOf(guard.metric, guard.id)
    const measures = entry.plan?.baseline?.measures
    const start =
      measures !== undefined && Object.hasOwn(measures, guard.id)
        ? measures[guard.id]
        : undefined
    const { bound, value, relativeTo } = guard.limit
    return {
      id: guard.id,
      name: metric.name,
      start,
      bound:
        relativeTo === undefined
          ? value
          : start === undefined
            ? undefined
            : value * start,
      atMost: bound === "at-most",
      format: (each: number) => written(metric, each),
    }
  })
}

export function measured(run: Run, guard: Guard): number | undefined {
  const { measures } = run.written
  return measures !== undefined && Object.hasOwn(measures, guard.id)
    ? measures[guard.id]
    : undefined
}

export function breaks(guard: Guard, value: number | undefined): boolean {
  if (value === undefined || guard.bound === undefined) return false
  return guard.atMost ? value > guard.bound : value < guard.bound
}

function runsOf(
  entry: Entry,
  how: {
    readonly now: number
    readonly up: boolean
    readonly noise: number
    readonly start: number | undefined
    readonly going: boolean
    readonly guards: readonly Guard[]
    readonly approaches: readonly Approach[]
    readonly members: readonly Member[]
  },
): readonly Run[] {
  const placed = new Map<number, Run>()
  for (const [n, each] of entry.runs) {
    const parent = each.parent === undefined ? undefined : placed.get(each.parent)
    const from = parent === undefined ? how.start : parent.score
    // Nothing measures a run while the experiment is paused or over.
    const running = each.outcome === "running" && how.going
    const open = running || each.outcome === "running" || each.outcome === "stopped"
    const score = open ? undefined : each.score?.mean
    const interval: number | undefined =
      each.score !== undefined && "interval" in each.score
        ? each.score.interval
        : undefined
    const change = score === undefined || from === undefined ? undefined : score - from
    const clear =
      change !== undefined && Math.abs(change) > Math.max(how.noise, interval ?? 0)
    const over = how.guards.some((guard) =>
      breaks(
        guard,
        each.measures !== undefined && Object.hasOwn(each.measures, guard.id)
          ? each.measures[guard.id]
          : undefined,
      ),
    )
    const verdict: Verdict = running
      ? "running"
      : open
        ? "stopped"
        : each.outcome === "kept"
          ? "kept"
          : over
            ? "limit"
            : !clear
              ? "noise"
              : change !== undefined && better(how.up, change, 0)
                ? "rejected"
                : "worse"
    const settledAt = each.settledAt ?? (running ? how.now : each.startedAt)
    placed.set(n, {
      n,
      title: each.summary,
      verdict,
      open,
      score,
      interval,
      parent,
      from,
      change,
      clear,
      why: each.reason ?? "",
      startedAt: each.startedAt,
      minutes: Math.max(0, settledAt - each.startedAt) / minute,
      money: each.money,
      progress:
        running && each.progress !== undefined && each.progress.total > 0
          ? Math.min(1, each.progress.done / each.progress.total)
          : undefined,
      approach: how.approaches.find((area) => area.id === each.area),
      agent: how.members.find((member) => member.id === each.agent),
      written: each,
    })
  }
  return [...placed.values()]
}

const statusOf: Record<
  NonNullable<WrittenAgent["doing"]>,
  { readonly word: string; readonly tone: Tone }
> = {
  drafting: { word: "Planning", tone: "plan" },
  diagnosing: { word: "Looking into it", tone: "plan" },
  resting: { word: "Resting", tone: "rest" },
}

function membersOf(
  entry: Entry,
  chats: Chats | undefined,
  state: State,
  approaches: readonly Approach[],
): readonly Member[] {
  const { about } = entry
  const going = state === "running"
  const asked = unanswered(entry)
  const member = (
    id: string,
    leads: boolean,
    name: string,
    found: WrittenAgent | undefined,
    chat: string | undefined,
    fallback: string,
  ): Member => {
    const run = found?.run === undefined ? undefined : entry.runs.get(found.run)
    const measuring = going && run?.outcome === "running"
    const held = chat === undefined ? undefined : chats?.get(chat)
    const asks = asked.some(
      (each) => each.by === name || (leads && each.by === undefined),
    )
    const line =
      run !== undefined && measuring
        ? run.summary
        : (found?.note ?? found?.brief ?? fallback)
    const status = (() => {
      if (state === "done") return { word: "Done", tone: "rest" as const, line }
      if (state === "paused") return { word: "Paused", tone: "rest" as const, line }
      if (asks || held?.waiting === true)
        return { word: "Asks you", tone: "wait" as const, line }
      if (held?.running === false && going)
        return { word: "Resting", tone: "rest" as const, line }
      if (measuring) return { word: "Working", tone: "on" as const, line }
      if (found?.doing !== undefined) return { ...statusOf[found.doing], line }
      return held?.running === true
        ? { word: "Working", tone: "on" as const, line }
        : { word: "Waiting", tone: "rest" as const, line }
    })()
    return {
      id,
      name,
      leads,
      brief: found?.brief ?? fallback,
      model: found?.model,
      chat,
      approach: approaches.find((area) => area.id === found?.area),
      status,
      run: measuring ? found?.run : undefined,
      atWork: chats === undefined ? undefined : held?.running === true,
    }
  }
  const all = [...entry.agents]
  const own = all.find(([id, each]) => id === "lead" || each.chat === undefined)
  const taken = new Set(own === undefined ? [] : [own[0]])
  const lead = member(
    own?.[0] ?? "lead",
    true,
    own?.[1].name ?? "Lead",
    own?.[1],
    about.chat,
    "Decides what to try and what to keep",
  )
  const named = (about.helpers ?? []).flatMap((helper) =>
    helper.name === undefined ? [] : [{ ...helper, name: helper.name }],
  )
  const picked = named.map((helper) => {
    const found = all.find(
      ([id, each]) =>
        !taken.has(id) && each.name.toLowerCase() === helper.name.toLowerCase(),
    )
    if (found !== undefined) taken.add(found[0])
    const made = member(
      found?.[0] ?? helper.name.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
      false,
      helper.name,
      found?.[1],
      found?.[1].chat,
      "Has not started yet",
    )
    return made.model === undefined && helper.model !== undefined
      ? { ...made, model: helper.model }
      : made
  })
  const others = all
    .filter(([id]) => !taken.has(id))
    .map(([id, each]) => member(id, false, each.name, each, each.chat, each.brief))
  return [lead, ...picked, ...others]
}

function stateOf(entry: Entry, chats: Chats | undefined): State {
  const { about } = entry
  if (entry.broken) return "broken"
  if (!entry.started) return "unstarted"
  if (about.ended !== undefined || entry.finish !== undefined) return "done"
  if (about.step !== undefined)
    return entry.document !== undefined && entry.plan !== undefined ? "review" : "setup"
  if (about.clock !== undefined && about.clock.since === undefined) return "paused"
  if (chats === undefined || unanswered(entry).length > 0) return "running"
  return chatsOf(entry).some((chat) => {
    const held = chats.get(chat)
    return held?.running === true || held?.waiting === true
  })
    ? "running"
    : "still"
}

/** The chats of an experiment: the main agent's, then those its helpers name or write from. */
export function chatsOf(entry: Entry): readonly string[] {
  return [
    ...new Set([
      entry.about.chat,
      ...[...entry.agents.values()].flatMap((each) =>
        each.chat === undefined ? [] : [each.chat],
      ),
      ...entry.writers,
    ]),
  ].filter((chat) => chat !== "")
}

function stopsOf(
  limits: Limits,
  at: {
    readonly metric: Metric | undefined
    readonly start: number | undefined
    readonly score: number | undefined
    readonly target: number | undefined
    readonly reached: boolean
    readonly money: number | undefined
    readonly minutes: number
    readonly runs: number
  },
): readonly Stop[] {
  const { metric, start, score, target } = at
  const stops: Stop[] = []
  if (limits.goal === true && metric !== undefined && target !== undefined) {
    const way = start === undefined || start === target ? undefined : target - start
    stops.push({
      id: "goal",
      name: "The goal",
      now: score === undefined ? "not measured" : written(metric, score),
      max: written(metric, target),
      share: at.reached
        ? 1
        : way === undefined || score === undefined || start === undefined
          ? 0
          : Math.min(0.99, Math.max(0, (score - start) / way)),
      why: `It reached ${written(metric, target)}`,
    })
  }
  if (limits.money !== undefined)
    stops.push({
      id: "money",
      name: "Money",
      now: dollars(at.money ?? 0),
      max: dollars(limits.money),
      share: (at.money ?? 0) / limits.money,
      why: `The ${dollars(limits.money)} is spent`,
    })
  if (limits.minutes !== undefined)
    stops.push({
      id: "minutes",
      name: "Time",
      now: duration(at.minutes),
      max: duration(limits.minutes),
      share: at.minutes / limits.minutes,
      why: `The ${duration(limits.minutes)} are up`,
    })
  if (limits.runs !== undefined)
    stops.push({
      id: "runs",
      name: "Runs",
      now: at.runs.toLocaleString("en-US"),
      max: limits.runs.toLocaleString("en-US"),
      share: at.runs / limits.runs,
      why: `${counted(limits.runs, "run is", "runs are")} done`,
    })
  return stops
}

/** The experiment as it stands at `now`. O(records). */
export function experimentOf(
  entry: Entry,
  chats: Chats | undefined,
  now: number,
): Experiment {
  const { plan, about } = entry
  const state = stateOf(entry, chats)
  const metric = plan === undefined ? undefined : metricOf(plan.metric, "metric")
  const up = metric?.better !== "down"
  const noise = plan?.noise ?? 0
  const start = plan?.baseline?.score?.mean
  const target = plan?.target
  const guards = guardsOf(entry)
  const approaches = (plan?.areas ?? []).map((area, index) => ({
    id: area.id,
    name: area.name,
    idea: area.idea,
    hue: (index % 8) + 1,
  }))
  const members = membersOf(entry, chats, state, approaches)
  const runs = runsOf(entry, {
    now,
    up,
    noise,
    start,
    going: state === "running" || state === "still",
    guards,
    approaches,
    members,
  })
  const kept = runs.filter((run) => run.verdict === "kept")
  const settled = runs.filter((run) => !run.open)
  // The main agent decides what is kept, and each kept run is the new best.
  const best = [...kept]
    .sort(
      (one, other) =>
        (one.written.settledAt ?? 0) - (other.written.settledAt ?? 0) || one.n - other.n,
    )
    .at(-1)
  const score = best?.score ?? start
  const reached =
    target !== undefined && best?.score !== undefined && !better(up, target, best.score)
  const reported = runs.flatMap((run) => (run.money === undefined ? [] : [run.money]))
  const machine = rentedOf(about.machine, now)
  const costs = [...reported, ...(machine?.cost === undefined ? [] : [machine.cost])]
  const money =
    costs.length === 0 ? undefined : costs.reduce((sum, each) => sum + each, 0)
  const minutes = minutesOf(entry, now)
  const limits = limitsOf(about)
  return {
    entry,
    state,
    questions: unanswered(entry),
    metric,
    up,
    noise,
    start,
    target,
    guards,
    approaches,
    runs,
    settled,
    kept,
    live: runs.filter((run) => run.verdict === "running"),
    best,
    score,
    members,
    machine,
    money,
    minutes,
    limits,
    stops: stopsOf(limits, {
      metric,
      start,
      score,
      target,
      reached,
      money,
      minutes,
      runs: settled.length,
    }),
    reached,
    ended: about.ended?.why ?? entry.finish?.text,
  }
}

function rentedOf(held: Machine | undefined, now: number): Rented | undefined {
  return held === undefined
    ? undefined
    : {
        held,
        live: isLive(held, now),
        over: held.stopped === undefined && now >= held.until,
        owed: isOwed(held),
        cost: costSoFar(held, now),
      }
}

/** Why nothing more may be spent, when the money is used up. */
export const moneyHit = (experiment: Experiment): string | undefined =>
  experiment.stops.find((stop) => stop.id === "money" && stop.share >= 1)?.why

/** Why it ends now, when a limit is used up, or the time of its machine is. */
export function limitHit(experiment: Experiment): string | undefined {
  return (
    experiment.stops.find((stop) => stop.share >= 1)?.why ??
    (experiment.entry.about.place !== undefined && experiment.machine?.over === true
      ? "The time of its machine is up"
      : undefined)
  )
}

/** A run and what it was built on, back to the start, oldest first. O(depth). */
export function lineage(run: Run): readonly Run[] {
  const all: Run[] = []
  for (let at: Run | undefined = run; at !== undefined; at = at.parent) all.unshift(at)
  return all
}

/** How far short of its goal it is, in words, or nothing when it is there or has none. */
export function short(experiment: Experiment): string | undefined {
  const { metric, target, score, reached } = experiment
  if (metric === undefined || target === undefined || score === undefined || reached)
    return undefined
  return `${sized(metric, target - score)} short of the goal`
}

/** What has come of it so far, in a sentence or two. */
export function summary(experiment: Experiment): string {
  const { settled, kept, live, state, start } = experiment
  const over = state === "done"
  if (settled.length === 0) {
    if (over) return "It ended before the first run was finished."
    if (live.length > 0) return "The first results are being measured."
    return start === undefined
      ? "Measuring where it starts."
      : "It knows where it starts. The first change comes next."
  }
  if (kept.length === 0)
    return `${counted(settled.length, "change")} tried, and none has clearly helped${over ? "" : " yet"}.`
  const [most] = [...kept].sort(
    (one, other) => Math.abs(other.change ?? 0) - Math.abs(one.change ?? 0),
  )
  return `${settled.length} tried, ${kept.length} kept. What helped most: ${lowered(most?.title ?? "")}.`
}

export const lowered = (title: string) =>
  /^[A-Z][a-z]/.test(title) ? title.charAt(0).toLowerCase() + title.slice(1) : title

/** How close it is to its goal, for the light on its card: 0 to 1. */
export function nearness(experiment: Experiment): number {
  const { best, target, start, score, kept } = experiment
  if (best === undefined) return 0.05
  if (target === undefined || start === undefined || score === undefined)
    return 0.5 + Math.min(0.5, kept.length / 40)
  return target === start
    ? 1
    : Math.max(0.05, Math.min(1, (score - start) / (target - start)))
}
