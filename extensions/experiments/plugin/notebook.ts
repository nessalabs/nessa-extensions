/**
 * An experiment as its records say it. Every record has one writer, so the
 * page and the agents never write over each other.
 *
 *   experiments/<id>/about          the page: goal, helpers, limits, where it stands
 *   experiments/<id>/questions/<n>  an agent: what it needs to know
 *   experiments/<id>/answers/<n>    the page: the person's answer, by the question's number
 *   experiments/<id>/document       the main agent: the plan a person reads and approves
 *   experiments/<id>/place          the main agent: where it suggests the work runs, and why
 *   experiments/<id>/plan           the main agent: the metric, its start, its goal, its limits
 *   experiments/<id>/agents/<id>    who is working, and on what
 *   experiments/<id>/runs/<n>       one change that was tried, numbered by its key
 *   experiments/<id>/pieces/<id>    a small page that draws what a run did
 *   experiments/<id>/notes/<n>      something worth knowing
 *   experiments/<id>/said/<n>       the page: what the person told an agent
 *   experiments/<id>/finish         the main agent: it is done, and why
 *
 * What an agent writes is read one record at a time. One that breaks a rule is
 * left out and named in `problems`; the rest is shown. A field nobody asked
 * for is ignored.
 */
import { z } from "zod/v4"

import { limit, metric as metricShape } from "../model/definition.ts"
import { changedFile, measures, progress, refuseProto } from "../model/experiment.ts"
import { count, id, instant, number, text, tone, value } from "../model/values.ts"
import {
  isGroupOf,
  machine,
  place,
  suggestion,
  type Machine,
  type Suggestion,
} from "./machines.ts"
import type { HeldRecord, Records } from "./records.ts"

export const root = "experiments/"

/** A time as an agent writes one: milliseconds, or an ISO date such as `date -u` prints. */
const time = z
  .union([
    instant,
    z.iso.datetime({ offset: true }).transform((written) => Date.parse(written)),
  ])
  .pipe(instant)

/** A score as a number, or with how far luck moves it. */
const score = z.union([
  value.transform((mean) => ({ mean })),
  z.object({ mean: value, interval: value.nonnegative().exactOptional() }),
])

/** Numbers by the name a person reads. */
const parts = z
  .custom<Readonly<Record<string, number>>>()
  .superRefine(refuseProto)
  .pipe(z.record(text, value))
const settings = z
  .custom<Readonly<Record<string, string | number>>>()
  .superRefine(refuseProto)
  .pipe(z.record(text, z.union([z.string(), number])))

const money = value.nonnegative()

/** The most helpers one experiment is given. */
export const maxHelpers = 5_000

/** The most kinds of helper, each on a model of its own. */
export const maxKinds = 8

/** Which agent and model run something; Nessa's defaults when absent. */
const runner = {
  agent: text.exactOptional(),
  provider: text.exactOptional(),
  model: text.exactOptional(),
  /** What people call the model. */
  modelName: text.exactOptional(),
  /** How long it thinks, as its model names it. */
  effort: text.exactOptional(),
}
export interface Runner {
  readonly agent?: string
  readonly provider?: string
  readonly model?: string
  readonly modelName?: string
  readonly effort?: string
}

/** So many helpers that run on the same. */
export const helper = z.strictObject({
  /** One, when it has a name: experiments made before helpers were counted. */
  count: number.int().min(1).max(maxHelpers).default(1),
  name: text.exactOptional(),
  ...runner,
})
export type Helper = z.output<typeof helper>

/** When an experiment stops by itself: whichever comes first, or never. */
export const limits = z.strictObject({
  /** Stop once the goal the plan names is reached. */
  goal: z.boolean().exactOptional(),
  money: value.positive().exactOptional(),
  minutes: value.positive().exactOptional(),
  runs: number.int().min(1).exactOptional(),
})
export type Limits = z.output<typeof limits>

/** A message an agent is still to be given. It is kept before it is sent, so it is never lost. */
const owed = z.strictObject({
  chat: text,
  text,
  /** The ids it is sent with, however often. */
  send: text,
  execution: text,
  /** Work starts with it, and so does the time. */
  begins: z.boolean(),
  /** What is written down once it is heard, by its key in the experiment. */
  records: z.array(z.strictObject({ key: text, value: z.json() })),
})
export type Owed = z.output<typeof owed>

