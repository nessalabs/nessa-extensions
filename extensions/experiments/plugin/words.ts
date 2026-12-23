/** Amounts as a person reads them. */
export function duration(minutes: number): string {
  if (minutes < 1) return "under a minute"
  if (minutes < 60) return `${Math.round(minutes)} min`
  if (minutes < 2_880) {
    const hours = Math.floor(minutes / 60)
    const left = Math.round(minutes % 60)
    return left === 0 || hours >= 10 ? `${hours} h` : `${hours} h ${left} min`
  }
  return `${Math.round(minutes / 1_440)} days`
}

export function dollars(value: number): string {
  return `$${value.toLocaleString("en-US", {
    minimumFractionDigits: value >= 100 || Number.isInteger(value) ? 0 : 2,
    maximumFractionDigits: value >= 100 ? 0 : 2,
  })}`
}
