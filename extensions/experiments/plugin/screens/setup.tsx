/**
 * An experiment before its plan is approved: what was asked, the choices that
 * can still change, what the lead asks, and the plan once it is written. Every
 * choice is kept in the experiment's records: closing the page loses nothing.
 */
import { useEffect, useState, type ReactNode } from "react"

import type { Rentals } from "../machines.ts"
import { runsOn } from "../settings.ts"
import type { Answer, Choices, Agreed } from "../store.ts"
import type { Experiment } from "../view.ts"
import { Asks } from "./asks.tsx"
import { Folder, Helpers, Stops, Where, type PickModel } from "./choices.tsx"
import { useDraft } from "./draft.ts"
import { Back, ChatIcon, Face, Icon, Say, Trouble, useAction } from "./parts.tsx"
import type { Connect } from "./where.tsx"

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
  changed,
  onOpen,
}: {
  readonly title: string
  /** Whether it was written again since it was opened here. */
  readonly changed: boolean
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
        <span className="open1">{changed ? "Changed" : "Open"}</span>
      </button>
      <Trouble of={open.trouble} />
    </>
  )
}

/** What was typed after the title, when the title is the goal's own start. */
const restOf = (goal: string, title: string) =>
  goal.startsWith(title) ? goal.slice(title.length).replace(/^[.\s]+/, "") : goal

/** How long a lead may take to begin before its silence is said. */
const BEGINS_MS = 4_000

/** Whether something has been so for a while, not only for a moment. */
function useLasting(is: boolean, after: (ms: number, run: () => void) => () => void) {
  const [lasted, setLasted] = useState(false)
  useEffect(() => {
    if (!is) return
    const stop = after(BEGINS_MS, () => setLasted(true))
    return () => {
      stop()
      setLasted(false)
    }
  }, [is, after])
  return is && lasted
}

export function SetupScreen({
  experiment,
  trouble,
  starting,
  after,
  on,
}: {
  readonly experiment: Experiment
  /** Whether its agent is being told of it right now. */
  readonly starting: boolean
  readonly after: (ms: number, run: () => void) => () => void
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
    readonly connect: Connect
    readonly plan: () => Promise<void>
    readonly answer: (answers: readonly Answer[]) => Promise<void>
    readonly changePlan: (text: string) => Promise<void>
    readonly openPlan: () => Promise<void>
    /** Approves the plan with the choices as they are shown. */
    readonly approve: (shown: Agreed) => Promise<void>
    readonly openChat: () => Promise<void>
  }
}) {
  const { entry, state, questions, members } = experiment
  const { about, document: plan, suggested } = entry
  /** What was changed here and is not in the records yet, shown at once. */
  const draft = useDraft<Choices>(on.choose, after)
  const { held: changed = {}, change } = draft
  const kept = () => void draft.flush()
  const start = useAction(on.start)
  const again = useAction(on.plan)
  const chat = useAction(on.openChat)
  const [lead] = members
  // Until its lead has been quiet for a while, a plan that is not there is being written.
  const silent = useLasting(plan === undefined && lead?.atWork === false, after)
  const reading = lead?.atWork === true || (plan === undefined && !silent)
  const helpers = changed.helpers ?? about.helpers ?? []
  const place = changed.place === undefined ? about.place : (changed.place ?? undefined)
  const limits = changed.limits ?? experiment.limits
  const seen: Agreed = {
    helpers,
    limits,
    place,
    folder: about.folder,
    plan: { document: entry.documentRevision, numbers: entry.planRevision },
  }
  const approve = useAction(async () => {
    // What could not be kept is said, and nothing starts without it.
    if (await draft.flush()) await on.approve(seen)
  })
  const [opened, setOpened] = useState<Agreed["plan"] | undefined>()
  const openPlan = async () => {
    await on.openPlan()
    setOpened(seen.plan)
  }
  const goal = restOf(about.goal, about.title)
  const wanted = questions.find((each) => each.wants === "folder")
  const ready = plan !== undefined && entry.plan !== undefined && questions.length === 0
  return (
    <section className="planning" aria-label={about.title}>
      {on.back === undefined ? null : (
        <Back to="Experiments" onBack={() => void draft.leave(on.back)} />
      )}
      <div className="titled">
        <h1 title={about.goal}>{about.title}</h1>
        {entry.started ? (
          <button type="button" className="chip" onClick={() => void chat.run()}>
            <ChatIcon />
            <span>Chat</span>
          </button>
        ) : null}
      </div>
      <Trouble of={chat.trouble ?? (ready && !reading ? undefined : draft.trouble)} />
      {goal === "" ? null : <p className="sub goaltext">{goal}</p>}
      {/* What is being approved stays as it was when Start was pressed. */}
      <fieldset className="held1" disabled={approve.pending}>
        <dl className="terms">
          <Term name="Works in">
            <Folder
              value={about.folder}
              empty="Choose a folder"
              asks={wanted?.text ?? "Which folder should this experiment use?"}
              onPick={on.folder}
              onChange={async (folder) => {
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
              onConnect={on.connect}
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
              value={limits}
              onChange={(next) => change({ limits: next })}
              onClose={kept}
            />
          </Term>
        </dl>
      </fieldset>
      {state === "unstarted" && (starting || start.pending) ? (
        <p className="writes" role="status">
          <Face leads size={20} busy />
          The lead is getting the goal
        </p>
      ) : state === "unstarted" ? (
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
            <PlanCard
              title={about.title}
              about={plan.about}
              changed={
                opened !== undefined &&
                (opened.document !== seen.plan.document ||
                  opened.numbers !== seen.plan.numbers)
              }
              onOpen={openPlan}
            />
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
              <fieldset className="held1" disabled={approve.pending}>
                <Say
                  label="Ask for a change"
                  sent="Sent. The lead changes the plan."
                  onSay={on.changePlan}
                />
              </fieldset>
              <button
                type="button"
                className="btn main"
                disabled={approve.pending || about.owed !== undefined}
                onClick={() => void approve.run()}
              >
                {approve.pending && place !== undefined
                  ? "Renting…"
                  : place === undefined
                    ? "Start experiment"
                    : "Rent and start"}
              </button>
              <Trouble of={draft.trouble ?? approve.trouble} />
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
