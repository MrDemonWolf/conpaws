//
//  ConPawsWatchLibraryTests.swift
//  ConPaws
//
//  Created by Nathanial Henniges on 2026-12-11.
//  Copyright © 2026 MrDemonWolf, Inc. All rights reserved.
//

import Foundation
import Testing
@testable import ConPawsShared

struct ConPawsWatchLibraryTests {
  private let now = Date(timeIntervalSince1970: 1_798_761_600) // 2027-01-01 00:00 UTC

  private func session(
    _ id: String, after minutes: Int, room: String = "Ballroom", cancelled: Bool = false
  ) -> WatchCatalogSession {
    let start = now.addingTimeInterval(Double(minutes * 60))
    return WatchCatalogSession(id: id, title: "Workshop \(id)", start: start,
      end: start.addingTimeInterval(1_800), room: room, description: "Public program description",
      isCancelled: cancelled)
  }

  private func program(
    _ sessions: [WatchCatalogSession], id: String = "first", revision: Int = 1
  ) -> WatchCatalogProgram {
    let entry = WatchCatalogEntry(id: id, slug: "sample-\(id)", revision: revision, name: "Sample \(id)",
      startsOn: "2027-01-01", endsOn: "2027-01-02", timezone: "UTC", sessionCount: sessions.count)
    return WatchCatalogProgram(entry: entry, sessions: sessions)
  }

  private func download(
    _ program: WatchCatalogProgram, replacing prior: WatchDownload? = nil, file: UUID = UUID()
  ) throws -> WatchDownload {
    try .updating(prior, with: program, fileID: file, at: now, locale: Locale(identifier: "en_US"))
  }

  private var phone: ConPawsSnapshot {
    let conventions = ["first", "second", "empty"].enumerated().map { index, id in
      let start = now.timeIntervalSince1970 * 1_000
      return ConPawsConventionSnapshot(id: id, name: "Phone \(id)", startAtMs: start,
        endAtMs: start + 86_400_000, timeZoneIdentifier: "UTC", dateRangeLabel: "Jan 1",
        events: index == 2 ? [] : [session("shared", after: index + 3).event],
        options: [session("option", after: 50).event])
    }
    return ConPawsSnapshot(schemaVersion: 2, generatedAtMs: now.timeIntervalSince1970 * 1_000 + 600,
      localeIdentifier: "de", conventions: conventions, timeFormat: "24", handledCommandIds: ["receipt"])
  }

  @Test func browserOpensOnTheLocalDayAndKeepsAnOvernightSessionWithinReach() async throws {
    let evening = session("late", after: 1430)
    let morning = session("early", after: 1500)
    let cancelled = session("gone", after: 1590, cancelled: true)
    let program = program([evening, morning, cancelled])
    let calendar = try download(program).convention.calendar
    let days = try await WatchProgramDay.group(program.sessions, in: calendar)
    #expect(days.map { $0.sessions.map(\.id) } == [["late"], ["early"]])
    func selected(at date: Date) -> Date? {
      WatchProgramDay.initialDay(in: days, at: date, calendar: calendar)
    }
    #expect(selected(at: now.addingTimeInterval(-60)) == nil)
    #expect(selected(at: now.addingTimeInterval(86400)) == now)
    #expect(selected(at: evening.end) == now.addingTimeInterval(86400))
    #expect(selected(at: morning.start) == now.addingTimeInterval(86400))
    #expect(WatchProgramDay.initialDay(in: [days[0]], at: now, calendar: calendar) == nil)
  }

  @Test func phoneChoiceWorksForEmptyPlansAndDoesNotRewriteThePhone() {
    let raw = phone
    var library = WatchLibrary()
    #expect(library.displaying(raw).conventions == raw.conventions)
    library.selection = .phone("second")
    let selected = library.displaying(raw)
    #expect(selected.conventions.map(\.id) == ["second"])
    #expect(selected.conventions.first?.options?.first?.id == "option")
    #expect(selected.generatedAtMs == raw.generatedAtMs)
    #expect(selected.timeFormat == "24")
    var shortened = raw
    shortened.savedPlanTruncated = true
    #expect(library.displaying(shortened).savedPlanTruncated == true)
    #expect(selected.localeIdentifier == "de")
    #expect(WatchScheduleProjection(snapshot: selected, now: now).nextEvent?.id == "shared")
    library.selection = .phone("empty")
    #expect(library.displaying(raw).conventions.first?.events == [])
    #expect(raw.conventions.count == 3)
    #expect(raw.handledCommandIds == ["receipt"])
  }

