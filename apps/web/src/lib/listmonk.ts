export type ListmonkConfig = {
  baseUrl: string;
  apiUser: string;
  apiToken: string;
  listId: number;
};

type ListmonkEnv = {
  LISTMONK_BASE_URL?: string;
  LISTMONK_API_USER?: string;
  LISTMONK_API_TOKEN?: string;
  LISTMONK_LIST_ID?: string;
  LISTMONK_ALLOW_INSECURE_LOCALHOST?: string;
};

/** Outbound calls are capped so a stalled ESP cannot hold a Worker open. */
const TIMEOUT_MS = 10_000;
const STATUS_PAGE_SIZE = 100;

/**
 * Reads the listmonk configuration, or returns null if any part is missing.
 *
 * Null is the signal that the waitlist is not open yet — callers fail closed
 * on it rather than pretending a signup was accepted.
 */
export function readListmonkConfig(env: ListmonkEnv): ListmonkConfig | null {
  const apiUser = env.LISTMONK_API_USER;
  const apiToken = env.LISTMONK_API_TOKEN;
  const listId = Number(env.LISTMONK_LIST_ID);

  if (!env.LISTMONK_BASE_URL || !apiUser || !apiToken) return null;
  if (!Number.isSafeInteger(listId) || listId <= 0) return null;

  let url: URL;
  try {
    url = new URL(env.LISTMONK_BASE_URL);
  } catch {
    return null;
  }

  if (
    url.username ||
    url.password ||
    url.pathname !== "/" ||
    url.search ||
    url.hash
  ) {
    return null;
  }

  const production = url.origin === "https://lists.mrdemonwolf.com";
  // The Worker token goes only to the fixed ESP origin; localhost is an explicit local-test exception.
  const local =
    env.LISTMONK_ALLOW_INSECURE_LOCALHOST === "true" &&
    (url.protocol === "http:" || url.protocol === "https:") &&
    ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (!production && !local) return null;

  return { baseUrl: url.origin, apiUser, apiToken, listId };
}

export type ListmonkResult =
  | { ok: true; existing?: boolean }
  | { ok: false; status: number; detail: string };

/**
 * Stored on `sync_error` when listmonk created nothing on our list. A later
 * 409 only means the address exists somewhere, so this marker must stay in
 * the error text or the retry will mark the row sent.
 */
export const LIST_NOT_ATTACHED_MARKER = "was not attached";

function headers(config: ListmonkConfig): HeadersInit {
  return {
    // listmonk accepts BasicAuth or this token form; the token form keeps the
    // credential out of a URL-encoded userinfo component.
    authorization: `token ${config.apiUser}:${config.apiToken}`,
    "content-type": "application/json",
    accept: "application/json",
  };
}

