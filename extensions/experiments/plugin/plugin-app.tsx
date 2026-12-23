/**
 * Experiments as a Nessa plugin: every experiment, one of them, a new one,
 * or the settings. The records are the only state kept; where the page is
 * open is this view's.
 */
import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react"

import { entries } from "./notebook.ts"
import { ExperimentScreen } from "./screens/experiment.tsx"
import { ListScreen } from "./screens/list.tsx"
import { Back } from "./screens/parts.tsx"
import type { Inside, Place } from "./screens/place.ts"
import { SettingsScreen } from "./screens/settings.tsx"
import { NewScreen, SetupScreen } from "./screens/setup.tsx"
import { settingsKey, settingsOf, type Layout } from "./settings.ts"
import { firstShelf } from "./shelf.ts"
import type { Store } from "./store.ts"
import { experimentOf } from "./view.ts"
import "./look.css"

/** Whether the page is on screen, so what nobody sees asks for nothing. */
function useOnScreen(): boolean {
  return useSyncExternalStore(
    (listener) => {
      document.addEventListener("visibilitychange", listener)
      return () => document.removeEventListener("visibilitychange", listener)
    },
    () => document.visibilityState === "visible",
  )
}

export interface Clock {
  now(): number
  after(ms: number, run: () => void): () => void
}

/** The time, moved on often enough for what is counted in minutes. */
function useNow(clock: Clock, onScreen: boolean): number {
  const [now, setNow] = useState(clock.now)
  useEffect(() => {
    if (!onScreen) return undefined
    let cancel: () => void
    const tick = () => {
      setNow(clock.now())
      cancel = clock.after(5_000, tick)
    }
    tick()
    return () => cancel()
  }, [clock, onScreen])
  return now
}

export function PluginApp({
  store,
  clock,
}: {
  readonly store: Store
  readonly clock: Clock
}) {
  const { records, chats, trouble, stuck } = useSyncExternalStore(
    store.subscribe,
    store.shown,
  )
  const onScreen = useOnScreen()
  useEffect(() => (onScreen ? store.watch() : undefined), [onScreen, store])
  const now = useNow(clock, onScreen)
  const [trail, setTrail] = useState<readonly Place[]>([{ at: "list" }])
  const place: Place = trail.at(-1) ?? { at: "list" }
  /** Why a new experiment's agent was not told, by the experiment. */
  const [untold, setUntold] = useState<ReadonlyMap<string, string>>(new Map())
  const [shelf, setShelf] = useState(firstShelf)
  /** The layout picked here, shown at once and kept with the settings. */
  const [picked, setPicked] = useState<Layout | undefined>()
  const keeping = useRef(Promise.resolve())
  const experiments = useMemo(
    () =>
      records === undefined
        ? []
        : entries(records).map((entry) => experimentOf(entry, chats, now)),
    [records, chats, now],
  )
  const settings = useMemo(
    () => (records === undefined ? undefined : settingsOf(records)),
    [records],
  )
  const open =
    place.at === "experiment"
      ? experiments.find((each) => each.entry.id === place.id)
      : undefined
  // One that was here and is gone was deleted, by this window or another.
  const [seen, setSeen] = useState<string | undefined>()
  if (open !== undefined && seen !== open.entry.id) setSeen(open.entry.id)

  const to = (next: Place) => setTrail((held) => [...held.slice(-30), next])
  const toList = () => setTrail([{ at: "list" }])
  const back = () => setTrail((held) => (held.length > 1 ? held.slice(0, -1) : held))
  const pick = (layout: Layout) => {
    setPicked(layout)
    // One after the other, each over what is there then. One that can't be
    // kept is still shown here; only the next visit starts from the old one.
    keeping.current = keeping.current
      .then(async () => {
        const held = store.shown().records
        if (held === undefined) return
        await store.save(
          { ...settingsOf(held), layout },
          held.get(settingsKey)?.revision ?? 0,
        )
      })
      .catch(() => undefined)
  }
  const spot = JSON.stringify(place)
  useLayoutEffect(() => {
    window.scrollTo(0, 0)
  }, [spot])

  if (settings === undefined)
    return (
      <p className="loading" role={trouble === undefined ? "status" : "alert"}>
        {trouble ?? "Loading experiments…"}
      </p>
    )

  const page = (() => {
    switch (place.at) {
      case "new":
        return (
          <NewScreen
            settings={settings}
            onBack={toList}
            onCreate={async (made) => {
              const created = await store.create(made, settings)
              if (created.trouble !== undefined)
                setUntold((held) => new Map(held).set(created.id, created.trouble ?? ""))
              // Whoever went back meanwhile stays where they went.
              setTrail((held) =>
                held.at(-1) === place
                  ? [
                      { at: "list" },
                      { at: "experiment", id: created.id, inside: { at: "overview" } },
                    ]
                  : held,
              )
            }}
          />
        )
      case "settings":
        return (
          <SettingsScreen
            settings={settings}
            revision={records?.get(settingsKey)?.revision ?? 0}
            onSave={store.save}
            onBack={toList}
          />
        )
      case "experiment": {
        if (open === undefined)
          return (
            <section className="view">
              <Back to="Experiments" onBack={toList} />
              <p className="sub" role="status">
                {place.id === seen
                  ? "This experiment was deleted."
                  : "Loading the experiment…"}
              </p>
            </section>
          )
        const { entry } = open
        if (
          entry.about.step !== undefined &&
          !entry.broken &&
          entry.about.ended === undefined
        )
          return (
            <SetupScreen
              key={entry.id}
              experiment={open}
              settings={settings}
              trouble={untold.get(entry.id)}
              on={{
                back: toList,
                start: () => store.start(entry, settings),
                choose: (helpers) => store.choose(entry, helpers),
                rentals: store.rentals,
                plan: (limits, place) => store.plan(entry, limits, place),
                step: (step) => store.back(entry, step),
                answer: (answers) => store.answer(entry, answers),
                changePlan: (part, text) => store.changePlan(entry, part, text),
                approve: () => store.approve(entry),
                openChat: () => store.openChat(entry.about.chat),
                remove: async () => {
                  await store.remove(entry)
                  toList()
                },
              }}
            />
          )
        return (
          <ExperimentScreen
            key={entry.id}
            experiment={open}
            now={now}
            inside={place.inside}
            go={(inside: Inside) => to({ at: "experiment", id: entry.id, inside })}
            onList={toList}
            onBack={back}
            store={store}
          />
        )
      }
      case "list":
        return (
          <ListScreen
            experiments={experiments}
            now={now}
            state={shelf}
            layout={picked ?? settings.layout ?? "grid"}
            onState={setShelf}
            onLayout={pick}
            onOpen={(id) => to({ at: "experiment", id, inside: { at: "overview" } })}
            onNew={() => to({ at: "new" })}
            onSettings={() => to({ at: "settings" })}
          />
        )
    }
  })()
  return (
    <main className="plugin">
      {trouble === undefined ? null : (
        <p className="stale" role="status">
          What is shown may be out of date. {trouble}
        </p>
      )}
      {open === undefined || !stuck.has(open.entry.id) ? null : (
        <p className="stale" role="status">
          {stuck.get(open.entry.id)}
        </p>
      )}
      {page}
    </main>
  )
}
