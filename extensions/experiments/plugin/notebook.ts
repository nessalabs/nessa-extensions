/**
 * An experiment as its records say it: the plan, the runs, the notes and the
 * agents, each a record of its own, so an agent adds a run by writing one
 * small record and two agents never write the same one.
 *
 *   experiments/<id>/about        the page: title, goal, its chat
 *   experiments/<id>/plan         the main agent: metric, baseline, areas
 *   experiments/<id>/runs/<n>     one run, numbered by its key
 *   experiments/<id>/agents/<id>  who is working, and on what
 *   experiments/<id>/notes/<n>    something worth saying
 *
 * The agent's shapes are smaller than the model's: what the page can fill in
 * (ids, verdicts, one split, a hue and a glyph for an area) it does here, and
 * `validateExperiment` still decides whether the whole is an experiment. A
 * record that breaks a rule is left out and named in `problems`; the rest is
 * shown. The best runs are the kept ones in the order they settled: the
 * verdict is the main agent's, and it is written once.
 */
import { z } from "zod/v4"

import { limit, metric as metricShape } from "../model/definition.ts"
import {
  cases,
  changedFile,
  measures,
  progress,
  refuseProto,
  score,
} from "../model/experiment.ts"
import {
  validateExperiment,
  type Experiment,
  type ExperimentInput,
  type Problem,
} from "../model/index.ts"
import { id, instant, number, text, tone, value } from "../model/values.ts"
import type { HeldRecord, Records } from "./records.ts"

export const root = "experiments/"

/** A time as an agent writes one: milliseconds, or an ISO date such as `date -u` prints. */
const time = z
  .union([
    instant,
    z.iso.datetime({ offset: true }).transform((written) => Date.parse(written)),
  ])
  .pipe(instant)

/** A score as a number, or with the half-width of its interval. */
const scoreWritten = z.union([value.transform((mean) => ({ mean })), score])

const scoresWritten = z
  .custom<Readonly<Record<string, z.input<typeof scoreWritten>>>>()
  .superRefine(refuseProto)
  .pipe(z.record(id, scoreWritten))

/** What the page writes when an experiment is made. */
export const about = z.strictObject({
  title: text,
  goal: text,
  createdAt: instant,
  chat: text,
  /** The ids its first message is sent with, so a retry sends the same one. */
  requests: z.strictObject({ send: text, execution: text }),
  folder: text.exactOptional(),
  runs: number.int().min(1).exactOptional(),
  /** Whether its agent has been given the experiment. */
  started: z.boolean(),
})
export type About = z.output<typeof about>

const metricWritten = metricShape
  .unwrap()
  .partial({ id: true, unit: true, decimals: true })

const plan = z.strictObject({
  metric: metricWritten,
  /** Where the metric starts, before any change. */
  baseline: z
    .strictObject({
      score: scoreWritten.exactOptional(),
      scores: scoresWritten.exactOptional(),
      measures: measures.exactOptional(),
    })
    .exactOptional(),
  /** What each run is scored on, when that is more than one set. The climb follows the first. */
  splits: z
    .array(z.strictObject({ id, label: text }))
    .min(1)
    .exactOptional(),
  guardrails: z
    .array(z.strictObject({ id, metric: metricWritten, limit }))
    .exactOptional(),
  noise: value.nonnegative().exactOptional(),
  reference: z.strictObject({ value, label: text }).exactOptional(),
  caseNoun: z.strictObject({ one: text, other: text }).exactOptional(),
  areas: z.array(z.strictObject({ id, name: text })).exactOptional(),
})

const run = z.strictObject({
  outcome: z.enum(["running", "kept", "rejected"]),
  summary: text,
  reason: text.exactOptional(),
  startedAt: time,
  settledAt: time.exactOptional(),
  /** The run it was built on; the baseline when absent. */
  parent: number.int().min(1).exactOptional(),
  score: scoreWritten.exactOptional(),
  scores: scoresWritten.exactOptional(),
  measures: measures.exactOptional(),
  area: id.exactOptional(),
  agent: id.exactOptional(),
  progress: progress.exactOptional(),
  cases: cases.exactOptional(),
  files: z.array(changedFile).exactOptional(),
})

