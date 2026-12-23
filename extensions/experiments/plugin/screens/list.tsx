/** Every experiment: the ones under way as cards, the ended ones below. */
import {
  counted,
  dollars,
  duration,
  nearness,
  short,
  signed,
  written,
  type Experiment,
} from "../view.ts"
import { Art } from "./art.tsx"
import { Spark } from "./charts.tsx"
import { Faces, Icon } from "./parts.tsx"

/** Whether nothing goes on until the person does something. */
export function needsYou(experiment: Experiment): boolean {
  const { state, questions, entry } = experiment
  return (
    state === "unstarted" ||
    state === "review" ||
    state === "still" ||
    questions.length > 0 ||
    (state === "setup" && entry.about.step !== "plan")
  )
}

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
      return entry.about.step === "plan" ? "Writing the plan" : "Being set up"
    case "review":
      return "The plan is ready"
    case "paused":
      return "Paused"
    case "still":
      return "Came to rest"
    case "done":
      return "Finished"
    case "running": {
      const busy = members.filter((each) => each.status.tone === "on").length
      return busy === 0 ? "Planning" : `${busy} at work`
    }
  }
}

const spent = ({ money, minutes }: Experiment) =>
  [
    ...(money === undefined ? [] : [dollars(money)]),
    ...(minutes < 1 ? [] : [duration(minutes)]),
  ].join(" · ")

function Card({
  experiment,
  onOpen,
}: {
  readonly experiment: Experiment
  readonly onOpen: (id: string) => void
}) {
  const { entry, state, metric, score, runs, members, questions } = experiment
  const [asked] = questions
  const active = state === "running" || state === "setup"
  return (
    <button
      type="button"
      className={active ? "tile" : "tile rest"}
      onClick={() => onOpen(entry.id)}
    >
      <Art id={entry.id} progress={nearness(experiment)} />
      <span className="sheet">
        <span className="t">{entry.about.title}</span>
        {asked !== undefined ? (
          <span className="ask1">
            {asked.by ?? "The lead"} asks: {asked.text}
          </span>
        ) : score === undefined || metric === undefined ? (
          <span className="ask1 sub">
            {state === "review"
              ? "Read the plan, then approve it to start."
              : state === "unstarted"
                ? "Its agent has not been told yet."
                : entry.about.goal}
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
          <Faces members={members} size={24} />
          <span className={needsYou(experiment) ? "need" : "sub"}>
            {standing(experiment)}
          </span>
          <span className="sub end1 num">{spent(experiment)}</span>
        </span>
      </span>
    </button>
  )
}

function Row({
  experiment,
  onOpen,
}: {
  readonly experiment: Experiment
  readonly onOpen: (id: string) => void
}) {
  const { entry, metric, score, best, start, members, reached, settled } = experiment
  const change =
    metric === undefined ||
    best?.score === undefined ||
    start === undefined ||
    score === undefined
      ? undefined
      : signed(metric, best.score - start)
  const said = [
    reached ? "Goal reached" : short(experiment),
    counted(settled.length, "run"),
    spent(experiment),
  ].filter((each) => each !== undefined && each !== "")
  return (
    <button type="button" className="row" onClick={() => onOpen(entry.id)}>
      <span className="who">
        <Art id={entry.id} progress={1} className="thumb" />
        <span>
          <span className="t clip">{entry.about.title}</span>
          <span className="sub clip">
            {experiment.state === "broken" ? "Can't be shown" : said.join(", ")}
          </span>
        </span>
      </span>
      <Faces members={members} size={22} />
      <Spark experiment={experiment} width={110} height={30} />
      <b className="num">
        {metric === undefined || score === undefined ? "" : written(metric, score)}
      </b>
      <span className={change === undefined ? "sub" : "num good"}>
        {change ?? "no gain"}
      </span>
    </button>
  )
}

export function ListScreen({
  experiments,
  onOpen,
  onNew,
  onSettings,
}: {
  readonly experiments: readonly Experiment[]
  readonly onOpen: (id: string) => void
  readonly onNew: () => void
  readonly onSettings: () => void
}) {
  const ended = experiments.filter(
    (each) => each.state === "done" || each.state === "broken",
  )
  const under = experiments
    .filter((each) => !ended.includes(each))
    .sort((one, other) => Number(needsYou(other)) - Number(needsYou(one)))
  const waiting = under.filter(needsYou).length
  const running = under.filter((each) => each.state === "running").length
  return (
    <section className="view" aria-label="Experiments">
      <header className="head">
        <div>
          <h1>Experiments</h1>
          {experiments.length === 0 ? null : (
            <p className="sub">
              {waiting === 0 ? (
                "Nothing needs you. "
              ) : (
                <b className="need">
                  {waiting} {waiting === 1 ? "needs" : "need"} you.{" "}
                </b>
              )}
              {running} running, {ended.length} finished.
            </p>
          )}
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
      ) : null}
      <div className="live">
        {under.map((each) => (
          <Card key={each.entry.id} experiment={each} onOpen={onOpen} />
        ))}
      </div>
      {ended.length === 0 ? null : (
        <>
          <h2>Finished</h2>
          <div className="rows">
            {ended.map((each) => (
              <Row key={each.entry.id} experiment={each} onOpen={onOpen} />
            ))}
          </div>
        </>
      )}
    </section>
  )
}
