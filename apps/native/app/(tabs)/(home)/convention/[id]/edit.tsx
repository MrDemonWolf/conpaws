import { useQuery, useQueryClient } from "@tanstack/react-query";
import { format, max, parseISO } from "date-fns";
import * as Location from "expo-location";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Alert, View } from "react-native";
import tzLookup from "tz-lookup";
import { ConventionForm } from "@/components/ConventionForm";
import {
  useConventionDateField,
  useConventionTimeZoneField,
} from "@/components/ConventionFormFields";
import { FORM_SAFE_EDGES } from "@/components/FormModalHeader.shared";
import { FormSkeleton, SafeView } from "@/components/ui";
import * as conventionsRepo from "@/db/repositories/conventions";
import { useDelayedLoading } from "@/hooks/useDelayedLoading";
import { useResolvedColorScheme } from "@/hooks/useResolvedColorScheme";
import { useUnsavedChangesGuard } from "@/hooks/useUnsavedChangesGuard";
import {
  conventionFormFooter,
  isConventionUnchanged,
  validateConventionForm,
} from "@/lib/convention-form";
import {
  canInferTimeZoneFromLocation,
  decideTimeZoneForLocationEdit,
  inferTimeZoneFromLocation,
  normalizeLocationName,
} from "@/lib/convention-location";
import { conventionQueryOptions } from "@/lib/convention-queries";
import {
  conventionDayKey,
  conventionStatusForDay,
} from "@/lib/convention-time";
import { getDeviceTimeZone } from "@/lib/display-time-zone";
import { currentLocale } from "@/lib/i18n";
import {
  commitConventionUpdate,
  saveConventionEdit,
} from "@/services/convention-commit";
import { hapticSuccess } from "@/services/haptics";
import { publishWidgetSnapshot } from "@/services/widget-snapshot";

/** Parses a stored `yyyy-MM-dd` key into a local noon Date, avoiding DST edges. */
function dayKeyToDate(dayKey: string): Date {
  return parseISO(`${dayKey}T12:00:00`);
}