const agent = z.strictObject({
  name: text,
  brief: text,
  since: time,
  area: id.exactOptional(),
  model: text.exactOptional(),
  /** The run it is evaluating, or else what it is doing. */
  run: number.int().min(1).exactOptional(),
  doing: z.enum(["drafting", "diagnosing", "resting"]).exactOptional(),
  note: text.exactOptional(),
})

const note = z.strictObject({
  text,
  at: time,
  tone: tone.exactOptional(),
  run: number.int().min(1).exactOptional(),
})

/** A record that is not shown, and why. */
export interface RecordProblem {
  readonly key: string
  readonly message: string
}

/** One experiment as the list and its page read it. */
export interface Entry {
  readonly id: string
  readonly about: About
  readonly aboutRevision: number
  /** `about` can't be read, or an agent wrote over it: all to do is delete it. */
  readonly broken: boolean
  /** Its agent has it: the page said so, or the agent has written something. */
  readonly started: boolean
  /** The newest revision among its records. */
  readonly revision: number
  /** The keys of everything it keeps, for deleting it. `about` is last. */
  readonly keys: readonly string[]
  /** The experiment, once its plan is written and holds. */
  readonly experiment: Experiment | undefined
  readonly problems: readonly RecordProblem[]
  /** The newest revision among the records that are not shown, or 0. */
  readonly problemsRevision: number
}

const verdicts = [
  { id: "kept", label: "Kept", tone: "good", outcome: "kept" },
  { id: "rejected", label: "Not kept", tone: "neutral", outcome: "rejected" },
  { id: "running", label: "Running", tone: "active", outcome: "pending" },
] as const

const everything = "all"
const baselineId = "baseline"
const glyph = "M3 3h10v10H3z"
const hues = [1, 2, 3, 4, 5] as const

const runId = (at: number) => `run-${at}`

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

/** `written` with a metric's plain fields filled in. */
function metricOf(written: z.output<typeof metricWritten>, fallbackId: string) {
  return {
    ...written,
    id: written.id ?? fallbackId,
    unit: written.unit ?? "",
    decimals: written.decimals ?? 1,
  }
}

function scoresOf(
  written: {
    readonly score?: z.output<typeof scoreWritten>
    readonly scores?: Readonly<Record<string, z.output<typeof scoreWritten>>>
  },
  primary: string,
) {
  return {
    ...written.scores,
    ...(written.score === undefined ? {} : { [primary]: written.score }),
  }
}

/**
 * `{ [field]: named }` when `named` is there to name. Records arrive one at a
 * time and in any order, so a run may name an agent that is not written yet:
 * it is shown without one until it is.
 */
function known<Field extends string>(
  field: Field,
  named: string | undefined,
  there: ReadonlySet<string>,
): Partial<Record<Field, string>> {
  return named !== undefined && there.has(named)
    ? ({ [field]: named } as Record<Field, string>)
    : {}
}

/** The whole number a key ends in, from 1. */
function numbered(name: string): number | undefined {
  return /^[1-9][0-9]{0,8}$/.test(name) ? Number(name) : undefined
}

interface Part<Value> {
  readonly key: string
  readonly value: Value
}

/** Reads each of `records` with `shape`; what does not fit goes to `problems`. */
function readParts<Shape extends z.ZodType>(
  records: readonly HeldRecord[],
  shape: Shape,
  problems: RecordProblem[],
): Part<z.output<Shape>>[] {
  return records.flatMap((record) => {
    const read = shape.safeParse(record.value)
    if (read.success) return [{ key: record.key, value: read.data }]
    problems.push({ key: record.key, message: wrong(read.error) })
    return []
  })
}

function nameOf(key: string): string {
  return key.slice(key.lastIndexOf("/") + 1)
}

/**
 * The experiment the records make. What breaks a rule is taken out and the
 * rest is checked again, so one bad record hides itself and what was built
 * on it, never the experiment. O(rounds × records); a round takes out every
 * run built on one it takes out, so a long chain is one round.
 */
