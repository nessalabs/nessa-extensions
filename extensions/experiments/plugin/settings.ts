/**
 * The plugin's own settings, kept in one record. What cannot be read is the
 * default: a setting is never a reason not to open. Only the page writes them; a
 * record of that name from an agent is not the person's choice.
 */
import { z } from "zod/v4"

import { number } from "../model/values.ts"
import { helper, limits, maxKinds, type Runner } from "./notebook.ts"
import type { Records } from "./records.ts"

export const settingsKey = "settings"

/** The most each text may hold, in UTF-8 bytes, so the first message fits one send. */
export const maxInstructionBytes = 1_500

const settings = z.strictObject({
  /** What leads an experiment; Nessa's own defaults when absent. */
  agent: z.string().min(1).max(32).exactOptional(),
  provider: z.string().min(1).exactOptional(),
  model: z.string().min(1).exactOptional(),
  modelName: z.string().min(1).exactOptional(),
  helpers: z.array(helper).max(maxKinds).exactOptional(),
  limits: limits.exactOptional(),
  /** The number of runs, as settings saved before `limits` say it. */
  runs: number.int().min(1).max(1_000).exactOptional(),
  /** Said to every experiment's agent. */
  instructions: z.string(),
  /** How the first screen shows the experiments: as cards when absent. */
  layout: z.enum(["grid", "list"]).exactOptional(),
})
export type Settings = z.output<typeof settings>

export type Layout = NonNullable<Settings["layout"]>

/**
 * What leads an experiment, of anything that holds more. How long it thinks is
 * left out: Nessa takes that for a helper, not yet for a chat a page makes.
 */
export const leadOf = ({ agent, provider, model, modelName }: Runner): Runner => ({
  ...(agent === undefined ? {} : { agent }),
  ...(provider === undefined ? {} : { provider }),
  ...(model === undefined ? {} : { model }),
  ...(modelName === undefined ? {} : { modelName }),
})

export const defaultSettings: Settings = { instructions: "" }

/** What a new experiment starts from. */
export const startsWith = ({ helpers, limits, runs = 20 }: Settings) => ({
  helpers: helpers ?? [{ count: 2 }],
  limits: limits ?? { goal: true, runs },
})

/** The agents Nessa can run. One that is not set up is refused when it is asked for. */
export const agents = [
  { id: "claude", name: "Claude" },
  { id: "codex", name: "Codex" },
  { id: "kiro", name: "Kiro" },
] as const

/** What runs a helper or the lead, in a few words. */
export function runsOn(what: Runner): string {
  if (what.modelName !== undefined) return what.modelName
  const agent = agents.find((each) => each.id === what.agent)?.name ?? what.agent
  return what.model ?? agent ?? "Nessa's default"
}

export function settingsOf(records: Records): Settings {
  const held = records.get(settingsKey)
  const read = settings.safeParse(held?.value)
  return read.success && held?.chat === undefined ? read.data : defaultSettings
}
