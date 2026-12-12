import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createSectionListJump,
  findSectionRow,
  latestHighlight,
  readHighlight,
} from "./section-list-jump";

describe("finding an event across days", () => {
  const days = [
    { data: [] },
    { data: [{ id: "workshop" }, { id: "break" }, { id: "dance" }] },
  ];

  it("counts gap rows and leaves the header to the native jump", () => {
    expect(findSectionRow(days, (row) => row.id === "dance")).toEqual({
      sectionIndex: 1,
      itemIndex: 2,
      id: "dance",
    });
  });

  it("ignores missing or filtered events", () => {
    expect(findSectionRow(days, (row) => row.id === "gone")).toBeNull();
  });
});

describe("returning to a convention from Schedule", () => {
  const first = { id: "con", highlightEventId: "fri", highlightAt: "900" };
  const second = { id: "con", highlightEventId: "sat", highlightAt: "1100" };

  it("keeps the second day when the native tab replays the first tap", () => {
    const selected = latestHighlight(first, second);
    expect(selected).toBe(second);
    expect(latestHighlight(selected, first)).toBe(second);
    expect(latestHighlight(selected, { ...second })).toBe(second);
  });

  it("reopens drop-ins after clearing them and ignores replays in either direction", () => {
    const link = { id: "con", dropIns: "1", highlightAt: "1000" };
    const initial = readHighlight(link, 1200);
    expect(initial.dropIns).toBe("1");
    expect(latestHighlight(initial, first)).toBe(initial);
    const repeat = readHighlight({ ...link, highlightAt: "1200" }, 1200);
    expect(latestHighlight(initial, repeat)).toBe(repeat);
    expect(latestHighlight(second, initial)).toBe(second);
    expect(latestHighlight(second, repeat)).toBe(repeat);
    expect(latestHighlight(repeat, initial)).toBe(repeat);
    expect(latestHighlight(initial, { id: "con" })).toEqual({ id: "con" });
  });

  it("keeps a specific event authoritative over a conflicting drop-in filter", () => {
    expect(readHighlight({ ...first, dropIns: "1" }, 1200)).toEqual(first);
    expect(
      readHighlight({ id: "con", dropIns: ["1"] }).dropIns,
    ).toBeUndefined();
    const base = { id: "con" };
    const legacy = readHighlight({ ...base, dropIns: "1" });
    expect(latestHighlight(base, legacy)).toBe(legacy);
    expect(latestHighlight(legacy, base)).toBe(base);
  });

  it("accepts fresh repeat taps, other conventions and untimed links", () => {
    for (const next of [
      { ...second, highlightAt: "1200" },
      { ...first, id: "other" },
      { id: "con", highlightEventId: "fri" },
      { id: "con" },
    ]) {
      expect(latestHighlight(second, next)).toBe(next);
    }
  });

  it("treats invalid or future times as untimed links so the next tap wins", () => {
    for (const highlightAt of [
      "Infinity",
      "1e99",
      "1201",
      "0",
      "-3",
      ["900", "1200"],
    ]) {
      const link = readHighlight({ ...first, highlightAt }, 1200);
      expect(link.highlightEventId).toBe("fri");
      expect(link.highlightAt).toBeUndefined();
      expect(latestHighlight(link, second)).toBe(second);
    }
    expect(readHighlight(second, 1100)).toEqual(second);
  });

  it("stabilizes duplicate route parameters across renders", () => {
    const parse = () =>
      readHighlight({
        id: "con",
        highlightEventId: ["fri", "sat"],
        highlightAt: ["900", "1100"],
      });
    const initial = parse();
    expect(initial.highlightEventId).toBeUndefined();
    expect(latestHighlight(initial, parse())).toBe(initial);
  });
});

afterEach(() => vi.useRealTimers());

