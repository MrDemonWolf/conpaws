//
//  TapResultTests.swift
//  ConPaws
//
//  Created by Nathanial Henniges on 2026-11-23.
//  Copyright © 2026 MrDemonWolf, Inc. All rights reserved.
//

import Foundation
import Testing
@testable import ConPawsShared

/// What the Watch makes of a tap once the phone has answered: the outcome the
/// phone reports beside each handled id, the result a snapshot gives a waiting
/// tap, and how long the reason stays under the button.
struct TapResultTests {
  /// 2026-09-04 15:20 UTC, a Friday afternoon at the convention.
  private let now = Date(timeIntervalSince1970: 1_788_535_200)

  // MARK: The phone's outcomes

  @Test func outcomesDecodeAndSurviveTheWatchsReencode() throws {
    let json = payload(outcomes: #"{"a":"superseded","b":"not-allowed","c":"teleported"}"#)
    let decoded = try JSONDecoder().decode(ConPawsSnapshot.self, from: Data(json.utf8))
    #expect(decoded.commandOutcomes?[commandID: "a"] == .superseded)
    #expect(decoded.commandOutcomes?[commandID: "b"] == .notAllowed)
    // A value from a newer phone app reads as no outcome, not as a failure.
    #expect(decoded.commandOutcomes?[commandID: "c"] == nil)

    let filtered = decoded.filteringInvalidRecords()
    let stored = try JSONEncoder().encode(filtered)
    let reread = try JSONDecoder().decode(ConPawsSnapshot.self, from: stored)
    #expect(reread.commandOutcomes == ConPawsCommandOutcomes(["a": .superseded, "b": .notAllowed]))
    #expect(reread.handledCommandIds == ["a", "b", "c"])
  }

  @Test(arguments: [#""nonsense""#, "[1,2]", #"{"a":3}"#, "42"])
  func aMalformedOutcomeListNeverCostsTheSchedule(outcomes: String) throws {
    let decoded = try JSONDecoder().decode(ConPawsSnapshot.self, from: Data(payload(outcomes: outcomes).utf8))
    #expect(decoded.conventions.count == 1)
    #expect(decoded.handledCommandIds == ["a", "b", "c"])
    #expect(decoded.commandOutcomes?[commandID: "a"] == nil)
  }

  @Test func olderPayloadsHaveNoOutcomes() throws {
    let json = #"{"schemaVersion":2,"generatedAtMs":0,"localeIdentifier":"en","conventions":[],"handledCommandIds":["a"]}"#
    let decoded = try JSONDecoder().decode(ConPawsSnapshot.self, from: Data(json.utf8))
    #expect(decoded.commandOutcomes == nil)
  }

  // MARK: What a snapshot makes of a waiting tap

  @Test(arguments: [
    (ConPawsWatchCommandOutcome.superseded, ConPawsWatchTapDecline.changedOnIphone),
    (.applied, .changedOnIphone),
    (.unchanged, .changedOnIphone),
    (.cancelled, .cancelled),
    (.removed, .offSchedule),
    (.missing, .offSchedule),
    (.notAllowed, .addOnIphone),
    (.expired, .tooOld),
    (.failed, .failed),
  ])
  func aDeclinedTapSaysWhy(outcome: ConPawsWatchCommandOutcome, decline: ConPawsWatchTapDecline) {
    let tap = command(.save, event: "option", id: "c1")
    let snapshot = snapshot(saved: [], handled: ["c1": outcome])
    #expect(tap.result(shown: snapshot, receipts: snapshot) == .declined(decline))
  }

  @Test func aTapListedWithoutAnOutcomeIsDeclinedForNoGivenReason() {
    // An iPhone app from before outcomes were sent.
    let tap = command(.remove, event: "saved", id: "c1")
    var snapshot = snapshot(saved: ["saved"], handled: [:])
    snapshot.handledCommandIds = ["c1"]
    #expect(tap.result(shown: snapshot, receipts: snapshot) == .declined(.unknown))
  }

  @Test(arguments: [ConPawsWatchCommandOutcome.applied, .superseded, .failed])
  func aSnapshotThatShowsTheChangeIsALanding(outcome: ConPawsWatchCommandOutcome) {
    // Whatever the phone reported, the plan now holds what the tap asked
    // for: the phone made the change, or the wearer made it there first.
    let save = command(.save, event: "panel", id: "c1")
    let remove = command(.remove, event: "gone", id: "c2")
    let snapshot = snapshot(saved: ["panel"], handled: ["c1": outcome, "c2": outcome])
    #expect(save.result(shown: snapshot, receipts: snapshot) == .landed)
    #expect(remove.result(shown: snapshot, receipts: snapshot) == .landed)
  }

  @Test func aTapTheSnapshotNeitherShowsNorListsIsStillWaiting() {
    let tap = command(.save, event: "option", id: "c1")
    let snapshot = snapshot(saved: [], handled: ["other": .applied])
    #expect(tap.result(shown: snapshot, receipts: snapshot) == nil)
  }

  @Test func aRemoveOnAWithdrawnPanelLandsOnlyOnceItLeavesTheList() {
    let tap = command(.remove, event: "cancelled", id: "c1")
    var snapshot = snapshot(saved: [], handled: [:])
    snapshot = withWithdrawn(snapshot, "cancelled")
    #expect(tap.result(shown: snapshot, receipts: snapshot) == nil)
    #expect(tap.result(shown: self.snapshot(saved: [], handled: [:]), receipts: snapshot) == .landed)
  }

  @Test func aWithdrawalAgingOutAtLocalMidnightCannotConfirmAnOfflineRemoval() throws {
    // 23:50 to 00:20 in Tokyo, still the same UTC day. The phone omits
    // yesterday's ended withdrawals even if they are still saved.
    let tap = command(.remove, event: "cancelled", id: "tap", sentAt: now.addingTimeInterval(-1_800))
    let waiting = table(tap)
    let stored = try JSONEncoder().encode(snapshot(saved: [], handled: [:], zone: "Asia/Tokyo"))
    let shown = try JSONDecoder().decode(ConPawsSnapshot.self, from: stored)
    #expect(!tap.isSettled(by: shown))
    #expect(ConPawsPendingCommands.settling(waiting, by: shown, at: now).pending == waiting)

    let failed = snapshot(saved: [], handled: ["tap": .failed], zone: "Asia/Tokyo")
    #expect(tap.result(shown: failed, receipts: failed) == .declined(.failed))
    let older = snapshot(saved: [], handled: ["tap": .superseded])
    let replay = ConPawsPendingCommands.settling(waiting, byReceiptsIn: older, shown: shown)
    #expect(replay.results == ["cancelled": .declined(.changedOnIphone)])

    let applied = snapshot(saved: [], handled: ["tap": .applied], zone: "Asia/Tokyo")
    #expect(tap.result(shown: applied, receipts: applied) == .acknowledged)
    let offered = snapshot(saved: [], handled: [:], options: ["cancelled"], zone: "Asia/Tokyo")
    #expect(tap.result(shown: offered, receipts: offered) == .landed)
    let sameDay = snapshot(saved: [], handled: [:])
    #expect(tap.result(shown: sameDay, receipts: sameDay) == .landed)
  }

  @Test func droppingAnEndedConventionCannotConfirmARemoval() {
    let tap = ConPawsWatchCommand(action: .remove, eventID: "panel", conventionID: "ended",
      sentAt: now, id: "tap")
    let shown = snapshot(saved: [], handled: [:])
    #expect(!tap.isSettled(by: shown))
    let failed = snapshot(saved: [], handled: ["tap": .failed])
    #expect(tap.result(shown: failed, receipts: failed) == .declined(.failed))
  }

  @Test func aTruncatedPlanCannotConfirmRemovalByOmissionEvenAfterRelaunch() throws {
    let raw = #"{"schemaVersion":2,"generatedAtMs":100,"localeIdentifier":"en","conventions":[],"savedPlanTruncated":true}"#
    let incoming = try JSONDecoder().decode(ConPawsSnapshot.self, from: Data(raw.utf8))
    let stored = try JSONEncoder().encode(incoming.filteringInvalidRecords())
    let partial = try JSONDecoder().decode(ConPawsSnapshot.self, from: stored)
    let remove = command(.remove, event: "panel", id: "tap")
    let waiting = table(remove)
    #expect(partial.savedPlanTruncated == true)
    #expect(!remove.isSettled(by: .empty))
    #expect(!remove.isSettled(by: partial))
    let settlement = ConPawsPendingCommands.settling(waiting, by: partial, at: now)
    #expect(settlement.pending == waiting)
    #expect(settlement.results.isEmpty)

    let older = snapshot(saved: [], handled: ["tap": .failed])
    let rejected = ConPawsPendingCommands.settling(waiting, byReceiptsIn: older, shown: partial)
    #expect(rejected.pending.isEmpty)
    #expect(rejected.results == ["panel": .declined(.failed)])
    let full = snapshot(saved: [], handled: [:])
    #expect(remove.result(shown: full, receipts: full) == .landed)
  }

  @Test func aReceiptWithoutVisibleStateEndsTheWaitSilently() {
    var partial = snapshot(saved: [], handled: ["a": .applied, "b": .unchanged, "c": .superseded])
    partial.savedPlanTruncated = true
    let actions = table(command(.remove, event: "one", id: "a"), command(.save, event: "two", id: "b"))
    let handled = ConPawsPendingCommands.settling(actions, by: partial, at: now)
    #expect(handled.pending.isEmpty)
    #expect(handled.results == ["one": .acknowledged, "two": .acknowledged])
    #expect(ConPawsWatchTapLog.haptic(for: handled.results.values) == nil)
    #expect(ConPawsWatchTapLog.announcedDecline(in: handled.results) == nil)
    let declined = command(.remove, event: "three", id: "c")
    #expect(declined.result(shown: partial, receipts: partial) == .declined(.changedOnIphone))
  }

  @Test func aPartialPlanStillSettlesRowsItExplicitlyShows() {
    var partial = snapshot(saved: ["saved", ""], handled: [:], options: ["option"])
    partial = withWithdrawn(partial, "withdrawn").filteringInvalidRecords()
    #expect(partial.savedPlanTruncated == true)
    let actions = table(command(.save, event: "saved", id: "a"),
      command(.remove, event: "option", id: "b"), command(.remove, event: "withdrawn", id: "c"))
    let result = ConPawsPendingCommands.settling(actions, by: partial, at: now)
    #expect(result.results == ["saved": .landed, "option": .landed])
    #expect(Set(result.pending.keys) == ["withdrawn"])
  }

  // MARK: Settling the pending table

  @Test func settlingSaysWhatBecameOfEachTap() {
    let landed = command(.save, event: "saved", id: "landed")
    let declined = command(.remove, event: "kept", id: "declined")
    let expired = command(.save, event: "late", id: "expired", sentAt: now.addingTimeInterval(-86_401))
    let waiting = command(.save, event: "unsaved", id: "waiting")
    let pending = table(landed, declined, expired, waiting)
    let snapshot = snapshot(saved: ["saved", "kept"], handled: ["declined": .superseded])

    let settlement = ConPawsPendingCommands.settling(pending, by: snapshot, at: now)
    #expect(Set(settlement.pending.keys) == ["unsaved"])
    #expect(
      settlement.results == [
        "saved": .landed,
        "kept": .declined(.changedOnIphone),
        "late": .declined(.tooOld),
      ]
    )
    #expect(settlement.pending == ConPawsPendingCommands.settled(pending, by: snapshot, at: now))
  }

  @Test func anOlderSnapshotsReceiptIsJudgedAgainstTheShownSchedule() {
    // The phone declined c1 and listed it in S1; S2, newer and shown, does
    // not list it. S1 arrives late: its outcome is the reason, and S2 says
    // whether the plan has the change anyway.
    let declined = command(.save, event: "evt", id: "c1")
    let landed = command(.save, event: "kept", id: "c2")
    let waiting = command(.save, event: "other", id: "c3")
    let older = snapshot(saved: [], handled: ["c1": .cancelled, "c2": .applied])
    let shown = snapshot(saved: ["kept"], handled: [:])

    let settlement = ConPawsPendingCommands.settling(
      table(declined, landed, waiting), byReceiptsIn: older, shown: shown
    )
    #expect(settlement.pending == table(waiting))
    #expect(settlement.results == ["evt": .declined(.cancelled), "kept": .landed])
  }

  // MARK: What stays under the button

  @Test func aDeclineShowsUnderItsButtonForTenMinutes() {
    let taps = table(command(.remove, event: "evt", id: "c1"), command(.save, event: "saved", id: "c2"))
    let log = ConPawsWatchTapLog.recording(
      ["evt": .declined(.changedOnIphone), "saved": .landed], of: taps, at: now, in: [:]
    )
    #expect(ConPawsWatchTapLog.decline(for: "evt", action: .remove, in: log, at: now) == .changedOnIphone)
    #expect(
      ConPawsWatchTapLog.decline(
        for: "evt", action: .remove, in: log, at: now.addingTimeInterval(ConPawsWatchTapLog.shownFor - 1)
      ) == .changedOnIphone
    )
    #expect(
      ConPawsWatchTapLog.decline(
        for: "evt", action: .remove, in: log, at: now.addingTimeInterval(ConPawsWatchTapLog.shownFor)
      ) == nil
    )
    // A tap that landed shows its change, not a line.
    #expect(ConPawsWatchTapLog.decline(for: "saved", action: .save, in: log, at: now) == nil)
    #expect(ConPawsWatchTapLog.decline(for: "saved", action: .remove, in: log, at: now) == nil)
    #expect(ConPawsWatchTapLog.decline(for: "other", action: .save, in: log, at: now) == nil)
  }

