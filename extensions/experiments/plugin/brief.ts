/**
 * What an experiment's agents are told, one message for each step a person
 * takes: read the goal, write the plan, start, go on. The shapes in them are
 * `notebook.ts`'s; `notebook.test.ts` parses every example here with them.
 */
import { cloudNames, type Machine, type Place } from "./machines.ts"
import type { About, Helper, Limits, Question, RecordProblem } from "./notebook.ts"
import { root } from "./notebook.ts"

/** The most one message to an agent holds, in UTF-8 bytes. Nessa's own limit. */
export const maxMessageBytes = 8_192

export const bytesOf = (written: string) => new TextEncoder().encode(written).length

/** The examples the messages show, as an agent would write them. */
export const examples = {
  question: {
    text: "Which questions should count?",
    why: "evals/support has two sets, and they give different numbers.",
    options: ["The 400 real ones", "The 60 hard ones", "Both"],
  },
  place: {
    where: "boat",
    size: "default",
    hours: 6,
    why: "Each run takes minutes, and your computer stays free.",
  },
  document: {
    parts: [
      { title: "What we want", text: "More questions answered correctly." },
      { title: "How we measure it", text: "pnpm eval on the 400 real questions." },
      { title: "What must not get worse", text: "Cost per answer, by at most 10%." },
      { title: "What we may touch", text: "Only prompts/, each change on a branch." },
    ],
    tries: [{ name: "The instructions", text: "Spell out the rules it gets wrong." }],
  },
  plan: {
    metric: { name: "Answered correctly", unit: "%", better: "up", decimals: 1 },
    target: 80,
    noise: 0.5,
    measuredOn: "400 real questions",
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
    areas: [{ id: "prompt", name: "Instructions", idea: "Spell out the rules." }],
  },
  baseline: { score: 62.5, measures: { cost: 0.95 } },
  run: {
    outcome: "kept",
    summary: "Shorter instructions",
    reason: "Up 3 points, and the cost held.",
    startedAt: "2026-01-05T10:00:00Z",
    settledAt: "2026-01-05T10:12:00Z",
    score: 65.5,
    measures: { cost: 0.98 },
    area: "prompt",
    agent: "wren",
    files: [{ path: "prompt.md", status: "modified", added: 4, removed: 19 }],
    diff: "-Be helpful.\n+Ask which order, when two could fit.",
    saw: { answer: "Which of your two orders?" },
  },
  agent: {
    name: "Wren",
    brief: "Tries clearer instructions",
    since: "2026-01-05T10:00:00Z",
    area: "prompt",
    run: 1,
  },
  piece: {
    name: "The same question",
    html: "<p id=a></p><script>a.textContent = run.saw.answer</script>",
  },
  note: {
    title: "The rules matter most.",
    text: "Most gains came from saying when to ask.",
    at: "2026-01-05T11:00:00Z",
    run: 1,
  },
  finish: { text: "Nothing left that is likely to help.", at: "2026-01-05T12:00:00Z" },
} as const

const show = (each: unknown) => JSON.stringify(each)
const by = (what: { readonly agent?: string; readonly model?: string }) =>
  [what.agent, what.model].filter((each) => each !== undefined).join(", ")

const writing =
  "Records are written with the nessa-records tool write_record. The value is JSON. Writing a key again replaces it."

function asking(at: string): string {
  return `If something you need is not clear, ask: write ${at}/questions/1, then /questions/2 and so on, in the shape
${show(examples.question)}
Ask only what changes the work, three questions at most at a time, and end your turn. The person sees each as a card, and the answers come as a message. Never guess at what only they can know.`
}

/** The chat's first message: read the goal, ask, and wait. */
export function opening(id: string, about: About, instructions: string): string {
  const at = `${root}${id}`
  return [
    `You lead an experiment for a person who follows it on a screen called Experiments. An experiment tries one change at a time, measures each, and keeps only what helps. For now, only get ready: read what you need to understand the goal, change nothing, and run nothing that costs money.`,
    `## Goal\n${about.goal}`,
    ...(about.keep === undefined ? [] : [`## Must not get worse\n${about.keep}`]),
    ...(about.folder === undefined ? [] : [`## Where to work\n${about.folder}`]),
    ...(instructions.trim() === ""
      ? []
      : [`## Standing instructions\n${instructions.trim()}`]),
    `## Asking\n${writing}\n${asking(at)}`,
    `## Where it runs
Suggest where the work should run, in the key ${at}/place, before you end this turn:
${show(examples.place)}
where is "here": this computer, free, for small work or what only exists here. Or "boat": a rented cloud computer without a GPU, the usual choice for work that is long, heavy or should not touch this computer; size is small (2 CPUs, 4 GB), default (4, 8 GB), large (8, 16 GB) or xlarge (16, 32 GB). Or "gpu": only when the work can't do without one; size is the smallest GPU that fits, such as "A10" or "H100". hours is how long all of it may take. why is one short sentence for the person, who decides.`,
    `The person is choosing the helpers and the limits meanwhile. When you have asked, or have nothing to ask, end your turn. You are told when to write the plan.`,
  ].join("\n\n")
}

