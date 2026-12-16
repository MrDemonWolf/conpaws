import {
  availabilityLabels,
  availabilityOptions,
  type ConventionInput,
  scheduleStatusLabels,
  scheduleStatusOptions,
} from "../lib/catalog";
import { Field, SelectField } from "./ui";

export function ConventionFields({
  convention,
  fieldError,
  slugConflict,
  slugLocked = false,
}: {
  convention?: ConventionInput;
  fieldError: (name: keyof ConventionInput) => string | undefined;
  slugConflict: boolean;
  /** Org staff see the public URL key but cannot change it. */
  slugLocked?: boolean;
}) {
  return (
    <div className="@container/fields grid gap-7 px-3 py-5 sm:p-7">
      <fieldset className="grid gap-x-5 gap-y-4 @min-[30em]/fields:grid-cols-2">
        <legend className="col-span-full mb-1 w-full border-b border-slate-100 pb-3 font-display text-sm font-semibold text-foreground">
          Convention
        </legend>
        <Field
          name="name"
          defaultValue={convention?.name}
          error={fieldError("name")}
          minLength={2}
          label="Convention name"
          placeholder="Example: Midwest FurFest"
          required
          maxLength={120}
          className="col-span-full"
        />
        <Field
          name="acronym"
          defaultValue={convention?.acronym}
          error={fieldError("acronym")}
          label="Short name"
          placeholder="MFF"
          maxLength={16}
        />
        <Field
          name="slug"
          defaultValue={convention?.slug}
          error={
            fieldError("slug") ??
            (slugConflict ? "That URL slug is already in use." : undefined)
          }
          minLength={2}
          pattern="[a-z0-9]+(-[a-z0-9]+)*"
          label="Public URL key"
          placeholder="midwest-furfest"
          hint={
            slugLocked
              ? "Ask ConPaws staff to change the web address."
              : "Lowercase letters, numbers and hyphens."
          }
          readOnly={slugLocked}
          required
          maxLength={96}
        />
      </fieldset>

      <fieldset className="grid gap-x-5 gap-y-4 @min-[30em]/fields:grid-cols-2">
        <legend className="col-span-full mb-1 w-full border-b border-slate-100 pb-3 font-display text-sm font-semibold text-foreground">
          Dates and location
        </legend>
        <Field
          name="startsOn"
          label="Start date"
          type="date"
          defaultValue={convention?.startsOn}
          error={fieldError("startsOn")}
          required
        />
        <Field
          name="endsOn"
          label="End date"
          type="date"
          defaultValue={convention?.endsOn}
          error={fieldError("endsOn")}
          required
        />
        <Field
          name="timezone"
          error={fieldError("timezone")}
          label="IANA time zone"
          className="[&_input]:px-2 [&_input]:tracking-tight"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          placeholder="America/Chicago"
          defaultValue={convention?.timezone ?? "America/Chicago"}
          hint="Example: America/Chicago or Europe/London."
          required
        />
        <Field
          name="venue"
          defaultValue={convention?.venue}
          error={fieldError("venue")}
          label="Venue"
          placeholder="Convention center"
          maxLength={160}
        />
        <Field
          name="city"
          defaultValue={convention?.city}
          error={fieldError("city")}
          minLength={1}
          label="City"
          placeholder="Rosemont"
          required
          maxLength={80}
        />
        <Field
          name="region"
          defaultValue={convention?.region}
          error={fieldError("region")}
          label="State / region"
          placeholder="Illinois"
          maxLength={80}
        />
        <Field
          name="country"
          defaultValue={convention?.country}
          error={fieldError("country")}
          minLength={2}
          label="Country"
          placeholder="United States"
          required
          maxLength={80}
          className="col-span-full"
        />
      </fieldset>

      <fieldset
        id="organizer-source"
        className="grid gap-x-5 gap-y-4 @min-[30em]/fields:grid-cols-2"
      >
        <legend className="col-span-full mb-1 w-full border-b border-slate-100 pb-3 font-display text-sm font-semibold text-foreground">
          Organizer and program
        </legend>
        <Field
          name="officialUrl"
          defaultValue={convention?.officialUrl}
          error={fieldError("officialUrl")}
          pattern="https://.+"
          label="Official organizer website"
          type="url"
          placeholder="https://example.org"
          hint="Use an HTTPS link. Attendees can see it when you publish."
          required
          className="col-span-full"
        />
        <SelectField
          name="availability"
          label="Registration availability"
          defaultValue={convention?.availability ?? "unknown"}
          error={fieldError("availability")}
        >
          {availabilityOptions.map((value) => (
            <option key={value} value={value}>
              {availabilityLabels[value]}
            </option>
          ))}
        </SelectField>
        <SelectField
          name="scheduleStatus"
          label="Program schedule"
          defaultValue={convention?.scheduleStatus ?? "not-released"}
          error={fieldError("scheduleStatus")}
        >
          {scheduleStatusOptions.map((value) => (
            <option key={value} value={value}>
              {scheduleStatusLabels[value]}
            </option>
          ))}
        </SelectField>
        <Field
          name="sourceVerifiedAt"
          defaultValue={convention?.sourceVerifiedAt ?? ""}
          error={fieldError("sourceVerifiedAt")}
          label="Organizer source checked"
          type="date"
          hint="Required before publishing."
          className="col-span-full"
        />
      </fieldset>
    </div>
  );
}
