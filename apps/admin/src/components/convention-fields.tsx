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
    <div className="grid gap-7 p-5 sm:p-7">
      <fieldset className="grid gap-x-5 gap-y-4 sm:grid-cols-2">
        <legend className="mb-1 w-full border-b border-slate-100 pb-3 font-display text-sm font-semibold text-[#091533]">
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
          className="sm:col-span-2"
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

      <fieldset className="grid gap-x-5 gap-y-4 sm:grid-cols-2">
        <legend className="mb-1 w-full border-b border-slate-100 pb-3 font-display text-sm font-semibold text-[#091533]">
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
          className="sm:col-span-2"
        />
      </fieldset>

      <fieldset
        id="organizer-source"
        className="scroll-mt-36 grid gap-x-5 gap-y-4 sm:grid-cols-2"
      >
        <legend className="mb-1 w-full border-b border-slate-100 pb-3 font-display text-sm font-semibold text-[#091533]">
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
          hint="Only HTTPS links are accepted. This stays in the private admin record."
          required
          className="sm:col-span-2"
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
          className="sm:col-span-2"
        />
      </fieldset>
    </div>
  );
}
