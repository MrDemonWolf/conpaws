interface Location {
  sectionIndex: number;
  itemIndex: number;
  animated?: boolean;
  viewPosition?: number;
}

type AgendaSections = readonly {
  data: readonly { id: string; kind: string }[];
}[];

/** Row indices here exclude the heading. Only the native jump adds it. */
export function findSectionRow<Row extends { id: string }>(
  sections: readonly { data: readonly Row[] }[],
  matches: (row: Row) => boolean,
) {
  for (const [sectionIndex, section] of sections.entries()) {
    const itemIndex = section.data.findIndex(matches);
    if (itemIndex >= 0) {
      return { sectionIndex, itemIndex, id: section.data[itemIndex].id };
    }
  }
  return null;
}

interface Highlight {
  id: string;
  highlightEventId?: string;
  highlightAt?: string;
  dropIns?: "1";
}

// Repeated query parameters can arrive as new arrays on every render. Keep
// only scalar values, and never let a future date outweigh the next real tap.
export function readHighlight(
  {
    id,
    highlightEventId,
    highlightAt,
    dropIns,
  }: {
    id: string;
    highlightEventId?: unknown;
    highlightAt?: unknown;
    dropIns?: unknown;
  },
  now = Date.now(),
): Highlight {
  return {
    id: typeof id === "string" ? id : "",
    dropIns:
      dropIns === "1" &&
      !(typeof highlightEventId === "string" && highlightEventId)
        ? "1"
        : undefined,
    highlightEventId:
      typeof highlightEventId === "string" ? highlightEventId : undefined,
    highlightAt:
      typeof highlightAt === "string" &&
      /^[1-9]\d*$/.test(highlightAt) &&
      Number(highlightAt) <= now
        ? highlightAt
        : undefined,
  };
}

/**
 * Returning to a mounted native tab can replay its old route params after
 * the new event has already come into view. Compare timed taps only within
 * one convention. Widget links without a timestamp still open normally.
 */
export function latestHighlight(current: Highlight, incoming: Highlight) {
  if (current.id !== incoming.id) return incoming;
  if (
    (current.dropIns === incoming.dropIns &&
      current.highlightEventId === incoming.highlightEventId &&
      current.highlightAt === incoming.highlightAt) ||
    ((current.highlightEventId || current.dropIns) &&
      (incoming.highlightEventId || incoming.dropIns) &&
      Number(current.highlightAt) > Number(incoming.highlightAt))
  ) {
    return current;
  }
  return incoming;
}

/** Advance measurement before retrying a distant row, retaining its section offset. */
export function createSectionListJump(actions: {
  toLocation: (location: Location) => void;
  toOffset: (offset: number) => void;
}) {
  let target: {
    location: Location;
    id: string;
    onVisible?: () => void;
  } | null = null;
  let visible: readonly { key: string }[] = [];
  let corrections = 0;
  let highestMeasured = -1;
  let attempts = 0;
  let waitingForLayout = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let deadline: ReturnType<typeof setTimeout> | undefined;

  function cancel() {
    clearTimeout(timer);
    clearTimeout(deadline);
    timer = undefined;
    waitingForLayout = false;
    target = null;
  }

  function attempt() {
    timer = undefined;
    waitingForLayout = false;
    const request = target;
    if (!request) return;
    // SectionList reserves index zero for the header, even a hidden one.
    const { location } = request;
    actions.toLocation({
      ...location,
      itemIndex: location.itemIndex + 1,
      animated: corrections === 0 && location.animated,
    });
    // onScrollToIndexFailed fires synchronously. Even without a failure,
    // VirtualizedList can accept an estimated offset from a previous day.
    if (target !== request || waitingForLayout) return;
    timer = setTimeout(
      () => {
        if (request !== target) return;
        if (visible.some((row) => row.key === request.id)) {
          cancel();
          request.onVisible?.();
          return;
        }
        if (corrections >= 3) {
          // Switching days can leave a measured index but no current rows.
          // Stop probing until a native layout or visibility update arrives.
          timer = undefined;
          waitingForLayout = true;
          return;
        }
        corrections++;
        attempt();
      },
      corrections === 0 && location.animated ? 400 : 200,
    );
  }

  function retryAfterLayout() {
    if (!waitingForLayout) return;
    // Content can grow several seconds after a cross-tab jump. Give the
    // cells in this batch a chance to report their layouts before retrying.
    clearTimeout(timer);
    timer = setTimeout(attempt, 32);
  }

  function begin(location: Location, id: string, onVisible?: () => void) {
    cancel();
    target = { location, id, onVisible };
    corrections = 0;
    highestMeasured = -1;
    attempts = 0;
    deadline = setTimeout(cancel, 15_000);
  }

  return {
    cancel,
    jump(location: Location, id: string, onVisible: () => void) {
      begin(location, id, onVisible);
      attempt();
    },
    onContentSizeChange: retryAfterLayout,
    onViewableItemsChanged({
      viewableItems,
    }: {
      viewableItems: { key: string }[];
    }) {
      visible = viewableItems;
      if (waitingForLayout && visible.some((row) => row.key === target?.id)) {
        retryAfterLayout();
      }
    },
    get pending() {
      return target !== null;
    },
    // A refresh can move the row while measurement is in progress. Keep
    // the pending timer and its retry budget, even on repeated refreshes.
    retarget(location: Location) {
      if (target) target.location = location;
    },
    // A tick can remove an entire day before the next measurement. Never
    // hand the native list an index from an older version of the schedule.
    refreshSchedule(sections: AgendaSections) {
      if (!target) return;
      const { id } = target;
      const row = findSectionRow(
        sections,
        (item) => item.kind === "agenda" && item.id === id,
      );
      if (!row) return cancel();
      target.location.sectionIndex = row.sectionIndex;
      target.location.itemIndex = row.itemIndex;
    },
    // After a change in columns, offsets and indices refer to different
    // rows. Follow the first event still in the list, never a gap or date.
    restoreSchedule(
      sections: AgendaSections,
      previousFirstId: string | undefined,
    ) {
      cancel();
      const keys = new Set(visible.map((row) => row.key));
      visible = [];
      if (!previousFirstId || !keys.size || keys.has(previousFirstId)) return;
      const row = findSectionRow(
        sections,
        (item) => item.kind === "agenda" && keys.has(item.id),
      );
      if (!row) return;
      const { id, ...indices } = row;
      // The new native sticky headers haven't attached to the scroll view
      // yet. Its first content measurement starts the jump.
      begin({ ...indices, animated: false, viewPosition: 0.25 }, id);
      waitingForLayout = true;
    },
    onFailure(info: {
      index: number;
      averageItemLength: number;
      highestMeasuredFrameIndex: number;
    }) {
      if (!target || timer !== undefined) return;
      // Taller rows can take many windows. Bound retries at the same
      // measurement frontier instead of abandoning an advancing list.
      if (info.highestMeasuredFrameIndex > highestMeasured) {
        highestMeasured = info.highestMeasuredFrameIndex;
        attempts = 0;
      }
      waitingForLayout = true;
      // If size stays constant, probe briefly, then wait for actual growth.
      // Keep the request alive even when native layout misses these probes.
      if (attempts >= 3) return;
      attempts++;
      if (info.averageItemLength > 0) {
        actions.toOffset(info.index * info.averageItemLength);
      }
      timer = setTimeout(attempt, attempts === 1 ? 100 : 250);
    },
  };
}
