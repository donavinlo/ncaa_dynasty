import type { QueryClient } from "@tanstack/react-query";

/** Queries the profile, leaders and analysis pages read from everything entered. Any save makes them stale. */
const ANALYSIS_KEYS = [["gamesFull"], ["log"], ["rosterAll"], ["ratingHistory"], ["games"]];

export function refreshAnalysis(qc: QueryClient) {
  for (const queryKey of ANALYSIS_KEYS) qc.invalidateQueries({ queryKey });
}
