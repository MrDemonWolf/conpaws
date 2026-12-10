import { Text as RNText, type TextProps as RNTextProps } from "react-native";
import { cn } from "@/lib/utils";

type TextVariant =
  | "h1"
  | "h2"
  | "h3"
  | "headline"
  | "body"
  | "caption"
  | "label";

interface TextProps extends RNTextProps {
  variant?: TextVariant;
  className?: string;
}

const variantStyles: Record<TextVariant, string> = {
  // Large title. Bold, and only for a screen's one main title.
  h1: "text-largeTitle font-bold text-foreground",
  // Title. Semibold, not bold: a second title on the page should not shout.
  h2: "text-title1 font-semibold text-foreground",
  // Title 2. Day numbers and empty-state titles.
  h3: "text-title2 font-semibold text-foreground",
  // The row title. 17pt semibold, the size iOS uses for the line you scan.
  headline: "text-body font-semibold text-foreground",
  body: "text-body text-foreground",
  caption: "text-footnote text-muted-foreground",
  // Supporting line. Regular, so semibold stays reserved for the scan target.
  label: "text-subheadline text-foreground",
};

const dynamicTypeRamps: Record<
  TextVariant,
  NonNullable<RNTextProps["dynamicTypeRamp"]>
> = {
  h1: "largeTitle",
  h2: "title1",
  h3: "title2",
  headline: "headline",
  body: "body",
  caption: "footnote",
  label: "subheadline",
};

export function Text({
  variant = "body",
  className,
  children,
  dynamicTypeRamp,
  accessibilityRole,
  ...props
}: TextProps) {
  return (
    <RNText
      className={cn(variantStyles[variant], className)}
      dynamicTypeRamp={dynamicTypeRamp ?? dynamicTypeRamps[variant]}
      accessibilityRole={
        accessibilityRole ?? (variant.startsWith("h") ? "header" : undefined)
      }
      {...props}
    >
      {children}
    </RNText>
  );
}
