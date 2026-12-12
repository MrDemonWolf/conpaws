//
//  WatchCatalogClientTests.swift
//  ConPaws
//
//  Created by Nathanial Henniges on 2026-12-11.
//  Copyright © 2026 MrDemonWolf, Inc. All rights reserved.
//

import Foundation
import Testing
@testable import ConPawsShared

struct WatchCatalogClientTests {
  private let client = WatchCatalogClient(protocolClass: CatalogFixture.self)

  @Test func indexKeepsValidEditionsAndOnlyOffersReleasedSchedules() async throws {
    let entries = try await client.list()
    #expect(entries.map(\.slug) == ["sample-lakeside", "other-meadow", "sample-meadow"])
    let entry = try #require(entries.first)
    #expect(entry.canDownload)
    #expect(entry.sessionCount == 2)
    #expect(entry.dateRange?.duration == 47.0 * 3600)
    let upcoming = try #require(entries.last)
    #expect(!upcoming.canDownload)
    await #expect(throws: URLError(.badURL)) { try await client.program(for: upcoming) }
  }

  @Test func emptyCatalogIsDistinctFromAnUnreadableCatalog() throws {
    #expect(try WatchCatalogClient.catalog([]).isEmpty)
    #expect(throws: URLError(.cannotParseResponse)) {
      try WatchCatalogClient.catalog([nil, entry("!")])
    }
  }

  @Test func refreshFindsTheLatestSlugByIDAndRejectsStaleOrUnpublishedEditions() async throws {
    let current = try await client.currentEntry(id: "edition", revision: 1)
    #expect(current.slug == "sample-lakeside")
    #expect(current.revision == 3)
    for (id, revision) in [("edition", 4), ("meadow", 2), ("unconfirmed", 1)] {
      await #expect(throws: URLError(.cannotParseResponse)) {
        try await client.currentEntry(id: id, revision: revision)
      }
    }
  }

  @Test func refreshDistinguishesAMissingIDFromAnOfflineRequest() async throws {
    await #expect(throws: WatchCatalogClient.ScheduleError.notListed) {
      try await client.currentEntry(id: "other", revision: 1)
    }
    let offline = WatchCatalogClient(protocolClass: OfflineCatalogFixture.self)
    do {
      _ = try await offline.currentEntry(id: "other", revision: 1)
      Issue.record("Expected an offline error")
    } catch {
      #expect((error as? URLError)?.code == .notConnectedToInternet)
    }
  }

  @Test(arguments: ["malformed", "unsupported"])
  func refreshRejectsAListedIDWithAnUnreadableEntry(id: String) async {
    await #expect(throws: URLError(.cannotParseResponse)) {
      try await client.currentEntry(id: id, revision: 1)
    }
  }

  @Test func confirmationNeedsANewerMatchingEmptyEdition() async throws {
    let edition = try #require(try await client.list().last)
    await #expect(throws: WatchCatalogClient.ScheduleError.unpublished(edition)) {
      try await client.currentEntry(id: "meadow", revision: 1)
    }
  }

  @Test func anExplicitCancellationCanReplaceAnExistingSchedule() async throws {
    let update = try await client.program(for: entry("cancelled"), refreshing: true)
    #expect(update.sessions.count == 2)
    #expect(update.sessions.map(\.isCancelled) == [true, true])
    #expect(update.isValid)
    let days = try await WatchProgramDay.group(update.sessions, in: Calendar(identifier: .gregorian))
    #expect(days.isEmpty)
  }

  @Test func firstDownloadReportsCancellationsAndCanFindAReissuedSchedule() async throws {
    let cancelled = entry("cancelled")
    await #expect(throws: WatchCatalogClient.ScheduleError.allCancelled) {
      try await client.program(for: cancelled)
    }
    let latest = try await client.currentEntry(id: cancelled.id, revision: cancelled.revision)
    #expect(latest.revision > cancelled.revision)
    #expect(latest.slug != cancelled.slug)
    let restored = try await client.program(for: latest)
    #expect(restored.sessions.filter { !$0.isCancelled }.map(\.id) == ["night"])
  }

  @Test(arguments: ["missing", "changed-id"])
  func retryFindsTheSameEditionAfterItsSlugChanges(oldSlug: String) async throws {
    let original = entry(oldSlug)
    let initial = try await client.downloadCandidate(original, rechecking: false)
    #expect(initial == original)
    await #expect(throws: URLError.self) { try await client.program(for: initial) }

    let candidate = try await client.downloadCandidate(original, rechecking: true)
    #expect(candidate.id == original.id)
    #expect(candidate.slug == "sample-lakeside")
    let program = try await client.program(for: candidate)
    #expect(program.entry == candidate)
  }

  @Test func localTimesSurviveDownloadAndCacheRoundTrip() async throws {
    let entries = try await client.list()
    let entry = try #require(entries.first)
    let program = try await client.program(for: entry)
    #expect(program.entry == entry)
    #expect(program.sessions.map(\.id) == ["night", "lobby"])
    #expect(program.sessions.map(\.isCancelled) == [false, true])
    let night = try #require(program.sessions.first)
    #expect(night.start == ISO8601DateFormatter().date(from: "2026-03-08T04:30:00Z"))
    #expect(night.end.timeIntervalSince(night.start) == 3 * 3600)
    #expect(night.room == "Hall A")
    #expect(night.description == "Fictional session.")
    let bytes = try JSONEncoder().encode(program)
    #expect(!String(decoding: bytes, as: UTF8.self).contains("example.invalid"))
    let saved = try JSONDecoder().decode(WatchCatalogProgram.self, from: bytes)
    #expect(saved == program)
    #expect(saved.isValid)
    #expect(!WatchCatalogProgram(entry: entry, sessions: [night, night]).isValid)
  }

  @Test func refreshTakesNewDatesAndCountsFromTheSamePublishedRevision() async throws {
    let updated = try await client.program(for: entry("fall"))
    #expect(updated.entry.revision == 4)
    #expect(updated.entry.scheduleStatus == "partial")
    #expect(updated.entry.sessionCount == 1)
    #expect(updated.entry.dateRange?.duration == 25.0 * 3600)
    #expect(updated.sessions.first?.start == ISO8601DateFormatter().date(from: "2026-11-01T05:30:00Z"))
  }

  @Test(arguments: [
    "https://example.invalid", "//example.invalid", "..", "a/../b", "%2f", "a?x", "a#b",
    "abc\n", "a", "A-b", "a--b", "éé", String(repeating: "x", count: 97),
  ])
  func rejectsUnsafeSlugsBeforeMakingARequest(slug: String) async {
    await #expect(throws: URLError(.badURL)) { try await client.program(for: entry(slug)) }
  }

  @Test(arguments: [
    "version", "changed-id", "changed-slug", "older", "count", "changed-zone", "bad-zone",
    "unreleased", "bad-date", "gap", "outside", "zero-length", "utc", "unknown-status",
    "duplicate", "cancelled-invalid", "blank-title", "blank-id", "missing-room",
  ])
  func refusesAnUntrustworthyReplacement(slug: String) async {
    await #expect(throws: URLError(.cannotParseResponse)) { try await client.program(for: entry(slug)) }
  }

  @Test(arguments: ["http", "host", "redirect", "missing", "unavailable", "html"])
  func refusesRedirectsOtherOriginsAndNonJSONResponses(slug: String) async {
    await #expect(throws: URLError(.badServerResponse)) { try await client.program(for: entry(slug)) }
  }

  @Test(arguments: ["declared", "streamed"])
  func enforcesBothAdvertisedAndActualBodySizeLimits(slug: String) async {
    await #expect(throws: URLError(.dataLengthExceedsMaximum)) {
      try await client.program(for: entry(slug))
    }
  }

  @Test func honoursTaskCancellation() async {
    let load = Task {
      withUnsafeCurrentTask { $0?.cancel() }
      return try await client.list()
    }
    await #expect(throws: CancellationError.self) { try await load.value }
  }

  @Test func cancellationInterruptsAStalledResponse() async {
    let load = Task { try await client.program(for: entry("stalled")) }
    let cancel = Task {
      for await _ in CatalogFixture.stalled.stream {
        load.cancel()
        break
      }
    }
    defer { cancel.cancel() }
    await #expect(throws: CancellationError.self) { try await load.value }
  }

  private func entry(_ slug: String) -> WatchCatalogEntry {
    WatchCatalogEntry(id: "edition", slug: slug, revision: slug == "cancelled" ? 2 : 3, name: "Sample Lakeside",
      startsOn: "2026-03-07", endsOn: "2026-03-08", timezone: "America/New_York", sessionCount: 2)
  }
}

