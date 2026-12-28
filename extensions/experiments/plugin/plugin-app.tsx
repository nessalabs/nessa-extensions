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

import { entries, type Entry } from "./notebook.ts"
import { ExperimentScreen } from "./screens/experiment.tsx"
import { ListScreen } from "./screens/list.tsx"
import { NewScreen } from "./screens/new.tsx"
import { Back } from "./screens/parts.tsx"
import type { Inside, Place } from "./screens/place.ts"
import { SettingsScreen } from "./screens/settings.tsx"
import { SetupScreen } from "./screens/setup.tsx"
import { settingsOf, type Layout } from "./settings.ts"
import { firstShelf } from "./shelf.ts"
import { titleOf, type NewExperiment, type Store } from "./store.ts"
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

/** The one place that is not an experiment and has a tab of its own. */
const settingsTab = "settings"

/** What a tab shows, by what it was opened at: the list, when at nothing. */
function placeAt(at: string | undefined): Place {
  if (at === undefined) return { at: "list" }
  if (at === settingsTab) return { at: "settings" }
  return { at: "experiment", id: at, inside: { at: "overview" } }
}

export function PluginApp({
  store,
  clock,
  newId,
  at,
}: {
  readonly store: Store
  readonly clock: Clock
  readonly newId: () => string
  /** The place this page was opened at in a tab of its own. */
  readonly at?: string | undefined
}) {
  const { records, chats, trouble, stuck } = useSyncExternalStore(
    store.subscribe,
    store.shown,
  )
  const onScreen = useOnScreen()
  useEffect(() => (onScreen ? store.watch() : undefined), [onScreen, store])
  const now = useNow(clock, onScreen)
  const [trail, setTrail] = useState<readonly Place[]>([placeAt(at)])
  const place: Place = trail.at(-1) ?? placeAt(at)
  /** Why a new experiment's agent was not told, by the experiment. */
  const [untold, setUntold] = useState<ReadonlyMap<string, string>>(new Map())
  /** The experiments whose agents are being told of them. */
  const [making, setMaking] = useState<ReadonlySet<string>>(new Set())
  const [shelf, setShelf] = useState(firstShelf)
  /** The layout picked here, shown at once and kept with the settings. */
  const [picked, setPicked] = useState<Layout | undefined>()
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

  const showing = useRef(place)
  useEffect(() => {
    showing.current = place
  })
  const to = (next: Place) => setTrail((held) => [...held.slice(-30), next])
  /** Back to the list, only where a place could not have a tab of its own. */
  const toList = at === undefined ? () => setTrail([{ at: "list" }]) : undefined
  /** Opens a place in its own tab, or here where Nessa has no tabs for it. */
  const show = async (where: string, title: string) => {
    if (!(await store.openTab(where, title))) setTrail([{ at: "list" }, placeAt(where)])
  }
  /** An experiment as it is kept now, for what is done after waiting. */
  const latest = (entry: Entry) => {
    const held = store.shown().records
    const all = held === undefined ? [] : entries(held)
    return all.find((each) => each.id === entry.id) ?? entry
  }
  const back = () => setTrail((held) => (held.length > 1 ? held.slice(0, -1) : held))
  const pick = (layout: Layout) => {
    setPicked(layout)
    // One that can't be kept is still shown here; only the next visit starts from the old one.
    void store.prefer({ layout }).catch(() => undefined)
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

  const asking = {
    settings,
    onModel: store.pickModel,
    onFolder: store.pickFolder,
    onRentals: store.rentals,
    onConnect: store.connect,
  }
  const create = async (made: NewExperiment, id: string) => {
    const from = place
    setMaking((held) => new Set(held).add(id))
    const created = await store
      .create(made, settings, id)
      .finally(() =>
        setMaking((held) => new Set([...held].filter((each) => each !== id))),
      )
    if (created.trouble !== undefined)
      setUntold((held) => new Map(held).set(created.id, created.trouble ?? ""))
    // Whoever went elsewhere meanwhile stays there.
    if (showing.current !== from) return
    // Only this page knows why it failed: a tab of its own would not say it.
    if (created.trouble === undefined) await show(id, titleOf(made.goal))
    else setTrail([...(at === undefined ? [{ at: "list" } as const] : []), placeAt(id)])
  }
  const page = (() => {
    switch (place.at) {
      case "settings":
        return (
          <SettingsScreen
            settings={settings}
            after={clock.after}
            onModel={store.pickModel}
            onChange={store.prefer}
            onBack={toList}
          />
        )
      case "experiment": {
        if (open === undefined && place.id === seen)
          return (
            <section className="view">
              {toList === undefined ? null : <Back to="Experiments" onBack={toList} />}
              <p className="sub" role="status">
                This experiment was deleted.
              </p>
            </section>
          )
        if (open === undefined)
          return (
            <NewScreen
              key={place.id}
              {...asking}
              onBack={toList}
              onCreate={(made) => create(made, place.id)}
            />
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
              trouble={untold.get(entry.id)}
              starting={making.has(entry.id)}
              after={clock.after}
              on={{
                back: toList,
                start: () => store.start(entry, settings),
                choose: (choices) => store.choose(entry, choices),
                moveTo: (folder) => store.moveTo(latest(entry), folder),
                model: store.pickModel,
                folder: store.pickFolder,
                rentals: store.rentals,
                connect: store.connect,
                plan: () => store.plan(entry),
                answer: (answers) => store.answer(latest(entry), answers),
                changePlan: (text) => store.changePlan(entry, text),
                openPlan: () => store.openPlan(entry),
                approve: (shown) => store.approve(latest(entry), shown),
                openChat: () => store.openChat(entry.about.chat),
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
        if (experiments.length === 0)
          return (
            <NewScreen
              {...asking}
              first
              onSettings={() => void show(settingsTab, "Settings")}
              onCreate={(made) => create(made, newId())}
            />
          )
        return (
          <ListScreen
            experiments={experiments}
            now={now}
            state={shelf}
            layout={picked ?? settings.layout ?? "grid"}
            onState={setShelf}
            onLayout={pick}
            onOpen={(id) =>
              void show(
                id,
                experiments.find((each) => each.entry.id === id)?.entry.about.title ?? "",
              )
            }
            onNew={() => void show(newId(), "New experiment")}
            onSettings={() => void show(settingsTab, "Settings")}
            onRemove={(entry) => store.remove(latest(entry))}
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
