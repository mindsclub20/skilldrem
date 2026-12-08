import { describe, expect, it } from "vitest";
import { readFile } from "node:fs/promises";

const dashboard = await readFile(new URL("./page.tsx", import.meta.url), "utf8");

describe("dashboard saved-roadmap resume link", () => {
  it("selects the related journey ID needed by the resume link", () => {
    expect(dashboard).toMatch(/journeys\(id,\s*title\)/);
  });

  it("opens the workspace with the saved journey ID", () => {
    expect(dashboard).toMatch(/\/workspace\?journey_id=\$\{encodeURIComponent\(uj\.journeys\.id\)\}/);
  });
});