private final class OfflineCatalogFixture: URLProtocol {
  override class func canInit(with request: URLRequest) -> Bool { true }
  override class func canonicalRequest(for request: URLRequest) -> URLRequest { request }
  override func startLoading() {
    client?.urlProtocol(self, didFailWithError: URLError(.notConnectedToInternet))
  }
  override func stopLoading() {}
}

/// Intercept every URL, including any attempted redirect. No fixture can
/// fall through to the network, and parallel tests share no mutable state.
private final class CatalogFixture: URLProtocol {
  static let stalled = AsyncStream<Void>.makeStream()

  override class func canInit(with request: URLRequest) -> Bool { true }
  override class func canonicalRequest(for request: URLRequest) -> URLRequest { request }
  override func stopLoading() {}

  override func startLoading() {
    guard let url = request.url, url.scheme == "https", url.host == "api.conpaws.com",
      url.query == nil, url.fragment == nil, request.httpMethod == "GET",
      request.value(forHTTPHeaderField: "Accept") == "application/json",
      request.value(forHTTPHeaderField: "Authorization") == nil, !request.httpShouldHandleCookies,
      request.timeoutInterval == 30, request.allowsCellularAccess
    else {
      client?.urlProtocol(self, didFailWithError: URLError(.unsupportedURL))
      return
    }
    let slug = url.lastPathComponent
    var responseURL = url
    var code = 200
    var headers = ["Content-Type": "application/json; charset=utf-8"]
    let limit = 4 * 1024 * 1024
    switch slug {
    case "http": responseURL = URL(string: "http://api.conpaws.com/v1/conventions/http")!
    case "host": responseURL = URL(string: "https://example.invalid/v1/conventions/host")!
    case "redirect":
      let target = URL(string: "https://example.invalid/schedule")!
      let response = HTTPURLResponse(url: url, statusCode: 302, httpVersion: nil,
        headerFields: ["Location": target.absoluteString])!
      client?.urlProtocol(self, wasRedirectedTo: URLRequest(url: target), redirectResponse: response)
      // A refused redirect returns its original 302 response to the caller.
      client?.urlProtocol(self, didReceive: response, cacheStoragePolicy: .notAllowed)
      client?.urlProtocolDidFinishLoading(self)
      return
    case "missing": code = 404
    case "unavailable": code = 503
    case "html": headers["Content-Type"] = "text/html"
    case "declared": headers["Content-Length"] = String(limit + 1)
    default: break
    }
    let response = HTTPURLResponse(url: responseURL, statusCode: code, httpVersion: nil,
      headerFields: headers)!
    client?.urlProtocol(self, didReceive: response, cacheStoragePolicy: .notAllowed)
    if slug == "stalled" {
      Self.stalled.continuation.yield()
      return
    }
    let body = slug == "streamed" ? Data(repeating: 32, count: limit + 1) : Data(json(url).utf8)
    client?.urlProtocol(self, didLoad: body)
    client?.urlProtocolDidFinishLoading(self)
  }

