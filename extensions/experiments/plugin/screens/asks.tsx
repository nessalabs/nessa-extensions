/** What the agents ask: every question with its answer beside it, sent together. */
import { useId, useState } from "react"

import type { Question } from "../notebook.ts"
import { failureText, type Answer } from "../store.ts"
import { Folder } from "./choices.tsx"
import { Choose } from "./menu.tsx"
import { Face, Trouble, useAction } from "./parts.tsx"

/** What is told for a question that is left to whoever asked it. */
const left = "You decide."

/** An answer so far: one of the options, a folder, or the person's own words. */
type Said =
  { readonly option: number } | { readonly own: string } | { readonly folder: string }

function textOf(question: Question, said: Said | undefined): string {
  if (said === undefined) return ""
  if ("folder" in said) return said.folder
  return "own" in said ? said.own.trim() : (question.options?.[said.option] ?? "")
}

function Ask({
  question,
  said,
  onSay,
  onEnter,
  onFolder,
}: {
  readonly question: Question
  readonly said: Said | undefined
  readonly onSay: (said: Said) => void
  readonly onEnter: () => void
  readonly onFolder: (asks: string) => Promise<string | undefined>
}) {
  const { text, why, options = [], wants } = question
  const writing = options.length === 0 || (said !== undefined && "own" in said)
  return (
    <div className="line question" role="group" aria-label={text}>
      <span className="l">
        {text}
        {why === undefined ? null : <small>{why}</small>}
      </span>
      <span className="v">
        {wants === "folder" ? (
          <Folder
            icon
            value={said !== undefined && "folder" in said ? said.folder : undefined}
            empty="Choose a folder"
            asks={text}
            onPick={onFolder}
            onChange={(folder) => onSay({ folder })}
          />
        ) : null}
        {options.length === 0 ? null : (
          <Choose
            label={`Answer: ${text}`}
            empty="Choose an answer"
            value={
              said === undefined ? undefined : "option" in said ? `${said.option}` : "own"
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
            placeholder={wants === "folder" ? "or paste a link" : "Your answer"}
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

/** The one thing asked is a folder: the person picks it, or pastes a link to one. */
function AskFolder({
  question,
  by,
  leads,
  pending,
  trouble,
  onSay,
  onFolder,
}: {
  readonly question: Question
  readonly by: string
  readonly leads: boolean
  readonly pending: boolean
  readonly trouble: string | undefined
  readonly onSay: (said: Said | undefined) => void
  readonly onFolder: (asks: string) => Promise<string | undefined>
}) {
  const [link, setLink] = useState<string | undefined>()
  const pick = useAction(async () => {
    const folder = await onFolder(question.text)
    if (folder !== undefined) onSay({ folder })
  })
  return (
    <section className="placeask" aria-label={question.text}>
      <Face name={by} leads={leads} size={24} />
      <div>
        <small>{leads ? "The lead" : by} asks</small>
        <h2>{question.text}</h2>
        {question.why === undefined ? null : <p className="sub">{question.why}</p>}
        <Trouble of={trouble ?? pick.trouble} />
        {link === undefined ? (
          <div className="ways">
            <button
              type="button"
              className="btn main"
              disabled={pending || pick.pending}
              onClick={() => void pick.run()}
            >
              Choose a folder
            </button>
            <button type="button" className="btn soft" onClick={() => setLink("")}>
              Paste a link
            </button>
            <button
              type="button"
              className="quiet"
              disabled={pending}
              onClick={() => onSay(undefined)}
            >
              You decide
            </button>
          </div>
        ) : (
          <form
            className="ways"
            onSubmit={(event) => {
              event.preventDefault()
              if (link.trim() !== "" && !pending) onSay({ own: link })
            }}
          >
            <input
              className="field"
              autoFocus
              aria-label="Link to a repository"
              placeholder="github.com/you/app"
              maxLength={1_000}
              value={link}
              onChange={(event) => setLink(event.target.value)}
            />
            <button type="button" className="quiet" onClick={() => setLink(undefined)}>
              Back
            </button>
            <button
              type="submit"
              className="btn main"
              disabled={link.trim() === "" || pending}
            >
              Answer
            </button>
          </form>
        )}
      </div>
    </section>
  )
}

export function Asks({
  questions,
  lead,
  onAnswer,
  onFolder,
}: {
  readonly questions: readonly Question[]
  /** The name of whoever leads, for a question that names nobody. */
  readonly lead: string
  readonly onAnswer: (answers: readonly Answer[]) => Promise<void>
  /** Has the person pick a folder. */
  readonly onFolder: (asks: string) => Promise<string | undefined>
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
  const answer = async (saidOf: (question: Question) => Said | undefined) => {
    if (pending) return
    setPending(true)
    setTrouble(undefined)
    try {
      await onAnswer(
        together.map((each) => {
          const now = saidOf(each)
          return {
            question: each,
            text: textOf(each, now) || left,
            ...(now !== undefined && "folder" in now ? { folder: now.folder } : {}),
          }
        }),
      )
      setGiven(new Map())
    } catch (cause) {
      setTrouble(failureText(cause))
    } finally {
      setPending(false)
    }
  }
  const send = () => {
    if (said.length > 0) void answer((each) => given.get(each.number))
  }
  if (together.length === 1 && first.wants === "folder")
    return (
      <AskFolder
        key={first.number}
        question={first}
        by={by}
        leads={first.by === undefined || by === lead}
        pending={pending}
        trouble={trouble}
        onSay={(now) => void answer(() => now)}
        onFolder={onFolder}
      />
    )
  return (
    <section className="panel asks" aria-labelledby={id}>
      <header>
        <Face name={by} leads={first.by === undefined || by === lead} size={24} />
        <h2 id={id}>
          {first.by === undefined || by === lead ? "The lead" : by} asks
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
          onFolder={onFolder}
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
          onClick={() => void answer(() => undefined)}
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
