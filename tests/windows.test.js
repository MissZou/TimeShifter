import { beforeAll, describe, expect, it } from "vitest";
import { createSupabaseStub, loadPlannerPage, stubSupabase } from "./helpers/load-page.js";

let api;
const WAKE = 7 * 60;
const BED = 23 * 60;

beforeAll(async () => {
  stubSupabase(createSupabaseStub({ data: [], error: null }));
  api = await loadPlannerPage();
});

describe("getLightWindows", () => {
  it("keeps a mild morning light plan when there is no jet lag", () => {
    expect(api.getLightWindows("none", WAKE, BED)).toEqual({
      bright: [WAKE + 30, WAKE + 120],
      some: [WAKE + 120, WAKE + 210],
      avoid: [BED - 90, BED],
    });
  });

  it("front loads light and widens the evening avoid window when flying east", () => {
    expect(api.getLightWindows("east", WAKE, BED, { remainingShiftRatio: 1 })).toEqual({
      bright: [WAKE + 20, WAKE + 120],
      some: [WAKE + 120, WAKE + 240],
      avoid: [BED - 180, BED],
    });
  });

  it("relaxes the east plan once almost no shift is left", () => {
    expect(api.getLightWindows("east", WAKE, BED, { remainingShiftRatio: 0.1 })).toEqual({
      bright: [WAKE + 40, WAKE + 120],
      some: [WAKE + 120, WAKE + 210],
      avoid: [BED - 90, BED],
    });
  });

  it("moves light to the evening and avoids morning light when flying west", () => {
    expect(api.getLightWindows("west", WAKE, BED, { remainingShiftRatio: 1 })).toEqual({
      bright: [BED - 360, BED - 210],
      some: [BED - 210, BED - 90],
      avoid: [WAKE, WAKE + 120],
    });
  });

  it("relaxes the west plan once almost no shift is left", () => {
    expect(api.getLightWindows("west", WAKE, BED, { remainingShiftRatio: 0.2 })).toEqual({
      bright: [WAKE + 60, WAKE + 150],
      some: [WAKE + 150, WAKE + 240],
      avoid: [BED - 90, BED],
    });
  });
});

describe("getCaffeineWindows", () => {
  it("stops caffeine eight hours before bedtime", () => {
    expect(api.getCaffeineWindows(WAKE, BED)).toEqual({
      use: [WAKE + 30, BED - 480],
      avoid: [BED - 480, BED + 120],
    });
  });
});

describe("getNapWindows", () => {
  it("allows a scheduled nap on travel days", () => {
    expect(api.getNapWindows(WAKE, BED, { phase: "出发日", direction: "none" })).toEqual({
      nap: [WAKE + 420, WAKE + 480],
      napIfTired: [WAKE + 360, WAKE + 540],
    });
    expect(api.getNapWindows(WAKE, BED, { phase: "抵达日", direction: "none" }).nap).not.toBeNull();
  });

  it("allows a scheduled nap while a large shift remains", () => {
    expect(
      api.getNapWindows(WAKE, BED, {
        phase: "恢复期",
        direction: "east",
        remainingShiftRatio: 0.5,
      }).nap
    ).toEqual([WAKE + 420, WAKE + 480]);
  });

  it("drops the scheduled nap on ordinary days", () => {
    expect(
      api.getNapWindows(WAKE, BED, {
        phase: "恢复期",
        direction: "east",
        remainingShiftRatio: 0.1,
      })
    ).toEqual({
      nap: null,
      napIfTired: [WAKE + 360, WAKE + 540],
    });
    expect(api.getNapWindows(WAKE, BED, { phase: "准备期", direction: "none" }).nap).toBeNull();
  });
});

describe("toIntervals", () => {
  it("returns interval pairs, splitting wrapped windows", () => {
    expect(api.toIntervals([60, 180])).toEqual([[60, 180]]);
    expect(api.toIntervals([1380, 420])).toEqual([
      [1380, 1440],
      [0, 420],
    ]);
  });

  it("returns nothing for a missing window", () => {
    expect(api.toIntervals(null)).toEqual([]);
  });
});

