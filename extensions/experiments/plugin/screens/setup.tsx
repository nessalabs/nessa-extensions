/**
 * Making an experiment: the goal, who works on it, when it stops, then the
 * plan. The first step gives the goal to the agent that leads, so it reads and
 * asks while the person goes on. Every step is kept in the experiment's
 * records: closing the page loses nothing.
 */
import { useId, useState, type ReactNode } from "react"

import type { About, Document, Helper, Limits, SetupStep } from "../notebook.ts"
import { agents, runsOn, type Settings } from "../settings.ts"
import { noRentals, placeWords, type Place, type Rentals } from "../machines.ts"
import type { Answer, NewExperiment } from "../store.ts"
import { listOf, type Experiment } from "../view.ts"
import { Asks } from "./asks.tsx"
import { draftOf, limitsIn, limitWords, LimitRules } from "./limits.tsx"
import {
  Back,
  ChatIcon,
  Confirm,
  Face,
  helperNames,
  Icon,
  Say,
  Trouble,
  useAction,
} from "./parts.tsx"

import { choiceOf, pickedOf, useRentals, WherePicker } from "./where.tsx"
import { Choose } from "./menu.tsx"

const steps = ["Goal", "Agents", "Where and when", "Plan"] as const

function Steps({ at }: { readonly at: number }) {
  return (
    <ol className="steps3" aria-label="Steps">
      {steps.map((name, index) => (
        <li
          key={name}
          className={index < at ? "done" : ""}
          {...(index === at ? { "aria-current": "step" as const } : {})}
        >
          {name}
        </li>
      ))}
    </ol>
  )
}

function Fold({
  label,
  onChange,
  children,
}: {
  readonly label: string
  readonly onChange?: () => void
  readonly children: ReactNode
}) {
  return (
    <div className="fold">
      <span className="sub">{label}</span>
      <div className="txt">{children}</div>
      {onChange === undefined ? null : (
        <button
          type="button"
          className="quiet"
          aria-label={`Change: ${label}`}
          onClick={onChange}
        >
          Change
        </button>
      )}
    </div>
  )
}

/** What people run most, each as a goal one can start from. */
const kinds = [
  {
    name: "Improve something",
    hint: "One change after another, keep what helps",
    goal: "Answer more of the questions in evals/support correctly. Run pnpm eval and read the share that pass.",
    keep: "Cost per answer, by more than 10%",
  },
  {
    name: "Make it faster",
    hint: "Find where the time goes",
    goal: "Open the app faster. Measure the time from click to first screen, 20 times each.",
    keep: "The size of the download",
  },
  {
    name: "Train with rewards",
    hint: "It learns by doing",
    goal: "Train a pilot that lands softly between the flags. Score it on 100 flights it has not trained on.",
    keep: "Fuel used per flight",
  },
  {
    name: "Find the best settings",
    hint: "Go through combinations",
    goal: "Find the learning rate and batch size that recognise the most birds in the test recordings.",
    keep: "Memory, under 12 GB",
  },
  {
    name: "Compare models",
    hint: "The same work for each",
    goal: "Find the cheapest model that reads at least 95% of the invoice fields correctly.",
    keep: "",
  },
  {
    name: "Fine-tune a model",
    hint: "Teach it from examples",
    goal: "Train the small model to write ticket titles our team would have written.",
    keep: "Time to answer, under 900 ms",
  },
] as const

const agentOptions = [
  { id: "", name: "Nessa's default" },
  ...agents.map((each) => ({ id: each.id as string, name: each.name })),
]

/** What runs one agent: which one, and which model when it matters. */
function RunsOn({
  name,
  value,
  onChange,
}: {
  readonly name: string
  readonly value: { readonly agent?: string; readonly model?: string }
  readonly onChange: (value: { readonly agent?: string; readonly model?: string }) => void
}) {
  return (
    <span className="runson">
      <Choose
        label={`Agent for ${name}`}
        value={value.agent ?? ""}
        options={agentOptions}
        onChange={(agent) => onChange(agent === "" ? {} : { agent })}
      />
      <input
        className="field"
        aria-label={`Model for ${name}`}
        placeholder="Its own model"
        title="A model's id as Nessa lists it, or empty for the agent's own"
        value={value.model ?? ""}
        maxLength={80}
        autoComplete="off"
        spellCheck={false}
        disabled={value.agent === undefined}
        onChange={(event) => {
          const { model: _old, ...rest } = value
          const model = event.target.value.trim()
          onChange(model === "" ? rest : { ...rest, model })
        }}
      />
    </span>
  )
}

