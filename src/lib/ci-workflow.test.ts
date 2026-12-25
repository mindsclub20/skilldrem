import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const workflow = readFileSync(
  new URL("../../.github/workflows/ci.yml", import.meta.url),
  "utf8"
);

const pullRequestBlock =
  workflow.match(/^  pull_request:\s*\n([\s\S]*?)(?=^  push:)/m)?.[1] ?? "";
const pushBlock =
  workflow.match(/^  push:\s*\n([\s\S]*?)(?=^permissions:)/m)?.[1] ?? "";

describe("mainline CI coverage", () => {
  it("runs pull-request checks for main and stacked fix/test base branches", () => {
    expect(pullRequestBlock).toContain("main");
    expect(pullRequestBlock).toContain('"fix/**"');
    expect(pullRequestBlock).toContain('"test/**"');
  });

  it("runs push checks for main, feature, fix, and test branches", () => {
    expect(pushBlock).toContain("main");
    expect(pushBlock).toContain('"feature/**"');
    expect(pushBlock).toContain('"fix/**"');
    expect(pushBlock).toContain('"test/**"');
  });

  it("runs a dedicated lint step before tests", () => {
    expect(workflow).toContain("      - name: Lint\n        run: npm run lint");
  });
});