function team(about: About): string {
  const { helpers = [] } = about
  if (helpers.length === 0) return "You work alone."
  return `You lead these helpers: ${helpers
    .map((each: Helper) =>
      by(each) === "" ? each.name : `${each.name} (on ${by(each)})`,
    )
    .join(", ")}.`
}

/** The limits in words, for an agent. */
function stopping(limits: Limits): string {
  const all = [
    ...(limits.goal === true ? ["the target is reached"] : []),
    ...(limits.money === undefined ? [] : [`$${limits.money} is spent`]),
    ...(limits.minutes === undefined ? [] : [`${limits.minutes} minutes have passed`]),
    ...(limits.runs === undefined ? [] : [`${limits.runs} runs are done`]),
  ]
  return all.length === 0
    ? "There is no limit: go on until the person stops you."
    : `Stop when ${all.join(", or ")}${all.length > 1 ? ", whichever comes first" : ""}. A run that is under way then stops too.`
}

/** Where the work will run, for the plan. */
function placed(place: Place | undefined): string {
  return place === undefined
    ? "It runs on this computer."
    : `It runs on a machine rented from ${cloudNames[place.cloud]} (${place.what}), for at most ${place.hours} hours. It is rented when they approve, not before, so plan for it and look at nothing there yet.`
}

/** The machine there is now, and how to work on it. */
export function machineText(machine: Machine): string {
  return `## The machine
Do the work on a rented machine, not on this computer: cloud "${machine.cloud}", group "${machine.group}" (${machine.what}). It is new and empty, and it is erased when it stops, at ${new Date(machine.until).toISOString().slice(0, 16)}Z at the latest. Use the tools of nessa-machines: machine_status until it is ready (it takes a minute or more), send_file_to_machine, run_on_machine for what is quick, machine_job for the rest. Edit here, copy there, measure there, and bring back what matters as output before it stops. It can reach the internet and has none of the person's accounts: never put a password or key on it. Helpers share it, each in a folder of their own. If the tools refuse, say so in a question and end your turn: never fall back to this computer.`
}

/** `said` with this machine in place of the one it names, or added when it names none. */
export function remachined(said: string, machine: Machine): string {
  const block = /## The machine\n[^\n]*/
  const words = machineText(machine)
  return block.test(said) ? said.replace(block, () => words) : `${words}\n\n${said}`
}

/** Asks for the plan a person reads, once the helpers and the limits are chosen. */
export function planning(id: string, about: About, limits: Limits): string {
  const at = `${root}${id}`
  return [
    `The person has chosen who works and when it stops. ${team(about)} ${placed(about.place)} ${stopping(limits)}`,
    `Write the plan now. Nothing is changed or measured until they approve it. ${writing} Use no other fields than these.`,
    `Key ${at}/document: what the person reads. Short plain sentences, no jargon, at most seven parts.
${show(examples.document)}
Leave out the helpers, the limits and where it runs: the screen shows them. tries lists what you try first; "by" may name the helper.`,
    `Key ${at}/plan: the same plan as numbers.
${show(examples.plan)}
better is "up" or "down". unit is written straight after a number, so " ms" has a space. target, guardrails and noise are optional; noise is what luck alone moves the metric by. In a guardrail, bound is "at-most" or "at-least", and relativeTo makes value a ratio of the start. areas are the approaches you try, 2 to 6 of them. Leave the start out: it is measured after they approve.`,
    asking(at),
    `Then end your turn. If they ask for a change, write both records again.`,
  ].join("\n\n")
}

