import { Suspense, lazy } from "react";
import type { ReactNode } from "react";
import { RouterProvider, createHashRouter } from "react-router";
import { AuthGate } from "./components/AuthGate";
import { DbBanner } from "./components/DbBanner";
import { Layout } from "./components/Layout";
import { SeasonProvider } from "./components/SeasonContext";
import { HomePage } from "./pages/HomePage";


// Pages with data grids load on first visit, so the login screen stays small.
const RosterPage = lazy(() => import("./pages/RosterPage").then((m) => ({ default: m.RosterPage })));
const SetupPage = lazy(() => import("./pages/SetupPage").then((m) => ({ default: m.SetupPage })));
const GamePage = lazy(() => import("./pages/GamePage").then((m) => ({ default: m.GamePage })));
const PlayerPage = lazy(() => import("./pages/PlayerPage").then((m) => ({ default: m.PlayerPage })));
const LeadersPage = lazy(() => import("./pages/LeadersPage").then((m) => ({ default: m.LeadersPage })));
const ProgressionPage = lazy(() => import("./pages/ProgressionPage").then((m) => ({ default: m.ProgressionPage })));
const OpponentsPage = lazy(() => import("./pages/OpponentsPage").then((m) => ({ default: m.OpponentsPage })));
const page = (el: ReactNode) => <Suspense fallback={<p>Loading…</p>}>{el}</Suspense>;

// Hash URLs (#/roster) because GitHub Pages can't send other paths to the app.
const router = createHashRouter([
  {
    element: <Layout />,
    children: [
      { index: true, element: <HomePage /> },
      { path: "roster", element: page(<RosterPage />) },
      { path: "games", element: page(<GamePage />) },
      { path: "players", element: page(<PlayerPage />) },
      { path: "leaders", element: page(<LeadersPage />) },
      { path: "progression", element: page(<ProgressionPage />) },
      { path: "opponents", element: page(<OpponentsPage />) },
      { path: "setup", element: page(<SetupPage />) },
    ],
  },
]);

export function App() {
  return (
    <>
      <DbBanner />
      <AuthGate>
        <SeasonProvider>
          <RouterProvider router={router} />
        </SeasonProvider>
      </AuthGate>
    </>
  );
}
