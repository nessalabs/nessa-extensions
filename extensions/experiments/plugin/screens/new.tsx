/** A new experiment: what should get better, and the few choices that go with it. */
import { useLayoutEffect, useRef, useState } from "react"

import type { Place, Rentals } from "../machines.ts"
import type { Helper, Limits, Runner } from "../notebook.ts"
import { leadOf, startsWith, type Settings } from "../settings.ts"
import type { NewExperiment } from "../store.ts"
import { Art } from "./art.tsx"
import { Folder, Helpers, Model, Stops, Where, type PickModel } from "./choices.tsx"
import { Back, Icon, Trouble, useAction } from "./parts.tsx"
import { Pop } from "./pop.tsx"
import type { Connect } from "./where.tsx"

/** What people run most, each as a goal one can start from. */
const examples = [
  {
    name: "Improve answers",
    goal: "Answer more of the questions in evals/support correctly. Run pnpm eval and read the share that pass.",
    keep: "Cost per answer",
    shown: {
      line: "Try prompts until more questions are answered right.",
      art: "support",
      path: "M0 40H26V32H58V24H84V18H116V8H160",
    },
  },
  {
    name: "Make it faster",
    goal: "Open the app faster. Measure the time from click to first screen, 20 times each.",
    keep: "The size of the download",
    shown: {
      line: "Time a real start, and keep what makes it shorter.",
      art: "faster",
      path: "M0 6H22V14H54V20H92V32H124V38H160",
    },
  },
  {
    name: "Find the best settings",
    goal: "Find the learning rate and batch size that recognise the most birds in the test recordings.",
    keep: "Memory, under 12 GB",
  },
  {
    name: "Compare models",
    goal: "Find the cheapest model that reads at least 95% of the invoice fields correctly.",
    keep: "",
    shown: {
      line: "Find the cheapest one that is still good enough.",
      art: "mail",
      path: "M0 38H40V26H72V20H104V20H128V6H160",
    },
  },
  {
    name: "Fine-tune a model",
    goal: "Train the small model to write ticket titles our team would have written.",
    keep: "Time to answer",
  },
] as const

type Example = (typeof examples)[number]

/** What to begin with while there is no experiment yet. */
function Starters({ onPick }: { readonly onPick: (example: Example) => void }) {
  return (
    <section className="starters" aria-label="Examples">
      <h2>Or start from one of these</h2>
      <div>
        {examples.map((each) =>
          "shown" in each ? (
            <button key={each.name} type="button" onClick={() => onPick(each)}>
              <span className="picture" aria-hidden>
                <Art id={each.shown.art} progress={0.5} />
                <svg viewBox="0 0 160 44" preserveAspectRatio="none">
                  <path d={each.shown.path} vectorEffect="non-scaling-stroke" />
                </svg>
              </span>
              <b>{each.name}</b>
              <small>{each.shown.line}</small>
            </button>
          ) : null,
        )}
      </div>
    </section>
  )
}

