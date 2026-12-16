import { FieldGroup, Host, TextInput } from "@expo/ui";
import { useTheme } from "expo-router/react-navigation";
import { useTranslation } from "react-i18next";
import { Keyboard } from "react-native";
import type {
  ConventionDateFieldParts,
  ConventionTimeZoneFieldParts,
} from "@/components/ConventionFormFields";
import { FormModalHeader } from "@/components/FormModalHeader";
import {
  FORM_PRESENTED_AS_SHEET,
  FORM_SAFE_EDGES,
} from "@/components/FormModalHeader.shared";
import { SafeView } from "@/components/ui";
import { FieldRow as ListItem } from "@/components/ui/FieldRow";
import { NativeText } from "@/components/ui/NativeText";
import { useReadableFieldGroup } from "@/hooks/useReadableFieldGroup";
import { useResolvedColorScheme } from "@/hooks/useResolvedColorScheme";
import type { ConventionFormValues } from "@/lib/convention-form";

interface ConventionFormProps {
  mode: "create" | "edit";
  values: ConventionFormValues;
  onNameChange: (name: string) => void;
  onLocationChange: (location: string) => void;
  startDateField: ConventionDateFieldParts;
  endDateField: ConventionDateFieldParts;
  timeZoneField: ConventionTimeZoneFieldParts;
  footer: string;
  saving: boolean;
  canSubmit: boolean;
  onSubmit: () => void;
  onCancel: () => void;
}

export function ConventionForm({
  mode,
  values,
  onNameChange,
  onLocationChange,
  startDateField,
  endDateField,
  timeZoneField,
  footer,
  saving,
  canSubmit,
  onSubmit,
  onCancel,
}: ConventionFormProps) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const resolvedColorScheme = useResolvedColorScheme();
  const editing = mode === "edit";
  const readableGroup = useReadableFieldGroup({
    inSheet: editing && FORM_PRESENTED_AS_SHEET,
  });

  return (
    <SafeView edges={FORM_SAFE_EDGES}>
      <FormModalHeader
        title={t(editing ? "convention.edit" : "convention.new")}
        cancelLabel={t("common.cancel")}
        onCancel={onCancel}
        cancelDisabled={saving}
        confirmLabel={t(editing ? "common.save" : "common.add")}
        onConfirm={onSubmit}
        confirmDisabled={!canSubmit}
      />
      <Host
        colorScheme={resolvedColorScheme}
        seedColor={colors.primary}
        style={{ flex: 1 }}
        useViewportSizeMeasurement
      >
        <FieldGroup {...readableGroup}>
          <FieldGroup.Section>
            <ListItem
              supportingText={
                <TextInput
                  defaultValue={values.name}
                  onChangeText={onNameChange}
                  placeholder={t("convention.namePlaceholder")}
                  autoCapitalize="words"
                  returnKeyType="done"
                  onSubmitEditing={Keyboard.dismiss}
                  testID={
                    editing
                      ? "edit-convention-name-input"
                      : "convention-name-input"
                  }
                />
              }
            >
              {t("convention.name")}
            </ListItem>
            <ListItem
              supportingText={
                <TextInput
                  defaultValue={values.location}
                  onChangeText={onLocationChange}
                  placeholder={t("convention.locationPlaceholder")}
                  autoCapitalize="words"
                  returnKeyType="done"
                  onSubmitEditing={Keyboard.dismiss}
                  testID={
                    editing
                      ? "edit-convention-location-input"
                      : "convention-location-input"
                  }
                />
              }
            >
              {t("convention.location")}
            </ListItem>
            {startDateField.row}
            {endDateField.row}
            {timeZoneField.row}
            {/* A section displays only its last footer. Combine all notices. */}
            <FieldGroup.SectionFooter>
              <NativeText>{footer}</NativeText>
            </FieldGroup.SectionFooter>
          </FieldGroup.Section>
        </FieldGroup>
      </Host>
      {startDateField.dialog}
      {endDateField.dialog}
      {timeZoneField.modal}
    </SafeView>
  );
}
