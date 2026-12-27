/**
 * The charts, each a function of an experiment drawn at its own width. Every
 * mark can be read with the pointer or the arrow keys, and opens its run.
 */
import {
  useContext,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
} from "react"

import {
  breaks,
  measured,
  sized,
  written,
  type Experiment,
  type Guard,
  type Run,
} from "../view.ts"
import { verdictWords } from "./parts.tsx"
import { Tall } from "./tall.ts"

export function useWidth(): readonly [React.RefObject<HTMLDivElement | null>, number] {
  const ref = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0)
  useLayoutEffect(() => {
    const box = ref.current
    if (box === null) return undefined
    setWidth(box.clientWidth)
    if (typeof ResizeObserver === "undefined") return undefined
    const sizes = new ResizeObserver(() => setWidth(box.clientWidth))
    sizes.observe(box)
    return () => sizes.disconnect()
  }, [])
  return [ref, width]
}

/** Round values between `low` and `high`, about `count` of them. */
export function ticks(low: number, high: number, count: number): readonly number[] {
  const raw = (high - low) / count
  if (!(raw > 0)) return [low]
  const power = 10 ** Math.floor(Math.log10(raw))
  const step = [1, 2, 2.5, 5, 10].map((each) => each * power).find((each) => each >= raw)
  if (step === undefined) return [low]
  const found: number[] = []
  for (let at = Math.ceil(low / step) * step; at <= high; at += step)
    found.push(Number(at.toFixed(8)))
  return found
}

const compact = (value: number) =>
  Math.abs(value) >= 10_000
    ? value.toLocaleString("en-US", { notation: "compact", maximumFractionDigits: 1 })
    : value.toLocaleString("en-US", { maximumFractionDigits: 4 })

interface Margin {
  readonly left: number
  readonly right: number
  readonly top: number
  readonly bottom: number
}

/** A chart one can point at: the nearest mark, what it says, and what it opens. */
function Plot<Item>({
  label,
  width,
  height,
  items,
  place,
  say,
  onOpen,
  across = false,
  children,
}: {
  readonly label: string
  readonly width: number
  readonly height: number
  readonly items: readonly Item[]
  readonly place: (item: Item) => readonly [number, number]
  readonly say: (item: Item) => ReactNode
  readonly onOpen?: (item: Item) => void
  /** Whether only the distance sideways counts. */
  readonly across?: boolean
  readonly children: ReactNode
}) {
  const [at, setAt] = useState<number | undefined>()
  const item = at === undefined ? undefined : items[at]
  const nearest = (event: MouseEvent<SVGSVGElement>) => {
    const box = event.currentTarget.getBoundingClientRect()
    const x = event.clientX - box.left
    const y = event.clientY - box.top
    let found: number | undefined
    let least = Infinity
    items.forEach((each, index) => {
      const [left, top] = place(each)
      const away = across ? Math.abs(left - x) : Math.hypot(left - x, top - y)
      if (away < least) {
        least = away
        found = index
      }
    })
    return found
  }
  const onKeyDown = (event: KeyboardEvent) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key]
    if (step !== undefined && items.length > 0) {
      event.preventDefault()
      setAt((now) =>
        now === undefined
          ? items.length - 1
          : Math.max(0, Math.min(items.length - 1, now + step)),
      )
    } else if (event.key === "Enter" && item !== undefined) onOpen?.(item)
    else if (event.key === "Escape") setAt(undefined)
  }
  const spot = item === undefined ? undefined : place(item)
  return (
    <div className="plot">
      <svg
        className="chart"
        viewBox={`0 0 ${width} ${height}`}
        style={{ height, cursor: onOpen === undefined ? undefined : "pointer" }}
        role="img"
        aria-label={`${label}. Use the arrow keys to read each point.`}
        tabIndex={0}
        onPointerMove={(event) => setAt(nearest(event))}
        onPointerLeave={() => setAt(undefined)}
        onFocus={() => {
          if (items.length > 0) setAt((now) => now ?? items.length - 1)
        }}
        onBlur={() => setAt(undefined)}
        onKeyDown={onKeyDown}
        onClick={(event) => {
          // A tap also moves the focus here, which points at the newest one first.
          const found = items[nearest(event) ?? -1]
          if (found !== undefined) onOpen?.(found)
        }}
      >
        {children}
        {spot === undefined ? null : (
          <>
            {across ? (
              <path
                stroke="var(--ink3)"
                opacity=".35"
                d={`M${spot[0]} 14V${height - 30}`}
              />
            ) : null}
            <circle cx={spot[0]} cy={spot[1]} r="11" fill="var(--fg)" opacity="0.16" />
          </>
        )}
      </svg>
      {item === undefined || spot === undefined ? null : (
        <div
          className="tip"
          role="status"
          style={{
            left: Math.max(0, Math.min(width - 230, spot[0] + 14)),
            ...(spot[1] < 90 ? { top: spot[1] + 18 } : { bottom: height - spot[1] + 14 }),
          }}
        >
          {say(item)}
        </div>
      )}
    </div>
  )
}

