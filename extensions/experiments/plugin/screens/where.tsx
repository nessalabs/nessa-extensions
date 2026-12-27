/** Where an experiment runs: this computer, a rented machine, or a GPU. */
import { useCallback, useEffect, useId, useState } from "react"

import {
  about,
  boatShapes,
  cloudNames,
  costOf,
  dayWords,
  gpuModels,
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

type Kind = Suggestion["where"]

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

const gpuClouds = ["modal", "lambda"] as const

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

/** What can be rented, looked up when the step opens and when asked to again. */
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

export function WherePicker({
  looked,
  choice,
  picked,
  asked,
  reading,
  held,
  onChange,
  onHere,
}: {
  readonly looked: Looked
  readonly choice: Choice
  /** Not known until what can be rented is. */
  readonly picked: Picked | undefined
  readonly asked: Suggestion | undefined
  /** The lead may still suggest something. */
  readonly reading: boolean
  /** What is kept for it now, which can be a machine that can't be rented any more. */
  readonly held: Place | undefined
  readonly onChange: (choice: Choice) => void
  readonly onHere: () => void
}) {
  const { rentals, trouble, again } = looked
  const priceId = useId()
  const [explained, setExplained] = useState(false)
  if (rentals === undefined || picked === undefined)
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
  const { kind, shape, model } = picked
  const boats = boatShapes(rentals)
  const gpus = gpuModels(rentals)
  const chosen = asked === undefined ? undefined : asked.where
  const set = (next: Choice) => onChange({ ...choice, kind, ...next })
  const counts =
    kind === "gpu" && shape !== undefined && model !== undefined
      ? gpuShapes(rentals, shape.cloud, model)
      : []
  const cost =
    picked.place === undefined && shape?.rate !== undefined
      ? shape.rate * Number(picked.hours)
      : picked.place === undefined
        ? undefined
        : costOf(picked.place)
  return (
    <>
      <p className="sub" role="status">
        {asked !== undefined
          ? asked.why
          : reading
            ? "The lead will suggest a place once it has read the goal."
            : ""}
      </p>
      {trouble === undefined ? null : (
        <p className="trouble" role="alert">
          {trouble}
        </p>
      )}
      <div className="where" role="radiogroup" aria-label="Where it runs">
        <Option
          name="This computer"
          note="Uses what you have here"
          price="Free"
          on={kind === "here"}
          suggests={chosen === "here"}
          onPick={() => set({ kind: "here" })}
        />
        <Option
          name="Boat"
          note="A computer in the cloud"
          price={from(boats[0])}
          on={kind === "boat"}
          suggests={chosen === "boat"}
          disabled={boats.length === 0}
          onPick={() => set({ kind: "boat" })}
        />
        <Option
          name="A GPU"
          note="Only if the work needs one"
          price={from(rentals.shapes.find((each) => each.gpus > 0))}
          on={kind === "gpu"}
          suggests={chosen === "gpu"}
          disabled={gpus.length === 0}
          onPick={() => set({ kind: "gpu" })}
        />
      </div>
      {kind === "here" ? null : (
        <div className="panel" key={kind}>
          {kind === "boat" && shape !== undefined ? (
            <div className="line">
              <span className="l">Size</span>
              <Choose
                label="Size"
                value={shape.shape}
                options={boats.map((each) => ({
                  id: each.shape,
                  name: whatOf(each),
                  end: hourly(each.rate),
                }))}
                onChange={(boat) => set({ boat })}
              />
            </div>
          ) : null}
          {kind === "gpu" && model !== undefined ? (
            <>
              <div className="line">
                <span className="l">GPU</span>
                <Choose
                  label="GPU"
                  value={model}
                  options={gpus.map((each) => ({ id: each, name: each }))}
                  onChange={(next) => {
                    const { by: _by, gpu: _gpu, ...rest } = choice
                    onChange({ ...rest, kind, model: next })
                  }}
                />
              </div>
              <div className="where pair" role="radiogroup" aria-label="Rented from">
                {gpuClouds.map((by) => {
                  const own = gpuShapes(rentals, by, model)
                  const first = own.find((each) => each.gpus === shape?.gpus) ?? own[0]
                  return (
                    <Option
                      key={by}
                      name={cloudNames[by]}
                      note={
                        first === undefined
                          ? `Has no ${model}`
                          : !rentals.connected.has(by)
                            ? `${whatOf(first)}. Not connected yet`
                            : first.room
                              ? whatOf(first)
                              : `${whatOf(first)}. None free right now`
                      }
                      price={first === undefined ? "" : hourly(first.rate)}
                      on={shape?.cloud === by}
                      disabled={first === undefined}
                      onPick={() =>
                        set({
                          model,
                          by,
                          ...(first === undefined ? {} : { gpu: first.shape }),
                        })
                      }
                    />
                  )
                })}
              </div>
              {counts.length > 1 && shape !== undefined ? (
                <div className="line">
                  <span className="l">Machine</span>
                  <Choose
                    label="Machine"
                    value={shape.shape}
                    options={counts.map((each) => ({
                      id: each.shape,
                      name: whatOf(each),
                      end: hourly(each.rate),
                    }))}
                    onChange={(gpu) => set({ model, by: shape.cloud, gpu })}
                  />
                </div>
              ) : null}
            </>
          ) : null}
          <div className="line">
            <span className="l">
              Give it back after
              <small>Or as soon as the experiment ends</small>
            </span>
            <span className="amount">
              <input
                inputMode="decimal"
                aria-label="Hours to rent it for"
                value={picked.hours}
                style={{ width: `${Math.max(1, picked.hours.length) + 0.2}ch` }}
                onChange={(event) => {
                  if (/^\d*\.?\d*$/.test(event.target.value))
                    set({ hours: event.target.value })
                }}
              />
              hours
            </span>
          </div>
          <div className="line">
            <span className="l">At most</span>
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
          </div>
          <p id={priceId} className="sub small" hidden={!explained || cost === undefined}>
            An estimate from public prices
            {rentals.checkedOn === undefined
              ? ""
              : `, checked ${dayWords(rentals.checkedOn)}`}
            , before taxes. You pay the provider, not Nessa.
          </p>
          {shape !== undefined && !rentals.connected.has(shape.cloud) ? (
            <p className="warn small">
              {shape.cloud === "boat"
                ? "Sign in to Boat first, in Nessa's Settings, under Accounts."
                : `Connect ${cloudNames[shape.cloud]} first, in Nessa's Settings, under Accounts.`}{" "}
              <button type="button" className="link" onClick={again}>
                Look again
              </button>
            </p>
          ) : null}
          {shape !== undefined && !rentals.endsItself.has(shape.cloud) ? (
            <p className="warn small">
              Only Nessa stops this machine. While Nessa is off, asleep or locked, it goes
              on past its time and costs money.
            </p>
          ) : null}
          {kind === "gpu" && shape?.cloud === "modal" ? (
            <p className="sub small">
              Modal adds a little for processor and memory, and may take the machine back
              early.
            </p>
          ) : null}
        </div>
      )}
    </>
  )
}
