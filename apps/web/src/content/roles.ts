/** Stable URL slugs. Copy is zipped by this order in every locale catalog. */
export const ROLE_SLUGS = [
  "attendees",
  "teams",
  "publishers",
  "staff",
] as const;

export type RoleSlug = (typeof ROLE_SLUGS)[number];

export function isRoleSlug(value: string): value is RoleSlug {
  return (ROLE_SLUGS as readonly string[]).includes(value);
}
