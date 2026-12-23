/** What the agents ask, one question at a time; the answers go back together. */
import { useId, useState } from "react"

import type { Question } from "../notebook.ts"
import { failureText, type Answer } from "../store.ts"
import { Face, Trouble } from "./parts.tsx"

export function Asks({
  questions,
  lead,
  onAnswer,
}: {
  readonly questions: readonly Question[]
  /** The name of whoever leads, for a question that names nobody. */
  readonly lead: string
  readonly onAnswer: (answers: readonly Answer[]) => Promise<void>
}) {
  const id = useId()
  const [given, setGiven] = useState<ReadonlyMap<number, string>>(new Map())
  const [picked, setPicked] = useState("")
  const [own, setOwn] = useState("")
  // Answers go to one chat at a time: whoever asked first hears first.
  const [first] = questions
  const together = questions.filter((each) => each.chat === first?.chat)
  const at = together.findIndex((each) => !given.has(each.number))
  const question = together[at] ?? together.at(-1)
  const [pending, setPending] = useState(false)
  const [trouble, setTrouble] = useState<string | undefined>()
  if (question === undefined) return null
  const by = question.by ?? lead
  const said = own.trim() || picked
  const answer = async (text: string) => {
    if (pending || text === "") return
    const all = new Map(given).set(question.number, text)
    setTrouble(undefined)
    if (together.some((each) => !all.has(each.number))) {
      setGiven(all)
      setPicked("")
      setOwn("")
      return
    }
    setPending(true)
    try {
      await onAnswer(
        together.map((each) => ({ question: each, text: all.get(each.number) ?? "" })),
      )
      setGiven(new Map())
      setPicked("")
      setOwn("")
    } catch (cause) {
      setTrouble(failureText(cause))
    } finally {
      setPending(false)
    }
  }
  return (
    <section className="card asks" aria-labelledby={id}>
      <Face name={by} leads={question.by === undefined || by === lead} size={32} />
      <div>
        <p className="sub small">
          {by} asks
          {together.length > 1
            ? `, question ${Math.max(0, at) + 1} of ${together.length}`
            : ""}
        </p>
        <h2 id={id}>{question.text}</h2>
        {question.why === undefined ? null : <p className="sub">{question.why}</p>}
        {(question.options ?? []).length === 0 ? null : (
          <div className="picks" role="radiogroup" aria-labelledby={id}>
            {(question.options ?? []).map((option) => (
              <button
                key={option}
                type="button"
                role="radio"
                aria-checked={own.trim() === "" && picked === option}
                onClick={() => {
                  setPicked(option)
                  setOwn("")
                }}
              >
                {option}
              </button>
            ))}
          </div>
        )}
        <div className="asks-end">
          <input
            className="field"
            aria-label="Your own answer"
            placeholder={
              (question.options ?? []).length === 0
                ? "Your answer"
                : "Or say it in your own words"
            }
            value={own}
            maxLength={1_000}
            onChange={(event) => setOwn(event.target.value)}
            onKeyDown={(event) => {
              if (event.key !== "Enter" || event.nativeEvent.isComposing) return
              event.preventDefault()
              void answer(said)
            }}
          />
          <button
            type="button"
            className="quiet"
            disabled={pending}
            onClick={() => void answer("You decide.")}
          >
            You decide
          </button>
          <button
            type="button"
            className="btn main"
            disabled={said === "" || pending}
            onClick={() => void answer(said)}
          >
            Answer
          </button>
        </div>
        <Trouble of={trouble} />
      </div>
    </section>
  )
}
