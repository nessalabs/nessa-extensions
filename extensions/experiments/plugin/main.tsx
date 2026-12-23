/** The plugin page's entry: Nessa mounts this document in a sandboxed frame. */
import "../app/csp.ts"
import { createRoot } from "react-dom/client"

import { connect } from "./host.ts"
import { PluginApp } from "./plugin-app.tsx"
import { experimentStore } from "./store.ts"
import { followTheme } from "./theme.ts"

const after = (ms: number, run: () => void) => {
  const id = setTimeout(run, ms)
  return () => clearTimeout(id)
}

const root = document.getElementById("root")
if (root !== null) {
  followTheme(window, window.parent)
  const clock = { now: () => Date.now(), after }
  const store = experimentStore(connect(window, window.parent), {
    ...clock,
    newId: () => crypto.randomUUID(),
  })
  createRoot(root).render(<PluginApp store={store} clock={clock} />)
}
