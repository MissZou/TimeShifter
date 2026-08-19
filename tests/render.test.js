import { beforeAll, beforeEach, describe, expect, it } from "vitest";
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

describe("formatLongDate / formatHm", () => {
  it("formats an instant in the requested zone", () => {
    const instant = new Date("2026-03-05T01:00:00Z");
    expect(api.formatLongDate(instant, "Asia/Shanghai")).toBe("2026年3月5日 09:00");
    expect(api.formatHm(instant, "Asia/Shanghai")).toBe("09:00");
    expect(api.formatHm(instant, "Europe/London")).toBe("01:00");
  });
});

describe("renderSummary", () => {
  beforeEach(() => {
    api.renderSummary(plan.summary);
  });

  it("fills the summary card with the trip statistics", () => {
    const summaryContent = document.getElementById("summary-content");
    expect(summaryContent.className).toBe("");
    const stats = [...summaryContent.querySelectorAll(".summary-stat strong")].map(
      (node) => node.textContent
    );
    expect(stats).toEqual(["向西", "8.0 小时", "3 天准备 + 6 天恢复", "13.0 小时"]);
    expect(summaryContent.querySelector(".summary-lead").textContent).toContain(
      plan.summary.travelDate
    );
  });

  it("switches the focus text and notes when there is no jet lag", () => {
    api.renderSummary({ ...plan.summary, direction: "none", absoluteDifference: 0 });
    const summaryContent = document.getElementById("summary-content");
    expect(summaryContent.textContent).toContain("保持补水、规律进餐和正常睡眠");
    expect(summaryContent.textContent).toContain("几乎没有时差负担");
  });

  it("uses the eastbound focus text", () => {
    api.renderSummary({ ...plan.summary, direction: "east" });
    expect(document.getElementById("summary-content").textContent).toContain(
      "提前作息和早段光照"
    );
  });
});

describe("renderTimeline", () => {
  beforeEach(() => {
    api.renderTimeline(plan);
  });

  it("renders one interactive day row per plan day", () => {
    const timeline = document.getElementById("timeline");
    expect(timeline.className).toBe("timeline timeline-continuous");
    const dayButtons = timeline.querySelectorAll(".day-chip");
    expect(dayButtons).toHaveLength(plan.dailyPlan.length);
    expect(dayButtons[0].textContent).toContain(plan.dailyPlan[0].label);
  });

  it("shows the day notes in the detail panel when a day is clicked", () => {
    const timeline = document.getElementById("timeline");
    const dayButton = timeline.querySelectorAll(".day-chip")[1];
    dayButton.click();

    expect(dayButton.classList.contains("is-active")).toBe(true);
    const panel = timeline.querySelector(".timeline-detail-panel");
    expect(panel.querySelector(".detail-source").textContent).toBe("日建议");
    expect(panel.querySelector(".detail-title").textContent).toBe(plan.dailyPlan[1].title);
    expect(panel.querySelectorAll(".detail-list li")).toHaveLength(
      plan.dailyPlan[1].notes.length
    );
  });

  it("shows window details when a track block is clicked", () => {
    const timeline = document.getElementById("timeline");
    const segment = timeline.querySelector(".track-pill");
    expect(segment).not.toBeNull();
    segment.click();

    const panel = timeline.querySelector(".timeline-detail-panel");
    expect(panel.querySelector(".detail-source").textContent).toBe("块建议");
    expect(panel.querySelectorAll(".detail-list li")).toHaveLength(3);
    expect(segment.classList.contains("is-active")).toBe(true);
  });

  it("keeps only one element active at a time", () => {
    const timeline = document.getElementById("timeline");
    const [first, second] = timeline.querySelectorAll(".day-chip");
    first.click();
    second.click();
    expect(first.classList.contains("is-active")).toBe(false);
    expect(second.classList.contains("is-active")).toBe(true);
  });

  it("marks the departure day and draws the flight path", () => {
    const timeline = document.getElementById("timeline");
    expect(timeline.querySelector(".departure-switch-marker")).not.toBeNull();
    expect(timeline.querySelector(".flight-path-line")).not.toBeNull();
    expect(timeline.querySelectorAll(".flight-path-node")).toHaveLength(2);
  });

  it("labels 24 hours for every plan day on both rails", () => {
    const timeline = document.getElementById("timeline");
    const left = timeline.querySelectorAll(
      ".track-hours:not(.track-hours-right) .track-hour-item"
    );
    const right = timeline.querySelectorAll(".track-hours-right .track-hour-item");
    expect(left).toHaveLength(plan.dailyPlan.length * 24);
    expect(right).toHaveLength(plan.dailyPlan.length * 24);
  });
});

describe("renderPlan", () => {
  it("renders both the summary and the timeline", () => {
    document.getElementById("summary-content").innerHTML = "";
    document.getElementById("timeline").replaceChildren();

    api.renderPlan(plan);

    expect(document.getElementById("summary-content").querySelector(".summary-grid")).not.toBeNull();
    expect(document.getElementById("timeline").querySelector(".continuous-board")).not.toBeNull();
  });
});

describe("buildDayRightMeta", () => {
  it("shows the origin city before departure and the destination city after", () => {
    expect(api.buildDayRightMeta({ label: "D-1" }, plan.summary)).toBe("Shanghai 00:00");
    expect(api.buildDayRightMeta({ label: "D0" }, plan.summary)).toBe(
      `London ${plan.summary.departureAsDestinationTime}`
    );
    expect(api.buildDayRightMeta({ label: "D+2" }, plan.summary)).toBe("London 00:00");
  });

  it("falls back to midnight when the departure time is unknown", () => {
    expect(
      api.buildDayRightMeta({ label: "D0" }, { ...plan.summary, departureAsDestinationTime: "" })
    ).toBe("London 00:00");
  });
});
