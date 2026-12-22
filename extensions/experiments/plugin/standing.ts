/** Where an experiment stands, in a few words, from what its records say. */
import type { Entry } from "./notebook.ts"

export function standing(entry: Entry): string {
  if (entry.broken) return "Can't be shown"
  if (!entry.started) return "Not started"
  const { experiment, problems } = entry
  if (experiment === undefined)
    return problems.length > 0 ? "Needs attention" : "Planning"
  const pending = new Set(
    experiment.definition.verdicts
      .filter((verdict) => verdict.outcome === "pending")
      .map((verdict) => verdict.id),
  )
  const running = experiment.runs.find((run) => pending.has(run.verdict))
  if (running !== undefined) return `Run ${running.number} in progress`
  const budget = experiment.definition.budget?.runs
  if (budget !== undefined && experiment.runs.length >= budget) return "Finished"
  return experiment.runs.length === 0 ? "Baseline measured" : "Between runs"
}
