import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { SectionList } from "react-native";
import { useReducedMotion } from "react-native-reanimated";
import { createSectionListJump } from "@/lib/section-list-jump";

// Exclude slivers under navigation bars, but allow rows taller than the viewport.
const VIEWABILITY = { viewAreaCoveragePercentThreshold: 25 };

export function useSectionListJump<Row, Section>() {
  const listRef = useRef<SectionList<Row, Section>>(null);
  const reduceMotion = useReducedMotion();
  const [highlight, setHighlight] = useState<{ key: string } | null>(null);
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

  // A short last day can share the viewport with the previous sticky
  // heading. Mark it immediately even if the viewability callback only
  // reports that earlier section. Reuse the mark when the row arrives,
  // restoring it if a distant jump took longer than the highlight.
  const jumpTo = useCallback(
    (
      location: Parameters<typeof listJump.jump>[0],
      id: string,
      key: string | null,
      onVisible?: () => void,
    ) => {
      const mark = key ? { key } : null;
      setHighlight(mark);
      listJump.jump({ ...location, animated: !reduceMotion }, id, () => {
        setHighlight(mark);
        onVisible?.();
      });
    },
    [listJump, reduceMotion],
  );
  useEffect(() => {
    if (!highlight) return;
    const timer = setTimeout(() => setHighlight(null), 2500);
    return () => clearTimeout(timer);
  }, [highlight]);

  return {
    jumpTo,
    highlightedKey: highlight?.key ?? null,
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
