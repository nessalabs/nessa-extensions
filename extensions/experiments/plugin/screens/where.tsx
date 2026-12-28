/**
 * Where an experiment runs: a short list of places, and for one that costs money
 * a dialog of its own. The dialog has an account connected first, by Nessa, and
 * only then shows what can be had there.
 */
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react"

import {
  about,
  boatShapes,
  cloudNames,
  costOf,
  dayWords,
  gpuModels,
  gpuModelsAt,
  gpuShapes,
  hourly,
  longest,
  modelOf,
  pick,
  suggested,
  whatOf,
  type Cloud,
  type Place,
  type Rentals,
  type Shape,
  type Suggestion,
} from "../machines.ts"
import { failureText } from "../store.ts"
import { duration } from "../words.ts"
import { Choose } from "./menu.tsx"
import { OpenArt } from "./open-art.tsx"
import { Fields, Trouble, useAction } from "./parts.tsx"
import { Whether } from "./whole.tsx"

type Kind = Suggestion["where"]
export type Rented = Exclude<Kind, "here">

/** What a person has touched. The rest follows what the lead suggests. */
export interface Choice {
  readonly kind?: Kind
  readonly boat?: string
  readonly model?: string
  readonly by?: Cloud
  readonly gpu?: string
  readonly hours?: string
}

export function choiceOf(place: Place | undefined, chosen: boolean): Choice {
  if (place === undefined) return chosen ? { kind: "here" } : {}
  const hours = String(place.hours)
  return place.cloud === "boat"
    ? { kind: "boat", boat: place.shape, hours }
    : { kind: "gpu", by: place.cloud, gpu: place.shape, hours }
}

export interface Picked {
  readonly kind: Kind
  readonly shape: Shape | undefined
  readonly model: string | undefined
  readonly hours: string
  /** What to keep, or why it can't be kept yet. */
  readonly place: Place | undefined
  readonly missing: string | undefined
}

const gpuClouds: readonly Cloud[] = ["modal", "lambda"]

/** What a choice comes to with what can be rented now. */
export function pickedOf(
  choice: Choice,
  rentals: Rentals,
  asked: Suggestion | undefined,
): Picked {
  const wanted = suggested(rentals, asked)
  const kind = rentals.allowed
    ? (choice.kind ?? (wanted === undefined ? "here" : (asked?.where ?? "here")))
    : "here"
  const hours = choice.hours ?? String(asked?.hours ?? 8)
  if (kind === "here")
    return {
      kind,
      hours,
      shape: undefined,
      model: undefined,
      place: undefined,
      missing: undefined,
    }
  let shape: Shape | undefined
  let model: string | undefined
  if (kind === "boat") {
    const all = boatShapes(rentals)
    const name = choice.boat ?? (asked?.where === "boat" ? wanted?.shape : "default")
    shape = all.find((each) => each.shape === name) ?? all[0]
  } else {
    const held = rentals.shapes.find(
      (each) => each.cloud === choice.by && each.shape === choice.gpu,
    )
    const from = held ?? (asked?.where === "gpu" ? wanted : undefined)
    const named = from?.gpu === undefined ? undefined : modelOf(from.gpu)
    model = choice.model ?? named ?? comparable(rentals)
    const by =
      choice.by ??
      (from !== undefined && named === model ? from.cloud : undefined) ??
      cheapest(rentals, model)?.cloud
    const all =
      by === undefined || model === undefined ? [] : gpuShapes(rentals, by, model)
    shape =
      all.find((each) => each.shape === choice.gpu) ??
      all.find((each) => each === from) ??
      all[0]
  }
  const count = Number(hours)
  const missing =
    shape === undefined
      ? "Pick a machine first."
      : !rentals.connected.has(shape.cloud)
        ? `${cloudNames[shape.cloud]} is not connected yet.`
        : !shape.room
          ? `${cloudNames[shape.cloud]} has none of these free right now.`
          : !(count > 0)
            ? "Say for how long to rent it."
            : count * 60 < 1
              ? "Rent it for a minute or more."
              : count > longest[shape.cloud]
                ? `${cloudNames[shape.cloud]} rents a machine for ${duration(longest[shape.cloud] * 60)} at most.`
                : undefined
  return {
    kind,
    shape,
    model,
    hours,
    missing,
    place: shape === undefined || missing !== undefined ? undefined : pick(shape, count),
  }
}