/** A run in a few words, for a chart's tip. */
function About({
  experiment,
  run,
}: {
  readonly experiment: Experiment
  readonly run: Run
}) {
  const { metric } = experiment
  return (
    <>
      <b>{run.title}</b>
      {run.score !== undefined && metric !== undefined ? (
        <span className="num">{written(metric, run.score)} · </span>
      ) : null}
      {run.verdict === "running" ? "Being measured now" : verdictWords[run.verdict][0]}
    </>
  )
}

function Mark({
  run,
  x,
  y,
  small,
}: {
  readonly run: Run
  readonly x: number
  readonly y: number
  readonly small: boolean
}) {
  switch (run.verdict) {
    case "running":
      return (
        <circle
          className="pulse"
          cx={x}
          cy={y}
          r="5"
          fill="var(--soft)"
          stroke="var(--fg)"
          strokeWidth="2"
        />
      )
    case "stopped":
      return (
        <circle
          cx={x}
          cy={y}
          r="3.5"
          fill="var(--soft)"
          stroke="var(--ink3)"
          strokeWidth="1.5"
        />
      )
    case "kept":
      return (
        <circle
          cx={x}
          cy={y}
          r={small ? 4 : 5.5}
          fill="var(--good)"
          stroke="var(--soft)"
          strokeWidth="2"
        />
      )
    case "limit":
      return small ? (
        <circle cx={x} cy={y} r="2" fill="var(--warn)" opacity=".7" />
      ) : (
        <circle
          cx={x}
          cy={y}
          r="4.5"
          fill="var(--soft)"
          stroke="var(--warn)"
          strokeWidth="2"
        />
      )
    default:
      return (
        <circle
          cx={x}
          cy={y}
          r={small ? 2 : 4}
          fill="var(--fg)"
          opacity={small ? 0.22 : 0.34}
        />
      )
  }
}

/** Levels across a chart, with the goal among them. */
function Levels({
  experiment,
  low,
  high,
  width,
  margin,
  y,
}: {
  readonly experiment: Experiment
  readonly low: number
  readonly high: number
  readonly width: number
  readonly margin: Margin
  readonly y: (value: number) => number
}) {
  const { target, metric, up } = experiment
  const narrow = width < 520
  return (
    <>
      {ticks(low, high, 4)
        .filter((each) => target === undefined || Math.abs(y(each) - y(target)) > 14)
        .map((each) => (
          <g key={each}>
            <path
              d={`M${margin.left} ${y(each)}H${width - margin.right}`}
              stroke="var(--line)"
            />
            <text x={margin.left - 10} y={y(each) + 4} textAnchor="end">
              {compact(each)}
            </text>
          </g>
        ))}
      {target === undefined || metric === undefined ? null : (
        <>
          <path
            d={`M${margin.left} ${y(target)}H${width - margin.right}`}
            stroke="var(--good)"
            strokeDasharray="2 5"
            strokeLinecap="round"
            strokeWidth="1.5"
          />
          <text
            className="halo"
            x={narrow ? width - margin.right - 2 : margin.left + 2}
            textAnchor={narrow ? "end" : "start"}
            y={y(target) + (up ? -7 : 17)}
            style={{ fill: "var(--good)" }}
          >
            Goal {written(metric, target)}
          </text>
        </>
      )}
    </>
  )
}

/** The best score after each run, from the start on. */
function bestAfter(experiment: Experiment): readonly (readonly [number, number])[] {
  const { start, runs } = experiment
  if (start === undefined) return []
  let best = start
  const points: [number, number][] = [[0, best]]
  for (const run of runs) {
    if (run.score === undefined) continue
    if (run.verdict === "kept") best = run.score
    points.push([run.n, best])
  }
  return points
}