// VirtualizedList reports an unmeasured index synchronously in scrollToIndex.
// A tall row may bring only a handful more items into the render window.
function list(measured: number[], earlierCells = 0) {
  vi.useFakeTimers();
  const toOffset = vi.fn();
  const toLocation = vi.fn(({ itemIndex }: { itemIndex: number }) => {
    const index = earlierCells + itemIndex;
    const highestMeasuredFrameIndex = measured.shift() ?? 0;
    if (index > highestMeasuredFrameIndex) {
      jump.onFailure({
        index,
        averageItemLength: highestMeasuredFrameIndex === 0 ? 0 : 180,
        highestMeasuredFrameIndex,
      });
    } else {
      jump.onViewableItemsChanged({ viewableItems: [{ key: "event" }] });
    }
  });
  const jump = createSectionListJump({ toLocation, toOffset });
  return { jump, toLocation, toOffset };
}

describe("switching between one and two schedule columns", () => {
  const sections = [
    { data: [{ kind: "agenda", id: "first" }] },
    {
      data: [
        { kind: "gap", id: "break" },
        { kind: "agenda", id: "event" },
        { kind: "agenda", id: "next" },
      ],
    },
  ];

  it("waits for layout and restores the first surviving event below its date", () => {
    const { jump, toLocation } = list([20]);
    jump.onViewableItemsChanged({
      viewableItems: ["removed", "break", "event", "next"].map((key) => ({
        key,
      })),
    });
    jump.restoreSchedule(sections, "first");
    expect(toLocation).not.toHaveBeenCalled();
    jump.onContentSizeChange();
    vi.runAllTimers();
    expect(toLocation).toHaveBeenCalledExactlyOnceWith({
      sectionIndex: 1,
      itemIndex: 2,
      animated: false,
      viewPosition: 0.25,
    });
    expect(jump.pending).toBe(false);
  });

  it.each([["first", "event"], ["removed"], ["break"], []])(
    "leaves the start alone when there is no later event to restore (%s)",
    (...keys) => {
      const { jump, toLocation } = list([]);
      jump.onViewableItemsChanged({
        viewableItems: keys.map((key) => ({ key })),
      });
      jump.restoreSchedule(sections, "first");
      jump.onContentSizeChange();
      vi.runAllTimers();
      expect(toLocation).not.toHaveBeenCalled();
    },
  );

  it("lets the reader's own scroll cancel restoration before measurement", () => {
    const { jump, toLocation } = list([]);
    jump.onViewableItemsChanged({ viewableItems: [{ key: "event" }] });
    jump.restoreSchedule(sections, "first");
    jump.cancel();
    jump.onContentSizeChange();
    vi.runAllTimers();
    expect(toLocation).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("follows an event when yesterday drops out before the first measurement", () => {
    const { jump, toLocation } = list([20]);
    jump.onViewableItemsChanged({ viewableItems: [{ key: "event" }] });
    jump.restoreSchedule(sections, "first");
    jump.refreshSchedule(sections.slice(1));
    jump.onContentSizeChange();
    vi.runAllTimers();
    expect(toLocation).toHaveBeenCalledExactlyOnceWith({
      sectionIndex: 0,
      itemIndex: 2,
      animated: false,
      viewPosition: 0.25,
    });
  });

  it("stops retrying when the event being restored ends", () => {
    const { jump, toLocation } = list([0]);
    jump.onViewableItemsChanged({ viewableItems: [{ key: "event" }] });
    jump.restoreSchedule(sections, "first");
    jump.onContentSizeChange();
    vi.advanceTimersByTime(50);
    expect(toLocation).toHaveBeenCalledOnce();
    jump.refreshSchedule([{ data: [{ id: "next", kind: "agenda" }] }]);
    jump.onContentSizeChange();
    vi.runAllTimers();
    expect(toLocation).toHaveBeenCalledOnce();
    expect(jump.pending).toBe(false);
  });
});

describe("section list jump recovery", () => {
  it("reaches a distant large-text event as long as measurement advances", () => {
    const { jump, toLocation, toOffset } = list([
      10, 20, 30, 45, 45, 55, 65, 69,
    ]);
    const reached = vi.fn();
    jump.jump(
      { sectionIndex: 0, itemIndex: 68, viewPosition: 0.3 },
      "event",
      reached,
    );
    expect(reached).not.toHaveBeenCalled();
    vi.runAllTimers();
    expect(toOffset).toHaveBeenCalledTimes(7);
    expect(toOffset).toHaveBeenCalledWith(69 * 180);
    expect(toLocation).toHaveBeenLastCalledWith({
      sectionIndex: 0,
      itemIndex: 69,
      viewPosition: 0.3,
    });
    expect(reached).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("skips the section header and handles repeated taps on a measured first row", () => {
    const { jump, toLocation, toOffset } = list([20, 20], 12);
    const reached = vi.fn();
    const first = { sectionIndex: 2, itemIndex: 0, animated: true };
    jump.jump(first, "event", reached);
    vi.runAllTimers();
    jump.jump(first, "event", reached);
    vi.runAllTimers();
    expect(toLocation).toHaveBeenCalledTimes(2);
    expect(toLocation).toHaveBeenLastCalledWith({ ...first, itemIndex: 1 });
    expect(toOffset).not.toHaveBeenCalled();
    expect(reached).toHaveBeenCalledTimes(2);
  });

  it("waits for an initial measurement and uses the whole list's offset for a later section", () => {
    const { jump, toLocation, toOffset } = list([0, 80, 150], 137);
    const reached = vi.fn();
    jump.jump({ sectionIndex: 4, itemIndex: 12 }, "event", reached);
    expect(toOffset).not.toHaveBeenCalled();
    vi.runAllTimers();
    expect(toOffset).toHaveBeenCalledOnce();
    expect(toOffset).toHaveBeenCalledWith(150 * 180);
    expect(toLocation).toHaveBeenLastCalledWith({
      sectionIndex: 4,
      itemIndex: 13,
    });
    expect(reached).toHaveBeenCalledOnce();
  });

  it("follows a refreshed row on the existing retry without restarting measurement", () => {
    const { jump, toLocation } = list([10, 30]);
    const reached = vi.fn();
    jump.jump({ sectionIndex: 0, itemIndex: 60 }, "event", reached);
    expect(jump.pending).toBe(true);
    jump.retarget({ sectionIndex: 1, itemIndex: 24 });
    expect(toLocation).toHaveBeenCalledOnce();
    vi.runAllTimers();
    expect(toLocation).toHaveBeenCalledTimes(2);
    expect(toLocation).toHaveBeenLastCalledWith({
      sectionIndex: 1,
      itemIndex: 25,
    });
    expect(reached).toHaveBeenCalledOnce();
    expect(jump.pending).toBe(false);
  });

  it("resumes when the next native layout arrives seconds after the initial probes", () => {
    const { jump, toLocation, toOffset } = list([0, 9, 9, 9, 9, 67]);
    const reached = vi.fn();
    jump.jump(
      { sectionIndex: 0, itemIndex: 61, animated: true },
      "event",
      reached,
    );
    jump.onContentSizeChange();
    vi.advanceTimersByTime(5000);
    expect(toLocation).toHaveBeenCalledTimes(5);
    expect(toOffset).toHaveBeenCalledTimes(3);
    expect(jump.pending).toBe(true);
    expect(reached).not.toHaveBeenCalled();

    jump.onContentSizeChange();
    jump.onContentSizeChange();
    vi.advanceTimersByTime(500);
    expect(toLocation).toHaveBeenCalledTimes(6);
    expect(toLocation).toHaveBeenLastCalledWith({
      sectionIndex: 0,
      itemIndex: 62,
      animated: true,
    });
    expect(reached).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("ignores late layout after a manual drag or the deadline", () => {
    const { jump, toLocation } = list([]);
    const reached = vi.fn();
    const location = { sectionIndex: 0, itemIndex: 61 };
    jump.jump(location, "event", reached);
    vi.advanceTimersByTime(5000);
    jump.onContentSizeChange();
    jump.cancel();
    toLocation.mockClear();
    jump.onContentSizeChange();
    vi.runAllTimers();
    expect(toLocation).not.toHaveBeenCalled();

    jump.jump(location, "event", reached);
    for (let i = 0; i < 15; i++) {
      jump.onContentSizeChange();
      vi.advanceTimersByTime(1000);
    }
    expect(jump.pending).toBe(false);
    expect(reached).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("stops without highlighting when measurement stalls", () => {
    const { jump, toOffset } = list([10, 10, 10, 10]);
    const reached = vi.fn();
    jump.jump({ sectionIndex: 0, itemIndex: 20 }, "event", reached);
    vi.runAllTimers();
    expect(toOffset).toHaveBeenCalledTimes(3);
    expect(reached).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("corrects an accepted offset still showing the previous event and pulses only after arrival", () => {
    vi.useFakeTimers();
    const toLocation = vi.fn();
    const jump = createSectionListJump({ toLocation, toOffset: vi.fn() });
    const reached = vi.fn();
    const requested = { sectionIndex: 0, itemIndex: 15, animated: true };
    jump.onViewableItemsChanged({ viewableItems: [{ key: "friday-lab" }] });
    jump.jump(requested, "saturday-wellness", reached);
    vi.advanceTimersToNextTimer();
    expect(reached).not.toHaveBeenCalled();
    expect(toLocation).toHaveBeenLastCalledWith({
      sectionIndex: 0,
      itemIndex: 16,
      animated: false,
    });
    jump.onViewableItemsChanged({
      viewableItems: [{ key: "saturday-wellness" }],
    });
    vi.runAllTimers();
    expect(reached).toHaveBeenCalledOnce();
    expect(toLocation).toHaveBeenCalledTimes(2);
    expect(jump.pending).toBe(false);
  });

  it("recovers a stale measured day when the next day lays out after the corrections", () => {
    vi.useFakeTimers();
    const toLocation = vi.fn();
    const jump = createSectionListJump({ toLocation, toOffset: vi.fn() });
    const reached = vi.fn();
    jump.onViewableItemsChanged({ viewableItems: [{ key: "friday-lab" }] });
    jump.jump(
      { sectionIndex: 0, itemIndex: 15, animated: true },
      "saturday-wellness",
      reached,
    );
    vi.advanceTimersByTime(5000);
    expect(toLocation).toHaveBeenCalledTimes(4);
    expect(reached).not.toHaveBeenCalled();
    jump.onContentSizeChange();
    vi.advanceTimersByTime(500);
    expect(toLocation).toHaveBeenCalledTimes(5);
    expect(reached).not.toHaveBeenCalled();
    jump.onViewableItemsChanged({
      viewableItems: [{ key: "saturday-wellness" }],
    });
    vi.advanceTimersByTime(500);
    expect(toLocation).toHaveBeenLastCalledWith({
      sectionIndex: 0,
      itemIndex: 16,
      animated: false,
    });
    expect(reached).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("bounds corrections even if the wrong row stays visible, and respects manual scrolling", () => {
    vi.useFakeTimers();
    const toLocation = vi.fn();
    const jump = createSectionListJump({ toLocation, toOffset: vi.fn() });
    const reached = vi.fn();
    const location = { sectionIndex: 0, itemIndex: 23 };
    jump.jump(location, "a", reached);
    jump.cancel();
    vi.runAllTimers();
    expect(toLocation).toHaveBeenCalledOnce();
    toLocation.mockClear();
    jump.jump(location, "b", reached);
    vi.runAllTimers();
    expect(toLocation).toHaveBeenCalledTimes(4);
    expect(jump.pending).toBe(false);
    expect(reached).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("cancels stale retries on a new target, manual scroll or unmount", () => {
    const { jump, toLocation } = list([10, 10, 10]);
    const stale = vi.fn();
    const reached = vi.fn();
    const distant = { sectionIndex: 0, itemIndex: 50 };
    jump.jump(distant, "event", stale);
    jump.jump({ sectionIndex: 0, itemIndex: 1 }, "event", reached);
    vi.runAllTimers();
    expect(reached).toHaveBeenCalledOnce();
    jump.jump(distant, "event", stale);
    jump.cancel();
    vi.runAllTimers();
    expect(toLocation).toHaveBeenCalledTimes(3);
    expect(stale).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });
});