  @Test func aReasonShowsOnlyUnderTheButtonItWasFor() {
    // Add on a drop-in is declined, and the wearer does as told: adds it on
    // the iPhone. The same screen now offers Remove, and "Not added" under
    // it would contradict the "Saved" above it.
    let taps = table(command(.save, event: "evt", id: "c1"))
    let log = ConPawsWatchTapLog.recording(["evt": .declined(.addOnIphone)], of: taps, at: now, in: [:])
    #expect(ConPawsWatchTapLog.decline(for: "evt", action: .save, in: log, at: now) == .addOnIphone)
    #expect(ConPawsWatchTapLog.decline(for: "evt", action: .remove, in: log, at: now) == nil)
  }

  @Test func aResultWithoutItsTapIsNotRecorded() {
    // Every result comes from settling `pending`; one that does not cannot
    // say which button it belongs under.
    let log = ConPawsWatchTapLog.recording(["evt": .declined(.failed)], of: [:], at: now, in: [:])
    #expect(log.isEmpty)
  }

  @Test func aNewTapOrANewerResultReplacesTheReason() {
    let taps = table(command(.save, event: "evt", id: "c1"))
    var log = ConPawsWatchTapLog.recording(["evt": .declined(.failed)], of: taps, at: now, in: [:])
    #expect(ConPawsWatchTapLog.forgetting("evt", in: log).isEmpty)

    log = ConPawsWatchTapLog.recording(["evt": .landed], of: taps, at: now.addingTimeInterval(5), in: log)
    #expect(ConPawsWatchTapLog.decline(for: "evt", action: .save, in: log, at: now.addingTimeInterval(5)) == nil)
  }

