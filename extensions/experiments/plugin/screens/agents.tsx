/** Who works on an experiment, together and one by one. */
import { useState, type ReactNode } from "react"

import {
  better,
  dollars,
  duration,
  signed,
  written,
  type Experiment,
  type Member,
  type Run,
} from "../view.ts"
import { useWidth } from "./charts.tsx"
import { Choose } from "./menu.tsx"
import { Learned } from "./learned.tsx"
import {
  Back,
  ChatIcon,
  Dot,
  Face,
  Icon,
  Pill,
  Progress,
  Say,
  Trouble,
  useAction,
  VerdictMark,
} from "./parts.tsx"
import type { Go } from "./place.ts"
import { whyOf } from "./runs.tsx"

export function Status({ member }: { readonly member: Member }) {
  return <span className={`st ${member.status.tone}`}>{member.status.word}</span>
}

/** What an agent's runs came to. */
function tally(experiment: Experiment, member: Member) {
  const runs = experiment.runs.filter((run) => run.agent?.id === member.id)
  const settled = runs.filter((run) => !run.open)
  const kept = settled.filter((run) => run.verdict === "kept")
  const paid = runs.flatMap((run) => (run.money === undefined ? [] : [run.money]))
  return {
    runs,
    settled,
    kept,
    gained: kept.reduce((sum, run) => sum + (run.change ?? 0), 0),
    minutes: runs.reduce((sum, run) => sum + run.minutes, 0),
    money: paid.length === 0 ? undefined : paid.reduce((sum, each) => sum + each, 0),
  }
}

export const many = (n: number) => n.toLocaleString("en-US")

/** Asks you first, then who is at work, then the rest. */
const tones = ["wait", "on", "plan", "rest"]
export const groupAt = (member: Member) => tones.indexOf(member.status.tone)
/** At work now: everyone who is not resting or waiting for their turn. */
export const active = (member: Member) => member.status.tone !== "rest"
/** Words that only repeat the state beside them. */
const empty = new Set(["Has not started yet", "Decides what to try and what to keep"])
export const doing = (member: Member) =>
  empty.has(member.status.line) ? "" : member.status.line

function Tried({
  experiment,
  run,
  go,
}: {
  readonly experiment: Experiment
  readonly run: Run
  readonly go: Go
}) {
  const { metric } = experiment
  return (
    <li>
      <button type="button" onClick={() => go({ at: "run", run: run.n })}>
        <span className="t">{run.title}</span>
        <span className="res">
          <VerdictMark verdict={run.verdict} />
          <b className="num">
            {run.score === undefined || metric === undefined
              ? ""
              : written(metric, run.score)}
          </b>
        </span>
        {run.open || run.why === "" ? null : <span className="sub">{whyOf(run)}</span>}
        <Progress run={run} />
      </button>
    </li>
  )
}

interface Row {
  readonly member: Member
  readonly kept: number
  readonly settled: number
  readonly gained: number
  readonly minutes: number
  readonly money: number | undefined
}
type SortId = "name" | "state" | "area" | "gained" | "kept" | "spent"
interface Table {
  readonly all: boolean
  readonly area: string
  readonly find: string
  readonly sort: SortId
  readonly up: boolean
  readonly page: number
}
const fresh: Table = { all: false, area: "", find: "", sort: "state", up: true, page: 0 }
/** What each list was left at, and the order it was in, for coming back and for the next agent. */
const tables = new Map<string, Table>()
/** Opens the list of agents with those at rest in it. */
export function showAll(experiment: string) {
  tables.set(experiment, { ...fresh, all: true })
}
const orders = new Map<string, readonly string[]>()
const perPage = 50

/** What each agent's runs came to, in one pass. O(agents + runs). */
function rowsOf(experiment: Experiment): readonly Row[] {
  const sums = new Map<
    string,
    {
      kept: number
      settled: number
      gained: number
      minutes: number
      money: number | undefined
    }
  >()
  for (const run of experiment.runs) {
    if (run.agent === undefined) continue
    const sum = sums.get(run.agent.id) ?? {
      kept: 0,
      settled: 0,
      gained: 0,
      minutes: 0,
      money: undefined,
    }
    if (!run.open) sum.settled += 1
    if (run.verdict === "kept") {
      sum.kept += 1
      sum.gained += run.change ?? 0
    }
    sum.minutes += run.minutes
    if (run.money !== undefined) sum.money = (sum.money ?? 0) + run.money
    sums.set(run.agent.id, sum)
  }
  return experiment.members.map((member) => ({
    member,
    ...(sums.get(member.id) ?? {
      kept: 0,
      settled: 0,
      gained: 0,
      minutes: 0,
      money: undefined,
    }),
  }))
}

