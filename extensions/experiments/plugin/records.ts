/**
 * The plugin's records as the page holds them: a copy that Nessa's
 * `record.list` pages keep current. Pure; `store.ts` asks for the pages.
 *
 * | Event | Result |
 * | --- | --- |
 * | The first page, more to come | Nothing is shown until the last one |
 * | A page after a cursor | What changed replaces what was held, by key |
 * | A write of this page's was answered | It is held at once, at its revision; an older page does not undo it |
 * | A page that restarted (a record was deleted) | A new copy is built aside and swapped in whole |
 */

/** One record: its key, its JSON value parsed, and the chat that wrote it. */
export interface HeldRecord {
  readonly key: string
  readonly value: unknown
  readonly revision: number
  /** The chat whose agent wrote it; absent when this page did. */
  readonly chat?: string
}

export interface Cursor {
  readonly revision: number
  readonly deletions: number
}

/** What `record.list` answers. */
export interface RecordPage {
  readonly records: readonly HeldRecord[]
  readonly cursor: Cursor
  readonly more: boolean
  readonly restarted: boolean
}

export type Records = ReadonlyMap<string, HeldRecord>

export interface Mirror {
  /** What is shown, or nothing until a whole copy has arrived. */
  readonly shown: Records | undefined
  /** A copy still arriving. */
  readonly arriving: Records | undefined
  /** Where the next page starts. */
  readonly cursor: Cursor | undefined
}

export const emptyMirror: Mirror = {
  shown: undefined,
  arriving: undefined,
  cursor: undefined,
}

/** `mirror` once `page`, asked for at its cursor, arrived. O(records held + page). */
export function received(mirror: Mirror, page: RecordPage): Mirror {
  const fresh = page.restarted || mirror.cursor === undefined
  const base = fresh ? undefined : (mirror.arriving ?? mirror.shown)
  if (!fresh && !page.more && mirror.arriving === undefined && page.records.length === 0)
    return { ...mirror, cursor: page.cursor }
  const next = new Map(base)
  for (const record of page.records) {
    const held = next.get(record.key)
    if (held === undefined || held.revision <= record.revision)
      next.set(record.key, record)
  }
  return page.more
    ? { shown: mirror.shown, arriving: next, cursor: page.cursor }
    : { shown: next, arriving: undefined, cursor: page.cursor }
}

/**
 * `mirror` with a record this page wrote, once Nessa said its revision. When
 * the pages have already gone past that revision they hold the record, a later
 * one, or its deletion, and stay as they are. O(records held).
 */
export function written(mirror: Mirror, record: HeldRecord): Mirror {
  if (mirror.cursor !== undefined && mirror.cursor.revision >= record.revision)
    return mirror
  const add = (records: Records | undefined) =>
    records === undefined ? undefined : new Map(records).set(record.key, record)
  return { ...mirror, shown: add(mirror.shown), arriving: add(mirror.arriving) }
}

function isObject(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

/** `answer` as a page, or nothing when it is not one. */
export function recordPage(answer: unknown): RecordPage | undefined {
  if (!isObject(answer) || !Array.isArray(answer.records) || !isObject(answer.cursor))
    return undefined
  const { revision, deletions } = answer.cursor
  if (typeof revision !== "number" || typeof deletions !== "number") return undefined
  const records: HeldRecord[] = []
  for (const each of answer.records as readonly unknown[]) {
    if (
      !isObject(each) ||
      typeof each.key !== "string" ||
      typeof each.json !== "string" ||
      typeof each.revision !== "number"
    )
      return undefined
    let value: unknown
    try {
      value = JSON.parse(each.json)
    } catch {
      return undefined
    }
    records.push({
      key: each.key,
      value,
      revision: each.revision,
      ...(typeof each.conversationId === "string" ? { chat: each.conversationId } : {}),
    })
  }
  return {
    records,
    cursor: { revision, deletions },
    more: answer.more === true,
    restarted: answer.restarted === true,
  }
}
