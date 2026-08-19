import { beforeAll, describe, expect, it } from "vitest";
import { createSupabaseStub, loadPlannerPage, stubSupabase } from "./helpers/load-page.js";

let api;
let plan;

const input = {
  originTimezone: "Asia/Shanghai",
  destinationTimezone: "Europe/London",
  departureDatetime: "2026-03-05T09:00",
  arrivalDatetime: "2026-03-05T14:00",
  sleepTime: "23:00",
  wakeTime: "07:00",
  chronotype: "balanced",
  prepDays: 3,
  melatoninOk: true,
};

beforeAll(async () => {
  stubSupabase(createSupabaseStub({ data: [], error: null }));
  api = await loadPlannerPage();
  plan = api.buildPlan(input);
});

describe("date helpers", () => {
  it("formats and parses ICS dates", () => {
    const date = new Date(2026, 2, 5, 9, 30, 15);
    expect(api.formatIcsDate(date)).toBe("20260305");
    expect(api.toIcsDateTime(date)).toBe("20260305T093015");
    expect(api.parseIcsDate("20260305")).toEqual(new Date(2026, 2, 5));
  });

  it("adds minutes and days without mutating the input", () => {
    const date = new Date(2026, 2, 5, 23, 30);
    expect(api.addMinutes(date, 45)).toEqual(new Date(2026, 2, 6, 0, 15));
    expect(api.addDays(date, 2)).toEqual(new Date(2026, 2, 7, 23, 30));
    expect(api.addDays(new Date(2026, 11, 31), 1)).toEqual(new Date(2027, 0, 1));
    expect(date).toEqual(new Date(2026, 2, 5, 23, 30));
  });

  it("combines a date with a wall clock time", () => {
    expect(api.combineDateAndTime(new Date(2026, 2, 5, 18, 45), "07:15")).toEqual(
      new Date(2026, 2, 5, 7, 15, 0, 0)
    );
  });
});

describe("escapeIcsText", () => {
  it("escapes the characters that are special in ICS", () => {
    expect(api.escapeIcsText("a,b;c\nd\\e")).toBe("a\\,b\\;c\\nd\\\\e");
  });

  it("stringifies non string input", () => {
    expect(api.escapeIcsText(42)).toBe("42");
  });
});

describe("buildIcsFilename", () => {
  it("keeps the first eight digits of the travel date", () => {
    expect(api.buildIcsFilename("2026年3月5日 09:00")).toBe("timeshifter-20263509.ics");
  });

  it("falls back when the travel date has no digits", () => {
    expect(api.buildIcsFilename("未知日期")).toBe("timeshifter-plan.ics");
  });
});

describe("getEventDateFromDayLabel", () => {
  it("offsets the departure date by the day label", () => {
    const departure = api.zonedDateTimeToUtc(input.departureDatetime, input.originTimezone);
    const base = new Date(departure.getTime());

    const d0 = api.getEventDateFromDayLabel(plan, "D0", 0);
    expect(d0).toEqual(new Date(base.getFullYear(), base.getMonth(), base.getDate()));

    const minusTwo = api.getEventDateFromDayLabel(plan, "D-2", 0);
    expect(api.formatIcsDate(minusTwo)).toBe(api.formatIcsDate(api.addDays(d0, -2)));

    const plusThree = api.getEventDateFromDayLabel(plan, "D+3", 0);
    expect(api.formatIcsDate(plusThree)).toBe(api.formatIcsDate(api.addDays(d0, 3)));
  });

  it("falls back to the array index for unparsable labels", () => {
    const d0 = api.getEventDateFromDayLabel(plan, "D0", 0);
    expect(api.formatIcsDate(api.getEventDateFromDayLabel(plan, "???", 2))).toBe(
      api.formatIcsDate(api.addDays(d0, 2))
    );
  });
});

describe("buildIcsCalendar", () => {
  let ics;
  let lines;

  beforeAll(() => {
    ics = api.buildIcsCalendar(plan);
    lines = ics.split("\r\n");
  });

  it("uses CRLF line endings and a trailing newline", () => {
    expect(ics.endsWith("\r\n")).toBe(true);
    expect(ics).not.toMatch(/[^\r]\n/);
  });

  it("wraps the events in a valid calendar envelope", () => {
    expect(lines[0]).toBe("BEGIN:VCALENDAR");
    expect(lines).toContain("VERSION:2.0");
    expect(lines).toContain("CALSCALE:GREGORIAN");
    expect(lines.at(-2)).toBe("END:VCALENDAR");
  });

  it("balances every VEVENT block", () => {
    const begins = lines.filter((line) => line === "BEGIN:VEVENT").length;
    const ends = lines.filter((line) => line === "END:VEVENT").length;
    expect(begins).toBe(ends);
    expect(begins).toBeGreaterThanOrEqual(plan.dailyPlan.length);
  });

  it("creates one all day summary event per plan day", () => {
    const allDay = lines.filter((line) => line.startsWith("DTSTART;VALUE=DATE:"));
    expect(allDay).toHaveLength(plan.dailyPlan.length);
  });

  it("gives every event a unique uid and a timestamp", () => {
    const uids = lines.filter((line) => line.startsWith("UID:"));
    const stamps = lines.filter((line) => line.startsWith("DTSTAMP:"));
    expect(new Set(uids).size).toBe(uids.length);
    expect(stamps).toHaveLength(uids.length);
    uids.forEach((uid) => expect(uid.endsWith("@timeshifter-web")).toBe(true));
  });

  it("escapes the day notes inside the description", () => {
    const descriptions = lines.filter((line) => line.startsWith("DESCRIPTION:"));
    expect(descriptions.length).toBeGreaterThan(0);
    expect(descriptions.some((line) => line.includes("\\n"))).toBe(true);
    expect(descriptions.every((line) => !line.includes("\r"))).toBe(true);
  });

  it("mentions every plan day label in a summary", () => {
    const summaries = lines.filter((line) => line.startsWith("SUMMARY:")).join("\n");
    plan.dailyPlan.forEach((day) => {
      expect(summaries).toContain(day.label);
    });
  });

  it("skips events for windows that are not scheduled", () => {
    const noNapPlan = {
      ...plan,
      dailyPlan: [
        {
          ...plan.dailyPlan[0],
          nap: "不建议",
          napIfTired: "按需",
          melatonin: "通常不作为首选",
        },
      ],
    };
    const summaries = api
      .buildIcsCalendar(noNapPlan)
      .split("\r\n")
      .filter((line) => line.startsWith("SUMMARY:"))
      .join("\n");
    expect(summaries).not.toContain("小睡");
    expect(summaries).not.toContain("褪黑素");
  });
});