export function AgentsTab({
  experiment,
  go,
}: {
  experiment: Experiment
  now: number
  go: Go
}) {
  const { metric, up, approaches, entry } = experiment
  const [table, setTable] = useState<Table>(() => tables.get(entry.id) ?? fresh)
  const set = (over: Partial<Table>) => {
    const next = { ...table, page: 0, ...over }
    tables.set(entry.id, next)
    setTable(next)
  }
  const [ref, width] = useWidth()
  const all = rowsOf(experiment)
  const words = table.find.trim().toLowerCase()
  const open = all.filter(
    ({ member }) =>
      (table.area === "" || member.approach?.id === table.area) &&
      (words === "" || `${member.name} ${doing(member)}`.toLowerCase().includes(words)),
  )
  const busy = open.filter(({ member }) => active(member)).length
  // Whoever looks for one by name finds it at rest too; with nobody at work there is only everyone.
  const everyone = table.all || words !== "" || !all.some(({ member }) => active(member))
  const by: Record<SortId, (row: Row) => string | number> = {
    name: ({ member }) => member.name.toLowerCase(),
    state: ({ member }) => groupAt(member),
    area: ({ member }) => member.approach?.name ?? "~",
    gained: ({ gained }) => (up ? gained : -gained),
    kept: ({ kept }) => kept,
    spent: ({ money, minutes }) => money ?? minutes,
  }
  const sorted = open
    .filter(({ member }) => everyone || active(member))
    .sort((one, other) => {
      const lead =
        table.sort === "state" ? Number(other.member.leads) - Number(one.member.leads) : 0
      const [a, b] = [by[table.sort](one), by[table.sort](other)]
      const way =
        typeof a === "string"
          ? a.localeCompare(b as string, "en", { numeric: true })
          : a - (b as number)
      return lead || (table.up ? way : -way)
    })
  orders.set(
    entry.id,
    sorted.map(({ member }) => member.id),
  )
  const pages = Math.max(1, Math.ceil(sorted.length / perPage))
  const page = Math.min(table.page, pages - 1)
  const rows = sorted.slice(page * perPage, (page + 1) * perPage)
  const paid = all.some(({ money }) => money !== undefined)
  const ran = all.some(({ settled }) => settled > 0)
  const wide = width === 0 || width >= 640
  const columns: {
    id: SortId | "doing"
    name: string
    width?: number
    right?: true
    cell: (row: Row) => ReactNode
  }[] = [
    {
      id: "name",
      name: "Agent",
      width: wide ? 140 : 120,
      cell: ({ member }) => (
        <button
          type="button"
          className="by"
          onClick={() => go({ at: "agent", agent: member.id })}
        >
          <Face
            name={member.name}
            leads={member.leads}
            size={20}
            busy={member.status.tone === "on"}
          />
          {member.name}
        </button>
      ),
    },
    {
      id: "state",
      name: "State",
      width: 120,
      cell: ({ member }) => <Status member={member} />,
    },
    ...(width !== 0 && width < 520
      ? []
      : [
          {
            id: "doing" as const,
            name: "Doing",
            cell: ({ member }: Row) => (
              <span className="clip" title={doing(member)}>
                {doing(member)}
              </span>
            ),
          },
        ]),
    ...((width === 0 || width >= 960) && approaches.length > 0
      ? [
          {
            id: "area" as const,
            name: "Approach",
            width: 160,
            cell: ({ member }: Row) =>
              member.approach === undefined ? (
                ""
              ) : (
                <span className="by">
                  <Dot hue={member.approach.hue} />
                  <span className="clip">{member.approach.name}</span>
                </span>
              ),
          },
        ]
      : []),
    ...(ran
      ? [
          {
            id: "gained" as const,
            name: "Gained",
            width: 96,
            right: true as const,
            cell: ({ kept, gained }: Row) =>
              kept === 0 || metric === undefined ? (
                ""
              ) : (
                <span className={better(up, gained, 0) ? "good" : ""}>
                  {signed(metric, gained)}
                </span>
              ),
          },
        ]
      : []),
    ...(ran && wide
      ? [
          {
            id: "kept" as const,
            name: "Kept",
            width: 78,
            right: true as const,
            cell: ({ kept, settled }: Row) =>
              settled === 0 ? (
                ""
              ) : (
                <span>
                  {kept} <span className="sub">of {settled}</span>
                </span>
              ),
          },
          {
            id: "spent" as const,
            name: paid ? "Spent" : "Time",
            width: 86,
            right: true as const,
            cell: ({ money, minutes }: Row) =>
              money !== undefined ? (
                `$${money.toFixed(2)}`
              ) : minutes > 0 && !paid ? (
                <span className="sub">{duration(minutes)}</span>
              ) : (
                ""
              ),
          },
        ]
      : []),
  ]
  return (
    <div ref={ref} className="runs agents">
      {all.length > 6 ? (
        <div className="tools">
          <Pill
            small
            label="Show"
            value={everyone ? "all" : "now"}
            options={[
              { id: "now" as const, name: "Working now", count: busy },
              { id: "all" as const, name: "All", count: open.length },
            ]}
            onChange={(id) => set({ all: id === "all" })}
          />
          {approaches.length === 0 ? null : (
            <Choose
              label="Approach"
              value={table.area}
              options={[
                { id: "", name: "Every approach" },
                ...approaches.map((each) => ({ id: each.id, name: each.name })),
              ]}
              onChange={(area) => set({ area })}
            />
          )}
          <label className="find">
            <Icon name="find" />
            <input
              aria-label="Find an agent"
              placeholder="Find an agent"
              value={table.find}
              onChange={(event) => set({ find: event.target.value })}
            />
          </label>
        </div>
      ) : null}
      <div className="sheet-table">
        <table>
          <colgroup>
            {columns.map((each) => (
              <col key={each.id} style={{ width: each.width }} />
            ))}
          </colgroup>
          <thead>
            <tr>
              {columns.map((each) => {
                const on = table.sort === each.id
                return (
                  <th
                    key={each.id}
                    className={each.right ? "r" : ""}
                    aria-sort={on ? (table.up ? "ascending" : "descending") : "none"}
                  >
                    {each.id === "doing" ? (
                      <span className="th1">{each.name}</span>
                    ) : (
                      <button
                        type="button"
                        data-on={on ? "" : undefined}
                        data-up={on && table.up ? "" : undefined}
                        onClick={() =>
                          set({
                            sort: each.id as SortId,
                            up: on ? !table.up : !each.right,
                          })
                        }
                      >
                        <span className="clip">{each.name}</span>
                        <Icon name="down" />
                      </button>
                    )}
                  </th>
                )
              })}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr
                key={row.member.id}
                onClick={(event) => {
                  if ((event.target as Element).closest("button") === null)
                    go({ at: "agent", agent: row.member.id })
                }}
              >
                {columns.map((each) => (
                  <td key={each.id} className={each.right ? "r num" : ""}>
                    {each.cell(row)}
                  </td>
                ))}
              </tr>
            ))}
            {rows.length > 0 ? null : (
              <tr className="details">
                <td colSpan={columns.length}>
                  <p className="none">
                    No agent matches.{" "}
                    <button
                      type="button"
                      className="link"
                      onClick={() => set({ ...fresh, all: true })}
                    >
                      Show all
                    </button>
                  </p>
                </td>
              </tr>
            )}
          </tbody>
        </table>
        {everyone || open.length === busy ? null : (
          <button type="button" className="all-of" onClick={() => set({ all: true })}>
            Show all {many(open.length)}
            <span className="sub">{many(open.length - busy)} not working now</span>
          </button>
        )}
        {pages < 2 ? null : (
          <div className="pages">
            <span className="sub num">
              {page * perPage + 1} to {Math.min(sorted.length, (page + 1) * perPage)} of{" "}
              {many(sorted.length)}
            </span>
            <button
              type="button"
              className="quiet"
              aria-label="Earlier page"
              disabled={page === 0}
              onClick={() => {
                set({ page: page - 1 })
                ref.current?.scrollIntoView({ block: "start" })
              }}
            >
              <Icon name="back" />
            </button>
            <button
              type="button"
              className="quiet"
              aria-label="Next page"
              disabled={page === pages - 1}
              onClick={() => {
                set({ page: page + 1 })
                ref.current?.scrollIntoView({ block: "start" })
              }}
            >
              <Icon name="next" />
            </button>
          </div>
        )}
      </div>
    </div>
  )
}

