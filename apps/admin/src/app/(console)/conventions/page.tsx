import { cardClassName } from "@conpaws/ui/components/card";
import { Input } from "@conpaws/ui/components/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@conpaws/ui/components/table";
import { cn } from "@conpaws/ui/lib/utils";
import {
  ArrowDownNarrowWide,
  ArrowUpWideNarrow,
  MapPin,
  Search,
  SlidersHorizontal,
} from "lucide-react";
import { Icon } from "../../../components/icons";
import {
  Banner,
  Button,
  EmptyState,
  formatDate,
  StatusPill,
  Surface,
} from "../../../components/ui";
import type { Convention } from "../../../db/schema";
import { adminErrorMessage } from "../../../lib/admin-error-message";
import { requireConsoleAccess } from "../../../lib/auth";
import { getConventionCounts, getConventions } from "../../../lib/queries";

export const metadata = { title: "Conventions" };

const statuses = ["all", "draft", "published", "archived"] as const;

export default async function ConventionsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const actor = await requireConsoleAccess();
  // Only platform staff create cons; org staff work on the cons handed to them.
  const canCreate = actor.scope.kind === "platform";
  const params = await searchParams;
  const query = typeof params.q === "string" ? params.q : "";
  const status = statuses.find((value) => value === params.status) ?? "all";
  const newestFirst = params.order === "desc";
  const [items, counts] = await Promise.all([
    getConventions(actor.scope, { query, status, newestFirst }),
    getConventionCounts(actor.scope, query),
  ]);
  const filtered = Boolean(query) || status !== "all";
  const sort = new URLSearchParams({ q: query, status });
  if (!newestFirst) sort.set("order", "desc");
  const SortIcon = newestFirst ? ArrowUpWideNarrow : ArrowDownNarrowWide;
  return (
    <>
      {typeof params.error === "string" && adminErrorMessage(params.error) ? (
        <Banner tone="error">{adminErrorMessage(params.error)}</Banner>
      ) : null}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-bold leading-tight tracking-[-0.04em] @min-[10em]/page:text-[1.375rem] @min-[20em]/page:text-[1.75rem] @min-[38em]/page:text-[2.125rem]">
          Conventions
        </h1>
        {canCreate ? (
          <Button href="/conventions/new">
            <Icon name="plus" className="size-4.5" />
            <span>
              Add
              <span className="sr-only @min-[38em]/page:not-sr-only">
                {" "}
                convention
              </span>
            </span>
          </Button>
        ) : null}
      </div>
      <search>
        <form
          action="/conventions"
          method="get"
          className="flex flex-col gap-3 @min-[50em]/page:flex-row @min-[50em]/page:items-center @min-[50em]/page:gap-5"
        >
          {newestFirst ? (
            <input type="hidden" name="order" value="desc" />
          ) : null}
          <div className="flex min-h-12 min-w-0 flex-1 items-center rounded-xl border border-input bg-card pl-3.5 shadow-xs">
            <Search
              aria-hidden="true"
              className="size-4.5 shrink-0 text-muted-foreground"
            />
            <div className="@container relative min-w-0 flex-1">
              <Input
                type="search"
                id="convention-search"
                name="q"
                enterKeyHint="search"
                defaultValue={query}
                placeholder=" "
                className="peer border-none bg-transparent px-2.5 shadow-none"
              />
              <label
                htmlFor="convention-search"
                className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-muted-foreground opacity-0 peer-[:placeholder-shown:not(:focus)]:opacity-100"
              >
                Search<span className="sr-only"> conventions</span>
                <span className="sr-only @min-[14.5em]:not-sr-only">
                  {" "}
                  by name, city or code
                </span>
              </label>
            </div>
            <button
              type="submit"
              name="status"
              value={status}
              aria-label="Filter conventions"
              title="Apply search and status"
              className="relative grid min-h-11 w-12 shrink-0 place-items-center rounded-lg hover:bg-accent before:absolute before:left-0 before:h-6 before:border-l"
            >
              <SlidersHorizontal aria-hidden="true" className="size-4.5" />
            </button>
          </div>
          <fieldset
            aria-label="Convention status"
            className="flex min-w-0 flex-wrap gap-1.5"
          >
            {statuses.map((value) => (
              <button
                key={value}
                type="submit"
                name="status"
                value={value}
                aria-pressed={status === value}
                className="group flex min-h-11 min-w-11 flex-[1_1_44%] flex-wrap items-center justify-center gap-x-1.5 rounded-full border border-input bg-card px-2.5 py-2 text-[0.8125rem] font-semibold leading-tight text-slate-700 capitalize hover:bg-accent aria-pressed:border-foreground aria-pressed:bg-foreground aria-pressed:text-card @max-[13em]/page:basis-full @min-[20em]/page:flex-auto @min-[50em]/page:px-4"
              >
                {value}{" "}
                <span className="text-muted-foreground tabular-nums group-aria-pressed:text-sky-200">
                  {counts[value]}
                </span>
              </button>
            ))}
          </fieldset>
        </form>
      </search>
      <div className="mt-3 mb-2 flex flex-wrap items-center justify-between gap-x-3 text-sm font-semibold">
        <span>
          {items.length} {items.length === 1 ? "convention" : "conventions"}
        </span>
        {filtered && items.length > 0 ? (
          <a
            className="inline-flex min-h-11 items-center text-ring underline underline-offset-4"
            href="/conventions"
          >
            Clear filters
          </a>
        ) : null}
        <a
          href={`/conventions?${sort}`}
          className="inline-flex min-h-11 items-center gap-1.5 rounded-lg text-slate-600 hover:text-ring hover:underline"
          title={newestFirst ? "Show earliest first" : "Show latest first"}
        >
          <SortIcon aria-hidden="true" className="size-4" />
          Start date
          <span className="sr-only">
            {newestFirst
              ? "Latest first. Show earliest first"
              : "Earliest first. Show latest first"}
          </span>
        </a>
      </div>
      {items.length === 0 ? (
        <Surface>
          <EmptyState
            title={
              filtered
                ? "No matching conventions"
                : canCreate
                  ? "Your catalog is empty"
                  : "No conventions yet"
            }
            description={
              filtered
                ? "Try another search or status, or clear the filters."
                : canCreate
                  ? "Create the first convention entry, then add its sessions and publish a reviewed revision."
                  : "ConPaws staff add your convention to your organization. It appears here as soon as they do."
            }
            action={
              filtered ? (
                <Button href="/conventions">Clear filters</Button>
              ) : canCreate ? (
                <Button href="/conventions/new">
                  <Icon name="plus" className="size-4" />
                  Create convention
                </Button>
              ) : undefined
            }
          />
        </Surface>
      ) : (
        <>
          <Surface className="hidden @min-[48em]/page:block">
            <Table>
              <TableHeader>
                <tr>
                  <TableHead scope="col" className="uppercase tracking-[0.1em]">
                    Convention
                  </TableHead>
                  <TableHead scope="col" className="uppercase tracking-[0.1em]">
                    Dates
                  </TableHead>
                  <TableHead scope="col" className="uppercase tracking-[0.1em]">
                    Location
                  </TableHead>
                  <TableHead scope="col" className="uppercase tracking-[0.1em]">
                    Status
                  </TableHead>
                  <TableHead scope="col" className="uppercase tracking-[0.1em]">
                    Published revision
                  </TableHead>
                  <TableHead scope="col" className="w-12 px-4">
                    <span className="sr-only">Open</span>
                  </TableHead>
                </tr>
              </TableHeader>
              <TableBody>
                {items.map((item) => (
                  <TableRow
                    key={item.id}
                    className="group hover:bg-slate-50/70"
                  >
                    <TableCell>
                      <a
                        href={`/conventions/${item.id}`}
                        className="font-semibold text-[#091533] group-hover:text-sky-800"
                      >
                        {item.name}
                      </a>
                      <p className="mt-1 text-xs text-slate-500">
                        {item.acronym || item.slug}
                      </p>
                    </TableCell>
                    <TableCell className="text-sm text-slate-700">
                      {formatDate(item.startsOn)}
                      <span className="mx-1.5 text-slate-400">—</span>
                      {formatDate(item.endsOn)}
                    </TableCell>
                    <TableCell className="text-sm text-slate-700">
                      {[item.city, item.region, item.country]
                        .filter(Boolean)
                        .join(", ")}
                    </TableCell>
                    <TableCell>
                      <StatusPill status={item.status} />
                    </TableCell>
                    <TableCell className="font-mono text-sm tabular-nums text-slate-700">
                      {item.publishedRevision
                        ? `v${item.publishedRevision}`
                        : "—"}
                    </TableCell>
                    <TableCell className="px-4">
                      <a
                        href={`/conventions/${item.id}`}
                        aria-label={`Open ${item.name}`}
                        className="grid size-11 place-items-center rounded-md text-slate-500 hover:bg-white hover:text-sky-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-700"
                      >
                        <Icon name="chevron" className="size-4" />
                      </a>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Surface>
          <ul className="grid gap-3.5 @min-[48em]/page:hidden">
            {items.map((item) => (
              <li key={item.id}>
                <a
                  href={`/conventions/${item.id}`}
                  className={cn(
                    cardClassName,
                    "convention-card block px-4 pt-5 pb-3 shadow-xs transition-colors hover:border-input",
                  )}
                >
                  <div className="flex flex-wrap items-start gap-3.5">
                    <ConventionDates
                      startsOn={item.startsOn}
                      endsOn={item.endsOn}
                    />
                    <div className="min-w-0 flex-[1_1_9em]">
                      <div className="flex items-start justify-between gap-2">
                        <span className="font-bold leading-snug tracking-tight text-pretty">
                          {item.name}
                        </span>
                        <Icon
                          name="chevron"
                          className="mt-1 size-4.5 shrink-0 text-muted-foreground"
                        />
                      </div>
                      <p className="mt-1 text-[0.8125rem] leading-snug text-muted-foreground">
                        {item.acronym || item.slug}
                      </p>
                      <p className="mt-2.5 flex items-start gap-1 text-[0.8125rem] leading-snug text-slate-600">
                        <MapPin
                          aria-hidden="true"
                          className="mt-0.5 size-3.5 shrink-0"
                        />
                        {[item.city, item.region, item.country]
                          .filter(Boolean)
                          .join(", ")}
                      </p>
                    </div>
                  </div>
                  <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t pt-3">
                    <StatusPill status={item.status} />
                    <span className="text-[0.8125rem] text-slate-600">
                      {item.publishedRevision
                        ? `Live revision v${item.publishedRevision}`
                        : "Not published"}
                    </span>
                  </div>
                </a>
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}

const month = new Intl.DateTimeFormat("en-US", {
  month: "short",
  timeZone: "UTC",
});

function ConventionDates({
  startsOn,
  endsOn,
}: Pick<Convention, "startsOn" | "endsOn">) {
  const oneDay = startsOn === endsOn;
  const dates = oneDay
    ? formatDate(startsOn)
    : `${formatDate(startsOn)} – ${formatDate(endsOn)}`;
  // A single month header would mislabel the end of a cross-month range.
  if (startsOn.slice(0, 7) !== endsOn.slice(0, 7)) {
    return (
      <span className="w-full rounded-lg bg-accent px-3 py-2 text-sm font-semibold text-ring">
        {dates}
      </span>
    );
  }
  const start = new Date(startsOn);
  const day = start.getUTCDate();
  return (
    <>
      <span className="sr-only">{dates}</span>
      <span
        aria-hidden="true"
        className="flex min-w-[4.125em] flex-col overflow-hidden rounded-lg bg-sky-50 text-center leading-tight"
      >
        <span className="bg-sky-100 px-2 py-1 font-display text-xs font-bold tracking-widest text-ring uppercase">
          {month.format(start)}
        </span>
        <span className="px-1 pt-1.5 font-display text-lg font-bold leading-tight tracking-tight tabular-nums">
          {oneDay ? day : `${day}–${new Date(endsOn).getUTCDate()}`}
        </span>
        <span className="pt-1 pb-2 text-xs font-semibold text-slate-600">
          {start.getUTCFullYear()}
        </span>
      </span>
    </>
  );
}
