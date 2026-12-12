import { useMemo, useRef } from "react";
import type { SectionList } from "react-native";
import { createSectionListJump } from "@/lib/section-list-jump";

// Exclude slivers under navigation bars, but allow rows taller than the viewport.
const VIEWABILITY = { viewAreaCoveragePercentThreshold: 25 };

export function useSectionListJump<Row, Section>() {
  const listRef = useRef<SectionList<Row, Section>>(null);
  const listJump = useMemo(
    () =>
      createSectionListJump({
        toLocation: (location) => listRef.current?.scrollToLocation(location),
        toOffset: (y) =>
          listRef.current
            ?.getScrollResponder()
            ?.scrollTo({ y, animated: false }),
      }),
    [],
  );

  return {
    listJump,
    listProps: {
      ref: listRef,
      onScrollBeginDrag: listJump.cancel,
      onContentSizeChange: listJump.onContentSizeChange,
      onScrollToIndexFailed: listJump.onFailure,
      onViewableItemsChanged: listJump.onViewableItemsChanged,
      viewabilityConfig: VIEWABILITY,
    },
  };
}
