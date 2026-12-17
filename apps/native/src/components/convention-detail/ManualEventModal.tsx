import { type ComponentRef, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Modal,
  Pressable,
  ScrollView,
  Switch,
  type TextInput,
  useWindowDimensions,
  View,
} from "react-native";
import { NativeDateTimeField } from "@/components/convention-detail/NativeDateTimeField";
import { formTitleOnOwnRow } from "@/components/FormModalHeader.shared";
import {
  Card,
  Input,
  PRESS_DIM,
  Row,
  SafeView,
  TAP_TARGET,
  Text,
} from "@/components/ui";
import { confirmDiscardChanges } from "@/hooks/useUnsavedChangesGuard";
import { currentLocale } from "@/lib/i18n";
import {
  createManualEventTimes,
  type ManualEventTimes,
  manualEventPickerDate,
  manualEventTimeParts,
  resolveManualEventInstant,
  updateManualEventDate,
  updateManualEventEnd,
  updateManualEventStart,
  validatedManualEventEnd,
} from "@/lib/manual-event-time";
import { cn } from "@/lib/utils";

export interface ManualEventDraft {
  title: string;
  startTime: string;
  endTime: string | null;
  room: string | null;
}

interface ManualEventTextValues {
  title: string;
  room: string;
}

const EMPTY_MANUAL_EVENT_TEXT: ManualEventTextValues = {
  title: "",
  room: "",
};

interface ManualEventModalProps {
  visible: boolean;
  defaultDate: string;
  minimumDate: string;
  maximumDate: string;
  timeZone: string;
  onClose: () => void;
  onSave: (event: ManualEventDraft) => Promise<void>;
}

export function ManualEventModal(props: ManualEventModalProps) {
  return props.visible ? <ManualEventModalContent {...props} /> : null;
}

