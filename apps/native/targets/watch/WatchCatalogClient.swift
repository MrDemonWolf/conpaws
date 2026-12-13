//
//  WatchCatalogClient.swift
//  ConPaws
//
//  Created by Nathanial Henniges on 2026-12-11.
//  Copyright © 2026 MrDemonWolf, Inc. All rights reserved.
//

import Foundation

/// Public edition and session IDs are scoped to the catalog. The phone's
/// saved events and WatchConnectivity commands use different, local IDs.
struct WatchCatalogEntry: Codable, Hashable, Identifiable, Sendable {
  let id: String
  let slug: String
  let revision: Int
  let name: String
  let startsOn: String
  let endsOn: String
  let timezone: String
  let sessionCount: Int
  var scheduleStatus = "complete"

  fileprivate var calendar: Calendar? {
    guard let zone = TimeZone(identifier: timezone) else { return nil }
    var calendar = Calendar(identifier: .gregorian)
    calendar.timeZone = zone
    return calendar
  }

  /// Both catalog days are inclusive. Use the next local midnight for the
  /// exclusive end, even on a 23- or 25-hour day.
  var dateRange: DateInterval? {
    guard let calendar, startsOn <= endsOn,
      let first = calendar.catalogDate(startsOn + "T12:00"),
      let last = calendar.catalogDate(endsOn + "T12:00"),
      let end = calendar.dateInterval(of: .day, for: last)?.end
    else { return nil }
    return DateInterval(start: calendar.startOfDay(for: first), end: end)
  }

  fileprivate var isValid: Bool {
    guard !id.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty,
      !name.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty,
      (2...96).contains(slug.utf8.count),
      slug.wholeMatch(of: #/[a-z0-9]+(?:-[a-z0-9]+)*/#) != nil,
      revision > 0, Int64(revision) <= 9_007_199_254_740_991, dateRange != nil
    else { return false }
    switch scheduleStatus {
    case "not-released": return sessionCount == 0
    case "partial", "complete": return sessionCount > 0
    default: return false
    }
  }

  var canDownload: Bool { sessionCount > 0 && isValid }
}

struct WatchCatalogSession: Codable, Hashable, Identifiable, Sendable {
  let id: String
  let title: String
  let start: Date
  let end: Date
  let room: String
  let description: String
  var isCancelled = false
}

struct WatchCatalogProgram: Codable, Hashable, Sendable {
  let entry: WatchCatalogEntry
  let sessions: [WatchCatalogSession]

  /// Also safe to check when reopening a file from the Watch's local cache.
  var isValid: Bool {
    guard entry.canDownload, entry.sessionCount == sessions.count, let range = entry.dateRange
    else { return false }
    var ids = Set<String>()
    return sessions.allSatisfy {
      ids.insert($0.id).inserted && !$0.id.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
        && !$0.title.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
        && $0.start >= range.start && $0.end < range.end && $0.start < $0.end
    }
  }
}

/// The public API sends local minutes without a UTC offset. Calendar can
/// silently roll invalid dates and spring-forward gaps into the next hour.
private extension Calendar {
  func catalogDate(_ value: String) -> Date? {
    guard let parts = value.wholeMatch(
      of: #/([0-9]{4})-([0-9]{2})-([0-9]{2})T([0-9]{2}):([0-9]{2})/#
    ) else { return nil }
    let expected = DateComponents(year: Int(parts.1), month: Int(parts.2), day: Int(parts.3),
      hour: Int(parts.4), minute: Int(parts.5))
    guard let date = date(from: expected),
      dateComponents([.year, .month, .day, .hour, .minute], from: date) == expected
    else { return nil }
    return date
  }
}

struct WatchCatalogClient: Sendable {
  enum ScheduleError: Error, Equatable {
    case allCancelled
    case notListed
    case unpublished(WatchCatalogEntry)
  }

  private let configuration: URLSessionConfiguration

