//
//  ComplicationStringsTests.swift
//  ConPaws
//
//  Created by Nathanial Henniges on 2026-11-23.
//  Copyright © 2026 MrDemonWolf, Inc. All rights reserved.
//

import Foundation
import Testing
@testable import ConPawsShared

/// The words only the smaller complication families draw. They live in
/// their own table beside `ConPawsStrings`, so they get the same checks: a
/// table per language, every one translated, and short enough for the slot.
struct ComplicationStringsTests {
  private static let nonEnglish = ConPawsLanguage.allCases.filter { $0 != .en }

  /// Two cases pointing at one table would compile and quietly ship another
  /// language's words.
  @Test(arguments: ConPawsLanguage.allCases)
  func everyLanguageHasItsOwnTable(language: ConPawsLanguage) {
    #expect(ConPawsComplicationStrings.table(for: language).language == language)
    #expect(ConPawsStrings.table(for: language).complication.language == language)
  }

  @Test(arguments: nonEnglish)
  func everyLanguageIsTranslated(language: ConPawsLanguage) {
    let english = ConPawsComplicationStrings.table(for: .en)
    let strings = ConPawsComplicationStrings.table(for: language)
    #expect(strings.inlineNoPicks != english.inlineNoPicks)
    #expect(strings.inlineFinished != english.inlineFinished)
    #expect(strings.partialPlan != english.partialPlan)
  }

  @Test(arguments: ConPawsLanguage.allCases)
  func emptyCardsCanBeOpenedOnWatch(language: ConPawsLanguage) throws {
    let strings = ConPawsStrings.table(for: language)
    let locale = Locale(identifier: language.rawValue)
    let now = FaceFixture.local(21, 12)
    let empty = ConPawsComplicationProjection(snapshot: .empty(localeIdentifier: language.rawValue), now: now)
    let noPicks = FaceFixture.projection([], at: now)
    for (card, title) in [(empty, strings.noConventionComplication), (noPicks, strings.noPicksTitle)] {
      let status = try #require(card.status(strings: strings))
      #expect(status.title == title)
      #expect(status.detail == strings.noConventionTitle)
      #expect(status.detail.contains("ConPaws"))
      let lines = ConPawsComplicationFace.inline(card, strings: strings, locale: locale, redacted: true).lines
      #expect(lines.first == title)
      #expect(Set(lines).count == lines.count)
      let shortest = try #require(lines.last)
      #expect(shortest.count <= 18)
      #expect((lines + [status.detail]).allSatisfy { !$0.contains("iPhone") })
    }
  }

  /// The inline slot above the time on a 41 mm face holds about this many characters.
  @Test(arguments: ConPawsLanguage.allCases)
  func inlineStatusFitsTheSlot(language: ConPawsLanguage) {
    let strings = ConPawsComplicationStrings.table(for: language)
    let full = ConPawsStrings.table(for: language)
    #expect((1...18).contains(strings.partialPlan.count))
    for (short, heading) in [
      (strings.inlineNoPicks, full.noPicksTitle),
      (strings.inlineFinished, full.finishedComplication),
    ] {
      #expect(short.isEmpty == false)
      #expect(short.count <= 18, "\(language): \(short) is too long for the inline slot")
      #expect(short.count <= heading.count, "\(language): \(short) is no shorter than \(heading)")
    }
  }
}