/** What the page keeps of an experiment. */
export const about = z.strictObject({
  title: text,
  goal: text,
  createdAt: instant,
  chat: text,
  /** The ids its first message is sent with, so a retry sends the same one. */
  requests: z.strictObject({ send: text, execution: text }),
  folder: text.exactOptional(),
  /** What must not get worse. */
  keep: text.exactOptional(),
  /** What leads it. */
  ...runner,
  helpers: z.array(helper).max(maxKinds).exactOptional(),
  limits: limits.exactOptional(),
  /** The machine to rent for it once the plan is approved. This computer when absent. */
  place: place.exactOptional(),
  machine: machine.exactOptional(),
  /** The number of runs, as an experiment made before `limits` says it. */
  runs: number.int().min(1).exactOptional(),
  /** Whether its agent has been given the experiment. */
  started: z.boolean(),
  /** Its plan is still to be approved. */
  step: z
    .enum(["plan", "team", "limits"])
    // Those being made when the plan was not the only step.
    .transform(() => "plan" as const)
    .exactOptional(),
  approvedAt: instant.exactOptional(),
  /** The time worked before now, and since when it works. Paused without `since`. */
  clock: z
    .strictObject({ spent: value.nonnegative(), since: instant.exactOptional() })
    .exactOptional(),
  /** Its agents are still to be stopped while it is `open`. */
  ended: z
    .strictObject({ at: instant, why: text, open: z.literal(true).exactOptional() })
    .exactOptional(),
  /** How far it was when the page last asked the agents to go on: `reachOf`. */
  nudged: count.exactOptional(),
  owed: owed.exactOptional(),
})
export type About = z.output<typeof about>

const metricWritten = metricShape
  .unwrap()
  .strip()
  .partial({ id: true, unit: true, decimals: true })

const plan = z.object({
  metric: metricWritten,
  /** What reaching the goal means, in the metric. */
  target: value.exactOptional(),
  /** Where the metric starts, before any change. */
  baseline: z
    .object({
      score: score.exactOptional(),
      measures: measures.exactOptional(),
      parts: parts.exactOptional(),
      saw: z.json().exactOptional(),
    })
    .exactOptional(),
  guardrails: z
    .array(z.object({ id, metric: metricWritten, limit: limit.unwrap().strip() }))
    .exactOptional(),
  /** What luck alone moves the metric by. */
  noise: value.nonnegative().exactOptional(),
  /** What it is measured on. */
  measuredOn: text.exactOptional(),
  areas: z
    .array(z.object({ id, name: text, idea: text.exactOptional() }))
    .exactOptional(),
  /** What `parts` breaks the metric into: "topic", "step". */
  partsBy: text.exactOptional(),
  /** What a run's `curve` shows. */
  curve: z.object({ x: text, y: text }).exactOptional(),
})
export type Plan = z.output<typeof plan>

const run = z
  .object({
    outcome: z.enum(["running", "kept", "rejected", "stopped"]),
    summary: text,
    reason: text.exactOptional(),
    startedAt: time,
    settledAt: time.exactOptional(),
    /** The run it was built on; the start when absent. */
    parent: number.int().min(1).exactOptional(),
    score: score.exactOptional(),
    measures: measures.exactOptional(),
    parts: parts.exactOptional(),
    settings: settings.exactOptional(),
    curve: z
      .array(z.tuple([value, value]))
      .max(400)
      .exactOptional(),
    area: id.exactOptional(),
    agent: id.exactOptional(),
    progress: progress.exactOptional(),
    money: money.exactOptional(),
    files: z.array(changedFile.unwrap().strip()).exactOptional(),
    diff: z.string().exactOptional(),
    /** Cases it changed the outcome of. */
    moved: z
      .array(
        z.object({
          title: text,
          move: z.enum(["fixed", "broken"]),
          before: z.string().exactOptional(),
          after: z.string().exactOptional(),
        }),
      )
      .exactOptional(),
    /** What a piece draws this run from. */
    saw: z.json().exactOptional(),
  })
  .refine((each) => !decided(each.outcome) || each.score !== undefined, {
    error: "a run that was kept or rejected has a score",
    path: ["score"],
  })
export type WrittenRun = z.output<typeof run>

function decided(outcome: "running" | "kept" | "rejected" | "stopped"): boolean {
  return outcome === "kept" || outcome === "rejected"
}

