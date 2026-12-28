/**
 * Where an experiment's work runs: this computer, or a machine rented for it.
 * What Nessa answers about machines becomes one list of what can be rented;
 * the words and the sums on the screens come from here. Pure.
 *
 * Every price is an estimate and is shown with a star: it is what a provider
 * publicly asks, before taxes and plans.
 */
import { z } from "zod/v4"

import { instant, text, value } from "../model/values.ts"
import { dollars, duration } from "./words.ts"

export const clouds = ["boat", "modal", "lambda"] as const
export const cloud = z.enum(clouds)
export type Cloud = z.output<typeof cloud>

export const cloudNames: Readonly<Record<Cloud, string>> = {
  boat: "Boat",
  modal: "Modal",
  lambda: "Lambda",
}

/** The longest each lets one machine run, in hours. */
export const longest: Readonly<Record<Cloud, number>> = {
  boat: 720,
  modal: 24,
  lambda: 720,
}

const rate = value.positive().exactOptional()

/** What a person picked. */
export const place = z.strictObject({
  cloud,
  /** The provider's name for the machine. */
  shape: text,
  /** The machine in words: "4 CPUs, 8 GB". */
  what: text,
  hours: value.positive().max(720),
  /** Dollars an hour when it was picked, when known. */
  rate,
})
export type Place = z.output<typeof place>

/** A machine that was rented, the newest one. It is asked for only once this is kept. */
export const machine = z.strictObject({
  cloud,
  /** The name it is rented under. */
  group: text,
  what: text,
  rate,
  /** Which one it is, counted from 1. */
  number: z.int().min(1),
  from: instant,
  /** When it stops by itself. */
  until: instant,
  /** Whether nobody heard yet that it is there. */
  unanswered: z.literal(true).exactOptional(),
  /** When it was decided to give it back. Nothing is done on it from then on. */
  dropped: instant.exactOptional(),
  /** When it was given back. Until this is known, it may still run. */
  stopped: instant.exactOptional(),
  /** What the ones before it cost, in dollars. */
  before: value.nonnegative().exactOptional(),
})
export type Machine = z.output<typeof machine>

/** What the lead suggests. */
export const suggestion = z.object({
  where: z.enum(["here", "boat", "gpu"]),
  /** A size of Boat's, or the name of a GPU. */
  size: text.exactOptional(),
  hours: value.positive().exactOptional(),
  why: text,
})
export type Suggestion = z.output<typeof suggestion>

export interface Shape {
  readonly cloud: Cloud
  readonly shape: string
  readonly gpu: string | undefined
  readonly gpus: number
  readonly cpus: number | undefined
  readonly memoryGib: number | undefined
  /** Dollars an hour, when known. */
  readonly rate: number | undefined
  /** Whether one is to be had now, as far as the provider says. */
  readonly room: boolean
}

export interface Rentals {
  /** Whether the person lets Experiments rent machines. */
  readonly allowed: boolean
  readonly connected: ReadonlySet<Cloud>
  /** Those that stop a machine by themselves when its time is up. */
  readonly endsItself: ReadonlySet<Cloud>
  readonly shapes: readonly Shape[]
  /** The day the public prices were last looked up. */
  readonly checkedOn: string | undefined
}

export const noRentals: Rentals = {
  allowed: false,
  connected: new Set(),
  endsItself: new Set(),
  shapes: [],
  checkedOn: undefined,
}

const accounts = z.object({
  items: z.array(
    z.object({
      cloud: z.string(),
      connected: z.boolean(),
      endsMachinesItself: z.boolean(),
    }),
  ),
})
const prices = z.object({
  checkedOn: z.string().optional(),
  items: z.array(
    z.object({
      cloud: z.string(),
      shape: z.string(),
      gpu: z.string().optional(),
      gpus: z.number(),
      cpus: z.number().optional(),
      memoryGib: z.number().optional(),
      microsPerHour: z.number(),
    }),
  ),
})
const offers = z.object({
  items: z.array(
    z.object({
      shape: z.string(),
      gpu: z.string().optional(),
      gpus: z.number(),
      centsPerHour: z.number().optional(),
      regions: z.array(z.string()).optional(),
    }),
  ),
})

