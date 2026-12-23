/** Where the page is open, and how it got there. */
export type Tab = "overview" | "agents" | "approaches" | "runs"

export type Inside =
  | { readonly at: Tab }
  | { readonly at: "agent"; readonly agent: string }
  | { readonly at: "run"; readonly run: number }
  /** Runs side by side; 0 is the start. */
  | { readonly at: "compare"; readonly runs: readonly number[] }
  | { readonly at: "plan" }

export type Place =
  | { readonly at: "list" }
  | { readonly at: "new" }
  | { readonly at: "settings" }
  | { readonly at: "experiment"; readonly id: string; readonly inside: Inside }

/** Moves within one experiment. */
export type Go = (inside: Inside) => void