export function NewScreen({
  settings,
  onCreate,
  onBack,
}: {
  readonly settings: Settings
  readonly onCreate: (made: NewExperiment) => Promise<void>
  readonly onBack: () => void
}) {
  const id = useId()
  const [goal, setGoal] = useState("")
  const [folder, setFolder] = useState("")
  const [keep, setKeep] = useState("")
  const [lead, setLead] = useState<{ readonly agent?: string; readonly model?: string }>(
    settings.agent === undefined ? {} : { agent: settings.agent },
  )
  const create = useAction(() =>
    onCreate({
      goal: goal.trim(),
      ...(folder.trim() === "" ? {} : { folder: folder.trim() }),
      ...(keep.trim() === "" ? {} : { keep: keep.trim() }),
      ...lead,
    }),
  )
  return (
    <section className="view new" aria-label="New experiment">
      <Back to="Experiments" onBack={onBack} />
      <h1>New experiment</h1>
      <Steps at={0} />
      <textarea
        className="big-ask"
        autoFocus
        aria-label="What do you want to find out or make better?"
        placeholder="What do you want to find out, or make better? Say how you would measure it, if you know."
        value={goal}
        maxLength={2_000}
        onChange={(event) => setGoal(event.target.value)}
      />
      <div className="kinds" role="group" aria-label="Examples to start from">
        {kinds.map((kind) => (
          <button
            key={kind.name}
            type="button"
            aria-pressed={goal === kind.goal}
            // What a person wrote themselves is never written over.
            disabled={goal.trim() !== "" && !kinds.some((each) => each.goal === goal)}
            onClick={() => {
              setGoal(kind.goal)
              setKeep(kind.keep)
            }}
          >
            <b>{kind.name}</b>
            <span>{kind.hint}</span>
          </button>
        ))}
      </div>
      <div className="form">
        <div>
          <label htmlFor={`${id}-folder`}>
            Works in<small>Folder or repository</small>
          </label>
          <input
            id={`${id}-folder`}
            type="text"
            value={folder}
            maxLength={400}
            autoComplete="off"
            placeholder="~/code/project"
            onChange={(event) => setFolder(event.target.value)}
          />
        </div>
        <div>
          <label htmlFor={`${id}-keep`}>
            Must not get worse<small>Optional</small>
          </label>
          <input
            id={`${id}-keep`}
            type="text"
            value={keep}
            maxLength={400}
            autoComplete="off"
            placeholder="Cost, size, speed"
            onChange={(event) => setKeep(event.target.value)}
          />
        </div>
        <div>
          <span className="l">
            Led by<small>Reads the goal now, and asks what is not clear</small>
          </span>
          <RunsOn name="the lead" value={lead} onChange={setLead} />
        </div>
      </div>
      <Trouble of={create.trouble} />
      <div className="end">
        <button
          type="button"
          className="btn main"
          disabled={goal.trim() === "" || create.pending}
          onClick={() => void create.run()}
        >
          {create.pending ? "One moment…" : "Continue"}
        </button>
        <span className="sub">
          {goal.trim() === ""
            ? "Pick one above to start from an example."
            : "Nothing is changed until you approve a plan."}
        </span>
      </div>
    </section>
  )
}

function Team({
  about,
  onChoose,
}: {
  readonly about: About
  readonly onChoose: (helpers: readonly Helper[]) => Promise<void>
}) {
  const same: Omit<Helper, "name"> = {
    ...(about.agent === undefined ? {} : { agent: about.agent }),
    ...(about.model === undefined ? {} : { model: about.model }),
  }
  const [team, setTeam] = useState<readonly Helper[]>(
    about.helpers ?? helperNames.slice(0, 2).map((name) => ({ name, ...same })),
  )
  const choose = useAction(() => onChoose(team))
  return (
    <div className="stepbody">
      <h2>Who works on it?</h2>
      <p className="sub">
        Each helper takes one approach and tries one change at a time. More helpers are
        quicker, and use more of your plan.
      </p>
      <div className="team">
        <div className="member">
          <Face leads size={36} />
          <span className="l">
            <b>The lead</b>
            <small>Decides what to try and what to keep</small>
          </span>
          <span className="sub">{runsOn(about)}</span>
          <span className="x" />
        </div>
        {team.map((helper) => (
          <div key={helper.name} className="member">
            <Face name={helper.name} size={36} />
            <span className="l">
              <b>{helper.name}</b>
              <small>Helper</small>
            </span>
            <RunsOn
              name={helper.name}
              value={helper}
              onChange={(value) =>
                setTeam((now) =>
                  now.map((each) =>
                    each.name === helper.name
                      ? { name: each.name, ...pick(value) }
                      : each,
                  ),
                )
              }
            />
            <button
              type="button"
              className="quiet x"
              aria-label={`Remove ${helper.name}`}
              onClick={() =>
                setTeam((now) => now.filter((each) => each.name !== helper.name))
              }
            >
              <Icon name="close" />
            </button>
          </div>
        ))}
        {team.length < 8 ? (
          <button
            type="button"
            className="quiet add"
            onClick={() =>
              setTeam((now) => {
                const name = helperNames.find(
                  (each) => !now.some((held) => held.name === each),
                )
                return name === undefined ? now : [...now, { name, ...same }]
              })
            }
          >
            <Icon name="plus" />
            Add a helper
          </button>
        ) : null}
      </div>
      <Trouble of={choose.trouble} />
      <div className="end">
        <button
          type="button"
          className="btn main"
          disabled={choose.pending}
          onClick={() => void choose.run()}
        >
          Continue
        </button>
        <span className="sub">
          {team.length === 0 ? "The lead tries the changes alone." : ""}
        </span>
      </div>
    </div>
  )
}