const known = (name: string): Cloud | undefined => clouds.find((each) => each === name)

/**
 * One list from the public prices and what connected accounts offer. An offer
 * wins: its price is the account's own. O(shapes).
 */
export function rentalsOf(
  account: unknown,
  listed: unknown,
  offered: ReadonlyMap<Cloud, unknown>,
): Rentals {
  const held = accounts.safeParse(account).data?.items ?? []
  const having = (test: (each: (typeof held)[number]) => boolean) =>
    new Set(held.filter(test).flatMap((each) => known(each.cloud) ?? []))
  const list = prices.safeParse(listed).data
  const shapes = new Map<string, Shape>()
  for (const each of list?.items ?? []) {
    const by = known(each.cloud)
    if (by === undefined) continue
    shapes.set(`${by} ${each.shape}`, {
      cloud: by,
      shape: each.shape,
      gpu: each.gpu,
      gpus: each.gpus,
      cpus: each.cpus,
      memoryGib: each.memoryGib,
      rate: each.microsPerHour / 1_000_000,
      room: true,
    })
  }
  for (const [by, answer] of offered) {
    const read = offers.safeParse(answer).data?.items
    if (read === undefined) continue
    const now = new Set(read.map((each) => each.shape))
    for (const [key, each] of shapes)
      if (each.cloud === by && !now.has(each.shape)) shapes.delete(key)
    for (const each of read) {
      const key = `${by} ${each.shape}`
      const before = shapes.get(key)
      shapes.set(key, {
        cloud: by,
        shape: each.shape,
        gpu: before?.gpu ?? each.gpu,
        gpus: each.gpus,
        cpus: before?.cpus,
        memoryGib: before?.memoryGib,
        rate: each.centsPerHour === undefined ? before?.rate : each.centsPerHour / 100,
        room: each.regions === undefined || each.regions.length > 0,
      })
    }
  }
  return {
    allowed: true,
    connected: having((each) => each.connected),
    endsItself: having((each) => each.endsMachinesItself),
    shapes: [...shapes.values()].sort(
      (one, other) => (one.rate ?? Infinity) - (other.rate ?? Infinity),
    ),
    checkedOn: list?.checkedOn,
  }
}

const models =
  /\b(B300|B200|GH200|H200|H100|A100|L40S|A6000|A10|L4|T4|V100|RTX[ -]?(PRO[ -]?)?6000)\b/i

/** The model of a GPU, however a provider writes it: "A100-80GB" and "A100 (80 GB)" are one. */
export function modelOf(gpu: string): string {
  return (models.exec(gpu)?.[0] ?? gpu).toUpperCase().replaceAll("-", " ")
}

/** The GPUs that can be had, cheapest first. */
export function gpuModels(rentals: Rentals): readonly string[] {
  return [
    ...new Set(
      rentals.shapes.flatMap((each) =>
        each.gpu === undefined || each.gpus === 0 ? [] : [modelOf(each.gpu)],
      ),
    ),
  ]
}

/** The GPUs one provider has, cheapest first. */
export const gpuModelsAt = (rentals: Rentals, by: Cloud): readonly string[] =>
  gpuModels({
    ...rentals,
    shapes: rentals.shapes.filter((each) => each.cloud === by),
  })

export function gpuShapes(rentals: Rentals, by: Cloud, model: string): readonly Shape[] {
  return rentals.shapes.filter(
    (each) =>
      each.cloud === by &&
      each.gpus > 0 &&
      each.gpu !== undefined &&
      modelOf(each.gpu) === model,
  )
}

/** The sizes Boat has, small to large. */
export const boatShapes = (rentals: Rentals) =>
  rentals.shapes.filter((each) => each.cloud === "boat")

/** A machine in words. */
export function whatOf(shape: Shape): string {
  if (shape.gpu !== undefined && shape.gpus > 0)
    return `${shape.gpus === 1 ? "" : `${shape.gpus} × `}${shape.gpu}`
  if (shape.cpus === undefined) return shape.shape
  return `${shape.cpus} CPUs${shape.memoryGib === undefined ? "" : `, ${shape.memoryGib} GB`}`
}

