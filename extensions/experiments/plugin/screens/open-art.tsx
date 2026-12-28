/**
 * An open laptop holding on to a rented GPU, in the isometric style of Nessa's
 * empty pages. A piece covers what is behind it, so they go back to front.
 */
type Spot = readonly [x: number, y: number, z: number]

const at = ([x, y, z]: Spot) =>
  `${((x - y) * 10).toFixed(1)},${((x + y) * 5 - z * 10).toFixed(1)}`
const path = (spots: readonly Spot[]) => spots.map(at).join(" ")

function Face({
  spots,
  shade,
}: {
  readonly spots: readonly Spot[]
  readonly shade: number
}) {
  return (
    <>
      <polygon points={path(spots)} fill="var(--pop)" />
      <polygon
        points={path(spots)}
        fill="currentColor"
        fillOpacity={shade}
        stroke="currentColor"
        strokeOpacity={0.5}
        strokeWidth={0.9}
        strokeLinejoin="round"
      />
    </>
  )
}

/** A box, of which the front, the right side and the top can be seen. */
function Box({
  from: [x, y, z],
  size: [width, depth, height],
}: {
  readonly from: Spot
  readonly size: Spot
}) {
  const [right, front, top] = [x + width, y + depth, z + height]
  return (
    <>
      <Face
        shade={0.07}
        spots={[
          [x, front, z],
          [right, front, z],
          [right, front, top],
          [x, front, top],
        ]}
      />
      <Face
        shade={0.16}
        spots={[
          [right, y, z],
          [right, front, z],
          [right, front, top],
          [right, y, top],
        ]}
      />
      <Face
        shade={0.2}
        spots={[
          [x, y, top],
          [right, y, top],
          [right, front, top],
          [x, front, top],
        ]}
      />
    </>
  )
}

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
      <Box from={[5.8, -5.4, 0]} size={[4, 4, 1.1]} />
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
        <Box from={[0, 0, 0]} size={[5, 0.25, 3.7]} />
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
        <Box from={[0, 0.25, 0]} size={[5, 3.3, 0.3]} />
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