/** Every run, and the best so far. */
function Climb({ experiment, width, onOpen }: ChartProps) {
  const { runs, noise, metric, start, score, target, live } = experiment
  const height = useContext(Tall) ?? (width < 520 ? 230 : 290)
  const margin = { left: 46, right: width < 520 ? 14 : 70, top: 18, bottom: 30 }
  const last = Math.max(1, ...runs.map((run) => run.n))
  const small = runs.length > 60
  if (start === undefined || score === undefined || metric === undefined) return null
  const values = [
    start + noise,
    start - noise,
    ...(target === undefined ? [] : [target]),
    ...runs.flatMap((run) => (run.score === undefined ? [] : [run.score])),
  ]
  const room = (Math.max(...values) - Math.min(...values)) * 0.07 || 1
  const low = Math.min(...values) - room
  const high = Math.max(...values) + room
  const y = (value: number) =>
    margin.top +
    (1 - (value - low) / (high - low)) * (height - margin.top - margin.bottom)
  const x = (n: number) => margin.left + (n / last) * (width - margin.left - margin.right)
  const points = bestAfter(experiment)
  const floor = height - margin.bottom
  let line = ""
  let above = ""
  let below = ""
  points.forEach(([n, value], index) => {
    line += index === 0 ? `M${x(n)} ${y(value)}` : `H${x(n)}V${y(value)}`
    const next = x(points[index + 1]?.[0] ?? n)
    above += `${index === 0 ? "M" : "L"}${x(n)} ${y(value + noise)}L${next} ${y(value + noise)}`
    below = `L${next} ${y(value - noise)}L${x(n)} ${y(value - noise)}${below}`
  })
  const place = (run: Run) => [x(run.n), y(run.score ?? score)] as const
  const steps = [
    ...new Set([
      1,
      ...ticks(0, last, Math.min(6, width / 90)).filter(
        (n) => Number.isInteger(n) && n > last * 0.06,
      ),
    ]),
  ]
  const from = Math.max(0, ...runs.filter((run) => !run.open).map((run) => run.n))
  return (
    <Plot
      label={`${metric.name} went from ${written(metric, start)} to ${written(metric, score)} over ${runs.length} runs`}
      width={width}
      height={height}
      items={runs}
      place={place}
      say={(run) => <About experiment={experiment} run={run} />}
      onOpen={onOpen}
      across
    >
      <Levels {...{ experiment, low, high, width, margin, y }} />
      <path d={`${line}V${floor}H${x(0)}Z`} fill="var(--fg)" opacity=".05" />
      <path d={`${above}${below}Z`} fill="var(--fg)" opacity=".06" />
      <path
        d={line}
        fill="none"
        stroke="var(--fg)"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      {live.length === 0 ? null : (
        <path
          d={`M${x(from)} ${y(score)}H${x(last)}`}
          stroke="var(--ink3)"
          strokeWidth="1.5"
          strokeDasharray="1 5"
          strokeLinecap="round"
        />
      )}
      {steps.map((n) => (
        <text key={n} x={x(n)} y={height - 8} textAnchor="middle">
          {n === 1 ? "Run 1" : n}
        </text>
      ))}
      {[...runs]
        .sort(
          (one, other) =>
            Number(one.verdict === "kept") - Number(other.verdict === "kept"),
        )
        .map((run) => {
          const [left, top] = place(run)
          return <Mark key={run.n} run={run} x={left} y={top} small={small} />
        })}
      {margin.right > 40 ? (
        <text className="lab" x={x(last) + 12} y={y(score) + 5}>
          {Math.abs(score) >= 10_000 ? compact(score) : written(metric, score)}
        </text>
      ) : null}
    </Plot>
  )
}

/** The score against what must not get worse: over the line does not count. */
function Trade({ experiment, width, onOpen }: ChartProps) {
  const { settled, metric, start, target } = experiment
  const guard = experiment.guards[0]
  const list = settled.filter(
    (run) => guard !== undefined && measured(run, guard) !== undefined,
  )
  if (guard === undefined || metric === undefined || start === undefined) return null
  const of = (run: Run) => measured(run, guard) ?? 0
  const height = useContext(Tall) ?? (width < 520 ? 250 : 310)
  const margin = { left: 46, right: 20, top: 18, bottom: 42 }
  const down = [
    start,
    ...list.map((run) => run.score ?? start),
    ...(target === undefined ? [] : [target]),
  ]
  const side = [
    ...list.map(of),
    ...(guard.start === undefined ? [] : [guard.start]),
    ...(guard.bound === undefined ? [] : [guard.bound]),
  ]
  const tall = (Math.max(...down) - Math.min(...down)) * 0.1 || 1
  const wide = (Math.max(...side) - Math.min(...side)) * 0.07 || 1
  const low = Math.min(...down) - tall
  const high = Math.max(...down) + tall
  const near = Math.min(...side) - wide
  const far = Math.max(...side) + wide
  const y = (value: number) =>
    margin.top +
    (1 - (value - low) / (high - low)) * (height - margin.top - margin.bottom)
  const x = (value: number) =>
    margin.left + ((value - near) / (far - near)) * (width - margin.left - margin.right)
  const { bound } = guard
  const edge = bound === undefined ? undefined : x(bound)
  const flip = edge !== undefined && (guard.atMost ? edge > width - 120 : edge > 140)
  return (
    <Plot
      label={`${metric.name} against ${guard.name}`}
      width={width}
      height={height}
      items={list}
      place={(run) => [x(of(run)), y(run.score ?? start)]}
      say={(run) => (
        <>
          <About experiment={experiment} run={run} />
          <div className="num">
            {guard.name}: {guard.format(of(run))}
          </div>
        </>
      )}
      onOpen={onOpen}
    >
      <Levels {...{ experiment, low, high, width, margin, y }} />
      {edge === undefined || bound === undefined ? null : (
        <>
          <rect
            x={guard.atMost ? edge : margin.left}
            y={margin.top}
            width={Math.max(
              0,
              guard.atMost ? width - margin.right - edge : edge - margin.left,
            )}
            height={height - margin.top - margin.bottom}
            fill="var(--warn)"
            opacity=".07"
          />
          <path
            d={`M${edge} ${margin.top}V${height - margin.bottom}`}
            stroke="var(--warn)"
            strokeDasharray="2 5"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
          <text
            className="halo"
            x={edge + (flip ? -6 : 6)}
            y={height - margin.bottom - 8}
            textAnchor={flip ? "end" : "start"}
            style={{ fill: "var(--warn)" }}
          >
            {guard.atMost ? "At most" : "At least"} {guard.format(bound)}
          </text>
        </>
      )}
      {ticks(near, far, Math.min(6, width / 110)).map((each) => (
        <text key={each} x={x(each)} y={height - 22} textAnchor="middle">
          {guard.format(each)}
        </text>
      ))}
      <text
        x={(margin.left + width - margin.right) / 2}
        y={height - 4}
        textAnchor="middle"
      >
        {guard.name}
      </text>
      {list.map((run) => (
        <Mark
          key={run.n}
          run={run}
          x={x(of(run))}
          y={y(run.score ?? start)}
          small={list.length > 60}
        />
      ))}
    </Plot>
  )
}

