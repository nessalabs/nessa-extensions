/**
 * An open laptop holding on to a rented GPU, in the isometric style of Nessa's
 * empty pages. A piece covers what is behind it, so they go back to front.
 */
type Spot = readonly [x: number, y: number, z: number]

const to = ([x, y, z]: Spot): readonly [number, number] => [
  (x - y) * 10,
  (x + y) * 5 - z * 10,
]
const path = (spots: readonly Spot[]) =>
  spots
    .map((spot) =>
      to(spot)
        .map((each) => each.toFixed(1))
        .join(","),
    )
    .join(" ")

/** The outline of a rounded rectangle, from a corner and its size. */
function rounded(
  [left, top]: readonly [number, number],
  [width, height]: readonly [number, number],
  radius: number,
): readonly (readonly [number, number])[] {
  const middles = [
    [left + width - radius, top + height - radius],
    [left + radius, top + height - radius],
    [left + radius, top + radius],
    [left + width - radius, top + radius],
  ] as const
  return middles.flatMap(([x, y], corner) =>
    Array.from({ length: 5 }, (_, step) => {
      const angle = ((corner + step / 4) * Math.PI) / 2
      return [x + radius * Math.cos(angle), y + radius * Math.sin(angle)] as const
    }),
  )
}

/** Whether a side is turned to the one who looks. */
function seen(corners: readonly Spot[], face: readonly Spot[]): boolean {
  const area = (spots: readonly Spot[]) =>
    spots.reduce((sum, spot, index) => {
      const [x, y] = to(spot)
      const [nextX, nextY] = to(spots[(index + 1) % spots.length] ?? spot)
      return sum + x * nextY - nextX * y
    }, 0)
  return area(corners) * area(face) < -1e-6
}

/** A flat piece: the face that is seen in full, and how far it reaches behind that. */
function Piece({ face, back }: { readonly face: readonly Spot[]; readonly back: Spot }) {
  const behind = ([x, y, z]: Spot): Spot => [x + back[0], y + back[1], z + back[2]]
  const sides = face.flatMap((from, index) => {
    const next = face[(index + 1) % face.length] ?? from
    const corners = [from, next, behind(next), behind(from)]
    return seen(corners, face) ? [corners] : []
  })
  const ink = {
    fill: "currentColor",
    stroke: "currentColor",
    strokeOpacity: 0.5,
    strokeWidth: 0.9,
    strokeLinejoin: "round",
  } as const
  return (
    <>
      {/* The outline of all sides, drawn first, so that only its outer half stays. */}
      {sides.map((corners, index) => (
        <polygon key={index} points={path(corners)} {...ink} />
      ))}
      {sides.map((corners, index) => (
        <g key={index}>
          <polygon points={path(corners)} fill="var(--pop)" />
          <polygon points={path(corners)} fill="currentColor" fillOpacity={0.12} />
        </g>
      ))}
      <polygon points={path(face)} fill="var(--pop)" />
      <polygon points={path(face)} {...ink} fillOpacity={0.2} />
    </>
  )
}

/** One that lies on the ground. */
const Slab = ({
  from: [x, y, z],
  size: [width, depth, height],
}: {
  readonly from: Spot
  readonly size: Spot
}) => (
  <Piece
    face={rounded([x, y], [width, depth], 0.4).map(([a, b]) => [a, b, z + height])}
    back={[0, 0, -height]}
  />
)

function Line({
  spots,
  dashed = false,
}: {
  readonly spots: readonly Spot[]
  readonly dashed?: boolean
}) {
  return (
    <polyline
      points={path(spots)}
      fill="none"
      stroke="currentColor"
      strokeOpacity={0.7}
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeDasharray={dashed ? "3 4" : undefined}
    />
  )
}

const ring = (x: number, y: number, z: number, radius: number): readonly Spot[] =>
  Array.from({ length: 33 }, (_, step) => {
    const angle = (step / 16) * Math.PI
    return [x + radius * Math.cos(angle), y + radius * Math.sin(angle), z]
  })

export function OpenArt() {
  return (
    <svg
      className="open-art"
      viewBox="-40 -40 194 90"
      aria-hidden="true"
      focusable="false"
    >
      <Slab from={[5.8, -5.4, 0]} size={[4, 4, 1.1]} />
      <Line spots={ring(7.8, -3.4, 1.1, 1.3)} />
      <Line spots={ring(7.8, -3.4, 1.1, 0.35)} />
      <Line
        dashed
        spots={[
          [5.4, 1.7, 0],
          [7.8, 1.7, 0],
          [7.8, -1.1, 0],
        ]}
      />
      <g className="open">
        <Piece
          face={rounded([0, 0.1], [5, 3.6], 0.4).map(([x, z]) => [x, 0.25, z])}
          back={[0, -0.25, 0]}
        />
        <Line
          spots={[
            [0.9, 0.25, 2.7],
            [3.6, 0.25, 2.7],
          ]}
        />
        <Line
          spots={[
            [0.9, 0.25, 1.9],
            [2.6, 0.25, 1.9],
          ]}
        />
        <Slab from={[0, 0.25, 0]} size={[5, 3.3, 0.3]} />
        <Line
          spots={[
            [1.9, 2.9, 0.3],
            [3.1, 2.9, 0.3],
          ]}
        />
      </g>
    </svg>
  )
}
