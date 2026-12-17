//
//  WatchConventionView.swift
//  ConPaws
//
//  Created by Nathanial Henniges on 2026-12-11.
//  Copyright © 2026 MrDemonWolf, Inc. All rights reserved.
//

import SwiftUI

struct WatchConventionView: View {
  @ObservedObject var store: WatchScheduleStore
  @Binding var path: [WatchRoute]
  let convention: ConPawsConventionSnapshot
  var download: WatchDownload?
  @State private var refreshing = false
  @State private var confirmingDelete = false

  private var words: WatchLibraryStrings { store.snapshot.strings.library }

  var body: some View {
    let source = download.map { WatchSource.download($0.id) } ?? .phone(convention.id)
    let rows = WatchTodayRow.merging(saved: convention.events, withdrawn: convention.withdrawn ?? [])
    let incomplete = download == nil && store.snapshot.hasPartialPhonePlan
    let gaps = WatchAgendaGap.beforeRows(rows, in: convention.calendar, truncated: incomplete)
    List {
      VStack(alignment: .leading, spacing: 3) {
        Text(verbatim: convention.name).font(.headline)
        Text(convention.dateRangeLabel).font(.footnote)
        if let download {
          if let warning = words.savedCopyWarning(for: download) {
            SavedProgramWarning(message: warning)
          } else {
            Label(words.stored, systemImage: "arrow.down.circle.fill")
              .font(.footnote).foregroundStyle(.secondary)
          }
        }
      }
      .fixedSize(horizontal: false, vertical: true)
      .listRowBackground(Color.clear)
      .accessibilityElement(children: .combine)

      if source == store.library.selection {
        Label(words.showingNow, systemImage: "checkmark.circle.fill")
          .foregroundStyle(Color.accentColor)
          .accessibilityAddTraits(.isSelected)
      } else {
        Button {
          if store.choose(source) { path.removeAll() }
        } label: {
          Label(words.showOnWatch, systemImage: "applewatch")
            .font(.body.weight(.semibold))
            .foregroundStyle(Color.accentColor)
            .frame(minHeight: 44)
        }
        .disabled(refreshing)
      }

      if let download {
        NavigationLink(value: WatchRoute.program(download.id)) {
          Label(words.allEvents, systemImage: "list.bullet").frame(minHeight: 44)
        }
      }

      Section(words.myPlan) {
        if incomplete || rows.isEmpty {
          Text(store.snapshot.strings.watchPlanHint(downloaded: download != nil, incomplete: incomplete))
            .font(.footnote).foregroundStyle(.secondary)
            .fixedSize(horizontal: false, vertical: true)
        }
        ForEach(rows) { row in
          if let gap = gaps[row.id] {
            WatchGapLabel(gap: gap, words: words)
              .id("\(row.id)#gap")
          }
          planRow(row)
            .id(row.id)
        }
      }

      if let download { manage(download) }
    }
    .navigationTitle(download == nil ? words.fromPhone : words.onWatch)
    .watchScheduleList()
    .lineLimit(nil)
  }

  private func planRow(_ row: WatchTodayRow) -> some View {
    let event = row.event
    let locale = store.snapshot.locale
    let strings = store.snapshot.strings
    let route = download.map { WatchRoute.downloadEvent(downloadID: $0.id, eventID: event.id) }
      ?? .phoneEvent(conventionID: convention.id, eventID: event.id)
    var day = Date.FormatStyle.dateTime.weekday(.abbreviated).month(.abbreviated).day().locale(locale)
    day.timeZone = convention.timeZone
    let time = ConPawsFormat.timeRange(event, in: convention, locale: locale)
    let timeRange = "\(event.startDate.formatted(day)) · \(time)"
    return TimelineView(.everyMinute) { context in
      let ended = row.status == nil && ConPawsScheduleResolver.effectiveEnd(of: event) <= context.date
      TodayRow(
        row: row, route: route, timeRange: timeRange,
        isRunning: row.status == nil && event.startDate <= context.date && !ended,
        hasEnded: ended, strings: strings
      )
    }
  }

  private func manage(_ download: WatchDownload) -> some View {
    Section {
      WatchRefreshControl(store: store, download: download, refreshing: $refreshing)
      Button(role: .destructive) {
        confirmingDelete = true
      } label: {
        Label(words.deleteDownload, systemImage: "trash").frame(minHeight: 44)
      }
      .disabled(refreshing)
      .confirmationDialog(words.deleteDownload, isPresented: $confirmingDelete, titleVisibility: .visible) {
        Button(words.deleteDownload, role: .destructive) {
          if store.delete(download) { path = [.conventions] }
        }
      } message: {
        Text(words.deleteHint)
      }
    } footer: {
      Text(words.downloadHint)
    }
  }
}

struct SavedProgramWarning: View {
  let message: String

  var body: some View {
    Label(message, systemImage: "exclamationmark.triangle")
      .font(.footnote)
      .fixedSize(horizontal: false, vertical: true)
  }
}

/// Refresh by edition ID, even when there is no local file to read.
struct WatchRefreshControl: View {
  @ObservedObject var store: WatchScheduleStore
  let download: WatchDownload
  @Binding var refreshing: Bool
  var repairing = false
  @State private var status: String?

  var body: some View {
    let words = store.snapshot.strings.library
    Button {
      status = nil
      refreshing = true
    } label: {
      if refreshing {
        ProgressView().frame(minHeight: 44).accessibilityLabel(words.loading)
      } else {
        Label(words.refresh, systemImage: "arrow.clockwise")
          .fixedSize(horizontal: false, vertical: true)
          .frame(minHeight: 44)
      }
    }
    .disabled(refreshing)
    .task(id: refreshing) {
      guard refreshing else { return }
      defer { refreshing = false }
      do {
        try await store.refresh(download)
        status = words.updated
      } catch WatchCatalogClient.ScheduleError.unpublished, WatchCatalogClient.ScheduleError.notListed {
        // A missing listing cannot override an earlier confirmed withdrawal.
        let latest = store.library.downloads.first { $0.fileID == download.fileID }
        status = latest.flatMap { words.savedCopyWarning(for: $0) } ?? words.checkFailed
      } catch {
        guard !Task.isCancelled else { return }
        if repairing {
          let message = words.catalogFailure(error, loadingIndex: false)
          status = message == words.loadError ? words.catalogError : message
        } else {
          status = words.checkFailed
        }
      }
      if let status { AccessibilityNotification.Announcement(status).post() }
    }
    if let status { Text(status).font(.footnote) }
  }
}

/// Keep updates one tap away. Opening a local plan never needs a network.
struct WatchProgramNotice: View {
  enum Reason { case unreadable, allCancelled }

  @ObservedObject var store: WatchScheduleStore
  let download: WatchDownload
  let reason: Reason
  @State private var refreshing = false

  var body: some View {
    let words = store.snapshot.strings.library
    CenteredScrollView {
      VStack(spacing: WatchMetrics.cardSpacing) {
        Text(reason == .allCancelled ? words.allCancelled : words.loadError)
          .fixedSize(horizontal: false, vertical: true)
          .padding(.horizontal, WatchMetrics.cardInset)
        WatchRefreshControl(store: store, download: download, refreshing: $refreshing,
          repairing: reason == .unreadable)
      }
      .lineLimit(nil)
      .multilineTextAlignment(.center)
    }
  }
}
