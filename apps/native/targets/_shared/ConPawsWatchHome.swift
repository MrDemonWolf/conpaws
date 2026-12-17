//
//  ConPawsWatchHome.swift
//  ConPaws
//
//  Created by Nathanial Henniges on 2026-11-23.
//  Copyright © 2026 MrDemonWolf, Inc. All rights reserved.
//

import Foundation

// What the Watch app's Home and Today screens show, and where it can push.
// Foundation-only, so swift-tests covers it; the views that draw it stay in
// targets/watch. The complication compiles this folder too and ignores it.

/// Where the watch app can push.
///
/// Value-based, so a pushed screen belongs to the path rather than to the link
/// that opened it. With closure links, Up Next's card moving into the Happening
/// Now slot on the minute tick took its link -- and the reader's detail screen
/// -- with it, at the exact moment that screen mattered. The convention id
/// travels with the event id so the lookup is exact.
enum WatchRoute: Hashable, Sendable {
  case conventions
  case phone(String)
  case catalog
  case download(String)
  case program(String)
  case session(downloadID: String, eventID: String)
  /// A saved item opened from My plan returns there when it is removed.
  /// All events uses .session, so an unsaved event can still be viewed.
  case downloadEvent(downloadID: String, eventID: String)
  case phoneEvent(conventionID: String, eventID: String)
  case today
  case event(conventionID: String, eventID: String)
  /// An unsaved panel from "Other options this hour". Kept when the panel is
  /// added: the same screen then shows it as saved rather than popping.
  case option(conventionID: String, eventID: String)
}

extension WatchRoute {
  /// The stack a complication link opens. A panel the plan no longer holds,
  /// because a newer snapshot reached the app first, opens the home screen;
  /// one the convention withdrew since opens marked as such.
  static func path(opening link: ConPawsWatchLink, in snapshot: ConPawsSnapshot) -> [WatchRoute] {
    switch link {
    case .home:
      return []
    case .event(let conventionID, let eventID):
      guard snapshot.event(id: eventID, in: conventionID) != nil
        || snapshot.withdrawnEvent(id: eventID, in: conventionID) != nil
      else { return [] }
      return [.event(conventionID: conventionID, eventID: eventID)]
    }
  }

  /// `path` without the screens a new schedule has left with nothing to show.
  ///
  /// A saved panel's screen goes once the panel does, including one removed
  /// from that screen: once the phone confirms, there is nothing left to
  /// show. An option's screen stays while the panel is either offered or
  /// saved, so adding it from there keeps the reader on it. Either stays,
  /// marked, while the panel is saved but withdrawn by the convention.
  static func pruned(
    _ path: [WatchRoute], against snapshot: ConPawsSnapshot,
    phone: ConPawsSnapshot? = nil, library: WatchLibrary = WatchLibrary()
  ) -> [WatchRoute] {
    let synced = phone ?? snapshot
    return path.filter { route in
      switch route {
      case .today, .conventions, .catalog:
        true
      case .phone(let id):
        synced.conventions.contains { $0.id == id }
      case .phoneEvent(let id, let eventID):
        synced.event(id: eventID, in: id) != nil || synced.withdrawnEvent(id: eventID, in: id) != nil
      case .downloadEvent(let id, let eventID):
        library.downloads.contains { download in
          download.id == id && (download.convention.events.contains { $0.id == eventID }
            || download.convention.withdrawn?.contains { $0.id == eventID } == true)
        }
      case .download(let id), .program(let id), .session(let id, _):
        library.downloads.contains { $0.id == id }
      case .event(let conventionID, let eventID):
        snapshot.event(id: eventID, in: conventionID) != nil
          || snapshot.withdrawnEvent(id: eventID, in: conventionID) != nil
      case .option(let conventionID, let eventID):
        snapshot.event(id: eventID, in: conventionID) != nil
          || snapshot.option(id: eventID, in: conventionID) != nil
          || snapshot.withdrawnEvent(id: eventID, in: conventionID) != nil
      }
    }
  }
}

extension ConPawsSnapshot {
  /// A first launch also marks removals as unconfirmed, but no phone has sent
  /// a plan yet. Only show the warning for a real, shortened transfer.
  var hasPartialPhonePlan: Bool { generatedAtMs > 0 && savedPlanTruncated == true }
}

/// The Home and Today screens' panels at one moment, projected once per tick
/// so every section reads the same answer.
struct WatchScheduleProjection {
  /// How many saved panels after Up Next the Home screen lists under Later.
  static let laterLimit = 2

  let now: Date
  let state: ConPawsScheduleState
  let hasPartialPhonePlan: Bool
  /// Up to `laterLimit` saved events after Up Next, soonest first.
  let laterEvents: [ConPawsEventSnapshot]
  /// Every saved event starting today in the convention's time zone, the ones
  /// already over included, soonest first.
  let todayEvents: [ConPawsEventSnapshot]

  var convention: ConPawsConventionSnapshot? { state.convention }
  var activeEvent: ConPawsEventSnapshot? { state.activeEvent }
  var nextEvent: ConPawsEventSnapshot? { state.nextEvent }

  /// Nothing picked, and the convention is over: every convention has ended
  /// and the resolver fell back to the one that ended last. "No panels
  /// picked" asked for picks for a convention that was over, indefinitely.
  /// The same test the complication's ended state makes.
  var isOverWithoutPicks: Bool {
    guard case .noPicks(let convention) = state else { return false }
    return convention.hasPassed(at: now)
  }

