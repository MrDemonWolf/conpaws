export const ORG_ROLES = ["org_owner", "org_editor"] as const;
export type OrgRole = (typeof ORG_ROLES)[number];

export function isOrgRole(value: string): value is OrgRole {
  return ORG_ROLES.some((role) => role === value);
}