/** Best first, with how far luck alone moves each. */
function Rank({ experiment, width, onOpen }: ChartProps) {
  const tall = useContext(Tall)
  const { settled, metric, up, noise, best } = experiment
  if (metric === undefined) return null
  const list = [...settled]
    .sort((one, other) => (up ? -1 : 1) * ((one.score ?? 0) - (other.score ?? 0)))
    .slice(
      0,
      tall === undefined ? 12 : Math.max(5, Math.min(30, Math.floor((tall - 30) / 34))),
    )
  const narrow = width < (tall === undefined ? 560 : 430)
  const row = narrow ? 46 : 34
  const left = narrow ? 10 : Math.min(250, width * (tall === undefined ? 0.32 : 0.42))
  const right = narrow ? 70 : 90
  const height = list.length * row + 30
  const reach = (run: Run) => Math.max(noise, run.interval ?? 0)
  const values = list.flatMap((run) => [
    (run.score ?? 0) - reach(run),
    (run.score ?? 0) + reach(run),
  ])
  const room = (Math.max(...values) - Math.min(...values)) * 0.05 || 1
  const low = Math.min(...values) - room
  const high = Math.max(...values) + room
  const x = (value: number) =>
    left + ((value - low) / (high - low)) * (width - left - right)
  const y = (run: Run) => (list.indexOf(run) + 0.5) * row + (narrow ? 8 : 0)
  return (
    <Plot
      label={`The ${list.length} best runs, best first`}
      width={width}
      height={height}
      items={list}
      place={(run) => [x(run.score ?? 0), y(run)]}
      say={(run) => <About experiment={experiment} run={run} />}
      onOpen={onOpen}
    >
      {ticks(low, high, narrow ? 3 : 5).map((each) => (
        <g key={each}>
          <path d={`M${x(each)} 0V${height - 26}`} stroke="var(--line)" />
          <text x={x(each)} y={height - 8} textAnchor="middle">
            {compact(each)}
          </text>
        </g>
      ))}
      {list.map((run) => {
        const ink =
          run === best
            ? "var(--good)"
            : run.verdict === "limit"
              ? "var(--warn)"
              : "var(--ink3)"
        const most = narrow ? 44 : Math.floor(left / 7.4)
        return (
          <g key={run.n}>
            <text
              x="0"
              y={narrow ? y(run) - 14 : y(run) + 4.5}
              style={{ fill: "var(--fg)", fontWeight: run === best ? 600 : 400 }}
            >
              {run.title.length > most
                ? `${run.title.slice(0, most - 1).trim()}…`
                : run.title}
            </text>
            <path
              d={`M${x((run.score ?? 0) - reach(run))} ${y(run)}H${x((run.score ?? 0) + reach(run))}`}
              stroke={ink}
              strokeWidth="4"
              strokeLinecap="round"
              opacity=".35"
            />
            <circle cx={x(run.score ?? 0)} cy={y(run)} r="5" fill={ink} />
            <text
              x={width}
              y={y(run) + 4.5}
              textAnchor="end"
              style={{ fill: "var(--fg)" }}
            >
              {written(metric, run.score ?? 0)}
            </text>
          </g>
        )
      })}
    </Plot>
  )
}

