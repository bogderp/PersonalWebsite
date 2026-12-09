import { describe, expect, it } from "vitest";
import { findPrivateData } from "../../src/lib/privacy";

describe("findPrivateData", () => {
  it.each(["(312) 555-0187", "312.555.0187", "+1 312 555 0187"])("finds the phone in %s", (t) =>
    expect(findPrivateData(t)).toHaveLength(1),
  );
  it("finds a ZIP code", () => expect(findPrivateData("Springfield, IL 12345")).toEqual(["12345"]));
  it("finds a street address", () => expect(findPrivateData("123 Main Street")).toHaveLength(1));
  it("ignores dates, emails and URLs", () =>
    expect(
      findPrivateData("Jan 2018 to May 2022 hello@example.com github.com/example-user 2014 to 2016"),
    ).toEqual([]));
});
