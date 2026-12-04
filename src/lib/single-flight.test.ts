import { describe, expect, it, vi } from "vitest";
import { createSingleFlight } from "./single-flight";

describe("createSingleFlight", () => {
  it("shares one in-flight initialization between concurrent callers", async () => {
    const operation = vi.fn(async () => "initialized");
    const run = createSingleFlight(operation);

    const [first, second] = await Promise.all([run(), run()]);

    expect(operation).toHaveBeenCalledTimes(1);
    expect(first).toBe("initialized");
    expect(second).toBe("initialized");
  });

  it("allows a later retry when initialization rejects", async () => {
    let attempts = 0;
    const run = createSingleFlight(async () => {
      attempts += 1;
      if (attempts === 1) throw new Error("temporary Authgear failure");
      return "initialized";
    });

    await expect(run()).rejects.toThrow("temporary Authgear failure");
    await expect(run()).resolves.toBe("initialized");
    expect(attempts).toBe(2);
  });
});
