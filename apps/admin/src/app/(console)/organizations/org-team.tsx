import { CopyButton } from "../../../components/copy-button";
import {
  Button,
  Field,
  SelectField,
  StatusPill,
  Surface,
} from "../../../components/ui";
import { orgRoleTitles } from "../../../lib/orgs";
import type { OrgTeam as OrgTeamRows } from "../../../lib/queries";
import { requestSignInCode } from "../../sign-in/actions";
import {
  inviteOrgMember,
  removeOrgTeamMember,
  resendOrgInvite,
  revokeOrgInvite,
  updateOrgMemberRole,
} from "./actions";

const dateFormat = new Intl.DateTimeFormat("en-US", {
  dateStyle: "medium",
  timeZone: "UTC",
});

/**
 * One org's team, on /team for org staff and on /organizations/<id>.
 * `canManage` (the platform owner, or an org owner of this org) adds the
 * forms; the actions check it again with requireOrgOwner. Everyone else on
 * the team gets a read-only list.
 *
 * It shows only this org's own rows: no platform roles, no inviter, nothing
 * that says whether an address is on another org or on the platform team.
 */
export function OrgTeam({
  org,
  team,
  canManage,
  fresh,
  actorEmail,
  confirmNext,
  baseUrl,
  now,
}: {
  org: { id: string; name: string };
  team: OrgTeamRows;
  canManage: boolean;
  /** Whether the person entered a code recently enough to change the team. */
  fresh: boolean;
  actorEmail: string;
  /** Where to come back to after confirming with a new code. */
  confirmNext: string;
  baseUrl: string | null;
  now: number;
}) {
  const { members, invites } = team;
  return (
    <div className="grid gap-5">
      {canManage && !fresh ? (
        <Surface className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
          <div>
            <h3 className="font-display text-base font-bold text-[#091533]">
              Confirm it's you to change this team
            </h3>
            <p className="mt-1 text-sm leading-relaxed text-slate-600">
              Inviting, removing and changing org roles need a code from the
              last two hours. We'll email one to {actorEmail}.
            </p>
          </div>
          <form action={requestSignInCode} className="shrink-0">
            <input type="hidden" name="email" value={actorEmail} />
            <input type="hidden" name="next" value={confirmNext} />
            <Button type="submit">Email me a code</Button>
          </form>
        </Surface>
      ) : null}

      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="grid gap-5">
          <Surface>
            <div className="border-b border-slate-100 px-5 py-4 sm:px-7">
              <h3 className="font-display text-base font-bold text-[#091533]">
                Team members
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-slate-500">
                Everyone here can edit and publish {org.name}'s conventions. Org
                owners also invite and remove people.
              </p>
            </div>
            <ul className="divide-y divide-slate-100">
              {members.map((member) => (
                <li
                  key={member.email}
                  className="grid gap-3 px-5 py-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end sm:px-7"
                >
                  <div className="min-w-0 pb-1">
                    <p className="flex flex-wrap items-center gap-2 break-all text-sm font-semibold text-[#091533]">
                      {member.displayName || "Team member"}
                      {canManage ? null : (
                        <StatusPill
                          status={member.orgRole}
                          label={orgRoleTitles[member.orgRole]}
                        />
                      )}
                      {member.status === "disabled" ? (
                        <StatusPill status="disabled" label="Sign-in paused" />
                      ) : null}
                    </p>
                    <p className="break-all text-xs text-slate-500">
                      {member.email}
                    </p>
                    <p className="mt-1 text-xs text-slate-500">
                      Joined (UTC) {dateFormat.format(member.joinedAt)}
                    </p>
                  </div>
                  {canManage ? (
                    <div className="flex flex-wrap items-end gap-2">
                      <form
                        action={updateOrgMemberRole}
                        className="flex flex-wrap items-end gap-2"
                      >
                        <input type="hidden" name="orgId" value={org.id} />
                        <input
                          type="hidden"
                          name="email"
                          value={member.email}
                        />
                        <SelectField
                          name="orgRole"
                          label="Org role"
                          defaultValue={member.orgRole}
                          className="w-full sm:w-[max(9rem,7em)]"
                        >
                          <option value="org_editor">Org editor</option>
                          <option value="org_owner">Org owner</option>
                        </SelectField>
                        <Button type="submit" variant="secondary">
                          Save
                          <span className="sr-only">
                            {" "}
                            org role for {member.email}
                          </span>
                        </Button>
                      </form>
                      <form action={removeOrgTeamMember}>
                        <input type="hidden" name="orgId" value={org.id} />
                        <input
                          type="hidden"
                          name="email"
                          value={member.email}
                        />
                        <Button type="submit" variant="quiet">
                          Remove<span className="sr-only"> {member.email}</span>
                        </Button>
                      </form>
                    </div>
                  ) : null}
                </li>
              ))}
            </ul>
            {members.length === 0 ? (
              <p className="p-6 text-sm text-slate-600">
                Nobody is on this team yet. Invite its lead as org owner.
              </p>
            ) : null}
          </Surface>

          {canManage && invites.length > 0 ? (
            <Surface>
              <div className="border-b border-slate-100 px-5 py-4 sm:px-7">
                <h3 className="font-display text-base font-bold text-[#091533]">
                  Pending invites
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-slate-500">
                  An invite turns into team access the next time that person
                  signs in, including someone who is signed in already. The link
                  only fills in their email; they still need the code we send
                  them.
                </p>
              </div>
              <ul className="divide-y divide-slate-100">
                {invites.map((invite) => {
                  const expired = invite.expiresAt <= now;
                  const link = baseUrl
                    ? `${baseUrl}/sign-in#email=${encodeURIComponent(invite.email)}`
                    : null;
                  return (
                    <li
                      key={invite.email}
                      className="grid gap-3 px-5 py-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center sm:px-7"
                    >
                      <div className="min-w-0">
                        <p className="flex flex-wrap items-center gap-2 break-all text-sm font-semibold text-[#091533]">
                          {invite.email}
                          <StatusPill
                            status={invite.orgRole}
                            label={orgRoleTitles[invite.orgRole]}
                          />
                        </p>
                        <p className="mt-1 text-xs text-slate-500">
                          {expired
                            ? `Expired ${dateFormat.format(invite.expiresAt)} (UTC). Resend to renew it.`
                            : `Expires ${dateFormat.format(invite.expiresAt)} (UTC)`}
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {link && !expired ? (
                          <CopyButton value={link} label="Copy link" />
                        ) : null}
                        <form action={resendOrgInvite}>
                          <input type="hidden" name="orgId" value={org.id} />
                          <input
                            type="hidden"
                            name="email"
                            value={invite.email}
                          />
                          <Button type="submit" variant="secondary">
                            Resend
                            <span className="sr-only">
                              {" "}
                              invite to {invite.email}
                            </span>
                          </Button>
                        </form>
                        <form action={revokeOrgInvite}>
                          <input type="hidden" name="orgId" value={org.id} />
                          <input
                            type="hidden"
                            name="email"
                            value={invite.email}
                          />
                          <Button type="submit" variant="quiet">
                            Withdraw
                            <span className="sr-only">
                              {" "}
                              invite to {invite.email}
                            </span>
                          </Button>
                        </form>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </Surface>
          ) : null}
        </div>

        {canManage ? (
          <Surface className="p-5 sm:p-6">
            <span className="inline-flex rounded-full bg-violet-50 px-2.5 py-1 text-xs font-bold text-violet-800">
              Org owner action
            </span>
            <h3 className="mt-3 font-display text-lg font-bold text-[#091533]">
              Invite someone to {org.name}
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-slate-600">
              We email them a link. They sign in with a code sent to that
              address; no account or password to set up. Invites last seven
              days. They can only reach {org.name}'s conventions.
            </p>
            <form action={inviteOrgMember} className="mt-5 grid gap-4">
              <input type="hidden" name="orgId" value={org.id} />
              <Field
                name="email"
                label="Email address"
                type="email"
                autoComplete="off"
                placeholder="staff@example.org"
                required
              />
              <SelectField
                name="orgRole"
                label="Org role"
                defaultValue="org_editor"
                hint="Both roles can edit and publish conventions. Org owners can also invite and remove people."
              >
                <option value="org_editor">{orgRoleTitles.org_editor}</option>
                <option value="org_owner">{orgRoleTitles.org_owner}</option>
              </SelectField>
              <Button type="submit">Send invite</Button>
            </form>
          </Surface>
        ) : (
          <Surface className="p-5 sm:p-6">
            <h3 className="font-display text-base font-bold text-[#091533]">
              Need someone added or removed?
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-slate-600">
              Org owners invite and remove people on this team. Ask one of them.
            </p>
          </Surface>
        )}
      </div>
    </div>
  );
}