  @Test func aShortenedPhonePlanIsDifferentFromFirstLaunchAndEmptyLocalPicks() throws {
    #expect(!WatchScheduleProjection(snapshot: .empty, now: now).hasPartialPhonePlan)
    let library = WatchLibrary(selection: .phone("empty"))
    let complete = library.displaying(phone)
    let words = complete.strings
    #expect(!complete.hasPartialPhonePlan)
    #expect(words.watchPlanHint(downloaded: false, incomplete: false) == words.noPicksWatchMessage)

    var partial = phone
    partial.savedPlanTruncated = true
    let plan = WatchScheduleProjection(snapshot: library.displaying(partial), now: now)
    guard case .noPicks = plan.state else {
      Issue.record("Expected the selected convention with no transferred events")
      return
    }
    #expect(plan.hasPartialPhonePlan)
    #expect(words.watchPlanHint(downloaded: false, incomplete: plan.hasPartialPhonePlan)
      == words.library.incompletePlan)

    let copy = try download(program([session("local", after: 30)]))
    let local = WatchLibrary(selection: .download(copy.id), downloads: [copy])
    #expect(!local.displaying(partial).hasPartialPhonePlan)
    let face = ConPawsComplicationProjection(snapshot: local.displaying(partial), now: now)
    #expect(face.status(strings: words)?.title == words.noPicksTitle)
    #expect(words.watchPlanHint(downloaded: true, incomplete: partial.hasPartialPhonePlan) == words.library.noPlan)
  }

  @Test func aPartialPhoneSyncFallsBackWithoutForgettingThePin() throws {
    let raw = phone
    var library = WatchLibrary(selection: .phone("second"))
    var shortened = WatchLibrary(selection: .phone("first")).displaying(raw)
    shortened.savedPlanTruncated = true
    for partial in [shortened, .empty] {
      #expect(library.resolved(in: partial) == .automatic)
      #expect(library.displaying(partial).conventions == partial.conventions)
      library.selection = library.persistentSelection(in: partial)
      #expect(library.selection == .phone("second"))
    }
    let reopened = try JSONDecoder().decode(WatchLibrary.self, from: JSONEncoder().encode(library))
    #expect(reopened.displaying(raw).conventions.map(\.id) == ["second"])
    #expect(reopened.persistentSelection(in: raw) == .phone("second"))

    shortened.savedPlanTruncated = nil
    library.selection = library.persistentSelection(in: shortened)
    #expect(library.selection == .automatic)
    #expect(library.displaying(raw).conventions == raw.conventions)
  }

  @Test func anIncompletePhonePlanCannotProtectAMissingLocalDownload() {
    let library = WatchLibrary(selection: .download("gone"))
    #expect(library.persistentSelection(in: .empty) == .automatic)
  }

  @Test func missingPinsFallBackAndPruneOnlyRemovedDetails() {
    let raw = phone
    let library = WatchLibrary(selection: .phone("removed"))
    #expect(library.resolved(in: raw) == .automatic)
    #expect(library.displaying(raw).conventions == raw.conventions)
    #expect(WatchRoute.pruned([.conventions, .phone("removed"),
      .phoneEvent(conventionID: "removed", eventID: "shared")], against: raw) == [.conventions])
    #expect(WatchRoute.pruned([.conventions, .download("gone"), .program("gone"),
      .session(downloadID: "gone", eventID: "shared")], against: raw) == [.conventions])
    let active = WatchLibrary(selection: .phone("first")).displaying(raw)
    let path: [WatchRoute] = [.conventions, .phone("second"),
      .phoneEvent(conventionID: "second", eventID: "shared")]
    #expect(WatchRoute.pruned(path, against: active, phone: raw) == path)
  }

  @Test func coldStartRestoresOfflinePlanAndSameComplicationWithoutPhone() async throws {
    let folder = URL.temporaryDirectory.appending(path: UUID().uuidString)
    defer { try? FileManager.default.removeItem(at: folder) }
    let index = folder.appending(path: "private/library.json")
    let cache = WatchProgramStorage(directory: folder.appending(path: "programs"))
    let event = session("shared", after: 21)
    let published = program([event, session("later", after: 75)])
    let file = try await cache.stage(published)
    let local = try download(published, file: file).editing(event.event, save: true)
    var library = try WatchLibrary.read(from: index)
    library.replace(local)
    library.selection = .download(local.id)
    try library.write(to: index)

    let reopened = try WatchLibrary.read(from: index)
    let active = try #require(reopened.activeDownload)
    let cold = WatchProgramStorage(directory: folder.appending(path: "programs"))
    let restored = try await cold.program(for: active)
    #expect(restored == published)
    #expect(active.revision == published.entry.revision)
    let german = reopened.displaying(phone).conventions.first
    #expect(german?.dateRangeLabel == published.entry.dates(locale: phone.locale))
    #expect(german?.dateRangeLabel != active.convention.dateRangeLabel)
    #expect(reopened.displaying(phone).localeIdentifier == phone.localeIdentifier)
    // No phone at all, then a newer phone with the same raw ids.
    for synced in [ConPawsSnapshot.empty, phone] {
      let snapshot = reopened.displaying(synced)
      #expect(snapshot.conventions.count == 1)
      #expect(snapshot.conventions.first?.id == "watch:first")
      #expect(snapshot.generatedAtMs == now.timeIntervalSince1970 * 1_000)
      #expect(snapshot.conventions.first?.events == [event.event])
      #expect(snapshot.handledCommandIds == nil)
      #expect(ConPawsComplicationProjection(snapshot: snapshot, now: now).link ==
        .event(conventionID: "watch:first", eventID: "shared"))
      #expect(WatchRoute.path(opening: .event(conventionID: "first", eventID: "shared"),
        in: snapshot).isEmpty)
    }
    let data = try Data(contentsOf: index)
    #expect(!String(decoding: data, as: UTF8.self).contains("Workshop later"))
    #expect(!String(decoding: data, as: UTF8.self).contains("receipt"))
  }

  @Test func aHealthyDownloadStaysFreshForOneWeekFromItsLastCheck() throws {
    let event = session("local", after: 45)
    let local = try download(program([event])).editing(event.event, save: true)
    let library = WatchLibrary(selection: .download(local.id), downloads: [local])
    let snapshot = library.displaying(phone)
    let afterThirtyOneMinutes = now.addingTimeInterval(31 * 60)
    let afterOneWeek = now.addingTimeInterval(7 * 86_400)

    #expect(ConPawsSnapshotAge.generatedDate(of: snapshot) == now)
    #expect(!ConPawsSnapshotAge.isStale(snapshot, now: afterThirtyOneMinutes))
    #expect(!ConPawsComplicationProjection(snapshot: snapshot, now: afterThirtyOneMinutes).isStale)
    #expect(!ConPawsSnapshotAge.isStale(snapshot, now: afterOneWeek.addingTimeInterval(-1)))
    #expect(ConPawsSnapshotAge.isStale(snapshot, now: afterOneWeek))
  }

  @Test func phonePlansStillGoStaleAfterThirtyMinutes() {
    let afterThirtyOneMinutes = now.addingTimeInterval(31 * 60)
    let sources: [WatchSource] = [.automatic, .phone("second")]
    for source in sources {
      let snapshot = WatchLibrary(selection: source).displaying(phone)
      #expect(ConPawsSnapshotAge.isStale(snapshot, now: afterThirtyOneMinutes))
      #expect(!ConPawsSnapshotAge.isCountdownStale(snapshot, now: afterThirtyOneMinutes))
    }
  }

  @Test func anUnlistedProgramKeepsTheOfflinePlanUntilTheSameRevisionIsRechecked() throws {
    let index = URL.temporaryDirectory.appending(path: UUID().uuidString)
    defer { try? FileManager.default.removeItem(at: index) }
    let event = session("visit", after: 5)
    let published = program([event])
    let original = try download(published)
    var library = WatchLibrary(selection: .download(original.id), downloads: [original])
    try library.write(to: index)
    library = try WatchLibrary.read(from: index)
    #expect(library.activeDownload?.notListed == nil)

    // A pick saved while refresh was in flight survives the catalog response.
    let edited = original.editing(event.event, save: true)
    library.replace(edited)
    try library.noteNotListed(original)
    try library.write(to: index)
    library = try WatchLibrary.read(from: index)
    let marked = try #require(library.activeDownload)
    #expect(marked.notListed == true)
    #expect(marked.unpublishedRevision == nil)
    let words = phone.strings.library
    #expect(words.savedCopyWarning(for: marked) == words.notListed)
    #expect(marked.editing(event.event, save: false).notListed == true)
    #expect(marked.checkedAt == original.checkedAt)
    #expect(marked.fileID == original.fileID)
    #expect(marked.convention == edited.convention)
    let snapshot = library.displaying(phone)
    #expect(ConPawsSnapshotAge.generatedDate(of: snapshot) == now)
    #expect(ConPawsSnapshotAge.isStale(snapshot, now: now))
    #expect(ConPawsSnapshotAge.isCountdownStale(snapshot, now: now))
    #expect(ConPawsComplicationProjection(snapshot: snapshot, now: now).isStale)

    let rechecked = try download(published, replacing: marked)
    library.replace(rechecked)
    #expect(rechecked.revision == original.revision)
    #expect(rechecked.notListed == nil)
    #expect(words.savedCopyWarning(for: rechecked) == nil)
    #expect(rechecked.convention.events == [event.event])
    #expect(!ConPawsSnapshotAge.isStale(library.displaying(phone), now: now))
    #expect(throws: CancellationError.self) { try library.noteNotListed(original) }
    library.delete(original.id)
    #expect(throws: CancellationError.self) { try library.noteNotListed(rechecked) }
  }

  @Test func aWithdrawnProgramKeepsTheLastOfflineCopyUntilReissued() throws {
    let index = URL.temporaryDirectory.appending(path: UUID().uuidString)
    defer { try? FileManager.default.removeItem(at: index) }
    let event = session("visit", after: 5)
    let original = try download(program([event]))
    var library = WatchLibrary(selection: .download(original.id), downloads: [original])
    // Simulate a pick made while a refresh was in flight.
    library.replace(original.editing(event.event, save: true))
    try library.noteNotListed(original)
    try library.noteUnpublished(original, revision: 3)
    try library.noteNotListed(original)
    try library.write(to: index)

    let cold = try WatchLibrary.read(from: index)
    let copy = try #require(cold.activeDownload)
    #expect(copy.fileID == original.fileID)
    #expect(copy.revision == 1)
    #expect(copy.unpublishedRevision == 3)
    #expect(copy.notListed == nil)
    #expect(phone.strings.library.savedCopyWarning(for: copy) == phone.strings.library.unpublished)
    #expect(copy.checkedAt == original.checkedAt)
    #expect(copy.convention.events == [event.event])
    #expect(copy.editing(event.event, save: false).unpublishedRevision == 3)
    let snapshot = cold.displaying(phone)
    #expect(ConPawsSnapshotAge.generatedDate(of: snapshot) == now)
    #expect(ConPawsSnapshotAge.isStale(snapshot, now: now))
    #expect(ConPawsSnapshotAge.isCountdownStale(snapshot, now: now))
    #expect(ConPawsComplicationProjection(snapshot: snapshot, now: now).isStale)
    #expect(ConPawsComplicationSpeech.staleNotice(snapshot, now: now) != nil)
    #expect(!ConPawsSnapshotAge.isStale(WatchLibrary().displaying(phone), now: now))

    // A delayed response cannot make a superseded program look fresh again.
    for revision in [1, 2, 3] {
      #expect(throws: CocoaError.self) {
        try download(program([event], revision: revision), replacing: copy)
      }
    }
    let restored = try download(program([event], revision: 4), replacing: copy)
    library.replace(restored)
    #expect(restored.unpublishedRevision == nil)
    #expect(restored.convention.events == [event.event])
    #expect(!ConPawsSnapshotAge.isStale(library.displaying(phone), now: now))
    #expect(throws: CancellationError.self) { try library.noteUnpublished(original, revision: 5) }
    library.delete(restored.id)
    #expect(throws: CancellationError.self) { try library.noteUnpublished(restored, revision: 5) }
    #expect(library.downloads.isEmpty)
  }

  @Test func aCancelledDownloadStaysOffTheClockAfterAnOfflineRestart() async throws {
    let folder = URL.temporaryDirectory.appending(path: UUID().uuidString)
    defer { try? FileManager.default.removeItem(at: folder) }
    let index = folder.appending(path: "library.json")
    let programs = folder.appending(path: "programs")
    let storage = WatchProgramStorage(directory: programs)
    let workshop = session("shared", after: 30)
    let original = program([workshop])
    let file = try await storage.stage(original)
    let saved = try download(original, file: file).editing(workshop.event, save: true)
    var library = WatchLibrary(selection: .download(saved.id), downloads: [saved])
    let before = library.displaying(.empty)
    let next = try #require(WatchScheduleProjection(snapshot: before, now: now).nextEvent)
    let clock = try #require(WatchEventCountdown(from: now, to: next.startDate,
      timeZone: saved.convention.timeZone, strings: before.strings))
    #expect(clock.progress == 0.5)
    #expect(ConPawsComplicationProjection(snapshot: before, now: now).link ==
      .event(conventionID: saved.convention.id, eventID: workshop.id))

    let update = program([session("shared", after: 30, cancelled: true)], revision: 2)
    let replacement = try await storage.stage(update)
    library.replace(try download(update, replacing: saved, file: replacement))
    try library.write(to: index)

    let reopened = try WatchLibrary.read(from: index)
    let active = try #require(reopened.activeDownload)
    let restored = try await WatchProgramStorage(directory: programs).program(for: active)
    #expect(restored == update)
    // A reconnecting phone has a live event with the same raw ID.
    for synced in [ConPawsSnapshot.empty, phone] {
      let snapshot = reopened.displaying(synced)
      for tick in [now, workshop.start] {
        let schedule = WatchScheduleProjection(snapshot: snapshot, now: tick)
        #expect(schedule.nextEvent == nil)
        #expect(schedule.activeEvent == nil)
        #expect(schedule.todayRows.map(\.id) == [workshop.id])
        #expect(schedule.todayRows.first?.status == .cancelled)
        #expect(ConPawsComplicationProjection(snapshot: snapshot, now: tick).link == .home)
      }
    }
  }

  @Test func savedEventsFollowTheirOwnEditionAndKeepCancellationsOutOfTheTimeline() throws {
    let original = program([session("old", after: 10), session("cancel", after: 20),
      session("move", after: 60)])
    var prior = try download(original)
    for session in original.sessions.reversed() { prior = prior.editing(session.event, save: true) }
    #expect(prior.convention.events.map(\.id) == ["old", "cancel", "move"])
    let next = program([session("extra", after: 5), session("cancel", after: 10, cancelled: true),
      session("move", after: 90, room: "Art Hall")], revision: 2)
    let refreshed = try download(next, replacing: prior)
    #expect(refreshed.convention.events == [next.sessions[2].event])
    let withdrawn = try #require(refreshed.convention.withdrawn)
    #expect(withdrawn.map(\.id) == ["cancel", "old"])
    #expect(withdrawn.map(\.status) == [.cancelled, .removed])
    #expect(throws: CocoaError.self) { try download(original, replacing: refreshed) }
    let restored = try download(program(original.sessions, revision: 3), replacing: refreshed)
    #expect(restored.convention.events == original.sessions.map(\.event))
    #expect(restored.convention.withdrawn == [])
    let removed = refreshed.editing(withdrawn[0].event, save: false)
    #expect(removed.convention.withdrawn?.map(\.id) == ["old"])
    let path: [WatchRoute] = [.conventions, .download(removed.id)]
    let detail = path + [.downloadEvent(downloadID: removed.id, eventID: "cancel")]
    let allEvents = path + [.program(removed.id), .session(downloadID: removed.id, eventID: "extra")]
    var library = WatchLibrary(downloads: [refreshed])
    #expect(WatchRoute.pruned(detail, against: phone, library: library) == detail)
    library.replace(removed)
    #expect(WatchRoute.pruned(detail, against: phone, library: library) == path)
    #expect(WatchRoute.pruned(allEvents, against: phone, library: library) == allEvents)
    #expect(removed.editing(next.sessions[2].event, save: false).convention.events.isEmpty)
    #expect(throws: CocoaError.self) {
      try download(program(original.sessions, id: "different"), replacing: prior)
    }
  }

  @Test func deletingOneDownloadLeavesTheOtherAndReturnsToAutomatic() async throws {
    let folder = URL.temporaryDirectory.appending(path: UUID().uuidString)
    defer { try? FileManager.default.removeItem(at: folder) }
    let storage = WatchProgramStorage(directory: folder)
    let content = program([session("early", after: 1)])
    let id = try await storage.stage(content)
    let first = try download(content, file: id)
    let other = try download(program(content.sessions, id: "second"))
    var library = WatchLibrary(selection: .download(first.id), downloads: [first, other])
    library.delete(first.id)
    await storage.remove(id)
    #expect(library.downloads == [other])
    #expect(library.selection == .automatic)
    #expect(library.displaying(phone).conventions == phone.conventions)
    await #expect(throws: CocoaError.self) { try await storage.program(for: first) }
  }

  @Test func cleanupOnlyRemovesUnreferencedProgramFiles() async throws {
    let folder = URL.temporaryDirectory.appending(path: UUID().uuidString)
    defer { try? FileManager.default.removeItem(at: folder) }
    let storage = WatchProgramStorage(directory: folder)
    let content = program([session("keep", after: 10)])
    let saved = try await storage.stage(content)
    _ = try await storage.stage(content)
    try Data().write(to: folder.appending(path: "other.json"))
    storage.removeInterruptedDownloads(keeping: [saved])
    let remaining = try FileManager.default.contentsOfDirectory(atPath: folder.path)
    #expect(Set(remaining) == [saved.uuidString + ".json", "other.json"])
  }

  @Test func aMissingProgramCanBeRepairedWithoutDiscardingThePlan() async throws {
    let folder = URL.temporaryDirectory.appending(path: UUID().uuidString)
    defer { try? FileManager.default.removeItem(at: folder) }
    let index = folder.appending(path: "library.json")
    let storage = WatchProgramStorage(directory: folder.appending(path: "programs"))
    let current = session("moved", after: 30)
    let cancelled = session("cancelled", after: 70)
    // Only the index survives. The referenced UUID has no file on disk.
    let missing = try download(program([current, cancelled]))
      .editing(current.event, save: true).editing(cancelled.event, save: true)
    var library = WatchLibrary(selection: .download(missing.id), downloads: [missing])
    try library.write(to: index)
    await #expect(throws: CocoaError.self) { try await storage.program(for: missing) }
    let replacement = program([session("moved", after: 40, room: "New Hall"),
      session("cancelled", after: 70, cancelled: true)], revision: 2)
    let file = try await storage.stage(replacement)
    library.replace(try download(replacement, replacing: missing, file: file))
    try library.write(to: index)

    let restored = try #require(try WatchLibrary.read(from: index).activeDownload)
    #expect(restored.fileID == file)
    #expect(restored.convention.events.map(\.room) == ["New Hall"])
    #expect(restored.convention.withdrawn?.map(\.status) == [.cancelled])
    let cold = WatchProgramStorage(directory: folder.appending(path: "programs"))
    let reloaded = try await cold.program(for: restored)
    #expect(reloaded == replacement)
  }

  @Test func rejectsFailedOrCorruptReplacements() async throws {
    let folder = URL.temporaryDirectory.appending(path: UUID().uuidString)
    defer { try? FileManager.default.removeItem(at: folder) }
    let storage = WatchProgramStorage(directory: folder)
    let content = program([session("keep", after: 10)])
    let id = try await storage.stage(content)
    let first = try download(content, file: id)
    await #expect(throws: CocoaError.self) { try await storage.stage(program([])) }
    let prior = try await storage.program(for: first)
    #expect(prior == content)
    let wrong = try download(program(content.sessions, id: "second"), file: id)
    await #expect(throws: CocoaError.self) { try await storage.program(for: wrong) }
    let index = folder.appending(path: "library.json")
    try Data("{".utf8).write(to: index)
    #expect(throws: DecodingError.self) { try WatchLibrary.read(from: index) }
  }
}
