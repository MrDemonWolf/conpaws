const ADMIN_ERROR_MESSAGES: Record<string, string> = {
  slug: "That URL slug is already in use. Choose a different short name.",
  missing:
    "That convention or schedule entry no longer exists. Reload the catalog and try again.",
};

export function messageForKey<T>(
  messages: Readonly<Record<string, T>>,
  key: string | string[] | undefined,
) {
  return typeof key === "string" && Object.hasOwn(messages, key)
    ? messages[key]
    : undefined;
}

export function adminErrorMessage(key: string) {
  return messageForKey(ADMIN_ERROR_MESSAGES, key) ?? null;
}
