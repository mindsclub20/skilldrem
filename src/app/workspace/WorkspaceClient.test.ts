import { describe, expect, it } from "vitest";
import { readFile } from "node:fs/promises";

const workspace = await readFile(new URL("./WorkspaceClient.tsx", import.meta.url), "utf8");

describe("Authgear workspace progress integration", () => {
  it("uses the Authgear SDK fetch for saved-roadmap reads and progress writes", () => {
    expect(workspace).toMatch(/authgearFetch\(\`\/api\/ai\/roadmap\/progress\?journey_id=/);
    expect(workspace).toMatch(/authgearFetch\("\/api\/ai\/roadmap\/progress"/);
    expect(workspace).not.toMatch(/\bfetch\(/);
  });

  it("restores a saved journey supplied by the workspace route", () => {
    expect(workspace).toMatch(/initialJourneyId/);
    expect(workspace).toMatch(/restoreRoadmapFromProgress/);
  });
});