  @Test func recordingDropsReasonsNoLongerShown() {
    let taps = table(command(.save, event: "old", id: "c1"), command(.save, event: "new", id: "c2"))
    let old = ConPawsWatchTapLog.recording(["old": .declined(.tooOld)], of: taps, at: now, in: [:])
    let log = ConPawsWatchTapLog.recording(
      ["new": .declined(.failed)], of: taps, at: now.addingTimeInterval(ConPawsWatchTapLog.shownFor), in: old
    )
    #expect(Set(log.keys) == ["new"])
  }

  @Test(arguments: [
    ([ConPawsWatchTapResult](), ConPawsWatchTapLog.Haptic?.none),
    ([.landed], .success),
    ([.landed, .landed], .success),
    ([.declined(.cancelled)], .failure),
    ([.landed, .declined(.unknown)], .failure),
    // A day-old tap is no longer one the wearer is waiting on: its reason
    // shows under the button, but a buzz hours later would say nothing.
    ([.declined(.tooOld)], nil),
    ([.declined(.tooOld), .landed], .success),
  ])
  func oneBuzzPerSnapshotAndADeclineWins(results: [ConPawsWatchTapResult], haptic: ConPawsWatchTapLog.Haptic?) {
    #expect(ConPawsWatchTapLog.haptic(for: results) == haptic)
  }

