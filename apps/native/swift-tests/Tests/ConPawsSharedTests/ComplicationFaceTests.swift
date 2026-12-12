//
//  ComplicationFaceTests.swift
//  ConPaws
//
//  Created by Nathanial Henniges on 2026-11-23.
//  Copyright © 2026 MrDemonWolf, Inc. All rights reserved.
//

import Foundation
import Testing
@testable import ConPawsShared

/// What the circular, corner and inline complications draw for each state.
/// Each is a small slice of the rectangular card: a countdown ring where the
/// timeline moves it, a clock time where nothing would move it, and the
/// room only while the face is not redacted.
struct ComplicationFaceTests {
  private typealias Face = ConPawsComplicationFace
  private let strings = ConPawsStrings.english
  private let locale = FaceFixture.english

  private let talk = FaceFixture.event("Talk", from: FaceFixture.local(21, 16), room: "Hall B")
  private let openPlay = FaceFixture.event("Open Play", from: FaceFixture.local(21, 13), room: "Lounge")
  private let sundayBrunch = FaceFixture.event("Brunch", from: FaceFixture.local(22, 10))

  private func time(_ date: Date) -> String {
    ConPawsFormat.time(date, in: FaceFixture.convention(), locale: locale)
  }

  @Test func partialSyncCannotAnnounceAnEmptyOrFinishedPlan() throws {
    let now = FaceFixture.local(21, 14)
    let past = FaceFixture.event("Talk", from: FaceFixture.local(21, 9), until: FaceFixture.local(21, 10))
    let ended = FaceFixture.convention([past], until: FaceFixture.local(21, 12))
    let cases: [[ConPawsConventionSnapshot]] = [
      [], [FaceFixture.convention()], [FaceFixture.convention([past])], [ended],
    ]
    for conventions in cases {
      var snapshot = FaceFixture.snapshot(conventions, generatedAt: now)
      snapshot.savedPlanTruncated = true
      let card = ConPawsComplicationProjection(snapshot: snapshot, now: now)
      let status = try #require(card.status(strings: strings))
      #expect(card.link == .home)
      #expect(status.title == "Partial plan")
      #expect(status.detail == strings.openOnIphone)
      #expect(Face.circular(card, strings: strings, locale: locale) == .glyph(.symbol("iphone")))
      for redacted in [true, false] {
        let inline = Face.inline(card, strings: strings, locale: locale, redacted: redacted)
        #expect(inline.lines == [status.title])
        #expect(inline.symbol == "iphone")
        #expect(Face.bezel(card, strings: strings, redacted: redacted)?.text == status.title)
        let corner = Face.corner(card, strings: strings, locale: locale, redacted: redacted)
        #expect(corner.label == .text(status.title, isPrivate: false))
        let spoken = ConPawsComplicationSpeech.summary(
          card, strings: strings, locale: locale, redacted: redacted, stale: nil)
        #expect(spoken == ConPawsComplicationSpeech.status(status))
      }
    }
  }

  @Test func shortenedPlanKeepsKnownPicksAndStopsAtTheLastKnownEnd() {
    let start = FaceFixture.local(21, 16)
    let end = FaceFixture.local(21, 17)
    let now = FaceFixture.local(21, 15)
    let event = FaceFixture.event("Talk", from: start, until: end)
    var snapshot = FaceFixture.snapshot([FaceFixture.convention([event])], generatedAt: now)
    snapshot.savedPlanTruncated = true
    let before = ConPawsComplicationProjection(snapshot: snapshot, now: now)
    #expect(before.nextEvent == event)
    #expect(ConPawsComplicationProjection(snapshot: snapshot, now: start).activeEvent == event)
    #expect(ConPawsComplicationTimeline.plan(snapshot: snapshot, now: now).contains { $0.date == end })
    let after = ConPawsComplicationProjection(snapshot: snapshot, now: end)
    #expect(after.status(strings: strings)?.title == "Partial plan")
    #expect(after.isStale)
    #expect(Face.inline(after, strings: strings, locale: locale, redacted: false).symbol == Face.staleSymbol)
  }

  // MARK: Circular

