"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { usePathname, useRouter } from "next/navigation";
import { createClient as createSupabaseClient } from "@/lib/supabase/client";
import { safeAuthRedirect } from "@/lib/auth-redirect";
import { createSingleFlight } from "@/lib/single-flight";
import { hasAuthgearCallbackResult } from "@/lib/authgear-callback";

export type AuthgearUser = {
  sub: string;
  email?: string;
  email_verified?: boolean;
  name?: string;
  picture?: string;
};

type AuthContextValue = {
  ready: boolean;
  user: AuthgearUser | null;
  error: string | null;
  login: (next?: string) => Promise<void>;
  signup: (next?: string) => Promise<void>;
  logout: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

function toUser(value: unknown): AuthgearUser | null {
  if (!value || typeof value !== "object") return null;
  const info = value as Record<string, unknown>;
  if (typeof info.sub !== "string") return null;
  return {
    sub: info.sub,
    ...(typeof info.email === "string" && info.email.length > 0
      ? { email: info.email }
      : {}),
    ...(typeof info.email_verified === "boolean"
      ? { email_verified: info.email_verified }
      : {}),
    ...(typeof info.name === "string" && info.name.length > 0
      ? { name: info.name }
      : {}),
    ...(typeof info.picture === "string" && info.picture.length > 0
      ? { picture: info.picture }
      : {}),
  };
}

/**
 * Authgear authorization codes are single-use. Keep SDK configuration,
 * callback completion, identity linking, and profile initialization in one
 * shared promise so React Strict Mode effect replay cannot exchange a code
 * twice or run account-linking writes concurrently.
 */
async function initializeAuthgearSession(): Promise<AuthgearUser | null> {
  const endpoint = process.env.NEXT_PUBLIC_AUTHGEAR_ENDPOINT;
  const clientID = process.env.NEXT_PUBLIC_AUTHGEAR_CLIENT_ID;
  if (!endpoint || !clientID) {
    throw new Error("Authgear endpoint or client ID is missing from environment variables.");
  }

  const { default: authgear } = await import("@authgear/web");
  await authgear.configure({
    endpoint,
    clientID,
    sessionType: "refresh_token",
  });

  const callbackUrl = new URL(window.location.href);
  if (hasAuthgearCallbackResult(callbackUrl.pathname, callbackUrl.searchParams)) {
    await authgear.finishAuthentication();
    callbackUrl.searchParams.delete("code");
    callbackUrl.searchParams.delete("state");
    callbackUrl.searchParams.delete("error");
    callbackUrl.searchParams.delete("error_description");
    window.history.replaceState(
      {},
      document.title,
      callbackUrl.pathname + callbackUrl.search + callbackUrl.hash
    );
  }

  let currentUser: AuthgearUser | null = null;
  if (authgear.sessionState === "AUTHENTICATED") {
    try {
      // fetchUserInfo also refreshes the SDK's view of the remote session.
      currentUser = toUser(await authgear.fetchUserInfo());
    } catch (cause) {
      // fetchUserInfo updates sessionState; stringify to avoid stale enum
      // narrowing across the asynchronous SDK call.
      if (String(authgear.sessionState) !== "NO_SESSION") throw cause;
    }
  }

  if (!currentUser) return null;

  const supabase = createSupabaseClient();
  const { data: linkStatus, error: linkError } = await supabase.rpc(
    "link_authgear_identity"
  );
  if (linkError) {
    throw new Error(
      `Unable to link the Authgear identity. Apply the Authgear database migration first: ${linkError.message}`
    );
  }
  if (linkStatus === "verification_required") {
    throw new Error("Verify your email address in Authgear before signing in to Skilldrem.");
  }
  if (linkStatus === "email_claim_required") {
    throw new Error(
      "Authgear must include the user's email claim in its signed access token. Check the Authgear JWT custom-claims configuration."
    );
  }
  if (!["already_linked", "linked", "new_user"].includes(String(linkStatus))) {
    throw new Error("Authgear identity linking returned an unexpected result.");
  }

  // Omit absent optional claims so a login cannot erase an existing profile
  // name, avatar, or email when the corresponding OIDC scope is unavailable.
  const profile: {
    id: string;
    email?: string;
    full_name?: string;
    avatar_url?: string;
  } = { id: currentUser.sub };
  if (currentUser.email) profile.email = currentUser.email;
  if (currentUser.name) profile.full_name = currentUser.name;
  if (currentUser.picture) profile.avatar_url = currentUser.picture;

  const { error: profileError } = await supabase
    .from("profiles")
    .upsert(profile, { onConflict: "id", ignoreDuplicates: false });
  if (profileError) {
    throw new Error(`Unable to initialize the Skilldrem profile: ${profileError.message}`);
  }

  return currentUser;
}

const initializeAuthgearSessionOnce = createSingleFlight(initializeAuthgearSession);

export function AuthgearProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [user, setUser] = useState<AuthgearUser | null>(null);
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    let active = true;

    initializeAuthgearSessionOnce()
      .then((currentUser) => {
        if (!active) return;
        setUser(currentUser);
        setReady(true);
      })
      .catch((cause: unknown) => {
        if (!active) return;
        setError(cause instanceof Error ? cause.message : "Authgear initialization failed");
        setReady(true);
        if (window.location.pathname === "/auth/callback") {
          router.replace("/auth/login?error=authgear");
        }
      });

    return () => {
      active = false;
    };
  }, [router]);

  const login = useCallback(async (next?: string) => {
    const safeNext = safeAuthRedirect(next);
    if (typeof window !== "undefined") {
      sessionStorage.setItem("authgear_next", safeNext);
    }
    const { default: authgear } = await import("@authgear/web");
    await authgear.startAuthentication({
      redirectURI: `${window.location.origin}/auth/callback`,
    });
  }, []);

  const signup = useCallback(async (next?: string) => {
    const safeNext = safeAuthRedirect(next);
    if (typeof window !== "undefined") {
      sessionStorage.setItem("authgear_next", safeNext);
    }
    const { default: authgear } = await import("@authgear/web");
    await authgear.startAuthentication({
      redirectURI: `${window.location.origin}/auth/callback`,
      page: "signup",
    });
  }, []);

  const logout = useCallback(async () => {
    if (typeof window !== "undefined") sessionStorage.removeItem("authgear_next");
    const { default: authgear } = await import("@authgear/web");
    await authgear.logout({ redirectURI: window.location.origin });
  }, []);

  useEffect(() => {
    if (!ready) return;
    const isProtected = [
      "/dashboard",
      "/assistant",
      "/onboarding",
      "/workspace",
      "/admin",
    ].some((path) => pathname === path || pathname.startsWith(`${path}/`));
    const isAuthPage = pathname === "/auth/login" || pathname === "/auth/signup";

    if (isProtected && !user) {
      router.replace(`/auth/login?redirect=${encodeURIComponent(pathname)}`);
    } else if (isAuthPage && user) {
      router.replace("/assistant");
    } else if (pathname === "/auth/callback" && user) {
      const next = safeAuthRedirect(sessionStorage.getItem("authgear_next"));
      sessionStorage.removeItem("authgear_next");
      router.replace(next);
    }
  }, [ready, user, pathname, router]);

  const value = useMemo(
    () => ({ ready, user, error, login, signup, logout }),
    [ready, user, error, login, signup, logout]
  );

  const guarded = pathname && (
    ["/dashboard", "/assistant", "/onboarding", "/workspace", "/admin"].some(
      (path) => pathname === path || pathname.startsWith(`${path}/`)
    )
  );

  return (
    <AuthContext.Provider value={value}>
      {guarded && (!ready || !user) ? (
        <div className="min-h-screen flex items-center justify-center text-sm text-muted-foreground">
          {ready ? "Redirecting to sign in…" : "Loading secure session…"}
        </div>
      ) : (
        children
      )}
    </AuthContext.Provider>
  );
}

export function useAuthgear() {
  const value = useContext(AuthContext);
  if (!value) throw new Error("useAuthgear must be used inside AuthgearProvider");
  return value;
}