function composed(
  experimentId: string,
  made: About,
  planned: z.output<typeof plan>,
  parts: {
    runs: Part<z.output<typeof run>>[]
    agents: Part<z.output<typeof agent>>[]
    notes: Part<z.output<typeof note>>[]
  },
  planKey: string,
  problems: RecordProblem[],
): Experiment | undefined {
  const splits = planned.splits ?? [{ id: everything, label: "All cases" }]
  const primary = splits[0]?.id ?? everything
  const areaIds = new Set((planned.areas ?? []).map((area) => area.id))
  let { runs, agents, notes } = parts
  for (;;) {
    const agentIds = new Set(agents.map((each) => nameOf(each.key)))
    const running = new Set(
      runs
        .filter((each) => each.value.outcome === "running")
        .map((each) => Number(nameOf(each.key))),
    )
    const input: ExperimentInput = {
      id: experimentId,
      title: made.title,
      goal: made.goal,
      sessionId: made.chat,
      startedAt: Math.floor(made.createdAt / 1000) * 1000,
      definition: {
        metric: metricOf(planned.metric, "metric"),
        splits,
        primarySplit: primary,
        guardrails: (planned.guardrails ?? []).map((guardrail) => ({
          ...guardrail,
          metric: metricOf(guardrail.metric, guardrail.id),
        })),
        verdicts,
        ...(planned.noise === undefined ? {} : { noise: planned.noise }),
        ...(planned.reference === undefined ? {} : { reference: planned.reference }),
        ...(made.runs === undefined ? {} : { budget: { runs: made.runs } }),
        ...(planned.caseNoun === undefined ? {} : { caseNoun: planned.caseNoun }),
      },
      areas: (planned.areas ?? []).map((area, index) => ({
        ...area,
        glyph,
        hue: hues[index % hues.length] ?? 1,
      })),
      baseline: {
        id: baselineId,
        scores: scoresOf(planned.baseline ?? {}, primary),
        measures: planned.baseline?.measures ?? {},
      },
      runs: runs.map(({ key, value: written }) => ({
        id: runId(Number(nameOf(key))),
        number: Number(nameOf(key)),
        startedAt: written.startedAt,
        ...(written.settledAt === undefined ? {} : { settledAt: written.settledAt }),
        parentId: written.parent === undefined ? baselineId : runId(written.parent),
        scores: scoresOf(written, primary),
        measures: written.measures ?? {},
        verdict: written.outcome,
        reason: written.reason ?? written.summary,
        ...known("areaId", written.area, areaIds),
        ...known("agentId", written.agent, agentIds),
        ...(written.progress === undefined ? {} : { progress: written.progress }),
        ...(written.cases === undefined ? {} : { cases: written.cases }),
        change: { summary: written.summary, files: written.files ?? [] },
      })),
      agents: agents.map(({ key, value: written }) => ({
        id: nameOf(key),
        name: written.name,
        since: written.since,
        brief: written.brief,
        ...known("areaId", written.area, areaIds),
        ...(written.model === undefined ? {} : { model: written.model }),
        activity:
          written.run !== undefined && running.has(written.run)
            ? { kind: "evaluating", runId: runId(written.run) }
            : {
                kind: written.doing ?? "drafting",
                note: written.note ?? written.brief,
              },
      })),
      notes: notes.map(({ value: written }) => ({
        text: written.text,
        at: written.at,
        tone: written.tone ?? "neutral",
        ...(written.run === undefined ? {} : { runId: runId(written.run) }),
      })),
      bestSoFar: runs
        .filter((each) => each.value.outcome === "kept")
        .map((each) => ({
          at: each.value.settledAt ?? 0,
          order: Number(nameOf(each.key)),
        }))
        .sort((one, other) => one.at - other.at || one.order - other.order)
        .map((each) => runId(each.order)),
    }
    const checked = validateExperiment(input)
    if (checked.kind === "valid") return checked.experiment
    const kept = input.bestSoFar
    const out = new Map<string, string>()
    for (const problem of checked.problems) {
      const key = keyOf(problem, { runs, agents, notes }, kept) ?? planKey
      if (!out.has(key)) out.set(key, problem.message)
    }
    if (!out.has(planKey)) builtOn(runs, out)
    for (const [key, message] of out) problems.push({ key, message })
    if (out.has(planKey)) return undefined
    runs = runs.filter((each) => !out.has(each.key))
    agents = agents.filter((each) => !out.has(each.key))
    notes = notes.filter((each) => !out.has(each.key))
  }
}