  /// The week before a convention fills the ring; the centre is the wait as
  /// a number over its unit, the same ladder the card words.
  @Test func circularCountsDownToTheConventionOnAWeekLongRing() {
    let card = FaceFixture.projection([], at: FaceFixture.local(17, 9))
    let expected = Face.Circular.ring(
      progress: 1 - 63.0 / 168.0,
      count: .init(value: "3", unit: "d", text: "3d")
    )
    #expect(Face.circular(card, strings: strings, locale: locale) == expected)
  }

  @Test(arguments: [
    (FaceFixture.local(19, 23, 20), "<1", "h", "<1h"), // the final hour: never minutes
    (FaceFixture.local(19, 18), "6", "h", "6h"),
    (FaceFixture.local(19, 0), "1", "d", "1d"), // tomorrow
    (FaceFixture.local(1, 9, month: 9), "2", "mo", "2mo"),
  ])
  func circularUsesTheCardsLadder(now: Date, value: String, unit: String, text: String) throws {
    let card = FaceFixture.projection([], at: now)
    guard case .ring(_, let count) = Face.circular(card, strings: strings, locale: locale) else {
      Issue.record("expected a ring")
      return
    }
    #expect(count == .init(value: value, unit: unit, text: text))
  }

  @Test func circularRingIsEmptyMoreThanAWeekOut() {
    let card = FaceFixture.projection([], at: FaceFixture.local(1, 9, month: 9))
    guard case .ring(let progress, _) = Face.circular(card, strings: strings, locale: locale) else {
      Issue.record("expected a ring")
      return
    }
    #expect(progress == 0)
  }

  /// The leave window's ring fills from the reminder to the start, a minute
  /// at a time, which is how often the timeline redraws it.
  @Test func circularLeaveRingFillsOverTheReminderWindow() {
    let card = FaceFixture.projection([FaceFixture.meetup], at: FaceFixture.local(21, 13, 42))
    let expected = Face.Circular.ring(
      progress: 0.4,
      count: .init(value: "18", unit: "min", text: "18 min")
    )
    #expect(Face.circular(card, strings: strings, locale: locale) == expected)
  }

  @Test func circularLeaveCountsInTheAppsLanguage() {
    let card = FaceFixture.projection([FaceFixture.meetup], at: FaceFixture.local(21, 13, 42))
    guard case .ring(_, let count) = Face.circular(card, strings: .resolve("uk"), locale: locale) else {
      Issue.record("expected a ring")
      return
    }
    #expect(count == .init(value: "18", unit: "хв", text: "18 хв"))
  }