/** Only what runs it, of something that may hold more. */
function pick({
  agent,
  model,
}: {
  readonly agent?: string
  readonly model?: string
}): Omit<Helper, "name"> {
  return {
    ...(agent === undefined ? {} : { agent }),
    ...(model === undefined ? {} : { model }),
  }
}

function LimitsStep({
  experiment,
  settings,
  onRentals,
  onPlan,
}: {
  readonly experiment: Experiment
  readonly settings: Settings
  readonly onRentals: () => Promise<Rentals>
  readonly onPlan: (limits: Limits, place: Place | undefined) => Promise<void>
}) {
  const { about, suggested } = experiment.entry
  const looked = useRentals(onRentals)
  // Limits are kept together with the place, so once they are there, so is the choice.
  const [choice, setChoice] = useState(() =>
    choiceOf(about.place, about.limits !== undefined),
  )
  const picked =
    looked.rentals === undefined ? undefined : pickedOf(choice, looked.rentals, suggested)
  const waiting = looked.rentals === undefined && looked.trouble === undefined
  const [draft, setDraft] = useState(() =>
    draftOf(about.limits ?? { goal: true, runs: settings.runs }, settings.runs),
  )
  const limits = limitsIn(draft)
  const plan = useAction(async () => {
    if (limits !== undefined) await onPlan(limits, picked?.place)
  })
  const words = limits === undefined ? [] : limitWords(limits)
  return (
    <div className="stepbody">
      <h2>Where does it run?</h2>
      <WherePicker
        looked={looked}
        choice={choice}
        picked={picked ?? pickedOf(choice, noRentals, undefined)}
        asked={suggested}
        reading={experiment.members[0]?.atWork === true}
        onChange={setChoice}
      />
      <h2 className="next">When does it stop?</h2>
      <div className="panel">
        <LimitRules draft={draft} onChange={setDraft} />
      </div>
      <p className="sub small under" role="status">
        {limits === undefined
          ? "One of these is not a number yet."
          : words.length === 0
            ? "No limit. It goes on until you stop it."
            : words.length > 1
              ? "Whichever comes first. You can change this at any time."
              : "You can change this at any time."}
      </p>
      <Trouble of={plan.trouble} />
      <div className="end">
        <button
          type="button"
          className="btn main"
          disabled={
            limits === undefined ||
            plan.pending ||
            waiting ||
            picked?.missing !== undefined
          }
          onClick={() => void plan.run()}
        >
          Write the plan
        </button>
        <span className="sub">
          {picked?.missing ??
            (picked?.place === undefined
              ? ""
              : "Nothing is rented until you approve the plan.")}
        </span>
      </div>
    </div>
  )
}

function Reading({ children }: { readonly children: ReactNode }) {
  return (
    <p className="reading" role="status">
      <Face leads size={26} busy />
      <span className="shine">{children}</span>
    </p>
  )
}