/** The two settings that differ between runs, with their values in order. */
export function settingsGrid(
  experiment: Experiment,
):
  | readonly [readonly [string, readonly string[]], readonly [string, readonly string[]]]
  | undefined {
  const found = new Map<string, Set<string>>()
  for (const run of experiment.settled)
    for (const [name, value] of Object.entries(run.written.settings ?? {})) {
      const held = found.get(name)
      if (held === undefined) found.set(name, new Set([String(value)]))
      else held.add(String(value))
    }
  const varied = [...found]
    .filter(([, values]) => values.size > 1)
    .map(
      ([name, values]) =>
        [
          name,
          [...values].sort((one, other) =>
            Number.isNaN(Number(one)) || Number.isNaN(Number(other))
              ? one.localeCompare(other)
              : Number(one) - Number(other),
          ),
        ] as const,
    )
  const [x, y] = varied
  return varied.length === 2 && x !== undefined && y !== undefined ? [x, y] : undefined
}

/** Two settings against each other: the stronger the colour, the better. */
function Heat({ experiment, width, onOpen }: ChartProps) {
  const grid = settingsGrid(experiment)
  const { metric, up, best } = experiment
  if (grid === undefined || metric === undefined) return null
  const [[across, columns], [down, lines]] = grid
  const narrow = width < 520
  const left = narrow ? 44 : 84
  const cell = narrow ? 44 : 56
  const height = lines.length * cell + 60
  const step = (width - left) / columns.length
  const at = (run: Run): readonly [number, number] => [
    left + (columns.indexOf(String(run.written.settings?.[across])) + 0.5) * step,
    8 + (lines.indexOf(String(run.written.settings?.[down])) + 0.5) * cell,
  ]
  // The same pair measured twice shows its better run.
  const shown = new Map<string, Run>()
  for (const run of experiment.settled) {
    if (run.score === undefined || run.written.settings === undefined) continue
    const key = at(run).join()
    const held = shown.get(key)
    if (
      held?.score === undefined ||
      (up ? run.score > held.score : run.score < held.score)
    )
      shown.set(key, run)
  }
  const list = [...shown.values()]
  const scores = list.map((run) => run.score ?? 0)
  const low = Math.min(...scores)
  const high = Math.max(...scores)
  const worth = (run: Run) => {
    const share = ((run.score ?? 0) - low) / (high - low || 1)
    return (up ? share : 1 - share) ** 1.6
  }
  return (
    <Plot
      label={`${metric.name} by ${across} and ${down}`}
      width={width}
      height={height}
      items={list}
      place={at}
      say={(run) => <About experiment={experiment} run={run} />}
      onOpen={onOpen}
    >
      {lines.map((value, index) => (
        <text key={value} x={left - 12} y={8 + (index + 0.5) * cell + 4} textAnchor="end">
          {value}
        </text>
      ))}
      {columns.map((value, index) => (
        <text
          key={value}
          x={left + (index + 0.5) * step}
          y={height - 30}
          textAnchor="middle"
        >
          {value}
        </text>
      ))}
      <text x={left + (width - left) / 2} y={height - 8} textAnchor="middle">
        {across}
        {narrow ? `, by ${down}` : ""}
      </text>
      {narrow ? null : (
        <text
          transform={`translate(12 ${8 + (lines.length * cell) / 2}) rotate(-90)`}
          textAnchor="middle"
        >
          {down}
        </text>
      )}
      {list.map((run) => {
        const [x, y] = at(run)
        const strong = worth(run)
        return (
          <g key={run.n}>
            <rect
              x={x - step / 2 + 1.5}
              y={y - cell / 2 + 1.5}
              width={Math.max(0, step - 3)}
              height={cell - 3}
              rx="8"
              fill={`color-mix(in oklab, var(--heat) ${Math.round(strong * 100)}%, var(--soft2))`}
              stroke={run === best ? "var(--fg)" : "none"}
              strokeWidth="2"
            />
            <text
              x={x}
              y={y + 4.5}
              textAnchor="middle"
              style={{ fill: strong > 0.5 ? "#fff" : "var(--fg)", fontWeight: 500 }}
            >
              {compact(run.score ?? 0)}
            </text>
            {run.verdict === "limit" ? (
              <circle
                cx={x + step / 2 - 12}
                cy={y - cell / 2 + 12}
                r="3.5"
                fill="none"
                stroke="var(--warn)"
                strokeWidth="2"
              />
            ) : null}
          </g>
        )
      })}
    </Plot>
  )
}

const inks = ["var(--c1)", "var(--c2)", "var(--c3)", "var(--c7)"]

