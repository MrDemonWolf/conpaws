import {
  CatalogNotFoundError,
  fetchCatalogEdition,
  fetchCatalogList,
  fetchCatalogSchedule,
} from "./client";
import type { CatalogEdition, CatalogSchedule } from "./types";

export interface CatalogSource {
  kind: "http" | "fixture";
  /** Every published edition, including past ones. Find uses this. */
  list(signal?: AbortSignal): Promise<CatalogEdition[]>;
  /**
   * One edition by its saved slug. Null when that slug is not published.
   * The schedule change check uses this so it does not download the index.
   */
  edition(slug: string, signal?: AbortSignal): Promise<CatalogEdition | null>;
  schedule(
    slug: string,
    signal?: AbortSignal,
    revision?: number,
    conventionId?: string,
  ): Promise<CatalogSchedule>;
}

export const httpCatalogSource: CatalogSource = {
  kind: "http",
  list: (signal) => fetchCatalogList({ signal }),
  edition: async (slug, signal) => {
    try {
      return await fetchCatalogEdition(slug, { signal });
    } catch (error) {
      // Absence, the same answer `list().find()` gave when the slug was not
      // in the index. Any other failure still rejects.
      if (error instanceof CatalogNotFoundError) return null;
      throw error;
    }
  },
  schedule: (slug, signal, revision, conventionId) =>
    fetchCatalogSchedule(slug, { signal, revision, conventionId }),
};