/** The plan as a page to read. */
export function PlanDocument({
  experiment,
  written,
  onChange,
}: {
  readonly experiment: Experiment
  readonly written: Document
  readonly onChange?: (part: string | undefined, text: string) => Promise<void>
}) {
  const { about, questions, answers } = experiment.entry
  const [open, setOpen] = useState<string | undefined>()
  const helpers = about.helpers ?? []
  const words = limitWords(experiment.limits)
  const told = questions.filter((each) => answers.has(each.number))
  return (
    <article className="doc">
      <header>
        <p className="sub who small">
          <Face leads size={22} />
          {onChange === undefined ? "The plan you approved" : "Ready for you to read"}
        </p>
        <h1>{about.title}</h1>
      </header>
      {written.parts.map((part) => (
        <section key={part.title} className="part">
          <div className="parthead">
            <h2>{part.title}</h2>
            {onChange === undefined ? null : (
              <button
                type="button"
                className="quiet"
                aria-expanded={open === part.title}
                aria-label={`Change: ${part.title}`}
                onClick={() => setOpen(open === part.title ? undefined : part.title)}
              >
                Change
              </button>
            )}
          </div>
          {part.text.split(/\n+/).map((line, index) => (
            <p key={index}>{line}</p>
          ))}
          {open === part.title && onChange !== undefined ? (
            <Say
              label="What should be different?"
              sent="Told the lead. This part changes when it has written it again."
              onSay={(text) => onChange(part.title, text)}
            />
          ) : null}
        </section>
      ))}
      {(written.tries ?? []).length === 0 ? null : (
        <section className="part">
          <h2>What we try first</h2>
          <ol className="tries">
            {(written.tries ?? []).map((each) => (
              <li key={each.name}>
                <Face name={each.by ?? ""} leads={each.by === undefined} size={24} />
                <span>
                  <b>{each.name}</b> <span className="sub">{each.text}</span>
                </span>
              </li>
            ))}
          </ol>
        </section>
      )}
      <section className="part">
        <h2>Who works on it</h2>
        <p>
          {listOf(
            [{ ...about, name: "The lead" }, ...helpers].map((each) =>
              each.agent === undefined && each.model === undefined
                ? each.name
                : `${each.name} on ${runsOn(each)}`,
            ),
          )}
          {helpers.length === 0 && ", alone"}.
        </p>
      </section>
      <section className="part">
        <h2>Where it runs</h2>
        <p>{placeWords(about.place)}</p>
        {about.place === undefined ? null : (
          <p className="sub small">
            {onChange === undefined
              ? "* An estimate from public prices, before taxes."
              : "It is rented when you approve, and given back when the experiment ends. * An estimate from public prices, before taxes."}
          </p>
        )}
      </section>
      <section className="part">
        <h2>When it stops</h2>
        <p>
          {words.length === 0
            ? "It does not stop by itself. You stop it."
            : `When ${listOf(words, "or")}${words.length > 1 ? ", whichever comes first" : ""}.`}
        </p>
      </section>
      {told.length === 0 ? null : (
        <details open>
          <summary>What you told it</summary>
          <ul className="told">
            {told.map((each) => (
              <li key={each.number}>
                <span className="sub">{each.text}</span>
                <br />
                {answers.get(each.number)}
              </li>
            ))}
          </ul>
        </details>
      )}
    </article>
  )
}

