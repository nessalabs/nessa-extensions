/**
 * Nessa's look, followed. Nessa writes its theme and tokens into the page's
 * `:root` before the page's own styles, and says them again in
 * `nessa/host-context` when they change. This package's defaults sit in a
 * cascade layer (`plugin.css`), so what Nessa writes wins; the page holds the
 * result on `body`, where the dark defaults also apply for the tokens Nessa
 * does not send, such as the chart's.
 */

/** The tokens both Nessa and this page name. */
const shared = [
  "--background",
  "--foreground",
  "--muted-foreground",
  "--border",
  "--nessa-font-sans",
] as const

function apply(body: HTMLElement, theme: unknown, valueOf: (name: string) => unknown) {
  if (theme === "dark" || theme === "light") {
    body.dataset.nessaMode = theme
    body.style.colorScheme = theme
  }
  for (const name of shared) {
    const value = valueOf(name)
    if (typeof value === "string" && value.trim() !== "")
      body.style.setProperty(name, value)
  }
}

export function followTheme(self: Window, parent: Window): void {
  const { body, documentElement } = self.document
  const written = self.getComputedStyle(documentElement)
  apply(body, written.colorScheme, (name) => written.getPropertyValue(name))
  self.addEventListener("message", (event: MessageEvent<unknown>) => {
    const message = event.data as {
      method?: unknown
      params?: { theme?: unknown; tokens?: Readonly<Record<string, unknown>> }
    } | null
    if (event.source !== parent || message?.method !== "nessa/host-context") return
    const tokens = message.params?.tokens ?? {}
    apply(body, message.params?.theme, (name) =>
      Object.hasOwn(tokens, name) ? tokens[name] : undefined,
    )
  })
}
