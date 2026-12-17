import { notFound } from "next/navigation";
import {
  Banner,
  Button,
  Field,
  formatDate,
  PageHeading,
  SelectField,
  StatusPill,
  Surface,
} from "../../../../components/ui";
import { messageForKey } from "../../../../lib/admin-error-message";
import { requireConsoleAccess } from "../../../../lib/auth";
import { providedByLabels } from "../../../../lib/catalog";
import { adminPublicUrl } from "../../../../lib/public-url";
import {
  getConventionOrgs,
  getConventions,
  getOrganization,
  getOrgTeam,
} from "../../../../lib/queries";
import { isFreshSession } from "../../../../lib/sign-in";
import {
  attachConvention,
  detachConvention,
  renameOrganization,
} from "../actions";
import { OrgTeam } from "../org-team";

export const metadata = { title: "Organization" };

const errors: Record<string, string> = {
  invalid: "Check the email address and org role, then try again.",
  member:
    "That person is already on this team. Change their org role in the list instead.",
  "invite-missing": "That invite no longer exists.",
  "invite-limit": "Too many invites today. Try again tomorrow.",
  "invite-cooldown": "Wait a few minutes before resending.",
  "last-owner":
    "This team needs at least one org owner who can sign in. Make someone else an org owner first.",
  missing: "That person is not on this team.",
};

const saves: Record<string, { tone: "success" | "error"; text: string }> = {
  created: {
    tone: "success",
    text: "Organization created. Next, hand it a convention and invite its lead as org owner.",
  },
  renamed: { tone: "success", text: "Organization renamed." },
  attached: {
    tone: "success",
    text: `Convention handed over. This team can edit and publish it now. Its public label changes to “${providedByLabels.organizer}” on the next publish.`,
  },
  invite: {
    tone: "success",
    text: "Invite sent. They join this team the next time they sign in with that address.",
  },
  "invite-unsent": {
    tone: "error",
    text: "Invite saved, but the email didn't send. Copy its sign-in link below and send it yourself.",
  },
  revoked: { tone: "success", text: "Invite withdrawn." },
  role: { tone: "success", text: "Org role saved." },
  removed: {
    tone: "success",
    text: "Removed from this team. They can no longer open its conventions.",
  },
};

function currentTime() {
  return Date.now();
}

/**
 * One org: its team for the platform owner and for that org's own staff
 * (org owners manage it, org editors read it), plus its conventions and the
 * hand-over forms for the platform owner. Anyone else, platform editors
 * included, gets the same "not found" as for an org that does not exist.
 */
