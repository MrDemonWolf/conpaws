//
//  WatchProgramStorage.swift
//  ConPaws
//
//  Created by Nathanial Henniges on 2026-12-11.
//  Copyright © 2026 MrDemonWolf, Inc. All rights reserved.
//

import Foundation

extension WatchCatalogEntry {
  func dates(locale: Locale) -> String {
    guard let range = dateRange, let zone = TimeZone(identifier: timezone) else { return "" }
    return WatchDownload.dates(from: range.start, through: range.end.addingTimeInterval(-1),
      zone: zone, locale: locale)
  }
}

struct WatchProgramDay: Identifiable, Sendable {
  let id: Date
  let sessions: [WatchCatalogSession]

  /// Open on the convention's current day. A panel still in progress
  /// across midnight belongs to the day it started, even after midnight.
  static func initialDay(in days: [Self], at now: Date, calendar: Calendar) -> Date? {
    guard days.count > 1 else { return nil }
    let today = calendar.startOfDay(for: now)
    if let overnight = days.last(where: { $0.id < today }),
      overnight.sessions.contains(where: { $0.end > now }) { return overnight.id }
    return days.first { $0.id == today }?.id
  }

  /// The catalog is already chronological. Group once by the local start day.
  static func group(_ sessions: [WatchCatalogSession], in calendar: Calendar) async throws -> [Self] {
    let live = sessions.lazy.filter { !$0.isCancelled }
    let groups = try Dictionary(grouping: live) { session in
      try Task.checkCancellation()
      return calendar.startOfDay(for: session.start)
    }
    return groups.map { Self(id: $0.key, sessions: $0.value) }.sorted { $0.id < $1.id }
  }
}

extension WatchCatalogSession {
  var event: ConPawsEventSnapshot {
    ConPawsEventSnapshot(id: id, title: title, startAtMs: start.timeIntervalSince1970 * 1_000,
      endAtMs: end.timeIntervalSince1970 * 1_000, location: nil,
      room: room.isEmpty ? nil : room, reminderMinutes: nil, ageRating: nil,
      summary: description.isEmpty ? nil : String(description.prefix(280)))
  }
}

extension WatchDownload {
  /// Reconcile only picks from this edition. A refresh can change the room
  /// or time, cancel a session, remove it, or bring it back under the same id.
  static func updating(
    _ prior: WatchDownload?, with program: WatchCatalogProgram, fileID: UUID,
    at now: Date, locale: Locale
  ) throws -> Self {
    let entry = program.entry
    guard let range = entry.dateRange, prior == nil || prior?.id == entry.id,
      entry.revision >= (prior?.revision ?? 1),
      entry.revision > (prior?.unpublishedRevision ?? 0)
    else {
      throw CocoaError(.fileReadCorruptFile)
    }
    let picks = (prior?.convention.events ?? []) + (prior?.convention.withdrawn ?? []).map(\.event)
    var wanted = Set(picks.map(\.id))
    var events: [ConPawsEventSnapshot] = []
    var withdrawn: [ConPawsWithdrawnEvent] = []
    for session in program.sessions where wanted.remove(session.id) != nil {
      if session.isCancelled {
        withdrawn.append(.init(event: session.event, status: .cancelled))
      } else {
        events.append(session.event)
      }
    }
    for event in picks where wanted.contains(event.id) {
      withdrawn.append(.init(event: event, status: .removed))
    }
    let plan = ConPawsConventionSnapshot(
      id: "watch:" + entry.id, name: entry.name,
      startAtMs: range.start.timeIntervalSince1970 * 1_000,
      endAtMs: range.end.timeIntervalSince1970 * 1_000 - 1,
      timeZoneIdentifier: entry.timezone, dateRangeLabel: entry.dates(locale: locale),
      events: events, options: nil, withdrawn: withdrawn)
    return Self(id: entry.id, fileID: fileID, revision: entry.revision, checkedAt: now, convention: plan)
  }

