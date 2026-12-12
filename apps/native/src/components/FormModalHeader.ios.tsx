import { Stack } from "expo-router";
import type { FormModalHeaderProps } from "./FormModalHeader.types";

/** The stack provides the localized title and the sheet's safe area. */
export function FormModalHeader({
  cancelLabel,
  onCancel,
  cancelDisabled,
  confirmLabel,
  onConfirm,
  confirmDisabled,
}: FormModalHeaderProps) {
  return (
    <>
      <Stack.Toolbar placement="left">
        <Stack.Toolbar.Button onPress={onCancel} disabled={cancelDisabled}>
          {cancelLabel}
        </Stack.Toolbar.Button>
      </Stack.Toolbar>
      {confirmLabel && onConfirm ? (
        <Stack.Toolbar placement="right">
          <Stack.Toolbar.Button
            onPress={onConfirm}
            disabled={confirmDisabled}
            variant="done"
          >
            {confirmLabel}
          </Stack.Toolbar.Button>
        </Stack.Toolbar>
      ) : null}
    </>
  );
}