  @Test func theAnnouncementNamesADeclineInOrderOfEventID() {
    let results: [String: ConPawsWatchTapResult] = [
      "b": .declined(.failed), "a": .declined(.cancelled), "c": .landed,
    ]
    #expect(ConPawsWatchTapLog.announcedDecline(in: results) == .cancelled)
    #expect(ConPawsWatchTapLog.announcedDecline(in: ["c": .landed]) == nil)
    #expect(ConPawsWatchTapLog.announcedDecline(in: ["a": .declined(.tooOld), "b": .declined(.failed)]) == .failed)
    #expect(ConPawsWatchTapLog.announcedDecline(in: ["a": .declined(.tooOld)]) == nil)
  }

  // MARK: Fixtures

  private func command(
    _ action: ConPawsWatchCommand.Action,
    event: String,
    id: String,
    sentAt: Date? = nil
  ) -> ConPawsWatchCommand {
    ConPawsWatchCommand(action: action, eventID: event, conventionID: "con", sentAt: sentAt ?? now, id: id)
  }

  private func table(_ commands: ConPawsWatchCommand...) -> ConPawsPendingCommands.Table {
    commands.reduce(into: [:]) { table, command in
      table = ConPawsPendingCommands.adding(command, to: table)
    }
  }

  private func event(_ id: String) -> ConPawsEventSnapshot {
    ConPawsEventSnapshot(
      id: id, title: id, startAtMs: now.timeIntervalSince1970 * 1_000, endAtMs: nil,
      location: nil, room: nil, reminderMinutes: nil, ageRating: nil, summary: nil
    )
  }

