/**
 * Every experiment, as cards or as a list: what is under way, then what is
 * finished. A person finds, filters and orders them above.
 */
import { useState } from "react"

import type { Layout } from "../settings.ts"
import {
  firstShelf,
  gain,
  groupOf,
  lastAt,
  needsYou,
  shelfOf,
  type Group,
  type ShelfState,
  type Sort,
} from "../shelf.ts"
import {
  ago,
  counted,
  dollars,
  duration,
  nearness,
  short,
  written,
  type Experiment,
} from "../view.ts"
import { Art } from "./art.tsx"
import { Spark } from "./charts.tsx"
import { More } from "./more.tsx"
import { Whether } from "./whole.tsx"
import { Confirm, Faces, Icon, Sign, type SignName } from "./parts.tsx"
import { Choose } from "./menu.tsx"

/** Where it stands, for its card. */
export function standing(experiment: Experiment): string {
  const { state, questions, entry, members } = experiment
  if (questions.length > 0 && state !== "done") return "Waiting for your answer"
  switch (state) {
    case "broken":
      return "Can't be shown"
    case "unstarted":
      return "Not started"
    case "setup":
      return members[0]?.atWork === false ? "Has no plan yet" : "Writing the plan"
    case "review":
      return "The plan is ready"
    case "paused":
      return "Paused"
    case "still":
      return "Came to rest"
    case "done":
      return entry.about.ended?.open === true ? "Stopping" : "Finished"
    case "running": {
      const busy = members.filter((each) => each.status.tone !== "rest").length
      return busy === 0 ? "Planning" : `${busy} at work`
    }
  }
}

/** The same in the words of its card, marked when it is the person's turn. */
function Standing({ experiment }: { readonly experiment: Experiment }) {
  if (!needsYou(experiment)) return <span className="sub">{standing(experiment)}</span>
  return (
    <span className="need">
      <Icon name={waitsWith(experiment)} />
      {standing(experiment)}
    </span>
  )
}

/** What the person has to do in it, as an icon. */
function waitsWith({ state, questions }: Experiment) {
  if (questions.length > 0) return "ask"
  return state === "review" || state === "setup" ? "document" : "play"
}

/** What a card without a number shows in its place: what it waits for, or what goes on. */
function signOf(experiment: Experiment): SignName {
  if (needsYou(experiment)) return waitsWith(experiment)
  return experiment.state === "setup" ? "pencil" : "flask"
}

const spent = ({ money, minutes }: Experiment) =>
  [
    ...(money === undefined ? [] : [dollars(money)]),
    ...(minutes < 1 ? [] : [duration(minutes)]),
  ].join(" · ")

interface Each {
  readonly experiment: Experiment
  readonly now: number
  readonly onOpen: (id: string) => void
}

function Card({ experiment, onOpen }: Each) {
  const { entry, state, metric, score, runs, members, questions } = experiment
  const [asked] = questions
  const active = state === "running" || state === "setup"
  const bare = score === undefined || metric === undefined
  return (
    <button
      type="button"
      className={active ? "tile" : "tile rest"}
      onClick={() => onOpen(entry.id)}
    >
      <Art id={entry.id} progress={nearness(experiment)} />
      <span className="sheet">
        <span className="t">{entry.about.title}</span>
        {asked !== undefined || bare ? (
          <span className="instead">
            <Sign name={signOf(experiment)} calls={needsYou(experiment)} />
            <span className={asked === undefined ? "ask1 sub" : "ask1"}>
              {asked !== undefined
                ? `${asked.by ?? "The lead"} asks: ${asked.text}`
                : state === "review"
                  ? "Read the plan, then approve it to start."
                  : state === "unstarted"
                    ? "Its agent has not been told yet."
                    : entry.about.goal}
            </span>
          </span>
        ) : (
          <span className="stat1">
            <span className="bigline">
              <span className="big">{written(metric, score)}</span>
              <Spark experiment={experiment} width={120} height={40} />
            </span>
            <span className="sub clip">
              {metric.name}, {counted(runs.length, "run")}
            </span>
          </span>
        )}
        <span className="tail">
          <Faces members={members} size={18} />
          {asked !== undefined || bare ? (
            <span className={needsYou(experiment) ? "need" : "sub"}>
              {standing(experiment)}
            </span>
          ) : (
            <Standing experiment={experiment} />
          )}
          <span className="sub end1 num">{spent(experiment)}</span>
        </span>
      </span>
    </button>
  )
}

const moved = (experiment: Experiment, now: number) =>
  experiment.state === "broken" ? "" : ago(lastAt(experiment), now)