describe("subtractSingleInterval", () => {
  it("keeps the segment when there is no overlap", () => {
    expect(api.subtractSingleInterval([0, 60], [60, 120])).toEqual([[0, 60]]);
  });

  it("trims overlapping edges", () => {
    expect(api.subtractSingleInterval([0, 120], [60, 200])).toEqual([[0, 60]]);
    expect(api.subtractSingleInterval([0, 120], [-30, 60])).toEqual([[60, 120]]);
  });

  it("splits the segment when the blocker sits inside it", () => {
    expect(api.subtractSingleInterval([0, 120], [40, 80])).toEqual([
      [0, 40],
      [80, 120],
    ]);
  });

  it("removes the segment when it is fully blocked", () => {
    expect(api.subtractSingleInterval([30, 60], [0, 120])).toEqual([]);
  });
});

describe("subtractIntervalSet", () => {
  it("applies every blocker in turn", () => {
    expect(
      api.subtractIntervalSet([0, 300], [
        [50, 100],
        [200, 220],
      ])
    ).toEqual([
      [0, 50],
      [100, 200],
      [220, 300],
    ]);
  });
});

describe("subtractWindowByIntervals", () => {
  it("returns null when the window is missing", () => {
    expect(api.subtractWindowByIntervals(null, [[0, 60]])).toBeNull();
  });

  it("returns the window untouched when nothing is blocked", () => {
    expect(api.subtractWindowByIntervals([60, 180], [])).toEqual([60, 180]);
  });

  it("keeps the longest remaining fragment", () => {
    expect(
      api.subtractWindowByIntervals([0, 600], [
        [100, 120],
        [300, 500],
      ])
    ).toEqual([120, 300]);
  });

  it("keeps the first fragment when several are equally long", () => {
    expect(
      api.subtractWindowByIntervals([0, 300], [
        [100, 200],
      ])
    ).toEqual([0, 100]);
  });

  it("returns null when the window is fully blocked", () => {
    expect(api.subtractWindowByIntervals([60, 180], [[0, 24 * 60]])).toBeNull();
  });
});

describe("clampWindowMinimumDuration", () => {
  it("keeps windows that are long enough", () => {
    expect(api.clampWindowMinimumDuration([60, 120], 30)).toEqual([60, 120]);
  });

  it("drops windows shorter than the minimum", () => {
    expect(api.clampWindowMinimumDuration([60, 70], 30)).toBeNull();
    expect(api.clampWindowMinimumDuration(null, 30)).toBeNull();
  });
});

describe("normalizeLightWindows", () => {
  it("removes sleep time and overlaps between light windows", () => {
    const light = {
      bright: [WAKE + 20, WAKE + 120],
      some: [WAKE + 60, WAKE + 240],
      avoid: [BED - 180, BED + 60],
    };
    const result = api.normalizeLightWindows(light, [BED, WAKE]);
    expect(result.bright).toEqual([WAKE + 20, WAKE + 120]);
    expect(result.some).toEqual([WAKE + 120, WAKE + 240]);
    expect(result.avoid).toEqual([BED - 180, BED]);
  });

  it("drops a light window that is entirely inside the sleep window", () => {
    const light = {
      bright: [BED + 60, BED + 120],
      some: [WAKE + 120, WAKE + 240],
      avoid: [BED - 90, BED],
    };
    expect(api.normalizeLightWindows(light, [BED, WAKE]).bright).toBeNull();
  });
});