/** Adds to `out` every run built on one that is already there. O(runs). */
function builtOn(
  runs: readonly Part<z.output<typeof run>>[],
  out: Map<string, string>,
): void {
  const children = new Map<number, string[]>()
  for (const { key, value: written } of runs) {
    if (written.parent === undefined) continue
    const held = children.get(written.parent)
    if (held === undefined) children.set(written.parent, [key])
    else held.push(key)
  }
  const next = [...out.keys()]
  for (let key = next.pop(); key !== undefined; key = next.pop()) {
    const above = numbered(nameOf(key))
    if (above === undefined || !key.includes("/runs/")) continue
    for (const child of children.get(above) ?? []) {
      if (out.has(child)) continue
      out.set(child, `it builds on run ${above}, which can't be shown`)
      next.push(child)
    }
  }
}

/** The record a problem is about; nothing when it is the plan's. */
function keyOf(
  problem: Problem,
  parts: {
    readonly runs: readonly Part<unknown>[]
    readonly agents: readonly Part<unknown>[]
    readonly notes: readonly Part<unknown>[]
  },
  kept: readonly string[],
): string | undefined {
  const [where, index] = problem.path
  if (typeof index !== "number") return undefined
  if (where === "runs" || where === "agents" || where === "notes")
    return parts[where][index]?.key
  if (where !== "bestSoFar") return undefined
  const best = kept[index]
  return parts.runs.find((each) => runId(Number(nameOf(each.key))) === best)?.key
}

type PartName = "runs" | "agents" | "notes"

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

function entryOf(name: string, held: readonly HeldRecord[]): Entry | undefined {
  const base = `${root}${name}/`
  const revision = Math.max(...held.map((each) => each.revision))
  const keys = held
    .map((each) => each.key)
    .sort((one, other) => rank(one, base) - rank(other, base))
  const card = held.find((each) => each.key === `${base}about`)
  if (card === undefined) return undefined
  const made = about.safeParse(card.value)
  if (!made.success || card.chat !== undefined)
    return {
      id: name,
      about: {
        title: `Experiment ${name}`,
        goal: "What this experiment was made with can't be read any more.",
        createdAt: 0,
        chat: "",
        requests: { send: "", execution: "" },
        started: true,
      },
      aboutRevision: card.revision,
      broken: true,
      started: true,
      revision,
      keys,
      experiment: undefined,
      problems: [],
      problemsRevision: 0,
    }
  const problems: RecordProblem[] = []
  const under = (part: PartName) =>
    held
      .filter((each) => each.key.startsWith(`${base}${part}/`))
      .filter((each) => {
        const own = each.key.slice(base.length + part.length + 1)
        const fits =
          part === "agents" ? id.safeParse(own).success : numbered(own) !== undefined
        if (!fits)
          problems.push({
            key: each.key,
            message:
              part === "agents"
                ? "the key ends in the agent's id"
                : "the key ends in a whole number, from 1",
          })
        return fits
      })
  const runs = readParts(under("runs"), run, problems)
  const agents = readParts(under("agents"), agent, problems)
  const notes = readParts(under("notes"), note, problems)
  const planKey = `${base}plan`
  const written = held.find((each) => each.key === planKey)
  let experiment: Experiment | undefined
  if (written !== undefined) {
    const planned = plan.safeParse(written.value)
    if (planned.success)
      experiment = composed(
        name,
        made.data,
        planned.data,
        { runs, agents, notes },
        planKey,
        problems,
      )
    else problems.push({ key: planKey, message: wrong(planned.error) })
  }
  return {
    id: name,
    about: made.data,
    aboutRevision: card.revision,
    broken: false,
    started: made.data.started || held.some((each) => each.chat !== undefined),
    revision,
    keys,
    experiment,
    problems,
    problemsRevision: revisionOf(problems, held),
  }
}

function revisionOf(
  problems: readonly RecordProblem[],
  held: readonly HeldRecord[],
): number {
  const named = new Set(problems.map((problem) => problem.key))
  return held.reduce(
    (newest, each) => (named.has(each.key) ? Math.max(newest, each.revision) : newest),
    0,
  )
}

/** `about` goes last, so a delete that stops half way can be asked for again. */
function rank(key: string, base: string): number {
  return key === `${base}about` ? 1 : 0
}
