export type OnboardingUser = {
  id: string;
  email: string | null;
};

export type OnboardingPreferences = {
  interests: string[];
  experience_level: string;
  budget_preference: string;
  available_hours_per_week: number;
};

type OnboardingWriteResult = {
  error: { message?: string } | null;
};

export type OnboardingWriter = {
  savePreferences: (
    payload: { user_id: string } & OnboardingPreferences
  ) => PromiseLike<OnboardingWriteResult>;
  saveProfile: (payload: {
    id: string;
    email: string | null;
    onboarding_completed: true;
  }) => PromiseLike<OnboardingWriteResult>;
};

export type OnboardingPersistenceResult =
  | { ok: true }
  | {
      ok: false;
      stage: "preferences" | "profile" | "network";
      message: string;
    };

/**
 * Persist onboarding preferences before marking the profile complete.
 * Upserts make a retry safe if the second write fails after the first succeeds.
 */
export async function persistOnboardingProfile(
  writer: OnboardingWriter,
  user: OnboardingUser,
  preferences: OnboardingPreferences
): Promise<OnboardingPersistenceResult> {
  try {
    const { error: preferencesError } = await writer.savePreferences({
      user_id: user.id,
      ...preferences,
    });

    if (preferencesError) {
      return {
        ok: false,
        stage: "preferences",
        message: "We couldn't save your learning preferences. Please try again.",
      };
    }

    const { error: profileError } = await writer.saveProfile({
      id: user.id,
      email: user.email,
      onboarding_completed: true,
    });

    if (profileError) {
      return {
        ok: false,
        stage: "profile",
        message: "Your preferences were saved, but we couldn't finish your profile. Please try again.",
      };
    }

    return { ok: true };
  } catch {
    return {
      ok: false,
      stage: "network",
      message: "A connection problem prevented your profile from being saved. Check your connection and try again.",
    };
  }
}