  init(protocolClass: URLProtocol.Type? = nil) {
    let configuration = URLSessionConfiguration.ephemeral
    if let protocolClass { configuration.protocolClasses = [protocolClass] }
    configuration.urlCache = nil
    configuration.urlCredentialStorage = nil
    configuration.httpCookieStorage = nil
    configuration.httpShouldSetCookies = false
    configuration.allowsCellularAccess = true
    configuration.timeoutIntervalForRequest = 30
    configuration.timeoutIntervalForResource = 30
    self.configuration = configuration
  }

  func list() async throws -> [WatchCatalogEntry] {
    try await fetchIndex().catalog()
  }

  private func fetchIndex() async throws -> Index {
    let index: Index = try await fetch()
    guard index.version == 1 else { throw URLError(.cannotParseResponse) }
    try Task.checkCancellation()
    return index
  }

  static func catalog(_ rows: [WatchCatalogEntry?]) throws -> [WatchCatalogEntry] {
    var ids = Set<String>()
    var slugs = Set<String>()
    let entries = rows.compactMap { entry -> WatchCatalogEntry? in
      guard let entry, entry.isValid, !ids.contains(entry.id),
        slugs.insert(entry.slug).inserted
      else { return nil }
      ids.insert(entry.id)
      return entry
    }
    // An empty response is a valid empty catalog. A completely unreadable
    // one should offer recovery rather than claiming nothing is published.
    guard rows.isEmpty || !entries.isEmpty else { throw URLError(.cannotParseResponse) }
    return entries
  }

  /// Resolve the stable edition ID again. A slug can change or be reassigned
  /// and the local file we are trying to repair may no longer be readable.
  func currentEntry(id: String, revision: Int) async throws -> WatchCatalogEntry {
    let index = try await fetchIndex()
    guard let entry = try index.catalog().first(where: { $0.id == id }) else {
      if index.conventions.contains(where: { $0.id == id }) {
        throw URLError(.cannotParseResponse)
      }
      throw ScheduleError.notListed
    }
    guard entry.revision >= revision else { throw URLError(.cannotParseResponse) }
    if !entry.canDownload {
      // The index always omits sessions. Require the detail to confirm a
      // newer unpublished revision before flagging the copy on the wrist.
      guard entry.revision > revision, entry.scheduleStatus == "not-released",
        try await detail(for: entry).entry == entry
      else { throw URLError(.cannotParseResponse) }
      throw ScheduleError.unpublished(entry)
    }
    return entry
  }

  /// The first download can use the open catalog. A retry checks the stable
  /// ID again because the old slug may have moved or been assigned elsewhere.
  func downloadCandidate(
    _ entry: WatchCatalogEntry, rechecking: Bool
  ) async throws -> WatchCatalogEntry {
    guard rechecking else { return entry }
    return try await currentEntry(id: entry.id, revision: entry.revision)
  }

  private func detail(for entry: WatchCatalogEntry) async throws
    -> (entry: WatchCatalogEntry, edition: Detail.Edition)
  {
    // The mutable slug route returns metadata and sessions for one currently
    // published revision. A cached immutable revision cannot signal an update.
    let detail: Detail = try await fetch(slug: entry.slug)
    let edition = detail.convention
    let updated = WatchCatalogEntry(id: edition.id, slug: edition.slug, revision: edition.revision,
      name: edition.name, startsOn: edition.startsOn, endsOn: edition.endsOn,
      timezone: edition.timezone, sessionCount: edition.sessions.count,
      scheduleStatus: edition.scheduleStatus)
    guard detail.version == 1, updated.id == entry.id, updated.slug == entry.slug,
      updated.revision > entry.revision || updated == entry,
      updated.isValid
    else { throw URLError(.cannotParseResponse) }
    return (updated, edition)
  }

