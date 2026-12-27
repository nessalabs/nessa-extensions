/**
 * An experiment before its plan is approved: what was asked, the choices that
 * can still change, what the lead asks, and the plan once it is written. Every
 * choice is kept in the experiment's records: closing the page loses nothing.
 */
import { useRef, useState, type ReactNode } from "react"

import type { Rentals } from "../machines.ts"
import { runsOn } from "../settings.ts"
import type { Answer, Choices } from "../store.ts"
import type { Experiment } from "../view.ts"
import { Asks } from "./asks.tsx"
import { Folder, Helpers, Stops, Where, type PickModel } from "./choices.tsx"
import { Back, ChatIcon, Face, Icon, Say, Trouble, useAction } from "./parts.tsx"

/** One choice, by its name. */
export function Term({
  name,
  children,
}: {
  readonly name: string
  readonly children: ReactNode
}) {
  return (
    <div className="term">
      <dt>{name}</dt>
      <dd>{children}</dd>
    </div>
  )
}

/** The plan, a document of the experiment's chat, as a card that opens it. */
function PlanCard({
  title,
  about,
  onOpen,
}: {
  readonly title: string
  readonly about: string
  readonly onOpen: () => Promise<void>
}) {
  const open = useAction(onOpen)
  return (
    <>
      <button
        type="button"
        className="plancard"
        disabled={open.pending}
        onClick={() => void open.run()}
      >
        <span className="sheet1">
          <Icon name="document" />
        </span>
        <span>
          <b className="clip">Plan: {title}</b>
          <span className="sub">{about}</span>
        </span>
        <span className="open1">Open</span>
      </button>
      <Trouble of={open.trouble} />
    </>
  )
}

/** What was typed after the title, when the title is the goal's own start. */
const restOf = (goal: string, title: string) =>
  goal.startsWith(title) ? goal.slice(title.length).replace(/^[.\s]+/, "") : goal