const agent = z.object({
  name: text,
  brief: text,
  since: time,
  area: id.exactOptional(),
  model: text.exactOptional(),
  /** The run it is measuring, or else what it is doing. */
  run: number.int().min(1).exactOptional(),
  doing: z.enum(["drafting", "diagnosing", "resting"]).exactOptional(),
  note: text.exactOptional(),
  /** Its chat, when it is not the main agent's. */
  chat: text.exactOptional(),
})
export type WrittenAgent = z.output<typeof agent>

const note = z.object({
  text,
  title: text.exactOptional(),
  at: time,
  tone: tone.exactOptional(),
  run: number.int().min(1).exactOptional(),
})
export type Note = z.output<typeof note>

const question = z.object({
  text,
  why: text.exactOptional(),
  options: z.array(text).max(6).exactOptional(),
  /** What the answer is, when it is not words. */
  wants: z.literal("folder").exactOptional(),
  by: text.exactOptional(),
})
export type Question = z.output<typeof question> & {
  readonly number: number
  readonly chat: string | undefined
  readonly revision: number
}

/** `asked` is the revision of the question it answers: one written anew is asked anew. */
const answer = z.strictObject({ text, at: instant, asked: count })

/** The plan a person reads: a document among the chat's artifacts. */
const document = z.object({ artifact: z.string().regex(/^[0-9a-f]{32}$/), about: text })
export type Document = z.output<typeof document>
/** A plan from before it was a document of the chat. It is shown no more, and is no mistake. */
const older = z.object({ parts: z.array(z.unknown()) })

const piece = z.object({ name: text, html: text, by: text.exactOptional() })
export type Piece = z.output<typeof piece> & { readonly id: string }

const said = z.strictObject({ text, at: instant, to: text })
export type Said = z.output<typeof said>

const finish = z.object({ text, at: time })

/** A record that is not shown, and why. */
export interface RecordProblem {
  readonly key: string
  readonly message: string
}

/** One experiment as its records say it. */
export interface Entry {
  readonly id: string
  readonly about: About
  readonly aboutRevision: number
  /** `about` can't be read, or an agent wrote over it: all to do is delete it. */
  readonly broken: boolean
  /** Its agent has it: the page said so, or the agent has written something. */
  readonly started: boolean
  /** The newest revision among what its agents wrote. */
  readonly written: number
  /** The keys of everything it keeps, for deleting it. `about` is last. */
  readonly keys: readonly string[]
  readonly questions: readonly Question[]
  readonly answers: ReadonlyMap<number, string>
  readonly document: Document | undefined
  readonly documentRevision: number
  readonly plan: Plan | undefined
  readonly planRevision: number
  readonly suggested: Suggestion | undefined
  readonly runs: ReadonlyMap<number, WrittenRun>
  readonly agents: ReadonlyMap<string, WrittenAgent>
  /** The chats its records were written from. */
  readonly writers: readonly string[]
  readonly pieces: readonly Piece[]
  readonly notes: readonly Note[]
  readonly said: readonly Said[]
  readonly finish: z.output<typeof finish> | undefined
  readonly problems: readonly RecordProblem[]
  /** The newest revision among the records that are not shown, or 0. */
  readonly problemsRevision: number
}

/** The questions nobody has answered yet, oldest first. */
export function unanswered(entry: Entry): readonly Question[] {
  return entry.questions.filter((each) => !entry.answers.has(each.number))
}

/** How far it is, counted so that going on without a result is told from progress. */
export function reachOf(entry: Entry): number {
  const settled = [...entry.runs.values()].filter((each) => each.settledAt !== undefined)
  return settled.length + (entry.plan?.baseline?.score === undefined ? 0 : 1)
}

/** The limits a person set. */
export function limitsOf(made: About): Limits {
  return made.limits ?? (made.runs === undefined ? {} : { runs: made.runs })
}

/** `about` in what `record.read` answers, when it can be read. */
export function aboutRead(record: unknown): About | undefined {
  const held = z.object({ json: z.string() }).safeParse(record)
  if (!held.success) return undefined
  try {
    return about.safeParse(JSON.parse(held.data.json)).data
  } catch {
    return undefined
  }
}

/** The machine a kept `about` names for this experiment, also when the rest can't be read. */
export function machineOf(id: string, record: unknown): Machine | undefined {
  const held = z.object({ json: z.string() }).safeParse(record).data
  if (held === undefined) return undefined
  try {
    const read = z.object({ machine }).safeParse(JSON.parse(held.json)).data
    return read !== undefined && isGroupOf(id, read.machine.group)
      ? read.machine
      : undefined
  } catch {
    return undefined
  }
}

