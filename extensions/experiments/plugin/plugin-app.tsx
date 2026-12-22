/**
 * Experiments as a Nessa plugin: every experiment, one of them, a new one,
 * or the settings. The records are the only state kept; where the page is
 * open is this view's.
 */
import { useEffect, useMemo, useState, useSyncExternalStore } from "react"

import type { Schedule } from "../app/use-open-file.ts"
import { ExperimentPage } from "./experiment-page.tsx"
import { ListPage } from "./list-page.tsx"
import { NewPage } from "./new-page.tsx"
import { entries } from "./notebook.ts"
import { SettingsPage } from "./settings-page.tsx"
import { settingsKey, settingsOf } from "./settings.ts"
import type { Store } from "./store.ts"
import "../app/experiment.css"
import "./plugin.css"

type Place =
  | { readonly at: "list" }
  | { readonly at: "new" }
  | { readonly at: "settings" }
  | { readonly at: "experiment"; readonly id: string; readonly trouble?: string }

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

export function PluginApp({
  store,
  schedule,
}: {
  readonly store: Store
  readonly schedule: Schedule
}) {
  const { records, trouble } = useSyncExternalStore(store.subscribe, store.shown)
  const onScreen = useOnScreen()
  useEffect(() => (onScreen ? store.watch() : undefined), [onScreen, store])
  const [place, setPlace] = useState<Place>({ at: "list" })
  const all = useMemo(() => (records === undefined ? [] : entries(records)), [records])
  const settings = useMemo(
    () => (records === undefined ? undefined : settingsOf(records)),
    [records],
  )
  const open =
    place.at === "experiment" ? all.find((entry) => entry.id === place.id) : undefined
  // One that was here and is gone was deleted, by this window or another.
  const [seen, setSeen] = useState<string | undefined>()
  if (open !== undefined && seen !== open.id) setSeen(open.id)
  const toList = () => setPlace({ at: "list" })

  if (settings === undefined)
    return (
      <p className="app-status" role={trouble === undefined ? "status" : "alert"}>
        {trouble ?? "Loading experiments…"}
      </p>
    )
  const page = (() => {
    switch (place.at) {
      case "new":
        return (
          <NewPage
            settings={settings}
            onBack={toList}
            onCreate={async (made) => {
              const created = await store.create(made, settings)
              // Whoever went back meanwhile stays where they went.
              setPlace((now) =>
                now === place
                  ? {
                      at: "experiment",
                      id: created.id,
                      ...(created.trouble === undefined
                        ? {}
                        : { trouble: created.trouble }),
                    }
                  : now,
              )
            }}
          />
        )
      case "settings":
        return (
          <SettingsPage
            settings={settings}
            revision={records?.get(settingsKey)?.revision ?? 0}
            onSave={store.save}
            onBack={toList}
          />
        )
      case "experiment":
        if (open !== undefined)
          return (
            <ExperimentPage
              key={open.id}
              entry={open}
              startTrouble={place.trouble}
              schedule={schedule}
              onStart={() => store.start(open, settings)}
              onTell={() => store.tell(open)}
              onOpenChat={() => store.openChat(open)}
              onRemove={async () => {
                await store.remove(open)
                setPlace((now) => (now === place ? { at: "list" } : now))
              }}
              onBack={toList}
            />
          )
        return (
          <section className="plugin-page">
            <p className="plugin-muted" role="status">
              {place.id === seen
                ? "This experiment was deleted."
                : "Loading the experiment…"}
            </p>
            <button type="button" className="plugin-button" onClick={toList}>
              Back
            </button>
          </section>
        )
      case "list":
        return (
          <ListPage
            entries={all}
            onOpen={(id) => setPlace({ at: "experiment", id })}
            onNew={() => setPlace({ at: "new" })}
            onSettings={() => setPlace({ at: "settings" })}
          />
        )
    }
  })()
  return (
    <main className="plugin">
      {trouble === undefined ? null : (
        <p className="plugin-stale" role="status">
          What is shown may be out of date. {trouble}
        </p>
      )}
      {page}
    </main>
  )
}
