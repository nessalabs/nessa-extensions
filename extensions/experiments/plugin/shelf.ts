/**
 * Which experiments the first screen shows, and in what order. Pure.
 *
 * Every experiment is in one group: it needs the person, it goes on by itself,
 * it is paused, or it is finished.
 */
import { signed, type Experiment } from "./view.ts"

export type Group = "you" | "running" | "paused" | "finished"
export type Sort = "latest" | "oldest" | "name"

/** How a person left the first screen, kept while the page is open. */
export interface ShelfState {
  readonly find: string
  readonly show: Group | "all"
  readonly sort: Sort
}
export const firstShelf: ShelfState = { find: "", show: "all", sort: "latest" }

/** Whether nothing goes on until the person does something. */
export function needsYou(experiment: Experiment): boolean {
  const { state, questions, members } = experiment
  if (state === "done" || state === "broken") return false
  return (
    state === "unstarted" ||
    state === "review" ||
    state === "still" ||
    questions.length > 0 ||
    (state === "setup" && members[0]?.atWork === false)
  )
}

export function groupOf(experiment: Experiment): Group {
  const { state } = experiment
  if (state === "done" || state === "broken") return "finished"
  if (needsYou(experiment)) return "you"
  return state === "paused" ? "paused" : "running"
}

/** When something last happened in it that its records tell. O(runs). */
export function lastAt({ entry, runs }: Experiment): number {
  return runs.reduce(
    (latest, run) => Math.max(latest, run.written.settledAt ?? run.startedAt),
    entry.about.ended?.at ?? entry.finish?.at ?? entry.about.createdAt,
  )
}

/** What it gained over where it started, in words, or nothing when it gained nothing. */
export function gain({ metric, best, start }: Experiment): string | undefined {
  return metric === undefined || best?.score === undefined || start === undefined
    ? undefined
    : signed(metric, best.score - start)
}

function matches({ entry, metric, members }: Experiment, words: readonly string[]) {
  const text = [
    entry.about.title,
    entry.about.goal,
    metric?.name ?? "",
    ...members.map((each) => each.name),
  ]
    .join("\n")
    .toLowerCase()
  return words.every((word) => text.includes(word))
}

export interface Shelf {
  /** How many the words find in each group, whichever group is shown. */
  readonly counts: Readonly<Record<Group | "all", number>>
  readonly underWay: readonly Experiment[]
  readonly finished: readonly Experiment[]
}

/** O(n log n) in the experiments, and one look at the runs of each. */
export function shelfOf(
  experiments: readonly Experiment[],
  { find, show, sort }: ShelfState,
): Shelf {
  const words = find.toLowerCase().split(/\s+/).filter(Boolean)
  const found = experiments
    .filter((each) => matches(each, words))
    .map((experiment) => ({
      experiment,
      group: groupOf(experiment),
      at: lastAt(experiment),
    }))
  const counts = { all: found.length, you: 0, running: 0, paused: 0, finished: 0 }
  for (const { group } of found) counts[group] += 1
  const order = (one: (typeof found)[number], other: (typeof found)[number]) =>
    sort === "name"
      ? one.experiment.entry.about.title.localeCompare(other.experiment.entry.about.title)
      : sort === "oldest"
        ? one.at - other.at
        : Number(other.group === "you") - Number(one.group === "you") || other.at - one.at
  const shown = found.filter(({ group }) => show === "all" || group === show).sort(order)
  const only = (finished: boolean) =>
    shown
      .filter(({ group }) => (group === "finished") === finished)
      .map(({ experiment }) => experiment)
  return { counts, underWay: only(false), finished: only(true) }
}
