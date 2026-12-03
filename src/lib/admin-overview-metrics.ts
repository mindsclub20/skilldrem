export type AdminOverviewCounts = {
  journeys: number;
  resources: number;
  users: number;
};

export type AdminOverviewMetric = {
  id: keyof AdminOverviewCounts;
  label: string;
  value: number;
};

export const ADMIN_OVERVIEW_SCOPE_NOTE =
  "Counts reflect only records visible to this admin account under the current Supabase row-level security policies; they are not global project totals.";

export function getAdminOverviewMetrics(
  counts: AdminOverviewCounts
): AdminOverviewMetric[] {
  return [
    { id: "journeys", label: "Visible journeys", value: counts.journeys },
    { id: "resources", label: "Visible resources", value: counts.resources },
    { id: "users", label: "Visible profiles", value: counts.users },
  ];
}