/** Reads one list-scoped subscription status at a time; never uses SQL lookup. */
export async function fetchListSubscribers(
  config: ListmonkConfig,
  status: "confirmed" | "unsubscribed",
): Promise<string[]> {
  const emails: string[] = [];
  for (let page = 1; ; page += 1) {
    const url = new URL(`${config.baseUrl}/api/subscribers`);
    url.searchParams.set("list_id", String(config.listId));
    url.searchParams.set("subscription_status", status);
    url.searchParams.set("page", String(page));
    url.searchParams.set("per_page", String(STATUS_PAGE_SIZE));
    const response = await fetch(url, {
      headers: headers(config),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok)
      throw new Error(`listmonk status query failed: ${response.status}`);
    const body = (await response.json()) as {
      data?: { results?: Array<{ email?: unknown }> };
    };
    const results = body.data?.results;
    if (!Array.isArray(results))
      throw new Error("listmonk status query returned invalid results");
    for (const item of results) {
      if (typeof item.email === "string")
        emails.push(item.email.trim().toLowerCase());
    }
    if (results.length < STATUS_PAGE_SIZE) return emails;
  }
}

async function readDetail(response: Response): Promise<string> {
  // Body is read for the stored sync_error so a stuck row can be diagnosed
  // without going to the logs. It is capped because it lands in a D1 column.
  return (await response.text().catch(() => "")).slice(0, 500);
}

/**
 * How many people have confirmed their double opt-in.
 *
 * listmonk owns confirmation. D1 mirrors subscriber status during hourly
 * reconciliation, so the badge reads the listmonk count directly.
 *
 * Reads `subscriber_statuses.confirmed` rather than `subscriber_count`: the
 * latter is a cached total that includes unconfirmed and recently deleted
 * subscribers, and was observed reporting 12 for a list holding 6 people.
 *
 * Returns null on any failure. Callers must treat that as "unknown" and show
 * something honest, never zero — a confirmed count of 0 and a broken API call
 * are very different claims to put on a page.
 */
export async function fetchConfirmedCount(
  config: ListmonkConfig,
): Promise<number | null> {
  try {
    const response = await fetch(
      `${config.baseUrl}/api/lists/${config.listId}`,
      { headers: headers(config), signal: AbortSignal.timeout(TIMEOUT_MS) },
    );

    if (!response.ok) return null;

    const body = (await response.json().catch(() => null)) as {
      data?: { subscriber_statuses?: { confirmed?: number } };
    } | null;

    const count = body?.data?.subscriber_statuses?.confirmed;
    return typeof count === "number" && count >= 0 ? count : null;
  } catch {
    return null;
  }
}

/**
 * Adds the address to the waitlist list and gets listmonk to send its
 * double-opt-in confirmation email.
 *
 * Creating the subscriber is enough on its own: with `preconfirm_subscriptions`
 * false, listmonk's own InsertSubscriber sends the opt-in confirmation for any
 * double opt-in list the subscriber was added to. There is no second call to
 * make on the happy path, and adding one would send a duplicate email.
 *
 * listmonk owns the token, its expiry, and the confirmation click — this is the
 * whole reason the local schema has no `confirm_token` column. A successful
 * create is accepted only when its response shows the configured list was
 * attached. That proves listmonk accepted the subscription that sends the
 * email, not that the person confirmed it.
 *
 * Requires listmonk's "send opt-in confirmation" setting to be on, and the
 * target list to be double opt-in. Both are true for list 3.
 */
export async function sendDoubleOptIn(
  config: ListmonkConfig,
  contact: { email: string; name: string },
): Promise<ListmonkResult> {
  let response: Response;

  try {
    response = await fetch(`${config.baseUrl}/api/subscribers`, {
      method: "POST",
      headers: headers(config),
      signal: AbortSignal.timeout(TIMEOUT_MS),
      body: JSON.stringify({
        email: contact.email,
        // Blank is fine: listmonk derives a display name from the address.
        name: contact.name,
        status: "enabled",
        lists: [config.listId],
        preconfirm_subscriptions: false,
      }),
    });
  } catch (error) {
    return {
      ok: false,
      status: 0,
      detail: error instanceof Error ? error.message : "network error",
    };
  }

  if (response.ok) {
    const body = (await response.json().catch(() => null)) as {
      data?: { lists?: unknown };
    } | null;
    const lists = body?.data?.lists;

    if (
      Array.isArray(lists) &&
      lists.some(
        (list) =>
          list === config.listId ||
          (typeof list === "object" &&
            list !== null &&
            "id" in list &&
            list.id === config.listId),
      )
    ) {
      return { ok: true };
    }

    return {
      ok: false,
      status: response.status,
      detail: `configured list ${config.listId} ${LIST_NOT_ATTACHED_MARKER}`,
    };
  }

  // 409 means the address already exists in listmonk, on any list. It does
  // not add list 3 and it does not send opt-in. Callers may treat a first 409
  // as already handled (the imported WordPress subscribers). A 409 that
  // follows "list was not attached" must not: that earlier 200 created the
  // subscriber with no list, and this retry would otherwise stamp synced_at
  // and stop trying.
  //
  // Looking the subscriber up to tell those cases apart needs listmonk's
  // `query=` SQL parameter, and that needs `subscribers:sql_query`: arbitrary
  // read SQL. This token lives in a Worker at the edge.
  if (response.status === 409) return { ok: true, existing: true };

  return {
    ok: false,
    status: response.status,
    detail: await readDetail(response),
  };
}