export default function EditConventionScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const resolvedColorScheme = useResolvedColorScheme();
  const locale = currentLocale();
  const deviceTimeZone = getDeviceTimeZone();
  // Only iOS can turn the location into a zone. Elsewhere a location edit
  // keeps the stored zone, and Advanced starts open so the zone row is the
  // visible way to change it.
  const canInferTimeZone = canInferTimeZoneFromLocation();

  const { data: convention, isLoading } = useQuery(conventionQueryOptions(id));

  const [name, setName] = useState("");
  const [location, setLocation] = useState("");
  const [timeZone, setTimeZone] = useState(deviceTimeZone);
  const [timeZoneManuallySet, setTimeZoneManuallySet] = useState(false);
  const [startDate, setStartDate] = useState(() => new Date());
  const [endDate, setEndDate] = useState(() => new Date());
  const [saving, setSaving] = useState(false);
  // Only the write itself, not the geocode before it, lets the sheet go
  // without asking. See saveConventionEdit.
  const [writing, setWriting] = useState(false);
  // `saving` only reaches the buttons on the next render; the ref stops a
  // second tap that lands before then.
  const saveLock = useRef(false);
  const isMounted = useRef(true);
  const timeZoneField = useConventionTimeZoneField({
    timeZone,
    deviceTimeZone,
    canInferTimeZone,
    onPick: (value) => {
      setTimeZone(value);
      setTimeZoneManuallySet(true);
    },
    testID: "edit-time-zone-picker",
  });
  // Seed the form from storage exactly once. Re-seeding on every query settle
  // would silently discard whatever the user is part-way through typing.
  // This is state rather than a ref because the form must not mount until it
  // holds real values: @expo/ui's TextInput reads defaultValue at mount only,
  // so a field mounted before the query resolves stays empty forever.
  const [seeded, setSeeded] = useState(false);

  useEffect(() => {
    isMounted.current = true;
    return () => {
      isMounted.current = false;
    };
  }, []);

  useEffect(() => {
    if (!convention || seeded) return;
    setName(convention.name);
    setLocation(convention.location ?? "");
    setStartDate(dayKeyToDate(convention.startDate));
    setEndDate(dayKeyToDate(convention.endDate));
    setTimeZone(convention.timeZone ?? deviceTimeZone);
    setSeeded(true);
  }, [convention, deviceTimeZone, seeded]);

  const values = {
    name,
    startDate: format(startDate, "yyyy-MM-dd"),
    endDate: format(endDate, "yyyy-MM-dd"),
    timeZone,
    location,
  };
  const validation = validateConventionForm(values);
  const original = convention
    ? {
        name: convention.name,
        startDate: convention.startDate,
        endDate: convention.endDate,
        timeZone: convention.timeZone ?? deviceTimeZone,
        location: convention.location ?? "",
      }
    : null;
  const unchanged = original ? isConventionUnchanged(values, original) : true;

  function updateStartDate(value: Date) {
    setStartDate(value);
    // Dragging the start past the end would otherwise leave the form in an
    // invalid state the user did not ask for.
    if (endDate < value) setEndDate(value);
  }

  const dateTimeZone = validation.errors.timeZone ? undefined : timeZone;
  const startDateField = useConventionDateField({
    title: t("convention.startDate"),
    value: startDate,
    locale,
    timeZoneName: dateTimeZone,
    colorScheme: resolvedColorScheme,
    onChange: updateStartDate,
  });
  const endDateField = useConventionDateField({
    title: t("convention.endDate"),
    value: endDate,
    minimumDate: startDate,
    locale,
    timeZoneName: dateTimeZone,
    colorScheme: resolvedColorScheme,
    onChange: (value) => setEndDate(max([value, startDate])),
  });

  async function resolveTimeZoneForSave(): Promise<string | null> {
    const normalizedLocation = normalizeLocationName(location);
    const originalLocation = normalizeLocationName(convention?.location ?? "");
    const decision = decideTimeZoneForLocationEdit({
      location: normalizedLocation,
      originalLocation,
      manuallySet: timeZoneManuallySet,
      canInfer: canInferTimeZone,
    });
    if (decision.action === "keep") {
      return timeZone.trim() || deviceTimeZone;
    }

    const inferred = await inferTimeZoneFromLocation(
      normalizedLocation,
      Location.geocodeAsync,
      tzLookup,
    );
    if (inferred) {
      setTimeZone(inferred);
      return inferred;
    }
    // Asking over a form that has already closed would offer to save it.
    if (!isMounted.current) return null;
    return timeZoneField.confirmDeviceFallback();
  }

  async function handleSave() {
    if (!convention || !validation.valid || unchanged) return;
    const conventionId = convention.id;

    await saveConventionEdit(saveLock, {
      resolveTimeZone: resolveTimeZoneForSave,
      commit: async (resolvedTimeZone) => {
        const resolvedValidation = validateConventionForm({
          ...values,
          timeZone: resolvedTimeZone,
        });
        if (!resolvedValidation.valid) return null;
        const { cleaned } = resolvedValidation;
        const today = conventionDayKey(new Date(), cleaned.timeZone);

        return commitConventionUpdate(
          conventionId,
          {
            name: cleaned.name,
            startDate: cleaned.startDate,
            endDate: cleaned.endDate,
            timeZone: cleaned.timeZone,
            location: cleaned.location || null,
            // Dates may have moved across today, so the stored status has to
            // be recomputed rather than left as it was.
            status: conventionStatusForDay(
              cleaned.startDate,
              cleaned.endDate,
              today,
            ),
          },
          {
            update: conventionsRepo.update,
            refreshCaches: (id) =>
              Promise.allSettled([
                queryClient.invalidateQueries({
                  queryKey: conventionQueryOptions(id).queryKey,
                }),
                queryClient.invalidateQueries({ queryKey: ["conventions"] }),
              ]),
            publishSnapshot: publishWidgetSnapshot,
            haptic: hapticSuccess,
          },
        );
      },
      isMounted: () => isMounted.current,
      setSaving,
      setWriting,
      onWriteFailed: () =>
        Alert.alert(t("common.error"), t("convention.updateError")),
      leave: () => router.back(),
    });
  }

  const canSave = !saving && validation.valid && !unchanged;
  // Armed through the geocode after Save, which can take ten seconds: the iOS
  // sheet stays swipeable, and a swipe that closed it unasked dropped the edit.
  const { confirmDiscard: handleCancel } = useUnsavedChangesGuard({
    isDirty: !writing && !unchanged,
    onDiscard: () => router.back(),
  });

  const showLoading = useDelayedLoading(isLoading || !convention || !seeded);

  if (isLoading || !convention || !seeded) {
    return (
      <SafeView edges={FORM_SAFE_EDGES}>
        {showLoading ? <FormSkeleton /> : <View className="flex-1" />}
      </SafeView>
    );
  }

  return (
    <ConventionForm
      mode="edit"
      values={values}
      onNameChange={setName}
      onLocationChange={setLocation}
      startDateField={startDateField}
      endDateField={endDateField}
      timeZoneField={timeZoneField}
      footer={conventionFormFooter(validation, t)}
      saving={saving}
      canSubmit={canSave}
      onSubmit={handleSave}
      onCancel={handleCancel}
    />
  );
}
