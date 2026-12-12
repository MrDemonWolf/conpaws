//
//  WatchCatalogView.swift
//  ConPaws
//
//  Created by Nathanial Henniges on 2026-12-11.
//  Copyright © 2026 MrDemonWolf, Inc. All rights reserved.
//

import SwiftUI

struct WatchCatalogView: View {
  @ObservedObject var store: WatchScheduleStore
  @Binding var path: [WatchRoute]

  private enum Request: Equatable {
    case index
    case download(WatchCatalogEntry)
  }

  @State private var entries: [WatchCatalogEntry] = []
  @State private var request: Request? = .index
  @State private var indexFailure: String?
  @State private var downloadFailures: [String: String] = [:]
  @State private var cancelledIDs = Set<String>()

  private var strings: WatchLibraryStrings { store.snapshot.strings.library }

  var body: some View {
    Group {
      if entries.isEmpty {
        catalogStatus
      } else {
        let downloaded = Set(store.library.downloads.map(\.id))
        ScrollView {
          LazyVStack(alignment: .leading, spacing: WatchMetrics.cardSpacing) {
            if entries.contains(where: {
              !downloaded.contains($0.id) && !cancelledIDs.contains($0.id) && $0.canDownload
            }) {
              Text(strings.downloadHint)
                .font(.footnote)
                .foregroundStyle(.secondary)
                .padding(.horizontal, WatchMetrics.cardInset)
            }
            ForEach(entries) { entry in
              row(entry, downloaded: downloaded.contains(entry.id))
            }
            .disabled(request != nil)
          }
          .padding(.horizontal, 4)
          .padding(.bottom, 8)
        }
      }
    }
    .navigationTitle(strings.catalog)
    .buttonStyle(.plain)
    .lineLimit(nil)
    .task(id: request) { [request, path] in
      if let request { await perform(request, from: path) }
    }
    .onDisappear {
      // A return to this screen must never replay a download.
      if case .download = request { request = nil }
    }
  }

  private var catalogStatus: some View {
    CenteredScrollView {
      VStack(spacing: WatchMetrics.cardSpacing) {
        if request == .index {
          ProgressView().accessibilityHidden(true)
          Text(strings.loading)
        } else {
          Text(indexFailure ?? strings.noConventions)
            .fixedSize(horizontal: false, vertical: true)
          Button {
            indexFailure = nil
            request = .index
          } label: {
            Text(strings.retry)
              .fixedSize(horizontal: false, vertical: true)
              .frame(maxWidth: .infinity, minHeight: 44)
              .cardBackground(.quaternary)
          }
        }
      }
      .multilineTextAlignment(.center)
      .padding(.horizontal, WatchMetrics.cardInset)
    }
  }

  @ViewBuilder
  private func row(_ entry: WatchCatalogEntry, downloaded: Bool) -> some View {
    if downloaded {
      NavigationLink(value: WatchRoute.download(entry.id)) {
        card(entry, status: strings.stored, icon: "chevron.forward")
      }
    } else if !entry.canDownload {
      card(entry, status: strings.noEvents, icon: "calendar")
    } else if request == .download(entry) {
      card(entry, status: strings.loading, icon: "hourglass")
    } else {
      let cancelled = cancelledIDs.contains(entry.id)
      let message = downloadFailures[entry.id]
      let status = cancelled ? strings.refresh : (message == nil ? strings.download : strings.retry)
      Button {
        guard request == nil else { return }
        request = .download(entry)
      } label: {
        card(entry, status: status,
          icon: cancelled || message != nil ? "arrow.clockwise" : "arrow.down.circle",
          highlighted: true, error: message ?? (cancelled ? strings.allCancelled : nil))
      }
      .accessibilityHint(strings.downloadHint)
    }
  }

  private func card(
    _ entry: WatchCatalogEntry, status: String, icon: String, highlighted: Bool = false,
    error: String? = nil
  ) -> some View {
    VStack(alignment: .leading, spacing: 4) {
      Text(verbatim: entry.name)
        .font(.headline)
      Text(entry.dates(locale: store.snapshot.locale))
        .font(.caption)
        .foregroundStyle(.secondary)
      if entry.scheduleStatus == "partial" {
        Text(strings.partial)
          .font(.footnote)
          .foregroundStyle(.secondary)
      }
      if let error { Text(error).font(.footnote) }
      Label(status, systemImage: icon)
        .labelStyle(.titleAndIcon)
        .font(.footnote.bold())
        .foregroundStyle(highlighted ? Color.accentColor : Color.secondary)
    }
    .multilineTextAlignment(.leading)
    .fixedSize(horizontal: false, vertical: true)
    .frame(maxWidth: .infinity, minHeight: 44, alignment: .leading)
    .padding(WatchMetrics.cardInset)
    .cardBackground(.quaternary)
    .contentShape(.rect)
    .accessibilityElement(children: .combine)
  }

  @MainActor
  private func perform(_ action: Request, from origin: [WatchRoute]) async {
    // A complication tap or back gesture can change the path before the
    // destination disappears and SwiftUI cancels its task.
    var current: Bool { !Task.isCancelled && request == action && path == origin }
    guard current else { return }
    do {
      switch action {
      case .index:
        let catalog = try await WatchCatalogClient().list()
        guard current else { return }
        entries = catalog
      case .download(let entry):
        let rechecking = cancelledIDs.contains(entry.id) || downloadFailures[entry.id] != nil
        let candidate = try await WatchCatalogClient().downloadCandidate(entry, rechecking: rechecking)
        guard current else { return }
        try await store.download(candidate)
        guard current else { return }
        cancelledIDs.remove(entry.id)
        downloadFailures.removeValue(forKey: entry.id)
        path = [.conventions, .download(entry.id)]
      }
    } catch WatchCatalogClient.ScheduleError.unpublished(let updated) {
      guard current, let index = entries.firstIndex(where: { $0.id == updated.id }) else { return }
      entries[index] = updated
      cancelledIDs.remove(updated.id)
      downloadFailures.removeValue(forKey: updated.id)
      AccessibilityNotification.Announcement(strings.noEvents).post()
    } catch WatchCatalogClient.ScheduleError.allCancelled {
      guard current, case .download(let entry) = action else { return }
      cancelledIDs.insert(entry.id)
      downloadFailures.removeValue(forKey: entry.id)
      AccessibilityNotification.Announcement(strings.allCancelled).post()
    } catch {
      guard current else { return }
      if !(error is CancellationError), (error as? URLError)?.code != .cancelled {
        let message = strings.catalogFailure(error, loadingIndex: action == .index)
        if case .download(let entry) = action {
          downloadFailures[entry.id] = message
        } else {
          indexFailure = message
        }
        AccessibilityNotification.Announcement(message).post()
      }
    }
    request = nil
  }
}
