import { beforeAll, describe, expect, it } from "vitest";
import { loadPlannerPage, stubSupabase, createSupabaseStub } from "./helpers/load-page.js";

let api;

beforeAll(async () => {
  stubSupabase(createSupabaseStub({ data: [], error: null }));
  api = await loadPlannerPage();
});

describe("wrapMinutes", () => {
  it("keeps minutes inside a single day", () => {
    expect(api.wrapMinutes(0)).toBe(0);
    expect(api.wrapMinutes(90)).toBe(90);
    expect(api.wrapMinutes(1439)).toBe(1439);
  });

  it("wraps values above and below one day", () => {
    expect(api.wrapMinutes(1440)).toBe(0);
    expect(api.wrapMinutes(1500)).toBe(60);
    expect(api.wrapMinutes(-30)).toBe(1410);
    expect(api.wrapMinutes(-1500)).toBe(1380);
  });

  it("rounds fractional minutes", () => {
    expect(api.wrapMinutes(59.4)).toBe(59);
    expect(api.wrapMinutes(59.6)).toBe(60);
  });
});

describe("toMinutes / minutesToTime / formatWindow", () => {
  it("converts hh:mm to minutes", () => {
    expect(api.toMinutes("00:00")).toBe(0);
    expect(api.toMinutes("07:30")).toBe(450);
    expect(api.toMinutes("23:59")).toBe(1439);
  });

  it("converts minutes back to zero padded hh:mm", () => {
    expect(api.minutesToTime(0)).toBe("00:00");
    expect(api.minutesToTime(450)).toBe("07:30");
    expect(api.minutesToTime(1500)).toBe("01:00");
    expect(api.minutesToTime(-60)).toBe("23:00");
  });

  it("formats windows across midnight", () => {
    expect(api.formatWindow(1380, 1500)).toBe("23:00 - 01:00");
  });
});

describe("minutesDistance / minutesSpan", () => {
  it("returns the shortest circular distance", () => {
    expect(api.minutesDistance(60, 180)).toBe(120);
    expect(api.minutesDistance(180, 60)).toBe(120);
    expect(api.minutesDistance(23 * 60, 1 * 60)).toBe(120);
    expect(api.minutesDistance(0, 720)).toBe(720);
  });

  it("returns the forward span, including wrapped ranges", () => {
    expect(api.minutesSpan(60, 180)).toBe(120);
    expect(api.minutesSpan(23 * 60, 1 * 60)).toBe(120);
    expect(api.minutesSpan(0, 0)).toBe(24 * 60);
  });
});

describe("pad", () => {
  it("pads to two digits", () => {
    expect(api.pad(0)).toBe("00");
    expect(api.pad(7)).toBe("07");
    expect(api.pad(12)).toBe("12");
    expect(api.pad(123)).toBe("123");
  });
});

describe("easeInOut", () => {
  it("is monotonic between 0 and 1", () => {
    expect(api.easeInOut(0)).toBe(0);
    expect(api.easeInOut(0.5)).toBeCloseTo(0.5);
    expect(api.easeInOut(1)).toBe(1);
    expect(api.easeInOut(0.25)).toBeLessThan(api.easeInOut(0.75));
  });
});

describe("getChronotypeBias", () => {
  it("shifts early types earlier and late types later", () => {
    expect(api.getChronotypeBias("early")).toBe(-20);
    expect(api.getChronotypeBias("late")).toBe(25);
    expect(api.getChronotypeBias("balanced")).toBe(0);
    expect(api.getChronotypeBias(undefined)).toBe(0);
  });
});

describe("normalizeHourDifference", () => {
  it("keeps differences inside -12..12", () => {
    expect(api.normalizeHourDifference(0)).toBe(0);
    expect(api.normalizeHourDifference(8)).toBe(8);
    expect(api.normalizeHourDifference(15)).toBe(-9);
    expect(api.normalizeHourDifference(-15)).toBe(9);
    expect(api.normalizeHourDifference(12)).toBe(12);
    expect(api.normalizeHourDifference(-13)).toBe(11);
  });
});

describe("getDirection / getDirectionText", () => {
  it("maps signed differences to a direction", () => {
    expect(api.getDirection(0)).toBe("none");
    expect(api.getDirection(3)).toBe("east");
    expect(api.getDirection(-3)).toBe("west");
  });

  it("localizes the direction", () => {
    expect(api.getDirectionText("east")).toBe("向东");
    expect(api.getDirectionText("west")).toBe("向西");
    expect(api.getDirectionText("none")).toBe("无明显时差");
  });
});

describe("parseOffset", () => {
  it("parses GMT offsets in minutes", () => {
    expect(api.parseOffset("GMT")).toBe(0);
    expect(api.parseOffset("UTC")).toBe(0);
    expect(api.parseOffset("GMT+8")).toBe(480);
    expect(api.parseOffset("GMT+05:30")).toBe(330);
    expect(api.parseOffset("GMT-4")).toBe(-240);
    expect(api.parseOffset("GMT-03:30")).toBe(-210);
    expect(api.parseOffset("not-an-offset")).toBe(0);
  });
});

