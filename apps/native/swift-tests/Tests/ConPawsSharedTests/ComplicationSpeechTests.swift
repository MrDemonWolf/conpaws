//
//  ComplicationSpeechTests.swift
//  ConPaws
//
//  Created by Nathanial Henniges on 2026-11-23.
//  Copyright © 2026 MrDemonWolf, Inc. All rights reserved.
//

import Foundation
import Testing
@testable import ConPawsShared

/// What VoiceOver reads on the complication. WidgetKit keeps each entry's
/// label with its pixels until the next entry, so a spoken countdown must
/// change only where the drawn one does. Instants are seconds since 1970,
/// with their Chicago wall-clock time beside them.
struct ComplicationSpeechTests {
  private let convention = ConPawsConventionSnapshot(
    id: "furcon",
    name: "FurCon",
    startAtMs: 1_804_831_200_000, // Fri 12 Mar 2027, 00:00 CST
    endAtMs: 1_805_000_000_000,
    timeZoneIdentifier: "America/Chicago",
    dateRangeLabel: "",
    events: [],
    options: nil
  )

  private let panel = ConPawsEventSnapshot(
    id: "meetup",
    title: "Fursuit Meetup",
    startAtMs: 1_795_204_800_000, // Fri 20 Nov 2026, 14:00 CST
    endAtMs: nil,
    location: nil,
    room: nil,
    reminderMinutes: 30,
    ageRating: nil,
    summary: nil
  )

  private func at(_ seconds: TimeInterval) -> Date {
    Date(timeIntervalSince1970: seconds)
  }

  // MARK: Coming up