export default async function OrganizationPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [{ id: requestedId }, query] = await Promise.all([
    params,
    searchParams,
  ]);
  // Before anything about the org is loaded: the scope comes from D1 now.
  const actor = await requireConsoleAccess();
  const { scope } = actor;
  const allowed =
    scope.kind === "platform"
      ? scope.role === "owner"
      : scope.orgIds.includes(requestedId);
  if (!allowed) notFound();
  const organization = await getOrganization(requestedId);
  if (!organization) notFound();

  const isPlatformOwner = scope.kind === "platform";
  const canManage =
    isPlatformOwner || scope.ownedOrgIds.includes(organization.id);
  const page = `/organizations/${organization.id}`;
  const now = currentTime();
  const [team, allConventions, baseUrl] = await Promise.all([
    getOrgTeam(organization.id),
    isPlatformOwner ? getConventionOrgs() : getConventions(scope),
    canManage ? adminPublicUrl() : null,
  ]);
  const owned = allConventions.filter(
    (convention) => convention.orgId === organization.id,
  );
  const handOverChoices = isPlatformOwner
    ? allConventions.filter(
        (convention) => convention.orgId !== organization.id,
      )
    : [];
  const error = messageForKey(errors, query.error);
  const saved = messageForKey(saves, query.saved);
  const fresh = isFreshSession(actor, now);

  return (
    <>
      <PageHeading
        eyebrow={isPlatformOwner ? "Partner organization" : "Your organization"}
        title={organization.name}
        description={
          isPlatformOwner
            ? "Its team edits and publishes only the conventions handed to it. It never sees other organizations, the platform team or sign-in history."
            : "Your team and the conventions it maintains."
        }
      />
      {query.confirm === "required" ? (
        <Banner tone="error">
          Confirm it's you first. Team changes need a code from the last two
          hours.
        </Banner>
      ) : null}
      {error ? <Banner tone="error">{error}</Banner> : null}
      {saved ? <Banner tone={saved.tone}>{saved.text}</Banner> : null}

      <div className="mb-5 grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
        <Surface>
          <div className="border-b border-slate-100 px-5 py-4 sm:px-7">
            <h2 className="font-display text-base font-bold text-[#091533]">
              Conventions
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-slate-500">
              {isPlatformOwner
                ? `Listed as “${providedByLabels.organizer}” from their next publish. Taking one back closes it to this team at once.`
                : "This team can edit, schedule and publish these."}
            </p>
          </div>
          {owned.length === 0 ? (
            <p className="px-5 py-5 text-sm leading-relaxed text-slate-600 sm:px-7">
              {isPlatformOwner
                ? "None yet. Hand this organization its convention to get started."
                : "None yet. ConPaws staff add your convention here when it's ready."}
            </p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {owned.map((convention) => (
                <li
                  key={convention.id}
                  className="grid gap-3 px-5 py-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center sm:px-7"
                >
                  <div className="min-w-0">
                    <a
                      href={`/conventions/${convention.id}`}
                      className="inline-flex min-h-11 items-center break-words text-sm font-semibold text-[#091533] hover:text-sky-800 hover:underline"
                    >
                      {convention.name}
                    </a>
                    <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                      {formatDate(convention.startsOn)}
                      <StatusPill status={convention.status} />
                    </p>
                  </div>
                  {isPlatformOwner ? (
                    <form action={detachConvention}>
                      <input
                        type="hidden"
                        name="conventionId"
                        value={convention.id}
                      />
                      <Button type="submit" variant="secondary">
                        Take back
                        <span className="sr-only"> {convention.name}</span>
                      </Button>
                    </form>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </Surface>

        {isPlatformOwner ? (
          <div className="grid gap-5">
            <Surface className="p-5 sm:p-6">
              <h2 className="font-display text-base font-bold text-[#091533]">
                Hand over a convention
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-slate-600">
                This team can edit and publish it at once. Its public label
                changes from “{providedByLabels.conpaws_staff}” to “
                {providedByLabels.organizer}” on the next publish; the live
                revision keeps its label until then. A convention with another
                organization moves here.
              </p>
              {handOverChoices.length ? (
                <form action={attachConvention} className="mt-4 grid gap-4">
                  <input type="hidden" name="orgId" value={organization.id} />
                  <SelectField name="conventionId" label="Convention" required>
                    {handOverChoices.map((convention) => (
                      <option key={convention.id} value={convention.id}>
                        {`${convention.name} (${formatDate(convention.startsOn)})${convention.orgId ? ", with another organization" : ""}`}
                      </option>
                    ))}
                  </SelectField>
                  <Button type="submit">Hand over</Button>
                </form>
              ) : (
                <p className="mt-4 text-sm text-slate-600">
                  Every convention is already with this organization.
                </p>
              )}
            </Surface>
            <Surface className="p-5 sm:p-6">
              <h2 className="font-display text-base font-bold text-[#091533]">
                Rename
              </h2>
              <form action={renameOrganization} className="mt-4 grid gap-4">
                <input type="hidden" name="orgId" value={organization.id} />
                <Field
                  name="name"
                  label="Organization name"
                  defaultValue={organization.name}
                  autoComplete="off"
                  required
                  minLength={2}
                  maxLength={80}
                />
                <Button type="submit" variant="secondary">
                  Save name
                </Button>
              </form>
            </Surface>
          </div>
        ) : null}
      </div>

      <h2 className="mb-4 font-display text-xl font-bold text-[#091533]">
        Team
      </h2>
      <OrgTeam
        org={organization}
        team={team}
        canManage={canManage}
        fresh={fresh}
        actorEmail={actor.email}
        confirmNext={page}
        baseUrl={baseUrl}
        now={now}
      />
    </>
  );
}
