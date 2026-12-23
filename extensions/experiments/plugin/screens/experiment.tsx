/** One experiment under way or ended: its head, its tabs, and what opens over them. */
import { useState } from "react"

import { placeWords } from "../machines.ts"
import type { RecordProblem } from "../notebook.ts"
import type { Answer, Store } from "../store.ts"
import { short, type Experiment } from "../view.ts"
import { AgentScreen, AgentsTab } from "./agents.tsx"
import { Art } from "./art.tsx"
import { Asks } from "./asks.tsx"
import { standing } from "./list.tsx"
import { ApproachesTab, OverviewTab } from "./overview.tsx"
import { Back, ChatIcon, Confirm, Icon, Pill, Trouble, useAction } from "./parts.tsx"
import type { Go, Inside, Tab } from "./place.ts"
import { CompareScreen, RunScreen } from "./run.tsx"
import { firstTable, RunsTable } from "./runs.tsx"
import { PlanDocument } from "./setup.tsx"
import { nearness } from "../view.ts"

/** A title is often the goal's own words: said once is enough. */
const plain = (text: string) => text.trim().replace(/[.!]$/, "")

function Problems({
  problems,
  onRepair,
}: {
  readonly problems: readonly RecordProblem[]
  readonly onRepair: () => Promise<void>
}) {
  const repair = useAction(onRepair)
  const [asked, setAsked] = useState(false)
  return (
    <details className="card plainer problems">
      <summary>
        {problems.length === 1
          ? "1 thing an agent wrote can't be shown"
          : `${problems.length} things the agents wrote can't be shown`}
      </summary>
      <ul>
        {problems.slice(0, 20).map((problem) => (
          <li key={problem.key}>
            <code>{problem.key.split("/").slice(2).join("/")}</code> {problem.message}
          </li>
        ))}
      </ul>
      <Trouble of={repair.trouble} />
      {asked ? (
        <p className="sub" role="status">
          The lead was asked to write them again.
        </p>
      ) : (
        <button
          type="button"
          className="btn"
          disabled={repair.pending}
          onClick={() => void repair.run().then((sent) => setAsked(sent))}
        >
          Ask the lead to fix them
        </button>
      )}
    </details>
  )
}

const tabNames = {
  overview: "Overview",
  agents: "Agents",
  approaches: "Approaches",
  runs: "Runs",
} as const

/** What is said under the head when nothing goes on by itself. */
function Halted({
  experiment,
  onResume,
}: {
  readonly experiment: Experiment
  readonly onResume: () => Promise<void>
}) {
  const resume = useAction(onResume)
  const { state, live } = experiment
  if (state !== "still" && state !== "paused") return null
  return (
    <section className="card heard" role="status">
      <div>
        <p>
          <b>{state === "paused" ? "Paused" : "Nobody is working on this right now"}</b>
        </p>
        <p className="sub">
          {state === "paused"
            ? "Its agents are stopped, and the time is not counted."
            : live.length > 0
              ? "Its agents stopped before a run was finished. Their chats may say why."
              : "Its agents came to rest without saying that it is over."}
        </p>
        <Trouble of={resume.trouble} />
      </div>
      <button
        type="button"
        className="btn main"
        disabled={resume.pending}
        onClick={() => void resume.run()}
      >
        Continue
      </button>
    </section>
  )
}

