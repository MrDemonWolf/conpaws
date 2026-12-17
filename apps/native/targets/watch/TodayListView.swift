//
//  TodayListView.swift
//  ConPaws
//
//  Created by Nathanial Henniges on 2026-11-23.
//  Copyright © 2026 MrDemonWolf, Inc. All rights reserved.
//

import SwiftUI

struct TodayListView: View {
  @Environment(\.watchDownloadID) private var downloadID
  @Environment(\.locale) private var locale
  /// One-shot, so coming back from a detail screen keeps the reader's place
  /// instead of jumping back to the running event.
  @State private var didScrollToNow = false
  let schedule: WatchScheduleProjection
  let strings: ConPawsStrings

  var body: some View {
    // The day's saved panels with the ones the convention withdrew among
    // them, so a cancelled panel stays where the reader expects it, marked.
    let rows = schedule.todayRows
    Group {
      if let convention = schedule.convention, !rows.isEmpty {
        list(rows, in: convention)
      } else {
        emptyState
      }
    }
    .navigationTitle(strings.today)
  }

  private func list(_ rows: [WatchTodayRow], in convention: ConPawsConventionSnapshot) -> some View {
    let gaps = WatchAgendaGap.beforeRows(rows, in: convention.calendar,
      truncated: schedule.hasPartialPhonePlan, includingEarlierEvents: convention.events)
    return ScrollViewReader { proxy in
      List(rows) { row in
        let event = row.event
        if let gap = gaps[row.id] {
          WatchGapLabel(gap: gap, words: strings.library)
            .id("\(row.id)#gap")
        }
        TodayRow(
          row: row,
          route: .event(conventionID: convention.id, eventID: event.id),
          timeRange: ConPawsFormat.timeRange(event, in: convention, locale: locale),
          isRunning: row.status == nil && event.id == schedule.activeEvent?.id,
          hasEnded: row.status == nil && ConPawsScheduleResolver.effectiveEnd(of: event) <= schedule.now,
          strings: strings
        )
        .id(row.id)
      }
      // ponytail: plain, not .carousel — carousel scales rows toward the
      // screen center, so a single-event day renders as an oversized slab.
      .watchScheduleList()
      .task {
        // Open at now rather than at the first panel of the morning. In a
        // task, not onAppear, so the scroll lands after the list has laid out.
        guard !didScrollToNow else { return }
        didScrollToNow = true
        if let target = scrollTarget {
          proxy.scrollTo(target, anchor: .top)
        }
      }
    }
  }

  /// The running event, else the next to start; nil leaves the list at the top.
  private var scrollTarget: String? {
    let events = schedule.todayEvents
    if let active = schedule.activeEvent?.id, events.contains(where: { $0.id == active }) {
      return active
    }
    return events.first { $0.startDate > schedule.now }?.id
  }

  @ViewBuilder private var emptyState: some View {
    if schedule.hasPartialPhonePlan {
      EmptyScheduleView(title: strings.library.myPlan, message: strings.library.incompletePlan, library: strings)
    } else {
      completeEmptyState
    }
  }

  @ViewBuilder private var completeEmptyState: some View {
    switch schedule.state {
    case .noConvention:
      EmptyScheduleView(
        title: strings.noScheduleTitle,
        message: strings.library.chooseHint,
        library: strings
      )
    case .noPicks where schedule.isOverWithoutPicks:
      EmptyScheduleView(
        title: strings.nothingUpcomingTitle,
        message: strings.nothingUpcomingMessage,
        systemImage: "checkmark.circle"
      )
    case .noPicks:
      EmptyScheduleView(title: strings.noPicksTitle,
        message: strings.watchPlanHint(downloaded: downloadID != nil, incomplete: false), library: strings)
    case .finished:
      // Not "No more panels today": that was wrong on every day after the
      // convention, and this screen is about today's list.
      EmptyScheduleView(
        title: strings.noEventsTodayTitle,
        message: strings.finishedTitle,
        systemImage: "checkmark.circle"
      )
    case .next, .countdown:
      EmptyScheduleView(title: strings.noEventsTodayTitle, message: strings.noEventsTodayMessage)
    case .currentOnly:
      EmptyScheduleView(title: strings.happeningNowCaps, message: strings.noLaterSavedEvents)
    }
  }
}
