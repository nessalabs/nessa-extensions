/**
 * What a person chooses for an experiment, each as a word that opens a small
 * panel: what leads it, its helpers, where it runs and when it stops. The same
 * in a new one, in its plan and in the settings.
 */
import { useState } from "react"

import { helpersOf } from "../brief.ts"
import type { Place, Rentals, Suggestion } from "../machines.ts"
import {
  maxHelpers,
  maxKinds,
  type Helper,
  type Limits,
  type Runner,
} from "../notebook.ts"
import { runsOn } from "../settings.ts"
import { counted, listOf } from "../view.ts"
import { StopsForm, stopsAt } from "./limits.tsx"
import { Icon, Trouble, useAction } from "./parts.tsx"
import { Pop } from "./pop.tsx"
import { Places, RentDialog, useRentals, type Connect, type Rented } from "./where.tsx"

export type PickModel = (held: Runner) => Promise<Runner | undefined>

/** A model, picked in Nessa's own list. */
export function Model({
  label,
  value,
  onPick,
  onChange,
}: {
  readonly label: string
  readonly value: Runner
  readonly onPick: PickModel
  readonly onChange: (value: Runner) => void
}) {
  const pick = useAction(async () => {
    const picked = await onPick(value)
    if (picked !== undefined) onChange(picked)
  })
  return (
    <>
      <button
        type="button"
        className="chip model"
        aria-label={`${label}: ${runsOn(value)}`}
        disabled={pick.pending}
        onClick={() => void pick.run()}
      >
        <span>{runsOn(value)}</span>
        <Icon name="next" />
      </button>
      <Trouble of={pick.trouble} />
    </>
  )
}

/** A whole number: one more, one less, or typed. */
function Count({
  value,
  onChange,
}: {
  readonly value: number
  readonly onChange: (value: number) => void
}) {
  const [typed, setTyped] = useState<string | undefined>()
  return (
    <span className="stepper">
      <button
        type="button"
        aria-label="One less"
        disabled={value <= 1}
        onClick={() => onChange(value - 1)}
      >
        −
      </button>
      <input
        inputMode="numeric"
        aria-label="How many"
        value={typed ?? String(value)}
        onFocus={(event) => event.target.select()}
        onChange={(event) => {
          const said = event.target.value.replace(/\D/g, "").slice(0, 4)
          setTyped(said)
          if (Number(said) > 0) onChange(Math.min(maxHelpers, Number(said)))
        }}
        onBlur={() => setTyped(undefined)}
      />
      <button
        type="button"
        aria-label="One more"
        disabled={value >= maxHelpers}
        onClick={() => onChange(value + 1)}
      >
        +
      </button>
    </span>
  )
}

export const helpersIn = (helpers: readonly Helper[]) =>
  helpers.length === 0
    ? "No helpers"
    : counted(helpersOf({ helpers: [...helpers] }), "helper")

export function Helpers({
  value,
  icon = false,
  onPick,
  onChange,
  onClose,
}: {
  readonly value: readonly Helper[]
  readonly icon?: boolean
  readonly onPick: PickModel
  readonly onChange: (value: readonly Helper[]) => void
  readonly onClose?: () => void
}) {
  const [picking, setPicking] = useState(false)
  /** The list waits for a pick, which is of the helper as it was when it was asked. */
  const pickHeld: PickModel = async (held) => {
    setPicking(true)
    try {
      return await onPick(held)
    } finally {
      setPicking(false)
    }
  }
  const swap = (at: number, next: Helper) =>
    onChange(value.map((each, index) => (index === at ? next : each)))
  return (
    <Pop
      label="Helpers"
      text={helpersIn(value)}
      width={380}
      {...(icon ? { icon: "people" } : {})}
      {...(onClose === undefined ? {} : { onClose })}
    >
      {() => (
        <fieldset className="kinds2" disabled={picking}>
          {value.length === 0 ? (
            <p className="sub">The lead tries every change alone.</p>
          ) : (
            <ul>
              {value.map((each, at) => (
                <li key={at}>
                  <Count
                    value={each.count}
                    onChange={(count) => {
                      const { name: _name, ...rest } = each
                      swap(at, { ...rest, count })
                    }}
                  />
                  <Model
                    label="Model"
                    value={each}
                    onPick={pickHeld}
                    onChange={(model) => swap(at, { count: each.count, ...model })}
                  />
                  <button
                    type="button"
                    className="ic"
                    aria-label="Remove"
                    onClick={() => onChange(value.filter((_, index) => index !== at))}
                  >
                    <Icon name="close" />
                  </button>
                </li>
              ))}
            </ul>
          )}
          {value.length >= maxKinds ? null : (
            <button
              type="button"
              className="chip"
              onClick={() => onChange([...value, { count: 1 }])}
            >
              <Icon name="plus" />
              <span>{value.length === 0 ? "Add helpers" : "Another model"}</span>
            </button>
          )}
        </fieldset>
      )}
    </Pop>
  )
}

