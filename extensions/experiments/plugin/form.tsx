/**
 * A form for a page in Nessa's frame. The frame's sandbox has no
 * `allow-forms`, so the browser drops a real form's submit before the page
 * hears of it; this one submits on its button and on Enter in a one-line
 * field.
 */
import type { KeyboardEvent, ReactNode } from "react"

export function PageForm({
  label,
  onSubmit,
  children,
}: {
  readonly label: string
  readonly onSubmit: () => void
  readonly children: ReactNode
}) {
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== "Enter" || event.nativeEvent.isComposing) return
    if (!(event.target instanceof HTMLInputElement)) return
    event.preventDefault()
    onSubmit()
  }
  return (
    <div role="form" aria-label={label} className="plugin-form" onKeyDown={onKeyDown}>
      {children}
    </div>
  )
}