export function SetupScreen({
  experiment,
  trouble,
  on,
}: {
  readonly experiment: Experiment
  /** Why its agent was not told, when that failed. */
  readonly trouble: string | undefined
  readonly on: {
    /** To the list, where this has no tab of its own. */
    readonly back: (() => void) | undefined
    readonly start: () => Promise<void>
    readonly choose: (choices: Choices) => Promise<void>
    readonly moveTo: (folder: string) => Promise<void>
    readonly model: PickModel
    readonly folder: (asks: string) => Promise<string | undefined>
    readonly rentals: () => Promise<Rentals>
    readonly plan: () => Promise<void>
    readonly answer: (answers: readonly Answer[]) => Promise<void>
    readonly changePlan: (text: string) => Promise<void>
    readonly openPlan: () => Promise<void>
    readonly approve: () => Promise<void>
    readonly openChat: () => Promise<void>
  }
}) {
  const { entry, state, questions, members } = experiment
  const { about, document: plan, suggested } = entry
  /** What was changed here and is not in the records yet, shown at once. */
  const [changed, setChanged] = useState<Choices>({})
  const unkept = useRef<Choices>({})
  const keeping = useRef<Promise<void>>(Promise.resolve())
  const [refused, setRefused] = useState<string | undefined>()
  const change = (choices: Choices) => {
    unkept.current = { ...unkept.current, ...choices }
    setChanged(unkept.current)
  }
  /** Keeps what a panel changed once it is closed. */
  const keep = useAction(async () => {
    const choices = unkept.current
    if (Object.keys(choices).length === 0) return
    unkept.current = {}
    await on.choose(choices)
  })
  const kept = () => {
    keeping.current = keeping.current.then(async () => {
      await keep.run()
    })
  }
  const start = useAction(on.start)
  const again = useAction(on.plan)
  const chat = useAction(on.openChat)
  const approve = useAction(async () => {
    kept()
    await keeping.current
    await on.approve()
  })
  const [lead] = members
  // Until Nessa has said who is at work, a plan that is not there is being written.
  const reading =
    lead?.atWork === true || (plan === undefined && lead?.atWork === undefined)
  const helpers = changed.helpers ?? about.helpers ?? []
  const place = changed.place === undefined ? about.place : (changed.place ?? undefined)
  const goal = restOf(about.goal, about.title)
  const wanted = questions.find((each) => each.wants === "folder")
  const ready = plan !== undefined && entry.plan !== undefined && questions.length === 0
  return (
    <section className="planning" aria-label={about.title}>
      {on.back === undefined ? null : <Back to="Experiments" onBack={on.back} />}
      <div className="titled">
        <h1 title={about.goal}>{about.title}</h1>
        {entry.started ? (
          <button type="button" className="chip" onClick={() => void chat.run()}>
            <ChatIcon />
            <span>Chat</span>
          </button>
        ) : null}
      </div>
      <Trouble of={chat.trouble ?? keep.trouble ?? refused} />
      {goal === "" ? null : <p className="sub goaltext">{goal}</p>}
      <dl className="terms">
        <Term name="Works in">
          <Folder
            value={about.folder}
            empty="Choose a folder"
            asks={wanted?.text ?? "Which folder should this experiment use?"}
            onPick={on.folder}
            onChange={async (folder) => {
              setRefused(undefined)
              if (wanted !== undefined && questions.length === 1)
                await on.answer([{ question: wanted, text: folder, folder }])
              else await on.moveTo(folder)
            }}
          />
        </Term>
        {about.keep === undefined ? null : (
          <Term name="Must not get worse">
            <span className="fixed1">{about.keep}</span>
          </Term>
        )}
        <Term name="Led by">
          <span className="fixed1">{runsOn(about)}</span>
        </Term>
        <Term name="Helpers">
          <Helpers
            value={helpers}
            onPick={on.model}
            onChange={(next) => change({ helpers: next })}
            onClose={kept}
          />
        </Term>
        <Term name="Runs">
          <Where
            value={place}
            asked={suggested}
            reading={reading && plan === undefined}
            onRentals={on.rentals}
            onChange={(next) => change({ place: next ?? null })}
            onClose={kept}
          />
          {suggested === undefined ||
          suggested.where === "here" ||
          place !== undefined ? null : (
            <small className="sub">
              The lead suggests{" "}
              {suggested.where === "gpu" ? "a GPU" : "a rented computer"}
            </small>
          )}
        </Term>
        <Term name="Stops">
          <Stops
            value={changed.limits ?? experiment.limits}
            onChange={(limits) => change({ limits })}
            onClose={kept}
          />
        </Term>
      </dl>
      {state === "unstarted" ? (
        <div className="late">
          <Trouble of={start.trouble ?? trouble ?? "Its agent has not been told yet."} />
          <button
            type="button"
            className="btn main"
            disabled={start.pending}
            onClick={() => void start.run()}
          >
            Try again
          </button>
        </div>
      ) : (
        <>
          {plan === undefined ? null : (
            <PlanCard title={about.title} about={plan.about} onOpen={on.openPlan} />
          )}
          {questions.length > 0 ? (
            <Asks
              questions={questions}
              lead={lead?.name ?? "The lead"}
              onAnswer={on.answer}
              onFolder={on.folder}
            />
          ) : reading ? (
            <p className="writes" role="status">
              <Face leads size={20} busy />
              {plan === undefined
                ? "The lead is writing the plan"
                : "The lead is changing the plan"}
            </p>
          ) : ready ? (
            <div className="govern">
              <Say
                label="Ask for a change"
                sent="Sent. The lead changes the plan."
                onSay={on.changePlan}
              />
              <button
                type="button"
                className="btn main"
                disabled={approve.pending}
                onClick={() => void approve.run()}
              >
                {approve.pending && place !== undefined
                  ? "Renting…"
                  : place === undefined
                    ? "Start experiment"
                    : "Rent and start"}
              </button>
              <Trouble of={approve.trouble} />
            </div>
          ) : (
            <div className="late">
              <p className="sub">
                {plan === undefined
                  ? "The plan is not written yet, and the lead is not working on it. Its chat may say why."
                  : "The plan has no numbers yet, so nothing can be measured."}
              </p>
              <Trouble of={again.trouble} />
              <button
                type="button"
                className="btn main"
                disabled={again.pending}
                onClick={() => void again.run()}
              >
                Ask again
              </button>
            </div>
          )}
        </>
      )}
    </section>
  )
}
