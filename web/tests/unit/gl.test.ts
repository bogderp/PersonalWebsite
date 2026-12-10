import { describe, expect, it } from "vitest";
import { isSoftwareRenderer } from "../../src/particles/gl";

describe("isSoftwareRenderer", () => {
  it.each([
    "Google SwiftShader",
    "ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)))",
    "llvmpipe (LLVM 15.0.7, 256 bits)",
    "Microsoft Basic Render Driver",
  ])("%s is software", (r) => expect(isSoftwareRenderer(r)).toBe(true));
  it.each(["ANGLE (Apple, ANGLE Metal Renderer: Apple M2, Unspecified Version)", "Adreno (TM) 740"])(
    "%s is hardware",
    (r) => expect(isSoftwareRenderer(r)).toBe(false),
  );
});
