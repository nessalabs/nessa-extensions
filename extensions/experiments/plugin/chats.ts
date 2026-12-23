/** What Nessa says of the plugin's chats: which are at work, and on which turns. Pure. */
import type { Chat, Chats } from "./view.ts"

function isObject(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

/**
 * What `conversation.list` answers, by chat, or nothing when it is not that.
 * A list that left some out says nothing about those: they stay as in `held`.
 */
export function chatsListed(answer: unknown, held?: Chats): Chats | undefined {
  if (!isObject(answer) || !Array.isArray(answer.conversations)) return undefined
  const chats = new Map<string, Chat>(answer.complete === false ? held : undefined)
  for (const each of answer.conversations as readonly unknown[]) {
    if (!isObject(each) || typeof each.conversationId !== "string") continue
    chats.set(each.conversationId, {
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
  if (!isObject(answer) || !Array.isArray(answer.conversations)) return []
  return (answer.conversations as readonly unknown[]).flatMap((each) =>
    isObject(each) &&
    each.running === true &&
    typeof each.conversationId === "string" &&
    !known.has(each.conversationId) &&
    typeof each.createdAtMs === "number" &&
    each.createdAtMs < before
      ? [each.conversationId]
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

/** Whether a chat, as `conversation.read` answers it, has the turn `executionId`. */
export function hasTurn(answer: unknown, executionId: string): boolean {
  const view = isObject(answer) && isObject(answer.view) ? answer.view : answer
  return (
    isObject(view) &&
    Array.isArray(view.messages) &&
    (view.messages as readonly unknown[]).some(
      (each) => isObject(each) && each.executionId === executionId,
    )
  )
}

/** The turns of a chat, as `conversation.read` answers it, that have not ended. Queued ones go first. */
export function openTurns(answer: unknown): readonly string[] {
  const view = isObject(answer) && isObject(answer.view) ? answer.view : answer
  if (!isObject(view) || !Array.isArray(view.messages)) return []
  const turns = (status: string) =>
    (view.messages as readonly unknown[]).flatMap((each) =>
      isObject(each) && each.status === status && typeof each.executionId === "string"
        ? [each.executionId]
        : [],
    )
  return [...turns("queued"), ...turns("running")]
}