export function ExperimentScreen({
  experiment,
  now,
  inside,
  go,
  onList,
  onBack,
  store,
}: {
  readonly experiment: Experiment
  readonly now: number
  readonly inside: Inside
  readonly go: Go
  /** To every experiment. */
  readonly onList: () => void
  /** To where this was opened from. */
  readonly onBack: () => void
  readonly store: Store
}) {
  const { entry, state, questions, members, runs, limits } = experiment
  const { about } = entry
  const [table, setTable] = useState(firstTable)
  const [asking, setAsking] = useState<"end" | "remove" | "rent" | undefined>()
  const chat = useAction(() => store.openChat(about.chat))
  const pause = useAction(() => store.pause(entry))
  const resume = useAction(() => store.resume(entry, false))
  /** Going on needs a new machine, which costs money: that is asked first. */
  const rents = about.place !== undefined && experiment.machine?.live !== true
  const goOn = () => (rents ? setAsking("rent") : void resume.run())
  const answer = (answers: readonly Answer[]) => store.answer(entry, answers)

  if (inside.at === "run") {
    const run = runs.find((each) => each.n === inside.run)
    if (run !== undefined)
      return (
        <RunScreen
          key={run.n}
          experiment={experiment}
          run={run}
          now={now}
          go={go}
          onBack={onBack}
        />
      )
  }
  if (inside.at === "compare") {
    const picked = inside.runs.map((n) =>
      n === 0 ? undefined : runs.find((each) => each.n === n),
    )
    const there = picked.filter(
      (run, index) => run !== undefined || inside.runs[index] === 0,
    )
    if (there.length > 1)
      return (
        <CompareScreen experiment={experiment} runs={there} go={go} onBack={onBack} />
      )
  }
  if (inside.at === "agent") {
    const member = members.find((each) => each.id === inside.agent)
    if (member !== undefined)
      return (
        <AgentScreen
          key={member.id}
          experiment={experiment}
          member={member}
          go={go}
          onBack={onBack}
          onTell={(to, text) => store.tell(entry, to, text)}
          onOpenChat={store.openChat}
        />
      )
  }
  if (inside.at === "plan" && entry.document !== undefined)
    return (
      <section className="view new planpage" aria-label="The plan">
        <Back to={about.title} onBack={onBack} />
        <PlanDocument experiment={experiment} written={entry.document} />
      </section>
    )

  const tab: Tab =
    inside.at === "agents" || inside.at === "approaches" || inside.at === "runs"
      ? inside.at
      : "overview"
  const going = state === "running" || state === "still"
  const over = state === "done"
  const gap = short(experiment)
  return (
    <section className="view" aria-label={about.title}>
      <Back to="Experiments" onBack={onList} />
      <header className="head">
        <div className="who id">
          <Art id={entry.id} progress={nearness(experiment)} className="thumb lg" />
          <div>
            <h1>{about.title}</h1>
            {plain(about.goal) !== plain(about.title) && (
              <p className="goal">{about.goal}</p>
            )}
          </div>
        </div>
        {state === "broken" ? null : (
          <div className="acts">
            {entry.document === undefined ? null : (
              <button type="button" className="quiet" onClick={() => go({ at: "plan" })}>
                <Icon name="document" />
                Plan
              </button>
            )}
            <button type="button" className="quiet" onClick={() => void chat.run()}>
              <ChatIcon />
              Chat
            </button>
            {going ? (
              <button
                type="button"
                className="quiet"
                disabled={pause.pending}
                onClick={() => void pause.run()}
              >
                <Icon name="pause" />
                {pause.pending ? "Pausing…" : "Pause"}
              </button>
            ) : null}
            {over ? (
              <button
                type="button"
                className="quiet"
                disabled={resume.pending || about.ended?.open === true}
                onClick={goOn}
              >
                <Icon name="play" />
                {resume.pending && rents ? "Renting…" : "Go on"}
              </button>
            ) : (
              <button type="button" className="quiet" onClick={() => setAsking("end")}>
                <Icon name="stop" />
                Stop
              </button>
            )}
          </div>
        )}
      </header>
      <Trouble of={chat.trouble ?? pause.trouble ?? resume.trouble} />
      {state === "broken" ? null : (
        <div className="bar">
          <Pill
            tabs
            label="View"
            value={tab}
            options={(Object.keys(tabNames) as Tab[]).map((id) => ({
              id,
              name: tabNames[id],
              ...(id === "agents"
                ? { count: members.length }
                : id === "runs"
                  ? { count: runs.length }
                  : {}),
            }))}
            onChange={(at) => go({ at })}
          />
          <span className="state">
            <i
              className={
                questions.length > 0 && !over
                  ? "dot wait"
                  : state === "running"
                    ? "dot on"
                    : "dot"
              }
            />
            {standing(experiment)}
            {over && gap !== undefined ? `, ${gap}` : ""}
          </span>
        </div>
      )}
      <div className="stack tops">
        {asking === "end" ? (
          <Confirm
            title="Stop this experiment?"
            yes="Stop it"
            no="Keep going"
            onYes={async () => {
              await store.end(entry, "You stopped it")
              setAsking(undefined)
            }}
            onNo={() => setAsking(undefined)}
          >
            Its agents stop now. A run that is under way has no score, and what was kept
            stays kept. You can go on later.
            {experiment.machine?.live === true
              ? " Its machine is given back, and what is only on it is erased."
              : ""}
          </Confirm>
        ) : null}
        {asking === "rent" && about.place !== undefined ? (
          <Confirm
            title="Rent a machine again?"
            yes="Rent it and go on"
            no="Not now"
            loses={false}
            onYes={async () => {
              await store.resume(entry, true)
              setAsking(undefined)
            }}
            onNo={() => setAsking(undefined)}
          >
            {placeWords(about.place)} It starts empty.
          </Confirm>
        ) : null}
        {questions.length === 0 || over ? null : (
          <Asks
            questions={questions}
            lead={members[0]?.name ?? "The lead"}
            onAnswer={answer}
          />
        )}
        <Halted
          experiment={experiment}
          onResume={
            rents ? async () => setAsking("rent") : () => store.resume(entry, false)
          }
        />
      </div>
      {state === "broken" ? null : tab === "agents" ? (
        <AgentsTab experiment={experiment} now={now} go={go} />
      ) : tab === "approaches" ? (
        <ApproachesTab
          experiment={experiment}
          go={go}
          onArea={(area) => {
            setTable({ ...firstTable, area })
            go({ at: "runs" })
          }}
        />
      ) : tab === "runs" ? (
        <RunsTable
          experiment={experiment}
          now={now}
          state={table}
          onState={setTable}
          go={go}
        />
      ) : (
        <OverviewTab
          key={JSON.stringify(limits)}
          experiment={experiment}
          now={now}
          go={go}
          machineState={store.shown().machines.get(about.machine?.group ?? "")}
          onGiveBack={() => store.giveBack(entry)}
          onSuggest={(text) => store.suggest(entry, text)}
          onLimit={(next) => store.limit(entry, next)}
        />
      )}
      <footer className="foot">
        {entry.problems.length === 0 ? null : (
          <Problems
            key={entry.problemsRevision}
            problems={entry.problems}
            onRepair={() => store.repair(entry)}
          />
        )}
        {asking === "remove" ? (
          <Confirm
            title="Delete this experiment?"
            yes="Delete"
            no="Keep"
            onYes={async () => {
              await store.remove(entry)
              onList()
            }}
            onNo={() => setAsking(undefined)}
          >
            Its agents stop and its results are deleted. The chats stay in the Experiments
            project.
          </Confirm>
        ) : (
          <button type="button" className="quiet" onClick={() => setAsking("remove")}>
            Delete experiment
          </button>
        )}
      </footer>
    </section>
  )
}
