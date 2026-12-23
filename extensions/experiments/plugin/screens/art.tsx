/**
 * The light on an experiment's card: a soft bloom seen through a sheet of
 * shaped glass, one look for each experiment. It rises as the experiment gets
 * closer to its goal. One WebGL context draws every card in turn; without
 * WebGL the card keeps its plain surface.
 */
import { useEffect, useRef } from "react"

interface Look {
  /** Ribs, rings or streaks. */
  readonly glass: 0 | 1 | 2
  readonly colors: readonly [string, string, string, string, string]
}

const looks: readonly Look[] = [
  { glass: 0, colors: ["#2f6bff", "#7aa8ff", "#21c7b7", "#f7a072", "#5b4be0"] },
  { glass: 1, colors: ["#ff7a45", "#ffb36b", "#c23f7d", "#5a3fb8", "#ffd9a0"] },
  { glass: 2, colors: ["#0fae8e", "#8fe3c0", "#2b7fd6", "#e8f6a8", "#0b6f7d"] },
  { glass: 0, colors: ["#1fa2a8", "#7fd6c8", "#2868c9", "#c6e8a0", "#174a7a"] },
  { glass: 2, colors: ["#e25b8f", "#ffb0a0", "#7a49c9", "#ffd7b8", "#5b2f8f"] },
  { glass: 1, colors: ["#6a4ce2", "#a99bf5", "#2f8fe8", "#f2c2e6", "#3a2a8c"] },
  { glass: 1, colors: ["#e8a020", "#ffd98a", "#d6582c", "#fff0c2", "#8a4a1c"] },
  { glass: 0, colors: ["#3f8f4a", "#a8d88a", "#1f6f7a", "#f0e0a0", "#245a3a"] },
  { glass: 2, colors: ["#a86a4a", "#d8a88a", "#6a5a7a", "#e8d0b8", "#584a50"] },
]

function seedOf(id: string): number {
  let sum = 7
  for (const character of id) sum = (sum * 33 + (character.codePointAt(0) ?? 0)) % 99_991
  return sum
}

const vertex = "attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}"
const fragment = `precision highp float;
uniform vec2 R;uniform float T,G,P,S;uniform vec3 C[5],B,M;
float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
vec3 field(vec2 u,float a){vec3 s=vec3(0.);float w=0.;
 for(int i=0;i<5;i++){float k=float(i);vec2 c=vec2(.5+sin(T*(.7+k*.13)+k*1.7)*.44,mix(-.06,.44,P)+cos(T*(.6+k*.11)+k*2.3)*.26);
  vec2 d=(u-c)*vec2(a,1.);float r=.36+.08*sin(T*1.3+k*2.);float g=exp(-dot(d,d)/(r*r));s+=C[i]*g;w+=g;}
 vec3 m=s/max(w,.001);return mix(B,m,clamp(w*1.05,0.,1.)*mix(.62,.95,P));}
void main(){vec2 u=gl_FragCoord.xy/R;float a=R.x/R.y;vec2 q=u;float lit=0.;
 if(G<.5){float n=floor(R.x/S/17.)+.5;float f=fract(u.x*n);float b=f-.5;q.x=u.x+b*b*b*1.1-b*.1;q.y+=b*b*.42;lit=smoothstep(.86,1.,f)*.5-smoothstep(.16,0.,f)*.4;}
 else if(G<1.5){vec2 o=(u-vec2(.78,1.06))*vec2(a,1.);float l=length(o);float f=fract(l*9.5);float b=f-.5;q+=normalize(o+.0001)*vec2(1./a,1.)*(b*b*b*.9-b*.1);lit=smoothstep(.88,1.,f)*.5-smoothstep(.14,0.,f)*.36;}
 else{float s=(u.x*a*.55+u.y)*8.+sin(u.x*5.+T*.6)*.5;float f=fract(s);float b=f-.5;q+=vec2(.55,1.)*(b*b*b*.8-b*.08);lit=smoothstep(.86,1.,f)*.46-smoothstep(.16,0.,f)*.34;}
 vec3 c=field(q,a);float lum=dot(c,vec3(.3,.6,.1));
 c+=lit*(.07+lum*.26);
 vec2 m=(u-M.xy)*vec2(a,1.);c+=exp(-dot(m,m)/.05)*.2*M.z*(1.+lit);
 c+=(h(gl_FragCoord.xy)-.5)*.045;
 gl_FragColor=vec4(clamp(c,0.,1.),1.);}`

const channels = (color: string) =>
  [1, 3, 5].map((at) => parseInt(color.slice(at, at + 2), 16) / 255)

/** In the dark the unlit glass keeps the experiment's own colour, so the whole card stands off the page. */
function unlit(look: Look, dark: boolean): readonly number[] {
  if (!dark) return [0.93, 0.935, 0.95]
  const all = look.colors.map(channels)
  return [0, 1, 2].map(
    (k) =>
      0.075 + (0.2 * all.reduce((sum, each) => sum + (each[k] ?? 0), 0)) / all.length,
  )
}

interface Card {
  readonly canvas: HTMLCanvasElement
  readonly look: Look
  readonly at: number
  progress: number
  over: number
  glow: number
  x: number
  y: number
}