/** The cheapest GPU both have, so there is something to compare. */
function comparable(rentals: Rentals): string | undefined {
  const all = gpuModels(rentals)
  return (
    all.find((model) =>
      gpuClouds.every((by) => gpuShapes(rentals, by, model).length > 0),
    ) ?? all[0]
  )
}

function cheapest(rentals: Rentals, model: string | undefined): Shape | undefined {
  if (model === undefined) return undefined
  const all = gpuClouds
    .flatMap((by) => gpuShapes(rentals, by, model))
    .sort((one, other) => (one.rate ?? Infinity) - (other.rate ?? Infinity))
  const free = all.filter((each) => each.room)
  return free.find((each) => rentals.connected.has(each.cloud)) ?? free[0] ?? all[0]
}

export interface Looked {
  readonly rentals: Rentals | undefined
  readonly trouble: string | undefined
  readonly again: () => void
}

/** What can be rented, looked up when the menu opens and when asked to again. */
export function useRentals(ask: () => Promise<Rentals>): Looked {
  const [held, setHeld] = useState<Omit<Looked, "again">>({
    rentals: undefined,
    trouble: undefined,
  })
  const [round, setRound] = useState(0)
  useEffect(() => {
    let left = false
    ask().then(
      (rentals) => {
        if (!left) setHeld({ rentals, trouble: undefined })
      },
      (cause: unknown) => {
        if (!left) setHeld((before) => ({ ...before, trouble: failureText(cause) }))
      },
    )
    return () => {
      left = true
    }
    // `ask` is new with every drawing, and always asks the same.
  }, [round])
  const again = useCallback(() => setRound((now) => now + 1), [])
  return { ...held, again }
}

function Option({
  name,
  note,
  price,
  on,
  suggests = false,
  disabled = false,
  onPick,
}: {
  readonly name: string
  readonly note: string
  readonly price: string
  readonly on: boolean
  readonly suggests?: boolean
  readonly disabled?: boolean
  readonly onPick: () => void
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={on}
      disabled={disabled}
      onClick={onPick}
    >
      <b>
        {name}
        {suggests ? <em>Suggested</em> : null}
      </b>
      <span>{note}</span>
      <span className="price">{price}</span>
    </button>
  )
}

const from = (shape: Shape | undefined) =>
  shape?.rate === undefined ? "Price not known" : `From ${hourly(shape.rate)}`

/** One that is to run on a machine nobody can choose here now, and the way out of it. */
function StillRented({
  place,
  onHere,
}: {
  readonly place: Place
  readonly onHere: () => void
}) {
  return (
    <div className="held2">
      <p>It is set to rent {place.what}.</p>
      <button type="button" className="btn soft" onClick={onHere}>
        Use this computer
      </button>
    </div>
  )
}

