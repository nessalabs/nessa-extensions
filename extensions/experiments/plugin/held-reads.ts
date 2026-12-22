/**
 * The full view's runs, for the plugin: the page already holds every run and
 * keeps them current, so there is nothing to read again.
 */
import { useMemo } from "react"

import type { RunReads } from "../app/run-reads.ts"
import { runsNewestFirst } from "../model/index.ts"

export const heldReads: RunReads = {
  useListedRuns(experiment, active) {
    return useMemo(
      () =>
        active
          ? { status: "ready", runs: runsNewestFirst(experiment), skipped: 0 }
          : { status: "idle" },
      [active, experiment],
    )
  },
  useFetchedRun(experiment, runId) {
    return useMemo(() => {
      if (runId === undefined) return { status: "idle" }
      const run = experiment.runs.find((each) => each.id === runId)
      return run === undefined
        ? { status: "failed", message: "This run is no longer in the experiment." }
        : { status: "ready", run }
    }, [experiment, runId])
  },
}