function wrong(error: z.ZodError): string {
  return error.issues
    .slice(0, 3)
    .map((issue) =>
      issue.path.length === 0
        ? issue.message
        : `${issue.path.map(String).join(".")}: ${issue.message}`,
    )
    .join("; ")
}

/** The whole number a key ends in, from 1. */
function numbered(name: string): number | undefined {
  return /^[1-9][0-9]{0,8}$/.test(name) ? Number(name) : undefined
}

function grouped(records: Records): ReadonlyMap<string, readonly HeldRecord[]> {
  const byExperiment = new Map<string, HeldRecord[]>()
  for (const record of records.values()) {
    if (!record.key.startsWith(root)) continue
    const name = record.key.slice(root.length).split("/", 1)[0] ?? ""
    const held = byExperiment.get(name)
    if (held === undefined) byExperiment.set(name, [record])
    else held.push(record)
  }
  return byExperiment
}

/** The keys left from experiments that are gone: those with no `about`. */
export function orphans(records: Records): readonly string[] {
  return [...grouped(records)].flatMap(([name, held]) =>
    records.has(`${root}${name}/about`) ? [] : held.map((each) => each.key),
  )
}

/** What was last made of the records that start with this one. */
const lastRead = new WeakMap<
  HeldRecord,
  { readonly held: readonly HeldRecord[]; readonly entry: Entry | undefined }
>()

/** `entryOf`, or what it last answered when none of `held` changed. */
function entryHeld(name: string, held: readonly HeldRecord[]): Entry | undefined {
  const [first] = held
  if (first === undefined) return undefined
  const last = lastRead.get(first)
  if (
    last?.held.length === held.length &&
    last.held.every((each, index) => each === held[index])
  )
    return last.entry
  const entry = entryOf(name, held)
  lastRead.set(first, { held, entry })
  return entry
}

/**
 * Every experiment `records` holds, newest first. O(records), and only an
 * experiment whose records changed is read again.
 */
export function entries(records: Records): readonly Entry[] {
  const read: Entry[] = []
  for (const [name, held] of grouped(records)) {
    const entry = entryHeld(name, held)
    if (entry !== undefined) read.push(entry)
  }
  return read.sort(
    (one, other) =>
      other.about.createdAt - one.about.createdAt || (one.id < other.id ? -1 : 1),
  )
}

const nothing = {
  questions: [],
  answers: new Map(),
  document: undefined,
  documentRevision: 0,
  plan: undefined,
  planRevision: 0,
  suggested: undefined,
  runs: new Map(),
  agents: new Map(),
  writers: [],
  pieces: [],
  notes: [],
  said: [],
  finish: undefined,
  problems: [],
  problemsRevision: 0,
} satisfies Partial<Entry>

