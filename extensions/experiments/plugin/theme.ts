/**
 * Nessa's look, followed. Nessa keeps its tokens in the page's `:root`, in a
 * style of its own in the head. The defaults sit in a cascade layer
 * (`app/tokens.css`), so what Nessa writes wins; the page holds the result on
 * `body`, where the dark defaults also apply for the tokens Nessa does not
 * send, such as the chart's.
 */
import type { Nessa } from "./host.ts"

/** The tokens both Nessa and this page name. */
const shared = [
  "--background",
  "--foreground",
  "--muted-foreground",
  "--border",
  "--nessa-font-sans",
] as const

export function followTheme(
  nessa: Pick<Nessa, "theme">,
  { body, head, documentElement }: Document,
): void {
  const wear = () => {
    body.dataset.nessaMode = nessa.theme
    body.style.colorScheme = nessa.theme
    const written = getComputedStyle(documentElement)
    for (const name of shared) {
      const value = written.getPropertyValue(name)
      if (value.trim() !== "") body.style.setProperty(name, value)
    }
  }
  wear()
  // Nessa rewrites its style there when the theme or a token changes.
  new MutationObserver(wear).observe(head, {
    childList: true,
    characterData: true,
    subtree: true,
  })
}