/** One agent: who it is, what it does now, and what it tried. */
export function AgentScreen({
  experiment,
  member,
  go,
  onBack,
  onTell,
  onOpenChat,
}: {
  experiment: Experiment
  member: Member
  go: Go
  onBack: () => void
  onTell: (chat: string, text: string) => Promise<void>
  onOpenChat: (chat: string) => Promise<void>
}) {
  const { metric, up, members, entry, state } = experiment
  const { kept, settled, gained, minutes, money, runs } = tally(experiment, member)
  const [all, setAll] = useState(false)
  const { chat } = member
  const open = useAction(async () => {
    if (chat !== undefined) await onOpenChat(chat)
  })
  const live = runs.filter((run) => run.verdict === "running")
  const past = runs.filter((run) => run.verdict !== "running").reverse()
  const shown = past.slice(0, all ? 100 : 12)
  const left = orders.get(entry.id)
  const order = left?.includes(member.id) ? left : members.map((each) => each.id)
  const at = order.indexOf(member.id)
  const step = (to: number, label: string, icon: "back" | "next") => {
    const id = order[to]
    return (
      <button
        type="button"
        className="ic"
        aria-label={label}
        disabled={id === undefined}
        onClick={() => (id === undefined ? undefined : go({ at: "agent", agent: id }))}
      >
        <Icon name={icon} />
      </button>
    )
  }
  const line = doing(member)
  return (
    <section className="view slim agent1" aria-label={member.name}>
      <div className="crumb">
        <Back to={entry.about.title} onBack={onBack} />
        {order.length < 2 ? null : (
          <span className="acts">
            {step(at - 1, "Previous agent", "back")}
            <span className="sub num">
              {many(at + 1)} of {many(order.length)}
            </span>
            {step(at + 1, "Next agent", "next")}
          </span>
        )}
      </div>
      <header className="me">
        <Face
          name={member.name}
          leads={member.leads}
          size={36}
          busy={member.status.tone === "on"}
        />
        <div>
          <h1>
            {member.name}
            <Status member={member} />
          </h1>
          {empty.has(member.brief) ? null : (
            <p className="sub">
              {member.approach === undefined ? null : <Dot hue={member.approach.hue} />}
              {member.brief}
            </p>
          )}
        </div>
        {chat === undefined ? null : (
          <button type="button" className="quiet" onClick={() => void open.run()}>
            <ChatIcon />
            Chat
          </button>
        )}
      </header>
      <Trouble of={open.trouble} />
      {settled.length === 0 ? null : (
        <dl className="facts">
          {kept.length === 0 || metric === undefined ? null : (
            <div>
              <dt>Gained</dt>
              <dd className={better(up, gained, 0) ? "good" : ""}>
                {signed(metric, gained)}
              </dd>
            </div>
          )}
          <div>
            <dt>Kept</dt>
            <dd>
              {kept.length} of {settled.length}
            </dd>
          </div>
          <div>
            <dt>{money === undefined ? "Time" : "Spent"}</dt>
            <dd>{money === undefined ? duration(minutes) : dollars(money)}</dd>
          </div>
        </dl>
      )}
      {live.length > 0 ? (
        <>
          <h2 className="part1">Now</h2>
          <ul className="tried">
            {live.map((run) => (
              <Tried key={run.n} experiment={experiment} run={run} go={go} />
            ))}
          </ul>
        </>
      ) : state === "done" || line === "" || line === member.brief ? null : (
        <>
          <h2 className="part1">Now</h2>
          <p>{line}</p>
        </>
      )}
      {past.length === 0 ? null : (
        <>
          <h2 className="part1">Tried</h2>
          <ul className="tried">
            {shown.map((run) => (
              <Tried key={run.n} experiment={experiment} run={run} go={go} />
            ))}
          </ul>
          {past.length > shown.length ? (
            <button type="button" className="quiet start" onClick={() => setAll(true)}>
              Show {Math.min(100, past.length) - shown.length} more
            </button>
          ) : null}
        </>
      )}
      {member.leads && entry.notes.length > 0 ? (
        <div className="learned">
          <Learned experiment={experiment} go={go} />
        </div>
      ) : null}
      {state === "done" || state === "paused" || chat === undefined ? null : (
        <div className="tell">
          <Say
            label={`Tell ${member.leads ? "the lead" : member.name} something`}
            sent="Sent"
            onSay={(text) => onTell(chat, text)}
          />
        </div>
      )}
    </section>
  )
}
