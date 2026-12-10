import { describe, expect, it } from "vitest";
import { formatMonth, formatRange, slugify, splitName, uniqueSlugs } from "../../src/lib/format";

describe("format", () => {
  it("formats a month", () => expect(formatMonth("2020-06")).toBe("Jun 2020"));
  it("formats an open range", () => expect(formatRange("2023-03", null)).toBe("Mar 2023 to present"));
  it("formats a closed range", () => expect(formatRange("2019-08", "2021-05")).toBe("Aug 2019 to May 2021"));
  it("slugifies punctuation and ampersands", () =>
    expect(slugify("Acme: Tools & Dies, Inc.")).toBe("acme-tools-dies-inc"));
  it("strips diacritics when slugifying", () => expect(slugify("Café Münch")).toBe("cafe-munch"));
  it("splits a name into first word and rest", () =>
    expect(splitName("Ada King Lovelace")).toEqual(["Ada", "King Lovelace"]));
  it("keeps a one-word name whole", () => expect(splitName("Prince")).toEqual(["Prince", ""]));
  it("suffixes repeated slugs in input order", () =>
    expect(uniqueSlugs(["Acme", "Globex", "Acme", "acme"])).toEqual(["acme", "globex", "acme-2", "acme-3"]));
  it("never repeats a slug when a name already ends in a suffix", () =>
    expect(new Set(uniqueSlugs(["a", "a", "a-2"])).size).toBe(3));
  it("strips combining marks", () => expect(slugify("Café Señor")).toBe("cafe-senor"));
});
