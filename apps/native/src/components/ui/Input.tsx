import type { ComponentPropsWithRef } from "react";
import { TextInput, View } from "react-native";
import { useResolvedColorScheme } from "@/hooks/useResolvedColorScheme";
import { cn } from "@/lib/utils";
import { Text } from "./Text";

/**
 * Placeholder colour cannot be a theme class: `placeholderTextColor` is a prop,
 * so NativeWind never sees it and the token never reaches the field. These two
 * greys are the per-theme values that clear WCAG AA against both `background`
 * and `card`. They are not interchangeable -- the dark value lands near 2.3:1
 * on a light card, which is why Input picks from the pair here rather than
 * pasting one of them.
 */
const PLACEHOLDER_COLOR = { dark: "#94A3B8", light: "#64748B" } as const;

function usePlaceholderTextColor(): string {
  return PLACEHOLDER_COLOR[useResolvedColorScheme()];
}

interface InputProps extends ComponentPropsWithRef<typeof TextInput> {
  label?: string;
  error?: string;
  className?: string;
}

export function Input({
  label,
  error,
  className,
  accessibilityLabel,
  accessibilityHint,
  placeholderTextColor,
  ...props
}: InputProps) {
  const placeholderColor = usePlaceholderTextColor();

  return (
    <View className="gap-1.5">
      {label ? (
        <Text variant="label" className="text-foreground" accessible={false}>
          {label}
        </Text>
      ) : null}
      <TextInput
        // Matches the field chrome the app actually ships. Until now this
        // component rendered only in the dev gallery while the three real
        // fields pasted their own `bg-card ... px-4 py-3` string, so the
        // design system and the product disagreed about what an input is.
        className={cn(
          "border rounded-xl px-4 py-3 text-body text-foreground bg-card",
          error ? "border-destructive" : "border-border",
          className,
        )}
        accessibilityLabel={accessibilityLabel ?? label}
        // The error message is a sibling node, and React Native has no
        // equivalent of aria-describedby to tie the two together. Carrying it
        // in the hint is what makes a screen reader state the problem when
        // focus lands on the field, instead of only if it later reaches the
        // message on its own.
        accessibilityHint={
          [accessibilityHint, error].filter(Boolean).join(". ") || undefined
        }
        placeholderTextColor={placeholderTextColor ?? placeholderColor}
        {...props}
      />
      {error ? (
        <Text
          variant="caption"
          className="text-destructive"
          // accessibilityLiveRegion is Android-only; the alert role is what
          // makes VoiceOver announce the message when it appears.
          accessibilityRole="alert"
          accessibilityLiveRegion="polite"
        >
          {error}
        </Text>
      ) : null}
    </View>
  );
}
