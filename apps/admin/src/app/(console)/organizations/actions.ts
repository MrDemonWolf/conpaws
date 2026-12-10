"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { orgInviteEmail, sendAdminEmail } from "../../../lib/admin-email";
import { adminEmailAddress } from "../../../lib/admin-email-address";
import { auditStatement } from "../../../lib/audit";
import { requireAdmin, requireOrgOwner } from "../../../lib/auth";
import {
  formString,
  isUniqueConstraintError,
  organizationNameSchema,
  orgMemberInputSchema,
} from "../../../lib/catalog";
import { getAdminBindings, getCatalogDatabase } from "../../../lib/db";
import {
  changeOrgRole,
  findOrgMemberRole,
  isOrgRole,
  ORG_INVITE_LIMITS,
  type OrgRole,
  orgInviteEmailsBelowCap,
  orgRoleLabels,
  removeOrgMember,
} from "../../../lib/orgs";
import { adminPublicUrl } from "../../../lib/public-url";
import { SIGN_IN_POLICY } from "../../../lib/sign-in";

/*
 * Two kinds of change live here.
 *
 * Platform org management (create or rename an org, hand a con to an org or
 * take it back) is requireAdmin("owner"). Platform editors and org staff are
 * refused. Anything that grants or removes access also needs a fresh code.
 *
 * Org team changes (invite, resend, withdraw, change org role, remove) are
 * requireOrgOwner(orgId): the platform owner for any org, or an org_owner for
 * their own org only. They only ever touch org roles in that one org, and
 * every statement is bound to the org id the gate returned.
 */

const ORGANIZATIONS = "/organizations";
const DAY = 24 * 60 * 60_000;

function orgPage(orgId: string) {
  return `${ORGANIZATIONS}/${encodeURIComponent(orgId)}` as const;
}

export async function createOrganization(formData: FormData) {
  const actor = await requireAdmin("owner");
  const parsed = organizationNameSchema.safeParse(formString(formData, "name"));
  if (!parsed.success) redirect(`${ORGANIZATIONS}?error=invalid`);
  const name = parsed.data;

  const database = await getCatalogDatabase();
  const id = crypto.randomUUID();
  try {
    await database.batch([
      database
        .prepare(
          "INSERT INTO organizations (id, name, created_at, created_by) VALUES (?1, ?2, ?3, ?4)",
        )
        .bind(id, name, Date.now(), actor.email),
      auditStatement(database, {
        actor: actor.email,
        action: "org.created",
        resourceType: "organization",
        resourceId: id,
        summary: `Created the organization ${name}`,
      }),
    ]);
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      redirect(`${ORGANIZATIONS}?error=org-name`);
    }
    throw error;
  }
  revalidatePath(ORGANIZATIONS);
  redirect(`${orgPage(id)}?saved=created`);
}

export async function renameOrganization(formData: FormData) {
  const actor = await requireAdmin("owner");
  const orgId = formString(formData, "orgId");
  const parsed = organizationNameSchema.safeParse(formString(formData, "name"));
  if (!orgId || !parsed.success) redirect(`${ORGANIZATIONS}?error=invalid`);
  const name = parsed.data;

  const database = await getCatalogDatabase();
  let renamed: Awaited<ReturnType<D1Database["batch"]>>;
  try {
    renamed = await database.batch([
      database
        .prepare("UPDATE organizations SET name = ?2 WHERE id = ?1")
        .bind(orgId, name),
      database
        .prepare(
          `INSERT INTO audit_log (id, actor_email, action, resource_type, resource_id, summary)
           SELECT ?1, ?2, 'org.renamed', 'organization', ?3, ?4 WHERE changes() = 1`,
        )
        .bind(
          crypto.randomUUID(),
          actor.email,
          orgId,
          `Renamed the organization to ${name}`,
        ),
    ]);
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      redirect(`${ORGANIZATIONS}?error=org-name`);
    }
    throw error;
  }
  if (renamed[0]?.meta.changes !== 1)
    redirect(`${ORGANIZATIONS}?error=missing`);
  revalidatePath(ORGANIZATIONS);
  redirect(`${orgPage(orgId)}?saved=renamed`);
}

