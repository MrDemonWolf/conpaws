/** A single convention's wall clock, shared by publication and public reads. */
export function createCatalogClock(timeZone: string) {
  let clock: Intl.DateTimeFormat;
  try {
    clock = new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    });
  } catch {
    return null;
  }

  function localMinute(instant: number) {
    const parts = Object.fromEntries(
      clock.formatToParts(instant).map((part) => [part.type, part.value]),
    );
    return `${parts.year?.padStart(4, "0")}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
  }

  // Sessions in different rooms often share a start or end. Keep the cache
  // inside this one check, never across conventions or Worker requests.
  const valid = new Set<string>();
  function hasMinute(value: string) {
    if (value.length !== 16) return false;
    if (valid.has(value)) return true;
    const wallTime = Date.parse(`${value}:00.000Z`);
    if (!Number.isFinite(wallTime)) return false;
    // Try offsets on both sides of a clock change. Repeated minutes are
    // valid, skipped minutes cannot round-trip with either offset.
    for (const offset of [0, -86_400_000, 86_400_000]) {
      const sample = wallTime + offset;
      const zoneOffset = Date.parse(`${localMinute(sample)}:00.000Z`) - sample;
      if (
        Number.isFinite(zoneOffset) &&
        localMinute(wallTime - zoneOffset) === value
      ) {
        valid.add(value);
        return true;
      }
    }
    return false;
  }

  return { hasMinute, localMinute };
}
