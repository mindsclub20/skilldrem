import { describe, expect, it, vi } from "vitest";
import { persistOnboardingProfile } from "./onboarding-persistence";

const user = {
  id: "11111111-1111-4111-8111-111111111111",
  email: "learner@example.com",
};

const preferences = {
  interests: ["Programming", "AI/ML"],
  experience_level: "beginner",
  budget_preference: "free_preferred",
  available_hours_per_week: 5,
};

function makeWriter() {
  const savePreferences = vi.fn(async () => ({
    error: null as { message?: string } | null,
  }));
  const saveProfile = vi.fn(async () => ({
    error: null as { message?: string } | null,
  }));

  return {
    writer: { savePreferences, saveProfile },
    savePreferences,
    saveProfile,
  };
}

describe("persistOnboardingProfile", () => {
  it("saves preferences before marking the profile complete", async () => {
    const { writer, savePreferences, saveProfile } = makeWriter();

    await expect(
      persistOnboardingProfile(writer, user, preferences)
    ).resolves.toEqual({ ok: true });

    expect(savePreferences).toHaveBeenCalledWith({
      user_id: user.id,
      ...preferences,
    });
    expect(saveProfile).toHaveBeenCalledWith({
      id: user.id,
      email: user.email,
      onboarding_completed: true,
    });
    expect(savePreferences.mock.invocationCallOrder[0]).toBeLessThan(
      saveProfile.mock.invocationCallOrder[0]
    );
  });

  it("does not mark onboarding complete when preference persistence fails", async () => {
    const { writer, savePreferences, saveProfile } = makeWriter();
    savePreferences.mockResolvedValue({
      error: { message: "internal database detail" },
    });

    await expect(
      persistOnboardingProfile(writer, user, preferences)
    ).resolves.toEqual({
      ok: false,
      stage: "preferences",
      message: "We couldn't save your learning preferences. Please try again.",
    });

    expect(saveProfile).not.toHaveBeenCalled();
  });

  it("reports profile persistence failure without exposing database details", async () => {
    const { writer, saveProfile } = makeWriter();
    saveProfile.mockResolvedValue({
      error: { message: "internal database detail" },
    });

    await expect(
      persistOnboardingProfile(writer, user, preferences)
    ).resolves.toEqual({
      ok: false,
      stage: "profile",
      message: "Your preferences were saved, but we couldn't finish your profile. Please try again.",
    });
  });

  it("converts rejected writes into a retryable connection error", async () => {
    const { writer, savePreferences, saveProfile } = makeWriter();
    savePreferences.mockRejectedValue(new Error("private transport detail"));

    await expect(
      persistOnboardingProfile(writer, user, preferences)
    ).resolves.toEqual({
      ok: false,
      stage: "network",
      message: "A connection problem prevented your profile from being saved. Check your connection and try again.",
    });

    expect(saveProfile).not.toHaveBeenCalled();
  });
  it("keeps a profile-write network failure retryable after preferences have saved", async () => {
    const { writer, savePreferences, saveProfile } = makeWriter();
    saveProfile.mockRejectedValue(new Error("private profile transport detail"));

    await expect(
      persistOnboardingProfile(writer, user, preferences)
    ).resolves.toEqual({
      ok: false,
      stage: "network",
      message: "A connection problem prevented your profile from being saved. Check your connection and try again.",
    });

    expect(savePreferences).toHaveBeenCalledOnce();
    expect(saveProfile).toHaveBeenCalledOnce();
    expect(savePreferences.mock.invocationCallOrder[0]).toBeLessThan(
      saveProfile.mock.invocationCallOrder[0]
    );
  });

});