/**
 * Hands a con to an org: its members may now edit and publish it, and it is
 * listed as the con's own (`organizer`). Moving a con from one org to
 * another works the same way. The published revision keeps its label until
 * the next publish. updated_at moves on, so a form opened before the hand-over
 * cannot save over it.
 */
export async function attachConvention(formData: FormData) {
  const actor = await requireAdmin("owner", { confirmAt: ORGANIZATIONS });
  const conventionId = formString(formData, "conventionId");
  const orgId = formString(formData, "orgId");
  if (!conventionId || !orgId) redirect(`${ORGANIZATIONS}?error=invalid`);

  const database = await getCatalogDatabase();
  const [attached] = await database.batch([
    database
      .prepare(
        `UPDATE conventions
         SET org_id = ?2, listing_source = 'organizer', updated_by = ?3,
             updated_at = MAX(updated_at + 1, ?4)
         WHERE id = ?1 AND org_id IS NOT ?2
           AND EXISTS (SELECT 1 FROM organizations WHERE id = ?2)`,
      )
      .bind(conventionId, orgId, actor.email, Date.now()),
    database
      .prepare(
        `INSERT INTO audit_log (id, actor_email, action, resource_type, resource_id, summary)
         SELECT ?1, ?2, 'convention.org-attached', 'convention', c.id,
           'Handed ' || c.name || ' to ' || o.name ||
           '. The public label changes with the next publish.'
         FROM conventions c JOIN organizations o ON o.id = c.org_id
         WHERE changes() = 1 AND c.id = ?3`,
      )
      .bind(crypto.randomUUID(), actor.email, conventionId),
  ]);
  if (attached?.meta.changes !== 1) redirect(`${ORGANIZATIONS}?error=attach`);
  revalidateConvention(conventionId);
  redirect(`${orgPage(orgId)}?saved=attached`);
}

/**
 * Takes a con back from its org: only platform staff may edit it again, and
 * it is listed as provided by ConPaws staff from the next publish.
 */
export async function detachConvention(formData: FormData) {
  const actor = await requireAdmin("owner", { confirmAt: ORGANIZATIONS });
  const conventionId = formString(formData, "conventionId");
  if (!conventionId) redirect(`${ORGANIZATIONS}?error=invalid`);

  const database = await getCatalogDatabase();
  const results = await database.batch([
    // Written first, while the org is still known; the update below has the
    // same condition, so both happen or neither does.
    database
      .prepare(
        `INSERT INTO audit_log (id, actor_email, action, resource_type, resource_id, summary)
         SELECT ?1, ?2, 'convention.org-detached', 'convention', c.id,
           'Took ' || c.name || ' back from ' || o.name ||
           '. The public label changes with the next publish.'
         FROM conventions c JOIN organizations o ON o.id = c.org_id
         WHERE c.id = ?3`,
      )
      .bind(crypto.randomUUID(), actor.email, conventionId),
    database
      .prepare(
        `UPDATE conventions
         SET org_id = NULL, listing_source = 'conpaws_staff', updated_by = ?2,
             updated_at = MAX(updated_at + 1, ?3)
         WHERE id = ?1 AND org_id IS NOT NULL`,
      )
      .bind(conventionId, actor.email, Date.now()),
  ]);
  if (results[1]?.meta.changes !== 1) redirect(`${ORGANIZATIONS}?error=detach`);
  revalidateConvention(conventionId);
  redirect(`${ORGANIZATIONS}?saved=detached`);
}

function revalidateConvention(conventionId: string) {
  revalidatePath(ORGANIZATIONS);
  revalidatePath("/overview");
  revalidatePath("/conventions");
  revalidatePath(`/conventions/${conventionId}`);
}

/**
 * Emails an org invite. Returns whether Email Service accepted it. It names
 * the org (set by the platform owner), never the inviter: an org owner's
 * display name is theirs to choose and must not become ConPaws' words.
 */
async function sendOrgInvite(
  database: D1Database,
  input: {
    orgId: string;
    email: string;
    orgRole: OrgRole;
    expiresAt: number;
  },
) {
  const org = await database
    .prepare("SELECT name FROM organizations WHERE id = ?1")
    .bind(input.orgId)
    .first<{ name: string }>();
  const env = await getAdminBindings();
  const base = await adminPublicUrl();
  return sendAdminEmail(
    env,
    orgInviteEmail({
      to: input.email,
      orgName: org?.name ?? "a convention team",
      orgRole: input.orgRole,
      expiresAt: input.expiresAt,
      // After `#`, so opening the link never sends the address to the Worker.
      signInUrl: base
        ? `${base}/sign-in#email=${encodeURIComponent(input.email)}`
        : null,
    }),
  );
}

