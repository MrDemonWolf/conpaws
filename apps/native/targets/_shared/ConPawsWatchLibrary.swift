//
//  ConPawsWatchLibrary.swift
//  ConPaws
//
//  Created by Nathanial Henniges on 2026-12-11.
//  Copyright © 2026 MrDemonWolf, Inc. All rights reserved.
//

import Foundation

/// Selection lives on the wrist. Never trim the phone's authoritative
/// snapshot in place: it also confirms edits to other conventions.
enum WatchSource: Codable, Hashable, Sendable {
  case automatic
  case phone(String)
  case download(String)
}

/// Just the saved plan is shared with the complication. The full public
/// program is a separate file in the Watch app's private container.
struct WatchDownload: Codable, Identifiable, Equatable, Sendable {
  let id: String
  let fileID: UUID
  let revision: Int
  let checkedAt: Date
  let convention: ConPawsConventionSnapshot
  /// Keep the program file and picks when the organizer unpublishes a
  /// schedule. Only a later published revision can make it current again.
  var unpublishedRevision: Int?
  /// A usable catalog did not list this edition. A successful refresh clears it.
  var notListed: Bool?

  static func dates(from start: Date, through end: Date, zone: TimeZone, locale: Locale) -> String {
    guard start <= end else { return "" }
    let format = Date.IntervalFormatStyle(date: .abbreviated, time: .omitted, locale: locale,
      timeZone: zone)
    return format.format(start..<end)
  }

  /// The user may change language after saving an edition. Format the
  /// displayed copy without rewriting the plan or changing phone labels.
  func localized(in locale: Locale) -> ConPawsConventionSnapshot {
    var copy = convention
    copy.dateRangeLabel = Self.dates(from: copy.startDate, through: copy.endDate,
      zone: copy.timeZone, locale: locale)
    return copy
  }
}

struct WatchLibrary: Codable, Equatable, Sendable {
  var selection: WatchSource = .automatic
  var downloads: [WatchDownload] = []

  var activeDownload: WatchDownload? {
    guard case .download(let id) = selection else { return nil }
    return downloads.first { $0.id == id }
  }

  func resolved(in phone: ConPawsSnapshot) -> WatchSource {
    switch selection {
    case .automatic: .automatic
    case .phone(let id): phone.conventions.contains { $0.id == id } ? selection : .automatic
    case .download: activeDownload != nil ? selection : .automatic
    }
  }

  /// A partial transfer can omit a whole convention. Show the automatic
  /// fallback for now, but keep the pin until a complete sync rules it out.
  func persistentSelection(in phone: ConPawsSnapshot) -> WatchSource {
    if case .phone = selection, phone.savedPlanTruncated == true { return selection }
    return resolved(in: phone)
  }

  /// Both targets see the same choice and clock. The downloaded plan keeps
  /// its original freshness even if the phone just sent a new snapshot.
  func displaying(_ phone: ConPawsSnapshot) -> ConPawsSnapshot {
    let convention: ConPawsConventionSnapshot
    let timestamp: Double
    switch selection {
    case .automatic:
      return phone
    case .phone(let id):
      guard let selected = phone.conventions.first(where: { $0.id == id }) else { return phone }
      convention = selected
      timestamp = phone.generatedAtMs
    case .download:
      guard let download = activeDownload else { return phone }
      convention = download.localized(in: phone.locale)
      timestamp = download.checkedAt.timeIntervalSince1970 * 1_000
    }
    return ConPawsSnapshot(schemaVersion: 2, generatedAtMs: timestamp,
      localeIdentifier: phone.localeIdentifier, conventions: [convention], timeFormat: phone.timeFormat,
      savedPlanTruncated: activeDownload == nil ? phone.savedPlanTruncated : nil,
      downloadNeedsRecheck: activeDownload?.unpublishedRevision != nil || activeDownload?.notListed == true)
  }

  static var file: URL {
    let group = ConPawsSnapshotStore.appGroupIdentifier()
    let directory = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: group)
      ?? URL.applicationSupportDirectory
    return directory.appending(path: "watch-library-v1.json")
  }

  static func read(from url: URL = file) throws -> Self {
    do {
      let library = try JSONDecoder().decode(Self.self, from: Data(contentsOf: url))
      guard Set(library.downloads.map(\.id)).count == library.downloads.count,
        Set(library.downloads.map(\.fileID)).count == library.downloads.count,
        library.downloads.allSatisfy({ download in
          !download.id.isEmpty && download.revision > 0
            && (download.unpublishedRevision.map { $0 > download.revision } ?? true)
            && download.convention.id == "watch:" + download.id
            && download.convention.startAtMs < download.convention.endAtMs
        })
      else { throw CocoaError(.fileReadCorruptFile) }
      return library
    } catch CocoaError.fileReadNoSuchFile {
      return Self()
    }
  }

  func write(to url: URL = file) throws {
    try FileManager.default.createDirectory(at: url.deletingLastPathComponent(), withIntermediateDirectories: true)
    try JSONEncoder().encode(self).write(to: url, options: .atomic)
  }

  /// WidgetKit must still show the last phone plan if a shared file is
  /// temporarily unavailable, for instance before the first unlock.
  static func loadForWatch() -> ConPawsSnapshot {
    let phone = ConPawsSnapshotStore.load()
    return (try? read())?.displaying(phone) ?? phone
  }
}