/** The places, for the menu. One that costs money goes on in a dialog. */
export function Places({
  looked,
  asked,
  reading,
  held,
  onHere,
  onRent,
}: {
  readonly looked: Looked
  readonly asked: Suggestion | undefined
  /** The lead may still suggest something. */
  readonly reading: boolean
  /** What is kept for it now, which can be a machine that can't be rented any more. */
  readonly held: Place | undefined
  readonly onHere: () => void
  readonly onRent: (kind: Rented, rentals: Rentals) => void
}) {
  const { rentals, trouble, again } = looked
  if (rentals === undefined)
    return trouble === undefined ? (
      <p className="sub" role="status">
        Looking up what can be rented…
      </p>
    ) : (
      <>
        <p className="trouble" role="alert">
          {trouble}
        </p>
        {held === undefined ? (
          <p className="sub">It runs on this computer.</p>
        ) : (
          <StillRented place={held} onHere={onHere} />
        )}
        <button type="button" className="link" onClick={again}>
          Look again
        </button>
      </>
    )
  if (!rentals.allowed)
    return (
      <>
        {held === undefined ? null : <StillRented place={held} onHere={onHere} />}
        <p className="sub">
          {held === undefined ? "It runs on this computer. " : ""}To rent machines, turn
          on “Rent machines with your money” for Experiments in Nessa&apos;s Settings,
          under Plugins.
        </p>
      </>
    )
  const boats = boatShapes(rentals)
  const now = choiceOf(held, true).kind
  const kept = held && `${held.what}, up to ${duration(held.hours * 60)}`
  return (
    <>
      <p className="sub" role="status">
        {asked !== undefined
          ? asked.why
          : reading
            ? "The lead will suggest a place once it has read the goal."
            : ""}
      </p>
      <div className="where" role="radiogroup" aria-label="Where it runs">
        <Option
          name="This computer"
          note="Uses what you have here"
          price="Free"
          on={now === "here"}
          suggests={asked?.where === "here"}
          onPick={onHere}
        />
        <Option
          name="Boat"
          note={(now === "boat" ? kept : undefined) ?? "A computer in the cloud"}
          price={from(boats[0])}
          on={now === "boat"}
          suggests={asked?.where === "boat"}
          disabled={boats.length === 0}
          onPick={() => onRent("boat", rentals)}
        />
        <Option
          name="A GPU"
          note={(now === "gpu" ? kept : undefined) ?? "Only if the work needs one"}
          price={from(rentals.shapes.find((each) => each.gpus > 0))}
          on={now === "gpu"}
          suggests={asked?.where === "gpu"}
          disabled={gpuModels(rentals).length === 0}
          onPick={() => onRent("gpu", rentals)}
        />
      </div>
    </>
  )
}

/** A provider, chosen anew: the same GPU there when it has one, else its cheapest. */
export function choiceAt(rentals: Rentals, by: Cloud, choice: Choice): Choice {
  const { gpu: _gpu, ...rest } = choice
  if (by === "boat") return rest
  const models = gpuModelsAt(rentals, by)
  const model = models.find((each) => each === choice.model) ?? models[0]
  return { ...rest, by, ...(model === undefined ? {} : { model }) }
}

/** Has Nessa connect an account; whether it is connected now. */
export type Connect = (by: Cloud) => Promise<boolean>

/**
 * Renting a machine: the account first, then the machine. Nothing is chosen
 * until the person says so with the button at the end.
 */