/** An estimate in dollars, with its star. */
export function about(amount: number): string {
  return `${amount > 0 && amount < 0.01 ? "under $0.01" : dollars(amount)}*`
}

/** A price by the hour. A small one keeps the digits its sums are made of. */
export const hourly = (each: number | undefined) =>
  each === undefined
    ? "price not known"
    : `${each < 0.1 ? `$${Number(each.toPrecision(2))}*` : about(each)} an hour`

/** What a place costs at most, for the whole of its time. */
export const costOf = (picked: Place) =>
  picked.rate === undefined ? undefined : picked.rate * picked.hours

/** A place and its cost, for a sentence. */
export function placeWords(picked: Place | undefined): string {
  if (picked === undefined) return "On this computer, for free."
  const cost = costOf(picked)
  return `On ${cloudNames[picked.cloud]}, ${picked.what}, for up to ${duration(picked.hours * 60)}. ${
    cost === undefined
      ? "Its price is not known."
      : `About ${about(cost)} if it uses all of it.`
  }`
}

export function pick(shape: Shape, hours: number): Place {
  return {
    cloud: shape.cloud,
    shape: shape.shape,
    what: whatOf(shape),
    hours: Math.min(hours, longest[shape.cloud]),
    ...(shape.rate === undefined ? {} : { rate: shape.rate }),
  }
}

/** The shape that fits what the lead suggests, when there is one to be had. */
export function suggested(
  rentals: Rentals,
  asked: Suggestion | undefined,
): Shape | undefined {
  if (asked === undefined || asked.where === "here") return undefined
  const size = asked.size?.trim() ?? ""
  if (asked.where === "boat") {
    const all = boatShapes(rentals)
    return (
      all.find((each) => each.shape === size.toLowerCase()) ??
      all.find((each) => each.shape === "default") ??
      all[0]
    )
  }
  const model = modelOf(size)
  const all = clouds
    .flatMap((by) => gpuShapes(rentals, by, model))
    .filter((each) => each.room)
    .sort((one, other) => (one.rate ?? Infinity) - (other.rate ?? Infinity))
  return all.find((each) => rentals.connected.has(each.cloud)) ?? all[0]
}

/** Whether nobody has said yet that it stopped, so it may still cost money. */
export const isOwed = (held: Machine | undefined): held is Machine =>
  held !== undefined && held.stopped === undefined

/** Whether work can be done on it: it is known to be there, nobody gives it back, and it has time left. */
export const isLive = (held: Machine | undefined, now: number): held is Machine =>
  isOwed(held) &&
  held.unanswered === undefined &&
  held.dropped === undefined &&
  now < held.until

/** The name of an experiment's machine. Nothing else goes by a name like it. */
export const groupOf = (id: string, number: number) => `xp-${id}-${number}`
export const isGroupOf = (id: string, group: string) => group.startsWith(`xp-${id}-`)

const groups = z.object({ items: z.array(z.object({ group: z.string() })) })

/** The names of an experiment's machines among all that Nessa lists. */
export const groupsOf = (id: string, listed: unknown): readonly string[] =>
  (groups.safeParse(listed).data?.items ?? [])
    .map((each) => each.group)
    .filter((group) => isGroupOf(id, group))

/** What it and the ones before it have cost so far, in dollars. */
export function costSoFar(held: Machine, now: number): number | undefined {
  if (held.rate === undefined) return held.before
  const end = held.stopped ?? Math.min(now, held.until)
  return (held.before ?? 0) + (Math.max(0, end - held.from) / 3_600_000) * held.rate
}

/** The day the prices were looked up, for people. */
export function dayWords(day: string): string {
  const at = Date.parse(`${day}T12:00:00Z`)
  return Number.isNaN(at)
    ? day
    : new Date(at).toLocaleDateString("en-US", {
        month: "long",
        day: "numeric",
        year: "numeric",
        timeZone: "UTC",
      })
}
