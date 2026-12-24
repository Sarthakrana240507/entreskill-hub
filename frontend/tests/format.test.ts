import { describe, expect, it } from "vitest";
import { formatRupees, formatRupeesShort, humanize, localInputValue } from "@/lib/format";

describe("formatRupees", () => {
  it("uses Indian digit grouping", () => {
    expect(formatRupees(150000)).toBe("₹1,50,000");
    expect(formatRupees(2500000)).toBe("₹25,00,000");
    expect(formatRupees(999)).toBe("₹999");
    expect(formatRupees(0)).toBe("₹0");
  });
});

describe("formatRupeesShort", () => {
  it.each([
    [0, "₹0"],
    [800, "₹800"],
    [999, "₹999"],
    [1000, "₹1k"],
    [15000, "₹15k"],
    [2500, "₹2.5k"],
    [99999, "₹100k"],
    [100000, "₹1L"],
    [150000, "₹1.5L"],
    [2500000, "₹25L"],
  ])("%d -> %s", (amount, expected) => {
    expect(formatRupeesShort(amount)).toBe(expected);
  });
});

describe("humanize", () => {
  it("turns codes into sentences", () => {
    expect(humanize("MENTOR_APPROVED")).toBe("Mentor approved");
    expect(humanize("BUSINESS_IDEA")).toBe("Business idea");
    expect(humanize("OPEN")).toBe("Open");
  });
});

describe("localInputValue", () => {
  it("returns the yyyy-MM-ddTHH:mm form a datetime-local input expects", () => {
    expect(localInputValue(0)).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/);
  });

  it("moves forward by the requested minutes (local time, so the difference is exact)", () => {
    const toMs = (s: string) => new Date(s).getTime();
    expect(toMs(localInputValue(90)) - toMs(localInputValue(0))).toBeGreaterThanOrEqual(89 * 60_000);
    expect(toMs(localInputValue(90)) - toMs(localInputValue(0))).toBeLessThanOrEqual(91 * 60_000);
  });
});
