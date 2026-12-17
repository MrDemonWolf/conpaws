//
//  WatchProgramView.swift
//  ConPaws
//
//  Created by Nathanial Henniges on 2026-12-11.
//  Copyright © 2026 MrDemonWolf, Inc. All rights reserved.
//

import SwiftUI

struct WatchProgramView: View {
  @ObservedObject var store: WatchScheduleStore
  let downloadID: String

  @State private var phase: Phase = .loading
  @State private var selectedDay: Date?

  private enum Phase {
    case loading
    case loaded(UUID, [WatchProgramDay])
    case failed(UUID)
  }

  var body: some View {
    let words = store.snapshot.strings.library
    Group {
      if let download = store.library.downloads.first(where: { $0.id == downloadID }) {
        // A save changes the checkmarks. Only a new schedule file needs another read.
        switch phase {
        case .loaded(let file, let days) where file == download.fileID:
          if days.isEmpty {
            // A valid download contains sessions. Only a revision that
            // cancelled every one can leave the grouped schedule empty.
            WatchProgramNotice(store: store, download: download, reason: .allCancelled)
          } else {
            schedule(days, in: download)
          }
        case .failed(let file) where file == download.fileID:
          WatchProgramNotice(store: store, download: download, reason: .unreadable)
        default:
          ProgressView(words.loading)
            .task(id: download.fileID) {
              do {
                let program = try await store.program(for: download)
                let days = try await WatchProgramDay.group(program.sessions,
                  in: download.convention.calendar)
                try Task.checkCancellation()
                selectedDay = WatchProgramDay.initialDay(in: days, at: Date(),
                  calendar: download.convention.calendar)
                phase = .loaded(download.fileID, days)
              } catch {
                guard !Task.isCancelled else { return }
                phase = .failed(download.fileID)
              }
            }
        }
      } else {
        CenteredScrollView { Text(words.noConventions) }
      }
    }
    .navigationTitle(store.snapshot.strings.scheduleTitle)
  }

  private func schedule(_ days: [WatchProgramDay], in download: WatchDownload) -> some View {
    let convention = download.convention
    let strings = store.snapshot.strings
    let locale = store.snapshot.locale
    let saved = Set(convention.events.map(\.id))
    var date = Date.FormatStyle.dateTime.weekday(.abbreviated).month(.abbreviated).day().locale(locale)
    date.calendar = convention.calendar
    date.timeZone = convention.timeZone

    return List {
      if let warning = strings.library.savedCopyWarning(for: download) {
        SavedProgramWarning(message: warning)
      }
      if days.count > 1 {
        Picker(selection: $selectedDay) {
          Text(strings.library.allDays).tag(nil as Date?)
          ForEach(days) { day in
            Text(day.id.formatted(date)).tag(Optional(day.id))
          }
        } label: {
          Label(strings.library.day, systemImage: "calendar")
            .fixedSize(horizontal: false, vertical: true)
        }
        .pickerStyle(.navigationLink)
      }
      ForEach(days.filter { selectedDay == nil || selectedDay == $0.id }) { day in
        Section {
          ForEach(day.sessions) { session in
            ProgramRow(session: session, downloadID: downloadID, date: date, convention: convention,
              savedLabel: saved.contains(session.id) ? strings.saved : nil)
          }
        } header: {
          if selectedDay == nil { Text(day.id.formatted(date)) }
        }
      }
    }
    .watchScheduleList()
  }
}

private struct ProgramRow: View {
  @Environment(\.redactionReasons) private var redaction
  let session: WatchCatalogSession
  let downloadID: String
  let date: Date.FormatStyle
  let convention: ConPawsConventionSnapshot
  let savedLabel: String?

  var body: some View {
    let time = ConPawsFormat.timeRange(from: session.start, until: session.end,
      in: convention, locale: date.locale)
    let when = "\(session.start.formatted(date)), \(time)"
    let room = session.room.trimmingCharacters(in: .whitespacesAndNewlines)
    NavigationLink(value: WatchRoute.session(downloadID: downloadID, eventID: session.id)) {
      VStack(alignment: .leading, spacing: 2) {
        HStack(spacing: 4) {
          Text(time).monospacedDigit()
          if savedLabel != nil {
            Image(systemName: "checkmark.circle.fill")
              .foregroundStyle(Color.accentColor)
              .accessibilityHidden(true)
          }
        }
        .font(.caption)
        Text(session.title).font(.body.weight(.semibold)).privacySensitive()
        if !room.isEmpty {
          Text(room).font(.caption).foregroundStyle(.secondary).privacySensitive()
        }
      }
      .lineLimit(nil)
      .fixedSize(horizontal: false, vertical: true)
      .frame(minHeight: 44, alignment: .leading)
    }
    .accessibilityLabel(redaction.contains(.privacy) ? when
      : [session.title, when, room].filter { !$0.isEmpty }.joined(separator: ", "))
    .accessibilityValue(savedLabel ?? "")
  }
}
