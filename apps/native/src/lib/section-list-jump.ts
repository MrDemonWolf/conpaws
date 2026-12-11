interface Location {
  sectionIndex: number;
  itemIndex: number;
  animated?: boolean;
  viewPosition?: number;
}

/** Advance measurement before retrying a distant row, retaining its section offset. */
export function createSectionListJump(actions: {
  toLocation: (location: Location) => void;
  toOffset: (offset: number) => void;
}) {
  let target: { location: Location; onAccepted: () => void } | null = null;
  let highestMeasured = -1;
  let attempts = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;

  function cancel() {
    clearTimeout(timer);
    timer = undefined;
    target = null;
  }

  function attempt() {
    timer = undefined;
    const request = target;
    if (!request) return;
    // VirtualizedList calls onScrollToIndexFailed synchronously when the
    // destination isn't measured yet. Start the pulse only once it accepts.
    // SectionList reserves index zero for the header, even a hidden one.
    const { location } = request;
    actions.toLocation({ ...location, itemIndex: location.itemIndex + 1 });
    if (target === request && timer === undefined) {
      target = null;
      request.onAccepted();
    }
  }

  return {
    cancel,
    get pending() {
      return target !== null;
    },
    // A refresh can move the row while measurement is in progress. Keep
    // the pending timer and its retry budget, even on repeated refreshes.
    retarget(location: Location) {
      if (target) target.location = location;
    },
    jump(location: Location, onAccepted: () => void) {
      cancel();
      target = { location, onAccepted };
      highestMeasured = -1;
      attempts = 0;
      attempt();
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
      if (attempts >= 3) return cancel();
      attempts++;
      if (info.averageItemLength > 0) {
        actions.toOffset(info.index * info.averageItemLength);
      }
      timer = setTimeout(attempt, attempts === 1 ? 100 : 250);
    },
  };
}