/**
 * ORG_INVITE_LIMITS for one invite or resend write, as its last four bind
 * values (`values`) and the SQL that reads them (`first` is the number of
 * the first of those parameters; ?1 must be the org id and ?2 the address).
 * The platform owner binds `limited` 0 and keeps no new limits.
 *
 * The cooldown reads org_invite_sends, not the invite row, so withdrawing an
 * invite and inviting again does not restart it.
 */
function inviteLimits(
  actor: { via: "platform" | "org" },
  now: number,
  first: number,
) {
  const limited = `?${first}`;
  const cooldown = `?${first + 1}`;
  const since = `?${first + 2}`;
  const max = `?${first + 3}`;
  return {
    values: [
      actor.via === "org" ? 1 : 0,
      now - ORG_INVITE_LIMITS.resendCooldownMs,
      now - DAY,
      ORG_INVITE_LIMITS.maxEmailsPerOrgDay,
    ] as const,
    withinDailyCap: `(${limited} = 0 OR ${orgInviteEmailsBelowCap("?1", since, max)})`,
    pastCooldown: `(${limited} = 0 OR NOT EXISTS (
      SELECT 1 FROM org_invite_sends s
      WHERE s.org_id = ?1 AND s.email = ?2 AND s.sent_at > ${cooldown}
    ))`,
  };
}

/**
 * Records this send for the cooldown. It must follow the audit INSERT, which
 * wrote a row (changes() = 1) only when the invite or resend was saved.
 */
function recordInviteSend(
  database: D1Database,
  input: { orgId: string; email: string; now: number },
) {
  return database
    .prepare(
      `INSERT INTO org_invite_sends (org_id, email, sent_at)
       SELECT ?1, ?2, ?3 WHERE changes() = 1
       ON CONFLICT(org_id, email) DO UPDATE SET sent_at = excluded.sent_at`,
    )
    .bind(input.orgId, input.email, input.now);
}

/**
 * Why an invite or resend wrote nothing, read after the write refused, for
 * the page only: the address is already on the team (invite) or has no
 * invite (resend), the org used up its daily emails, or this invite was
 * emailed too recently.
 */
async function inviteRefusal(
  database: D1Database,
  input: {
    orgId: string;
    email: string;
    now: number;
    limited: boolean;
    resend: boolean;
  },
) {
  const row = await database
    .prepare(
      `SELECT
         EXISTS (SELECT 1 FROM org_members WHERE org_id = ?1 AND member_email = ?2) AS member,
         EXISTS (SELECT 1 FROM org_invites WHERE org_id = ?1 AND email = ?2) AS invited,
         NOT ${orgInviteEmailsBelowCap("?1", "?3", "?4")} AS capped`,
    )
    .bind(
      input.orgId,
      input.email,
      input.now - DAY,
      ORG_INVITE_LIMITS.maxEmailsPerOrgDay,
    )
    .first<{ member: number; invited: number; capped: number }>();
  if (!input.resend && row?.member) return "member";
  if (input.resend && !row?.invited) return "invite-missing";
  return input.limited && row?.capped ? "invite-limit" : "invite-cooldown";
}

/**
 * Invites someone to one org with an org role. They join the first time they
 * sign in with a code. Inviting again renews the invite and updates its
 * role. Someone already in the org is managed in the list instead. The
 * address is stored lowercase, as the gates compare it.
 *
 * Every address gets the same answer, platform staff included: their invite
 * is saved and emailed like anyone's, and simply never converts (see
 * admitMember). An org owner is held to ORG_INVITE_LIMITS.
 */