  func program(for entry: WatchCatalogEntry, refreshing: Bool = false) async throws -> WatchCatalogProgram {
    guard entry.canDownload else { throw URLError(.badURL) }
    let (updated, edition) = try await detail(for: entry)
    guard updated.canDownload, let calendar = updated.calendar
    else { throw URLError(.cannotParseResponse) }
    let sessions = try edition.sessions.map { row in
      try Task.checkCancellation()
      guard let start = calendar.catalogDate(row.startsAt), let end = calendar.catalogDate(row.endsAt)
      else { throw URLError(.cannotParseResponse) }
      return WatchCatalogSession(id: row.id, title: row.title, start: start, end: end, room: row.room,
        description: row.description, isCancelled: row.status == .cancelled)
    }.sorted { ($0.start, $0.id) < ($1.start, $1.id) }
    let program = WatchCatalogProgram(entry: updated, sessions: sessions)
    guard program.isValid else { throw URLError(.cannotParseResponse) }
    try Task.checkCancellation()
    // A refresh must retire the old countdown and mark any saved sessions.
    // On a first download, explain why there is nothing left to save.
    if !refreshing, sessions.allSatisfy(\.isCancelled) { throw ScheduleError.allCancelled }
    return program
  }

  private func fetch<Response: Decodable>(slug: String? = nil) async throws -> Response {
    try Task.checkCancellation()
    let suffix = slug.map { "/" + $0 } ?? ""
    guard let url = URL(string: "https://api.conpaws.com/v1/conventions" + suffix)
    else { throw URLError(.badURL) }
    do {
      let data = try await download(url)
      try Task.checkCancellation()
      return try JSONDecoder().decode(Response.self, from: data)
    } catch is DecodingError {
      throw URLError(.cannotParseResponse)
    } catch {
      // A URLSession task cancelled in flight throws URLError.cancelled.
      // Keep the caller's cancellation path identical before and during a GET.
      try Task.checkCancellation()
      throw error
    }
  }

  private func download(_ url: URL) async throws -> Data {
    var request = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 30)
    request.setValue("application/json", forHTTPHeaderField: "Accept")
    request.httpShouldHandleCookies = false
    let session = URLSession(configuration: configuration)
    defer { session.invalidateAndCancel() }
    let (bytes, response) = try await session.bytes(for: request, delegate: RejectRedirects())
    guard let http = response as? HTTPURLResponse, http.url == url, http.statusCode == 200,
      http.mimeType?.lowercased() == "application/json"
    else { throw URLError(.badServerResponse) }
    // Match the phone's 4 MiB cap even for chunked or compressed bodies.
    let limit = 4 * 1024 * 1024
    guard http.expectedContentLength <= limit else { throw URLError(.dataLengthExceedsMaximum) }
    var data = Data()
    for try await byte in bytes {
      guard data.count < limit else { throw URLError(.dataLengthExceedsMaximum) }
      data.append(byte)
    }
    return data
  }

  private final class RejectRedirects: NSObject, URLSessionTaskDelegate {
    func urlSession(_ session: URLSession, task: URLSessionTask,
      willPerformHTTPRedirection response: HTTPURLResponse, newRequest request: URLRequest
    ) async -> URLRequest? { nil }
  }

  // Isolate malformed index entries as on the phone. A program, in contrast,
  // must decode in full before it can replace a previously downloaded copy.
  private struct Index: Decodable {
    let version: Int
    let conventions: [Row]

    func catalog() throws -> [WatchCatalogEntry] {
      try WatchCatalogClient.catalog(conventions.map(\.entry))
    }

    struct Row: Decodable {
      private enum CodingKeys: String, CodingKey { case id }

      let id: String?
      let entry: WatchCatalogEntry?

      init(from decoder: Decoder) {
        entry = try? WatchCatalogEntry(from: decoder)
        id = entry?.id ?? (try? decoder.container(keyedBy: CodingKeys.self).decode(String.self, forKey: .id))
      }
    }
  }

  private struct Detail: Decodable {
    let version: Int
    let convention: Edition

    struct Edition: Decodable {
      let id, slug, name, startsOn, endsOn, timezone, scheduleStatus: String
      let revision: Int
      let sessions: [Session]
    }

    struct Session: Decodable {
      enum Status: String, Decodable { case scheduled, cancelled }
      let id, title, room, description, startsAt, endsAt: String
      let status: Status
    }
  }
}