export function RentDialog({
  kind,
  start,
  held,
  asked,
  onRentals,
  onConnect,
  onChoose,
  onClose,
}: {
  readonly kind: Rented
  /** What could be rented when the place was picked. */
  readonly start: Rentals
  readonly held: Place | undefined
  readonly asked: Suggestion | undefined
  readonly onRentals: () => Promise<Rentals>
  readonly onConnect: Connect
  readonly onChoose: (place: Place) => void
  readonly onClose: () => void
}) {
  const [rentals, setRentals] = useState(start)
  const [choice, setChoice] = useState<Choice>(() => {
    const kept = choiceOf(held, true)
    return kept.kind === kind ? kept : { kind }
  })
  /** What was chosen, while the person is told what it needs. */
  const [told, setTold] = useState<Place | undefined>()
  const [asking, setAsking] = useState<Cloud | undefined>()
  const wants = useRef<Cloud>(undefined)
  const picked = pickedOf(choice, rentals, asked?.where === kind ? asked : undefined)
  const { shape, place, model } = picked
  /** The provider with the GPU that is wanted now, when it has that one. */
  const at = (found: Rentals, by: Cloud) =>
    choiceAt(found, by, { ...choice, kind, ...(model === undefined ? {} : { model }) })
  const connect = useAction(async () => {
    const by = wants.current
    if (by === undefined) return
    setAsking(by)
    let connected: boolean
    try {
      connected = await onConnect(by)
    } finally {
      setAsking(undefined)
    }
    if (!connected) {
      // There is nothing to choose without the only account it needs.
      if (kind === "boat") onClose()
      return
    }
    // Known from here on, also when what it has can't be looked up.
    const known = { ...rentals, connected: new Set([...rentals.connected, by]) }
    setRentals(known)
    setChoice(at(known, by))
    const found = await onRentals()
    setRentals(found)
    setChoice(at(found, by))
  })
  const connectTo = (by: Cloud) => {
    wants.current = by
    void connect.run()
  }
  const connectNow = useRef(kind === "boat" && !start.connected.has("boat"))
  useLayoutEffect(() => {
    if (!connectNow.current) return
    connectNow.current = false
    connectTo("boat")
  })
  // Nessa's own dialog is over the page meanwhile, and one is enough.
  if (asking !== undefined) return null
  const title = kind === "boat" ? "Run on Boat" : "Run on a GPU"
  const from: readonly Cloud[] = kind === "boat" ? ["boat"] : gpuClouds
  const ready = shape !== undefined && rentals.connected.has(shape.cloud)
  const keep = (chosen: Place) => {
    onChoose(chosen)
    onClose()
  }
  const use = () => {
    if (place === undefined || !ready || connect.pending) return
    if (rentals.endsItself.has(shape.cloud)) keep(place)
    else setTold(place)
  }
  if (told !== undefined)
    // It is chosen already, so leaving this in any way keeps it.
    return (
      <Whether key="told" title="Keep Nessa open" onClose={() => keep(told)}>
        <div className="rent keepopen">
          <OpenArt />
          <h2>Keep Nessa open</h2>
          <p className="sub">If it&apos;s closed or asleep, you keep paying.</p>
          <div className="end">
            <button
              type="button"
              className="btn main"
              autoFocus
              onClick={() => keep(told)}
            >
              Got it
            </button>
          </div>
        </div>
      </Whether>
    )
  return (
    <Whether title={title} onClose={onClose}>
      <Fields className="rent" onEnter={use}>
        <h2>{title}</h2>
        {connect.pending ? (
          <p className="sub" role="status">
            Looking up what can be rented…
          </p>
        ) : ready ? (
          <Machine
            rentals={rentals}
            choice={choice}
            picked={picked}
            shape={shape}
            onChange={setChoice}
            onProvider={(by) =>
              rentals.connected.has(by) ? setChoice(at(rentals, by)) : connectTo(by)
            }
          />
        ) : (
          <>
            {kind === "gpu" ? null : (
              <p className="sub">
                {rentals.connected.has("boat")
                  ? "Boat has nothing to rent right now."
                  : "Sign in to Boat to see what it has."}
              </p>
            )}
            <div className="providers">
              {from.map((by) => (
                <Provider
                  key={by}
                  by={by}
                  rentals={rentals}
                  onPick={() =>
                    rentals.connected.has(by) ? setChoice(at(rentals, by)) : connectTo(by)
                  }
                />
              ))}
            </div>
          </>
        )}
        <Trouble of={connect.trouble} />
        <div className="end">
          <button type="button" className="btn soft" onClick={onClose}>
            Cancel
          </button>
          {ready && !connect.pending ? (
            <button
              type="button"
              className="btn main"
              disabled={place === undefined}
              onClick={use}
            >
              {kind === "boat" ? "Use Boat" : "Use this GPU"}
            </button>
          ) : null}
        </div>
      </Fields>
    </Whether>
  )
}

function Provider({
  by,
  rentals,
  onPick,
}: {
  readonly by: Cloud
  readonly rentals: Rentals
  readonly onPick: () => void
}) {
  const first = rentals.shapes.find(
    (each) => each.cloud === by && (by === "boat" || each.gpus > 0),
  )
  return (
    <button type="button" disabled={first === undefined} onClick={onPick}>
      <b>{cloudNames[by]}</b>
      <span>{from(first)}</span>
      <em>
        {rentals.connected.has(by)
          ? first === undefined
            ? "Nothing free"
            : "Choose"
          : by === "boat"
            ? "Sign in"
            : "Connect"}
      </em>
    </button>
  )
}