export const placeName = (place: Place | undefined) =>
  place === undefined
    ? "On this computer"
    : place.cloud === "boat"
      ? "On a rented computer"
      : "On a rented GPU"

function PlacesPanel({
  onRentals,
  ...rest
}: Omit<Parameters<typeof Places>[0], "looked"> & {
  readonly onRentals: () => Promise<Rentals>
}) {
  return <Places looked={useRentals(onRentals)} {...rest} />
}

export function Where({
  value,
  asked,
  reading,
  icon = false,
  onRentals,
  onConnect,
  onChange,
  onClose,
}: {
  readonly value: Place | undefined
  readonly asked: Suggestion | undefined
  readonly reading: boolean
  readonly icon?: boolean
  readonly onRentals: () => Promise<Rentals>
  readonly onConnect: Connect
  readonly onChange: (value: Place | undefined) => void
  readonly onClose?: () => void
}) {
  const [renting, setRenting] = useState<
    { readonly kind: Rented; readonly rentals: Rentals } | undefined
  >()
  return (
    <>
      <Pop
        label="Where it runs"
        text={placeName(value)}
        width={360}
        {...(icon ? { icon: value === undefined ? "computer" : "cloud" } : {})}
        {...(onClose === undefined ? {} : { onClose })}
      >
        {(close) => (
          <PlacesPanel
            asked={asked}
            reading={reading}
            held={value}
            onRentals={onRentals}
            onHere={() => {
              onChange(undefined)
              close()
            }}
            onRent={(kind, rentals) => {
              close()
              setRenting({ kind, rentals })
            }}
          />
        )}
      </Pop>
      {renting === undefined ? null : (
        <RentDialog
          kind={renting.kind}
          start={renting.rentals}
          held={value}
          asked={asked}
          onRentals={onRentals}
          onConnect={onConnect}
          onChoose={(place) => {
            onChange(place)
            onClose?.()
          }}
          onClose={() => setRenting(undefined)}
        />
      )}
    </>
  )
}

/** When it stops, in a few words. */
export function stopWords(limits: Limits): string {
  const all = stopsAt(limits)
  return all.length === 0 ? "Until you stop it" : `Stops at ${listOf(all, "or")}`
}

export function Stops({
  value,
  icon = false,
  onChange,
  onClose,
}: {
  readonly value: Limits
  readonly icon?: boolean
  readonly onChange: (value: Limits) => void
  readonly onClose?: () => void
}) {
  return (
    <Pop
      label="When it stops"
      text={icon ? stopWords(value) : stopWords(value).replace("Stops at", "At")}
      {...(icon ? { icon: "timer" } : {})}
      {...(onClose === undefined ? {} : { onClose })}
    >
      {() => <StopsForm value={value} onChange={onChange} />}
    </Pop>
  )
}

/** A folder by its own name; its whole path when pointed at. */
export function Folder({
  value,
  empty,
  asks,
  icon = false,
  onPick,
  onChange,
}: {
  readonly value: string | undefined
  readonly empty: string
  readonly asks: string
  readonly icon?: boolean
  readonly onPick: (asks: string) => Promise<string | undefined>
  readonly onChange: (folder: string) => Promise<void> | void
}) {
  const pick = useAction(async () => {
    const folder = await onPick(asks)
    if (folder !== undefined) await onChange(folder)
  })
  return (
    <>
      <button
        type="button"
        className="chip"
        data-unset={value === undefined || undefined}
        title={value}
        aria-label={value === undefined ? empty : `Folder: ${value}`}
        disabled={pick.pending}
        onClick={() => void pick.run()}
      >
        {icon ? <Icon name="folder" /> : null}
        <span>
          {value === undefined
            ? empty
            : icon
              ? value.split("/").filter(Boolean).at(-1)
              : value}
        </span>
      </button>
      <Trouble of={pick.trouble} />
    </>
  )
}
