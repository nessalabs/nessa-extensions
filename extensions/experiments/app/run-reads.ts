/**
 * Where the full view's runs come from: the port `surface.tsx` reads through.
 * Its members are hooks, so a view keeps one `RunReads` for its life.
 */
import type { Experiment, Run } from "../model/index.ts"

export type RunList =
  | { readonly status: "idle" }
  | { readonly status: "loading" }
  | { readonly status: "ready"; readonly runs: readonly Run[]; readonly skipped: number }
  | { readonly status: "failed"; readonly message: string }

export type RunRead =
  | { readonly status: "idle" }
  | { readonly status: "loading" }
  | { readonly status: "ready"; readonly run: Run }
  | { readonly status: "failed"; readonly message: string }

export interface RunReads {
  /** The runs, newest first, while `active`. */
  useListedRuns(experiment: Experiment, active: boolean): RunList
  /** The run `runId`, while `active`; idle when none is open. */
  useFetchedRun(
    experiment: Experiment,
    runId: string | undefined,
    active: boolean,
    snapshotToken: number,
    alongside?: readonly Run[],
  ): RunRead
}