/** Says yes to the plan, and how to work and write things down. */
export function approval(
  id: string,
  about: About,
  limits: Limits,
  machine?: Machine,
): string {
  const at = `${root}${id}`
  const { helpers = [] } = about
  return [
    `The person approved the plan. Start now. ${stopping(limits)}`,
    ...(machine === undefined ? [] : [machineText(machine)]),
    `## How to work
1. Measure where it starts, the way the plan says. Add it to ${at}/plan as "baseline":${show(examples.baseline)}. Never estimate or invent a number: write only what a command printed.
2. For each run, write it as "running", make one change on top of the best run so far, measure it, then write it again as "kept" or "rejected" with the reason. Undo a rejected change. Write each step as it happens.
3. ${
      helpers.length === 0
        ? "You try the changes yourself."
        : `${team(about)} Start each with the nessa-agents tool create_thread, with "access":"auto"${helpers.some((each) => by(each) !== "") ? " and the agent and model named above" : ""}. Give each one area, its own working copy, its own run numbers, and the parts of this message it needs, the record shapes included. Write its agents record with "chat": the threadId. Wait for them inside this turn with subscribe, because a later turn may not be able to hand out more work.`
    }
4. You decide what is kept. Go on in this turn for as long as there is something to try.
5. ${asking(at)}
6. When it is over, write ${at}/finish: ${show(examples.finish)}`,
    `## What to record
${writing} Times come from \`date -u +%Y-%m-%dT%H:%M:%SZ\`. Leave out a field you have no value for.

Key ${at}/runs/1, then /runs/2 and so on:
${show(examples.run)}
outcome is "running" (no score, no settledAt; add "progress":{"done":40,"total":400} as it goes), "kept" or "rejected". "parent":1 names the run it builds on; leave it out for the start. "money" is what the run cost in dollars, only when a bill or a tool said so${
      machine === undefined
        ? ""
        : machine.rate === undefined
          ? ", the rented machine's share included"
          : ", and without the rented machine, which is counted already"
    }. diff holds the lines that matter, at most 40. Optional: "parts":{"Refunds":71} breaks the score down, also in the baseline; "moved":[{"title","move":"fixed" or "broken","before","after"}] lists cases that changed; "settings":{"batch":"32"} when runs differ by settings; "curve":[[step,value]] with "curve":{"x":"Step","y":"Loss"} in the plan.

Key ${at}/agents/wren, one for each agent, you included as /agents/lead:
${show(examples.agent)}
When it measures nothing, leave out run and give "doing":"drafting", "diagnosing" or "resting" and a short "note". Say what it is trying, not which files it opens.

Key ${at}/pieces/1: one small piece of HTML that shows what a run did, so a person sees the difference before and after. Make it once, after the first result:
${show(examples.piece)}
It gets run.number (0 is the start), run.name, run.score and run.saw, which is what each run, and the baseline, keeps in "saw". It has no network. Its colours are var(--fg), var(--ink2), var(--line), var(--soft), var(--good), var(--bad) and var(--warn).

Key ${at}/notes/1, then /notes/2: only what a person should know:
${show(examples.note)}`,
  ].join("\n\n")
}

/** The person's answers, each with what was asked. */
export function answering(
  answered: readonly { readonly question: Question; readonly text: string }[],
): string {
  return [
    ...answered.map(
      ({ question, text }) => `You asked: ${question.text}\nI say: ${text}`,
    ),
    "If that is not clear, ask again. Otherwise go on.",
  ].join("\n\n")
}

/** Asks for a change to the plan before it is approved. */
export function changing(id: string, part: string | undefined, text: string): string {
  return `Change the plan${part === undefined ? "" : `, in “${part}”`}: ${text}\n\nWrite ${root}${id}/document again, and ${root}${id}/plan if a number changes. Then end your turn.`
}

/** An idea of the person's, for the main agent. */
export const suggesting = (text: string) =>
  `The person suggests something to try: ${text}\n\nGive it a run soon, unless it was tried already; then say which run it was, in a note.`

/** Goes on after a pause, a restart or a new limit. */
export const continuing = (limits: Limits, machine?: Machine) =>
  `${machine === undefined ? "" : `${machineText(machine)}\n\n`}Go on with the experiment, from what the records say. A run still written as "running" was cut off: write it as "stopped", or measure it again. ${stopping(limits)}`

/** Tells the lead of limits the person changed while it works. */
export const relimited = (limits: Limits) =>
  `The person changed when the experiment stops. This replaces what you were told before. ${stopping(limits)}`

/** Asks agents that came to rest to go on, since nothing says it is over. */
export const nudging = (id: string, limits: Limits) =>
  `Your turn ended and the experiment is not over. Go on with the next runs. If nothing is left to try, write ${root}${id}/finish and say why. ${stopping(limits)}`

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
    "Some records you wrote cannot be shown. Please write them again in the shape you were given, without changing what was measured:",
    ...shown.map(
      (problem) => `- ${problem.key}: ${cut(problem.message, maxProblemBytes)}`,
    ),
    ...(rest > 0 ? [`- and ${rest} more like these`] : []),
  ].join("\n")
}
