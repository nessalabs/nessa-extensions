/** What the agents ask: every question with its answer beside it, sent together. */
import { useId, useState } from "react"

import type { Question } from "../notebook.ts"
import { failureText, type Answer } from "../store.ts"
import { Choose } from "./menu.tsx"
import { Face, Trouble } from "./parts.tsx"

/** What is told for a question that is left to whoever asked it. */
const left = "You decide."

/** An answer so far: one of the options, or the person's own words. */
type Said = { readonly option: number } | { readonly own: string }

function textOf(question: Question, said: Said | undefined): string {
  if (said === undefined) return ""
  return "own" in said ? said.own.trim() : (question.options?.[said.option] ?? "")
}

function Ask({
  question,
  said,
  onSay,
  onEnter,
}: {
  readonly question: Question
  readonly said: Said | undefined
  readonly onSay: (said: Said) => void
  readonly onEnter: () => void
}) {
  const { text, why, options = [] } = question
  const writing = options.length === 0 || (said !== undefined && "own" in said)
  return (
    <div className="line question" role="group" aria-label={text}>
      <span className="l">
        {text}
        {why === undefined ? null : <small>{why}</small>}
      </span>
      <span className="v">
        {options.length === 0 ? null : (
          <Choose
            label={`Answer: ${text}`}
            empty="Choose an answer"
            value={
              said === undefined ? undefined : "own" in said ? "own" : `${said.option}`
            }
            options={[
              ...options.map((name, index) => ({ id: `${index}`, name })),
              { id: "own", name: "Something else" },
            ]}
            onChange={(id) => onSay(id === "own" ? { own: "" } : { option: Number(id) })}
          />
        )}
        {writing ? (
          <input
            className="field"
            autoFocus={options.length > 0}
            aria-label={`Your own answer: ${text}`}
            placeholder="Your answer"
            value={said !== undefined && "own" in said ? said.own : ""}
            maxLength={1_000}
            onChange={(event) => onSay({ own: event.target.value })}
            onKeyDown={(event) => {
              if (event.key !== "Enter" || event.nativeEvent.isComposing) return
              event.preventDefault()
              onEnter()
            }}
          />
        ) : null}
      </span>
    </div>
  )
}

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
  const [given, setGiven] = useState<ReadonlyMap<number, Said>>(new Map())
  const [pending, setPending] = useState(false)
  const [trouble, setTrouble] = useState<string | undefined>()
  // Answers go to one chat at a time: whoever asked first hears first.
  const [first] = questions
  if (first === undefined) return null
  const together = questions.filter((each) => each.chat === first.chat)
  const by = first.by ?? lead
  const said = together.filter((each) => textOf(each, given.get(each.number)) !== "")
  const open = together.length - said.length
  const answer = async (textFor: (question: Question) => string) => {
    if (pending) return
    setPending(true)
    setTrouble(undefined)
    try {
      await onAnswer(
        together.map((each) => ({ question: each, text: textFor(each) || left })),
      )
      setGiven(new Map())
    } catch (cause) {
      setTrouble(failureText(cause))
    } finally {
      setPending(false)
    }
  }
  const send = () => {
    if (said.length > 0) void answer((each) => textOf(each, given.get(each.number)))
  }
  return (
    <section className="panel asks" aria-labelledby={id}>
      <header>
        <Face name={by} leads={first.by === undefined || by === lead} size={28} />
        <h2 id={id}>
          {by} asks
          {together.length > 1 ? ` ${together.length} things` : ""}
        </h2>
      </header>
      {together.map((each) => (
        <Ask
          key={each.number}
          question={each}
          said={given.get(each.number)}
          onSay={(now) => setGiven((before) => new Map(before).set(each.number, now))}
          onEnter={send}
        />
      ))}
      <Trouble of={trouble} />
      <div className="asks-end">
        <span className="sub small" role="status">
          {said.length > 0 && open > 0 ? `${by} decides what you leave empty.` : ""}
        </span>
        <button
          type="button"
          className="quiet"
          disabled={pending}
          onClick={() => void answer(() => left)}
        >
          You decide
        </button>
        <button
          type="button"
          className="btn main"
          disabled={said.length === 0 || pending}
          onClick={send}
        >
          Answer
        </button>
      </div>
    </section>
  )
}
