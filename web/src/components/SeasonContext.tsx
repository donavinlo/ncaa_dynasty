import { useQuery } from "@tanstack/react-query";
import { createContext, useContext, useEffect, useState } from "react";
import type { ReactNode } from "react";
import * as api from "../lib/api";
import type { Season } from "../lib/types";

interface SeasonState {
  seasons: Season[];
  season: Season | null;
  setSeasonId: (id: number) => void;
  loading: boolean;
}

const Ctx = createContext<SeasonState>({ seasons: [], season: null, setSeasonId: () => {}, loading: true });
export const useSeason = () => useContext(Ctx);

const STORAGE_KEY = "dynasty.seasonId";

/** The season picked in the header, remembered on this device. Defaults to the latest season. */
export function SeasonProvider({ children }: { children: ReactNode }) {
  const { data: seasons = [], isLoading } = useQuery({ queryKey: ["seasons"], queryFn: api.seasons });
  const [seasonId, setSeasonId] = useState<number | null>(() => Number(localStorage.getItem(STORAGE_KEY)) || null);

  const season = seasons.find((s) => s.season_id === seasonId) ?? seasons.at(-1) ?? null;
  useEffect(() => {
    if (season) localStorage.setItem(STORAGE_KEY, String(season.season_id));
  }, [season]);

  return <Ctx.Provider value={{ seasons, season, setSeasonId, loading: isLoading }}>{children}</Ctx.Provider>;
}
