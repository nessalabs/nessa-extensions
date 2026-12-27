/** What was found out on the way, by whom. */
import type { Experiment } from "../view.ts"
import type { Go } from "./place.ts"

export function Learned({
  experiment,
  go,
}: {
  readonly experiment: Experiment
  readonly go: Go
}) {
  const notes = [...experiment.entry.notes].reverse().slice(0, 6)
  return (
    <section className="card">
      <div className="cardhead">
        <h2>Worth knowing</h2>
      </div>
      {notes.length === 0 ? (
        <p className="sub">The lead writes here what it learns.</p>
      ) : (
        <div className="know">
          {notes.map((note, index) => {
            const run = experiment.runs.find((each) => each.n === note.run)
            return (
              <div key={index}>
                {note.title === undefined ? null : <b>{note.title}</b>}
                <p>
                  {note.text}{" "}
                  {run === undefined ? null : (
                    <button
                      type="button"
                      className="link"
                      onClick={() => go({ at: "run", run: run.n })}
                    >
                      Run {run.n}
                    </button>
                  )}
                </p>
              </div>
            )
          })}
        </div>
      )}
    </section>
  )
}