  private func snapshot(
    saved: [String],
    handled: [String: ConPawsWatchCommandOutcome],
    options: [String]? = nil,
    zone: String = "UTC"
  ) -> ConPawsSnapshot {
    ConPawsSnapshot(
      schemaVersion: 2,
      generatedAtMs: now.timeIntervalSince1970 * 1_000,
      localeIdentifier: "en",
      conventions: [
        ConPawsConventionSnapshot(
          id: "con",
          name: "Convention",
          startAtMs: now.addingTimeInterval(-86_400).timeIntervalSince1970 * 1_000,
          endAtMs: now.addingTimeInterval(86_400).timeIntervalSince1970 * 1_000,
          timeZoneIdentifier: zone,
          dateRangeLabel: "",
          events: saved.map(event),
          options: options?.map(event)
        ),
      ],
      handledCommandIds: handled.isEmpty ? nil : handled.keys.sorted(),
      commandOutcomes: handled.isEmpty ? nil : ConPawsCommandOutcomes(handled)
    )
  }

  private func withWithdrawn(_ snapshot: ConPawsSnapshot, _ eventID: String) -> ConPawsSnapshot {
    let convention = snapshot.conventions[0]
    return ConPawsSnapshot(
      schemaVersion: snapshot.schemaVersion,
      generatedAtMs: snapshot.generatedAtMs,
      localeIdentifier: snapshot.localeIdentifier,
      conventions: [
        ConPawsConventionSnapshot(
          id: convention.id, name: convention.name, startAtMs: convention.startAtMs,
          endAtMs: convention.endAtMs, timeZoneIdentifier: convention.timeZoneIdentifier,
          dateRangeLabel: convention.dateRangeLabel, events: convention.events, options: convention.options,
          withdrawn: [ConPawsWithdrawnEvent(event: event(eventID), status: .cancelled)]
        ),
      ],
      handledCommandIds: snapshot.handledCommandIds,
      commandOutcomes: snapshot.commandOutcomes
    )
  }

  /// One convention, three handled ids and `outcomes` as raw JSON.
  private func payload(outcomes: String) -> String {
    let startMs = Int(now.addingTimeInterval(-86_400).timeIntervalSince1970 * 1_000)
    let endMs = Int(now.addingTimeInterval(86_400).timeIntervalSince1970 * 1_000)
    return """
    {"schemaVersion":2,"generatedAtMs":0,"localeIdentifier":"en",\
    "conventions":[{"id":"con","name":"Con","startAtMs":\(startMs),"endAtMs":\(endMs),\
    "timeZoneIdentifier":"UTC","dateRangeLabel":"","events":[]}],\
    "handledCommandIds":["a","b","c"],"commandOutcomes":\(outcomes)}
    """
  }
}
