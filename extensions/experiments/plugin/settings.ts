/**
 * The plugin's own settings, kept in one record. What cannot be read is the
 * default: a setting is never a reason not to open.
 */
import { z } from "zod/v4"

import { number } from "../model/values.ts"
import type { Records } from "./records.ts"

export const settingsKey = "settings"

/** The most each text may hold, in UTF-8 bytes, so the first message fits one send. */
export const maxInstructionBytes = 1_500

const settings = z.strictObject({
  /** The agent that runs an experiment; Nessa's own default when absent. */
  agent: z.string().min(1).max(32).exactOptional(),
  /** How many runs an experiment may spend, unless it says otherwise. */
  runs: number.int().min(1).max(1_000),
  /** Said to every experiment's agent. */
  instructions: z.string(),
})
export type Settings = z.output<typeof settings>

export const defaultSettings: Settings = { runs: 20, instructions: "" }

export function settingsOf(records: Records): Settings {
  const read = settings.safeParse(records.get(settingsKey)?.value)
  return read.success ? read.data : defaultSettings
}
