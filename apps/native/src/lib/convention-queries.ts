import { queryOptions } from "@tanstack/react-query";
import * as conventionsRepo from "@/db/repositories/conventions";
import * as eventsRepo from "@/db/repositories/events";

export function conventionQueryOptions(id?: string) {
  return queryOptions({
    queryKey: ["convention", id],
    queryFn: () => conventionsRepo.getById(id ?? ""),
    enabled: !!id,
  });
}

export function conventionEventsQueryOptions(id?: string) {
  return queryOptions({
    queryKey: ["events", id],
    queryFn: () => eventsRepo.getByConventionId(id ?? ""),
    enabled: !!id,
  });
}