  /// Nothing redraws an up-next card between its state changes, so it shows
  /// when the panel starts, never a countdown that would sit there stale.
  @Test func circularShowsTheNextPanelsClockTime() {
    let card = FaceFixture.projection([talk], at: FaceFixture.local(21, 12))
    #expect(Face.circular(card, strings: strings, locale: locale) == .stack(.mark, value: "4:00", detail: "PM"))
    #expect(
      Face.circular(card, strings: .resolve("de"), locale: FaceFixture.german)
        == .stack(.mark, value: "16:00", detail: nil)
    )
  }

  @Test func circularNamesTheDayOfAPanelOnAnotherDay() {
    let card = FaceFixture.projection([sundayBrunch], at: FaceFixture.local(21, 20))
    #expect(
      Face.circular(card, strings: strings, locale: locale)
        == .stack(.mark, value: "10:00", detail: "Sun AM")
    )
  }

  /// A running panel with a published end fills a ring the system animates,
  /// because no timeline entry would move it; the centre is when it ends.
  @Test func circularFillsARunningPanelsRingTowardItsEnd() {
    let card = FaceFixture.projection([FaceFixture.artJam], at: FaceFixture.local(21, 13, 30))
    #expect(
      Face.circular(card, strings: strings, locale: locale)
        == .panelRing(
          FaceFixture.local(21, 13)...FaceFixture.local(21, 14, 30),
          end: .init(digits: "2:30", period: "PM")
        )
    )
  }

  /// Without a published end there is no end to fill toward, and none is
  /// invented: the card says it is on now and when it started. "Now" is the
  /// value, not the glyph, so a circle with no room for the mark keeps it.
  @Test func circularRunningPanelWithoutAnEndSaysNow() {
    let now = FaceFixture.local(21, 13, 30)
    let card = FaceFixture.projection([openPlay], at: now)
    #expect(
      Face.circular(card, strings: strings, locale: locale)
        == .stack(.mark, value: "Now", detail: time(openPlay.startDate))
    )
    let stale = FaceFixture.projection([openPlay], at: now, generatedAt: now.addingTimeInterval(-7_200))
    #expect(
      Face.circular(stale, strings: strings, locale: locale)
        == .stack(.symbol(Face.staleSymbol), value: "Now", detail: time(openPlay.startDate))
    )
  }

  @Test(arguments: [
    (13.0, 13.0), // no length
    (13.0, 12.0), // ends before it starts
  ])
  func aPanelThatEndsBeforeItStartsHasNoRing(startHour: Double, endHour: Double) {
    let panel = FaceFixture.event(
      "Bad",
      from: FaceFixture.local(21, 0).addingTimeInterval(startHour * 3_600),
      until: FaceFixture.local(21, 0).addingTimeInterval(endHour * 3_600)
    )
    #expect(Face.publishedInterval(of: panel) == nil)
  }

  @Test func circularStatusIsTheMark() {
    let card = FaceFixture.projection([], at: FaceFixture.local(21, 12))
    #expect(Face.circular(card, strings: strings, locale: locale) == .glyph(.mark))
  }

  /// An old plan swaps the top of the circle (or the ring) for the stale
  /// symbol and keeps the number, as the card keeps its countdown.
  @Test func circularFlagsAStalePlanAndKeepsTheCount() {
    let now = FaceFixture.local(21, 13, 42)
    let card = FaceFixture.projection([FaceFixture.meetup], at: now, generatedAt: now.addingTimeInterval(-7_200))
    #expect(
      Face.circular(card, strings: strings, locale: locale)
        == .stack(.symbol(Face.staleSymbol), value: "18", detail: "min")
    )
    let status = FaceFixture.projection([], at: now, generatedAt: now.addingTimeInterval(-7_200))
    #expect(Face.circular(status, strings: strings, locale: locale) == .glyph(.symbol(Face.staleSymbol)))
  }

  // MARK: Circular stack layouts

  /// A glyph over two lines stands 51.5 pt at the default text size, taller
  /// than any circle (44.5 pt on 41 mm, 50 pt on 45 mm), so the circle falls
  /// back to its second layout. The mark only decorates and gives way; the
  /// stale symbol moves to the front of the detail line.
  @Test func aStackTooTallForTheCircleDropsOnlyTheMark() {
    #expect(
      Face.stackLayouts(.mark, value: "4:00", detail: "PM") == [
        .init(glyph: .mark, value: "4:00", detail: "PM", flag: nil),
        .init(glyph: nil, value: "4:00", detail: "PM", flag: nil),
      ]
    )
    #expect(
      Face.stackLayouts(.symbol(Face.staleSymbol), value: "18", detail: "min") == [
        .init(glyph: .symbol(Face.staleSymbol), value: "18", detail: "min", flag: nil),
        .init(glyph: nil, value: "18", detail: "min", flag: Face.staleSymbol),
      ]
    )
  }

  /// Two lines fit every circle, so without a detail the glyph always stays.
  @Test func aStackWithoutADetailKeepsItsGlyph() {
    #expect(
      Face.stackLayouts(.symbol(Face.staleSymbol), value: "16:00", detail: nil)
        == [.init(glyph: .symbol(Face.staleSymbol), value: "16:00", detail: nil, flag: nil)]
    )
  }

  /// Whichever layout the circle can fit, an old plan never draws like a
  /// current one: every stacked state keeps the stale symbol in each layout.
  @Test(arguments: [
    FaceFixture.local(17, 9), // coming up, from a plan over a week old
    FaceFixture.local(21, 12), // up next
    FaceFixture.local(21, 13, 42), // leave
    FaceFixture.local(21, 14, 40), // happening now, toward a published end
  ])
  func aStalePlanIsFlaggedInEveryCircleLayout(now: Date) {
    let card = FaceFixture.projection(
      [FaceFixture.artJam, FaceFixture.meetup],
      at: now,
      generatedAt: now.addingTimeInterval(-8 * 86_400)
    )
    guard case .stack(let glyph, let value, let detail) = Face.circular(card, strings: strings, locale: locale) else {
      Issue.record("expected a stack")
      return
    }
    for layout in Face.stackLayouts(glyph, value: value, detail: detail) {
      #expect(layout.glyph == .symbol(Face.staleSymbol) || layout.flag == Face.staleSymbol, "\(layout)")
    }
  }

  // MARK: Circular bezel

  /// The Infograph top slot draws a label along the bezel: the panel's name
  /// and room while they may be shown, nothing wrist down.
  @Test func bezelNamesThePanelUntilTheFaceIsRedacted() {
    let card = FaceFixture.projection([FaceFixture.meetup], at: FaceFixture.local(21, 13, 42))
    #expect(
      Face.bezel(card, strings: strings, redacted: false) == .init(text: "Fursuit Meetup · Hall A", isPrivate: true)
    )
    #expect(Face.bezel(card, strings: strings, redacted: true) == nil)
  }

  @Test func bezelNamesTheConventionOrTheStatus() {
    let countdown = FaceFixture.projection([], at: FaceFixture.local(17, 9))
    #expect(Face.bezel(countdown, strings: strings, redacted: true) == .init(text: "FurCon", isPrivate: false))
    let status = FaceFixture.projection([], at: FaceFixture.local(21, 12))
    #expect(
      Face.bezel(status, strings: strings, redacted: true) == .init(text: "No panels picked", isPrivate: false)
    )
  }

  // MARK: Corner

  @Test func cornerCountsDownWithACurvedGauge() {
    let countdown = FaceFixture.projection([], at: FaceFixture.local(17, 9))
    #expect(
      Face.corner(countdown, strings: strings, locale: locale, redacted: false)
        == .init(content: .text(["3d"]), label: .gauge(1 - 63.0 / 168.0), isStale: false)
    )
    let leave = FaceFixture.projection([FaceFixture.meetup], at: FaceFixture.local(21, 13, 42))
    #expect(
      Face.corner(leave, strings: strings, locale: locale, redacted: false)
        == .init(content: .text(["18 min"]), label: .gauge(0.4), isStale: false)
    )
  }

  @Test func cornerShowsTheNextPanelsTimeAndRoom() {
    let card = FaceFixture.projection([talk], at: FaceFixture.local(21, 12))
    let content = Face.Corner.Content.text([time(talk.startDate), "4:00"])
    #expect(
      Face.corner(card, strings: strings, locale: locale, redacted: false)
        == .init(content: content, label: .text("Hall B", isPrivate: true), isStale: false)
    )
    #expect(
      Face.corner(card, strings: strings, locale: locale, redacted: true)
        == .init(content: content, label: .text("UP NEXT", isPrivate: false), isStale: false)
    )
  }

  /// On a 24-hour clock the time has no period to drop, so it is offered
  /// once, not twice.
  @Test func cornerOffersEachLineOnce() throws {
    let german = ConPawsStrings.resolve("de")
    let next = FaceFixture.projection([talk], at: FaceFixture.local(21, 12))
    #expect(
      Face.corner(next, strings: german, locale: FaceFixture.german, redacted: false).content
        == .text(["16:00"])
    )
    let running = FaceFixture.projection([FaceFixture.artJam], at: FaceFixture.local(21, 13, 30))
    #expect(
      Face.corner(running, strings: german, locale: FaceFixture.german, redacted: false).content
        == .text(["BIS 14:30", "14:30"])
    )
  }

  @Test func cornerKeepsTheDayOfAPanelOnAnotherDay() {
    let card = FaceFixture.projection([sundayBrunch], at: FaceFixture.local(21, 20))
    #expect(
      Face.corner(card, strings: strings, locale: locale, redacted: false).content
        == .text(["Sun \(time(sundayBrunch.startDate))", "Sun 10:00"])
    )
  }

  @Test func cornerFillsARunningPanelTowardItsEnd() throws {
    let card = FaceFixture.projection([FaceFixture.artJam], at: FaceFixture.local(21, 13, 30))
    let end = try #require(FaceFixture.artJam.endDate)
    let until = FaceFixture.artJam.currentTimingLabel(timeZone: FaceFixture.zone, locale: locale, strings: strings)
    #expect(
      Face.corner(card, strings: strings, locale: locale, redacted: false)
        == .init(
          content: .text([until, time(end), "2:30"]),
          label: .panel(FaceFixture.local(21, 13)...end),
          isStale: false
        )
    )
  }

  @Test func cornerRunningPanelWithoutAnEndShowsItsStartAndRoom() {
    let card = FaceFixture.projection([openPlay], at: FaceFixture.local(21, 13, 30))
    let content = Face.Corner.Content.text([time(openPlay.startDate), "1:00"])
    #expect(
      Face.corner(card, strings: strings, locale: locale, redacted: false)
        == .init(content: content, label: .text("Lounge", isPrivate: true), isStale: false)
    )
    #expect(
      Face.corner(card, strings: strings, locale: locale, redacted: true)
        == .init(content: content, label: .text("NOW", isPrivate: false), isStale: false)
    )
  }

  @Test func cornerStatusIsTheMarkAndFlagsAStalePlan() {
    let now = FaceFixture.local(21, 12)
    let fresh = FaceFixture.projection([], at: now)
    #expect(
      Face.corner(fresh, strings: strings, locale: locale, redacted: false)
        == .init(content: .glyph(.mark), label: .empty, isStale: false)
    )
    let stale = FaceFixture.projection([], at: now, generatedAt: now.addingTimeInterval(-7_200))
    #expect(Face.corner(stale, strings: strings, locale: locale, redacted: false).isStale)
  }

  // MARK: Inline

  @Test func inlineCountsDownToTheConvention() {
    let card = FaceFixture.projection([], at: FaceFixture.local(17, 9))
    #expect(
      Face.inline(card, strings: strings, locale: locale, redacted: false)
        == .init(symbol: "calendar", lines: ["In 3 days · FurCon", "In 3 days"])
    )
  }

  /// Longest first: the face shows the first line that fits its slot.
  @Test func inlineLeaveLinesShortenWithoutLosingTheCount() {
    let card = FaceFixture.projection([FaceFixture.meetup], at: FaceFixture.local(21, 13, 42))
    #expect(
      Face.inline(card, strings: strings, locale: locale, redacted: false)
        == .init(symbol: "bell", lines: ["Starts in 18 min · Hall A", "Starts in 18 min", "18 min"])
    )
    #expect(
      Face.inline(card, strings: strings, locale: locale, redacted: true)
        == .init(symbol: "bell", lines: ["Starts in 18 min", "18 min"])
    )
  }

  @Test func inlineNextIsTheTimeAndTheRoom() {
    let card = FaceFixture.projection([talk], at: FaceFixture.local(21, 12))
    let start = time(talk.startDate)
    #expect(
      Face.inline(card, strings: strings, locale: locale, redacted: false)
        == .init(symbol: "clock", lines: ["\(start) · Hall B", start])
    )
    #expect(
      Face.inline(card, strings: strings, locale: locale, redacted: true)
        == .init(symbol: "clock", lines: [start])
    )
  }

  @Test func inlineRunningPanelSaysUntilOrNow() {
    let withEnd = FaceFixture.projection([FaceFixture.artJam], at: FaceFixture.local(21, 13, 30))
    let until = FaceFixture.artJam.currentTimingLabel(timeZone: FaceFixture.zone, locale: locale, strings: strings)
    #expect(
      Face.inline(withEnd, strings: strings, locale: locale, redacted: false)
        == .init(symbol: "clock", lines: ["\(until) · Studio B", until])
    )
    let open = FaceFixture.projection([openPlay], at: FaceFixture.local(21, 13, 30))
    #expect(
      Face.inline(open, strings: strings, locale: locale, redacted: true)
        == .init(symbol: "clock", lines: ["Now"])
    )
  }

  /// Longer status headings fall back to a few words when the slot is narrow.
  @Test func inlineStatusIsItsTitleThenAShortLineAndAStalePlanSwapsTheSymbol() {
    let now = FaceFixture.local(21, 12)
    let fresh = FaceFixture.projection([], at: now)
    #expect(
      Face.inline(fresh, strings: strings, locale: locale, redacted: false)
        == .init(symbol: nil, lines: ["No panels picked", "No panels yet"])
    )
    let finished = FaceFixture.projection([FaceFixture.artJam], at: FaceFixture.local(21, 15))
    #expect(
      Face.inline(finished, strings: strings, locale: locale, redacted: false)
        == .init(symbol: nil, lines: ["No more panels today", "Done for today"])
    )
    let noPlan = ConPawsComplicationProjection(snapshot: .empty(localeIdentifier: "en"), now: now)
    #expect(
      Face.inline(noPlan, strings: strings, locale: locale, redacted: false)
        == .init(symbol: nil, lines: ["No plan yet"])
    )
    let stale = FaceFixture.projection([talk], at: now, generatedAt: now.addingTimeInterval(-7_200))
    #expect(Face.inline(stale, strings: strings, locale: locale, redacted: false).symbol == Face.staleSymbol)
  }

  // MARK: Privacy

  /// Wrist down, no family may draw a panel's title or room, in any state.
  @Test(arguments: [
    FaceFixture.local(17, 9), // coming up
    FaceFixture.local(21, 12), // up next
    FaceFixture.local(21, 13, 20), // up next, Art Jam running
    FaceFixture.local(21, 13, 42), // leave
    FaceFixture.local(21, 14, 40), // happening now
    FaceFixture.local(25, 12), // ended
  ])
  func aRedactedFaceDrawsNoTitleOrRoom(now: Date) {
    let card = FaceFixture.projection([FaceFixture.artJam, FaceFixture.meetup], at: now)
    var drawn = Face.inline(card, strings: strings, locale: locale, redacted: true).lines
    let corner = Face.corner(card, strings: strings, locale: locale, redacted: true)
    if case .text(let lines) = corner.content { drawn += lines }
    if case .text(let label, _) = corner.label { drawn.append(label) }
    if let bezel = Face.bezel(card, strings: strings, redacted: true) { drawn.append(bezel.text) }
    for line in drawn {
      for secret in ["Art Jam", "Fursuit Meetup", "Hall A", "Studio B", "Center"] {
        #expect(line.contains(secret) == false, "\(line) names \(secret)")
      }
    }
  }

  // MARK: Compact units

  /// The circle stacks a count's number over its unit, so every compact
  /// format must put the number first, once, and leave a unit short enough
  /// to sit under it on a 41 mm circle.
  @Test(arguments: ConPawsLanguage.allCases)
  func everyCompactFormatSplitsIntoANumberAndAShortUnit(language: ConPawsLanguage) {
    let strings = ConPawsStrings.table(for: language)
    let formats = [
      strings.compactMinutesFormat,
      strings.compactHoursFormat,
      strings.compactDaysFormat,
      strings.compactMonthsFormat,
    ]
    for format in formats {
      #expect(format.hasPrefix("%@"), "\(language): \(format)")
      #expect(format.components(separatedBy: "%@").count == 2, "\(language): \(format)")
      let count = Face.Count(value: "12", format: format, strings: strings)
      #expect(count.text == strings.text(format, "12"))
      #expect(count.unit.isEmpty == false, "\(language): \(format)")
      #expect(count.unit.count <= 5, "\(language): \(count.unit) is too wide for the circle")
    }
  }

  @Test(arguments: [
    ("en_US", "2:00", "PM"),
    ("ja-JP-u-hc-h12", "2:00", "午後"), // the period comes first
    ("ko-KR", "2:00", "오후"),
    ("de_DE", "14:00", ""),
    ("en-US-u-hc-h23", "14:00", ""), // the app's 24-hour setting
  ])
  func clockSplitsTheDigitsFromTheDayPeriod(identifier: String, digits: String, period: String) {
    let clock = Face.clock(FaceFixture.local(21, 14), timeZone: FaceFixture.zone, locale: Locale(identifier: identifier))
    #expect(clock == .init(digits: digits, period: period))
  }
}
