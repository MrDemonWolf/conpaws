import { usePreventRemove } from "expo-router";
import type { TFunction } from "i18next";
import { useCallback, useState } from "react";
import { useTranslation } from "react-i18next";
import { Alert, Keyboard } from "react-native";

/**
 * Asks before user input is thrown away, then runs `proceed` if they confirm.
 * Exported for surfaces that are not routes (modals), which cannot use the hook.
 */
export function confirmDiscardChanges(
  t: TFunction,
  isDirty: boolean,
  proceed: () => void,
) {
  // SwiftUI can remove a focused Form row while the alert is dismissing.
  // Release focus before presenting it so UIKit can safely remove the row.
  if (process.env.EXPO_OS === "ios") Keyboard.dismiss();
  if (!isDirty) {
    proceed();
    return;
  }
  Alert.alert(
    t("common.discardChangesTitle"),
    t("common.discardChangesMessage"),
    [
      { text: t("common.keepEditing"), style: "cancel" },
      { text: t("common.discard"), style: "destructive", onPress: proceed },
    ],
  );
}

interface UnsavedChangesGuardOptions {
  /** Whether the form currently holds user input that would be lost. */
  isDirty: boolean;
  /** Called once the user has confirmed they want to abandon their input. */
  onDiscard: () => void;
}

/**
 * Confirms before user input is thrown away.
 *
 * Covers both routes out of a form: the system back gesture, hardware back key
 * and sheet swipe-down (via `usePreventRemove`), and an explicit Cancel button
 * (via the returned `confirmDiscard`).
 */
export function useUnsavedChangesGuard({
  isDirty,
  onDiscard,
}: UnsavedChangesGuardOptions) {
  const { t } = useTranslation();
  const [allowRemoval, setAllowRemoval] = useState(false);

  const confirm = useCallback(
    (proceed: () => void) => confirmDiscardChanges(t, isDirty, proceed),
    [isDirty, t],
  );

  const disablePrevention = usePreventRemove(
    isDirty && !allowRemoval,
    ({ repeat }) => {
      confirm(() => {
        setAllowRemoval(true);
        repeat();
      });
    },
  );

  return {
    confirmDiscard: useCallback(
      () =>
        confirm(() => {
          setAllowRemoval(true);
          disablePrevention();
          onDiscard();
        }),
      [confirm, disablePrevention, onDiscard],
    ),
  };
}
