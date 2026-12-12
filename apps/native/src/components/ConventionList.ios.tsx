import {
  Button,
  Host,
  HStack,
  Image,
  List,
  Menu,
  Section,
  Spacer,
  SwipeActions,
  Text,
  VStack,
} from "@expo/ui/swift-ui";
import {
  accessibilityLabel,
  alignmentGuide,
  buttonStyle,
  contentShape,
  disabled,
  fixedSize,
  font,
  foregroundStyle,
  frame,
  lineLimit,
  listRowInsets,
  listStyle,
  padding,
  shapes,
  tint,
} from "@expo/ui/swift-ui/modifiers";
import { I18nManager, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useContentWidth } from "@/hooks/useContentWidth";
import { useResolvedColorScheme } from "@/hooks/useResolvedColorScheme";
import { themeTokens } from "@/lib/theme-tokens";
import type { ConventionListProps } from "./ConventionList.types";

export function ConventionList<T extends { id: string }>({
  data,
  archivedData,
  archiveExpanded,
  archiveLabel,
  currentEmptyLabel,
  getRowContent,
  onOpen,
  deleteLabel,
  onDelete,
  archiveItemLabel,
  onArchive,
  unarchiveItemLabel,
  onUnarchive,
  onAction,
}: ConventionListProps<T>) {
  const colorScheme = useResolvedColorScheme();
  // A wide window insets every row into the readable column. The List itself
  // stays full width, so its gutters still scroll and swipe actions still
  // reach the window edge. SwiftUI already keeps rows out of the horizontal
  // safe area, so the inset leaves the safe area out; it is 16 on a phone.
  const { roomy, rowInset } = useContentWidth();
  const { width } = useWindowDimensions();
  const safeArea = useSafeAreaInsets();
  // The insets are physical left and right; Host follows React Native's
  // layout direction, so map them to leading and trailing the same way.
  const rtl = I18nManager.getConstants().isRTL;
  const rowInsets = listRowInsets({
    top: 0,
    leading: rtl ? rowInset.right : rowInset.left,
    bottom: 0,
    trailing: rtl ? rowInset.left : rowInset.right,
  });
  // A plain List draws each separator to the cell's trailing edge whatever
  // the trailing inset, so in the column it would run on into the gutter.
  // The guide ends it where the row's content ends. Phones keep the system
  // separators untouched.
  const separatorEnd = roomy
    ? [
        alignmentGuide(
          "listRowSeparatorTrailing",
          Math.max(
            0,
            width -
              safeArea.left -
              safeArea.right -
              rowInset.left -
              rowInset.right,
          ),
        ),
      ]
    : [];
  // The label rows had the system's own insets; only a wide window moves them
  // into the column with the convention rows.
  const labelRowModifiers = roomy ? [rowInsets, ...separatorEnd] : [];

  function renderConvention(item: T, isArchived = false) {
    const row = getRowContent(item);
    return (
      <SwipeActions key={item.id} modifiers={[rowInsets]}>
        {/*
          The row and its actions button are siblings, not nested. A Button
          inside a Button gives SwiftUI two overlapping tap targets and the
          inner one wins inconsistently, so the row would sometimes open the
          convention and sometimes open the sheet.
        */}
        <HStack
          spacing={4}
          modifiers={[frame({ maxWidth: Infinity }), ...separatorEnd]}
        >
          <Button
            onPress={() => onOpen(item)}
            modifiers={[
              buttonStyle("plain"),
              accessibilityLabel(
                `${row.name}, ${row.dateRange}, ${row.statusLabel}${row.staffLabel ? `, ${row.staffLabel}` : ""}`,
              ),
            ]}
          >
            <HStack
              spacing={12}
              modifiers={[
                frame({ maxWidth: Infinity, minHeight: 44 }),
                padding({ vertical: 10 }),
                contentShape(shapes.rectangle()),
              ]}
            >
              <VStack
                alignment="leading"
                spacing={3}
                modifiers={[
                  lineLimit(),
                  fixedSize({ horizontal: false, vertical: true }),
                ]}
              >
                <Text
                  modifiers={[font({ textStyle: "body", weight: "semibold" })]}
                >
                  {row.name}
                </Text>
                {row.staffLabel ? (
                  <Text
                    modifiers={[
                      font({ textStyle: "caption" }),
                      foregroundStyle({
                        type: "hierarchical",
                        style: "secondary",
                      }),
                    ]}
                  >
                    {row.staffLabel}
                  </Text>
                ) : null}
                <VStack alignment="leading" spacing={2}>
                  <Text
                    modifiers={[
                      font({ textStyle: "caption" }),
                      foregroundStyle({
                        type: "hierarchical",
                        style: "secondary",
                      }),
                    ]}
                  >
                    {row.dateRange}
                  </Text>
                  <Text
                    modifiers={[
                      font({ textStyle: "caption" }),
                      foregroundStyle({
                        type: "hierarchical",
                        style: row.status === "ended" ? "secondary" : "primary",
                      }),
                    ]}
                  >
                    {row.statusLabel}
                  </Text>
                </VStack>
              </VStack>
              <Spacer />
              <Image
                systemName="chevron.right"
                modifiers={[
                  font({ textStyle: "caption", weight: "semibold" }),
                  foregroundStyle({
                    type: "hierarchical",
                    style: "tertiary",
                  }),
                ]}
              />
            </HStack>
          </Button>
          {/*
            The same actions the swipe offers, as a button. Swipe alone is
            invisible until discovered, and it is awkward under VoiceOver and
            out of reach under Switch Control — so it cannot be the only way
            to archive or delete a convention.
          */}
          <Menu
            label={
              <Image
                systemName="ellipsis.circle"
                modifiers={[
                  frame({ width: 44, height: 44 }),
                  contentShape(shapes.rectangle()),
                ]}
              />
            }
            modifiers={[
              buttonStyle("borderless"),
              accessibilityLabel(row.moreAccessibilityLabel),
              foregroundStyle({ type: "hierarchical", style: "secondary" }),
              disabled(row.actions.every((action) => action.disabled)),
            ]}
          >
            {[false, true].map((destructive) => (
              <Section key={String(destructive)}>
                {row.actions
                  .filter((action) => (action.id === "delete") === destructive)
                  .map((action) => (
                    <Button
                      key={action.id}
                      label={action.label}
                      systemImage={
                        action.id === "edit"
                          ? "pencil"
                          : action.id === "delete"
                            ? "trash"
                            : action.id === "unarchive"
                              ? "archivebox.fill"
                              : "archivebox"
                      }
                      role={destructive ? "destructive" : undefined}
                      modifiers={[disabled(action.disabled)]}
                      onPress={() => onAction(item, action.id)}
                    />
                  ))}
              </Section>
            ))}
          </Menu>
        </HStack>
        {!isArchived ? (
          <SwipeActions.Actions edge="leading" allowsFullSwipe>
            <Button
              label={archiveItemLabel}
              systemImage="archivebox"
              onPress={() => onArchive(item)}
            />
          </SwipeActions.Actions>
        ) : row.canUnarchive ? (
          // Only explicitly archived, not-yet-ended conventions offer
          // Unarchive — for a naturally ended one the action would be a
          // visual no-op (see canUnarchive in convention-list.ts).
          <SwipeActions.Actions edge="leading" allowsFullSwipe>
            <Button
              label={unarchiveItemLabel}
              systemImage="archivebox"
              onPress={() => onUnarchive(item)}
            />
          </SwipeActions.Actions>
        ) : null}
        <SwipeActions.Actions edge="trailing" allowsFullSwipe={false}>
          <Button
            label={deleteLabel}
            systemImage="trash"
            // Deliberately not `role="destructive"`. SwiftUI treats a
            // destructive swipe action as already committed and animates the
            // row out of the List the moment it is tapped -- before our
            // confirmation Alert resolves. Cancelling then left the row
            // missing (and the list blank rather than showing the empty
            // state) until the screen remounted, even though nothing was
            // deleted.
            //
            // `tint` is what restores the red, and it has to be `tint` rather
            // than `foregroundStyle`: a swipe action's colour is its
            // background, and foregroundStyle only reaches the label. Losing
            // the red would be a real regression -- it is the one signal that
            // separates this action from Archive at a glance.
            modifiers={[tint(themeTokens[colorScheme].destructive)]}
            onPress={() => onDelete(item)}
          />
        </SwipeActions.Actions>
      </SwipeActions>
    );
  }

  return (
    <Host colorScheme={colorScheme} style={{ flex: 1 }}>
      <List modifiers={[listStyle("plain")]}>
        {data.length === 0 && archivedData.length > 0 ? (
          <Text
            modifiers={[
              foregroundStyle({ type: "hierarchical", style: "secondary" }),
              padding({ vertical: 12 }),
              ...labelRowModifiers,
            ]}
          >
            {currentEmptyLabel}
          </Text>
        ) : null}
        {data.map((item) => renderConvention(item))}
        {archiveExpanded && archivedData.length > 0 ? (
          <Text
            modifiers={[
              font({ textStyle: "headline" }),
              padding({ vertical: 12 }),
              ...labelRowModifiers,
            ]}
          >
            {archiveLabel}
          </Text>
        ) : null}
        {archiveExpanded
          ? archivedData.map((item) => renderConvention(item, true))
          : null}
      </List>
    </Host>
  );
}
