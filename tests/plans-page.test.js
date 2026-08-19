import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { createSupabaseStub, loadPlansPage, stubSupabase } from "./helpers/load-page.js";

let api;

const savedPlan = {
  id: "1",
  created_at: "2026-03-05T10:00:00Z",
  title: "Shanghai → London · 2026年3月5日 09:00",
  content: "D0 3月5日周四（出发日）\n- 睡眠: 23:00 - 07:00\n\nD+1 3月6日周五（抵达日）",
  meta: {
    originTimezone: "Asia/Shanghai",
    destinationTimezone: "Europe/London",
    direction: "west",
    absoluteDifference: 8,
    prepDays: 3,
    recoveryDays: 6,
  },
};

beforeAll(async () => {
  stubSupabase(createSupabaseStub({ data: [], error: null }));
  api = await loadPlansPage();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("timezoneCityLabel", () => {
  it("uses the city part of an IANA zone", () => {
    expect(api.timezoneCityLabel("Europe/London")).toBe("London");
    expect(api.timezoneCityLabel("America/Los_Angeles")).toBe("Los Angeles");
    expect(api.timezoneCityLabel(undefined)).toBe("未知");
  });
});

describe("formatDirection / getDirectionIcon", () => {
  it("localizes the flight direction", () => {
    expect(api.formatDirection("east")).toBe("东行");
    expect(api.formatDirection("west")).toBe("西行");
    expect(api.formatDirection("none")).toBe("无明显时差");
    expect(api.formatDirection(undefined)).toBe("-");
  });

  it("picks an icon per direction", () => {
    expect(api.getDirectionIcon("east")).toBe("🧭");
    expect(api.getDirectionIcon("west")).toBe("🧭");
    expect(api.getDirectionIcon(undefined)).toBe("—");
  });
});

describe("formatHours / formatDays", () => {
  it("formats numeric metadata", () => {
    expect(api.formatHours(8)).toBe("8.0h");
    expect(api.formatHours(2.5)).toBe("2.5h");
    expect(api.formatDays(3)).toBe("3 天");
  });

  it("falls back for missing metadata", () => {
    expect(api.formatHours(undefined)).toBe("-");
    expect(api.formatHours("8")).toBe("-");
    expect(api.formatDays(null)).toBe("-");
  });
});

describe("simplifyContent", () => {
  it("drops blank lines", () => {
    expect(api.simplifyContent("a\n\nb\n\n\nc")).toBe("a\nb\nc");
    expect(api.simplifyContent("")).toBe("");
  });
});

describe("formatDate", () => {
  it("returns an empty string for missing dates", () => {
    expect(api.formatDate(undefined)).toBe("");
  });

  it("returns the raw value when it is not a date", () => {
    expect(api.formatDate("not-a-date")).toBe("not-a-date");
  });

  it("uses relative wording for recent dates", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-03-05T12:00:00Z"));

    expect(api.formatDate("2026-03-05T09:30:00Z")).toBe("今天 09:30");
    expect(api.formatDate("2026-03-04T09:30:00Z")).toBe("昨天 09:30");
    expect(api.formatDate("2026-03-02T09:30:00Z")).toBe("3 天前");
  });

  it("falls back to a short date for older entries", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-03-05T12:00:00Z"));

    expect(api.formatDate("2026-01-15T09:30:00Z")).toBe("1月15日");
  });
});

describe("createPill", () => {
  it("renders a label and an icon prefixed value", () => {
    const pill = api.createPill("时差", "8.0h", "⏱");
    expect(pill.className).toBe("plan-pill");
    expect(pill.querySelector("span").textContent).toBe("时差");
    expect(pill.querySelector("strong").textContent).toBe("⏱ 8.0h");
  });

  it("omits the icon when there is none", () => {
    expect(api.createPill("时差", "8.0h").querySelector("strong").textContent).toBe("8.0h");
  });
});

describe("createPlanCard", () => {
  it("renders the title, route, pills and content of a saved plan", () => {
    const card = api.createPlanCard(savedPlan, 2);
    expect(card.className).toBe("plan-item");
    expect(card.style.animationDelay).toBe("120ms");
    expect(card.querySelector(".plan-item-title").textContent).toBe(savedPlan.title);
    expect(card.querySelector(".plan-item-route").textContent).toContain("Shanghai");
    expect(card.querySelector(".plan-item-route").textContent).toContain("London");

    const pillValues = [...card.querySelectorAll(".plan-pill strong")].map(
      (node) => node.textContent
    );
    expect(pillValues).toEqual(["🧭 西行", "⏱ 8.0h", "📅 3 天", "🔄 6 天"]);
    expect(card.querySelector(".plan-item-content").textContent).toBe(
      api.simplifyContent(savedPlan.content)
    );
  });

  it("falls back for a plan without a title or metadata", () => {
    const card = api.createPlanCard({ id: "2" }, 0);
    expect(card.querySelector(".plan-item-title").textContent).toBe("未命名计划");
    expect(card.querySelector(".plan-item-route")).toBeNull();
    const pillValues = [...card.querySelectorAll(".plan-pill strong")].map(
      (node) => node.textContent
    );
    expect(pillValues).toEqual(["— -", "⏱ -", "📅 -", "🔄 -"]);
    expect(card.querySelector(".plan-item-content").textContent).toBe("");
  });
});

describe("renderEmpty", () => {
  it("replaces the list with an empty state", () => {
    const plansList = document.getElementById("plans-list");
    plansList.append(document.createElement("div"));

    api.renderEmpty("暂无已保存计划", "生成并保存第一份计划后，它将出现在这里。");

    expect(plansList.children).toHaveLength(1);
    expect(plansList.querySelector(".plans-empty-text").textContent).toContain("暂无已保存计划");
  });
});

describe("loadPlans", () => {
  it("reports a missing supabase client", async () => {
    api.setSupabaseClient(null);
    await api.loadPlans();
    expect(document.getElementById("plans-status").textContent).toBe("Supabase 未初始化。");
  });

  it("renders one card per saved plan and a count badge", async () => {
    const client = createSupabaseStub({ data: [savedPlan, { ...savedPlan, id: "2" }], error: null });
    api.setSupabaseClient(client);

    await api.loadPlans();

    expect(client.calls.table).toBe("plans");
    expect(client.calls.orders).toEqual([["created_at", { ascending: false }]]);
    expect(document.querySelector(".plan-count-badge").textContent).toBe("共 2 份计划");
    expect(document.getElementById("plans-list").children).toHaveLength(2);
  });

  it("shows the empty state when nothing is saved", async () => {
    api.setSupabaseClient(createSupabaseStub({ data: [], error: null }));

    await api.loadPlans();

    expect(document.getElementById("plans-status").textContent).toBe("");
    expect(document.querySelector(".plans-empty-text").textContent).toContain("暂无已保存计划");
  });

  it("surfaces a query error", async () => {
    api.setSupabaseClient(createSupabaseStub({ data: null, error: { message: "boom" } }));

    await api.loadPlans();

    expect(document.getElementById("plans-status").textContent).toBe("加载失败：boom");
    expect(document.getElementById("plans-list").children).toHaveLength(0);
  });
});
