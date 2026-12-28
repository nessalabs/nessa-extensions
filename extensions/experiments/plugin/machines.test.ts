import { describe, expect, it } from "vitest"

import {
  costSoFar,
  gpuModels,
  gpuModelsAt,
  gpuShapes,
  modelOf,
  pick,
  placeWords,
  rentalsOf,
  suggested,
  type Cloud,
  type Machine,
} from "./machines.ts"
import { choiceOf, pickedOf } from "./screens/where.tsx"

const accounts = {
  items: [
    { cloud: "boat", connected: true, endsMachinesItself: true },
    { cloud: "modal", connected: false, endsMachinesItself: true },
    { cloud: "lambda", connected: true, endsMachinesItself: false },
    { cloud: "new-one", connected: true, endsMachinesItself: true },
  ],
}
const prices = {
  checkedOn: "2026-12-23",
  items: [
    {
      cloud: "boat",
      shape: "small",
      gpus: 0,
      cpus: 2,
      memoryGib: 4,
      microsPerHour: 20_000,
    },
    {
      cloud: "boat",
      shape: "default",
      gpus: 0,
      cpus: 4,
      memoryGib: 8,
      microsPerHour: 40_000,
    },
    { cloud: "modal", shape: "A10x1", gpu: "A10", gpus: 1, microsPerHour: 1_100_000 },
    { cloud: "modal", shape: "H100x1", gpu: "H100", gpus: 1, microsPerHour: 3_950_000 },
    {
      cloud: "lambda",
      shape: "gpu_1x_a10",
      gpu: "A10",
      gpus: 1,
      microsPerHour: 1_290_000,
    },
    { cloud: "lambda", shape: "gpu_1x_old", gpu: "A6000", gpus: 1, microsPerHour: 1 },
    { cloud: "new-one", shape: "x", gpus: 0, microsPerHour: 1 },
  ],
}
const offers = new Map<Cloud, unknown>([
  [
    "lambda",
    {
      items: [
        {
          shape: "gpu_1x_a10",
          gpu: "A10 (24 GB PCIe)",
          gpus: 1,
          centsPerHour: 75,
          regions: ["west"],
        },
        {
          shape: "gpu_1x_h100",
          gpu: "H100 (80 GB)",
          gpus: 1,
          centsPerHour: 329,
          regions: [],
        },
      ],
    },
  ],
])
const rentals = rentalsOf(accounts, prices, offers)
const why = "It is long."

describe("what can be rented", () => {
  it("takes a connected account's own offers over the public list", () => {
    expect(gpuModels(rentals)).toEqual(["A10", "H100"])
    expect(gpuShapes(rentals, "lambda", "A10")).toMatchObject([
      { rate: 0.75, room: true },
    ])
    expect(gpuShapes(rentals, "lambda", "H100")).toMatchObject([
      { rate: 3.29, room: false },
    ])
    expect(rentals.shapes.some((each) => each.shape === "gpu_1x_old")).toBe(false)
    expect([...rentals.connected]).toEqual(["boat", "lambda"])
  })

  it("has no prices, and still works, when nothing it reads makes sense", () => {
    expect(rentalsOf("?", { items: 3 }, new Map([["lambda", null]]))).toEqual({
      allowed: true,
      connected: new Set(),
      endsItself: new Set(),
      shapes: [],
      checkedOn: undefined,
    })
  })

  it("knows a GPU however its provider writes it", () => {
    expect(modelOf("A100-80GB")).toBe("A100")
    expect(modelOf("NVIDIA GH200 (96 GB)")).toBe("GH200")
    expect(modelOf("Something new")).toBe("SOMETHING NEW")
  })
})

describe("the place an experiment gets", () => {
  it("is what the lead suggests until the person picks", () => {
    const asked = { where: "boat", size: "Small", hours: 6, why } as const
    expect(pickedOf({}, rentals, asked).place).toEqual({
      cloud: "boat",
      shape: "small",
      what: "2 CPUs, 4 GB",
      hours: 6,
      rate: 0.02,
    })
    expect(pickedOf({ kind: "here" }, rentals, asked).place).toBeUndefined()
    expect(pickedOf({}, rentals, undefined).kind).toBe("here")
  })

  it("names the cheapest GPU of the kind that can be had from who is connected", () => {
    const asked = { where: "gpu", size: "NVIDIA A10", why } as const
    expect(suggested(rentals, asked)).toMatchObject({ cloud: "lambda" })
    expect(suggested(rentals, { ...asked, size: "T9000" })).toBeUndefined()
    expect(pickedOf({ kind: "gpu", model: "H100" }, rentals, asked)).toMatchObject({
      shape: { cloud: "modal" },
      place: undefined,
      missing: "Modal is not connected yet.",
    })
    expect(
      pickedOf({ kind: "gpu", model: "H100", by: "lambda" }, rentals, asked).missing,
    ).toContain("none of these free")
  })

  it("is not rented for longer than its provider lets it", () => {
    const choice = { kind: "boat", hours: "721" } as const
    expect(pickedOf(choice, rentals, undefined).missing).toContain("30 days at most")
    expect(pickedOf({ ...choice, hours: "" }, rentals, undefined).missing).toBeDefined()
  })

  it("comes back as it was kept", () => {
    const [shape] = gpuShapes(rentals, "lambda", "A10")
    if (shape === undefined) throw new Error("no A10")
    const place = pick(shape, 3)
    expect(pickedOf(choiceOf(place, true), rentals, undefined).place).toEqual(place)
    expect(choiceOf(undefined, true)).toEqual({ kind: "here" })
    expect(placeWords(place)).toContain("About $2.25*")
    expect(placeWords(undefined)).toContain("this computer")
  })

  it("may not rent when the person has not allowed it", () => {
    const held = { ...rentals, allowed: false }
    expect(pickedOf({ kind: "boat" }, held, undefined).kind).toBe("here")
  })
})

it("counts what a machine cost up to when it stopped, with those before it", () => {
  const held: Machine = {
    cloud: "boat",
    group: "g",
    what: "4 CPUs",
    rate: 2,
    number: 2,
    from: 0,
    until: 7_200_000,
    before: 1,
  }
  expect(costSoFar(held, 1_800_000)).toBe(2)
  expect(costSoFar(held, 99_000_000)).toBe(5)
  expect(costSoFar({ ...held, stopped: 3_600_000 }, 99_000_000)).toBe(3)
})

it("lists what one provider has by its own prices", () => {
  const of = (cloud: Cloud, gpu: string, microsPerHour: number) => ({
    cloud,
    shape: gpu,
    gpu,
    gpus: 1,
    microsPerHour,
  })
  const rentals = rentalsOf(
    accounts,
    {
      items: [
        of("lambda", "A10", 100_000),
        of("modal", "L4", 1_000_000),
        of("modal", "A10", 5_000_000),
      ],
    },
    new Map(),
  )
  expect(gpuModelsAt(rentals, "modal")).toEqual(["L4", "A10"])
})
