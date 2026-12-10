import { Icon } from "../../../components/icons";
import {
  Banner,
  Button,
  EmptyState,
  Field,
  PageHeading,
  StatusPill,
  Surface,
} from "../../../components/ui";
import { messageForKey } from "../../../lib/admin-error-message";
import { requireAdmin } from "../../../lib/auth";
import { providedByLabels } from "../../../lib/catalog";
import { getConventionOrgs, getOrganizations } from "../../../lib/queries";
import { isFreshSession } from "../../../lib/sign-in";
import { requestSignInCode } from "../../sign-in/actions";
import { createOrganization } from "./actions";

export const metadata = { title: "Organizations" };

const errors: Record<string, string> = {
  invalid:
    "Check the form and try again. Organization names are 2 to 80 characters on one line.",
  "org-name": "Another organization already has that name.",
  missing: "That organization no longer exists.",
  attach:
    "That convention wasn't handed over. It may already belong to that organization, or one of them no longer exists.",
  detach:
    "That convention isn't with an organization, so there was nothing to take back.",
};

const saves: Record<string, string> = {
  detached: `Convention taken back. Only ConPaws staff can edit it now. Its public label changes back to “${providedByLabels.conpaws_staff}” on the next publish.`,
};

function plural(count: number, one: string, many: string) {
  return `${count} ${count === 1 ? one : many}`;
}

/**
 * The platform owner's list of partner orgs. Org staff and platform editors
 * are refused by requireAdmin("owner"); org staff manage their team from
 * Team instead.
 */
export default async function OrganizationsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const actor = await requireAdmin("owner");
  const params = await searchParams;
  const [organizations, conventions] = await Promise.all([
    getOrganizations(),
    getConventionOrgs(),
  ]);
  const error = messageForKey(errors, params.error);
  const saved = messageForKey(saves, params.saved);
  const fresh = isFreshSession(actor);

  return (
    <>
      <PageHeading
        eyebrow="Partner access"
        title="Organizations"
        description="A convention's own team. Hand a convention to its organization and that team can edit and publish it, and nothing else."
      />
      {params.confirm === "required" ? (
        <Banner tone="error">
          Confirm it's you first. Handing a convention over or taking it back
          needs a code from the last two hours.
        </Banner>
      ) : null}
      {error ? <Banner tone="error">{error}</Banner> : null}
      {saved ? <Banner tone="success">{saved}</Banner> : null}

      {!fresh ? (
        <Surface className="mb-5 flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
          <div>
            <h2 className="font-display text-base font-bold text-[#091533]">
              Confirm it's you to change access
            </h2>
            <p className="mt-1 text-sm leading-6 text-slate-600">
              Handing over conventions and changing org teams need a code from
              the last two hours. We'll email one to {actor.email}.
            </p>
          </div>
          <form action={requestSignInCode} className="shrink-0">
            <input type="hidden" name="email" value={actor.email} />
            <input type="hidden" name="next" value="/organizations" />
            <Button type="submit">Email me a code</Button>
          </form>
        </Surface>
      ) : null}

      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
        <Surface className="overflow-hidden">
          <div className="border-b border-slate-100 px-5 py-4 sm:px-7">
            <h2 className="font-display text-base font-bold text-[#091533]">
              Partner organizations
            </h2>
            <p className="mt-1 text-xs leading-5 text-slate-500">
              Open one to hand it a convention and manage its team.
            </p>
          </div>
          {organizations.length === 0 ? (
            <EmptyState
              title="No organizations yet"
              description="Create one for a convention's team. Then hand it the convention and invite its lead as org owner."
            />
          ) : (
            <ul className="divide-y divide-slate-100">
              {organizations.map((organization) => {
                const owned = conventions.filter(
                  (convention) => convention.orgId === organization.id,
                );
                return (
                  <li key={organization.id}>
                    <a
                      href={`/organizations/${organization.id}`}
                      className="flex items-start justify-between gap-3 px-5 py-4 transition hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-sky-700 sm:px-7"
                    >
                      <span className="min-w-0">
                        <span className="block break-words text-sm font-bold text-[#091533]">
                          {organization.name}
                        </span>
                        <span className="mt-1 block text-xs text-slate-500">
                          {plural(organization.members, "member", "members")}
                          <span className="mx-1.5">·</span>
                          {plural(
                            organization.invites,
                            "pending invite",
                            "pending invites",
                          )}
                          <span className="mx-1.5">·</span>
                          {plural(
                            organization.conventions,
                            "convention",
                            "conventions",
                          )}
                        </span>
                        {owned.length ? (
                          <span className="mt-2 flex flex-wrap gap-1.5">
                            {owned.map((convention) => (
                              <span
                                key={convention.id}
                                className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700"
                              >
                                {convention.name}
                                <StatusPill status={convention.status} />
                              </span>
                            ))}
                          </span>
                        ) : null}
                      </span>
                      <Icon
                        name="chevron"
                        className="mt-1 size-4 shrink-0 text-slate-400"
                      />
                    </a>
                  </li>
                );
              })}
            </ul>
          )}
        </Surface>

        <Surface className="p-5 sm:p-6">
          <span className="inline-flex rounded-full bg-violet-50 px-2.5 py-1 text-xs font-bold text-violet-800">
            Owner action
          </span>
          <h2 className="mt-3 font-display text-lg font-bold text-[#091533]">
            Create an organization
          </h2>
          <p className="mt-2 text-sm leading-6 text-slate-600">
            Use the convention's own name. Its team sees it on their invite and
            in the console.
          </p>
          <form action={createOrganization} className="mt-5 grid gap-4">
            <Field
              name="name"
              label="Organization name"
              autoComplete="off"
              placeholder="Example Furry Convention"
              required
              minLength={2}
              maxLength={80}
            />
            <Button type="submit">
              <Icon name="plus" className="size-4" /> Create organization
            </Button>
          </form>
        </Surface>
      </div>
    </>
  );
}
