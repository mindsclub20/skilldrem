import { describe, expect, it } from "vitest";
import { restoreRoadmapFromProgress, type ProgressPayload } from "./roadmap-progress";

const payload: ProgressPayload = {
  journey_id: "journey-1",
  journey: {
    id: "journey-1",
    title: "Learn robotics",
    description: "A practical path",
    target_outcome: "Build a robot",
    difficulty: "beginner",
    estimated_hours: 12,
    category: "robotics",
  },
  milestones: [
    {
      id: "m-2",
      title: "Wire sensors",
      description: "Connect the sensor",
      position: 1,
      estimated_hours: 3,
      node_type: "project",
      metadata: { stage: "Build", practice: "Test readings", topics: ["I2C"] },
    },
    {
      id: "m-1",
      title: "Learn circuits",
      description: "Understand voltage",
      position: 0,
      estimated_hours: 2,
      node_type: "milestone",
      metadata: { stage: "Foundations", resources_hint: ["Arduino docs"] },
    },
  ],
  completed: { "m-1": true },
};

describe("restoreRoadmapFromProgress", () => {
  it("rebuilds ordered stages and maps server milestone IDs to stable UI keys", () => {
    const restored = restoreRoadmapFromProgress(payload);
    expect(restored?.roadmap.stages.map((stage) => stage.name)).toEqual(["Foundations", "Build"]);
    expect(restored?.roadmap.stages[0].milestones[0].title).toBe("Learn circuits");
    expect(restored?.milestoneIdsByKey).toEqual({ "0-0": "m-1", "1-0": "m-2" });
    expect(restored?.completedByKey).toEqual({ "0-0": true });
  });

  it("preserves optional metadata and safe defaults", () => {
    const restored = restoreRoadmapFromProgress(payload);
    expect(restored?.roadmap.stages[1].milestones[0].practice).toBe("Test readings");
    expect(restored?.roadmap.stages[1].milestones[0].topics).toEqual(["I2C"]);
    expect(restored?.roadmap.stages[0].milestones[0].resources_hint).toEqual(["Arduino docs"]);
  });

  it("uses a fallback stage name when metadata is absent", () => {
    const restored = restoreRoadmapFromProgress({
      ...payload,
      milestones: [{ id: "m-3", title: "Start", position: 0 }],
      completed: {},
    });
    expect(restored?.roadmap.stages[0].name).toBe("Learning path");
  });

  it("returns null when a saved journey has no milestones", () => {
    expect(restoreRoadmapFromProgress({ ...payload, milestones: [] })).toBeNull();
  });
});
