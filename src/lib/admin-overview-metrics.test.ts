import { describe, expect, it } from "vitest";
import {
  ADMIN_OVERVIEW_SCOPE_NOTE,
  getAdminOverviewMetrics,
} from "./admin-overview-metrics";

describe("admin overview metrics", () => {
  it("labels RLS-scoped counts as visible records, not project totals", () => {
    expect(
      getAdminOverviewMetrics({ journeys: 12, resources: 8, users: 1 })
    ).toEqual([
      { id: "journeys", label: "Visible journeys", value: 12 },
      { id: "resources", label: "Visible resources", value: 8 },
      { id: "users", label: "Visible profiles", value: 1 },
    ]);
  });

  it("explains that the displayed counts are not global project totals", () => {
    expect(ADMIN_OVERVIEW_SCOPE_NOTE).toContain("not global project totals");
    expect(ADMIN_OVERVIEW_SCOPE_NOTE).toContain("row-level security");
  });
});