  func editing(_ event: ConPawsEventSnapshot, save: Bool) -> Self {
    var events = convention.events.filter { $0.id != event.id }
    if save {
      events.append(event)
      events.sort { ($0.startAtMs, $0.id) < ($1.startAtMs, $1.id) }
    }
    let plan = ConPawsConventionSnapshot(
      id: convention.id, name: convention.name, startAtMs: convention.startAtMs,
      endAtMs: convention.endAtMs, timeZoneIdentifier: convention.timeZoneIdentifier,
      dateRangeLabel: convention.dateRangeLabel, events: events, options: nil,
      withdrawn: convention.withdrawn?.filter { $0.id != event.id })
    return Self(id: id, fileID: fileID, revision: revision, checkedAt: checkedAt, convention: plan,
      unpublishedRevision: unpublishedRevision, notListed: notListed)
  }
}

extension WatchLibrary {
  mutating func noteUnpublished(_ original: WatchDownload, revision: Int) throws {
    guard let index = downloads.firstIndex(where: { $0.fileID == original.fileID && $0.id == original.id }),
      revision > downloads[index].revision,
      revision >= (downloads[index].unpublishedRevision ?? 0)
    else { throw CancellationError() }
    downloads[index].unpublishedRevision = revision
    downloads[index].notListed = nil
  }

  mutating func noteNotListed(_ original: WatchDownload) throws {
    guard let index = downloads.firstIndex(where: { $0.fileID == original.fileID && $0.id == original.id })
    else { throw CancellationError() }
    if downloads[index].unpublishedRevision == nil {
      downloads[index].notListed = true
    }
  }

  mutating func replace(_ download: WatchDownload) {
    if let index = downloads.firstIndex(where: { $0.id == download.id }) {
      downloads[index] = download
    } else {
      downloads.append(download)
    }
  }

  mutating func delete(_ id: String) {
    downloads.removeAll { $0.id == id }
    if selection == .download(id) { selection = .automatic }
  }
}

/// Decoding thousands of sessions must never hold up the clock or a tap.
/// Files get opaque, locally generated names. A failed refresh keeps the
/// previous file reachable until the new plan has been committed.
actor WatchProgramStorage {
  private let directory: URL
  private var cached: (id: UUID, program: WatchCatalogProgram)?

  init(directory: URL = URL.applicationSupportDirectory.appending(path: "WatchSchedules")) {
    self.directory = directory
  }

  private func url(_ id: UUID) -> URL {
    directory.appending(path: id.uuidString + ".json")
  }

  // Run before any download can stage a file, never during a library reload.
  nonisolated func removeInterruptedDownloads(keeping ids: Set<UUID>) {
    let manager = FileManager.default
    guard let files = try? manager.contentsOfDirectory(at: directory, includingPropertiesForKeys: [.isRegularFileKey])
    else { return }
    for file in files {
      guard let id = UUID(uuidString: file.deletingPathExtension().lastPathComponent),
        file.lastPathComponent == id.uuidString + ".json", !ids.contains(id),
        (try? file.resourceValues(forKeys: [.isRegularFileKey]).isRegularFile) == true
      else { continue }
      try? manager.removeItem(at: file)
    }
  }

  func stage(_ program: WatchCatalogProgram) throws -> UUID {
    try Task.checkCancellation()
    guard program.isValid else { throw CocoaError(.fileReadCorruptFile) }
    try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
    let id = UUID()
    let data = try JSONEncoder().encode(program)
    try Task.checkCancellation()
    try data.write(to: url(id), options: .atomic)
    cached = (id, program)
    return id
  }

  func program(for download: WatchDownload) throws -> WatchCatalogProgram {
    if let cached, cached.id == download.fileID, cached.program.entry.id == download.id,
      cached.program.entry.revision == download.revision {
      return cached.program
    }
    let file = try Data(contentsOf: url(download.fileID))
    let program = try JSONDecoder().decode(WatchCatalogProgram.self, from: file)
    guard program.entry.id == download.id, program.entry.revision == download.revision,
      program.isValid
    else { throw CocoaError(.fileReadCorruptFile) }
    cached = (download.fileID, program)
    return program
  }

  func remove(_ id: UUID) {
    if cached?.id == id { cached = nil }
    try? FileManager.default.removeItem(at: url(id))
  }
}