/** How it came out, in a few words. */
function outcome(experiment: Experiment): string {
  if (experiment.state === "broken") return "Can't be shown"
  if (experiment.reached) return "Goal reached"
  const { settled, kept } = experiment
  return settled.length > 0 && kept.length === 0 ? "Nothing helped" : "Ended"
}

/** A finished one: what came of it, lit by how close it got. */
function DoneCard({ experiment, now, onOpen }: Each) {
  const { entry, metric, score, members, settled, reached } = experiment
  const gained = gain(experiment)
  return (
    <button type="button" className="tile done" onClick={() => onOpen(entry.id)}>
      <Art id={entry.id} progress={nearness(experiment)} />
      <span className="badge">
        {reached ? <Icon name="check" /> : null}
        {outcome(experiment)}
      </span>
      <span className="sheet">
        <span className="t">{entry.about.title}</span>
        {metric === undefined || score === undefined ? (
          <Sign name="flask" calls={false} />
        ) : (
          <span className="big">{written(metric, score)}</span>
        )}
        <span className="tail">
          <Faces members={members} size={18} />
          <span className={gained === undefined ? "sub" : "num good"}>
            {gained ?? counted(settled.length, "run")}
          </span>
          <span className="sub end1">{moved(experiment, now)}</span>
        </span>
      </span>
    </button>
  )
}

function Row({ experiment, now, onOpen }: Each) {
  const { entry, metric, score, members, settled, state } = experiment
  const finished = groupOf(experiment) === "finished"
  const gained = gain(experiment)
  const said = [
    ...(finished ? [short(experiment)] : []),
    ...(settled.length === 0 ? [] : [counted(settled.length, "run")]),
    spent(experiment),
  ].filter((each) => each !== undefined && each !== "")
  return (
    <button type="button" className="row" onClick={() => onOpen(entry.id)}>
      <span className="who">
        <Art id={entry.id} progress={nearness(experiment)} className="thumb" />
        <span>
          <span className="t clip">{entry.about.title}</span>
          <span className="sub clip">
            {finished ? outcome(experiment) : <Standing experiment={experiment} />}
            {said.length === 0 || state === "broken" ? "" : `, ${said.join(", ")}`}
          </span>
        </span>
      </span>
      <Faces members={members} size={18} />
      <span>
        <Spark experiment={experiment} width={110} height={30} />
      </span>
      <b className="num">
        {metric === undefined || score === undefined ? "" : written(metric, score)}
      </b>
      <span className={gained === undefined ? "sub" : "num good"}>
        {gained ?? (finished && state !== "broken" ? "no gain" : "")}
      </span>
      <span className="sub">{moved(experiment, now)}</span>
    </button>
  )
}

const step = 24

/** One part of the shelf, a page at a time so that hundreds stay quick. */
function Section({
  name,
  experiments,
  layout,
  now,
  onOpen,
  onRemove,
}: {
  readonly name: string | undefined
  readonly experiments: readonly Experiment[]
  readonly layout: Layout
  readonly now: number
  readonly onOpen: (id: string) => void
  readonly onRemove?: ((experiment: Experiment) => void) | undefined
}) {
  const [most, setMost] = useState(step)
  if (experiments.length === 0) return null
  const left = experiments.length - most
  return (
    <section className="shelf" aria-label={name ?? "Experiments"}>
      {name === undefined ? null : <h2>{name}</h2>}
      <div className={layout === "list" ? "rows" : "live"}>
        {experiments.slice(0, most).map((each) => {
          const Shown =
            layout === "list" ? Row : groupOf(each) === "finished" ? DoneCard : Card
          const shown = (
            <Shown key={each.entry.id} experiment={each} now={now} onOpen={onOpen} />
          )
          return onRemove === undefined ? (
            shown
          ) : (
            <div
              key={each.entry.id}
              className="holder"
              onContextMenu={(event) => {
                event.preventDefault()
                event.currentTarget
                  .querySelector<HTMLElement>("[aria-haspopup=menu]")
                  ?.click()
              }}
            >
              {shown}
              <More
                label={`More: ${each.entry.about.title}`}
                items={[
                  { name: "Open", run: () => onOpen(each.entry.id) },
                  { name: "Delete", bad: true, run: () => onRemove(each) },
                ]}
              />
            </div>
          )
        })}
      </div>
      {left <= 0 ? null : (
        <button type="button" className="btn more" onClick={() => setMost(most + step)}>
          Show {Math.min(left, step)} more
        </button>
      )}
    </section>
  )
}