export async function inviteOrgMember(formData: FormData) {
  const requestedOrg = formString(formData, "orgId");
  const actor = await requireOrgOwner(requestedOrg, {
    confirmAt: orgPage(requestedOrg),
  });
  const page = orgPage(actor.orgId);
  const parsed = orgMemberInputSchema.safeParse({
    email: formString(formData, "email"),
    orgRole: formString(formData, "orgRole"),
  });
  if (!parsed.success) redirect(`${page}?error=invalid`);
  const { email, orgRole } = parsed.data;

  const database = await getCatalogDatabase();
  const now = Date.now();
  const expiresAt = now + SIGN_IN_POLICY.inviteLifetimeMs;
  const limits = inviteLimits(actor, now, 7);
  const [saved] = await database.batch([
    database
      .prepare(
        `INSERT INTO org_invites (org_id, email, org_role, invited_by, created_at, expires_at)
         SELECT ?1, ?2, ?3, ?4, ?5, ?6
         WHERE NOT EXISTS (
           SELECT 1 FROM org_members WHERE org_id = ?1 AND member_email = ?2
         )
           AND ${limits.withinDailyCap} AND ${limits.pastCooldown}
         ON CONFLICT(org_id, email) DO UPDATE SET
           org_role = excluded.org_role,
           invited_by = excluded.invited_by,
           created_at = excluded.created_at,
           expires_at = excluded.expires_at`,
      )
      .bind(
        actor.orgId,
        email,
        orgRole,
        actor.email,
        now,
        expiresAt,
        ...limits.values,
      ),
    database
      .prepare(
        `INSERT INTO audit_log (id, actor_email, action, resource_type, resource_id, summary)
         SELECT ?1, ?2, 'org.invited', 'organization', ?3, ?4 WHERE changes() = 1`,
      )
      .bind(
        crypto.randomUUID(),
        actor.email,
        actor.orgId,
        `Invited ${email} as ${orgRoleLabels[orgRole]}`,
      ),
    recordInviteSend(database, { orgId: actor.orgId, email, now }),
  ]);
  if (saved?.meta.changes !== 1) {
    const reason = await inviteRefusal(database, {
      orgId: actor.orgId,
      email,
      now,
      limited: actor.via === "org",
      resend: false,
    });
    redirect(`${page}?error=${reason}`);
  }

  const sent = await sendOrgInvite(database, {
    orgId: actor.orgId,
    email,
    orgRole,
    expiresAt,
  });
  revalidatePath(page);
  redirect(sent ? `${page}?saved=invite` : `${page}?saved=invite-unsent`);
}

/**
 * Renews an org invite for another seven days and emails it again. An org
 * owner is held to ORG_INVITE_LIMITS.
 */
export async function resendOrgInvite(formData: FormData) {
  const requestedOrg = formString(formData, "orgId");
  const actor = await requireOrgOwner(requestedOrg, {
    confirmAt: orgPage(requestedOrg),
  });
  const page = orgPage(actor.orgId);
  const parsed = adminEmailAddress.safeParse(formString(formData, "email"));
  if (!parsed.success) redirect(`${page}?error=invalid`);
  const email = parsed.data;

  const database = await getCatalogDatabase();
  const now = Date.now();
  const expiresAt = now + SIGN_IN_POLICY.inviteLifetimeMs;
  const limits = inviteLimits(actor, now, 6);
  const [renewed] = await database.batch<{ orgRole: OrgRole }>([
    database
      .prepare(
        `UPDATE org_invites
         SET invited_by = ?3, created_at = ?4, expires_at = ?5
         WHERE org_id = ?1 AND email = ?2
           AND ${limits.pastCooldown} AND ${limits.withinDailyCap}
         RETURNING org_role AS orgRole`,
      )
      .bind(actor.orgId, email, actor.email, now, expiresAt, ...limits.values),
    database
      .prepare(
        `INSERT INTO audit_log (id, actor_email, action, resource_type, resource_id, summary)
         SELECT ?1, ?2, 'org.invite-resent', 'organization', ?3, ?4 WHERE changes() = 1`,
      )
      .bind(
        crypto.randomUUID(),
        actor.email,
        actor.orgId,
        `Sent ${email} a new invite`,
      ),
    recordInviteSend(database, { orgId: actor.orgId, email, now }),
  ]);
  const invite = renewed?.results[0];
  if (!invite) {
    const reason = await inviteRefusal(database, {
      orgId: actor.orgId,
      email,
      now,
      limited: actor.via === "org",
      resend: true,
    });
    redirect(`${page}?error=${reason}`);
  }

  const sent = await sendOrgInvite(database, {
    orgId: actor.orgId,
    email,
    orgRole: invite.orgRole,
    expiresAt,
  });
  revalidatePath(page);
  redirect(sent ? `${page}?saved=invite` : `${page}?saved=invite-unsent`);
}

