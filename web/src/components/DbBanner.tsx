/**
 * Shows which database this copy of the app is using, unless it's the live site.
 *
 * VITE_DB_LABEL is set in web/.env.development.local (e.g. "dev") and left unset for the
 * live site. A dev server without a label might be pointed at production, so it warns.
 */
const label = import.meta.env.VITE_DB_LABEL as string | undefined;

export function DbBanner() {
  if (label && label !== "production") {
    return <div className="db-banner db-banner-dev">DEV · {label} database. Changes here don't touch your real dynasty.</div>;
  }
  if (import.meta.env.DEV && !label) {
    return (
      <div className="db-banner db-banner-danger">
        Dev server with no VITE_DB_LABEL: this may be your real database. Set up web/.env.development.local.
      </div>
    );
  }
  return null;
}