function entryOf(name: string, held: readonly HeldRecord[]): Entry | undefined {
  const base = `${root}${name}/`
  const keys = held
    .map((each) => each.key)
    .sort((one, other) => rank(one, base) - rank(other, base))
  const card = held.find((each) => each.key === `${base}about`)
  if (card === undefined) return undefined
  const written = held.reduce(
    (newest, each) =>
      each.chat === undefined ? newest : Math.max(newest, each.revision),
    0,
  )
  const writers = [
    ...new Set(held.flatMap((each) => (each.chat === undefined ? [] : [each.chat]))),
  ]
  const made = about.safeParse(card.value)
  if (!made.success || card.chat !== undefined)
    return {
      ...nothing,
      id: name,
      about: {
        title: `Experiment ${name}`,
        goal: "What this experiment was made with can't be read any more.",
        createdAt: 0,
        chat: z.object({ chat: text }).safeParse(card.value).data?.chat ?? "",
        requests: { send: "", execution: "" },
        started: true,
      },
      writers,
      aboutRevision: card.revision,
      broken: true,
      started: true,
      written,
      keys,
    }

  const problems: RecordProblem[] = []
  /** Reads one record; what does not fit goes to `problems`. */
  const read = <Shape extends z.ZodType>(
    record: HeldRecord | undefined,
    shape: Shape,
  ): z.output<Shape> | undefined => {
    if (record === undefined) return undefined
    const parsed = shape.safeParse(record.value)
    if (parsed.success) return parsed.data
    problems.push({ key: record.key, message: wrong(parsed.error) })
    return undefined
  }
  const only = (part: string) => held.find((each) => each.key === `${base}${part}`)
  const under = (part: string) =>
    held
      .filter((each) => each.key.startsWith(`${base}${part}/`))
      .map((record) => ({ record, own: record.key.slice(base.length + part.length + 1) }))
  /** The records under `part`, by the number each key ends in, in that order. */
  const byNumber = <Shape extends z.ZodType>(part: string, shape: Shape) =>
    under(part)
      .flatMap(({ record, own }) => {
        const at = numbered(own)
        if (at === undefined) {
          problems.push({
            key: record.key,
            message: "the key ends in a whole number, from 1",
          })
          return []
        }
        const found = read(record, shape)
        return found === undefined ? [] : [{ at, record, value: found }]
      })
      .sort((one, other) => one.at - other.at)
  const byId = <Shape extends z.ZodType>(part: string, shape: Shape) =>
    under(part).flatMap(({ record, own }) => {
      if (!id.safeParse(own).success) {
        problems.push({ key: record.key, message: "the key ends in an id" })
        return []
      }
      const found = read(record, shape)
      return found === undefined ? [] : [{ own, record, value: found }]
    })
  const fromPage = (each: { readonly record: HeldRecord }) =>
    each.record.chat === undefined

  const agents = new Map(
    byId("agents", agent).map(({ own, record, value: found }) => {
      const { chat = record.chat, ...rest } = found
      return [
        own,
        chat === undefined || chat === made.data.chat ? rest : { ...rest, chat },
      ] as const
    }),
  )
  const runs = connected(
    byNumber("runs", run).map(({ at, record, value: found }) => ({
      at,
      key: record.key,
      value: found,
    })),
    problems,
  )
  const planned = only("document")
  const page = older.safeParse(planned?.value).success ? undefined : planned
  const questions = byNumber("questions", question).map(
    ({ at, record, value: found }) => ({
      ...found,
      number: at,
      chat: record.chat,
      revision: record.revision,
    }),
  )
  const asked = new Map(questions.map((each) => [each.number, each.revision]))
  return {
    id: name,
    about: made.data,
    aboutRevision: card.revision,
    broken: false,
    started: made.data.started || written > 0,
    written,
    keys,
    questions,
    answers: new Map(
      byNumber("answers", answer)
        .filter((each) => fromPage(each) && asked.get(each.at) === each.value.asked)
        .map((each) => [each.at, each.value.text]),
    ),
    document: read(page, document),
    documentRevision: page?.revision ?? 0,
    plan: read(only("plan"), plan),
    planRevision: only("plan")?.revision ?? 0,
    suggested: read(only("place"), suggestion),
    runs,
    agents,
    writers,
    pieces: byId("pieces", piece).map(({ own, value: found }) => ({ ...found, id: own })),
    notes: byNumber("notes", note).map((each) => each.value),
    said: byNumber("said", said)
      .filter(fromPage)
      .map((each) => each.value),
    finish: read(only("finish"), finish),
    problems,
    problemsRevision: revisionOf(problems, held),
  }
}

/**
 * The runs that lead back to the start. One that builds on a run that is not
 * there, or on a later one, can't be placed, and neither can what builds on it.
 * O(runs): a run is only ever built on an earlier one.
 */
function connected(
  written: readonly {
    readonly at: number
    readonly key: string
    readonly value: WrittenRun
  }[],
  problems: RecordProblem[],
): ReadonlyMap<number, WrittenRun> {
  const runs = new Map<number, WrittenRun>()
  for (const { at, key, value: found } of written) {
    if (found.parent !== undefined && !runs.has(found.parent))
      problems.push({
        key,
        message:
          found.parent >= at
            ? "parent: a run builds on an earlier one"
            : `parent: run ${found.parent} is missing or can't be shown`,
      })
    else runs.set(at, found)
  }
  return runs
}

function revisionOf(
  problems: readonly RecordProblem[],
  held: readonly HeldRecord[],
): number {
  const listed = new Set(problems.map((problem) => problem.key))
  return held.reduce(
    (newest, each) => (listed.has(each.key) ? Math.max(newest, each.revision) : newest),
    0,
  )
}

/** `about` goes last, so a delete that stops half way can be asked for again. */
function rank(key: string, base: string): number {
  return key === `${base}about` ? 1 : 0
}
