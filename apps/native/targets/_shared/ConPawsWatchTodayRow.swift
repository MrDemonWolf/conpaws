//
//  ConPawsWatchTodayRow.swift
//  ConPaws
//
//  Created by Nathanial Henniges on 2026-11-23.
//  Copyright © 2026 MrDemonWolf, Inc. All rights reserved.
//

import Foundation

/// One row of the Watch app's Today list: a live saved panel, or one the
/// convention withdrew, which the list draws struck through and labelled.
enum WatchTodayRow: Identifiable, Hashable, Sendable {
  case saved(ConPawsEventSnapshot)
  case withdrawn(ConPawsWithdrawnEvent)

  var id: String { event.id }

  var event: ConPawsEventSnapshot {
    switch self {
    case .saved(let event): event
    case .withdrawn(let withdrawn): withdrawn.event
    }
  }

  /// What the feed did to the panel; nil for a live one.
  var status: ConPawsWithdrawnEvent.Status? {
    switch self {
    case .saved: nil
    case .withdrawn(let withdrawn): withdrawn.status
    }
  }

  /// Both lists as one, by start. At the same start a live panel comes
  /// first, and each list keeps its own order otherwise.
  static func merging(
    saved: [ConPawsEventSnapshot],
    withdrawn: [ConPawsWithdrawnEvent]
  ) -> [WatchTodayRow] {
    let rows = saved.map(WatchTodayRow.saved) + withdrawn.map(WatchTodayRow.withdrawn)
    return rows.enumerated()
      .sorted { lhs, rhs in
        lhs.element.event.startAtMs != rhs.element.event.startAtMs
          ? lhs.element.event.startAtMs < rhs.element.event.startAtMs
          : lhs.offset < rhs.offset
      }
      .map(\.element)
  }
}

/// Minutes between adjacent saved events, using the same rules as the
/// phone agenda. An earlier overlapping panel can still occupy the slot.
enum WatchAgendaGap: Equatable, Sendable {
  case free(Int)
  case backToBack
  case overlap(Int, sourceTitle: String? = nil)

  // Match DROP_IN_MIN_DURATION_MS in schedule-browse.ts. Long opening
  // hours are not a timed commitment. Phone picks carry the shorter visit.
  private static func isTimed(_ event: ConPawsEventSnapshot) -> Bool {
    guard let end = event.endAtMs else { return true }
    return end - event.startAtMs < 4 * 3_600_000
  }

  /// Key by the next event so its gap stays above its row. Never infer
  /// free time from an incomplete transfer or an unpublished end time.
  static func beforeRows(
    _ rows: [WatchTodayRow], in calendar: Calendar, truncated: Bool,
    includingEarlierEvents events: [ConPawsEventSnapshot] = []
  ) -> [String: Self] {
    guard !truncated, rows.count > 1, let first = rows.first?.event.startDate else { return [:] }
    var gaps: [String: Self] = [:]
    // Today hides yesterday's rows. A late panel can still occupy time
    // between two of today's events, even after a shorter panel ends.
    var busyUntil = Date.distantPast
    var busyTitle: String?
    func include(_ event: ConPawsEventSnapshot) {
      if let end = event.endDate, end >= busyUntil {
        busyUntil = end
        busyTitle = event.title
      }
    }
    for event in events where event.startDate < first && isTimed(event) { include(event) }
    for (left, right) in zip(rows, rows.dropFirst()) {
      guard case .saved(let previous) = left, isTimed(previous),
        let end = previous.endDate, end > previous.startDate else { continue }
      include(previous)
      guard case .saved(let next) = right, isTimed(next),
        calendar.isDate(previous.startDate, inSameDayAs: next.startDate),
        let minutes = Int(exactly: (next.startDate.timeIntervalSince(busyUntil) / 60).rounded())
      else { continue }
      if minutes < 0 {
        let intersection = min(busyUntil, ConPawsScheduleResolver.effectiveEnd(of: next))
        let duration = intersection.timeIntervalSince(next.startDate)
        guard let overlap = Int(exactly: (duration / 60).rounded()) else { continue }
        // Explain an apparent gap when the conflict started on an earlier row.
        let source = end <= next.startDate ? busyTitle : nil
        gaps[next.id] = .overlap(max(1, overlap), sourceTitle: source)
      } else {
        gaps[next.id] = minutes == 0 ? .backToBack : .free(minutes)
      }
    }
    return gaps
  }
}
