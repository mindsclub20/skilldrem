import { describe, expect, it } from "vitest";
import { privacyNotice } from "./privacy-notice";

describe("privacy notice capability claims", () => {
  it("does not promise account deletion or export controls that are not available", () => {
    expect(privacyNotice.accountControls).toMatch(/not currently available/i);
    expect(privacyNotice.accountControls).not.toMatch(/may request account deletion/i);
  });

  it("does not make unsupported sale or processor-retention claims", () => {
    expect(privacyNotice.dataSharing).toMatch(/provider names and retention terms are not yet documented/i);
    expect(privacyNotice.dataSharing).not.toMatch(/do not sell personal learning data/i);
  });

  it("states that a verified privacy contact channel is not yet published", () => {
    expect(privacyNotice.contact).toMatch(/contact channel is not yet published/i);
  });
});