/** What a run measured along the way, for one run or a few. */
export function Curves({
  experiment,
  runs,
  faint = [],
}: {
  readonly experiment: Experiment
  readonly runs: readonly Run[]
  readonly faint?: readonly Run[]
}) {
  const [ref, width] = useWidth()
  const names = experiment.entry.plan?.curve
  const drawn = runs.filter((run) => (run.written.curve?.length ?? 0) > 1)
  if (drawn.length === 0) return null
  const back = faint.filter((run) => (run.written.curve?.length ?? 0) > 1)
  const every = [...drawn, ...back].flatMap((run) => run.written.curve ?? [])
  const height = useContext(Tall) ?? (width < 520 ? 230 : 290)
  const margin = {
    left: 52,
    right: width < 520 || drawn.length < 2 ? 14 : 74,
    top: 16,
    bottom: 30,
  }
  const xs = every.map((point) => point[0])
  const ys = every.map((point) => point[1])
  const [near, far] = [Math.min(...xs), Math.max(...xs)]
  const room = (Math.max(...ys) - Math.min(...ys)) * 0.06 || 1
  const [low, high] = [Math.min(...ys) - room, Math.max(...ys) + room]
  const x = (value: number) =>
    margin.left +
    ((value - near) / (far - near || 1)) * (width - margin.left - margin.right)
  const y = (value: number) =>
    margin.top +
    (1 - (value - low) / (high - low)) * (height - margin.top - margin.bottom)
  const path = (run: Run) =>
    `M${(run.written.curve ?? []).map(([a, b]) => `${x(a).toFixed(1)} ${y(b).toFixed(1)}`).join("L")}`
  const ink = (index: number) =>
    drawn.length === 1 ? "var(--fg)" : (inks[index % inks.length] ?? "var(--fg)")
  const [first] = drawn
  const items = first?.written.curve ?? []
  const label =
    names === undefined ? "How it went along the way" : `${names.y} by ${names.x}`
  return (
    <div ref={ref}>
      {width === 0 ? null : (
        <Plot
          label={label}
          width={width}
          height={height}
          items={items}
          place={([a, b]) => [x(a), y(b)]}
          across
          say={([a]) => (
            <>
              <b>
                {names?.x} {compact(a)}
              </b>
              {drawn.map((run) => {
                const point = [...(run.written.curve ?? [])]
                  .reverse()
                  .find((each) => each[0] <= a)
                return point === undefined ? null : (
                  <div key={run.n} className="num">
                    Run {run.n}: {compact(point[1])}
                  </div>
                )
              })}
            </>
          )}
        >
          {ticks(low, high, 4).map((each) => (
            <g key={each}>
              <path
                d={`M${margin.left} ${y(each)}H${width - margin.right}`}
                stroke="var(--line)"
              />
              <text x={margin.left - 10} y={y(each) + 4} textAnchor="end">
                {compact(each)}
              </text>
            </g>
          ))}
          {ticks(near, far, Math.min(5, width / 100)).map((each) => (
            <text key={each} x={x(each)} y={height - 8} textAnchor="middle">
              {compact(each)}
            </text>
          ))}
          {back.map((run) => (
            <path
              key={run.n}
              d={path(run)}
              fill="none"
              stroke="var(--fg)"
              opacity=".13"
              strokeWidth="1.5"
            />
          ))}
          {drawn.map((run, index) => {
            const end = run.written.curve?.at(-1)
            return (
              <g key={run.n}>
                <path
                  d={path(run)}
                  fill="none"
                  stroke={ink(index)}
                  strokeWidth="2"
                  strokeLinejoin="round"
                />
                {end === undefined || margin.right < 40 ? null : (
                  <text className="lab" x={x(end[0]) + 9} y={y(end[1]) + 4}>
                    Run {run.n}
                  </text>
                )}
              </g>
            )
          })}
        </Plot>
      )}
      {names === undefined && drawn.length < 2 ? null : (
        <p className="key">
          {names === undefined ? null : <span>{label}</span>}
          {drawn.length < 2
            ? null
            : drawn.map((run, index) => (
                <span key={run.n}>
                  <i className="dot" style={{ background: ink(index) }} />
                  Run {run.n}: {run.title}
                </span>
              ))}
        </p>
      )}
    </div>
  )
}

export interface ChartProps {
  readonly experiment: Experiment
  readonly width: number
  readonly onOpen: (run: Run) => void
}
export type ChartId = "climb" | "trade" | "rank" | "heat"

/** The charts an experiment has something to draw in, the best one for it first. */
export function chartsFor(
  experiment: Experiment,
): readonly { readonly id: ChartId; readonly name: string }[] {
  const { settled } = experiment
  const [guard] = experiment.guards
  const all: { id: ChartId; name: string }[] = [{ id: "climb", name: "Run by run" }]
  if (settled.length > 2) all.push({ id: "rank", name: "Best first" })
  if (
    guard !== undefined &&
    settled.filter((run) => measured(run, guard) !== undefined).length > 1
  )
    all.push({ id: "trade", name: `Against ${guard.name.toLowerCase()}` })
  return settingsGrid(experiment) === undefined
    ? all
    : [{ id: "heat", name: "Settings" }, ...all]
}

const drawings = { climb: Climb, trade: Trade, rank: Rank, heat: Heat }

