import type { Convention } from "@/db/schema";
import type { ImportResult } from "@/hooks/useImportSchedule";
import { editionToDraft, sessionsToImport } from "@/lib/catalog/adapter";
import {
  CatalogNotFoundError,
  CatalogUnavailableError,
  catalogScheduleUrl,
} from "@/lib/catalog/client";
import type { CatalogSource } from "@/lib/catalog/source";
import type { CatalogEdition, CatalogSchedule } from "@/lib/catalog/types";
import {
  NetworkError,
  ScheduleFetchCancelledError,
} from "@/lib/sched-extractor";
import { setScheduleAllCategories } from "@/lib/schedule-refresh-storage";
import {
  commitScheduleImport,
  type ScheduleImportCommitDeps,
} from "@/services/schedule-import-commit";

export interface CatalogDownloadDeps extends ScheduleImportCommitDeps {
  getByCatalogSlug(slug: string): Promise<Convention | undefined>;
}

export type CatalogDownloadResult =
  | {
      ok: true;
      conventionId: string;
      created: boolean;
      result: ImportResult;
    }
  | {
      ok: false;
      reason:
        | "network"
        | "unavailable"
        | "not-found"
        | "import-failed"
        | "cancelled";
    };

export async function downloadCatalogEdition(
  input: {
    edition: CatalogEdition;
    source: CatalogSource;
    signal?: AbortSignal;
  },
  deps: CatalogDownloadDeps,
): Promise<CatalogDownloadResult> {
  const { edition, source, signal } = input;
  if (edition.scheduleStatus === "not-released") {
    return { ok: false, reason: "unavailable" };
  }

  try {
    const schedule: CatalogSchedule = await source.schedule(
      edition.slug,
      signal,
      edition.revision,
      edition.id,
    );
    if (signal?.aborted) throw new ScheduleFetchCancelledError();
    if (
      schedule.conventionId !== edition.id ||
      schedule.slug !== edition.slug ||
      schedule.revision < edition.revision
    ) {
      throw new CatalogUnavailableError(
        "Catalog schedule did not match the edition",
      );
    }

    const currentEdition: CatalogEdition = {
      ...edition,
      revision: schedule.revision,
      scheduleStatus: schedule.status,
      timezone: schedule.timezone,
      sessionCount: schedule.sessions.length,
      providedBy: schedule.providedBy ?? edition.providedBy,
      officialUrl: schedule.officialUrl ?? edition.officialUrl,
    };
    const scheduleUrl = catalogScheduleUrl(
      edition.slug,
      edition.id,
      schedule.revision,
    );
    const { parsedEvents, sourceSnapshot } = sessionsToImport(schedule, {
      scheduleUrl,
    });
    const existing = await deps.getByCatalogSlug(edition.slug);
    const draft = editionToDraft(currentEdition);
    const outcome = await commitScheduleImport(
      {
        conventionId: existing?.id ?? "new",
        draft: existing ? null : draft,
        parsedEvents,
        sourceSnapshot,
        patch: {
          startDate: draft.startDate,
          endDate: draft.endDate,
          status: draft.status,
          catalogSlug: currentEdition.slug,
          catalogRevision: currentEdition.revision,
          providedBy:
            currentEdition.providedBy === "organizer"
              ? "organizer"
              : "conpaws_staff",
          officialUrl: currentEdition.officialUrl ?? null,
          timeZone: currentEdition.timezone,
        },
      },
      deps,
    );
    if (!outcome.ok || (!existing && !outcome.createdConventionId)) {
      return { ok: false, reason: "import-failed" };
    }
    const conventionId = outcome.createdConventionId ?? existing?.id;
    if (!conventionId) return { ok: false, reason: "import-failed" };
    await setScheduleAllCategories(conventionId, true);
    return {
      ok: true,
      conventionId,
      created: !existing,
      result: outcome.result,
    };
  } catch (error) {
    if (error instanceof ScheduleFetchCancelledError || signal?.aborted) {
      return { ok: false, reason: "cancelled" };
    }
    if (error instanceof NetworkError) return { ok: false, reason: "network" };
    if (error instanceof CatalogNotFoundError) {
      return { ok: false, reason: "not-found" };
    }
    if (error instanceof CatalogUnavailableError) {
      return { ok: false, reason: "unavailable" };
    }
    return { ok: false, reason: "import-failed" };
  }
}
