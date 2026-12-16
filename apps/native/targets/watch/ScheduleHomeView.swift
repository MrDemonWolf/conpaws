//
//  ScheduleHomeView.swift
//  ConPaws
//
//  Created by Nathanial Henniges on 2026-11-23.
//  Copyright © 2026 MrDemonWolf, Inc. All rights reserved.
//

import SwiftUI

struct ScheduleHomeView: View {
  @Environment(\.dynamicTypeSize) private var dynamicTypeSize
  @Environment(\.locale) private var locale
  let schedule: WatchScheduleProjection
  let isUsingSavedSchedule: Bool
  var snapshotDate: Date?
  let strings: ConPawsStrings
  /// Bumped on the tick that draws the Go card with Home in front, for one
  /// tap on the wrist.
  @State private var goTaps = 0
  /// The window last tapped for, so coming back to Home seconds after it
  /// opened does not tap again.
  @State private var announcedGo: WatchGoWindow.Announcement?
  /// Home is the screen on top: the only time Double Tap opens the Go card.
  @State private var isOnTop = false

  var body: some View {
    let next = schedule.nextEvent
    let goAnnouncement = schedule.goAnnouncement
    // Withdrawn panels included, so a day whose saved panels were all
    // cancelled still reaches Today, where they show struck through.
    let todayCount = schedule.todayRows.count

    ScrollView {
      LazyVStack(alignment: .leading, spacing: WatchMetrics.cardSpacing) {
        if let convention = schedule.convention {
          if let next {
            if dynamicTypeSize.isAccessibilitySize {
              countdownTitle
                .padding(.horizontal, WatchMetrics.cardInset)
            }
            GoCard(
              event: next,
              convention: convention,
              now: schedule.now,
              strings: strings,
              isUsingSavedSchedule: isUsingSavedSchedule,
              inGoWindow: schedule.goEvent != nil,
              isOnTop: isOnTop
            )
          } else {
            header(convention)
          }

          if schedule.hasPartialPhonePlan {
            Text(strings.library.incompletePlan)
              .font(.footnote)
              .foregroundStyle(.secondary)
              .fixedSize(horizontal: false, vertical: true)
              .padding(.horizontal, WatchMetrics.cardInset)
          } else if case .finished = schedule.state {
            FinishedStatusView(convention: convention, now: schedule.now, strings: strings)
          }

          if let current = schedule.activeEvent {
            if next == nil {
              currentOnlyHero(current, in: convention)
            } else {
              EventCard(
                eyebrow: strings.happeningNowCaps,
                event: current,
                conventionID: convention.id
              ) {
                TimeAndPlace(
                  time: ConPawsFormat.timeRange(current, in: convention, locale: locale),
                  place: current.shortPlace
                )
              }
            }
          }

          ForEach(schedule.laterEvents) { event in
            EventCard(
              eyebrow: ConPawsFormat.nextEventTime(
                event.startDate,
                relativeTo: schedule.now,
                in: convention,
                locale: locale,
                strings: strings
              ),
              event: event,
              conventionID: convention.id
            ) {}
          }

          if next != nil { header(convention) }

          // Hidden on a day with no picks rather than offering "Today 0" and
          // an empty screen behind it.
          if todayCount > 0 {
            TodayLinkRow(count: todayCount, strings: strings)
          }

          WithdrawnNoticeRow(schedule: schedule, strings: strings)

          OtherOptionsSection(
            convention: convention,
            options: convention.optionsThisHour(at: schedule.now),
            strings: strings
          )
        }

        WatchLibraryLinks(strings: strings)

        if isUsingSavedSchedule {
          SavedScheduleLabel(strings: strings, snapshotDate: snapshotDate, now: schedule.now)
            .padding(.horizontal, WatchMetrics.cardInset)
        }
      }
      .padding(.horizontal, 10)
      .padding(.bottom, 8)
    }
    .navigationTitle(next == nil ? strings.scheduleTitle : "")
    .toolbarTitleDisplayMode(.inline)
    .toolbar {
      // The inline navigation title sits below the clock on watchOS. Use
      // the space beside it, or allow the heading to wrap in the scroll
      // view at accessibility sizes. Today is also available as a row.
      if next != nil && !dynamicTypeSize.isAccessibilitySize {
        ToolbarItem(placement: .topBarLeading) {
          countdownTitle
            .lineLimit(1)
            .allowsTightening(true)
            .minimumScaleFactor(0.75)
            // The countdown already announces the remaining time. watchOS
            // otherwise exposes this static toolbar label as a button.
            .accessibilityHidden(true)
        }
      } else if next == nil && todayCount > 0 {
        ToolbarItem(placement: .topBarTrailing) {
          NavigationLink(value: WatchRoute.today) {
            Label(strings.today, systemImage: "list.bullet")
          }
        }
      }
    }
    .onAppear { isOnTop = true }
    .onDisappear { isOnTop = false }
    // One id per window opening, so the minute tick never restarts the wait.
    .task(id: goAnnouncement) {
      await tapWhenWindowOpens(goAnnouncement)
    }
    .sensoryFeedback(.start, trigger: goTaps)
  }

