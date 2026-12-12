import type { ConventionInput, ScheduleEventInput } from "../lib/catalog";
import { Field, TextAreaField } from "./ui";

export function SessionFields({
  convention,
  event,
  fieldError,
  dateError,
}: {
  convention: Pick<ConventionInput, "startsOn" | "endsOn">;
  event?: Omit<ScheduleEventInput, "status"> & { id: string };
  fieldError: (
    name: keyof ScheduleEventInput,
    eventId?: string,
  ) => string | undefined;
  dateError: boolean;
}) {
  return (
    <>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,14rem),1fr))] gap-3 [&_textarea]:min-h-11 [&_textarea]:field-sizing-content [&_textarea]:resize-y [&_textarea]:py-2">
        <TextAreaField
          name="title"
          rows={2}
          label="Session title"
          error={fieldError("title", event?.id)}
          defaultValue={event?.title}
          placeholder="Opening panel"
          required
          minLength={2}
          maxLength={140}
        />
        <TextAreaField
          name="room"
          rows={2}
          label="Room"
          error={fieldError("room", event?.id)}
          defaultValue={event?.room}
          placeholder="Main stage"
          maxLength={100}
        />
      </div>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,19.5rem),1fr))] gap-3">
        {(["startsAt", "endsAt"] as const).map((name) => {
          const label = name === "startsAt" ? "Start" : "End";
          const value = event?.[name];
          const error = fieldError(name, event?.id);
          return (
            <div key={name} className="flex min-w-0 flex-wrap gap-3">
              <Field
                className="flex-[6_1_10.5rem]"
                name={`${name}Date`}
                label={`${label} date`}
                type="date"
                min={convention.startsOn}
                max={convention.endsOn}
                defaultValue={value?.slice(0, 10)}
                error={dateError ? error : undefined}
                required
              />
              <Field
                className="flex-[5_1_8.25rem]"
                name={`${name}Time`}
                label={`${label} time`}
                type="time"
                defaultValue={value?.slice(11)}
                error={dateError ? undefined : error}
                required
              />
            </div>
          );
        })}
      </div>
      <TextAreaField
        name="description"
        label="Description"
        error={fieldError("description", event?.id)}
        defaultValue={event?.description}
        placeholder="What to expect"
        maxLength={1000}
        rows={2}
      />
    </>
  );
}
