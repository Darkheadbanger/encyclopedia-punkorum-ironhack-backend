// The two decisions the picture migration makes before it touches anything.

import { describe, it, expect } from "vitest";
import { isOnCloudinary, sourceOf } from "./imageSource.ts";

describe("isOnCloudinary", () => {
  it("recognises a picture already served by Cloudinary", () => {
    expect(isOnCloudinary("https://res.cloudinary.com/demo/image/upload/v1/speed.jpg")).toBe(true);
  });

  it.each([
    ["a local path", "/images/speed.jpg"],
    ["a Cover Art Archive URL", "https://coverartarchive.org/release-group/2cf03bec/front-500"],
    ["another host that merely says cloudinary", "https://cloudinary.example.com/speed.jpg"],
  ])("leaves %s to be moved", (_label, image) => {
    expect(isOnCloudinary(image)).toBe(false);
  });
});

describe("sourceOf", () => {
  it("turns a stored path into a file of the frontend repository", () => {
    const source = sourceOf("/images/speed.jpg");

    expect(source.kind).toBe("file");
    // The "/images" prefix is the URL the browser uses, not a second folder.
    expect(source.at).toMatch(/public\/images\/speed\.jpg$/);
    expect(source.at).not.toContain("/images/images/");
  });

  it("leaves a full address alone, to be downloaded", () => {
    const url = "https://coverartarchive.org/release-group/2cf03bec/front-500";
    expect(sourceOf(url)).toEqual({ kind: "url", at: url });
  });
});
