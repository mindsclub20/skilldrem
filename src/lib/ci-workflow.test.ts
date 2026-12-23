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

describe("GitHub Actions stacked-branch triggers", () => {
  it("runs quality checks for pull requests targeting test branches", () => {
    expect(pullRequestBlock).toContain('"test/**"');
  });

  it("runs quality checks for pushes to test branches", () => {
    expect(pushBlock).toContain('"test/**"');
  });
});
