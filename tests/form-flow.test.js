import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createSupabaseStub, loadPlannerPage, stubSupabase } from "./helpers/load-page.js";

const STORAGE_KEY = "timeshifter-web-plan";

let api;

function field(id) {
  return document.getElementById(id);
}

function fillForm(overrides = {}) {
  const values = {
    "origin-timezone": "Asia/Shanghai",
    "destination-timezone": "Europe/London",
    "departure-datetime": "2026-03-05T09:00",
    "arrival-datetime": "2026-03-05T14:00",
    "sleep-time": "23:00",
    "wake-time": "07:00",
    chronotype: "balanced",
    "prep-days": "3",
    ...overrides,
  };
  Object.entries(values).forEach(([id, value]) => {
    field(id).value = value;
  });
  field("melatonin-ok").checked = true;
}

function submitForm() {
  field("planner-form").dispatchEvent(new Event("submit", { cancelable: true, bubbles: true }));
}

beforeAll(async () => {
  stubSupabase(createSupabaseStub({ data: [], error: null }));
  api = await loadPlannerPage();
});

beforeEach(() => {
  localStorage.clear();
  fillForm();
});

describe("bootstrap", () => {
  it("fills both timezone dropdowns with distinct defaults", () => {
    expect(field("origin-timezone").options.length).toBeGreaterThan(5);
    expect(field("destination-timezone").options.length).toBeGreaterThan(5);
    expect(field("origin-timezone").value).not.toBe("");
  });

  it("prefills the flight and sleep inputs", () => {
    expect(field("departure-datetime").value).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/);
    expect(field("arrival-datetime").value).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/);
  });

  it("reports the cloud connection state", () => {
    expect(field("cloud-status").textContent).toBe("已连接云端。");
  });
});

describe("submitting the form", () => {
  it("renders the plan, enables export and stores the input", () => {
    submitForm();

    expect(field("summary-content").querySelector(".summary-grid")).not.toBeNull();
    expect(field("timeline").querySelector(".continuous-board")).not.toBeNull();
    expect(field("export-calendar").disabled).toBe(false);

    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY));
    expect(stored.originTimezone).toBe("Asia/Shanghai");
    expect(stored.lastPlanInput.destinationTimezone).toBe("Europe/London");
    expect(api.getLastRenderedPlan().summary.direction).toBe("west");
  });

  it("shows the validation message and keeps export disabled on bad input", () => {
    fillForm({ "arrival-datetime": "2026-03-05T00:00" });

    submitForm();

    expect(field("summary-content").className).toBe("empty-state warning");
    expect(field("summary-content").textContent).toBe(
      "到达时间必须晚于出发时间。请确认日期、航班时长和时区。"
    );
    expect(field("timeline").textContent).toContain("请先修正输入信息");
    expect(field("export-calendar").disabled).toBe(true);
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
  });
});

describe("resetting the form", () => {
  it("clears the stored plan and restores the defaults", () => {
    submitForm();
    expect(localStorage.getItem(STORAGE_KEY)).not.toBeNull();

    field("reset-form").click();

    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
    expect(field("chronotype").value).toBe("balanced");
    expect(field("prep-days").value).toBe("3");
    expect(field("melatonin-ok").checked).toBe(true);
    expect(field("sleep-time").value).toBe("23:00");
    expect(field("wake-time").value).toBe("07:00");
    expect(field("destination-timezone").value).not.toBe(field("origin-timezone").value);
    expect(field("summary-content").className).toBe("empty-state");
    expect(field("export-calendar").disabled).toBe(true);
  });
});

describe("saving to the cloud", () => {
  it("asks for a plan first", async () => {
    field("reset-form").click();

    field("save-plan").click();
    await vi.waitFor(() => {
      expect(field("cloud-status").textContent).toBe("请先生成计划再保存。");
    });
  });

  it("reports a missing client", async () => {
    submitForm();
    api.setSupabaseClient(null);

    field("save-plan").click();
    await vi.waitFor(() => {
      expect(field("cloud-status").textContent).toBe("云端未连接，无法保存。");
    });
  });

  it("inserts the plan payload", async () => {
    submitForm();
    const client = createSupabaseStub({ error: null });
    api.setSupabaseClient(client);

    field("save-plan").click();
    await vi.waitFor(() => {
      expect(field("cloud-status").textContent).toBe("已保存到云端！");
    });

    expect(client.calls.table).toBe("plans");
    expect(client.calls.inserts).toHaveLength(1);
    expect(client.calls.inserts[0][0].title).toContain("Shanghai → London");
  });

  it("surfaces an insert error", async () => {
    submitForm();
    api.setSupabaseClient(createSupabaseStub({ error: { message: "boom" } }));

    field("save-plan").click();
    await vi.waitFor(() => {
      expect(field("cloud-status").textContent).toBe("保存失败：boom");
    });
  });
});

describe("exporting the calendar", () => {
  it("downloads an ics file for the rendered plan", () => {
    submitForm();

    const createObjectURL = vi.fn(() => "blob:plan");
    const revokeObjectURL = vi.fn();
    URL.createObjectURL = createObjectURL;
    URL.revokeObjectURL = revokeObjectURL;

    const clicked = [];
    const nativeClick = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function stubClick() {
      clicked.push({ href: this.href, download: this.download });
    };

    try {
      field("export-calendar").click();
    } finally {
      HTMLAnchorElement.prototype.click = nativeClick;
    }

    expect(createObjectURL).toHaveBeenCalledOnce();
    expect(createObjectURL.mock.calls[0][0].type).toBe("text/calendar;charset=utf-8");
    expect(clicked).toHaveLength(1);
    expect(clicked[0].download).toMatch(/^timeshifter-\d{8}\.ics$/);
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:plan");
    expect(document.querySelector("a[download]")).toBeNull();
  });

  it("does nothing without a rendered plan", () => {
    field("reset-form").click();
    const createObjectURL = vi.fn(() => "blob:plan");
    URL.createObjectURL = createObjectURL;

    field("export-calendar").click();

    expect(createObjectURL).not.toHaveBeenCalled();
  });
});

describe("restoring a saved plan", () => {
  it("re-renders the last plan stored in localStorage", async () => {
    submitForm();
    const stored = localStorage.getItem(STORAGE_KEY);
    document.getElementById("summary-content").innerHTML = "";

    localStorage.setItem(STORAGE_KEY, stored);
    api.restoreSavedPlan();

    expect(field("summary-content").querySelector(".summary-grid")).not.toBeNull();
    expect(field("chronotype").value).toBe("balanced");
  });

  it("drops a stored plan whose origin and destination are identical", () => {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ originTimezone: "UTC", destinationTimezone: "UTC" })
    );

    api.restoreSavedPlan();

    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
  });

  it("ignores unparsable stored data", () => {
    localStorage.setItem(STORAGE_KEY, "{not json");
    expect(() => api.restoreSavedPlan()).not.toThrow();
  });
});