export function Chart({
  id,
  experiment,
  onOpen,
}: {
  readonly id: ChartId
  readonly experiment: Experiment
  readonly onOpen: (run: Run) => void
}) {
  const [ref, width] = useWidth()
  const Drawing = drawings[id]
  return (
    <div ref={ref}>
      {width === 0 ? null : (
        <Drawing experiment={experiment} width={width} onOpen={onOpen} />
      )}
    </div>
  )
}

const good = <i className="dot" style={{ background: "var(--good)" }} />
const others = <i className="dot" style={{ background: "var(--fg)", opacity: 0.34 }} />
const ringed = (
  <i
    className="dot"
    style={{ background: "none", boxShadow: "inset 0 0 0 2px var(--warn)" }}
  />
)

/** What a chart's marks mean. */
export function Key({
  id,
  experiment,
}: {
  readonly id: ChartId
  readonly experiment: Experiment
}) {
  const { metric, noise, settled } = experiment
  const over = settled.some((run) => run.verdict === "limit")
  return (
    <p className="key">
      {id === "heat" ? (
        <>
          <span>
            <i className="ramp" />
            Worse to better
          </span>
          <span>
            <i
              className="dot"
              style={{
                borderRadius: 3,
                background: "none",
                boxShadow: "inset 0 0 0 2px var(--fg)",
              }}
            />
            Best so far
          </span>
        </>
      ) : (
        <>
          <span>
            {good}
            {id === "rank" ? "The best so far" : "Kept"}
          </span>
          {id === "rank" ? null : <span>{others}Not kept</span>}
        </>
      )}
      {over ? <span>{ringed}Over the limit</span> : null}
      {(id === "climb" || id === "rank") && noise > 0 && metric !== undefined ? (
        <span>
          <i
            className="dot"
            style={{ width: 14, borderRadius: 3, background: "var(--soft3)" }}
          />
          Could be luck (±{sized(metric, noise)})
        </span>
      ) : null}
    </p>
  )
}

/** The best so far as one small line. */
export function Spark({
  experiment,
  width,
  height,
}: {
  readonly experiment: Experiment
  readonly width: number
  readonly height: number
}) {
  const points = bestAfter(experiment)
  if (points.length < 2) return null
  const values = points.map((point) => point[1])
  const low = Math.min(...values)
  const high = Math.max(...values)
  const last = points.at(-1)?.[0] ?? 1
  const x = (n: number) => (1 + (n / last) * (width - 6)).toFixed(1)
  const y = (value: number) =>
    (4 + (1 - (value - low) / (high - low || 1)) * (height - 8)).toFixed(1)
  return (
    <svg
      className="spark"
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <path
        d={points
          .map(([n, value], index) =>
            index === 0 ? `M${x(n)} ${y(value)}` : `H${x(n)}V${y(value)}`,
          )
          .join("")}
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        vectorEffect="non-scaling-stroke"
        strokeLinejoin="round"
      />
    </svg>
  )
}

/** One lane for each approach, with what was kept joined in order. */
export function LaneMap({
  experiment,
  onOpen,
}: {
  readonly experiment: Experiment
  readonly onOpen: (run: Run) => void
}) {
  const [ref, width] = useWidth()
  const { approaches, kept } = experiment
  const runs = experiment.runs.filter((run) => run.approach !== undefined)
  const narrow = width < 560
  const left = narrow ? 0 : 176
  const tall = useContext(Tall)
  const lane = tall !== undefined ? Math.min(110, tall / approaches.length) : 30
  const height = approaches.length * lane
  const last = Math.max(1, ...runs.map((run) => run.n))
  const x = (run: Run) =>
    left + 16 + ((run.n - 1) / Math.max(1, last - 1)) * (width - left - 40)
  const y = (run: Run) =>
    (approaches.findIndex((each) => each.id === run.approach?.id) + 0.5) * lane
  const small = runs.length > 60
  const joined = kept.filter((run) => run.approach !== undefined)
  const path = joined
    .map((run, index) => {
      const before = joined[index - 1]
      if (before === undefined) return `M${x(run)} ${y(run)}`
      const middle = (x(before) + x(run)) / 2
      return `C${middle} ${y(before)} ${middle} ${y(run)} ${x(run)} ${y(run)}`
    })
    .join("")
  return (
    <div ref={ref}>
      {/* Beside the lanes there is no room for their names. */}
      {narrow && width > 0 ? (
        <p className="key lanes">
          {approaches.map((each) => (
            <span key={each.id}>
              <i className="dot" style={{ background: `var(--c${each.hue})` }} />
              {each.name}
            </span>
          ))}
        </p>
      ) : null}
      {width === 0 ? null : (
        <Plot
          label="Every run by approach"
          width={width}
          height={height}
          items={runs}
          place={(run) => [x(run), y(run)]}
          say={(run) => <About experiment={experiment} run={run} />}
          onOpen={onOpen}
        >
          {approaches.map((each, index) => (
            <g key={each.id}>
              {index % 2 === 0 ? (
                <rect
                  width={width}
                  height={lane}
                  y={index * lane}
                  rx="10"
                  fill="var(--fg)"
                  opacity=".035"
                />
              ) : null}
              {narrow ? null : (
                <circle
                  cx="16"
                  cy={(index + 0.5) * lane}
                  r="4"
                  fill={`var(--c${each.hue})`}
                />
              )}
            </g>
          ))}
          <path
            d={path}
            fill="none"
            stroke="var(--fg)"
            opacity=".45"
            strokeWidth="1.75"
          />
          {/* Over the line, with room around them. */}
          {(narrow ? [] : approaches).map((each, index) => (
            <text
              key={each.id}
              x="28"
              y={(index + 0.5) * lane + 4.5}
              style={{
                fill: "var(--fg)",
                stroke: "var(--soft)",
                strokeWidth: 5,
                strokeLinejoin: "round",
                paintOrder: "stroke",
              }}
            >
              {each.name.length > 22 ? `${each.name.slice(0, 21)}…` : each.name}
            </text>
          ))}
          {runs.map((run) => {
            const ink = `var(--c${run.approach?.hue ?? 1})`
            const at = { cx: x(run), cy: y(run) }
            if (run.verdict === "kept")
              return (
                <circle
                  key={run.n}
                  {...at}
                  r={small ? 4 : 7}
                  fill={ink}
                  stroke="var(--soft)"
                  strokeWidth="2"
                />
              )
            return run.verdict === "running" ? (
              <circle
                key={run.n}
                className="pulse"
                {...at}
                r="5"
                fill="var(--soft)"
                stroke={ink}
                strokeWidth="2"
              />
            ) : (
              <circle key={run.n} {...at} r={small ? 1.8 : 4} fill={ink} opacity=".42" />
            )
          })}
        </Plot>
      )}
    </div>
  )
}