  init(snapshot: ConPawsSnapshot, now: Date) {
    let state = ConPawsScheduleResolver.resolve(
      snapshot: snapshot,
      selectedConventionID: nil,
      skipCountdown: false,
      now: now
    )
    self.now = now
    self.state = state
    hasPartialPhonePlan = snapshot.hasPartialPhonePlan

    guard let convention = state.convention else {
      laterEvents = []
      todayEvents = []
      return
    }
    let next = state.nextEvent
    let sorted = convention.events.sorted { $0.startAtMs < $1.startAtMs }
    // Up Next has its own card, so Later never repeats it.
    laterEvents = Array(
      sorted
        .filter { $0.startDate > now && $0.id != next?.id }
        .prefix(Self.laterLimit)
    )
    // The convention's day, not the watch's: a 23:30 panel at a convention in
    // another zone belongs to that convention's evening.
    let calendar = convention.calendar
    todayEvents = sorted.filter { calendar.isDate($0.startDate, inSameDayAs: now) }
  }
}

/// When Home redraws. The screen stays on the minute, and a panel start or
/// end that falls inside the current minute is included so the last-minute
/// timer does not sit at 0:00 until the next minute.
enum WatchHomeRefresh {
  static func nextDate(
    after date: Date, snapshot: ConPawsSnapshot, allowBoundaries: Bool
  ) -> Date {
    let minute = nextMinute(after: date)
    guard allowBoundaries,
      let change = ConPawsComplicationProjection(snapshot: snapshot, now: date).nextChange,
      change < minute
    else { return minute }
    return change
  }

  static func nextMinute(after date: Date) -> Date {
    Calendar.current.nextDate(
      after: date,
      matching: DateComponents(second: 0),
      matchingPolicy: .nextTime
    ) ?? date.addingTimeInterval(60)
  }
}

/// Home redraws every minute, so it can show the minutes left alongside
/// whole hours. Both the clock and VoiceOver use that same rounded wait.
struct WatchEventCountdown {
  let count: ConPawsComplicationFace.Count
  let remainder: String?
  let spoken: String
  let progress: Double

  /// The circular complication stacks a trimmed unit. Home draws it beside
  /// the number, preserving the locale's own spacing ("20 min", "20分").
  var inlineUnit: String { String(count.text.dropFirst(count.value.count)) }

  init?(from now: Date, to start: Date, timeZone: TimeZone, strings: ConPawsStrings) {
    let seconds = start.timeIntervalSince(now)
    guard seconds > 0 else { return nil }

    // A clock dial fills once, over the last hour. It never resets when
    // a reminder fires or another panel finishes.
    progress = ConPawsCountdown.leaveProgress(from: now, to: start, windowMinutes: 60)
    if seconds < 86_400 {
      let minutes = Int((seconds / 60).rounded(.up))
      let hours = minutes / 60
      let partialHour = minutes % 60
      if minutes <= 60 {
        count = .init(value: String(minutes), format: strings.compactMinutesFormat, strings: strings)
        remainder = nil
        spoken = strings.minutes(minutes)
      } else {
        count = .init(value: String(hours), format: strings.compactHoursFormat, strings: strings)
        remainder = partialHour > 0 ? strings.compactMinutes(partialHour) : nil
        spoken = partialHour > 0
          ? strings.duration(strings.hours(hours), strings.minutes(partialHour))
          : strings.hours(hours)
      }
    } else {
      // Count elapsed days in the convention's calendar. A 25-hour wait
      // spanning two midnights is still only one day and one hour.
      let calendar = ConPawsCalendar.convention(in: timeZone)
      let parts = calendar.dateComponents([.day, .hour], from: now, to: start)
      let days = parts.day ?? 0
      let hours = parts.hour ?? 0
      if days > 0 {
        count = .init(value: String(days), format: strings.compactDaysFormat, strings: strings)
        remainder = hours > 0 ? strings.compactHours(hours) : nil
        spoken = hours > 0 ? strings.duration(strings.days(days), strings.hours(hours)) : strings.days(days)
      } else {
        // A fall-back day can last 25 hours.
        count = .init(value: String(hours), format: strings.compactHoursFormat, strings: strings)
        remainder = nil
        spoken = strings.hours(hours)
      }
    }
  }
}

extension ConPawsSnapshot {
  /// A saved event and its convention, the lookup an event route resolves by.
  func event(
    id eventID: String,
    in conventionID: String
  ) -> (event: ConPawsEventSnapshot, convention: ConPawsConventionSnapshot)? {
    guard
      let convention = conventions.first(where: { $0.id == conventionID }),
      let event = convention.events.first(where: { $0.id == eventID })
    else { return nil }
    return (event, convention)
  }

  /// An unsaved option, from the whole window the phone sent rather than the
  /// current hour, so a detail screen outlives the hour that listed it.
  func option(
    id eventID: String,
    in conventionID: String
  ) -> (event: ConPawsEventSnapshot, convention: ConPawsConventionSnapshot)? {
    guard
      let convention = conventions.first(where: { $0.id == conventionID }),
      let option = convention.options?.first(where: { $0.id == eventID })
    else { return nil }
    return (option, convention)
  }
}
