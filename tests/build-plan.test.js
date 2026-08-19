import { beforeAll, describe, expect, it } from "vitest";
import { createSupabaseStub, loadPlannerPage, stubSupabase } from "./helpers/load-page.js";

let api;

const baseInput = {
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

const eastInput = {
  ...baseInput,
  originTimezone: "Europe/London",
  destinationTimezone: "Asia/Shanghai",
  departureDatetime: "2026-03-05T13:00",
  arrivalDatetime: "2026-03-06T09:00",
};

beforeAll(async () => {
  stubSupabase(createSupabaseStub({ data: [], error: null }));
  api = await loadPlannerPage();
});

describe("validateInput", () => {
  it("accepts a complete input", () => {
    expect(() => api.validateInput(baseInput)).not.toThrow();
  });

  it("requires both timezones", () => {
    expect(() => api.validateInput({ ...baseInput, destinationTimezone: "" })).toThrow(
      "请选择出发和目的地时区。"
    );
  });

  it("requires both flight datetimes", () => {
    expect(() => api.validateInput({ ...baseInput, arrivalDatetime: "" })).toThrow(
      "请完整填写出发和到达时间。"
    );
  });

  it("requires the usual sleep schedule", () => {
    expect(() => api.validateInput({ ...baseInput, wakeTime: "" })).toThrow(
      "请填写平时的睡眠时间。"
    );
  });
});

describe("buildPlan", () => {
  it("rejects an arrival that is not after departure", () => {
    expect(() =>
      api.buildPlan({
        ...baseInput,
        originTimezone: "UTC",
        destinationTimezone: "UTC",
        departureDatetime: "2026-03-05T09:00",
        arrivalDatetime: "2026-03-05T08:00",
      })
    ).toThrow("到达时间必须晚于出发时间。请确认日期、航班时长和时区。");
  });

  it("summarizes a westbound flight", () => {
    const plan = api.buildPlan(baseInput);
    expect(plan.summary.direction).toBe("west");
    expect(plan.summary.timeDifferenceHours).toBe(-8);
    expect(plan.summary.absoluteDifference).toBe(8);
    expect(plan.summary.flightHours).toBeCloseTo(13, 5);
    expect(plan.summary.arrivalDayOffset).toBe(0);
    expect(plan.summary.departureOriginTime).toBe("09:00");
    expect(plan.summary.arrivalDestinationTime).toBe("14:00");
  });

  it("summarizes an eastbound flight that lands on the next local day", () => {
    const plan = api.buildPlan(eastInput);
    expect(plan.summary.direction).toBe("east");
    expect(plan.summary.timeDifferenceHours).toBe(8);
    expect(plan.summary.arrivalDayOffset).toBe(1);
  });

  it("reports no jet lag and no prep or recovery days for an equal offset trip", () => {
    const plan = api.buildPlan({
      ...baseInput,
      originTimezone: "Asia/Shanghai",
      destinationTimezone: "Asia/Singapore",
      departureDatetime: "2026-03-05T09:00",
      arrivalDatetime: "2026-03-05T14:00",
    });
    expect(plan.summary.direction).toBe("none");
    expect(plan.summary.absoluteDifference).toBe(0);
    expect(plan.summary.prepDays).toBe(0);
    expect(plan.summary.recoveryDays).toBe(0);
    expect(plan.dailyPlan).toHaveLength(1);
    expect(plan.dailyPlan[0].label).toBe("D0");
  });

  it("derives the plan length from prep and recovery days", () => {
    const plan = api.buildPlan(baseInput);
    expect(plan.summary.prepDays).toBe(3);
    expect(plan.summary.recoveryDays).toBe(6);
    expect(plan.dailyPlan).toHaveLength(10);
    expect(plan.dailyPlan[0].label).toBe("D-3");
    expect(plan.dailyPlan[3].label).toBe("D0");
    expect(plan.dailyPlan.at(-1).label).toBe("D+6");
  });

  it("caps prep days by the size of the time difference", () => {
    const plan = api.buildPlan({
      ...baseInput,
      originTimezone: "Asia/Shanghai",
      destinationTimezone: "Asia/Kolkata",
      departureDatetime: "2026-03-05T09:00",
      arrivalDatetime: "2026-03-05T13:00",
      prepDays: 5,
    });
    expect(plan.summary.absoluteDifference).toBe(2.5);
    expect(plan.summary.prepDays).toBe(2);
  });

  it("labels each day with its phase and reference timezone", () => {
    const plan = api.buildPlan(baseInput);
    const phases = plan.dailyPlan.map((day) => day.phase);
    expect(phases.slice(0, 3)).toEqual(["准备期", "准备期", "准备期"]);
    expect(phases[3]).toBe("出发日");
    expect(phases[4]).toBe("抵达日");
    expect(phases[5]).toBe("恢复期");

    expect(plan.dailyPlan[0].zone).toBe(baseInput.originTimezone);
    expect(plan.dailyPlan[3].zone).toBe(baseInput.originTimezone);
    expect(plan.dailyPlan[4].zone).toBe(baseInput.destinationTimezone);
  });

  it("starts from the usual schedule and ends aligned with destination time", () => {
    const plan = api.buildPlan(baseInput);
    expect(plan.dailyPlan[0].bedtime).toBe("23:00");
    expect(plan.dailyPlan[0].wakeTime).toBe("07:00");
    expect(plan.dailyPlan.at(-1).bedtime).toBe("23:00");
    expect(plan.dailyPlan.at(-1).wakeTime).toBe("07:00");
  });

  it("applies the chronotype bias to the first day", () => {
    const early = api.buildPlan({ ...baseInput, chronotype: "early" });
    const late = api.buildPlan({ ...baseInput, chronotype: "late" });
    expect(early.dailyPlan[0].wakeTime).toBe("06:40");
    expect(late.dailyPlan[0].wakeTime).toBe("07:25");
  });

  it("formats every window as a time range or an explicit fallback", () => {
    const plan = api.buildPlan(baseInput);
    const windowPattern = /^\d{2}:\d{2} - \d{2}:\d{2}$/;
    plan.dailyPlan.forEach((day) => {
      [day.sleepCore, day.lightBright, day.lightSome, day.lightAvoid, day.caffeineUse].forEach(
        (value) => {
          expect(windowPattern.test(value) || value === "不建议").toBe(true);
        }
      );
      expect(windowPattern.test(day.nap) || day.nap === "不建议").toBe(true);
      expect(windowPattern.test(day.napIfTired) || day.napIfTired === "按需").toBe(true);
      expect(day.notes.length).toBeGreaterThan(0);
    });
  });

  it("only suggests melatonin windows for eastbound trips when enabled", () => {
    const west = api.buildPlan(baseInput);
    expect(west.dailyPlan[0].melatonin).toBe("通常不作为首选");

    const disabled = api.buildPlan({ ...baseInput, melatoninOk: false });
    expect(disabled.dailyPlan[0].melatonin).toBe("未启用");

    const east = api.buildPlan(eastInput);
    expect(east.dailyPlan[0].melatonin).toMatch(/^\d{2}:\d{2} - \d{2}:\d{2}$/);
  });

  it("keeps the original input on the plan", () => {
    const plan = api.buildPlan(baseInput);
    expect(plan.input).toEqual(baseInput);
  });
});

describe("buildCloudPlanPayload", () => {
  it("builds a titled, human readable payload", () => {
    const plan = api.buildPlan(baseInput);
    const payload = api.buildCloudPlanPayload(plan);

    expect(payload.title).toContain("Shanghai → London");
    expect(payload.title).toContain(plan.summary.travelDate);
    expect(payload.meta).toEqual({
      originTimezone: "Asia/Shanghai",
      destinationTimezone: "Europe/London",
      direction: "west",
      absoluteDifference: 8,
      prepDays: 3,
      recoveryDays: 6,
      travelDate: plan.summary.travelDate,
    });

    const blocks = payload.content.split("\n\n");
    expect(blocks).toHaveLength(plan.dailyPlan.length);
    expect(blocks[0]).toContain("D-3");
    expect(blocks[0]).toContain(`- 起床: ${plan.dailyPlan[0].wakeTime}`);
  });

  it("omits melatonin lines when melatonin is not part of the plan", () => {
    const plan = api.buildPlan({ ...baseInput, melatoninOk: false });
    expect(api.buildCloudPlanPayload(plan).content).not.toContain("褪黑素:");
  });

  it("omits nap lines when no nap is suggested", () => {
    const plan = api.buildPlan(baseInput);
    const skipped = plan.dailyPlan.findIndex((day) => day.nap === "不建议");
    const content = api.buildCloudPlanPayload(plan).content.split("\n\n");
    if (skipped >= 0) {
      expect(content[skipped]).not.toContain("- 小睡:");
    }
    const napped = plan.dailyPlan.findIndex((day) => day.nap !== "不建议");
    expect(content[napped]).toContain("- 小睡:");
  });
});
