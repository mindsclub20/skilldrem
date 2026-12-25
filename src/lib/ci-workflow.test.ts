import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const workflow = readFileSync(
  new URL("../../.github/workflows/ci.yml", import.meta.url),
  "utf8"
);
const packageJson = JSON.parse(
  readFileSync(new URL("../../package.json", import.meta.url), "utf8")
) as { scripts: { lint: string } };
const eslintConfig = JSON.parse(
  readFileSync(new URL("../../.eslintrc.json", import.meta.url), "utf8")
) as { extends: string[] };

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

  it("uses the Next.js 15 lint command and its recommended TypeScript rules", () => {
    expect(packageJson.scripts.lint).toBe("next lint");
    expect(eslintConfig.extends).toEqual(["next/core-web-vitals", "next/typescript"]);
  });
});
