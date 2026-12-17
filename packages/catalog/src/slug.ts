/**
 * The public convention slug. Admin, the API, and the website must use this
 * same pattern. Admin and the API also require 2–96 characters.
 */
export const PUBLIC_CATALOG_SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
