/** What Nessa says of the plugin's chats: which are at work, and on which turns. Pure. */
import type { Chat, Chats } from "./view.ts"

function isObject(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

/**
 * What `sessions.list` answers, by chat, or nothing when it is not that.
 * A list that left some out says nothing about those: they stay as in `held`.
 */
export function chatsListed(answer: unknown, held?: Chats): Chats | undefined {
  if (!isObject(answer) || !Array.isArray(answer.items)) return undefined
  const chats = new Map<string, Chat>(answer.complete === false ? held : undefined)
  for (const each of answer.items as readonly unknown[]) {
    if (!isObject(each) || typeof each.sessionId !== "string") continue
    chats.set(each.sessionId, {
      running: each.running === true,
      waiting:
        isObject(each.ask) ||
        (Array.isArray(each.questions) && each.questions.length > 0),
    })
  }
  return chats
}

/** The chats at work that are none of `known` and were made before `before`. */
export function unclaimed(
  answer: unknown,
  known: ReadonlySet<string>,
  before: number,
): readonly string[] {
  if (!isObject(answer) || !Array.isArray(answer.items)) return []
  return (answer.items as readonly unknown[]).flatMap((each) =>
    isObject(each) &&
    each.running === true &&
    typeof each.sessionId === "string" &&
    !known.has(each.sessionId) &&
    typeof each.createdAtMs === "number" &&
    each.createdAtMs < before
      ? [each.sessionId]
      : [],
  )
}

export function same(one: Chats, other: Chats | undefined): boolean {
  return (
    other?.size === one.size &&
    [...one].every(([id, chat]) => {
      const held = other.get(id)
      return held?.running === chat.running && held.waiting === chat.waiting
    })
  )
}

/** Whether a chat, as `sessions.get` answers it, has the turn `turnId`. */
export function hasTurn(answer: unknown, turnId: string): boolean {
  const view = isObject(answer) && isObject(answer.view) ? answer.view : answer
  return (
    isObject(view) &&
    Array.isArray(view.messages) &&
    (view.messages as readonly unknown[]).some(
      (each) => isObject(each) && each.turnId === turnId,
    )
  )
}

/** The turns of a chat, as `sessions.get` answers it, that have not ended. Queued ones go first. */
export function openTurns(answer: unknown): readonly string[] {
  const view = isObject(answer) && isObject(answer.view) ? answer.view : answer
  if (!isObject(view) || !Array.isArray(view.messages)) return []
  const turns = (status: string) =>
    (view.messages as readonly unknown[]).flatMap((each) =>
      isObject(each) && each.status === status && typeof each.turnId === "string"
        ? [each.turnId]
        : [],
    )
  return [...turns("queued"), ...turns("running")]
}
