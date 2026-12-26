import { NavLink, Outlet } from "react-router";
import { useSeason } from "./SeasonContext";

const NAV = [
  { to: "/", label: "Overview", end: true },
  { to: "/roster", label: "Roster" },
  { to: "/games", label: "Games" },
  { to: "/players", label: "Players" },
  { to: "/leaders", label: "Leaders" },
  { to: "/progression", label: "Progression" },
  { to: "/opponents", label: "Opponents" },
  { to: "/setup", label: "Setup" },
];

export function Layout() {
  const { seasons, season, setSeasonId } = useSeason();
  return (
    <div className="app">
      <header className="topbar">
        <span className="brand">🏈 Dynasty</span>
        <nav>
          {NAV.map((n) => (
            <NavLink key={n.to} to={n.to} end={n.end}>{n.label}</NavLink>
          ))}
        </nav>
        {seasons.length > 0 && (
          <select aria-label="Season" value={season?.season_id ?? ""}
            onChange={(e) => setSeasonId(Number(e.target.value))}>
            {seasons.map((s) => <option key={s.season_id} value={s.season_id}>{s.year} · {s.my_team}</option>)}
          </select>
        )}
      </header>
      <main className="content">
        <Outlet />
      </main>
    </div>
  );
}
