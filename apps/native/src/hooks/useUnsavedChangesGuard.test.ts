import type { TFunction } from "i18next";
import type { AlertButton } from "react-native";
import { afterEach, expect, it, vi } from "vitest";
import { confirmDiscardChanges } from "./useUnsavedChangesGuard";

const { alert, dismiss } = vi.hoisted(() => ({
  alert:
    vi.fn<(title: string, message: string, buttons: AlertButton[]) => void>(),
  dismiss: vi.fn(),
}));
vi.mock("expo-router", () => ({ usePreventRemove: vi.fn() }));
vi.mock("react-native", () => ({
  Alert: { alert },
  Keyboard: { dismiss },
}));

const t = ((key: string) => key) as unknown as TFunction;

afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

it("releases iOS focus before each prompt and only discards on confirmation", () => {
  vi.stubEnv("EXPO_OS", "ios");
  const leave = vi.fn();
  confirmDiscardChanges(t, true, leave);
  expect(dismiss).toHaveBeenCalledBefore(alert);
  const first = alert.mock.calls[0]?.[2];
  expect(first?.[0]?.style).toBe("cancel");
  first?.[0]?.onPress?.();
  expect(leave).not.toHaveBeenCalled();

  confirmDiscardChanges(t, true, leave);
  expect(dismiss).toHaveBeenCalledTimes(2);
  expect(dismiss.mock.invocationCallOrder[1]).toBeLessThan(
    alert.mock.invocationCallOrder[1] ?? 0,
  );
  const discard = alert.mock.calls[1]?.[2].find(
    (button) => button.style === "destructive",
  );
  discard?.onPress?.();
  expect(leave).toHaveBeenCalledTimes(1);
});

it("releases focus before leaving a clean iOS form without a prompt", () => {
  vi.stubEnv("EXPO_OS", "ios");
  const leave = vi.fn();
  confirmDiscardChanges(t, false, leave);
  expect(dismiss).toHaveBeenCalledBefore(leave);
  expect(alert).not.toHaveBeenCalled();
});

it("leaves Android keyboard handling to the system back action", () => {
  vi.stubEnv("EXPO_OS", "android");
  const leave = vi.fn();
  confirmDiscardChanges(t, true, leave);
  expect(dismiss).not.toHaveBeenCalled();
  expect(alert).toHaveBeenCalledOnce();
  expect(leave).not.toHaveBeenCalled();
});