  private func json(_ url: URL) -> String {
    let slug = url.lastPathComponent
    let metadata = """
      "id":"edition","slug":"\(slug)","revision":\(slug == "cancelled" ? 2 : 3),"name":"Sample Lakeside",
      "startsOn":"2026-03-07","endsOn":"2026-03-08","timezone":"America/New_York",
      "scheduleStatus":"complete","officialUrl":"https://example.invalid/never-fetch"
      """
    let meadow = """
      {"id":"meadow","slug":"sample-meadow","revision":2,"name":"Sample Meadow",
       "startsOn":"2026-05-01","endsOn":"2026-05-03","timezone":"America/New_York",
       "scheduleStatus":"not-released","sessionCount":0,"sessions":[]}
      """
    if url.path == "/v1/conventions" {
      let row = "{\(metadata),\"sessions\":[],\"sessionCount\":2}"
        .replacingOccurrences(of: "\"conventions\"", with: "\"sample-lakeside\"")
      let conflicting = meadow.replacingOccurrences(of: "\"meadow\"", with: "\"unconfirmed\"")
        .replacingOccurrences(of: "sample-meadow", with: "other-meadow")
      let unsupported = row.replacingOccurrences(of: "\"edition\"", with: "\"unsupported\"")
        .replacingOccurrences(of: "\"sample-lakeside\"", with: "\"future-lakeside\"")
        .replacingOccurrences(of: "\"complete\"", with: "\"future\"")
      return #"{"version":1,"conventions":[\#(row),{"id":"malformed"},\#(row),\#(conflicting),\#(meadow),\#(unsupported)]}"#
    }
    if slug == "sample-meadow" || slug == "other-meadow" {
      return #"{"version":1,"convention":\#(meadow)}"#
    }
    guard url.path == "/v1/conventions/\(slug)" else { return "{}" }
    let night = """
      {"id":"night","title":"Night","room":"Hall A","description":"Fictional session.",
       "startsAt":"2026-03-07T23:30","endsAt":"2026-03-08T03:30","status":"scheduled"}
      """
    let lobby = """
      {"id":"lobby","title":"Lobby","room":"","description":"",
       "startsAt":"2026-03-08T10:00","endsAt":"2026-03-08T11:00","status":"cancelled"}
      """
    let body = """
      {"version":1,"convention":{\(metadata),"sessions":[\(lobby),\(night)]}}
      """
    let mutations: [String: (String, String)] = [
      "version": ("\"version\":1", "\"version\":2"),
      "changed-id": ("\"edition\"", "\"other\""),
      "changed-slug": ("\"changed-slug\"", "\"other\""),
      "older": ("\"revision\":3", "\"revision\":2"),
      "count": (lobby + ",", ""),
      "changed-zone": ("America/New_York", "UTC"),
      "bad-zone": ("America/New_York", "Unknown/Zone"),
      "unreleased": ("complete", "not-released"),
      "bad-date": ("2026-03-07T", "2026-02-30T"),
      "gap": ("03:30", "02:30"),
      "outside": ("2026-03-07T", "2026-03-06T"),
      "zero-length": ("11:00", "10:00"),
      "utc": ("11:00", "11:00Z"),
      "unknown-status": ("scheduled", "other"),
      "duplicate": ("\"night\"", "\"lobby\""),
      "cancelled": ("scheduled", "cancelled"),
      "cancelled-invalid": ("," + night, ""),
      "blank-title": ("\"Night\"", "\"  \""),
      "blank-id": ("\"night\"", "\"  \""),
      "missing-room": ("\"room\":\"Hall A\",", ""),
    ]
    if let (from, to) = mutations[slug] { return body.replacingOccurrences(of: from, with: to) }
    guard slug == "fall" else { return body }
    return body.replacingOccurrences(of: "\"revision\":3", with: "\"revision\":4")
      .replacingOccurrences(of: "complete", with: "partial")
      .replacingOccurrences(of: lobby + ",", with: "")
      .replacingOccurrences(of: "2026-03-07", with: "2026-11-01")
      .replacingOccurrences(of: "2026-03-08", with: "2026-11-01")
      .replacingOccurrences(of: "23:30", with: "01:30")
  }
}
