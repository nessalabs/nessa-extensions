/**
 * The plugin's own settings, kept in one record. What cannot be read is the
 * default: a setting is never a reason not to open. Only the page writes them; a
 * record of that name from an agent is not the person's choice.
 */
import { z } from "zod/v4"

import { number } from "../model/values.ts"
import type { Records } from "./records.ts"

export const settingsKey = "settings"

/** The most each text may hold, in UTF-8 bytes, so the first message fits one send. */
export const maxInstructionBytes = 1_500

const settings = z.strictObject({
  /** The agent that leads an experiment; Nessa's own default when absent. */
  agent: z.string().min(1).max(32).exactOptional(),
  /** How many runs a new experiment is offered as its limit. */
  runs: number.int().min(1).max(1_000),
  /** Said to every experiment's agent. */
  instructions: z.string(),
  /** How the first screen shows the experiments: as cards when absent. */
  layout: z.enum(["grid", "list"]).exactOptional(),
})
export type Settings = z.output<typeof settings>

export type Layout = NonNullable<Settings["layout"]>

export const defaultSettings: Settings = { runs: 20, instructions: "" }

/** The agents Nessa can run. One that is not set up is refused when it is asked for. */
export const agents = [
  { id: "claude", name: "Claude" },
  { id: "codex", name: "Codex" },
  { id: "kiro", name: "Kiro" },
] as const

/** What runs a helper or the lead, in a few words. */
export function runsOn(what: {
  readonly agent?: string
  readonly model?: string
}): string {
  const agent = agents.find((each) => each.id === what.agent)?.name ?? what.agent
  return (
    [agent, what.model].filter((each) => each !== undefined).join(", ") ||
    "Nessa's default"
  )
}

export function settingsOf(records: Records): Settings {
  const held = records.get(settingsKey)
  const read = settings.safeParse(held?.value)
  return read.success && held?.chat === undefined ? read.data : defaultSettings
}