/** How each part of the score moved: before, and with the change. */
export function Moves({
  experiment,
  before,
  after,
}: {
  readonly experiment: Experiment
  readonly before: Readonly<Record<string, number>>
  readonly after: Readonly<Record<string, number>>
}) {
  const { metric, up, noise } = experiment
  const names = Object.keys(after).filter((name) => Object.hasOwn(before, name))
  if (metric === undefined || names.length === 0) return null
  const all = names.flatMap((name) => [before[name] ?? 0, after[name] ?? 0])
  const low = Math.min(...all)
  const high = Math.max(...all)
  const room = (high - low) * 0.08 || 1
  const x = (value: number) => ((value - low + room) / (high - low + 2 * room)) * 100
  return (
    <>
      <div className="ba">
        {names.map((name) => {
          const from = before[name] ?? 0
          const to = after[name] ?? 0
          const change = to - from
          const flat = Math.abs(change) <= noise
          const tone = flat ? "sub" : change > 0 === up ? "good" : "bad"
          const ink = flat ? "var(--ink3)" : `var(--${tone})`
          return (
            <div key={name} className="ba-row">
              <span>{name}</span>
              <span
                className="dumb"
                role="img"
                aria-label={`${written(metric, from)} before, ${written(metric, to)} after`}
              >
                <u
                  style={{
                    left: `${Math.min(x(from), x(to))}%`,
                    width: `${Math.abs(x(to) - x(from))}%`,
                    background: ink,
                  }}
                />
                <i style={{ left: `${x(from)}%` }} />
                <i style={{ left: `${x(to)}%`, background: ink }} />
              </span>
              <span className={`r num ${tone}`}>
                {flat ? "same" : `${change > 0 ? "+" : "−"}${compact(Math.abs(change))}`}
              </span>
            </div>
          )
        })}
      </div>
      <p className="key">
        <span>
          <i
            className="dot"
            style={{ background: "none", boxShadow: "inset 0 0 0 2px var(--ink3)" }}
          />
          Before
        </span>
        <span>{good}With this change</span>
      </p>
    </>
  )
}

/** How much of what is allowed a value takes. */
export function GuardMeter({
  guard,
  value,
}: {
  readonly guard: Guard
  readonly value: number | undefined
}) {
  if (value === undefined) return null
  const { bound } = guard
  const over = breaks(guard, value)
  const top = Math.max(value, bound ?? 0, guard.start ?? 0) || 1
  return (
    <div className="guard">
      <div className="pair">
        <span>{guard.name}</span>
        <span className={over ? "num warn" : "num"} style={{ fontWeight: 500 }}>
          {guard.format(value)}
        </span>
      </div>
      <div className="meter">
        <i
          style={{
            width: `${Math.max(2, (value / top) * 100)}%`,
            background: over ? "var(--warn)" : "var(--ink2)",
          }}
        />
        {bound === undefined ? null : <u style={{ left: `${(bound / top) * 100}%` }} />}
      </div>
      {bound === undefined ? null : (
        <p className="sub small r">
          {guard.atMost ? "At most" : "At least"} {guard.format(bound)}
        </p>
      )}
    </div>
  )
}
