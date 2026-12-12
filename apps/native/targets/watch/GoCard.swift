//
//  GoCard.swift
//  ConPaws
//
//  Created by Nathanial Henniges on 2026-11-23.
//  Copyright © 2026 MrDemonWolf, Inc. All rights reserved.
//

import SwiftUI

/// The same card stays in place when the reminder fires. Its pin becomes
/// a bell, and Double Tap opens the event until it starts.
struct GoCard: View {
  @Environment(\.locale) private var locale
  let event: ConPawsEventSnapshot
  let convention: ConPawsConventionSnapshot
  let now: Date
  let strings: ConPawsStrings
  let isUsingSavedSchedule: Bool
  let inGoWindow: Bool
  let isOnTop: Bool

  var body: some View {
    HeroCard(event: event, conventionID: convention.id) {
      if let countdown = WatchEventCountdown(
        from: now, to: event.startDate, timeZone: convention.timeZone, strings: strings
      ) {
        EventWait(
          countdown: countdown,
          start: event.startDate,
          now: now,
          calendar: convention.calendar,
          isStale: isUsingSavedSchedule
        )
        .accessibilityLabel(strings.remaining(countdown.spoken))
      }
    } detail: {
      TimeAndPlace(
        time: ConPawsFormat.nextEventTime(
          event.startDate, relativeTo: now, in: convention, locale: locale, strings: strings
        ),
        place: event.shortPlace,
        showsBell: inGoWindow
      )
      if let reminder = ConPawsFormat.upcomingReminderTime(
        event, now: now, in: convention, locale: locale, strings: strings
      ), let spoken = ConPawsFormat.upcomingReminderAt(
        event, now: now, in: convention, locale: locale, strings: strings
      ) {
        Label(reminder, systemImage: "bell")
          .font(.caption2)
          .fixedSize(horizontal: false, vertical: true)
          .accessibilityLabel(spoken)
      }
    }
    .modifier(DoubleTapOpens(isEnabled: inGoWindow && isOnTop))
  }
}

private struct EventWait: View {
  @Environment(\.dynamicTypeSize) private var dynamicTypeSize
  @ScaledMetric(relativeTo: .largeTitle) private var numberSize: CGFloat = 50
  let countdown: WatchEventCountdown
  let start: Date
  let now: Date
  let calendar: Calendar
  let isStale: Bool

  var body: some View {
    HStack(spacing: 8) {
      // At accessibility sizes, leave the first screen for the countdown,
      // event and room. The stale indicator still matters at every size.
      if isStale {
        Image(systemName: ConPawsComplicationFace.staleSymbol)
          .font(.title)
          .accessibilityHidden(true)
      } else if !dynamicTypeSize.isAccessibilitySize {
        ClockRing(
          progress: countdown.progress,
          start: calendar.dateComponents([.hour, .minute], from: start)
        )
        .frame(width: 38, height: 38)
        .accessibilityHidden(true)
      }

      if start.timeIntervalSince(now) <= 60 {
        // Let the system tick only the final minute. The rest of Home
        // continues to refresh on its existing minute timeline.
        Text(timerInterval: now...start, countsDown: true)
          .font(.largeTitle.bold())
          .monospacedDigit()
          .lineLimit(1)
          .minimumScaleFactor(0.7)
      } else {
        let count = countdown.count
        let size = countdown.remainder == nil ? numberSize : numberSize * 0.78
        let number = Text(count.value).font(.system(size: size, weight: .bold, design: .rounded))
        let unit = Text(countdown.inlineUnit).font(.title3.bold())
        let suffix = countdown.remainder.map { "  \($0)" } ?? ""
        Text("\(number)\(unit)\(suffix)")
          .font(.headline)
          .monospacedDigit()
          .lineLimit(dynamicTypeSize.isAccessibilitySize ? nil : 1)
          .minimumScaleFactor(0.65)
      }
    }
    .accessibilityElement(children: .combine)
  }
}

/// The hands point to the start in the convention's time zone. The outer
/// arc fills over the last hour, including when no reminder was set.
private struct ClockRing: View {
  let progress: Double
  let start: DateComponents

  var body: some View {
    let minute = Double(start.minute ?? 0)
    let hour = Double((start.hour ?? 0) % 12) + minute / 60
    ZStack {
      Circle().strokeBorder(lineWidth: 4).opacity(0.35)
      Circle().inset(by: 2)
        .trim(from: 0, to: progress)
        .stroke(style: StrokeStyle(lineWidth: 4, lineCap: .round))
        .rotationEffect(.degrees(-90))
      hand(length: 9, degrees: hour * 30)
      hand(length: 12, degrees: minute * 6)
    }
  }

  private func hand(length: CGFloat, degrees: Double) -> some View {
    Capsule()
      .frame(width: 2.5, height: length)
      .offset(y: -(length - 2.5) / 2)
      .rotationEffect(.degrees(degrees))
  }
}

private struct DoubleTapOpens: ViewModifier {
  let isEnabled: Bool

  func body(content: Content) -> some View {
    if #available(watchOS 11.0, *) {
      content.handGestureShortcut(.primaryAction, isEnabled: isEnabled)
    } else {
      content
    }
  }
}
