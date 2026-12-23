/**
 * A small page an agent wrote, drawing what a run did. It is somebody else's
 * code, so it gets a frame of its own inside this one: an opaque origin with
 * scripts and nothing else. It can't reach this page, its records or the
 * network; it is handed one run as data, and only says how tall it is.
 */
import { useEffect, useMemo, useRef, useState } from "react"

import type { Piece } from "../notebook.ts"
import { written, type Experiment, type Run } from "../view.ts"
import { Face } from "./parts.tsx"

const inks = [
  "--bg",
  "--fg",
  "--ink2",
  "--ink3",
  "--soft",
  "--soft2",
  "--line",
  "--good",
  "--bad",
  "--warn",
  "--c1",
  "--c2",
  "--c3",
  "--c4",
] as const

const most = 900

/** JSON that can stand in a script: it holds no `<`, so it can't end the script. */
const inScript = (value: unknown) => JSON.stringify(value).replaceAll("<", "\\u003c")

/** The piece as a page of its own, with the run it draws. */
export function pageOf(
  html: string,
  run: unknown,
  look: { readonly dark: boolean; readonly inks: Readonly<Record<string, string>> },
): string {
  const colours = Object.entries(look.inks)
    .map(([name, value]) => `${name}:${value.replace(/[<>{};]/g, "")}`)
    .join(";")
  return `<!doctype html><html><head><meta charset="utf-8"><style>:root{color-scheme:${look.dark ? "dark" : "light"};${colours}}*{box-sizing:border-box}html,body{margin:0;background:transparent;overflow:hidden}body{color:var(--fg);font:400 14px/1.5 ui-sans-serif,system-ui,sans-serif;overflow-wrap:break-word}svg,img,canvas{max-width:100%}</style><script>const run=${inScript(run)};addEventListener("load",()=>{const say=()=>parent.postMessage({height:Math.ceil(document.body.getBoundingClientRect().height)},"*");new ResizeObserver(say).observe(document.body);say()})</script></head><body>${html}</body></html>`
}

function look() {
  const { body } = document
  const styles = getComputedStyle(body)
  return {
    dark: body.dataset.nessaMode === "dark",
    inks: Object.fromEntries(inks.map((name) => [name, styles.getPropertyValue(name)])),
  }
}

/** The look a piece is drawn in, kept to the page's as it changes. */
function useLook() {
  const [now, setNow] = useState(look)
  useEffect(() => {
    const themed = new MutationObserver(() => setNow(look()))
    themed.observe(document.body, { attributeFilter: ["data-nessa-mode", "style"] })
    return () => themed.disconnect()
  }, [])
  return now
}

function Frame({
  title,
  html,
  run,
}: {
  readonly title: string
  readonly html: string
  readonly run: unknown
}) {
  const ref = useRef<HTMLIFrameElement>(null)
  const [height, setHeight] = useState(120)
  const looks = useLook()
  const said = JSON.stringify(run)
  const page = useMemo(() => pageOf(html, JSON.parse(said), looks), [html, said, looks])
  useEffect(() => {
    const heard = (event: MessageEvent<unknown>) => {
      if (event.source !== ref.current?.contentWindow) return
      const height = (event.data as { readonly height?: unknown } | null)?.height
      if (typeof height === "number" && Number.isFinite(height))
        setHeight(Math.max(24, Math.min(most, height)))
    }
    window.addEventListener("message", heard)
    return () => window.removeEventListener("message", heard)
  }, [])
  return (
    <iframe
      ref={ref}
      className="piece"
      title={title}
      sandbox="allow-scripts"
      srcDoc={page}
      style={{ height }}
    />
  )
}

/** Runs side by side, each drawn by the same piece. Nothing stands for the start. */
export function Sides({
  experiment,
  piece,
  runs,
}: {
  readonly experiment: Experiment
  readonly piece: Piece
  readonly runs: readonly (Run | undefined)[]
}) {
  const { metric, start, entry } = experiment
  return (
    <div className="sides" style={{ "--n": runs.length } as React.CSSProperties}>
      {runs.map((run) => {
        const score = run === undefined ? start : run.score
        const saw = run === undefined ? entry.plan?.baseline?.saw : run.written.saw
        const name = run === undefined ? "At the start" : `Run ${run.n}`
        return (
          <figure key={run?.n ?? 0} className="side">
            <h3>
              <b>{name}</b>
              {score === undefined || metric === undefined ? null : (
                <span className="num">{written(metric, score)}</span>
              )}
            </h3>
            {saw === undefined ? (
              <p className="sub">
                {run === undefined
                  ? "Nothing was kept from the start."
                  : "This run kept nothing to show."}
              </p>
            ) : (
              <Frame
                title={`${piece.name}: ${name}`}
                html={piece.html}
                run={{ number: run?.n ?? 0, name: run?.title ?? "The start", score, saw }}
              />
            )}
          </figure>
        )
      })}
    </div>
  )
}

/** Every piece the agents made, drawing `runs`. */
export function Pieces({
  experiment,
  runs,
  more,
}: {
  readonly experiment: Experiment
  readonly runs: readonly (Run | undefined)[]
  readonly more?: React.ReactNode
}) {
  const { pieces, plan } = experiment.entry
  const any = runs.some((run) =>
    run === undefined ? plan?.baseline?.saw !== undefined : run.written.saw !== undefined,
  )
  if (!any) return null
  return (
    <>
      {pieces.slice(0, 4).map((piece, index) => {
        const by = experiment.members.find((each) => each.name === piece.by)
        return (
          <section key={piece.id} className="card">
            <div className="cardhead">
              <h2>{piece.name}</h2>
              {index === 0 ? more : null}
            </div>
            <Sides experiment={experiment} piece={piece} runs={runs} />
            <details className="made">
              <summary>
                <Face name={piece.by ?? ""} leads={by?.leads ?? true} size={18} />
                How this was made
              </summary>
              <p className="sub">
                {piece.by ?? "An agent"} wrote this small piece of HTML once. Each run
                keeps what it saw, and the same piece draws the start, any run, and any
                runs side by side.
              </p>
              <pre className="code">{piece.html}</pre>
            </details>
          </section>
        )
      })}
    </>
  )
}
