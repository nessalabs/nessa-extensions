/** What Nessa says of the plugin's chats: which are at work, and on which turns. Pure. */
import type { Chat, Chats } from "./view.ts"

function isObject(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

/** What `conversation.list` answers, by chat, or nothing when it is not that. */
export function chatsListed(answer: unknown): Chats | undefined {
  if (!isObject(answer) || !Array.isArray(answer.conversations)) return undefined
  const chats = new Map<string, Chat>()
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

export function same(one: Chats, other: Chats | undefined): boolean {
  return (
    other?.size === one.size &&
    [...one].every(([id, chat]) => {
      const held = other.get(id)
      return held?.running === chat.running && held.waiting === chat.waiting
    })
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