describe("resolvePhase / getDayLabel / parseDayOffset", () => {
  it("names the trip phase from the day offset", () => {
    expect(api.resolvePhase(-2)).toBe("准备期");
    expect(api.resolvePhase(0)).toBe("出发日");
    expect(api.resolvePhase(1)).toBe("抵达日");
    expect(api.resolvePhase(3)).toBe("恢复期");
  });

  it("labels days relative to departure", () => {
    expect(api.getDayLabel(-2)).toBe("D-2");
    expect(api.getDayLabel(0)).toBe("D0");
    expect(api.getDayLabel(2)).toBe("D+2");
  });

  it("parses a day label back to an offset", () => {
    expect(api.parseDayOffset("D-2")).toBe(-2);
    expect(api.parseDayOffset("D0")).toBe(0);
    expect(api.parseDayOffset("D+2")).toBe(2);
    expect(api.parseDayOffset("nonsense")).toBe(0);
    expect(api.parseDayOffset(undefined)).toBe(0);
  });
});

describe("timezoneCityLabel", () => {
  it("uses the city part of an IANA zone", () => {
    expect(api.timezoneCityLabel("Asia/Shanghai")).toBe("Shanghai");
    expect(api.timezoneCityLabel("America/Los_Angeles")).toBe("Los Angeles");
    expect(api.timezoneCityLabel("America/Argentina/Buenos_Aires")).toBe("Buenos Aires");
    expect(api.timezoneCityLabel("UTC")).toBe("UTC");
    expect(api.timezoneCityLabel("")).toBe("UTC");
  });
});

describe("splitWrappedRange", () => {
  it("returns a single range when it does not wrap", () => {
    expect(api.splitWrappedRange(60, 180)).toEqual([{ from: 60, to: 180 }]);
  });

  it("splits ranges that cross midnight", () => {
    expect(api.splitWrappedRange(23 * 60, 60)).toEqual([
      { from: 1380, to: 1440 },
      { from: 0, to: 60 },
    ]);
  });

  it("treats an empty range as a full day", () => {
    expect(api.splitWrappedRange(300, 300)).toEqual([{ from: 0, to: 1440 }]);
  });
});

describe("parseWindow", () => {
  it("parses a formatted window", () => {
    expect(api.parseWindow("07:30 - 09:00")).toEqual({ start: 450, end: 540 });
    expect(api.parseWindow("23:00-01:00")).toEqual({ start: 1380, end: 60 });
  });

  it("returns null for non window text", () => {
    expect(api.parseWindow("不建议")).toBeNull();
    expect(api.parseWindow("7:30 - 9:00")).toBeNull();
    expect(api.parseWindow(null)).toBeNull();
    expect(api.parseWindow(undefined)).toBeNull();
  });
});

describe("formatWindowBySwitch", () => {
  it("returns the raw value when it is not a window", () => {
    expect(api.formatWindowBySwitch("不建议")).toBe("不建议");
  });

  it("returns the window unchanged outside the departure day", () => {
    expect(
      api.formatWindowBySwitch("07:00 - 09:00", {
        isDepartureDay: false,
        departureMinute: 540,
        timeDifferenceMinutes: 180,
      })
    ).toBe("07:00 - 09:00");
  });

  it("returns the window unchanged when there is no time difference", () => {
    expect(
      api.formatWindowBySwitch("07:00 - 09:00", {
        isDepartureDay: true,
        departureMinute: 540,
        timeDifferenceMinutes: 0,
      })
    ).toBe("07:00 - 09:00");
  });

  it("converts only the part of the window after departure", () => {
    expect(
      api.formatWindowBySwitch("08:00 - 12:00", {
        isDepartureDay: true,
        departureMinute: 600,
        timeDifferenceMinutes: 180,
      })
    ).toBe("08:00 - 15:00");
  });

  it("keeps the end untouched when the window wraps past midnight", () => {
    expect(
      api.formatWindowBySwitch("23:00 - 01:00", {
        isDepartureDay: true,
        departureMinute: 600,
        timeDifferenceMinutes: 180,
      })
    ).toBe("02:00 - 01:00");
  });
});

describe("toDatetimeLocal", () => {
  it("formats a local date for a datetime-local input", () => {
    expect(api.toDatetimeLocal(new Date(2026, 2, 5, 9, 7))).toBe("2026-03-05T09:07");
  });
});

describe("getPillMeta", () => {
  it("maps known labels to a css class and icon", () => {
    expect(api.getPillMeta("强光")).toEqual({ kind: "pill-light-seek", icon: "☀" });
    expect(api.getPillMeta("找光").kind).toBe("pill-light-seek");
    expect(api.getPillMeta("一般光照").kind).toBe("pill-light-seek-soft");
    expect(api.getPillMeta("避光").kind).toBe("pill-light-avoid");
    expect(api.getPillMeta("咖啡因").kind).toBe("pill-caffeine");
    expect(api.getPillMeta("使用咖啡因").kind).toBe("pill-caffeine");
    expect(api.getPillMeta("避免咖啡因").kind).toBe("pill-caffeine-avoid");
    expect(api.getPillMeta("小睡").kind).toBe("pill-nap");
    expect(api.getPillMeta("疲劳可小睡").kind).toBe("pill-nap-soft");
    expect(api.getPillMeta("入睡").kind).toBe("pill-sleep");
    expect(api.getPillMeta("褪黑素").kind).toBe("pill-melatonin");
  });

  it("falls back to the wake pill", () => {
    expect(api.getPillMeta("起床")).toEqual({ kind: "pill-wake", icon: "☀" });
  });
});
