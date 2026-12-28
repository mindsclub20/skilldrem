import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const activeProjectRef = "ugabwprhvvwapjdzkieq";
const historicalProjectRef = "lxlbuljcecratjypmoxi";

function readProjectDoc(path: string) {
  return readFileSync(resolve(process.cwd(), path), "utf8");
}

describe("Skilldrem current project documentation", () => {
  it("keeps the local environment template on the active Supabase project", () => {
    expect(readProjectDoc(".env.local.example")).toContain(
      "NEXT_PUBLIC_SUPABASE_URL=https://" + activeProjectRef + ".supabase.co"
    );
  });

  it("identifies the active project in current engineering memory", () => {
    const memory = readProjectDoc("PROJECT_MEMORY.md");

    expect(memory).toContain(activeProjectRef);
    expect(memory).toContain("2026-12-28");
    expect(memory).not.toContain(historicalProjectRef);
  });

  it("records the applied learner-progress migration in current status", () => {
    const status = readProjectDoc("PROJECT_STATUS.md");

    expect(status).toContain(activeProjectRef);
    expect(status).toMatch(/user_milestone_progress[\s\S]{0,240}applied/i);
    expect(status).not.toMatch(/user_milestone_progress not applied/i);
  });

  it("distinguishes the applied database migration from pending client integration", () => {
    const progress = readProjectDoc("PROGRESS_PERSISTENCE.md");

    expect(progress).toContain(activeProjectRef);
    expect(progress).toMatch(/user_milestone_progress[\s\S]{0,200}applied/i);
    expect(progress).toContain("PR #4");
    expect(progress).not.toMatch(/migration not applied/i);
  });

  it.each([
    "FINAL_HANDOFF_REPORT.md",
    "INFRASTRUCTURE_AUDIT.md",
    "INTEGRATION_REGISTRY.md",
  ])("labels %s as historical and points to the active project", (path) => {
    const document = readProjectDoc(path);
    const opening = document.slice(0, 700);

    expect(opening).toMatch(/historical snapshot/i);
    expect(opening).toContain(activeProjectRef);
    expect(opening).toContain("PROJECT_STATUS.md");
  });
});