  /// The midnight entry used to say "11 days, 0 hours remaining" and keep
  /// saying it until 23:59, while the card read "In 11 days" all day.
  @Test(arguments: [
    1_803_880_800.0, // Mon 1 Mar 2027, 00:00
    1_803_952_800, // Mon 1 Mar 2027, 20:00
  ])
  func comingUpSpeaksTheWordsTheCardDraws(now: TimeInterval) {
    #expect(
      ConPawsComplicationSpeech.comingUp(convention, now: at(now), strings: .english)
        == "Coming up, FurCon, in 11 days"
    )
  }

  /// German keeps its capitals mid-sentence, as the leave line does.
  @Test func comingUpKeepsGermanCapitals() {
    #expect(
      ConPawsComplicationSpeech.comingUp(convention, now: at(1_803_880_800), strings: .resolve("de"))
        == "Demnächst, FurCon, In 11 Tagen"
    )
  }

  // MARK: Leave

  /// "Starts in %@" takes the noun in the case its preposition governs, and
  /// a zero unit is never spoken.
  @Test(arguments: [
    ("en", 1_795_203_720.0, "18 minutes"), // 13:42
    ("en", 1_795_201_200, "1 hour"), // 13:00, a 60-minute reminder opening
    ("pl", 1_795_204_740, "1 minutę"), // 13:59
    ("ru", 1_795_204_740, "1 минуту"),
    ("uk", 1_795_204_740, "1 хвилину"),
    ("cs", 1_795_204_740, "1 minutu"),
    ("fi", 1_795_203_720, "18 minuutin"),
    ("de", 1_795_203_720, "18 Minuten"),
  ])
  func leaveCountdownIsInTheCaseOfItsPreposition(
    language: String,
    now: TimeInterval,
    expected: String
  ) {
    #expect(
      ConPawsComplicationSpeech.leaveCountdown(
        from: at(now),
        to: panel.startDate,
        strings: .resolve(language)
      ) == expected
    )
  }

  @Test func leaveSentenceNamesThePanelAndItsTime() {
    let now = at(1_795_203_720) // 13:42
    #expect(
      ConPawsComplicationSpeech.leave(
        current: nil,
        next: panel,
        now: now,
        startTime: "2:00 PM",
        strings: .english
      ) == "Starts in 18 minutes for Fursuit Meetup, at 2:00 PM."
    )
    #expect(
      ConPawsComplicationSpeech.leave(
        current: nil,
        next: panel,
        now: now,
        startTime: "14:00",
        strings: .resolve("pl")
      ) == "Zaczyna się za 18 minut dla Fursuit Meetup, o 14:00."
    )
  }

  // MARK: Stale notice

  /// Runs Fri 20 Nov 2026, 00:00 CST, to Sun 22 Nov, 18:00 CST: under way,
  /// so the plan's half-hour rule applies rather than the countdown's week.
  private let runningConvention = ConPawsConventionSnapshot(
    id: "running",
    name: "RunningCon",
    startAtMs: 1_795_154_400_000,
    endAtMs: 1_795_392_000_000,
    timeZoneIdentifier: "America/Chicago",
    dateRangeLabel: "",
    events: [],
    options: nil
  )

  private func plan(
    generatedAt: TimeInterval,
    language: String = "en",
    convention: ConPawsConventionSnapshot? = nil
  ) -> ConPawsSnapshot {
    ConPawsSnapshot(
      schemaVersion: 2,
      generatedAtMs: generatedAt * 1_000,
      localeIdentifier: language,
      conventions: [convention ?? runningConvention]
    )
  }

  /// A stale entry can stay on the face for hours, so the notice must not
  /// state an age: the entry drawn at 20:30 said "Last updated 30 min. ago"
  /// until the next entry, past midnight.
  @Test func staleNoticeReadsTheSameHowEverLongTheEntryStays() throws {
    let value = plan(generatedAt: 1_795_226_400) // Fri 20 Nov 2026, 20:00
    #expect(ConPawsComplicationSpeech.staleNotice(value, now: at(1_795_228_199)) == nil) // 20:29:59
    let atBoundary = try #require(ConPawsComplicationSpeech.staleNotice(value, now: at(1_795_228_200))) // 20:30
    #expect(ConPawsComplicationSpeech.staleNotice(value, now: at(1_795_273_200)) == atBoundary) // Sat 09:00
    #expect(atBoundary == "This plan may be out of date. Open ConPaws to check for changes.")
  }

  /// In the app's language, which is the snapshot's.
  @Test func staleNoticeIsInTheAppsLanguage() {
    let value = plan(generatedAt: 1_795_226_400, language: "de")
    #expect(
      ConPawsComplicationSpeech.staleNotice(value, now: at(1_795_273_200))
        == "Dieser Plan ist möglicherweise nicht aktuell. Öffne ConPaws, um nach Änderungen zu sehen."
    )
  }

  /// The countdown card shows a name, a date and a countdown worked out on
  /// the watch, so it waits a week, as the Watch app's countdown screen
  /// does, before it says the plan may be out of date.
  @Test func aCountdownsNoticeWaitsAWeek() {
    let generatedAt: TimeInterval = 1_795_226_400 // Fri 20 Nov 2026, 20:00
    let value = plan(generatedAt: generatedAt, convention: convention)
    #expect(ConPawsComplicationSpeech.staleNotice(value, now: at(generatedAt + 3_600)) == nil)
    #expect(ConPawsComplicationSpeech.staleNotice(value, now: at(generatedAt + 7 * 86_400 - 1)) == nil)
    #expect(ConPawsComplicationSpeech.staleNotice(value, now: at(generatedAt + 7 * 86_400)) != nil)
  }

  /// With no convention there is no plan to be out of date.
  @Test func staleNoticeNeedsAPlan() {
    let empty = ConPawsSnapshot(
      schemaVersion: 2,
      generatedAtMs: 1_795_226_400_000,
      localeIdentifier: "en",
      conventions: []
    )
    #expect(ConPawsComplicationSpeech.staleNotice(empty, now: at(1_795_273_200)) == nil)
  }

  /// Inside the final hour the timeline has an entry every minute, so the
  /// spoken minutes hold from one entry to the next.
  @Test func leaveCountdownHoldsUntilTheNextMinuteEntry() {
    let start = panel.startDate
    let ticks = ConPawsCountdown.leaveChangePoints(from: at(1_795_203_000), to: start, limit: 64)
    for (entry, next) in zip(ticks, ticks.dropFirst()) {
      #expect(
        ConPawsComplicationSpeech.leaveCountdown(from: entry, to: start, strings: .english)
          == ConPawsComplicationSpeech.leaveCountdown(
            from: next.addingTimeInterval(-1),
            to: start,
            strings: .english
          ),
        "changed between \(entry) and \(next)"
      )
    }
  }
}
