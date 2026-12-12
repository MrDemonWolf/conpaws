import { DateTimePicker } from "@expo/ui/community/datetime-picker";
import { useState } from "react";
import { Pressable, useWindowDimensions, View } from "react-native";
import { Text } from "@/components/ui";
import { useResolvedColorScheme } from "@/hooks/useResolvedColorScheme";
import { useHour12 } from "@/lib/device-clock";
import { formatMediumDate, formatShortTime } from "@/lib/event-time-format";
import { cn } from "@/lib/utils";

interface NativeDateTimeFieldProps {
  label: string;
  value: Date;
  mode: "date" | "time";
  locale: string;
  minimumDate?: Date;
  maximumDate?: Date;
  showDivider?: boolean;
  testID: string;
  onChange: (value: Date) => void;
}

export function NativeDateTimeField({
  label,
  value,
  mode,
  locale,
  minimumDate,
  maximumDate,
  showDivider = false,
  testID,
  onChange,
}: NativeDateTimeFieldProps) {
  const colorScheme = useResolvedColorScheme();
  const hour12 = useHour12();
  const { fontScale } = useWindowDimensions();
  const [dialogVisible, setDialogVisible] = useState(false);
  const fieldClassName = cn(
    "min-h-14 flex-row flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2",
    showDivider && "border-b border-border",
  );
  // The compact UIDatePicker stretches to fill the row and then overflows past
  // its label, clipping the value against the card edge. It has no intrinsic
  // width and ignores flexShrink, so the frame has to be set explicitly.
  // ponytail: base widths fit the widest en-US value ("Sep 30, 2026" /
  // "10:00 PM") and scale with Dynamic Type. If a locale renders wider than
  // en-US, measure onLayout instead of widening these further.
  const pickerWidth = Math.round(
    (mode === "date" ? 148 : 112) * Math.min(Math.max(fontScale, 1), 1.6),
  );

  if (process.env.EXPO_OS === "ios") {
    return (
      <View className={fieldClassName}>
        <Text variant="body" className="max-w-full">
          {label}
        </Text>
        <DateTimePicker
          style={{ width: pickerWidth, maxWidth: "100%", marginStart: "auto" }}
          value={value}
          mode={mode}
          display="compact"
          minimumDate={minimumDate}
          maximumDate={maximumDate}
          locale={locale}
          themeVariant={colorScheme}
          testID={testID}
          onValueChange={(_, nextValue) => onChange(nextValue)}
        />
      </View>
    );
  }

  const formattedValue =
    mode === "date"
      ? formatMediumDate(value, locale)
      : formatShortTime(value, locale, undefined, hour12);

  return (
    <>
      <Pressable
        className={cn(fieldClassName, "active:opacity-70")}
        accessibilityRole="button"
        // Composed, not just the label: an `accessibilityLabel` on a Pressable
        // replaces its children, so `label` alone announced "Start time,
        // button" and withheld the one thing the row exists to show.
        accessibilityLabel={`${label}, ${formattedValue}`}
        testID={testID}
        onPress={() => setDialogVisible(true)}
      >
        <Text variant="body" className="max-w-full" accessible={false}>
          {label}
        </Text>
        <Text
          variant="body"
          className="ms-auto max-w-full text-right text-primary"
          accessible={false}
        >
          {formattedValue}
        </Text>
      </Pressable>
      {dialogVisible ? (
        <DateTimePicker
          value={value}
          mode={mode}
          minimumDate={minimumDate}
          maximumDate={maximumDate}
          presentation="dialog"
          is24Hour={
            mode === "time" && hour12 !== undefined ? !hour12 : undefined
          }
          onValueChange={(_, nextValue) => {
            onChange(nextValue);
            setDialogVisible(false);
          }}
          onDismiss={() => setDialogVisible(false)}
        />
      ) : null}
    </>
  );
}
