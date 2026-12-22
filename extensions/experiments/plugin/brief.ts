/**
 * What an experiment's main agent is told: what to improve, how to work, and
 * the records it writes for the page to show. The shapes are `notebook.ts`'s;
 * `notebook.test.ts` parses every example here with them.
 */
import type { RecordProblem } from "./notebook.ts"
import { root } from "./notebook.ts"

/** The most one message to an agent holds, in UTF-8 bytes. Nessa's own limit. */
export const maxMessageBytes = 8_192

export const bytesOf = (written: string) => new TextEncoder().encode(written).length

export interface BriefInput {
  readonly id: string
  readonly title: string
  readonly goal: string
  readonly runs: number
  readonly folder?: string
  readonly instructions: string
}

/** The examples the brief shows, as an agent would write them. */
export const examples = {
  plan: {
    metric: { name: "Tests passing", unit: "%", better: "up", decimals: 1 },
    baseline: { score: 62.5, measures: { cost: 0.95 } },
    noise: 0.5,
    guardrails: [
      {
        id: "cost",
        metric: {
          name: "Cost",
          unit: "$",
          position: "before",
          better: "down",
          decimals: 2,
        },
        limit: { bound: "at-most", value: 1.1, relativeTo: "baseline" },
      },
    ],
    areas: [{ id: "prompt", name: "Prompt" }],
  },
  run: {
    outcome: "kept",
    summary: "Shorter system prompt",
    reason: "Up 3 points, cost held.",
    startedAt: "2026-01-05T10:00:00Z",
    settledAt: "2026-01-05T10:12:00Z",
    score: 65.5,
    measures: { cost: 0.98 },
    area: "prompt",
    agent: "a1",
    files: [{ path: "prompt.md", status: "modified", added: 4, removed: 19 }],
  },
  agent: {
    name: "Prompt tuner",
    brief: "Tries shorter prompts",
    since: "2026-01-05T10:00:00Z",
    area: "prompt",
    run: 1,
  },
  note: { text: "Gains now come from retrieval.", at: "2026-01-05T11:00:00Z", run: 1 },
} as const

/** The first message of an experiment's chat. */
export function brief(input: BriefInput): string {
  const at = `${root}${input.id}`
  const show = (value: unknown) => JSON.stringify(value)
  return [
    `You run the experiment "${input.title}". You are its main agent: plan it, try one change at a time, measure each, and keep only what improves the metric.`,
    `## Goal\n${input.goal}`,
    ...(input.folder === undefined ? [] : [`## Where to work\n${input.folder}`]),
    ...(input.instructions.trim() === ""
      ? []
      : [`## Standing instructions\n${input.instructions.trim()}`]),
    `## How to work
1. Work out how the metric is measured. If you cannot measure it, ask before going on. Never estimate or invent a number: write only what a command printed.
2. Measure the baseline, then write the plan.
3. For each run: write it as "running", make one change on top of the best run so far, measure it, then write it again as "kept" or "rejected" with the reason. Undo a rejected change. Write each step as it happens; a person is watching.
4. You may give areas to subagents. Give each its own area, its own working copy and its own run numbers. You decide what is kept, and you write its record if it cannot.
5. Stop after ${input.runs} runs, or sooner when nothing more is likely to help. Then write a note saying what worked and what you would try next.`,
    `## What to record
Use the nessa-records tool write_record. The value is JSON. Writing a key again replaces it. Times come from \`date -u +%Y-%m-%dT%H:%M:%SZ\`. Leave out a field you have no value for. Use no other fields.

Key ${at}/plan
${show(examples.plan)}
better is "up" or "down". unit is written straight after a number, so " ms" has a space. A guardrail is optional: bound is "at-most" or "at-least", and relativeTo makes value a ratio of the baseline. Give each guardrail's number under its id in measures, in the baseline and in every run. For scores on more than one set, add "splits":[{"id":"train","label":"Train"}], and give "scores":{"train":65.5} in place of score.

Key ${at}/runs/1, then /runs/2 and so on
${show(examples.run)}
outcome is "running" (no settledAt), "kept" or "rejected" (both with settledAt). "parent":1 names the run it builds on; leave it out for the baseline. A file's status is "added", "modified", "deleted" or "renamed".

Key ${at}/agents/a1, one for each agent at work, you included
${show(examples.agent)}
While it evaluates no run, leave out run and give "doing":"drafting" (or "diagnosing" or "resting") and "note":"what it is doing".

Key ${at}/notes/1, then /notes/2: only what a person should know
${show(examples.note)}`,
  ].join("\n\n")
}

/** The most of one problem's text to repeat: ten, with their keys, fit one message. */
const maxProblemBytes = 450

/** The start of `written` that fits `limit` UTF-8 bytes. O(written). */
function cut(written: string, limit: number): string {
  let kept = ""
  let bytes = 0
  for (const character of written) {
    bytes += bytesOf(character)
    if (bytes > limit) break
    kept += character
  }
  return kept
}

/** Asks the agent to write again what the page could not show. */
export function repairRequest(problems: readonly RecordProblem[]): string {
  const shown = problems.slice(0, 10)
  const rest = problems.length - shown.length
  return [
    "Some records you wrote cannot be shown. Please write them again in the shape your first message gives, without changing what was measured:",
    ...shown.map(
      (problem) => `- ${problem.key}: ${cut(problem.message, maxProblemBytes)}`,
    ),
    ...(rest > 0 ? [`- and ${rest} more like these`] : []),
  ].join("\n")
}