function ManualEventModalContent({
  defaultDate,
  minimumDate,
  maximumDate,
  timeZone,
  onClose,
  onSave,
}: ManualEventModalProps) {
  const { t } = useTranslation();
  const locale = currentLocale();
  const { width, fontScale } = useWindowDimensions();
  const titleOnOwnRow = formTitleOnOwnRow(width, fontScale);
  const [values, setValues] = useState<ManualEventTextValues>(
    EMPTY_MANUAL_EVENT_TEXT,
  );
  const [initialTimes] = useState<ManualEventTimes>(() =>
    createManualEventTimes(defaultDate, minimumDate, maximumDate),
  );
  const [times, setTimes] = useState(initialTimes);
  const [includeEndTime, setIncludeEndTime] = useState(false);
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const titleInput = useRef<ComponentRef<typeof TextInput>>(null);
  const [error, setError] = useState<
    "title" | "startTimeZone" | "endTimeZone" | "order" | "save" | null
  >(null);
  const [saving, setSaving] = useState(false);

  function clearError(title = values.title) {
    setError((current) =>
      current === "title" && !title.trim() ? current : null,
    );
  }

  function toggleEndTime(enabled: boolean) {
    if (enabled) {
      setTimes((current) =>
        updateManualEventStart(current, current.startTime, true),
      );
    }
    setIncludeEndTime(enabled);
    clearError();
  }

  function updateValue(key: keyof ManualEventTextValues, value: string) {
    setValues((current) => ({ ...current, [key]: value }));
    clearError(key === "title" ? value : values.title);
  }

  const isDirty =
    !saving &&
    (values.title.trim().length > 0 ||
      values.room.trim().length > 0 ||
      includeEndTime ||
      // The start picker carries both the chosen day and clock time.
      times.startTime.getTime() !== initialTimes.startTime.getTime());

  function requestClose() {
    confirmDiscardChanges(t, isDirty, onClose);
  }

  function showError(reason: NonNullable<typeof error>) {
    setError(reason);
    if (reason === "title") titleInput.current?.focus();
    scroll.current?.scrollTo({ y: 0 });
  }

  async function handleSave() {
    const title = values.title.trim();
    if (!title) {
      showError("title");
      return;
    }

    const start = resolveManualEventInstant(
      manualEventTimeParts(times.startTime),
      timeZone,
    );
    if (!start) {
      showError("startTimeZone");
      return;
    }

    let end: Date | null = null;
    if (includeEndTime) {
      // The end carries its own calendar day. Late-night programming routinely
      // runs past midnight, and rebuilding the end from the start's day threw
      // that roll-over away, so an overnight event failed validation instead
      // of saving.
      const endInstant = resolveManualEventInstant(
        manualEventTimeParts(times.endTime),
        timeZone,
      );
      if (!endInstant) {
        showError("endTimeZone");
        return;
      }
      try {
        end = validatedManualEventEnd(start, endInstant, true);
      } catch {
        showError("order");
        return;
      }
    }

    setSaving(true);
    setError(null);
    try {
      await onSave({
        title,
        startTime: start.toISOString(),
        endTime: end?.toISOString() ?? null,
        room: values.room.trim() || null,
      });
      onClose();
    } catch {
      showError("save");
    }
    setSaving(false);
  }

  return (
    <Modal
      visible
      animationType="slide"
      presentationStyle="pageSheet"
      // Android needs both to draw under the system bars like the rest of the app.
      statusBarTranslucent
      navigationBarTranslucent
      // Always handled: React Native requires this on Android, and passing
      // undefined while saving leaves the back gesture with no handler at all.
      onRequestClose={() => {
        if (!saving) requestClose();
      }}
    >
      <SafeView>
        {/* The title shrinks and wraps between Cancel and Save, and moves to
            its own row at large text, like the Android form header. A title
            that did neither pushed Save off screen in French or Dutch. */}
        <View className="border-b border-border px-4 py-3">
          <View className="flex-row flex-wrap items-center gap-2">
            <Pressable
              onPress={requestClose}
              disabled={saving}
              accessibilityRole="button"
              accessibilityLabel={t("convention.manualEvent.cancelLabel")}
              // Matches Save opposite it. Without this VoiceOver offered Cancel
              // as available all through a save that had already disabled it.
              accessibilityState={{ disabled: saving }}
              className={cn(
                TAP_TARGET,
                "min-w-[48px] shrink-0 justify-center pr-3 disabled:opacity-50",
                PRESS_DIM,
              )}
            >
              <Text className="text-primary">{t("common.cancel")}</Text>
            </Pressable>
            {!titleOnOwnRow ? (
              <Text
                variant="headline"
                accessibilityRole="header"
                className="min-w-0 flex-1 text-center"
              >
                {t("convention.addEvent")}
              </Text>
            ) : null}
            <Pressable
              onPress={handleSave}
              disabled={saving}
              accessibilityRole="button"
              accessibilityLabel={t("convention.manualEvent.saveLabel")}
              accessibilityState={{ disabled: saving, busy: saving }}
              className={cn(
                TAP_TARGET,
                "ml-auto min-w-[48px] shrink-0 justify-center pl-3 disabled:opacity-50",
                PRESS_DIM,
              )}
            >
              <Text className="text-primary font-semibold">
                {saving ? t("convention.manualEvent.saving") : t("common.save")}
              </Text>
            </Pressable>
          </View>
          {titleOnOwnRow ? (
            <Text
              variant="headline"
              accessibilityRole="header"
              className="pt-2"
            >
              {t("convention.addEvent")}
            </Text>
          ) : null}
        </View>

        <ScrollView
          ref={scroll}
          className="flex-1"
          contentInsetAdjustmentBehavior="automatic"
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ padding: 16, gap: 16 }}
        >
          {error && error !== "title" ? (
            <Text
              variant="body"
              className="text-destructive"
              accessibilityRole="alert"
              accessibilityLiveRegion="polite"
              selectable
            >
              {t(`convention.manualEvent.errors.${error}`)}
            </Text>
          ) : null}
          <Input
            ref={titleInput}
            label={t("convention.manualEvent.titleLabel")}
            error={
              error === "title"
                ? t("convention.manualEvent.errors.title")
                : undefined
            }
            value={values.title}
            onChangeText={(value) => updateValue("title", value)}
            placeholder={t("convention.manualEvent.titlePlaceholder")}
            autoFocus
            accessibilityLabel={t("convention.manualEvent.titleAccessibility")}
          />

          <Card className="overflow-hidden rounded-xl p-0">
            <NativeDateTimeField
              label={t("convention.manualEvent.dateLabel")}
              value={times.date}
              mode="date"
              locale={locale}
              minimumDate={manualEventPickerDate(minimumDate)}
              maximumDate={manualEventPickerDate(maximumDate)}
              showDivider
              testID="manual-event-date-picker"
              onChange={(value) => {
                setTimes((current) =>
                  updateManualEventDate(
                    current,
                    value,
                    minimumDate,
                    maximumDate,
                  ),
                );
                clearError();
              }}
            />
            <NativeDateTimeField
              label={t("convention.manualEvent.startLabel")}
              value={times.startTime}
              mode="time"
              locale={locale}
              showDivider
              testID="manual-event-start-picker"
              onChange={(value) => {
                setTimes((current) =>
                  updateManualEventStart(current, value, includeEndTime),
                );
                clearError();
              }}
            />
            <Row
              className={cn(
                "px-4 py-2",
                includeEndTime && "border-b border-border",
              )}
              accessibilityRole="switch"
              accessibilityLabel={t("convention.manualEvent.endAccessibility")}
              accessibilityState={{ checked: includeEndTime }}
              onPress={() => toggleEndTime(!includeEndTime)}
              trailing={
                <Switch
                  accessible={false}
                  importantForAccessibility="no"
                  focusable={false}
                  value={includeEndTime}
                  onValueChange={toggleEndTime}
                />
              }
            >
              <Text>{t("convention.manualEvent.endAccessibility")}</Text>
            </Row>
            {includeEndTime ? (
              // No minimumDate: the iOS time-only picker cannot change its day,
              // so bounding it by the start blocked every overnight end.
              // updateManualEventEnd rolls an earlier clock to the next day.
              <NativeDateTimeField
                label={t("convention.manualEvent.endLabel")}
                value={times.endTime}
                mode="time"
                locale={locale}
                testID="manual-event-end-picker"
                onChange={(value) => {
                  setTimes((current) => updateManualEventEnd(current, value));
                  clearError();
                }}
              />
            ) : null}
          </Card>

          <Input
            label={t("convention.manualEvent.roomLabel")}
            value={values.room}
            onChangeText={(value) => updateValue("room", value)}
            placeholder={t("convention.manualEvent.roomPlaceholder")}
            accessibilityLabel={t("convention.manualEvent.roomAccessibility")}
          />

          <Text variant="caption" selectable>
            {t("convention.manualEvent.timeZoneHelp", { timeZone })}
          </Text>
        </ScrollView>
      </SafeView>
    </Modal>
  );
}
