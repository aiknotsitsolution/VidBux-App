import { describe, expect, it } from "vitest";
import { isVideoOwnedByUser } from "../src/utils/videoOwnership";

describe("video ownership", () => {
  it("recognizes an owned short with a populated uploader", () => {
    expect(
      isVideoOwnedByUser(
        { raw: { uploadedBy: { _id: "user-1" } } },
        "user-1",
      ),
    ).toBe(true);
  });

  it("recognizes an owned full video with a populated uploader", () => {
    expect(
      isVideoOwnedByUser(
        { uploadedBy: { _id: "user-1" } },
        "user-1",
      ),
    ).toBe(true);
  });

  it("falls back to the creator when no uploader is present", () => {
    expect(
      isVideoOwnedByUser(
        { raw: { creator: { id: "user-1" } } },
        "user-1",
      ),
    ).toBe(true);
  });

  it("does not treat another user's short or a signed-out view as owned", () => {
    const short = { raw: { uploadedBy: "user-2" } };

    expect(isVideoOwnedByUser(short, "user-1")).toBe(false);
    expect(isVideoOwnedByUser(short, null)).toBe(false);
  });

  it("uses the uploader as the owner when both ownership fields exist", () => {
    expect(
      isVideoOwnedByUser(
        { raw: { uploadedBy: "user-2", creator: "user-1" } },
        "user-1",
      ),
    ).toBe(false);
  });
});