const groups: readonly { readonly id: Group | "all"; readonly name: string }[] = [
  { id: "all", name: "All" },
  { id: "you", name: "Needs you" },
  { id: "running", name: "Running" },
  { id: "paused", name: "Paused" },
  { id: "finished", name: "Finished" },
]
const sorts: readonly { readonly id: Sort; readonly name: string }[] = [
  { id: "latest", name: "Latest first" },
  { id: "oldest", name: "Oldest first" },
  { id: "name", name: "By name" },
]
const layouts = [
  { id: "grid", name: "Grid" },
  { id: "list", name: "List" },
] as const

export function ListScreen({
  experiments,
  now,
  state,
  layout,
  onState,
  onLayout,
  onOpen,
  onNew,
  onSettings,
  onRemove,
}: {
  readonly experiments: readonly Experiment[]
  readonly now: number
  readonly state: ShelfState
  readonly layout: Layout
  readonly onState: (state: ShelfState) => void
  readonly onLayout: (layout: Layout) => void
  readonly onOpen: (id: string) => void
  readonly onNew: () => void
  readonly onSettings: () => void
  readonly onRemove?: (entry: Experiment["entry"]) => Promise<void>
}) {
  const [going, setGoing] = useState<Experiment | undefined>()
  const removing = onRemove === undefined ? undefined : setGoing
  const { counts, underWay, finished } = shelfOf(experiments, state)
  const set = (change: Partial<ShelfState>) => onState({ ...state, ...change })
  const offered = groups
    .filter(({ id }) => id === "all" || id === state.show || counts[id] > 0)
    .map(({ id, name }) => ({ id, name: `${name} ${counts[id]}` }))
  const both = underWay.length > 0 && finished.length > 0
  const none = underWay.length === 0 && finished.length === 0
  return (
    <section className="view" aria-label="Experiments">
      <header className="head">
        <div>
          <h1>Experiments</h1>
        </div>
        <div className="acts">
          <button
            type="button"
            className="quiet"
            aria-label="Settings"
            onClick={onSettings}
          >
            <Icon name="settings" />
          </button>
          <button type="button" className="btn main" onClick={onNew}>
            <Icon name="plus" />
            New experiment
          </button>
        </div>
      </header>
      {experiments.length === 0 ? (
        <div className="empty">
          <Art id="empty" progress={0.5} className="wide" />
          <h2>Find out what works</h2>
          <p className="sub">
            Say what you want to make better. Agents try one change at a time, measure
            each, and keep only what helps.
          </p>
        </div>
      ) : (
        <div className="tools shelves">
          <label className="find">
            <Icon name="find" />
            <input
              type="search"
              aria-label="Find an experiment"
              placeholder="Find an experiment"
              value={state.find}
              onChange={(event) => set({ find: event.target.value })}
              onKeyDown={(event) => {
                if (event.key === "Escape" && !event.nativeEvent.isComposing)
                  set({ find: "" })
              }}
            />
          </label>
          <Choose
            label="Show"
            value={state.show}
            options={offered}
            onChange={(show) => set({ show })}
          />
          <Choose
            label="Order"
            value={state.sort}
            options={sorts}
            onChange={(sort) => set({ sort })}
          />
          <span className="looks" role="group" aria-label="View as">
            {layouts.map(({ id, name }) => (
              <button
                key={id}
                type="button"
                aria-label={name}
                title={name}
                aria-pressed={layout === id}
                onClick={() => onLayout(id)}
              >
                <Icon name={id} />
              </button>
            ))}
          </span>
        </div>
      )}
      {none && experiments.length > 0 ? (
        <div className="empty" role="status">
          <h2>No experiment found</h2>
          <p className="sub">Nothing here matches what you are looking for.</p>
          <button
            type="button"
            className="btn"
            onClick={() => set({ find: "", show: firstShelf.show })}
          >
            Show all
          </button>
        </div>
      ) : null}
      {/* Another filter starts from its top again; typing keeps the cards that stay. */}
      <div key={`${layout} ${state.show} ${state.sort}`} className="shelved">
        <Section
          name={both ? "Under way" : undefined}
          experiments={underWay}
          {...{ layout, now, onOpen, onRemove: removing }}
        />
        <Section
          name={both ? "Finished" : undefined}
          experiments={finished}
          {...{ layout, now, onOpen, onRemove: removing }}
        />
      </div>
      {going === undefined || onRemove === undefined ? null : (
        <Whether title="Delete an experiment" onClose={() => setGoing(undefined)}>
          <Confirm
            title={`Delete “${going.entry.about.title}”?`}
            yes="Delete"
            no="Keep"
            onYes={async () => {
              await onRemove(going.entry)
              setGoing(undefined)
            }}
            onNo={() => setGoing(undefined)}
          >
            Its agents stop and its results are deleted. Its chats stay.
          </Confirm>
        </Whether>
      )}
    </section>
  )
}