describe("normalizeCaffeineWindows", () => {
  it("keeps a usable window and trims the avoid window", () => {
    const result = api.normalizeCaffeineWindows({
      use: [WAKE + 30, BED - 480],
      avoid: [BED - 480, BED + 120],
    });
    expect(result.use).toEqual([WAKE + 30, BED - 480]);
    expect(result.avoid).toEqual([BED - 480, 24 * 60]);
  });

  it("drops a caffeine window shorter than 20 minutes", () => {
    const result = api.normalizeCaffeineWindows({
      use: [600, 610],
      avoid: [610, 900],
    });
    expect(result.use).toBeNull();
    expect(result.avoid).toEqual([610, 900]);
  });
});

describe("normalizeSleepWindows", () => {
  it("keeps naps out of the main sleep window", () => {
    const result = api.normalizeSleepWindows({
      sleep: [BED, WAKE],
      nap: [WAKE + 420, WAKE + 480],
      napIfTired: [WAKE + 360, WAKE + 540],
    });
    expect(result.sleep).toEqual([BED, WAKE]);
    expect(result.nap).toEqual([WAKE + 420, WAKE + 480]);
    expect(result.napIfTired).toEqual([WAKE + 360, WAKE + 420]);
  });

  it("passes through a missing nap", () => {
    const result = api.normalizeSleepWindows({
      sleep: [BED, WAKE],
      nap: null,
      napIfTired: [WAKE + 360, WAKE + 540],
    });
    expect(result.nap).toBeNull();
    expect(result.napIfTired).toEqual([WAKE + 360, WAKE + 540]);
  });
});

describe("formatMelatonin", () => {
  it("is only suggested for eastbound trips", () => {
    expect(api.formatMelatonin("none", BED)).toBe("通常不需要");
    expect(api.formatMelatonin("west", BED)).toBe("通常不作为首选");
    expect(api.formatMelatonin("east", BED)).toBe("19:00 - 20:00");
  });
});

describe("getDayNotes", () => {
  it("marks preparation days as a trial run", () => {
    const notes = api.getDayNotes({
      direction: "east",
      dayOffset: -2,
      phase: "准备期",
      bedtime: BED,
      wakeTime: WAKE,
      melatoninOk: false,
    });
    expect(notes[0]).toContain("试运行");
    expect(notes.some((note) => note.includes("褪黑素"))).toBe(false);
  });

  it("adds melatonin guidance only when the traveller opted in", () => {
    const notes = api.getDayNotes({
      direction: "east",
      dayOffset: 2,
      phase: "恢复期",
      bedtime: BED,
      wakeTime: WAKE,
      melatoninOk: true,
    });
    expect(notes.some((note) => note.includes("褪黑素"))).toBe(true);
  });

  it("adds flight notes on the departure day and arrival notes on landing day", () => {
    const departure = api.getDayNotes({
      direction: "west",
      dayOffset: 0,
      phase: "出发日",
      bedtime: BED,
      wakeTime: WAKE,
      melatoninOk: false,
    });
    expect(departure.some((note) => note.includes("航班上优先补水"))).toBe(true);

    const arrival = api.getDayNotes({
      direction: "west",
      dayOffset: 1,
      phase: "抵达日",
      bedtime: BED,
      wakeTime: WAKE,
      melatoninOk: false,
    });
    expect(arrival.some((note) => note.includes("落地后"))).toBe(true);
  });

  it("tells travellers without jet lag to keep their routine", () => {
    const notes = api.getDayNotes({
      direction: "none",
      dayOffset: 1,
      phase: "抵达日",
      bedtime: BED,
      wakeTime: WAKE,
      melatoninOk: true,
    });
    expect(notes.some((note) => note.includes("没有明显时差"))).toBe(true);
  });

  it("warns when the suggested sleep window is shorter than six hours", () => {
    const notes = api.getDayNotes({
      direction: "east",
      dayOffset: 2,
      phase: "恢复期",
      bedtime: 60,
      wakeTime: 5 * 60,
      melatoninOk: false,
    });
    expect(notes.some((note) => note.includes("睡眠窗口偏短"))).toBe(true);
  });
});