/**
 * Withdraws an org invite. A code already sent stops working too, unless
 * the address can still sign in some other way (a membership or another
 * live invite), so withdrawing here never locks someone out elsewhere.
 */
export async function revokeOrgInvite(formData: FormData) {
  const requestedOrg = formString(formData, "orgId");
  const actor = await requireOrgOwner(requestedOrg, {
    confirmAt: orgPage(requestedOrg),
  });
  const page = orgPage(actor.orgId);
  const email = formString(formData, "email").toLowerCase();
  if (!email) redirect(`${page}?error=invalid`);

  const database = await getCatalogDatabase();
  const now = Date.now();
  await database.batch([
    database
      .prepare("DELETE FROM org_invites WHERE org_id = ?1 AND email = ?2")
      .bind(actor.orgId, email),
    database
      .prepare(
        `INSERT INTO audit_log (id, actor_email, action, resource_type, resource_id, summary)
         SELECT ?1, ?2, 'org.invite-revoked', 'organization', ?3, ?4 WHERE changes() = 1`,
      )
      .bind(
        crypto.randomUUID(),
        actor.email,
        actor.orgId,
        `Withdrew the invite for ${email}`,
      ),
    database
      .prepare(
        `UPDATE admin_sign_in_codes SET consumed_at = ?2
         WHERE email = ?1 AND consumed_at IS NULL
           AND NOT EXISTS (SELECT 1 FROM admin_members WHERE email = ?1)
           AND NOT EXISTS (
             SELECT 1 FROM admin_invites WHERE email = ?1 AND expires_at > ?2
           )
           AND NOT EXISTS (
             SELECT 1 FROM org_invites WHERE email = ?1 AND expires_at > ?2
           )`,
      )
      .bind(email, now),
  ]);
  revalidatePath(page);
  redirect(`${page}?saved=revoked`);
}

/** Why a team change did nothing: the last org owner, or nobody to change. */
async function teamChangeError(
  database: D1Database,
  input: { orgId: string; email: string },
) {
  return (await findOrgMemberRole(database, input)) === "org_owner"
    ? "last-owner"
    : "missing";
}

/** Changes one org member's org role. The last org owner keeps it. */
export async function updateOrgMemberRole(formData: FormData) {
  const requestedOrg = formString(formData, "orgId");
  const actor = await requireOrgOwner(requestedOrg, {
    confirmAt: orgPage(requestedOrg),
  });
  const page = orgPage(actor.orgId);
  const email = formString(formData, "email").toLowerCase();
  const orgRole = formString(formData, "orgRole");
  if (!email || !isOrgRole(orgRole)) redirect(`${page}?error=invalid`);

  const database = await getCatalogDatabase();
  const target = { orgId: actor.orgId, email };
  const changed = await changeOrgRole(database, {
    ...target,
    orgRole,
    actorEmail: actor.email,
  });
  if (!changed) {
    redirect(`${page}?error=${await teamChangeError(database, target)}`);
  }
  revalidatePath(page);
  redirect(`${page}?saved=role`);
}

/**
 * Removes someone from this org only. Their platform role is untouched,
 * except that outside staff left in no org lose their console sign-in
 * (see removeOrgMember). The last org owner cannot be removed.
 */
export async function removeOrgTeamMember(formData: FormData) {
  const requestedOrg = formString(formData, "orgId");
  const actor = await requireOrgOwner(requestedOrg, {
    confirmAt: orgPage(requestedOrg),
  });
  const page = orgPage(actor.orgId);
  const email = formString(formData, "email").toLowerCase();
  if (!email) redirect(`${page}?error=invalid`);

  const database = await getCatalogDatabase();
  const target = { orgId: actor.orgId, email };
  const removed = await removeOrgMember(database, {
    ...target,
    actorEmail: actor.email,
    now: Date.now(),
  });
  if (!removed) {
    redirect(`${page}?error=${await teamChangeError(database, target)}`);
  }
  revalidatePath(page);
  // Someone who removed themselves may no longer open this page. The
  // overview shows their remaining teams, or sends them to sign in.
  redirect(email === actor.email ? "/overview" : `${page}?saved=removed`);
}
