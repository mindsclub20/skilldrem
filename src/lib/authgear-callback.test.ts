import { describe, expect, it } from "vitest";
import { hasAuthgearCallbackResult } from "./authgear-callback";

describe("hasAuthgearCallbackResult", () => {
  it("recognizes an authorization code on the callback route", () => {
    expect(
      hasAuthgearCallbackResult("/auth/callback", new URLSearchParams("code=one-time-code"))
    ).toBe(true);
  });

  it("recognizes an OAuth error on the callback route", () => {
    expect(
      hasAuthgearCallbackResult("/auth/callback", new URLSearchParams("error=access_denied"))
    ).toBe(true);
  });

  it("does not treat a login-page error message as an OAuth callback", () => {
    expect(
      hasAuthgearCallbackResult("/auth/login", new URLSearchParams("error=authgear"))
    ).toBe(false);
  });

  it("ignores authorization-looking query parameters on unrelated routes", () => {
    expect(
      hasAuthgearCallbackResult("/dashboard", new URLSearchParams("code=not-a-callback"))
    ).toBe(false);
  });
});