export function NewScreen({
  settings,
  first = false,
  onSettings,
  onBack,
  onModel,
  onFolder,
  onRentals,
  onConnect,
  onCreate,
}: {
  readonly settings: Settings
  /** Whether there is no experiment yet, so this is where the page begins. */
  readonly first?: boolean
  readonly onSettings?: () => void
  /** To the list, where this has no tab of its own. */
  readonly onBack?: (() => void) | undefined
  readonly onModel: PickModel
  readonly onFolder: (asks: string) => Promise<string | undefined>
  readonly onRentals: () => Promise<Rentals>
  readonly onConnect: Connect
  readonly onCreate: (made: NewExperiment) => Promise<void>
}) {
  const begins = startsWith(settings)
  const [goal, setGoal] = useState("")
  const [folder, setFolder] = useState<string | undefined>()
  const [keep, setKeep] = useState("")
  const [lead, setLead] = useState<Runner>(() => leadOf(settings))
  const [helpers, setHelpers] = useState<readonly Helper[]>(begins.helpers)
  const [limits, setLimits] = useState<Limits>(begins.limits)
  const [place, setPlace] = useState<Place | undefined>()
  const field = useRef<HTMLTextAreaElement>(null)
  useLayoutEffect(() => {
    const box = field.current
    if (box === null) return
    box.style.height = "auto"
    box.style.height = `${box.scrollHeight}px`
  }, [goal])
  const create = useAction(() =>
    onCreate({
      goal: goal.trim(),
      lead,
      helpers,
      limits,
      ...(folder === undefined ? {} : { folder }),
      ...(keep.trim() === "" ? {} : { keep: keep.trim() }),
      ...(place === undefined ? {} : { place }),
    }),
  )
  useLayoutEffect(() => {
    // A frame the person is not in may not take the focus: browsers refuse it, and say so.
    if (document.hasFocus()) field.current?.focus()
  }, [])
  const start = () => {
    if (goal.trim() !== "") void create.run()
  }
  const begin = (example: Example) => {
    setGoal(example.goal)
    setKeep(example.keep)
    field.current?.focus()
  }
  return (
    <section
      className={first ? "asking first1" : "asking"}
      aria-label={first ? "Experiments" : "New experiment"}
    >
      {first ? (
        <button
          type="button"
          className="ic corner"
          aria-label="Settings"
          onClick={onSettings}
        >
          <Icon name="settings" />
        </button>
      ) : null}
      {onBack === undefined ? null : <Back to="Experiments" onBack={onBack} />}
      <div className="goal1">
        <h1>What should get better?</h1>
        {first ? (
          <p className="sub">
            Agents try one change at a time, measure each, and keep only what helps.
          </p>
        ) : null}
        <div className="goalbox">
          <textarea
            ref={field}
            rows={2}
            aria-label="The goal"
            placeholder="Say what should get better, and how to measure it"
            value={goal}
            maxLength={2_000}
            onChange={(event) => setGoal(event.target.value)}
            onKeyDown={(event) => {
              if (
                event.key !== "Enter" ||
                event.shiftKey ||
                event.nativeEvent.isComposing
              )
                return
              event.preventDefault()
              start()
            }}
          />
          <div className="goalrow">
            <Folder
              icon
              value={folder}
              empty="Folder"
              asks="Where should this experiment work?"
              onPick={onFolder}
              onChange={setFolder}
            />
            <Pop
              label="What must not get worse"
              text={
                keep.trim() === "" ? "What must not get worse" : `Keep: ${keep.trim()}`
              }
              icon="guard"
            >
              {(close) => (
                <form
                  className="keepform"
                  onSubmit={(event) => {
                    event.preventDefault()
                    close()
                  }}
                >
                  <p className="sub">A change that makes this worse is not kept.</p>
                  <input
                    autoFocus
                    aria-label="What must not get worse"
                    placeholder="Cost per answer, by more than 10%"
                    maxLength={400}
                    autoComplete="off"
                    value={keep}
                    onChange={(event) => setKeep(event.target.value)}
                  />
                </form>
              )}
            </Pop>
            <span className="gap" />
            <Model
              label="Led by"
              value={lead}
              onPick={onModel}
              onChange={(next) => setLead(leadOf(next))}
            />
            <button
              type="button"
              className="go1"
              aria-label="Start"
              disabled={goal.trim() === "" || create.pending}
              onClick={start}
            >
              <Icon name="send" />
            </button>
          </div>
        </div>
        <Trouble of={create.trouble} />
        <div className="goalset">
          <Helpers icon value={helpers} onPick={onModel} onChange={setHelpers} />
          <Where
            icon
            value={place}
            asked={undefined}
            reading={false}
            onRentals={onRentals}
            onConnect={onConnect}
            onChange={setPlace}
          />
          <Stops icon value={limits} onChange={setLimits} />
        </div>
        {first ? (
          <Starters onPick={begin} />
        ) : (
          <div className="examples" role="group" aria-label="Examples to start from">
            {examples.map((each) => (
              <button
                key={each.name}
                type="button"
                // What a person wrote themselves is never written over.
                disabled={
                  goal.trim() !== "" && !examples.some((other) => other.goal === goal)
                }
                onClick={() => begin(each)}
              >
                {each.name}
              </button>
            ))}
          </div>
        )}
      </div>
    </section>
  )
}