function Line({
  name,
  children,
}: {
  readonly name: string
  readonly children: ReactNode
}) {
  return (
    <div className="line">
      <span className="l">{name}</span>
      {children}
    </div>
  )
}

/** The machine itself: which, for how long, and what it can cost. */
function Machine({
  rentals,
  choice,
  picked,
  shape,
  onChange,
  onProvider,
}: {
  readonly rentals: Rentals
  readonly choice: Choice
  readonly picked: Picked
  readonly shape: Shape
  readonly onChange: (choice: Choice) => void
  readonly onProvider: (by: Cloud) => void
}) {
  const priceId = useId()
  const [explained, setExplained] = useState(false)
  const { cloud } = shape
  const boat = cloud === "boat"
  const model = picked.model ?? ""
  const sizes = boat ? boatShapes(rentals) : gpuShapes(rentals, cloud, model)
  const cost =
    picked.place !== undefined
      ? costOf(picked.place)
      : shape.rate === undefined
        ? undefined
        : shape.rate * Number(picked.hours)
  return (
    <>
      <div className="panel">
        {boat ? null : (
          <>
            <Line name="Rented from">
              <Choose
                label="Rented from"
                value={cloud}
                options={gpuClouds.map((by) => ({
                  id: by,
                  name: cloudNames[by],
                  ...(rentals.connected.has(by) ? {} : { end: "Connect" }),
                }))}
                onChange={(by) => {
                  if (by !== cloud) onProvider(by)
                }}
              />
            </Line>
            <Line name="GPU">
              <Choose
                label="GPU"
                value={model}
                options={gpuModelsAt(rentals, cloud).map((each) => ({
                  id: each,
                  name: each,
                  end: hourly(gpuShapes(rentals, cloud, each)[0]?.rate),
                }))}
                onChange={(next) => {
                  const { gpu: _gpu, ...rest } = choice
                  onChange({ ...rest, by: cloud, model: next })
                }}
              />
            </Line>
          </>
        )}
        {boat || sizes.length > 1 ? (
          <Line name="Size">
            <Choose
              label="Size"
              value={shape.shape}
              options={sizes.map((each) => ({
                id: each.shape,
                name: whatOf(each),
                end: hourly(each.rate),
              }))}
              onChange={(next) =>
                onChange(
                  boat
                    ? { ...choice, boat: next }
                    : { ...choice, model, by: cloud, gpu: next },
                )
              }
            />
          </Line>
        ) : null}
        <Line name="Time limit">
          <span className="amount">
            <input
              inputMode="decimal"
              aria-label="Hours to rent it for"
              value={picked.hours}
              style={{ width: `${Math.max(1, picked.hours.length) + 0.2}ch` }}
              onChange={(event) => {
                if (/^\d*\.?\d*$/.test(event.target.value))
                  onChange({ ...choice, hours: event.target.value })
              }}
            />
            {Number(picked.hours) === 1 ? "hour" : "hours"}
          </span>
        </Line>
        <Line name="At most">
          {cost === undefined || !Number.isFinite(cost) ? (
            <b>Price not known</b>
          ) : (
            <button
              type="button"
              className="cost"
              aria-expanded={explained}
              aria-controls={priceId}
              title="About this price"
              onClick={() => setExplained(!explained)}
            >
              {about(cost)}
            </button>
          )}
        </Line>
      </div>
      <p id={priceId} className="sub small" hidden={!explained || cost === undefined}>
        Estimated from public prices
        {rentals.checkedOn === undefined ? "" : ` of ${dayWords(rentals.checkedOn)}`},
        before taxes. {cloudNames[cloud]} bills you.
        {cloud === "modal"
          ? " It adds a little for processor and memory, and may take the machine back early."
          : ""}
        {rentals.endsItself.has(cloud)
          ? ""
          : " Nessa can't end it while Nessa is off, asleep or locked."}
      </p>
      {picked.missing === undefined ? null : (
        <p className="warn small" role="status">
          {picked.missing}
        </p>
      )}
    </>
  )
}