  private var countdownTitle: some View {
    Text(strings.startsIn)
      .font(.caption.weight(.semibold))
      .foregroundStyle(Color.accentColor)
      .accessibilityAddTraits(.isHeader)
  }

  /// Sleeps until the minute tick that draws Up Next's Go card, then taps the
  /// wrist once if Home is still in front. Pushing a screen or a new Up Next
  /// cancels the wait; a wake well after that tick is the app returning or
  /// launching mid-window and stays quiet. The system plays nothing
  /// wrist-down.
  private func tapWhenWindowOpens(_ announcement: WatchGoWindow.Announcement?) async {
    guard let announcement else { return }
    let wait = announcement.tick.timeIntervalSinceNow
    if wait > 0 {
      // Tight: left to the system, the wake of an hours-long sleep can be
      // coalesced past the seconds `isOnTime` allows.
      guard
        (try? await Task.sleep(for: .seconds(wait), tolerance: .seconds(1))) != nil
      else { return }
    }
    // Read after the sleep, where it is current.
    guard announcement != announcedGo, WatchGoWindow.isOnTime(announcement, at: .now) else {
      return
    }
    announcedGo = announcement
    goTaps += 1
  }

  private func header(_ convention: ConPawsConventionSnapshot) -> some View {
    HStack(alignment: .firstTextBaseline, spacing: 4) {
      Text(convention.name)
        .font(.caption.bold())
        .foregroundStyle(.secondary)
        .fixedSize(horizontal: false, vertical: true)
        .accessibilityAddTraits(.isHeader)
      Spacer(minLength: 0)
      if isUsingSavedSchedule && schedule.nextEvent == nil {
        // When there's a countdown it shows this flag instead of the dial.
        // The footer speaks the full sentence and when the plan last synced.
        Image(systemName: ConPawsComplicationFace.staleSymbol)
          .font(.caption)
          .foregroundStyle(.secondary)
          .accessibilityHidden(true)
      }
    }
    .padding(.horizontal, WatchMetrics.cardInset)
  }

  private func currentOnlyHero(
    _ current: ConPawsEventSnapshot,
    in convention: ConPawsConventionSnapshot
  ) -> some View {
    let timing = current.currentTimingLabel(
      timeZone: convention.timeZone,
      locale: locale,
      strings: strings
    )
    return HeroCard(event: current, conventionID: convention.id) {
      Text("\(strings.happeningNowCaps) · \(timing)")
        .font(.caption2.bold())
    } detail: {
      if let place = current.shortPlace {
        Text(place).privacySensitive()
      }
      // The short form: the long one truncated at 41 and 45mm.
      Text(strings.noLaterSavedEventsShort)
    }
  }
}
