import { ConventionFields } from "../../../../components/convention-fields";
import {
  Banner,
  Button,
  PageHeading,
  Surface,
} from "../../../../components/ui";
import { requireAdmin } from "../../../../lib/auth";
import { catalogFieldError } from "../../../../lib/catalog-field-error";
import { createConvention } from "../../actions";

export const metadata = { title: "Add convention" };

export default async function NewConventionPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  // Platform staff only, like createConvention itself.
  await requireAdmin();
  const params = await searchParams;
  const error = params.error;
  const fieldError = (name: string) => catalogFieldError(params, name);
  return (
    <>
      <PageHeading
        eyebrow="Catalog setup"
        title="Add a convention"
        description="Start with organizer-verified details. Add individual sessions next; nothing is public until you publish."
      />
      {error === "invalid" ? (
        <Banner tone="error">
          Some details are missing or invalid. Check the highlighted browser
          fields and try again.
        </Banner>
      ) : null}
      {error === "slug" ? (
        <Banner tone="error">
          That URL slug is already in use. Choose a different short name for
          this convention.
        </Banner>
      ) : null}
      <form action={createConvention}>
        <Surface className="overflow-hidden">
          <div className="border-b border-slate-100 px-5 py-4 sm:px-7">
            <h2 className="font-display text-base font-bold text-[#091533]">
              Convention details
            </h2>
            <p className="mt-1 text-xs leading-5 text-slate-500">
              Dates use the convention’s local time zone. Verify this
              information against the organizer’s own website.
            </p>
          </div>
          <ConventionFields
            fieldError={fieldError}
            slugConflict={error === "slug"}
          />
          <div className="flex flex-col-reverse gap-3 border-t border-slate-100 bg-slate-50/60 px-5 py-4 sm:flex-row sm:justify-end sm:px-7">
            <Button href="/conventions" variant="secondary">
              Cancel
            </Button>
            <Button type="submit">Save as private draft</Button>
          </div>
        </Surface>
      </form>
    </>
  );
}
