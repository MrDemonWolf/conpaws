import { memo } from "react";
import { useTranslation } from "react-i18next";
import {
  ConventionEventRow,
  type ConventionEventRowProps,
} from "@/components/convention-detail/ConventionEventRow";
import { SwipeToggleRow } from "@/components/convention-detail/SwipeToggleRow";
import type { ConventionEvent } from "@/db/schema";
import { eventSwipeSides } from "@/lib/event-swipe";

interface SwipeableEventRowProps extends ConventionEventRowProps {
  onToggleSchedule: (event: ConventionEvent) => void;
}

/**
 * Swipe shortcut over the plain event row: leading swipe adds an unstarred
 * event to the plan, trailing swipe removes a starred one. Haptics and the
 * VoiceOver announcement fire from the toggle mutation's onSuccess, exactly
 * as they do for the sheet path -- firing here too would double them.
 */
export const SwipeableEventRow = memo(function SwipeableEventRow({
  event,
  onToggleSchedule,
  ...rowProps
}: SwipeableEventRowProps) {
  const { t } = useTranslation();
  const sides = eventSwipeSides(event.isInSchedule);

  return (
    <SwipeToggleRow
      addLabel={sides.leading ? t("common.add") : undefined}
      removeLabel={sides.trailing ? t("common.remove") : undefined}
      onToggle={() => onToggleSchedule(event)}
    >
      <ConventionEventRow event={event} {...rowProps} />
    </SwipeToggleRow>
  );
});
