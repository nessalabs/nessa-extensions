/** The plugin page's entry: Nessa mounts this document in a sandboxed frame. */
import "../app/csp.ts"
import { createRoot } from "react-dom/client"

import { isCurrent } from "./host.ts"
import { PluginApp } from "./plugin-app.tsx"
import { experimentStore } from "./store.ts"
import { followTheme } from "./theme.ts"

const after = (ms: number, run: () => void) => {
  const id = setTimeout(run, ms)
  return () => clearTimeout(id)
}

const root = document.getElementById("root")
const { nessa } = window
if (root !== null && nessa !== undefined && isCurrent(nessa)) {
  followTheme(nessa, document)
  const clock = { now: () => Date.now(), after }
  const store = experimentStore(nessa, {
    ...clock,
    newId: () => crypto.randomUUID(),
  })
  createRoot(root).render(<PluginApp store={store} clock={clock} />)
} else if (root !== null) root.textContent = "Update Nessa to use Experiments."
