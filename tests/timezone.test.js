import { beforeAll, describe, expect, it } from "vitest";
import { createSupabaseStub, loadPlannerPage, stubSupabase } from "./helpers/load-page.js";

let api;

beforeAll(async () => {
  stubSupabase(createSupabaseStub({ data: [], error: null }));
  api = await loadPlannerPage();
});

describe("getOffsetMinutes", () => {
  it("reads the offset of a zone at a given instant", () => {
    const winter = new Date("2026-01-15T12:00:00Z");
    expect(api.getOffsetMinutes("UTC", winter)).toBe(0);
    expect(api.getOffsetMinutes("Asia/Shanghai", winter)).toBe(480);
    expect(api.getOffsetMinutes("Asia/Kolkata", winter)).toBe(330);
    expect(api.getOffsetMinutes("America/New_York", winter)).toBe(-300);
  });

  it("follows daylight saving transitions", () => {
    const summer = new Date("2026-07-15T12:00:00Z");
    expect(api.getOffsetMinutes("America/New_York", summer)).toBe(-240);
    expect(api.getOffsetMinutes("Europe/London", summer)).toBe(60);
  });
});

describe("zonedDateTimeToUtc", () => {
  it("interprets a local datetime in the given zone", () => {
    expect(api.zonedDateTimeToUtc("2026-01-15T08:00", "UTC").toISOString()).toBe(
      "2026-01-15T08:00:00.000Z"
    );
    expect(api.zonedDateTimeToUtc("2026-01-15T08:00", "Asia/Shanghai").toISOString()).toBe(
      "2026-01-15T00:00:00.000Z"
    );
    expect(api.zonedDateTimeToUtc("2026-01-15T08:00", "America/New_York").toISOString()).toBe(
      "2026-01-15T13:00:00.000Z"
    );
  });

  it("resolves datetimes on the day of a daylight saving change", () => {
    expect(api.zonedDateTimeToUtc("2026-03-08T12:00", "America/New_York").toISOString()).toBe(
      "2026-03-08T16:00:00.000Z"
    );
  });
});

describe("getZonedDateParts", () => {
  it("returns the calendar date as seen in the zone", () => {
    const instant = new Date("2026-01-15T23:30:00Z");
    expect(api.getZonedDateParts(instant, "UTC")).toEqual({ year: 2026, month: 1, day: 15 });
    expect(api.getZonedDateParts(instant, "Asia/Shanghai")).toEqual({
      year: 2026,
      month: 1,
      day: 16,
    });
    expect(api.getZonedDateParts(instant, "America/Los_Angeles")).toEqual({
      year: 2026,
      month: 1,
      day: 15,
    });
  });
});

describe("getDayDifferenceInZone", () => {
  it("counts calendar days between two instants in one zone", () => {
    const start = new Date("2026-01-15T22:00:00Z");
    const sameDay = new Date("2026-01-15T23:00:00Z");
    const nextDay = new Date("2026-01-16T05:00:00Z");

    expect(api.getDayDifferenceInZone(start, sameDay, "UTC")).toBe(0);
    expect(api.getDayDifferenceInZone(start, nextDay, "UTC")).toBe(1);
    expect(
      api.getDayDifferenceInZone(
        new Date("2026-01-15T14:00:00Z"),
        new Date("2026-01-15T16:00:00Z"),
        "Asia/Shanghai"
      )
    ).toBe(1);
    expect(api.getDayDifferenceInZone(nextDay, start, "UTC")).toBe(-1);
  });
});

describe("formatPlanDate", () => {
  it("shifts the anchor date by the day offset in the target zone", () => {
    const anchor = new Date("2026-03-05T01:00:00Z");
    expect(api.formatPlanDate(anchor, 0, "UTC")).toBe("3月5日周四");
    expect(api.formatPlanDate(anchor, 1, "UTC")).toBe("3月6日周五");
    expect(api.formatPlanDate(anchor, -2, "UTC")).toBe("3月3日周二");
    expect(api.formatPlanDate(anchor, 0, "Asia/Shanghai")).toBe("3月5日周四");
    expect(api.formatPlanDate(anchor, 0, "America/Los_Angeles")).toBe("3月4日周三");
  });
});

describe("pickDefaultDestination", () => {
  it("uses the curated pairing when both zones are available", () => {
    const available = api.fallbackTimezones();
    expect(api.pickDefaultDestination("Asia/Shanghai", available)).toBe("America/Los_Angeles");
    expect(api.pickDefaultDestination("Europe/London", available)).toBe("America/New_York");
    expect(api.pickDefaultDestination("Australia/Sydney", available)).toBe("America/Los_Angeles");
  });

  it("falls back to a continent based guess for unlisted origins", () => {
    const available = api.fallbackTimezones();
    expect(api.pickDefaultDestination("Asia/Seoul", available)).toBe("America/New_York");
    expect(api.pickDefaultDestination("America/Denver", available)).toBe("Europe/London");
    expect(api.pickDefaultDestination("Europe/Berlin", available)).toBe("Asia/Tokyo");
    expect(api.pickDefaultDestination("Australia/Perth", available)).toBe("America/Los_Angeles");
    expect(api.pickDefaultDestination("Africa/Cairo", available)).toBe("America/New_York");
  });

  it("returns the origin when no candidate is available", () => {
    expect(api.pickDefaultDestination("Asia/Shanghai", ["Asia/Shanghai"])).toBe("Asia/Shanghai");
  });
});

describe("fallbackTimezones", () => {
  it("offers a small set of valid IANA zones", () => {
    const zones = api.fallbackTimezones();
    expect(zones).toContain("UTC");
    expect(zones.length).toBeGreaterThan(5);
    zones.forEach((zone) => {
      expect(() => new Intl.DateTimeFormat("en-US", { timeZone: zone })).not.toThrow();
    });
  });
});