interface Studio {
  readonly canvas: HTMLCanvasElement
  readonly gl: WebGLRenderingContext
  readonly uniform: (name: string) => WebGLUniformLocation | null
}

let studio: Studio | null | undefined
const cards = new Set<Card>()
let frame = 0
let last = 0

function opened(): Studio | null {
  if (studio !== undefined) return studio
  studio = null
  const canvas = document.createElement("canvas")
  const gl = canvas.getContext("webgl", { preserveDrawingBuffer: true, antialias: false })
  const program = gl?.createProgram()
  if (gl == null || program == null) return studio
  for (const [kind, source] of [
    [gl.VERTEX_SHADER, vertex],
    [gl.FRAGMENT_SHADER, fragment],
  ] as const) {
    const shader = gl.createShader(kind)
    if (shader === null) return studio
    gl.shaderSource(shader, source)
    gl.compileShader(shader)
    gl.attachShader(program, shader)
  }
  gl.linkProgram(program)
  if (gl.getProgramParameter(program, gl.LINK_STATUS) !== true) return studio
  gl.useProgram(program)
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
  const point = gl.getAttribLocation(program, "p")
  gl.enableVertexAttribArray(point)
  gl.vertexAttribPointer(point, 2, gl.FLOAT, false, 0, 0)
  const found = new Map<string, WebGLUniformLocation | null>()
  studio = {
    canvas,
    gl,
    uniform: (name) => {
      if (!found.has(name)) found.set(name, gl.getUniformLocation(program, name))
      return found.get(name) ?? null
    },
  }
  return studio
}

function draw({ canvas, gl, uniform }: Studio, card: Card, time: number): void {
  const scale = Math.min(window.devicePixelRatio || 1, 2)
  const width = Math.round(card.canvas.clientWidth * scale)
  const height = Math.round(card.canvas.clientHeight * scale)
  if (width === 0 || height === 0) return
  if (card.canvas.width !== width) card.canvas.width = width
  if (card.canvas.height !== height) card.canvas.height = height
  if (canvas.width < width) canvas.width = width
  if (canvas.height < height) canvas.height = height
  card.glow += (card.over - card.glow) * 0.12
  gl.viewport(0, 0, width, height)
  gl.uniform2f(uniform("R"), width, height)
  gl.uniform1f(uniform("S"), scale)
  gl.uniform1f(uniform("T"), card.at + time * 0.00022)
  gl.uniform1f(uniform("G"), card.look.glass)
  gl.uniform1f(uniform("P"), card.progress)
  gl.uniform3fv(uniform("C"), card.look.colors.flatMap(channels))
  gl.uniform3fv(
    uniform("B"),
    unlit(card.look, document.body.dataset.nessaMode === "dark"),
  )
  gl.uniform3f(uniform("M"), card.x, card.y, card.glow)
  gl.drawArrays(gl.TRIANGLES, 0, 3)
  card.canvas
    .getContext("2d")
    ?.drawImage(canvas, 0, canvas.height - height, width, height, 0, 0, width, height)
}

function loop(time: number): void {
  frame = requestAnimationFrame(loop)
  if (studio == null || time - last < 32) return
  last = time
  for (const card of cards) {
    const box = card.canvas.getBoundingClientRect()
    if (box.bottom > 0 && box.top < window.innerHeight) draw(studio, card, time)
  }
}

const still = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches

export function Art({
  id,
  progress,
  className = "",
}: {
  readonly id: string
  /** 0 to 1. */
  readonly progress: number
  readonly className?: string
}) {
  const ref = useRef<HTMLCanvasElement>(null)
  const card = useRef<Card | undefined>(undefined)
  useEffect(() => {
    if (card.current !== undefined) card.current.progress = progress
  }, [progress])
  useEffect(() => {
    const canvas = ref.current
    const found = opened()
    if (canvas === null || found === null) return undefined
    const seed = seedOf(id)
    const made: Card = {
      canvas,
      look: looks[seed % looks.length] ?? (looks[0] as Look),
      at: seed % 97,
      progress,
      over: 0,
      glow: 0,
      x: 0.5,
      y: 0.5,
    }
    card.current = made
    const on = canvas.closest("button") ?? canvas
    const moved = (event: Event) => {
      const box = canvas.getBoundingClientRect()
      const { clientX, clientY } = event as PointerEvent
      made.x = (clientX - box.left) / box.width
      made.y = 1 - (clientY - box.top) / box.height
      made.over = 1
    }
    const left = () => {
      made.over = 0
    }
    on.addEventListener("pointermove", moved)
    on.addEventListener("pointerleave", left)
    const themed = new MutationObserver(() => draw(found, made, 9_000))
    if (still()) {
      draw(found, made, 9_000)
      themed.observe(document.body, { attributeFilter: ["data-nessa-mode"] })
    } else {
      if (cards.size === 0) frame = requestAnimationFrame(loop)
      cards.add(made)
    }
    return () => {
      themed.disconnect()
      on.removeEventListener("pointermove", moved)
      on.removeEventListener("pointerleave", left)
      cards.delete(made)
      if (cards.size === 0) cancelAnimationFrame(frame)
    }
    // `progress` moves the light of the card that is there; only another
    // experiment is another card.
  }, [id])
  return <canvas ref={ref} className={`art ${className}`} aria-hidden="true" />
}