export function SetupScreen({
  experiment,
  settings,
  trouble,
  on,
}: {
  readonly experiment: Experiment
  readonly settings: Settings
  /** Why its agent was not told, when that failed. */
  readonly trouble: string | undefined
  readonly on: {
    readonly back: () => void
    readonly start: () => Promise<void>
    readonly choose: (helpers: readonly Helper[]) => Promise<void>
    readonly rentals: () => Promise<Rentals>
    readonly plan: (limits: Limits, place: Place | undefined) => Promise<void>
    readonly step: (step: SetupStep) => Promise<void>
    readonly answer: (answers: readonly Answer[]) => Promise<void>
    readonly changePlan: (part: string | undefined, text: string) => Promise<void>
    readonly approve: () => Promise<void>
    readonly openChat: () => Promise<void>
    readonly remove: () => Promise<void>
  }
}) {
  const { entry, state, questions, members } = experiment
  const { about, document: page } = entry
  const step = about.step ?? "plan"
  const start = useAction(on.start)
  const approve = useAction(on.approve)
  const step2 = useAction(() => on.step("team"))
  const step3 = useAction(() => on.step("limits"))
  const chat = useAction(on.openChat)
  const [leaving, setLeaving] = useState(false)
  const lead = members[0]
  const reading = lead?.atWork === true
  const top = (
    <div className="crumb">
      <Back to="Experiments" onBack={on.back} />
      <span className="acts">
        {entry.started ? (
          <button type="button" className="quiet" onClick={() => void chat.run()}>
            <ChatIcon />
            Chat
          </button>
        ) : null}
        <button type="button" className="quiet" onClick={() => setLeaving(true)}>
          Discard
        </button>
      </span>
    </div>
  )
  const discard = leaving ? (
    <Confirm
      title="Discard this experiment?"
      yes="Discard"
      no="Keep"
      onYes={on.remove}
      onNo={() => setLeaving(false)}
    >
      What you chose here is deleted. Its chat stays in the Experiments project.
    </Confirm>
  ) : null
  const asks =
    questions.length > 0 ? (
      <Asks questions={questions} lead={lead?.name ?? "The lead"} onAnswer={on.answer} />
    ) : null

  if (state === "review" && page !== undefined)
    return (
      <section className="view new planpage" aria-label="The plan">
        {top}
        <Trouble of={chat.trouble} />
        {discard}
        {asks}
        <PlanDocument experiment={experiment} written={page} onChange={on.changePlan} />
        {reading ? <Reading>The lead is writing</Reading> : null}
        <div className="approve">
          <span className="sub">
            {approve.trouble === undefined
              ? entry.plan === undefined
                ? "The lead has not written the numbers yet."
                : about.place === undefined
                  ? "Nothing runs until you approve."
                  : "Nothing is rented until you approve."
              : null}
            <Trouble of={approve.trouble} />
          </span>
          <span className="acts">
            <button type="button" className="quiet" onClick={() => void step3.run()}>
              Where and when
            </button>
            <button
              type="button"
              className="btn main"
              disabled={
                approve.pending || entry.plan === undefined || questions.length > 0
              }
              onClick={() => void approve.run()}
            >
              {approve.pending && about.place !== undefined
                ? "Renting the machine…"
                : "Approve and start"}
            </button>
          </span>
        </div>
      </section>
    )

  const at = step === "team" ? 1 : step === "limits" ? 2 : 3
  const told = entry.questions.filter((each) => entry.answers.has(each.number))
  return (
    <section className="view new" aria-label={about.title}>
      {top}
      <Trouble of={chat.trouble} />
      {discard}
      <h1>New experiment</h1>
      <Steps at={at} />
      <Fold label="Goal">
        <b>{about.goal}</b>
        {about.folder === undefined && about.keep === undefined ? null : (
          <span className="sub">
            {[
              ...(about.folder === undefined ? [] : [`In ${about.folder}`]),
              ...(about.keep === undefined ? [] : [`Must not get worse: ${about.keep}`]),
            ].join(". ")}
          </span>
        )}
      </Fold>
      {told.length === 0 ? null : (
        <Fold label="You said">
          <ul>
            {told.map((each) => (
              <li key={each.number}>
                <span className="sub">{each.text}</span> {entry.answers.get(each.number)}
              </li>
            ))}
          </ul>
        </Fold>
      )}
      {at > 1 ? (
        <Fold label="Agents" onChange={() => void step2.run()}>
          {listOf(["The lead", ...(about.helpers ?? []).map((each) => each.name)])}
          {(about.helpers ?? []).length === 0 && ", alone"}
        </Fold>
      ) : null}
      {at > 2 ? (
        <Fold label="Where and when" onChange={() => void step3.run()}>
          {placeWords(about.place)}{" "}
          {limitWords(experiment.limits).length === 0
            ? "No limit"
            : `Stops when ${listOf(limitWords(experiment.limits), "or")}`}
        </Fold>
      ) : null}
      <Trouble of={step2.trouble ?? step3.trouble} />
      {state === "unstarted" ? (
        <div className="stepbody">
          <Trouble of={start.trouble ?? trouble ?? "Its agent has not been told yet."} />
          <div className="end">
            <button
              type="button"
              className="btn main"
              disabled={start.pending}
              onClick={() => void start.run()}
            >
              Try again
            </button>
          </div>
        </div>
      ) : (
        <>
          {asks}
          {asks === null && at < 3 && reading ? (
            <Reading>The lead is reading what you wrote</Reading>
          ) : null}
          {at === 1 ? <Team about={about} onChoose={on.choose} /> : null}
          {at === 2 ? (
            <LimitsStep
              experiment={experiment}
              settings={settings}
              onRentals={on.rentals}
              onPlan={on.plan}
            />
          ) : null}
          {at === 3 && asks === null ? (
            reading ? (
              <Reading>The lead is writing the plan</Reading>
            ) : (
              <div className="stepbody">
                <p className="sub">
                  The plan is not written yet, and the lead is not working on it. Its chat
                  may say why.
                </p>
                <div className="end">
                  <button
                    type="button"
                    className="btn main"
                    onClick={() => void step3.run()}
                  >
                    Ask again
                  </button>
                </div>
              </div>
            )
          ) : null}
        </>
      )}
    </section>
  )
}
