import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@conpaws/ui/components/table";
import { Icon } from "../../../components/icons";
import {
  Banner,
  Button,
  EmptyState,
  Field,
  formatDate,
  PageHeading,
  SelectField,
  StatusPill,
  Surface,
} from "../../../components/ui";
import { adminErrorMessage } from "../../../lib/admin-error-message";
import { requireConsoleAccess } from "../../../lib/auth";
import { getConventions } from "../../../lib/queries";

export const metadata = { title: "Conventions" };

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
  const requestedStatus =
    typeof params.status === "string" ? params.status : "all";
  const status =
    requestedStatus === "draft" ||
    requestedStatus === "published" ||
    requestedStatus === "archived"
      ? requestedStatus
      : "all";
  const items = await getConventions(actor.scope, { query, status });
  const filtered = Boolean(query) || status !== "all";
  return (
    <>
      {typeof params.error === "string" && adminErrorMessage(params.error) ? (
        <Banner tone="error">{adminErrorMessage(params.error)}</Banner>
      ) : null}
      <PageHeading
        title="Conventions"
        description="Manage the conventions and schedules available in ConPaws."
        action={
          canCreate ? (
            <Button href="/conventions/new">
              <Icon name="plus" className="size-4" /> Add convention
            </Button>
          ) : undefined
        }
      />
      <Surface className="mb-4 p-4 sm:p-5">
        <form
          action="/conventions"
          method="get"
          className="flex flex-wrap items-end gap-3"
        >
          <Field
            label="Search conventions"
            type="search"
            id="convention-search"
            name="q"
            defaultValue={query}
            placeholder="Name, location or short code"
            className="flex-[3_1_16em]"
          />
          <div className="flex min-w-0 flex-auto flex-wrap items-end gap-3">
            <SelectField
              name="status"
              label="Status"
              defaultValue={status}
              className="flex-[1_1_max(9rem,7em)]"
            >
              <option value="all">All statuses</option>
              <option value="draft">Draft</option>
              <option value="published">Published</option>
              <option value="archived">Archived</option>
            </SelectField>
            <Button
              type="submit"
              variant="secondary"
              className="grow sm:grow-0"
            >
              Filter
            </Button>
          </div>
        </form>
      </Surface>
      <Surface>
        {items.length === 0 ? (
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
        ) : (
          <>
            <div className="hidden min-[800px]:block">
              <Table>
                <TableHeader>
                  <tr>
                    <TableHead
                      scope="col"
                      className="uppercase tracking-[0.1em]"
                    >
                      Convention
                    </TableHead>
                    <TableHead
                      scope="col"
                      className="uppercase tracking-[0.1em]"
                    >
                      Dates
                    </TableHead>
                    <TableHead
                      scope="col"
                      className="uppercase tracking-[0.1em]"
                    >
                      Location
                    </TableHead>
                    <TableHead
                      scope="col"
                      className="uppercase tracking-[0.1em]"
                    >
                      Status
                    </TableHead>
                    <TableHead
                      scope="col"
                      className="uppercase tracking-[0.1em]"
                    >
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
            </div>
            <ul className="divide-y divide-slate-100 min-[800px]:hidden">
              {items.map((item) => (
                <li key={item.id}>
                  <a
                    href={`/conventions/${item.id}`}
                    className="block px-4 py-4 transition hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-sky-700"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
                      <span className="min-w-0 flex-1 basis-[8em] break-words font-semibold text-[#091533]">
                        {item.name}
                      </span>
                      <StatusPill status={item.status} />
                    </div>
                    <p className="mt-1 text-xs text-slate-500">
                      {item.acronym || item.slug}
                    </p>
                    <p className="mt-3 text-sm text-slate-700">
                      {formatDate(item.startsOn)}–{formatDate(item.endsOn)}
                    </p>
                    <p className="mt-1 text-xs text-slate-500">
                      {[item.city, item.region, item.country]
                        .filter(Boolean)
                        .join(", ")}
                    </p>
                    <p className="mt-2 text-xs text-slate-500">
                      {item.publishedRevision
                        ? `Live revision v${item.publishedRevision}`
                        : "Not published"}
                    </p>
                  </a>
                </li>
              ))}
            </ul>
          </>
        )}
      </Surface>
    </>
  );
}
